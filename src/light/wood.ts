// Leave the dawn bank and the approved low evening sun alone.
export function dayWood(shade: number, sunY: number) {
  const t = Math.max(0, Math.min(1, (sunY - .25) / .08));
  return shade * t * t * (3 - 2 * t);
}

// Both film and ACES open with shade. Retain a little adaptation in daylight.
export function eyeShade(shade: number, sunY: number) {
  return shade - .8 * dayWood(shade, sunY);
}
