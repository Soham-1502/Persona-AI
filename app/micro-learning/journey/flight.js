// The flight into a planet. The galaxy grows the planet's colour over the screen, and the page
// that follows starts under that colour.
let colour = null;

export function departWith(next) {
  colour = next;
}

/** The colour to arrive from, or null when the page was not reached by flying. */
export function arrivalColour() {
  return colour;
}

export function arrived() {
  colour = null;
}
