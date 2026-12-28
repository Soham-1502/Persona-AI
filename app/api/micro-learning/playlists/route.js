// app/api/playlists/route.js
import { NextResponse } from 'next/server';
import { ApiError, requireUser, route } from '@/lib/api';

export const GET = route(async (request) => {
  await requireUser(request, { name: 'youtube', limit: 300 });

  const ids = (new URL(request.url).searchParams.get('ids') || '').split(',').map(id => id.trim()).filter(Boolean);
  if (!ids.length || ids.length > 200 || !ids.every(id => /^[\w-]{10,60}$/.test(id))) {
    throw new ApiError(400, 'Invalid playlist IDs');
  }

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) throw new Error('YOUTUBE_API_KEY is not set');

  const results = [];
  let failed = 0;

  // Batch in groups of 50 (YouTube limit for 'playlists' endpoint)
  for (let i = 0; i < ids.length; i += 50) {
    const batchIds = ids.slice(i, i + 50).join(',');
    const url = `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&id=${batchIds}&maxResults=50&key=${apiKey}`;

    try {
      const res = await fetch(url, {
        next: { revalidate: 3600 }, // Cache for 1 hour
      });

      if (!res.ok) {
        console.error(`YouTube API error for batch ${i}: ${res.status} ${res.statusText}`);
        failed++;
        continue; // Skip failed batch, continue with others
      }

      const data = await res.json();

      if (data.items && Array.isArray(data.items)) {
        results.push(...data.items);
      }
    } catch (error) {
      console.error(`Fetch error for batch ${i}:`, error);
      failed++;
      // Continue to next batch instead of failing whole request
    }
  }

  // An empty list would read as "there are no playlists"
  if (failed && !results.length) throw new Error('YouTube did not answer for the playlists');

  // Return clean array of playlist objects
  return NextResponse.json(results);
});
