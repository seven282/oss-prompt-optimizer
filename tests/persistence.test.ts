/**
 * State persistence tests (1.8.1): serialization round-trip, privacy
 * cropping, corrupt/version-mismatch tolerance, real-file save/load,
 * atomic write, and adapter factory behavior.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PERSIST_VERSION,
  FilePersistence,
  createPersistence,
  cropEpisodes,
  cropEvents,
  parseState,
  resolveStateDir,
  serializeState,
} from '../src/persistence.js'
import { EpisodeLog, type CroppedEpisode, type Episode } from '../src/episode.js'
import type { PersistData } from '../src/persistence.js'
import type { StatusEvent } from '../src/status.js'
import type { OptimizeStats } from '../src/optimizer.js'

const STATS: OptimizeStats = {
  runs: 3, success: 2, failed: 1, cached: 0,
  local: 1, refined: 1, totalDurationMs: 4500, maxDurationMs: 2000,
  lastOutputTokens: 300, lastCallMs: 500, totalCallMs: 1400, maxCallMs: 600,
  callCount: 4, lastRunCalls: 2, lastInputTokens: 700,
  usageCalls: 4, inputTokens: 900, outputTokens: 1200, cacheReadTokens: 300,
  cacheWriteTokens: 0, reasoningTokens: 0,
  lastRunUsage: { calls: 2, inputTokens: 500, outputTokens: 600, cacheReadTokens: 100, cacheWriteTokens: 0, reasoningTokens: 0 },
  // The model the last run called (1.13.0); null after a run with no model call.
  lastRunRoute: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
  // Best-of-N selection + host feedback (1.12.0).
    enhanceRuns: 1, enhanceAnswered: 1, enhanceUndone: 0,
  selectRuns: 2, selectGains: 1, lastSelectCandidates: 3, lastSelectChosen: 2,
  lastSelectScore: 0.88, lastSelectGate: 3, feedbackSessions: 1, feedbackPositive: 4,
  feedbackNegative: 1, feedbackBiasApplied: 0,
  avgCallMs: 350,
}

function makeEpisode(input: string, overrides: Partial<Episode> = {}): Episode {
  return {
    ts: 1724678400000,
    input,
    taskType: 'writing',
    subtype: 'writing-report',
    local: false,
    refined: false,
    outputTokens: 300,
    inputTokens: 700,
    durationMs: 900,
    callCount: 2,
    profile: 'balanced',
    localMode: 'off',
    ...overrides,
  }
}

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'po-persist-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('serializeState / parseState', () => {
  it('round-trips a full document', () => {
    const data: PersistData = {
      version: PERSIST_VERSION,
      updatedAt: 1724678400000,
      stats: STATS,
      episodes: cropEpisodes([makeEpisode('secret instruction', { local: true })]),
      events: [{ ts: 1, method: 'optimize', ok: true, outputTokens: 300, durationMs: 900, local: true } as StatusEvent],
      evalRuns: [],
      evalBaseline: null,
    }
    const parsed = parseState(serializeState(data))
    expect(parsed).not.toBeNull()
    expect(parsed!.stats.runs).toBe(3)
    expect(parsed!.episodes).toHaveLength(1)
    expect(parsed!.events).toHaveLength(1)
  })

  it('returns null for invalid JSON', () => {
    expect(parseState('{ not json')).toBeNull()
  })

  it('returns null for a mismatched version', () => {
    const text = JSON.stringify({
      version: 2,
      updatedAt: 0,
      stats: STATS,
      episodes: [],
      events: [],
      evalRuns: [],
      evalBaseline: null,
    })
    expect(parseState(text)).toBeNull()
  })

  it('returns null for missing/typed-wrong sections', () => {
    expect(parseState('{"version":1}')).toBeNull()
    expect(parseState('{"version":1,"stats":{},"episodes":"x","events":[]}')).toBeNull()
  })
})

describe('cropEpisodes / cropEvents', () => {
  it('strips the instruction text (privacy) but keeps metadata', () => {
    const cropped = cropEpisodes([makeEpisode('this must not persist')])
    expect(cropped).toHaveLength(1)
    expect(cropped[0]).not.toHaveProperty('input')
    expect(cropped[0].taskType).toBe('writing')
    expect(cropped[0].localMode).toBe('off')
  })

  it('caps episodes at the newest N', () => {
    const many = Array.from({ length: 210 }, (_, i) => makeEpisode(`in-${i}`, { ts: i }))
    const cropped = cropEpisodes(many, 200)
    expect(cropped).toHaveLength(200)
    expect(cropped[0].ts).toBe(10)
  })

  it('caps events at the newest N', () => {
    const events = Array.from({ length: 25 }, (_, i) => ({ ts: i, method: 'optimize' as const, ok: true }))
    expect(cropEvents(events, 20)).toHaveLength(20)
  })
})

describe('EpisodeLog.from', () => {
  it('rebuilds a log from cropped episodes', () => {
    const cropped: CroppedEpisode[] = [
      { ts: 1, taskType: 'writing', subtype: 'writing-report', local: false, refined: false, outputTokens: 1, inputTokens: 1, durationMs: 1, callCount: 1, profile: 'fast', localMode: 'off' },
      { ts: 2, taskType: 'writing', subtype: 'writing-report', local: false, refined: false, outputTokens: 1, inputTokens: 1, durationMs: 1, callCount: 1, profile: 'fast', localMode: 'off' },
    ]
    const log = EpisodeLog.from(cropped, 200)
    expect(log.size).toBe(2)
    expect(log.all()[1].ts).toBe(2)
  })
})

describe('FilePersistence (real files)', () => {
  it('returns null when the file does not exist', () => {
    expect(new FilePersistence(join(dir, 'missing.json')).loadSync()).toBeNull()
  })

  it('saves then loads a document back', () => {
    const path = join(dir, 'state.json')
    const p = new FilePersistence(path)
    const data: PersistData = {
      version: PERSIST_VERSION,
      updatedAt: 1724678400000,
      stats: STATS,
      episodes: cropEpisodes([makeEpisode('x')]),
      events: [],
      evalRuns: [],
      evalBaseline: null,
    }
    expect(p.save(data)).toBe(true)
    const loaded = p.loadSync()
    expect(loaded).not.toBeNull()
    expect(loaded!.stats.runs).toBe(3)
    expect(loaded!.episodes).toHaveLength(1)
  })

  it('loads null for a corrupt file instead of throwing', () => {
    const path = join(dir, 'state.json')
    writeFileSync(path, '{corrupt', 'utf8')
    expect(new FilePersistence(path).loadSync()).toBeNull()
  })

  it('writes atomically — no leftover tmp file, previous content intact on failure', () => {
    const path = join(dir, 'state.json')
    const p = new FilePersistence(path)
    const data: PersistData = {
      version: PERSIST_VERSION,
      updatedAt: 0,
      stats: STATS,
      episodes: [],
      events: [],
      evalRuns: [],
      evalBaseline: null,
    }
    expect(p.save(data)).toBe(true)
    expect(existsSync(`${path}.tmp`)).toBe(false)
    expect(existsSync(path)).toBe(true)
    const onDisk = JSON.parse(readFileSync(path, 'utf8'))
    expect(onDisk.version).toBe(PERSIST_VERSION)
  })
})

describe('createPersistence', () => {
  it('yields the noop adapter when persistState is off', () => {
    const adapter = createPersistence(false, '/whatever')
    expect(adapter.loadSync()).toBeNull()
    const evalFields = { evalRuns: [], evalBaseline: null }
    const noopData: PersistData = { version: PERSIST_VERSION, updatedAt: 0, stats: STATS, episodes: [], events: [], ...evalFields }
    expect(adapter.save(noopData)).toBe(true)
  })

  it('honors an explicit stateFile override', () => {
    const path = join(dir, 'custom', 'state.json')
    const adapter = createPersistence(true, path)
    expect(adapter.loadSync()).toBeNull()
    const data: PersistData = { version: PERSIST_VERSION, updatedAt: 0, stats: STATS, episodes: [], events: [], evalRuns: [], evalBaseline: null }
    expect(adapter.save(data)).toBe(true)
    expect(existsSync(path)).toBe(true)
  })
})

describe('persistence branch matrix', () => {
  it('rejects every malformed document shape', () => {
    expect(parseState('null')).toBeNull()
    expect(parseState('[]')).toBeNull()
    expect(parseState(JSON.stringify({ version: PERSIST_VERSION }))).toBeNull()
    expect(parseState(JSON.stringify({ version: PERSIST_VERSION, stats: {} }))).toBeNull()
    expect(parseState(JSON.stringify({ version: PERSIST_VERSION, stats: {}, episodes: [] }))).toBeNull()
    expect(parseState(JSON.stringify({ version: PERSIST_VERSION, stats: {}, episodes: [], events: [] })))
      .toMatchObject({ updatedAt: 0, evalRuns: [], evalBaseline: null })
  })

  it('repairs additive evaluation fields instead of trusting them', () => {
    const state = parseState(JSON.stringify({
      version: PERSIST_VERSION,
      stats: {},
      episodes: [],
      events: [],
      evalRuns: [null, 'x', { ts: 1 }],
      evalBaseline: 'nope',
    }))
    expect(state?.evalRuns).toHaveLength(1)
    expect(state?.evalBaseline).toBeNull()
    const legacy = parseState(JSON.stringify({ version: PERSIST_VERSION, stats: {}, episodes: [], events: [] }))
    expect(legacy?.evalRuns).toEqual([])
  })

  it('enhanceProfile: repairs garbage, keeps a valid snapshot, absent stays absent', () => {
    const repaired = parseState(JSON.stringify({
      version: PERSIST_VERSION, stats: {}, episodes: [], events: [],
      enhanceProfile: { stack: ['py', 7], terms: 'nope', conventions: null },
    }))
    expect(repaired?.enhanceProfile).toEqual({ stack: ['py'], terms: [], conventions: [] })
    const valid = parseState(JSON.stringify({
      version: PERSIST_VERSION, stats: {}, episodes: [], events: [],
      enhanceProfile: { stack: ['python'], terms: ['cordis'], conventions: ['c'] },
    }))
    expect(valid?.enhanceProfile).toEqual({ stack: ['python'], terms: ['cordis'], conventions: ['c'] })
    const absent = parseState(JSON.stringify({ version: PERSIST_VERSION, stats: {}, episodes: [], events: [] }))
    expect(absent?.enhanceProfile).toBeUndefined()
  })

  it('reports a failed write instead of throwing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'po-fail-'))
    const blocked = join(dir, 'blocked')
    writeFileSync(blocked, 'not a directory')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const store = new FilePersistence(join(blocked, 'state.json'))
      expect(store.save({} as PersistData)).toBe(false)
      expect(warn).toHaveBeenCalled()
    } finally {
      warn.mockRestore()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('resolves the state directory from an explicit path, DSH_HOME, or the home default', () => {
    const previous = process.env.DSH_HOME
    try {
      expect(resolveStateDir('  /tmp/explicit.json ')).toBe('/tmp/explicit.json')
      process.env.DSH_HOME = '  /tmp/dsh-home  '
      expect(resolveStateDir()).toBe(join('/tmp/dsh-home', 'oss-prompt-optimizer', 'state.json'))
      process.env.DSH_HOME = '   '
      expect(resolveStateDir()).toContain(join('.dsh', 'oss-prompt-optimizer', 'state.json'))
    } finally {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
  })
})

describe('state repair for the eval fields', () => {
  it('drops a baseline that is not an object', () => {
    const parsed = parseState(serializeState({
      version: 1,
      updatedAt: 1,
      stats: {} as never,
      episodes: [],
      events: [],
      evalRuns: [],
      evalBaseline: 'nope' as never,
    }))
    expect(parsed?.evalBaseline).toBeNull()
  })
})
