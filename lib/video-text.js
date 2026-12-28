/**
 * The words of a video, from three services one after the other: YouTube's captions, then Gemini,
 * then Gladia. The captions are quick. The other two run after the request has been answered.
 */
import { captionsFor } from "@/lib/captions";
import { geminiNotes } from "@/lib/gemini-video";
import { getGeminiChain } from "@/lib/ai-handler";
import { startTranscription } from "@/lib/gladia";
import { reportError } from "@/lib/report-error";
import { safeError } from "@/lib/safe-error";
import { videoInfo } from "@/lib/youtube-video";
import TranscriptJob from "@/models/TranscriptJob";
import VideoQuiz from "@/models/VideoQuiz";

const MINUTE = 60 * 1000;
export const START_LIMIT = 5 * MINUTE; // a job that Gladia never got was abandoned after this
export const JOB_LIMIT = 20 * MINUTE; // for Gladia
const RETRY_SILENT = 10 * MINUTE;
const RETRY_SERVICE = MINUTE;
const GLADIA_PAUSE = 10 * MINUTE; // between two Gladia jobs for one video, because they cost money
const SHORTEST = 20; // seconds

const short = (error) => safeError(error).split("\n")[0].slice(0, 120);

// The text is kept on the server, so quizzes and scores never depend on text sent by a browser.
// If two finish together, the first one saved wins.
export async function saveText(videoId, transcript) {
  await VideoQuiz.updateOne(
    { videoId },
    { $setOnInsert: { transcript } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  await TranscriptJob.deleteOne({ _id: videoId });
}

/** The captions as { text }, or { reason }. */
export async function fromCaptions(videoId) {
  try {
    return { text: await captionsFor(videoId) };
  } catch (error) {
    // YouTube refuses many cloud servers, so the reason is kept in the server's logs
    console.warn(`[Transcript] No captions for ${videoId}: ${safeError(error)}`);
    return { reason: short(error) };
  }
}

/** Takes the video for a new try. Returns the claim's start time, or null when it may not be taken. */
export async function claim(videoId) {
  const startedAt = new Date();
  const before = (limit) => ({ $lt: new Date(startedAt - limit) });
  try {
    await TranscriptJob.updateOne(
      {
        _id: videoId,
        $or: [
          { status: "working", gladiaId: null, startedAt: before(START_LIMIT) },
          { status: "failed", silent: true, failedAt: before(RETRY_SILENT) },
          { status: "failed", silent: { $ne: true }, failedAt: before(RETRY_SERVICE) },
        ],
      },
      {
        $set: { status: "working", startedAt },
        $unset: { gladiaId: 1, failedAt: 1, silent: 1, way: 1, reasons: 1 },
      },
      { upsert: true },
    );
  } catch (error) {
    if (error.code === 11000) return null; // the job exists and may not be taken over
    throw error;
  }
  return startedAt;
}

/** Marks a job as failed. A failure of the services, not of the video, is reported to the owner. */
export async function fail(filter, reasons, silent = false) {
  const { modifiedCount } = await TranscriptJob.updateOne(
    { ...filter, status: "working" },
    { $set: { status: "failed", failedAt: new Date(), silent, reasons } },
  );
  if (!modifiedCount) return;
  const why = ["captions", "gemini", "gladia"].map((way) => `${way}: ${reasons[way] ?? "not tried"}`).join("; ");
  console.warn(`[Transcript] No words for ${filter._id}. ${why}`);
  if (!silent) await reportError("quiz: the words of a video", new Error(why));
}

/** What is left to try after the captions. Never throws. */
export async function prepare(videoId, startedAt, captionsReason) {
  const filter = { _id: videoId, startedAt };
  const reasons = { captions: captionsReason };
  try {
    const info = await videoInfo(videoId);
    if (info?.missing || info?.seconds < SHORTEST) {
      return await fail(filter, { ...reasons, gemini: info.missing ? "the video is private or gone" : "the video is too short" }, true);
    }

    if (!getGeminiChain().length) {
      reasons.gemini = "no key";
    } else {
      await TranscriptJob.updateOne(filter, { way: "gemini" });
      try {
        const notes = await geminiNotes(videoId, info?.seconds);
        if (notes.silent) return await fail(filter, { ...reasons, gemini: "nobody speaks" }, true);
        return await saveText(videoId, notes.text);
      } catch (error) {
        reasons.gemini = short(error);
      }
    }

    const job = await TranscriptJob.findOne(filter).lean();
    if (!job) return;
    if (!process.env.GLADIA_API_KEY) {
      reasons.gladia = "no key";
    } else if (job.gladiaAt && Date.now() - job.gladiaAt < GLADIA_PAUSE) {
      reasons.gladia = "tried a short while ago";
    } else {
      await TranscriptJob.updateOne(filter, { way: "gladia", reasons });
      try {
        const gladiaId = await startTranscription(videoId);
        return await TranscriptJob.updateOne(filter, { gladiaId, gladiaAt: new Date() });
      } catch (error) {
        reasons.gladia = short(error);
      }
    }
    await fail(filter, reasons);
  } catch (error) {
    await reportError("quiz: preparing the words of a video", error);
    await fail(filter, reasons).catch(() => {});
  }
}
