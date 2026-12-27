"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch } from "@/lib/auth-client";

const empty = (id) => ({ id, videos: [], token: null, started: false, error: "" });
const hasMore = (list) => !list.started || Boolean(list.token);

/** A playlist's videos, read 50 at a time. */
export function usePlaylist(playlistId) {
  const [state, setState] = useState(() => empty(playlistId));
  const held = useRef(state);
  const pending = useRef(null);

  const keep = (next) => {
    held.current = next;
    setState(next);
    return next;
  };

  /** Reads the next page. Returns the list as it then is. */
  const loadMore = useCallback(() => {
    if (pending.current?.id === playlistId) return pending.current.work;
    const now = held.current.id === playlistId ? held.current : empty(playlistId);
    if (!playlistId || !hasMore(now)) return Promise.resolve(now);

    const work = (async () => {
      try {
        const token = now.token ? `&pageToken=${encodeURIComponent(now.token)}` : "";
        const res = await authFetch(`/api/micro-learning/playlist-details?playlistId=${encodeURIComponent(playlistId)}${token}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.message);
        const seen = new Set(now.videos.map((video) => video.id));
        const videos = [...now.videos, ...data.videos.filter((video) => !seen.has(video.id))];
        return keep({ id: playlistId, videos, token: data.nextPageToken, started: true, error: "" });
      } catch {
        return keep({ ...now, error: "The lessons couldn't be loaded." });
      } finally {
        pending.current = null;
      }
    })();
    pending.current = { id: playlistId, work };
    return work;
  }, [playlistId]);

  /** Reads pages until `enough(videos)` is true, or there are no more. */
  const loadUntil = useCallback(
    async (enough) => {
      let list = await loadMore();
      while (!list.error && hasMore(list) && !enough(list.videos)) list = await loadMore();
      return list;
    },
    [loadMore],
  );

  useEffect(() => {
    if (held.current.id !== playlistId || !held.current.started) loadMore();
  }, [playlistId, loadMore]);

  const list = state.id === playlistId ? state : empty(playlistId);
  return {
    videos: list.videos,
    error: list.error,
    started: list.started,
    more: Boolean(playlistId) && hasMore(list),
    loadMore,
    loadUntil,
  };
}
