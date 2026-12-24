/**
 * Opt-in prompt history / favorites (batch 5, default off).
 * Entries hold raw input+output text, so recording requires explicit
 * opt-in; storage rides state.json (0600) with hard caps below.
 * @see docs/configuration.md
 */
/** Hard ceiling on stored entries regardless of configuration. */
export declare const HISTORY_MAX_ENTRIES = 200;
/** Per-field character ceiling; longer text is cropped with a marker. */
export declare const HISTORY_ENTRY_MAX_CHARS = 16000;
export interface PromptHistoryEntry {
    id: string;
    ts: number;
    method: 'optimize' | 'iterate';
    input: string;
    output: string;
    favorite: boolean;
}
/** Deterministic short id from timestamp + content lengths (no text leaked). */
export declare function historyEntryId(ts: number, input: string, output: string): string;
/** Build one entry, cropping oversized fields. */
export declare function makeHistoryEntry(method: 'optimize' | 'iterate', input: string, output: string, ts?: number): PromptHistoryEntry;
/**
 * Append with caps: newest wins, oldest non-favorite evicted first.
 * Favorites are never auto-evicted; when every slot is a favorite the
 * new entry is dropped instead of silently deleting a kept prompt.
 */
export declare function appendHistory(entries: readonly PromptHistoryEntry[], entry: PromptHistoryEntry, maxEntries: number): PromptHistoryEntry[];
/** Sanitize untrusted persisted entries (hand-edited state file). */
export declare function parseHistoryEntries(raw: unknown): PromptHistoryEntry[];
/** Toggle favorite by id; returns the updated entry or undefined. */
export declare function toggleFavorite(entries: PromptHistoryEntry[], id: string): PromptHistoryEntry | undefined;
/** One-line preview for list rendering (whitespace collapsed, capped). */
export declare function historyPreview(entry: PromptHistoryEntry, maxChars?: number): string;
