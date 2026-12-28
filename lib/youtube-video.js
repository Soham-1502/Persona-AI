// What the YouTube Data API says about one video, before anything is spent on its words

const SECONDS = 10;

/** "P1DT2H3M4S" in seconds, or null. A live stream has 0. */
export function seconds(iso) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? "");
  if (!match) return null;
  const [, d = 0, h = 0, m = 0, s = 0] = match;
  return Number(d) * 86400 + Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/** { seconds } of a video, { missing: true } for a private or removed one, or null when YouTube can't be asked. */
export async function videoInfo(videoId) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  try {
    const query = new URLSearchParams({ part: "contentDetails", id: videoId, key });
    const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${query}`, {
      signal: AbortSignal.timeout(SECONDS * 1000),
    });
    if (!response.ok) return null;
    const { items } = await response.json();
    if (!Array.isArray(items)) return null;
    if (!items.length) return { missing: true };
    return { seconds: seconds(items[0].contentDetails?.duration) || null };
  } catch {
    return null; // the address holds the key, so the error is not passed on
  }
}
