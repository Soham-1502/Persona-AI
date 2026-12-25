import { NextResponse } from 'next/server';
import { ApiError, requireUser, route } from '@/lib/api';
import { videoIdField } from '@/lib/micro-learning';

// Title and description of one YouTube video
export const GET = route(async (req) => {
  await requireUser(req, { name: 'youtube', limit: 300 });
  const videoId = videoIdField(new URL(req.url).searchParams.get('videoId'));

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new Error('YOUTUBE_API_KEY is not set');

  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}&key=${apiKey}`,
    { next: { revalidate: 3600 } }
  );
  if (!res.ok) throw new Error(`YouTube API video error: ${res.status}`);
  const snippet = (await res.json()).items?.[0]?.snippet;
  if (!snippet) throw new ApiError(404, 'Video not found');

  return NextResponse.json({ title: snippet.title, description: snippet.description });
});
