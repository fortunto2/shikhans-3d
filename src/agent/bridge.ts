import type { z } from 'zod';

export type Call = (input?: unknown) => Promise<unknown>;
export interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  execute(input: unknown): Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }>;
}
type Context = { modelContext?: { registerTool(tool: Tool): void } };

export function context(doc: object, nav: object) {
  const local = (doc as Context).modelContext;
  return local?.registerTool ? local : (nav as Context).modelContext;
}

export function tool<S extends z.ZodType>(name: string, description: string, schema: S, run: (v: z.output<S>) => unknown) {
  const call: Call = async (input = {}) => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw Error((issue.path.join('.') || name) + ': ' + issue.message);
    }
    return run(parsed.data);
  };
  return { name, description, schema, call };
}

const installed = new WeakSet<object>();
export function register(ctx: Context['modelContext'], tools: ReturnType<typeof tool>[], json: (s: z.ZodType) => object) {
  if (!ctx?.registerTool || installed.has(ctx)) return;
  installed.add(ctx);
  for (const {name, description, schema, call} of tools) {
    ctx.registerTool({
      name, description, inputSchema: json(schema),
      async execute(input) {
        try {
          return { content: [{type: 'text', text: JSON.stringify(await call(input))}] };
        } catch (error) {
          return { isError: true, content: [{type: 'text', text: error instanceof Error ? error.message : 'Tool failed.'}] };
        }
      },
    });
  }
}

export function onInput(host: Window, stop: () => void) {
  const controller = new AbortController();
  const options = { capture: true, passive: true, signal: controller.signal };
  for (const event of ['keydown','touchstart','touchmove','pointerdown','mousedown','wheel','blur'])
    host.addEventListener(event, stop, options);
  for (const event of ['pointermove','mousemove'] as const) host.addEventListener(event, e => {
    if (e.buttons || host.document?.pointerLockElement) stop();
  }, options);
  return () => controller.abort();
}
