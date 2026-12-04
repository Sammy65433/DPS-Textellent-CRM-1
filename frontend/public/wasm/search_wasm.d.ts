/* tslint:disable */
/* eslint-disable */

/**
 * Analytics KPIs, chart rows, and metric tiles in one JSON object.
 */
export function compute_analytics(contacts_json: string, campaigns_json: string, appointments_json: string, messages_json: string, emails_json: string, templates_json: string, start_ms: number, end_ms: number, tz_offset_min: number): string;

/**
 * Aggregate everything the dashboard renders into one JSON object.
 */
export function compute_dashboard_stats(contacts_json: string, messages_json: string, campaigns_json: string, emails_json: string, appointments_json: string, today_key: string, now_ms: number, tz_offset_min: number): string;

/**
 * Per-step drip send timestamps (epoch ms) for a given enrollment time.
 */
export function compute_drip_preview(steps_json: string, enrolled_at_ms: number): string;

/**
 * Contact indices matching a search + message filter, in input order.
 */
export function filter_conversations(contacts_json: string, messages_json: string, search: string, filter: string): string;

/**
 * Bookable slot strings for a date — mirrors the DPS backend exactly.
 */
export function generate_slots(date: string, bookings_json: string, today_key: string): string;

/**
 * Parse CSV text into `{ headers: string[], rows: string[][], count: number }`.
 */
export function parse_csv(csv_text: string): string;

/**
 * The same matches as `search_contacts`, ordered best-match-first.
 */
export function rank_contacts(query: string, contacts_json: string): string;

/**
 * Indices of contacts matching `query`, in input order.
 */
export function search_contacts(query: string, contacts_json: string): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly compute_analytics: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => [number, number];
    readonly compute_dashboard_stats: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => [number, number];
    readonly compute_drip_preview: (a: number, b: number, c: number) => [number, number];
    readonly filter_conversations: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number];
    readonly generate_slots: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly parse_csv: (a: number, b: number) => [number, number];
    readonly rank_contacts: (a: number, b: number, c: number, d: number) => [number, number];
    readonly search_contacts: (a: number, b: number, c: number, d: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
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
