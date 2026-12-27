import { NextResponse } from 'next/server';
import { ApiError, requireUser, route } from '@/lib/api';

const YOUTUBE = 'https://www.googleapis.com/youtube/v3';

/** One page of a playlist, 50 videos at most. `nextPageToken` asks for the following page. */
export const GET = route(async (request) => {
  await requireUser(request, { name: 'youtube', limit: 300 });
  const query = new URL(request.url).searchParams;
  const playlistId = query.get('playlistId') || '';
  const pageToken = query.get('pageToken') || '';
  if (!/^[\w-]{10,60}$/.test(playlistId)) throw new ApiError(400, 'Invalid playlistId');
  if (pageToken && !/^[\w-]{1,200}$/.test(pageToken)) throw new ApiError(400, 'Invalid pageToken');

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new Error('YOUTUBE_API_KEY is not set');

  // 1. The videos in this page of the playlist
  const itemsRes = await fetch(
    `${YOUTUBE}/playlistItems?part=contentDetails&maxResults=50&playlistId=${playlistId}${pageToken ? `&pageToken=${pageToken}` : ''}&key=${apiKey}`,
    { next: { revalidate: 3600 } }
  );
  if (!itemsRes.ok) throw new Error(`YouTube API items error: ${itemsRes.status}`);
  const itemsData = await itemsRes.json();
  const ids = [...new Set((itemsData.items || []).map((item) => item.contentDetails.videoId))];
  const page = { nextPageToken: itemsData.nextPageToken || null };
  if (!ids.length) return NextResponse.json({ videos: [], channelLogos: {}, ...page });

  // 2. Their length and title. Removed and private videos are not in the answer.
  const videosRes = await fetch(
    `${YOUTUBE}/videos?part=snippet,contentDetails,statistics&id=${ids.join(',')}&key=${apiKey}`,
    { next: { revalidate: 3600 } }
  );
  if (!videosRes.ok) throw new Error(`YouTube API videos error: ${videosRes.status}`);
  const found = new Map(((await videosRes.json()).items || []).map((video) => [video.id, video]));
  const videos = ids.map((id) => found.get(id)).filter(Boolean);

  // 3. Channel logos
  const channelLogos = {};
  const channelIds = [...new Set(videos.map((v) => v.snippet.channelId))];
  if (channelIds.length) {
    const channelsRes = await fetch(`${YOUTUBE}/channels?part=snippet&id=${channelIds.join(',')}&key=${apiKey}`, {
      next: { revalidate: 86400 },
    });
    if (channelsRes.ok) {
      const channelsData = await channelsRes.json();
      channelsData.items?.forEach((ch) => {
        channelLogos[ch.id] = ch.snippet.thumbnails?.default?.url || '';
      });
    }
  }

  return NextResponse.json({ videos, channelLogos, ...page });
});
