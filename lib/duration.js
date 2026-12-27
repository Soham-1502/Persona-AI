/** YouTube's "PT1H2M3S" as a clock time: 1:02:03. */
export function clockTime(iso) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? "");
  if (!match) return "";
  const [, hours, minutes = 0, seconds = 0] = match;
  const two = (value) => String(value).padStart(2, "0");
  return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${Number(minutes)}:${two(seconds)}`;
}
