import { after, NextResponse } from 'next/server';
import { ApiError, readJson, requireUser, route } from '@/lib/api';
import { checkTranscription } from '@/lib/gladia';
import { videoIdField } from '@/lib/micro-learning';
import { JOB_LIMIT, START_LIMIT, claim, fail, fromCaptions, prepare, saveText } from '@/lib/video-text';
import TranscriptJob from '@/models/TranscriptJob';
import VideoQuiz from '@/models/VideoQuiz';

// Gemini may take 150 seconds after the answer has gone out
export const maxDuration = 300;

const ready = () => NextResponse.json({ status: 'ready' });
const working = () => NextResponse.json({ status: 'working' });
// 422: this video has no quiz. 503: the services failed, and another try may work.
const noQuiz = (silent) =>
  silent
    ? new ApiError(422, "There's no quiz for this video, because it has too little speech.")
    : new ApiError(503, "We couldn't prepare the quiz right now. Please try again in a few minutes.");
const olderThan = (date, limit) => Date.now() - date.getTime() > limit;

// Starts the work on a video's words
export const POST = route(async (req) => {
  await requireUser(req, { name: 'transcript', limit: 30 });
  const videoId = videoIdField((await readJson(req)).videoId);
  if (await VideoQuiz.exists({ videoId })) return ready();

  const captions = await fromCaptions(videoId);
  if (captions.text) {
    await saveText(videoId, captions.text);
    return ready();
  }

  const startedAt = await claim(videoId);
  if (!startedAt) {
    const job = await TranscriptJob.findById(videoId).lean();
    if (job?.status === 'failed') throw noQuiz(job.silent);
    return working();
  }
  after(() => prepare(videoId, startedAt, captions.reason));
  return working();
});

// Asks how it is going, once and without waiting
export const GET = route(async (req) => {
  await requireUser(req, { name: 'transcript-status', limit: 400 });
  const videoId = videoIdField(new URL(req.url).searchParams.get('videoId'));
  if (await VideoQuiz.exists({ videoId })) return ready();

  const job = await TranscriptJob.findById(videoId).lean();
  if (!job || job.status === 'failed') throw noQuiz(job?.silent);
  if (!job.gladiaId) {
    if (olderThan(job.startedAt, START_LIMIT)) throw noQuiz(false);
    return working();
  }

  const result = await checkTranscription(job.gladiaId);
  if (result.state === 'done') {
    await saveText(videoId, result.transcript);
    return ready();
  }
  if (result.state === 'working' && !olderThan(job.startedAt, JOB_LIMIT)) return working();

  const silent = Boolean(result.expected);
  await fail({ _id: videoId, gladiaId: job.gladiaId }, { ...job.reasons, gladia: result.reason ?? 'it took too long' }, silent);
  throw noQuiz(silent);
});
