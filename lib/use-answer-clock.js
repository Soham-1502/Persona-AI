"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const ANSWER_SECONDS = 30;

/** The time left to answer. Counted in milliseconds, so that quick clicks give no free time. */
export function createAnswerClock(seconds = ANSWER_SECONDS, now = () => Date.now()) {
  const full = seconds * 1000;
  let left = full;
  let since = null; // when it last started, or null while it stands
  let ended = false;

  const msLeft = () => (since === null ? left : Math.max(0, left - (now() - since)));

  return {
    msLeft,
    secondsLeft: () => Math.ceil(msLeft() / 1000),
    start() {
      if (since === null && left > 0) since = now();
    },
    pause() {
      left = msLeft();
      since = null;
    },
    reset() {
      left = full;
      since = null;
      ended = false;
    },
    /** True once, when the time has run out. */
    takeExpiry() {
      if (ended || msLeft() > 0) return false;
      ended = true;
      return true;
    },
    get running() {
      return since !== null;
    },
  };
}

/** The clock for a page: `onZero` is called once when the time runs out while it counts. */
export function useAnswerClock(onZero) {
  const [clock] = useState(() => createAnswerClock());
  const [secondsLeft, setSecondsLeft] = useState(ANSWER_SECONDS);
  const timer = useRef(null);
  const zero = useRef(onZero);
  useEffect(() => {
    zero.current = onZero;
  });

  // Draws the time, and comes back when the shown second changes
  const tick = useCallback(
    function tick() {
      clearTimeout(timer.current);
      setSecondsLeft(clock.secondsLeft());
      if (clock.takeExpiry()) {
        clock.pause();
        zero.current?.();
      } else if (clock.running) {
        timer.current = setTimeout(tick, clock.msLeft() % 1000 || 1000);
      }
    },
    [clock],
  );

  const start = useCallback(() => {
    clock.start();
    tick();
  }, [clock, tick]);
  const pause = useCallback(() => {
    clock.pause();
    clearTimeout(timer.current);
    setSecondsLeft(clock.secondsLeft());
  }, [clock]);
  const reset = useCallback(() => {
    clock.reset();
    tick();
  }, [clock, tick]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const secondsLeftNow = useCallback(() => clock.secondsLeft(), [clock]);

  return { start, pause, reset, secondsLeft, secondsLeftNow };
}
