/* tslint:disable */
/* eslint-disable */

export class Hold {
    free(): void;
    [Symbol.dispose](): void;
    constructor();
    replay(seed: number, json: string): string;
    routes(): string;
}

export class Swarm {
    free(): void;
    [Symbol.dispose](): void;
    advance(dt: number, red: number, blue: number): void;
    counters(): number;
    constructor(n: number, seed: number);
    positions(): number;
}

export function play(seed: number, json: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_hold_free: (a: number, b: number) => void;
    readonly __wbg_swarm_free: (a: number, b: number) => void;
    readonly hold_new: () => number;
    readonly hold_replay: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly hold_routes: (a: number) => [number, number];
    readonly play: (a: number, b: number, c: number) => [number, number, number, number];
    readonly swarm_advance: (a: number, b: number, c: number, d: number) => void;
    readonly swarm_counters: (a: number) => number;
    readonly swarm_new: (a: number, b: number) => number;
    readonly swarm_positions: (a: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
