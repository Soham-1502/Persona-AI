// Pip floats over the page, so it steps out of the way whenever it would lie over a control.
// An embedded player has its own controls in its corners, which can't be seen from outside
const CONTROLS = 'button, a[href], input, select, textarea, iframe, [role="button"], [role="radio"]';

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * Watches the parts of `dock` marked with data-part, and marks those that cover a control
 * with data-covering. Returns how to stop.
 */
export function stayClear(dock) {
  let frame = 0;

  const check = () => {
    frame = 0;
    const parts = [...dock.querySelectorAll("[data-part]")];
    if (!parts.length) return;
    const boxes = [...document.querySelectorAll(CONTROLS)]
      .filter((control) => !dock.contains(control) && control.checkVisibility({ visibilityProperty: true }))
      .map((control) => control.getBoundingClientRect())
      .filter((box) => box.width && box.height);
    for (const part of parts) {
      const own = part.getBoundingClientRect();
      part.toggleAttribute("data-covering", boxes.some((box) => overlaps(own, box)));
    }
  };
  const soon = () => {
    frame ||= requestAnimationFrame(check);
  };

  // Scrolling and resizing move things at once; pages that load or change are caught by the timer
  window.addEventListener("scroll", soon, { capture: true, passive: true });
  window.addEventListener("resize", soon);
  const timer = setInterval(() => document.hidden || soon(), 400);
  soon();

  return () => {
    window.removeEventListener("scroll", soon, { capture: true });
    window.removeEventListener("resize", soon);
    clearInterval(timer);
    cancelAnimationFrame(frame);
  };
}
