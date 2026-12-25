// A few workers that take jobs in turn. A worker per job was simpler, but Safari keeps a stopped worker's WebAssembly memory
// for as long as the page lives: thirteen of them held 690 MB on a phone.
export const touch = matchMedia('(pointer: coarse)').matches;
/** How many of the page's workers may do one kind of work at once (`most` on a desktop, 3 on a phone). */
export const hands = (most: number): number => Math.max(1, Math.min(touch ? 3 : most, (navigator.hardwareConcurrency || 4) - 1));

export class Crew {
  private idle: Worker[] = [];
  private queue: ((w: Worker) => void)[] = [];
  private hired = 0;
  private readonly hire: () => Worker;
  private readonly size: number;
  constructor(hire: () => Worker, size: number) {
    this.hire = hire;
    this.size = size;
  }

  /** Runs `job` on a worker as soon as one is free. */
  async run<T>(job: (w: Worker) => Promise<T>): Promise<T> {
    const w = this.idle.pop() ?? (this.hired < this.size ? (this.hired++, this.hire()) : await new Promise<Worker>((r) => this.queue.push(r)));
    try {
      return await job(w);
    } finally {
      const next = this.queue.shift();
      if (next) next(w);
      else this.idle.push(w);
    }
  }

  /** No more jobs are coming. */
  dismiss(): void {
    for (const w of this.idle.splice(0)) w.terminate();
  }
}
