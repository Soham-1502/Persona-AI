// Speech to text for videos without captions: https://docs.gladia.io/api-reference/v2/pre-recorded/init
// The key is sent only to this address, never to one taken from a reply.
const API = 'https://api.gladia.io/v2/pre-recorded';
const SECONDS = 15;

const call = (url, { headers, ...init } = {}) =>
  fetch(url, {
    ...init,
    headers: { 'x-gladia-key': process.env.GLADIA_API_KEY, ...headers },
    redirect: 'error', // a redirect would take the key along
    signal: AbortSignal.timeout(SECONDS * 1000),
  });

/** Gladia's own short explanation, without the key. */
async function reasonOf(response) {
  try {
    const { message } = await response.json();
    return [message].flat().join(", ").replaceAll(process.env.GLADIA_API_KEY, "[key]").slice(0, 120);
  } catch {
    return "";
  }
}

/** Starts a transcription and returns its ID. */
export async function startTranscription(videoId) {
  const response = await call(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio_url: `https://www.youtube.com/watch?v=${videoId}` }),
  });
  if (!response.ok) {
    const said = await reasonOf(response);
    throw Object.assign(new Error(`Gladia answered ${response.status}${said && `: ${said}`}`), { status: response.status });
  }
  const { id } = await response.json();
  if (typeof id !== 'string' || !id) throw new Error('Gladia gave no ID');
  return id;
}

/**
 * Asks once how a transcription is going: { state: 'working' }, { state: 'done', transcript }
 * or { state: 'failed', reason }. Passing trouble, such as no answer, counts as still working.
 */
export async function checkTranscription(id) {
  let response;
  let job;
  try {
    response = await call(`${API}/${encodeURIComponent(id)}`);
    if (response.status === 404) return { state: 'failed', reason: 'Gladia does not know this job' };
    if (!response.ok) return { state: 'working' };
    job = await response.json();
  } catch {
    return { state: 'working' };
  }
  if (job.status === 'error') return { state: 'failed', reason: `Gladia error ${job.error_code ?? ''}`.trim() };
  if (job.status !== 'done') return { state: 'working' };
  const transcript = job.result?.transcription?.full_transcript?.trim();
  return transcript ? { state: 'done', transcript } : { state: 'failed', reason: 'Gladia found no speech', expected: true };
}
