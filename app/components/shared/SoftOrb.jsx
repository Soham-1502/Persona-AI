// A soft blurred colour spot. It looks like a circle with `filter: blur()`, but it is
// drawn as a plain gradient, so moving or fading it costs almost nothing.

// How much colour is left at each distance from the edge, counted in blur widths
const FADE = [[-2, 98], [-1.5, 93], [-1, 84], [-0.5, 69], [0, 50], [0.5, 31], [1, 16], [1.5, 7], [2, 2], [2.4, 0]];
const REACH = 2.4;

export default function SoftOrb({ size, width = size, height = size, blur, color, className = '', style }) {
  const radius = (width + height) / 4;
  const stops = FADE
    .map(([distance, strength]) => [((radius + distance * blur) / (radius + REACH * blur)) * 100, strength])
    .filter(([position]) => position >= 0)
    .map(([position, strength]) => `color-mix(in srgb, ${color} ${strength}%, transparent) ${position.toFixed(1)}%`);

  return (
    <div aria-hidden className={`soft-orb pointer-events-none ${className}`} style={{ width, height, ...style }}>
      <div
        style={{
          position: 'absolute',
          inset: -REACH * blur,
          background: `radial-gradient(closest-side, ${stops.join(', ')})`,
        }}
      />
    </div>
  );
}
