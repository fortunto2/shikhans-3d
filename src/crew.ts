// A few workers that take jobs in turn. A worker per job was simpler, but Safari keeps a stopped worker's WebAssembly memory
// for as long as the page lives: thirteen of them held 690 MB on a phone.
import { collect } from './kept.ts';

export const touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch') === '1';
/** How many of the page's workers may do one kind of work at once (`most` on a desktop, 3 on a phone). */
export const hands = (most: number): number => Math.max(1, Math.min(touch ? 3 : most, (navigator.hardwareConcurrency || 4) - 1));

export class Crew {
  private idle: Worker[] = [];
  private queue: { resolve(w: Worker): void; reject(reason: Error): void }[] = [];
  private closed = false;
  private hired = 0;
  private readonly hire: () => Worker;
  private readonly size: number;
  constructor(hire: () => Worker, size: number) {
    this.hire = hire;
    this.size = size;
  }

  /** Runs `job` on a worker as soon as one is free. */
  async run<T>(job: (w: Worker) => Promise<T>): Promise<T> {
    if (this.closed) throw new Error('Crew dismissed');
    let w = this.idle.pop();
    if (!w && this.hired < this.size) {
      w = this.hire();
      collect(w);
      this.hired++;
    }
    w ??= await new Promise<Worker>((resolve, reject) => this.queue.push({ resolve, reject }));
    try {
      if (this.closed) throw new Error('Crew dismissed');
      return await job(w);
    } catch (error) {
      this.dismiss();
      throw error;
    } finally {
      const next = this.queue.shift();
      if (this.closed) w.terminate();
      else if (next) next.resolve(w);
      else this.idle.push(w);
    }
  }

  /** No more jobs are coming. */
  dismiss(): void {
    this.closed = true;
    for (const job of this.queue.splice(0)) job.reject(new Error('Crew dismissed'));
    for (const w of this.idle.splice(0)) w.terminate();
  }
}
