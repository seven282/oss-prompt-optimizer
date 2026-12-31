/**
 * State persistence for the auto-iteration system (1.8.1).
 *
 * Persists run statistics, the episode log (privacy-cropped), and recent
 * events to a single JSON file under the harness home
 * (`~/.dsh/oss-prompt-optimizer/state.json` by default, `stateFile` to
 * override). Loading is best-effort: a missing or corrupt file yields an
 * empty state without throwing. Writes are atomic (tmp file + rename) and
 * debounced by the caller; `flushSync` covers plugin disposal.
 *
 * Pure helpers (`serializeState`/`parseState`/`cropEpisodes`/`cropEvents`)
 * are harness-independent and unit-testable standalone.
 *
 * @module persistence
 */
import type { CroppedEpisode, Episode } from './episode.js';
import type { StatusEvent } from './status.js';
import type { OptimizeStats } from './optimizer.js';
import type { EvalRun } from './eval.js';
import { type LearningState } from './learning.js';
import { type PromptHistoryEntry } from './history.js';
import { type ProjectProfile } from './profile.js';
/** Schema version — bump when the on-disk shape changes (old files ignored). */
export declare const PERSIST_VERSION = 1;
/** Upper bound on persisted episodes. */
export declare const PERSIST_MAX_EPISODES = 200;
/** Upper bound on persisted recent events. */
export declare const PERSIST_MAX_EVENTS = 20;
/**
 * Upper bound on persisted evaluation runs (1.11.0).
 *
 * Added to version 1 instead of bumping it: an older file simply lacks the
 * field, and discarding a user's episodes and statistics to store eval history
 * would be a bad trade.
 */
export declare const PERSIST_MAX_EVAL_RUNS = 10;
/**
 * Byte ceiling for the state file on load (batch 4 P2). The writer caps
 * every array it stores, so a file past this size is foreign or corrupt;
 * it is ignored whole instead of being read into memory unbounded.
 */
export declare const PERSIST_MAX_BYTES: number;
/** Full persisted state document. */
export interface PersistData {
    version: typeof PERSIST_VERSION;
    updatedAt: number;
    stats: OptimizeStats;
    episodes: CroppedEpisode[];
    events: StatusEvent[];
    /** Evaluation runs, oldest first (1.11.0). */
    evalRuns: EvalRun[];
    /** The recorded baseline run, or `null` (1.11.0). */
    evalBaseline: EvalRun | null;
    /**
     * Contextual-bandit posteriors (2026-11-22). Additive: a state file written
     * before learning shipped simply lacks it and starts from a fresh prior.
     * The value is a plain JSON object of numeric Beta parameters — no text.
     */
    banditState?: LearningState;
    /**
     * Opt-in prompt history (batch 5, additive). Raw input/output text —
     * present only when the user enabled `historyEnabled`; same 0600 file.
     */
    promptHistory?: PromptHistoryEntry[];
    /**
     * Last extracted project profile (enhanceMode stage one, additive). Only
     * the deterministic stack/terms/conventions lists - never instruction
     * text. Present when a profile was extracted since the last clear.
     */
    enhanceProfile?: ProjectProfile | null;
}
/** Serialize a state document to the on-disk JSON string. */
export declare function serializeState(data: PersistData): string;
/** Parse a state document; returns null for missing/corrupt/mismatched data. */
export declare function parseState(text: string): PersistData | null;
/** Crop episodes: strip the instruction text (privacy), keep the newest N. */
export declare function cropEpisodes(episodes: readonly Episode[], max?: number): CroppedEpisode[];
/** Crop recent events to the newest N. */
export declare function cropEvents(events: readonly StatusEvent[], max?: number): StatusEvent[];
/**
 * File-backed persistence. `loadSync` is called once at construction;
 * `save` is debounced by the caller; `flushSync` is the disposal fallback.
 */
export declare class FilePersistence {
    private readonly filePath;
    constructor(filePath: string);
    /** Read and parse the state file; null when missing or corrupt. */
    loadSync(): PersistData | null;
    /** Write atomically (tmp file + rename) so a crash never leaves a half file. */
    save(data: PersistData): boolean;
    /** Disposal-time flush: the same synchronous write. */
    flush(data: PersistData): boolean;
}
/**
 * Persistence adapter contract: load once at startup, save debounced,
 * flush at disposal. The noop adapter restores the pre-1.8.1 in-memory
 * behavior (persistState: false).
 */
export interface PersistAdapter {
    loadSync(): PersistData | null;
    save(data: PersistData): boolean;
    flush(data: PersistData): boolean;
}
/**
 * Resolve the harness home, mirroring `dsh-home-paths.resolveDshHome()`
 * (`$DSH_HOME` wins, then `~/.dsh`) without adding a dependency.
 */
export declare function resolveStateDir(configuredStateFile?: string): string | null;
/** Create the adapter; `persistState: false` yields the noop adapter. */
export declare function createPersistence(persistState: boolean, stateFile?: string): PersistAdapter;
