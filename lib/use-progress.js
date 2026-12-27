"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch, isAuthenticated } from "@/lib/auth-client";
import { PROGRESS_EVENT } from "@/lib/pip";

export function savePreferences(changes) {
  return authFetch("/api/preferences", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  }).then((res) => {
    if (!res.ok) throw new Error(`Status ${res.status}`);
  });
}

/**
 * The answer of /api/progress, or null while it loads. It also tells the server this
 * browser's time zone, so that days end at the user's midnight.
 */
export function useProgress() {
  const [progress, setProgress] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!isAuthenticated()) return;
    try {
      let res = await authFetch("/api/progress");
      if (!res.ok) throw new Error(`Status ${res.status}`);
      let data = await res.json();
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (timeZone && data.preferences.timeZone !== timeZone) {
        await savePreferences({ timeZone });
        res = await authFetch("/api/progress");
        if (res.ok) data = await res.json();
      }
      setProgress(data);
      setFailed(false);
    } catch (error) {
      console.error("Failed to load progress:", error);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load(); // eslint-disable-line react-hooks/set-state-in-effect -- state is set only after the request
    window.addEventListener(PROGRESS_EVENT, load);
    return () => window.removeEventListener(PROGRESS_EVENT, load);
  }, [load]);

  return { progress, failed, reload: load };
}
