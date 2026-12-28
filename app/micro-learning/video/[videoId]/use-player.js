"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Calls `made(YT)` once YouTube's player code is there. Returns a way to stop waiting.
function withYouTube(made) {
  if (!window.YT && !document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.body.appendChild(tag);
  }
  const timer = setInterval(() => {
    if (!window.YT?.Player) return;
    clearInterval(timer);
    made(window.YT);
  }, 100);
  return () => clearInterval(timer);
}

/** A YouTube player for one video, inside `hostRef`. */
export function usePlayer(videoId, onEnded) {
  const hostRef = useRef(null);
  const [player, setPlayer] = useState(null); // there once YouTube says it is ready
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [finished, setFinished] = useState(false); // has ended at least once
  const [broken, setBroken] = useState(false);
  const whenEnded = useRef(onEnded);
  useEffect(() => {
    whenEnded.current = onEnded;
  });

  useEffect(() => {
    let made = null;
    const stopWaiting = withYouTube((YT) => {
      // YouTube replaces this element, so it is one that React doesn't know about
      const target = document.createElement("div");
      hostRef.current.appendChild(target);
      made = new YT.Player(target, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          modestbranding: 1,
          rel: 0,
          iv_load_policy: 3,
          cc_load_policy: 0,
          origin: window.location.origin,
          disablekb: 1,
        },
        events: {
          onReady: () => setPlayer(made),
          onStateChange: ({ data }) => {
            setPlaying(data === YT.PlayerState.PLAYING);
            if (data === YT.PlayerState.PLAYING) setEnded(false);
            if (data === YT.PlayerState.ENDED) {
              setEnded(true);
              setFinished(true);
              whenEnded.current();
            }
          },
          onError: () => setBroken(true),
        },
      });
    });
    const host = hostRef.current;
    return () => {
      stopWaiting();
      made?.destroy?.();
      host.replaceChildren();
    };
  }, [videoId]);

  const seek = useCallback(
    (seconds) => {
      if (!player) return;
      const length = player.getDuration?.() || Infinity;
      player.seekTo(Math.min(length, Math.max(0, seconds)), true);
      setEnded(false);
    },
    [player],
  );

  const toggle = useCallback(() => {
    if (!player) return;
    if (player.getPlayerState() === window.YT.PlayerState.PLAYING) player.pauseVideo();
    else player.playVideo();
  }, [player]);

  const now = useCallback(() => player?.getCurrentTime?.() || 0, [player]);

  return { hostRef, player, playing, ended, finished, broken, seek, toggle, now };
}
