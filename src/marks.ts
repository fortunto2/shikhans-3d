/** When each stage of the start was over, in seconds from the navigation (sent to the counter: webgpu-start.ts). A stage has its own mark: one log line after several awaits blamed the last of them. */
export const startMarks: Record<string, number> = {};
export const mark = (name: string): void => {
  startMarks[name] ??= Math.round(performance.now() / 100) / 10;
};
/** Marks `name` once `work` is done (a failure surfaces where the work itself is awaited). */
export const markWhen = (name: string, work: Promise<unknown>): void => void work.then(() => mark(name), () => {});
