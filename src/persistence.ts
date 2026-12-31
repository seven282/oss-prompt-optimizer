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

import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import type { CroppedEpisode, Episode } from './episode.js'
import type { StatusEvent } from './status.js'
import type { OptimizeStats } from './optimizer.js'
import type { EvalRun } from './eval.js'
import { parseLearningState, type LearningState } from './learning.js'
import { parseHistoryEntries, type PromptHistoryEntry } from './history.js'
import { sanitizeProfile, type ProjectProfile } from './profile.js'

/** Schema version — bump when the on-disk shape changes (old files ignored). */
export const PERSIST_VERSION = 1
/** Upper bound on persisted episodes. */
export const PERSIST_MAX_EPISODES = 200
/** Upper bound on persisted recent events. */
export const PERSIST_MAX_EVENTS = 20
/**
 * Upper bound on persisted evaluation runs (1.11.0).
 *
 * Added to version 1 instead of bumping it: an older file simply lacks the
 * field, and discarding a user's episodes and statistics to store eval history
 * would be a bad trade.
 */
export const PERSIST_MAX_EVAL_RUNS = 10
/**
 * Byte ceiling for the state file on load (batch 4 P2). The writer caps
 * every array it stores, so a file past this size is foreign or corrupt;
 * it is ignored whole instead of being read into memory unbounded.
 */
export const PERSIST_MAX_BYTES = 4 * 1024 * 1024

/** Full persisted state document. */
export interface PersistData {
  version: typeof PERSIST_VERSION
  updatedAt: number
  stats: OptimizeStats
  episodes: CroppedEpisode[]
  events: StatusEvent[]
  /** Evaluation runs, oldest first (1.11.0). */
  evalRuns: EvalRun[]
  /** The recorded baseline run, or `null` (1.11.0). */
  evalBaseline: EvalRun | null
  /**
   * Contextual-bandit posteriors (2026-11-22). Additive: a state file written
   * before learning shipped simply lacks it and starts from a fresh prior.
   * The value is a plain JSON object of numeric Beta parameters — no text.
   */
  banditState?: LearningState
  /**
   * Opt-in prompt history (batch 5, additive). Raw input/output text —
   * present only when the user enabled `historyEnabled`; same 0600 file.
   */
  promptHistory?: PromptHistoryEntry[]
  /**
   * Last extracted project profile (enhanceMode stage one, additive). Only
   * the deterministic stack/terms/conventions lists - never instruction
   * text. Present when a profile was extracted since the last clear.
   */
  enhanceProfile?: ProjectProfile | null
}

/** Serialize a state document to the on-disk JSON string. */
export function serializeState(data: PersistData): string {
  return JSON.stringify(data, null, 2)
}

/** Parse a state document; returns null for missing/corrupt/mismatched data. */
export function parseState(text: string): PersistData | null {
  if (text.length > PERSIST_MAX_BYTES) return null
  try {
    const raw = JSON.parse(text) as Partial<PersistData>
    if (!raw || typeof raw !== 'object') return null
    if (raw.version !== PERSIST_VERSION) return null
    if (!raw.stats || typeof raw.stats !== 'object') return null
    if (!Array.isArray(raw.episodes)) return null
    if (!Array.isArray(raw.events)) return null
    // Strip prototype-polluting keys before the caller Object.assigns
    // stats onto its live counters, and crop every array to the writer's
    // caps: a hand-edited or foreign file must not load unbounded state.
    const stats: Record<string, unknown> = { ...(raw.stats as unknown as Record<string, unknown>) }
    Reflect.deleteProperty(stats, '__proto__')
    Reflect.deleteProperty(stats, 'constructor')
    Reflect.deleteProperty(stats, 'prototype')
    return {
      version: PERSIST_VERSION,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
      stats: stats as unknown as OptimizeStats,
      episodes: (raw.episodes as CroppedEpisode[]).slice(-PERSIST_MAX_EPISODES),
      events: (raw.events as StatusEvent[]).slice(-PERSIST_MAX_EVENTS),
      // Additive field: a file written before the evaluation harness simply
      // lacks it. Entries that are not objects are dropped rather than trusted
      // (loading is documented as best-effort, so repair, never throw).
      evalRuns: Array.isArray(raw.evalRuns)
        ? (raw.evalRuns.filter((run): run is EvalRun => run !== null && typeof run === 'object') as EvalRun[]).slice(-PERSIST_MAX_EVAL_RUNS)
        : [],
      evalBaseline: raw.evalBaseline !== null && typeof raw.evalBaseline === 'object'
        ? (raw.evalBaseline as EvalRun)
        : null,
      // Additive field: repair through the same best-effort parser the runtime
      // uses, so a truncated/corrupt posterior cannot crash plugin load.
      ...(raw.banditState !== undefined ? { banditState: parseLearningState(raw.banditState) } : {}),
      ...(raw.promptHistory !== undefined ? { promptHistory: parseHistoryEntries(raw.promptHistory) } : {}),
      ...(raw.enhanceProfile !== undefined ? { enhanceProfile: sanitizeProfile(raw.enhanceProfile) } : {}),
    }
  } catch {
    return null
  }
}

/** Crop episodes: strip the instruction text (privacy), keep the newest N. */
export function cropEpisodes(episodes: readonly Episode[], max = PERSIST_MAX_EPISODES): CroppedEpisode[] {
  return episodes.slice(-max).map((ep) => {
    const { input: _input, ...rest } = ep
    return rest
  })
}

/** Crop recent events to the newest N. */
export function cropEvents(events: readonly StatusEvent[], max = PERSIST_MAX_EVENTS): StatusEvent[] {
  return events.slice(-max)
}

/**
 * File-backed persistence. `loadSync` is called once at construction;
 * `save` is debounced by the caller; `flushSync` is the disposal fallback.
 */
export class FilePersistence {
  constructor(private readonly filePath: string) {}

  /** Read and parse the state file; null when missing or corrupt. */
  loadSync(): PersistData | null {
    try {
      if (!existsSync(this.filePath)) return null
      if (statSync(this.filePath).size > PERSIST_MAX_BYTES) return null
      const text = readFileSync(this.filePath, 'utf8')
      return parseState(text)
    } catch {
      return null
    }
  }

  /** Write atomically (tmp file + rename) so a crash never leaves a half file. */
  save(data: PersistData): boolean {
    try {
      const createdDir = mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 })
      // Tighten only a directory this save created; a pre-existing shared
      // directory (custom stateFile) keeps the mode its owner chose.
      if (createdDir !== undefined) {
        try { chmodSync(createdDir, 0o700) } catch { /* mode unsupported here */ }
      }
      const tmp = `${this.filePath}.tmp`
      writeFileSync(tmp, serializeState(data), { encoding: 'utf8', mode: 0o600 })
      // A pre-existing tmp file keeps its old mode through writeFileSync,
      // so tighten explicitly before the rename publishes it. Best-effort:
      // Windows has no POSIX modes and must not fail the save over it.
      try { chmodSync(tmp, 0o600) } catch { /* mode unsupported here */ }
      renameSync(tmp, this.filePath)
      try { chmodSync(this.filePath, 0o600) } catch { /* mode unsupported here */ }
      return true
    } catch (err) {
      console.warn('prompt-optimizer: state persistence failed', err)
      return false
    }
  }

  /** Disposal-time flush: the same synchronous write. */
  flush(data: PersistData): boolean {
    return this.save(data)
  }
}

/**
 * Persistence adapter contract: load once at startup, save debounced,
 * flush at disposal. The noop adapter restores the pre-1.8.1 in-memory
 * behavior (persistState: false).
 */
export interface PersistAdapter {
  loadSync(): PersistData | null
  save(data: PersistData): boolean
  flush(data: PersistData): boolean
}

const noopAdapter: PersistAdapter = {
  loadSync: () => null,
  save: () => true,
  flush: () => true,
}

/**
 * Resolve the harness home, mirroring `dsh-home-paths.resolveDshHome()`
 * (`$DSH_HOME` wins, then `~/.dsh`) without adding a dependency.
 */
export function resolveStateDir(configuredStateFile?: string): string | null {
  if (configuredStateFile !== undefined && configuredStateFile.trim().length > 0) {
    return configuredStateFile.trim()
  }
  const env = process.env.DSH_HOME
  const home = env !== undefined && env.trim().length > 0 ? env.trim() : join(homedir(), '.dsh')
  return join(home, 'oss-prompt-optimizer', 'state.json')
}

/** Create the adapter; `persistState: false` yields the noop adapter. */
export function createPersistence(
  persistState: boolean,
  stateFile?: string,
): PersistAdapter {
  if (!persistState) return noopAdapter
  const filePath = resolveStateDir(stateFile)
  if (filePath === null) return noopAdapter
  return new FilePersistence(filePath)
}
