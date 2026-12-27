// What makes every Pip on the page come alive: one shared pointer listener that turns eyes and
// face, and blinking at uneven times. It writes straight to the SVG, without React renders.

const pips = new Set();
let pointer = null;
let frame = 0;

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const awake = (pip) => pip.seen && !document.hidden;

function look() {
  frame = 0;
  if (!pointer || still()) return;
  // All positions are read before anything is written
  const turns = [...pips].filter(awake).map((pip) => {
    const box = pip.svg.getBoundingClientRect();
    const x = pointer.x - (box.left + box.width / 2);
    const y = pointer.y - (box.top + box.height / 2);
    const distance = Math.hypot(x, y) || 1;
    const reach = Math.min(1, distance / 250) / distance;
    return [pip, x * reach, y * reach];
  });
  for (const [pip, x, y] of turns) {
    pip.face?.setAttribute("transform", `translate(${(x * 3).toFixed(2)} ${(y * 2.4).toFixed(2)})`);
    for (const pupil of pip.svg.querySelectorAll("[data-pupil]")) {
      pupil.setAttribute("transform", `translate(${(x * 2.6).toFixed(2)} ${(y * 3).toFixed(2)})`);
    }
  }
}

/** Turns every Pip towards a point on the screen, as if the pointer were there. */
export function lookAt(x, y) {
  pointer = { x, y };
  frame ||= requestAnimationFrame(look);
}

function follow(event) {
  pointer = { x: event.clientX, y: event.clientY };
  frame ||= requestAnimationFrame(look);
}

function blinkLater(pip) {
  clearTimeout(pip.timer);
  if (!awake(pip) || still()) return;
  pip.timer = setTimeout(
    () => {
      pip.svg.setAttribute("data-blink", "");
      pip.timer = setTimeout(() => {
        pip.svg.removeAttribute("data-blink");
        blinkLater(pip);
      }, 130);
    },
    1800 + Math.random() * 4200,
  );
}

/** Off screen or in a hidden tab, nothing runs. */
function rest(pip) {
  pip.svg.toggleAttribute("data-idle", !awake(pip));
  pip.svg.removeAttribute("data-blink");
  blinkLater(pip);
}

const restAll = () => pips.forEach(rest);

let dropped = false;

/** Starts one Pip. Returns how to stop it. */
export function bringToLife(svg) {
  const pip = { svg, face: svg.querySelector("[data-face]"), seen: true, timer: 0 };
  if (!pips.size) {
    window.addEventListener("pointermove", follow, { passive: true });
    window.addEventListener("pointerdown", follow, { passive: true });
    document.addEventListener("visibilitychange", restAll);
  }
  pips.add(pip);

  // The first Pip after the page loads drops in
  if (!dropped) {
    dropped = true;
    svg.setAttribute("data-drop", "");
  }

  const watcher = new IntersectionObserver(([entry]) => {
    pip.seen = entry.isIntersecting;
    rest(pip);
  });
  watcher.observe(svg);
  blinkLater(pip);

  return () => {
    watcher.disconnect();
    clearTimeout(pip.timer);
    pips.delete(pip);
    if (pips.size) return;
    window.removeEventListener("pointermove", follow);
    window.removeEventListener("pointerdown", follow);
    document.removeEventListener("visibilitychange", restAll);
    cancelAnimationFrame(frame);
    frame = 0;
  };
}
