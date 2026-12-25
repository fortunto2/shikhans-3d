// The display's refresh rate, from the browser's own frames. It starts with the module, during the loading: the main
// thread is mostly free then (the work is in workers), so frames come at the display's rate. Later, a GPU that can't keep
// up would read as a slower display (the performance panel's "display ~100 Hz" on a 144 Hz screen), so the highest rate
// seen stays. Its use: auto quality's budget (a 60 Hz laptop was held to 144 Hz's 5.5 ms, and could never get under it).
const RATES = [30, 60, 75, 90, 100, 120, 144, 165, 240];
const WINDOW = 60, RUN = 12; // frames

let hz = 60, last = 0;
const dts: number[] = [];
function tick(now: number): void {
  if (last && now - last < 200) dts.push(now - last); // (not a hidden tab's gap)
  last = now;
  if (dts.length >= WINDOW) {
    // (the quickest dozen in a row, by its mean: single frames jitter by a millisecond or two, and a Mac's 120 Hz read as 144
    // and 165)
    let sum = 0, fast = Infinity;
    for (let i = 0; i < WINDOW; i++) {
      sum += dts[i] - (i >= RUN ? dts[i - RUN] : 0);
      if (i >= RUN - 1) fast = Math.min(fast, sum / RUN);
    }
    const rate = RATES.reduce((a, b) => (Math.abs(b - 1000 / fast) < Math.abs(a - 1000 / fast) ? b : a));
    if (rate > hz) hz = rate;
    dts.length = 0;
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/** The highest refresh rate seen so far (Hz; 60 until something faster is). */
export const refreshRate = (): number => hz;

/** The display's frames one picture may take on a fast screen, never under 60 pictures a second: 2 at 120 and 144 Hz, 4 at 240. */
export const paceOf = (rate: number): number => Math.max(1, Math.floor(rate / 60 + 0.01));

/**
 * Auto quality's GPU budget (ms): 80% of the time a picture has, the rest for the CPU and the compositor. A fast screen gets
 * 60-80 good pictures a second, not 144 poor ones: held to 144 Hz's 5.5 ms the page went down to its last tier at half the
 * resolution within 20 s, on an NVIDIA card at a third of its load (forest/fastscreen.py). `share`: a strong card's is 90%.
 */
export const budgetFor = (rate: number, share = 0.8): number => Math.round(((1000 * paceOf(rate)) / rate) * share * 10) / 10;

/**
 * Whether this display frame gets a picture: every `paceOf` frames, evenly, and every single one while the card does it in
 * `EASY` of a frame at the quality it has (back past `HARD`: the gap keeps the two from swinging).
 */
export function createPace(rate: () => number): (now: number, gpuMs: number) => boolean {
  const EASY = 0.6, HARD = 0.8, HOLD = 3000;
  let every = true, turnAt = 0, drawn = 0;
  return (now, gpuMs) => {
    const frame = 1000 / rate(), pace = paceOf(rate());
    if (pace === 1) return true;
    const fits = every ? gpuMs < HARD * frame : gpuMs > 0 && gpuMs < EASY * frame;
    if (fits === every || !turnAt) turnAt = now;
    else if (now - turnAt > HOLD) (every = fits), (turnAt = now);
    if (!every && now - drawn < (pace - 0.5) * frame) return false;
    drawn = now;
    return true;
  };
}
