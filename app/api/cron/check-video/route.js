// For the owner: tries each way of getting a video's words, and says which work. Saves nothing.
//   curl -H "Authorization: Bearer $CRON_SECRET" "https://<site>/api/cron/check-video?videoId=<id>"
import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { getGeminiChain } from "@/lib/ai-handler";
import { captionsFor } from "@/lib/captions";
import { requireCronSecret } from "@/lib/cron";
import { geminiNotes } from "@/lib/gemini-video";
import { startTranscription } from "@/lib/gladia";
import { videoIdField } from "@/lib/micro-learning";
import { safeError } from "@/lib/safe-error";
import { videoInfo } from "@/lib/youtube-video";

export const maxDuration = 300;

async function attempt(work) {
  try {
    return (await work()) ?? "works";
  } catch (error) {
    return safeError(error).split("\n")[0].slice(0, 200); // safeError leaves keys out
  }
}

export const GET = route(async (req) => {
  requireCronSecret(req);
  const videoId = videoIdField(new URL(req.url).searchParams.get("videoId"));
  const info = await videoInfo(videoId);

  const [captions, gemini, gladia] = await Promise.all([
    attempt(async () => {
      await captionsFor(videoId);
    }),
    getGeminiChain().length
      ? attempt(async () => {
          const notes = await geminiNotes(videoId, info?.seconds);
          if (notes.silent) return "works, and it heard nobody speaking";
        })
      : "no key",
    process.env.GLADIA_API_KEY
      ? attempt(async () => {
          await startTranscription(videoId); // starting counts; the result is not waited for
        })
      : "no key",
  ]);
  const youtube = !process.env.YOUTUBE_API_KEY
    ? "no key"
    : !info
      ? "it could not be asked"
      : info.missing
        ? "the video is private or gone"
        : "works";
  return NextResponse.json({ videoId, youtubeDataApi: youtube, captions, gemini, gladia });
});
