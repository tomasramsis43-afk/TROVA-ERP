/**
 * Height of a login particle `elapsed` ms after its animation started: it rises from
 * just below the bottom (height + 10) to just above the top (−10) once per `duration`,
 * starting `phase` (0..1) of the way through. Mirrors the native animation so a touch
 * can find the particles near the finger without reading native values.
 */
export function dotY(d: { duration: number; phase: number }, height: number, elapsed: number): number {
  const t = (d.phase + elapsed / d.duration) % 1;
  return height + 10 - t * (height + 20);
}
