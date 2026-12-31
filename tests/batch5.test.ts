/**
 * Batch 5 (P3 enhancements) tests: shortcut parsing/conflicts, opt-in
 * history/favorites with caps + clear, paired eval A/B gate, commands.
 */
import { describe, expect, it } from 'vitest'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { Config, type Config as ConfigType } from '../src/config.js'
import { plainConfig } from '../src/live-config.js'
import { PromptOptimizerService } from '../src/optimizer.js'
import { matchesShortcut, parseShortcut, validateShortcut } from '../src/shortcut.js'
import {
  appendHistory, historyPreview, makeHistoryEntry, parseHistoryEntries, toggleFavorite,
} from '../src/history.js'
import { compareEvalAb, evalAbToken, formatEvalAb, type EvalRun } from '../src/eval.js'
import { parseState } from '../src/persistence.js'

const FOUR = '## Role\n你是一名资深产品经理，经验丰富。\n\n## Task\n分析需求并输出 PRD 文档。\n\n## Context\n面向中小企业，预算有限。\n\n## Format\nMarkdown 文档，不超过 500 字。'

describe('shortcut parsing and conflicts', () => {
  it('normalizes aliases and order', () => {
    expect(validateShortcut('Shift+Cmd+O')).toEqual({ ok: true, normalized: 'meta+shift+o' })
    expect(validateShortcut('control+option+k').normalized).toBe('ctrl+alt+k')
    expect(validateShortcut('none')).toEqual({ ok: true, normalized: '' })
    expect(validateShortcut('')).toEqual({ ok: true, normalized: '' })
    expect(parseShortcut('f6')?.key).toBe('f6')
  })

  it('rejects invalid, modifier-less and reserved specs', () => {
    expect(validateShortcut('o').error).toBe('needs-modifier')
    expect(validateShortcut('mod+mod+o').error).toBe('duplicate-modifier')
    expect(validateShortcut('mod+o+p').error).toBe('multiple-keys')
    expect(validateShortcut('mod+banana').error).toBe('unknown-token')
    expect(validateShortcut('mod+shift').error).toBe('empty-key')
    expect(validateShortcut('mod+c').error).toBe('reserved')
    expect(validateShortcut('mod+shift+z').error).toBe('reserved')
    expect(parseShortcut('mod+c')).toBeNull()
    expect(parseShortcut('none')).toBeNull()
  })

  it('matches mod per platform and ignores repeat/composing/extra modifiers', () => {
    const parsed = parseShortcut('mod+shift+o')
    expect(matchesShortcut({ key: 'O', metaKey: true, shiftKey: true }, parsed, true)).toBe(true)
    expect(matchesShortcut({ key: 'o', ctrlKey: true, shiftKey: true }, parsed, false)).toBe(true)
    expect(matchesShortcut({ key: 'o', ctrlKey: true, shiftKey: true }, parsed, true)).toBe(false)
    expect(matchesShortcut({ key: 'o', metaKey: true, shiftKey: true, altKey: true }, parsed, true)).toBe(false)
    expect(matchesShortcut({ key: 'o', metaKey: true, shiftKey: true, repeat: true }, parsed, true)).toBe(false)
    expect(matchesShortcut({ key: 'o', metaKey: true, shiftKey: true, isComposing: true }, parsed, true)).toBe(false)
    expect(matchesShortcut({ key: 'o' }, null, true)).toBe(false)
  })
})

describe('opt-in history layer', () => {
  it('caps entries, protects favorites, crops oversized text', () => {
    const a = makeHistoryEntry('optimize', '甲', 'A', 1)
    const b = makeHistoryEntry('optimize', '乙', 'B', 2)
    const c = makeHistoryEntry('optimize', '丙', 'C', 3)
    b.favorite = true
    let entries = appendHistory([], a, 2)
    entries = appendHistory(entries, b, 2)
    entries = appendHistory(entries, c, 2)
    expect(entries.map((e) => e.input)).toEqual(['乙', '丙'])
    const d = makeHistoryEntry('optimize', '丁', 'D', 4)
    c.favorite = true
    entries = appendHistory(entries, d, 2)
    expect(entries.map((e) => e.input)).toEqual(['乙', '丙'])
    expect(makeHistoryEntry('optimize', 'x'.repeat(20000), 'y').input).toContain('[truncated]')
    expect(historyPreview(makeHistoryEntry('optimize', 'a  b\n c', 'y'))).toBe('a b c')
  })

  it('sanitizes persisted entries and toggles favorites', () => {
    const parsed = parseHistoryEntries([
      { id: 'x', ts: 5, method: 'iterate', input: 'in', output: 'out', favorite: true },
      { input: 3, output: 'bad' },
      null,
      { input: 'in2', output: 'out2' },
    ])
    expect(parsed).toHaveLength(2)
    expect(parsed[0]?.favorite).toBe(true)
    expect(toggleFavorite(parsed, 'x')?.favorite).toBe(false)
    expect(toggleFavorite(parsed, 'missing')).toBeUndefined()
    expect(parseHistoryEntries('nope')).toEqual([])
  })

  it('rides state.json parsing with caps', () => {
    const parsed = parseState(JSON.stringify({
      version: 1, updatedAt: 1, stats: {}, episodes: [], events: [],
      promptHistory: Array.from({ length: 300 }, (_, i) => ({ input: `i${i}`, output: 'o', ts: i })),
    }))
    expect(parsed?.promptHistory).toHaveLength(200)
  })
})

function fakeRun(label: string, scores: number[], over: Partial<EvalRun> = {}): EvalRun {
  return {
    ts: 1, label, cases: scores.length, optimized: scores.length,
    deterministicPass: scores.length, scored: scores.length,
    injectionCases: 0, leaked: 0,
    aggregate: scores.reduce((sum, s) => sum + s, 0) / scores.length,
    deterministicPassRate: 1, perDimension: {}, completeRate: 1,
    configFingerprint: `fp-${label}`, billedInputTokens: 0, outputTokens: 0,
    mined: false,
    results: scores.map((score, i) => ({
      id: `case-${i}`, instructionChars: 1, score,
      deterministic: { hasSections: true, substantial: true, leaked: [], missingRequired: [] } as never,
    })),
    ...over,
  }
}

describe('eval A/B paired gate', () => {
  it('reports b-better / tie / b-worse with paired wins', () => {
    const a = fakeRun('a', [0.5, 0.6])
    const better = compareEvalAb(a, fakeRun('b', [0.7, 0.6]), { tolerance: 0.02, threshold: 0.6 })
    expect(better.verdict).toBe('b-better')
    expect(better.gate).toBe('pass')
    expect(better.wins).toBe(1)
    expect(better.ties).toBe(1)
    expect(better.fingerprintsDiffer).toBe(true)
    expect(compareEvalAb(a, fakeRun('b', [0.51, 0.6])).verdict).toBe('tie')
    const worse = compareEvalAb(a, fakeRun('b', [0.3, 0.4]))
    expect(worse.verdict).toBe('b-worse')
    expect(worse.gate).toBe('fail')
    expect(evalAbToken(a, fakeRun('b', [0.7, 0.6]), better)).toContain('GATE:PASS')
    expect(formatEvalAb(a, fakeRun('b', [0.7, 0.6]), better)).toContain('指纹')
    expect(formatEvalAb(a, fakeRun('b', [0.7, 0.6]), better, 'en')).toContain('fingerprint')
  })

  it('is inconclusive on case mismatch, incomplete judge, missing score', () => {
    const a = fakeRun('a', [0.5, 0.6])
    expect(compareEvalAb(a, fakeRun('b', [0.5])).reason).toBe('case-set-mismatch')
    expect(compareEvalAb(a, fakeRun('b', [0.5, 0.6], { completeRate: 0.5 })).reason)
      .toBe('judge-incomplete-rate')
    expect(compareEvalAb(a, fakeRun('b', [0.5, 0.6], { aggregate: undefined })).reason)
      .toBe('missing-score')
    expect(compareEvalAb(a, fakeRun('b', [0.5])).gate).toBe('inconclusive')
  })
})

function textStream(text: string): AsyncIterable<StreamChunk> {
  return (async function* () {
    yield { type: 'text-delta', index: 0, text } as StreamChunk
    yield { type: 'finish', reason: { kind: 'stop' } } as StreamChunk
  })()
}

function makeService(over: Record<string, unknown> = {}) {
  const commands: { name: string; handler: (invocation: never) => Promise<{ kind: string; text: string }> }[] = []
  const ctx = {
    on: () => () => {},
    reflect: { provide: () => {} },
    get: () => undefined,
    emit: () => {},
    tools: { register: () => () => {} },
    systemPrompt: { section: () => () => {} },
    commands: { register: (def: never) => { commands.push(def); return () => {} } },
    llm: {
      stream: (_options: GenerateOptions): AsyncIterable<StreamChunk> => textStream(FOUR),
    },
    logger: { info: () => {}, warn: () => {} },
  }
  const config = plainConfig(Config({
    outputStyle: 'sections', metaPromptLanguage: '中文', cacheEnabled: false,
    localTemplate: 'off', goalAlignmentRetry: false, maxRetries: 0,
    provider: 'p', model: 'm', persistState: false, evalJudge: false,
    ...over,
  } as never)) as unknown as ConfigType
  return { service: new PromptOptimizerService(ctx as never, config), commands }
}

describe('service + command integration', () => {
  it('history is off by default; opt-in records, favorites and clears', async () => {
    const off = makeService()
    await off.service.optimize('写一份完整方案文档')
    expect(off.service.getPromptHistory()).toEqual([])
    expect(off.service.isHistoryEnabled()).toBe(false)
    expect(off.service.getShortcutOptimize()).toBe('mod+shift+o')

    const on = makeService({ historyEnabled: true, historyMaxEntries: 2, shortcutOptimize: 'mod+c' })
    expect(on.service.getShortcutOptimize()).toBe('')
    await on.service.optimize('写一份完整方案文档')
    const entries = on.service.getPromptHistory()
    expect(entries).toHaveLength(1)
    expect(entries[0]?.output).toContain('## Role')
    expect(on.service.togglePromptFavorite()?.favorite).toBe(true)
    expect(on.service.getPromptHistory(true)).toHaveLength(1)
    expect(on.service.clearPromptHistory(true)).toBe(0)
    expect(on.service.clearPromptHistory()).toBe(1)
    expect(on.service.togglePromptFavorite()).toBeUndefined()
  })

  it('commands expose history/favorite and eval ab-compare/ab validation', async () => {
    const { service, commands } = makeService({ historyEnabled: true })
    await service.optimize('写一份完整方案文档')
    const optimize = commands.find((c) => c.name === 'optimize')
    const evalCmd = commands.find((c) => c.name === 'optimize-eval')
    expect(optimize).toBeDefined()
    expect(evalCmd).toBeDefined()
    const call = async (
      cmd: typeof optimize, rawInput: string,
    ): Promise<{ kind: string; text: string }> =>
      cmd!.handler({ rawInput, signal: new AbortController().signal, agent: undefined } as never)
    expect((await call(optimize, '--history')).text).toContain('历史 1 条')
    expect((await call(optimize, '--favorite 1')).text).toContain('HISTORY_FAVORITE:ON')
    expect((await call(optimize, '--history fav')).text).toContain('收藏 1 条')
    expect((await call(optimize, '--history show 1')).text).toContain('## Role')
    expect((await call(optimize, '--history show 9')).kind).toBe('error')
    expect((await call(optimize, '--history clear')).text).toBe('HISTORY_CLEARED:1')
    expect((await call(evalCmd, 'ab-compare x y')).kind).toBe('error')
    expect((await call(evalCmd, 'ab --variant bogus')).kind).toBe('error')
    expect((await call(evalCmd, 'ab --variant select:9')).kind).toBe('error')
  })

  it('history commands explain the opt-in when off; ab runs via command', async () => {
    const { commands } = makeService()
    const optimize = commands.find((c) => c.name === 'optimize')
    const evalCmd = commands.find((c) => c.name === 'optimize-eval')
    const call = async (
      cmd: typeof optimize, rawInput: string,
    ): Promise<{ kind: string; text: string }> =>
      cmd!.handler({ rawInput, signal: new AbortController().signal, agent: undefined } as never)
    expect((await call(optimize, '--history')).text).toContain('historyEnabled')
    expect((await call(optimize, '--favorite')).kind).toBe('error')
    expect((await call(optimize, '--favorite 3')).kind).toBe('error')
    const ab = await call(evalCmd, 'ab cmd --variant local:off')
    expect(ab.text).toContain('EVAL_AB|')
    expect(ab.text).toContain('GATE:')
    const compared = await call(evalCmd, 'ab-compare cmd-a cmd-b')
    expect(compared.text).toContain('EVAL_AB|')
    expect((await call(evalCmd, 'ab --variant local:bogus')).kind).toBe('error')
  })

  it('runEvalAb runs control and variant and paired-compares (mock model)', async () => {
    const { service } = makeService()
    const { a, b, comparison } = await service.runEvalAb({ label: 't', variantSelectCandidates: 1 })
    expect(a.label).toBe('t-a')
    expect(b.label).toBe('t-b')
    expect(a.cases).toBe(b.cases)
    expect(comparison.pairedCases).toBe(a.cases)
    expect(service.findEvalRun('t-a')?.label).toBe('t-a')
    expect(service.findEvalRun('missing')).toBeUndefined()
  })
})

describe('batch5 branch coverage: pure layers', () => {
  it('shortcut aliases, named keys and explicit modifiers', () => {
    expect(validateShortcut('cmd+esc').normalized).toBe('meta+escape')
    expect(validateShortcut('option+space').normalized).toBe('alt+space')
    expect(validateShortcut('off')).toEqual({ ok: true, normalized: '' })
    expect(validateShortcut(42 as never)).toEqual({ ok: true, normalized: '' })
    const parsed = parseShortcut('meta+shift+p')
    expect(matchesShortcut({ key: 'p', metaKey: true, shiftKey: true }, parsed, false)).toBe(true)
    expect(matchesShortcut({ key: ' ', altKey: true }, parseShortcut('alt+space'), false)).toBe(true)
    expect(matchesShortcut({ key: 'x', ctrlKey: true }, parseShortcut('ctrl+x'.replace('x', 'k')), false)).toBe(false)
  })

  it('cap overflow with all-favorite entries leaves the list unchanged', () => {
    const fav = (n: number) => ({ ...makeHistoryEntry('optimize', 'in' + n, 'out' + n, n), favorite: true })
    const entries = [fav(1), fav(2), fav(3)]
    const extra = makeHistoryEntry('optimize', 'in4', 'out4', 4)
    expect(appendHistory(entries, extra, 2)).toEqual(entries)
  })

  it('folds same-input re-optimizations into versions and sanitizes persisted ones', () => {
    const first = makeHistoryEntry('optimize', '同一个输入', '第一版产出', Date.now())
    let entries = appendHistory([], first, 50)
    const second = makeHistoryEntry('optimize', '同一个输入', '第二版产出', Date.now() + 1)
    entries = appendHistory(entries, second, 50)
    expect(entries[entries.length - 1]?.versions).toEqual(['第一版产出'])
    // identical output → no version growth
    const third = makeHistoryEntry('optimize', '同一个输入', '第二版产出', Date.now() + 2)
    entries = appendHistory(entries, third, 50)
    expect(entries[entries.length - 1]?.versions).toEqual(['第一版产出'])
    // chain folding: newest first, capped
    const fourth = makeHistoryEntry('optimize', '同一个输入', '第三版产出', Date.now() + 3)
    entries = appendHistory(entries, fourth, 50)
    expect(entries[entries.length - 1]?.versions).toEqual(['第二版产出', '第一版产出'])
    // sanitize hand-edited state: non-string versions dropped, cap enforced
    const parsed = parseHistoryEntries([
      { id: 'x', ts: 1, method: 'optimize', input: 'in', output: 'out', favorite: false, versions: ['v1', 42, 'v2', 'v3', 'v4', 'v5', 'v6'] },
      { id: 'y', ts: 2, method: 'optimize', input: 'in2', output: 'out2', favorite: false, versions: 'not-an-array' },
    ])
    expect(parsed[0]?.versions).toEqual(['v1', 'v2', 'v3', 'v4', 'v5'])
    expect(parsed[1]?.versions).toBeUndefined()
  })

  it('history dedupe, cap clamping and long previews', () => {
    const a = makeHistoryEntry('iterate', 'same', 'out', 9)
    const again = makeHistoryEntry('iterate', 'same', 'out', 9)
    expect(appendHistory([a], again, 50)).toHaveLength(1)
    expect(appendHistory([], a, 0)).toHaveLength(1)
    expect(appendHistory([], a, Number.NaN)).toHaveLength(1)
    expect(historyPreview(makeHistoryEntry('optimize', 'x'.repeat(100), 'y'))).toContain('…')
    const parsed = parseHistoryEntries([{ input: 'i', output: 'o', ts: 'bad', method: 'weird', favorite: 'yes' }])
    expect(parsed[0]?.ts).toBe(0)
    expect(parsed[0]?.method).toBe('optimize')
    expect(parsed[0]?.favorite).toBe(false)
    expect(parsed[0]?.id.length).toBeGreaterThan(0)
  })

  it('eval ab threshold gate, unpaired scores and english inconclusive', () => {
    const a = fakeRun('a', [0.5, 0.6])
    const below = compareEvalAb(a, fakeRun('b', [0.5, 0.6]), { threshold: 0.9 })
    expect(below.verdict).toBe('tie')
    expect(below.gate).toBe('fail')
    const sparse = fakeRun('b', [0.5, 0.6])
    sparse.results[0]!.score = undefined
    const cmp = compareEvalAb(a, sparse)
    expect(cmp.pairedCases).toBe(1)
    const inc = compareEvalAb(a, fakeRun('b', [0.5]))
    expect(formatEvalAb(a, fakeRun('b', [0.5]), inc, 'en')).toContain('Inconclusive')
    expect(formatEvalAb(a, fakeRun('b', [0.5]), inc)).toContain('不可判定')
    const noFp = fakeRun('b', [0.7, 0.6], { configFingerprint: undefined })
    expect(formatEvalAb(a, noFp, compareEvalAb(a, noFp))).toContain('n/a')
    expect(evalAbToken(a, fakeRun('b', [0.5], { aggregate: undefined }), inc)).toContain('B:NA')
  })
})

describe('batch5 branch coverage: commands', () => {
  it('covers history id paths, keep-fav clear and english empty states', async () => {
    const on = makeService({ historyEnabled: true, metaPromptLanguage: '英文' })
    const optimize = on.commands.find((c) => c.name === 'optimize')
    const call = async (rawInput: string): Promise<{ kind: string; text: string }> =>
      optimize!.handler({ rawInput, signal: new AbortController().signal, agent: undefined } as never)
    expect((await call('--history')).text).toContain('history is empty')
    expect((await call('--favorite')).kind).toBe('error')
    await on.service.optimize('write a complete plan document')
    const id = on.service.getPromptHistory()[0]!.id
    expect((await call(`--favorite ${id}`)).text).toContain('HISTORY_FAVORITE:ON')
    expect((await call(`--history show ${id}`)).text).toContain('## Role')
    expect((await call('--history clear --keep-fav')).text).toBe('HISTORY_CLEARED:0')
    expect((await call('--favorite last')).text).toContain('HISTORY_FAVORITE:OFF')
    expect((await call('--history clear')).text).toBe('HISTORY_CLEARED:1')
  })

  it('covers ab variant token forms and runEvalAb options', async () => {
    const { service, commands } = makeService()
    const evalCmd = commands.find((c) => c.name === 'optimize-eval')
    const call = async (rawInput: string): Promise<{ kind: string; text: string }> =>
      evalCmd!.handler({ rawInput, signal: new AbortController().signal, agent: undefined } as never)
    expect((await call('ab sep --variant select:1')).text).toContain('EVAL_AB|')
    const { comparison } = await service.runEvalAb({
      label: 'opts', all: false, variantLocalTemplate: 'off',
      signal: new AbortController().signal,
    })
    expect(comparison.gate).not.toBe('inconclusive')
    expect(service.compareEvalRuns(service.findEvalRun('opts-a')!, service.findEvalRun('opts-b')!).pairedCases)
      .toBeGreaterThan(0)
  })
})

describe('batch5 branch coverage: service edges', () => {
  it('records iterate runs, rejects unknown favorite ids, honors none shortcut', async () => {
    const { service } = makeService({ historyEnabled: true, shortcutOptimize: 'none' })
    expect(service.getShortcutOptimize()).toBe('')
    const result = await service.iterate(FOUR, '更简洁一些，保留全部约束')
    expect(result.optimized).toBe(true)
    expect(service.getPromptHistory()[0]?.method).toBe('iterate')
    expect(service.togglePromptFavorite('no-such-id')).toBeUndefined()
    expect(service.getPromptHistory(false)).toHaveLength(1)
  })
})

describe('batch5 branch coverage: last branches', () => {
  it('covers remaining shortcut and ab loss branches', () => {
    expect(validateShortcut('ctrl+meta+arrowup').normalized).toBe('ctrl+meta+arrowup')
    expect(validateShortcut('shift+f12').normalized).toBe('shift+f12')
    expect(matchesShortcut({ key: 'ArrowUp', ctrlKey: true, metaKey: true },
      parseShortcut('ctrl+meta+arrowup'), true)).toBe(true)
    const a = fakeRun('a', [0.8, 0.8])
    const cmp = compareEvalAb(a, fakeRun('b', [0.7, 0.9]))
    expect(cmp.losses).toBe(1)
    expect(cmp.wins).toBe(1)
    expect(validateShortcut('mod+enter').normalized).toBe('mod+enter')
    expect(validateShortcut('alt+delete').normalized).toBe('alt+delete')
  })
})

describe('batch5 branch coverage: command defaults', () => {
  it('covers ab without label/variant and zh empty history', async () => {
    const { commands } = makeService({ historyEnabled: true })
    const optimize = commands.find((c) => c.name === 'optimize')
    const evalCmd = commands.find((c) => c.name === 'optimize-eval')
    const call = async (
      cmd: typeof optimize, rawInput: string,
    ): Promise<{ kind: string; text: string }> =>
      cmd!.handler({ rawInput, signal: new AbortController().signal, agent: undefined } as never)
    expect((await call(optimize, '--history')).text).toContain('历史为空')
    expect((await call(evalCmd, 'ab-compare')).kind).toBe('error')
    expect((await call(evalCmd, 'ab')).text).toContain('EVAL_AB|')
  })
})
