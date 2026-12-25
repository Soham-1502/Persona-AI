// Faint film grain over the page, drawn from one small repeated picture
export default function NoiseLayer({ opacity = 0.03 }) {
  return (
    <div
      aria-hidden
      className="absolute inset-0 pointer-events-none"
      style={{ opacity, backgroundImage: 'url(/images/noise.png)' }}
    />
  );
}
