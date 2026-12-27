import { NextResponse } from 'next/server';
import { ApiError, readJson, requireUser, route } from '@/lib/api';
import { captionsFor } from '@/lib/captions';
import { checkTranscription, startTranscription } from '@/lib/gladia';
import { videoIdField } from '@/lib/micro-learning';
import { reportError } from '@/lib/report-error';
import { safeError } from '@/lib/safe-error';
import TranscriptJob from '@/models/TranscriptJob';
import VideoQuiz from '@/models/VideoQuiz';

export const maxDuration = 60;

const MINUTE = 60 * 1000;
const START_LIMIT = 2 * MINUTE; // a claim still without a Gladia ID after this was abandoned
const JOB_LIMIT = 20 * MINUTE;
const RETRY_AFTER = 10 * MINUTE; // so that retries don't cost money each time

const ready = () => NextResponse.json({ status: 'ready' });
const working = () => NextResponse.json({ status: 'working' });
const noCaptions = () => new ApiError(502, 'This video has no captions we can use, so there is no quiz for it.');
const olderThan = (date, limit) => Date.now() - date.getTime() > limit;

// The transcript is kept on the server, so quizzes and scores never depend on text sent by a browser.
// If two requests finish together, the first one saved wins.
async function save(videoId, transcript) {
  await VideoQuiz.updateOne(
    { videoId },
    { $setOnInsert: { transcript } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  await TranscriptJob.deleteOne({ _id: videoId });
  return ready();
}

/** Takes the video for a new job. Returns the claim's start time, or null when someone else has it. */
async function claim(videoId) {
  const startedAt = new Date();
  try {
    await TranscriptJob.updateOne(
      {
        _id: videoId,
        $or: [
          { status: 'working', gladiaId: null, startedAt: { $lt: new Date(startedAt - START_LIMIT) } },
          { status: 'failed', failedAt: { $lt: new Date(startedAt - RETRY_AFTER) } },
        ],
      },
      { $set: { status: 'working', startedAt }, $unset: { gladiaId: 1, failedAt: 1 } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code === 11000) return null; // the job exists and may not be taken over
    throw error;
  }
  return startedAt;
}

// Starts the work on a video's transcript
export const POST = route(async (req) => {
  await requireUser(req, { name: 'transcript', limit: 30 });
  const videoId = videoIdField((await readJson(req)).videoId);
  if (await VideoQuiz.exists({ videoId })) return ready();

  let captions;
  try {
    captions = await captionsFor(videoId);
  } catch (error) {
    // YouTube refuses many cloud servers, so the reason is kept in the server's logs
    console.warn(`[Transcript] No captions for ${videoId}: ${safeError(error)}`);
  }
  if (captions) return save(videoId, captions);

  if (!process.env.GLADIA_API_KEY) throw noCaptions();
  const startedAt = await claim(videoId);
  if (!startedAt) {
    const job = await TranscriptJob.findById(videoId).lean();
    if (job?.status === 'failed') throw noCaptions();
    return working();
  }
  try {
    const gladiaId = await startTranscription(videoId);
    await TranscriptJob.updateOne({ _id: videoId, startedAt }, { $set: { gladiaId } });
  } catch (error) {
    await TranscriptJob.deleteOne({ _id: videoId, startedAt });
    console.warn(`[Transcript] Speech to text did not start for ${videoId}: ${safeError(error)}`);
    if (error.status !== 429) await reportError('speech to text: starting', error);
    throw noCaptions();
  }
  return working();
});

// Asks how it is going, once and without waiting
export const GET = route(async (req) => {
  await requireUser(req, { name: 'transcript-status', limit: 400 });
  const videoId = videoIdField(new URL(req.url).searchParams.get('videoId'));
  if (await VideoQuiz.exists({ videoId })) return ready();

  const job = await TranscriptJob.findById(videoId).lean();
  if (!job || job.status === 'failed') throw noCaptions();
  if (!job.gladiaId) {
    if (olderThan(job.startedAt, START_LIMIT)) throw noCaptions();
    return working();
  }

  const result = await checkTranscription(job.gladiaId);
  if (result.state === 'done') return save(videoId, result.transcript);
  if (result.state === 'working' && !olderThan(job.startedAt, JOB_LIMIT)) return working();

  const reason = result.reason ?? 'it took too long';
  console.warn(`[Transcript] Speech to text failed for ${videoId}: ${reason}`);
  if (!result.expected) await reportError('speech to text: a job', new Error(reason));
  await TranscriptJob.updateOne(
    { _id: videoId, gladiaId: job.gladiaId },
    { $set: { status: 'failed', failedAt: new Date() } },
  );
  throw noCaptions();
});
