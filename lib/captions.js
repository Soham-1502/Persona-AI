import { YoutubeTranscript } from 'youtube-transcript-plus';

const SECONDS = 10; // for each request to YouTube

// The library's own requests, with a time limit
const request = ({ url, method = 'GET', headers, body, userAgent, lang }) =>
  fetch(url, {
    method,
    headers: { ...(userAgent && { 'User-Agent': userAgent }), ...(lang && { 'Accept-Language': lang }), ...headers },
    body,
    signal: AbortSignal.timeout(SECONDS * 1000),
  });

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#34;': '"' };

/** The video's YouTube captions as one text. Throws when YouTube gives none. */
export async function captionsFor(videoId) {
  const parts = await YoutubeTranscript.fetchTranscript(videoId, {
    videoFetch: request,
    playerFetch: request,
    transcriptFetch: request,
  });
  const captions = parts
    .map((part) => part.text)
    .join(' ')
    .replace(/&(amp|lt|gt|quot|#39|#34);/g, (entity) => ENTITIES[entity])
    .replace(/\[(?:inaudible|music|applause)\]/gi, '')
    .replace(/\b(um|uh|ah)\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s*\.\s*/g, '. ')
    .trim();
  if (!captions) throw new Error('The captions were empty');
  return captions;
}
