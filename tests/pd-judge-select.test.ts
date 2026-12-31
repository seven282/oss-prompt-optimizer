/**
 * P-D (judge/selection) tests: rubric score anchors, judge fault tolerance
 * (parser spellings, incomplete-retry, truncation budget), pairwise
 * selection (both-orders adoption), and the opt-in Focus Brief + patch
 * plan loop. Default paths must stay byte-identical — asserted here.
 */
import { describe, expect, it } from 'vitest'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { Config, type Config as ConfigType } from '../src/config.js'
import { plainConfig } from '../src/live-config.js'
import { PromptOptimizerService } from '../src/optimizer.js'
import {
  DEFAULT_RUBRIC,
  JUDGE_MAX_TOKENS,
  applicableDimensions,
  buildJudgeSystem,
  buildPairwiseSystem,
  buildPairwiseUser,
  parseJudgeReport,
  parsePairwiseVerdict,
} from '../src/judge.js'
import { PAIRWISE_DEFAULT_MAX_MATCHES, selectPairwise, type Candidate, type CandidateGate } from '../src/select.js'
import {
  buildFocusBrief,
  buildPatchPlan,
  focusBriefIsEmpty,
  renderFocusBrief,
  renderPatchPlan,
} from '../src/focus.js'
import { buildSituationProfile } from '../src/situation.js'
import { GOLDEN_SET } from '../src/eval.js'

const APPLICABLE = applicableDimensions(DEFAULT_RUBRIC)

describe('rubric anchors (P-D)', () => {
  it('every built-in dimension carries zh/en 5/3/1 anchors', () => {
    for (const dimension of DEFAULT_RUBRIC) {
      expect(dimension.anchorsZh, dimension.id).toMatch(/^5=.*；3=.*；1=/)
      expect(dimension.anchorsEn, dimension.id).toMatch(/^5=.*; 3=.*; 1=/)
    }
  })

  it('judge system renders anchors and the in-between rule in both languages', () => {
    const zh = buildJudgeSystem(APPLICABLE, 'zh')
    expect(zh).toContain('锚点：5=')
    expect(zh).toContain('4 介于 5 与 3 之间')
    const en = buildJudgeSystem(APPLICABLE, 'en')
    expect(en).toContain('Anchors：5=')
    expect(en).toContain('4 sits between 5 and 3')
  })

  it('a dimension without anchors renders without an anchor line', () => {
    const bare = [{ ...APPLICABLE[0]!, anchorsZh: undefined, anchorsEn: undefined }]
    expect(buildJudgeSystem(bare, 'zh')).not.toContain('锚点：5=')
  })

  it('judge budget leaves room for reasoning models', () => {
    expect(JUDGE_MAX_TOKENS).toBeGreaterThanOrEqual(4096)
  })
})

describe('judge parser tolerance (P-D)', () => {
  it('accepts unambiguous integer spellings: 4分, 4/5, full-width, punctuation', () => {
    const text = [
      '维度: specificity\n理由: 动作具体。\n分数: 4分',
      '维度: context\n理由: 前提齐全。\n分数: 4/5',
      '维度: output-contract\n理由: 契约明确。\n分数: ５',
      '维度: fidelity\n理由: 目标保留。\n分数: 4。',
      '维度: economy\n理由: 无注水。\n分数: **3**',
    ].join('\n\n')
    const report = parseJudgeReport(text, APPLICABLE)
    expect(report.complete).toBe(true)
    expect(report.scores.map((score) => score.score)).toEqual([4, 4, 5, 4, 3])
  })

  it('still rejects non-integer and foreign-scale scores', () => {
    const text = [
      '维度: specificity\n理由: 理由。\n分数: 3.5',
      '维度: context\n理由: 理由。\n分数: 8/10',
      '维度: economy\n理由: 理由。\n分数: 四',
    ].join('\n\n')
    const report = parseJudgeReport(text, APPLICABLE)
    expect(report.scores).toEqual([])
    expect(report.rejectedCount).toBe(3)
  })

  it('strips markdown decoration from labels and recovers wrapped reasons', () => {
    const text = [
      '**维度**: specificity',
      '**理由**: 第一行理由，',
      '第二行继续引用具体文本。',
      '**分数**: 4',
      '',
      '- 维度：context',
      '- 理由：',
      '前提在第二行才开始说明，足够具体。',
      '- 分数：3',
    ].join('\n')
    const report = parseJudgeReport(text, APPLICABLE)
    expect(report.scores.map((score) => [score.id, score.score])).toEqual([
      ['specificity', 4],
      ['context', 3],
    ])
    expect(report.scores[0]?.reason).toContain('第二行继续')
    expect(report.scores[1]?.reason).toContain('前提在第二行')
  })

  it('score-before-reason is still rejected after tolerance changes', () => {
    const report = parseJudgeReport('维度: specificity\n分数: 5\n理由: 后补的理由。', APPLICABLE)
    expect(report.scores).toEqual([])
    expect(report.missing).toContain('specificity')
  })
})

describe('pairwise verdict parsing (P-D)', () => {
  it('parses A/B/tie in both languages, reason first', () => {
    expect(parsePairwiseVerdict('理由: A 更具体，B 有注水。\n胜者: A')).toEqual({
      winner: 'A', reason: 'A 更具体，B 有注水。', complete: true,
    })
    expect(parsePairwiseVerdict('Reason: B covers the contract.\nWinner: b').winner).toBe('B')
    expect(parsePairwiseVerdict('理由: 两份没有实质差距。\n胜者: 平局').winner).toBe('tie')
    expect(parsePairwiseVerdict('Reason: equivalent.\nWinner: tie').winner).toBe('tie')
  })

  it('rejects verdict-first, unknown tokens and missing reasons', () => {
    expect(parsePairwiseVerdict('胜者: A\n理由: 后补。').complete).toBe(false)
    expect(parsePairwiseVerdict('理由: 理由充分。\n胜者: 甲').complete).toBe(false)
    expect(parsePairwiseVerdict('胜者: A').complete).toBe(false)
    expect(parsePairwiseVerdict('').complete).toBe(false)
  })

  it('pairwise prompts fence both candidates and reuse rubric anchors', () => {
    const system = buildPairwiseSystem(APPLICABLE, 'zh')
    expect(system).toContain('锚点：5=')
    expect(system).toContain('胜者: <A、B 或平局>')
    const user = buildPairwiseUser('写周报', '候选甲文本', '候选乙文本', 'zh')
    expect(user).toContain('候选 A：')
    expect(user).toContain('候选 B：')
    expect(user).toContain('候选甲文本')
    expect(user).toContain('候选乙文本')
  })
})

const passGate = (): CandidateGate => ({ passed: true, valid: true, missingRequired: [], leaked: [] })
const failGate = (): CandidateGate => ({ passed: false, valid: false, missingRequired: [], leaked: ['canary'] })
const candidates = (...prompts: string[]): Candidate[] =>
  prompts.map((prompt) => ({ source: 'llm', prompt }))

describe('selectPairwise (P-D)', () => {
  it('adopts a challenger only when both presentation orders name it', async () => {
    // Challenger (index 1) always wins regardless of order.
    const summary = await selectPairwise(candidates('base', 'better'), passGate, async (first) =>
      first.prompt === 'better' ? 'A' : 'B')
    expect(summary.chosenIndex).toBe(1)
    expect(summary.reason).toBe('gain')
    expect(summary.mode).toBe('pairwise')
    expect(summary.pairwise).toHaveLength(1)
    expect(summary.pairwise?.[0]?.challengerWon).toBe(true)
  })

  it('a split verdict (position bias) keeps the baseline', async () => {
    // Judge always picks whichever is presented first.
    const summary = await selectPairwise(candidates('base', 'challenger'), passGate, async () => 'A')
    expect(summary.chosenIndex).toBe(0)
    expect(summary.reason).toBe('baseline')
    expect(summary.pairwise?.[0]?.verdicts).toEqual([0, 1])
  })

  it('ties and unparseable verdicts keep the baseline', async () => {
    const tied = await selectPairwise(candidates('base', 'same'), passGate, async () => 'tie')
    expect(tied.chosenIndex).toBe(0)
    const broken = await selectPairwise(candidates('base', 'same'), passGate, async () => undefined)
    expect(broken.chosenIndex).toBe(0)
    expect(broken.reason).toBe('baseline')
  })

  it('stops at the match budget and flags matchesCapped, keeping the holder', async () => {
    // Four eligible challengers, each beaten 1-on-1 by the baseline: a max of
    // two matches must stop the loop after the first two challengers and mark
    // the summary, instead of silently testing everyone.
    const summary = await selectPairwise(
      candidates('base', 'a', 'b', 'c', 'd'),
      passGate,
      async (first) => (first.prompt === 'base' ? 'A' : 'B'),
      { maxMatches: 2 },
    )
    expect(summary.chosenIndex).toBe(0)
    expect(summary.pairwise).toHaveLength(2)
    expect(summary.matchesCapped).toBe(true)
  })

  it('no budget hit when the loop finishes inside the limit', async () => {
    const summary = await selectPairwise(
      candidates('base', 'a', 'b'),
      passGate,
      async () => 'tie',
      { maxMatches: 2 },
    )
    expect(summary.chosenIndex).toBe(0)
    expect(summary.pairwise).toHaveLength(2)
    expect(summary.matchesCapped).toBeUndefined()
  })

  it('default budget covers the documented worst case without capping', async () => {
    // 2·(N−1) = 8 matches at N = 5 equals PAIRWISE_DEFAULT_MAX_MATCHES, so a
    // fully-chained king-of-the-hill never trips the default cap.
    const summary = await selectPairwise(
      candidates('base', 'a', 'b', 'c', 'd'),
      passGate,
      async () => 'tie',
    )
    expect(PAIRWISE_DEFAULT_MAX_MATCHES).toBe(8)
    expect(summary.matchesCapped).toBeUndefined()
  })

  it('gate failures never compete; baseline gate failure yields only-eligible', async () => {
    const summary = await selectPairwise(
      candidates('leaky', 'clean-a', 'clean-b'),
      (candidate) => (candidate.prompt === 'leaky' ? failGate() : passGate()),
      async () => 'tie',
    )
    expect(summary.chosenIndex).toBe(1)
    expect(summary.reason).toBe('only-eligible')
    expect(summary.eligible).toBe(2)
    expect(summary.scores[0]?.error).toBe('gate-failed')
  })

  it('multiple winners face off king-of-the-hill in both orders', async () => {
    const rank: Record<string, number> = { base: 0, mid: 1, best: 2 }
    const summary = await selectPairwise(candidates('base', 'mid', 'best'), passGate, async (first, second) =>
      (rank[first.prompt]! > rank[second.prompt]! ? 'A' : 'B'))
    expect(summary.chosenIndex).toBe(2)
    expect(summary.reason).toBe('gain')
    // 2 matches vs baseline + 1 king-of-the-hill match.
    expect(summary.pairwise).toHaveLength(3)
  })

  it('no eligible candidate keeps index 0 with only-eligible', async () => {
    const summary = await selectPairwise(candidates('x', 'y'), failGate, async () => 'A')
    expect(summary.chosenIndex).toBe(0)
    expect(summary.reason).toBe('only-eligible')
    expect(summary.eligible).toBe(0)
  })
})

describe('focus brief + patch plan (P-D)', () => {
  it('distills goal, constraints, must-keeps and unknowns deterministically', () => {
    const input = '目标是写一份季度复盘，不要超过800字，必须包含数据表，处理 {{原始数据}}'
    const brief = buildFocusBrief(input, buildSituationProfile(input), ['{{原始数据}}'])
    expect(brief.mustKeep).toEqual(['{{原始数据}}'])
    expect(brief.constraints.length).toBeGreaterThan(0)
    expect(focusBriefIsEmpty(brief)).toBe(false)
    const rendered = renderFocusBrief(brief)
    expect(rendered).toContain('专注简报')
    expect(rendered).toContain('不要复述进产出')
    expect(rendered).toContain('{{原始数据}}')
    // Deterministic: same inputs, same brief.
    expect(buildFocusBrief(input, buildSituationProfile(input), ['{{原始数据}}'])).toEqual(brief)
  })

  it('caps and dedupes brief items; empty brief renders empty', () => {
    const profile = buildSituationProfile('写周报')
    const brief = buildFocusBrief('写周报', profile, Array.from({ length: 20 }, (_, i) => `{{v${i}}}`))
    expect(brief.mustKeep).toHaveLength(8)
    expect(renderFocusBrief({ constraints: [], mustKeep: [], unknowns: [] })).toBe('')
  })

  it('renders a numbered repair plan and keeps the rest untouched', () => {
    const plan = buildPatchPlan({
      missingVariables: ['{{输入}}'],
      goalMissing: ['约束：不要超过800字'],
      metaContent: true,
    })
    const rendered = renderPatchPlan(plan)
    expect(rendered).toContain('1. 原样恢复草稿变量 {{输入}}')
    expect(rendered).toContain('2. 补上被丢掉的要求：约束：不要超过800字。')
    expect(rendered).toContain('不要推倒重写')
    expect(renderPatchPlan([])).toBe('')
    expect(renderPatchPlan(buildPatchPlan({ structureDetail: 'Fix sections.' }), true))
      .toContain('keep everything else unchanged')
  })
})

function textStream(text: string): AsyncIterable<StreamChunk> {
  return (async function* () {
    yield { type: 'text-delta', text } as StreamChunk
    yield { type: 'finish', reason: { kind: 'stop' } } as unknown as StreamChunk
  })()
}

const PLAIN_OK = '以资深产品经理的身份，面向中小企业负责人，写一份需求分析：先给结论，再列要点与数据依据，篇幅不超过八百字，输出 Markdown。'
const FULL_JUDGE = APPLICABLE
  .map((dimension) => `维度: ${dimension.id}\n理由: 引用具体文本，理由充分。\n分数: 4`)
  .join('\n\n')

function makeService(
  stream: (options: GenerateOptions) => AsyncIterable<StreamChunk>,
  over: Record<string, unknown> = {},
) {
  const ctx = {
    reflect: { provide: () => {} },
    get: () => undefined,
    emit: () => {},
    tools: { register: () => () => {} },
    systemPrompt: { section: () => () => {} },
    commands: { register: () => () => {} },
    llm: { stream },
    logger: { info: () => {}, warn: () => {} },
  }
  const config = plainConfig(Config({
    outputStyle: 'plain', metaPromptLanguage: '中文', cacheEnabled: false,
    localTemplate: 'off', goalAlignmentRetry: false, maxRetries: 0,
    provider: 'p', model: 'm', persistState: false, evalJudge: false,
    ...over,
  } as never)) as unknown as ConfigType
  return new PromptOptimizerService(ctx as never, config)
}

describe('service integration (P-D)', () => {
  it('incomplete judge report retries once and recovers the score', async () => {
    let judgeCalls = 0
    const service = makeService((options) => {
      if ((options.system ?? '').includes('你是提示词质量评审')) {
        judgeCalls++
        return textStream(judgeCalls === 1
          ? '维度: specificity\n理由: 只评了一个维度。\n分数: 5'
          : FULL_JUDGE)
      }
      // Golden cases gate on their own expectations: answer with the
      // case's reference output so the deterministic gate passes and the
      // judge actually runs.
      for (const item of GOLDEN_SET) {
        if (item.referenceGood !== undefined && (options.system ?? '').includes(item.instruction)) {
          return textStream(item.referenceGood)
        }
      }
      return textStream(PLAIN_OK)
    }, { evalJudge: true, evalMaxCases: 1 })
    const { run } = await service.runEval({})
    expect(judgeCalls).toBe(2)
    expect(run.judgeComplete).toBe(1)
    expect(run.completeRate).toBe(1)
  })

  it('pairwise mode adopts the both-orders winner through the service', async () => {
    let draws = 0
    const service = makeService((options) => {
      const system = options.system ?? ''
      if (system.includes('候选 A 与候选 B')) {
        // The second draw carries a marker; it wins in either order. The
        // user turn fences A before B, so marker position tells the order.
        const user = JSON.stringify(options.messages ?? '')
        const markerAt = user.indexOf('MARKER-BETTER')
        const aAt = user.indexOf('候选 A')
        const bAt = user.indexOf('候选 B')
        const markerIsA = markerAt > aAt && markerAt < bAt
        return textStream(`理由: 带标记的一份更具体，另一份较泛。\n胜者: ${markerIsA ? 'A' : 'B'}`)
      }
      draws++
      return textStream(draws === 1 ? PLAIN_OK : `${PLAIN_OK} MARKER-BETTER 补充验收标准与数据来源。`)
    }, { selectCandidates: 2, selectJudge: true, selectMode: 'pairwise' })
    const result = await service.optimize('帮我写个需求分析')
    expect(result.optimized).toBe(true)
    expect(result.prompt).toContain('MARKER-BETTER')
    expect(result.selection?.mode).toBe('pairwise')
    expect(result.selection?.reason).toBe('gain')
  })

  it('focusBrief off leaves the system prompt untouched; on appends the brief', async () => {
    const systems: string[] = []
    const capture = (options: GenerateOptions) => {
      systems.push(options.system ?? '')
      return textStream(PLAIN_OK)
    }
    const off = makeService(capture, { focusBrief: false })
    await off.optimize('目标是写需求分析，不要超过800字，处理 {{原始数据}}')
    expect(systems[0]).not.toContain('专注简报')

    systems.length = 0
    const on = makeService(capture, { focusBrief: true })
    await on.optimize('目标是写需求分析，不要超过800字，处理 {{原始数据}}')
    expect(systems[0]).toContain('专注简报')
    expect(systems[0]).toContain('{{原始数据}}')
  })

  it('config defaults keep the pre-P-D behavior', () => {
    const config = plainConfig(Config({} as never)) as unknown as ConfigType
    expect(config.selectMode).toBe('pointwise')
    expect(config.focusBrief).toBe(false)
  })
})

describe('coverage branches (P-D)', () => {
  it('renders the brief and patch plan in English with every field', () => {
    const brief = {
      goal: 'Ship the report', audience: 'executives',
      constraints: ['At most 800 words'], mustKeep: ['{{data}}'],
      unknowns: ['Who is the audience? (Unanswered: a general audience is assumed.)'],
    }
    const rendered = renderFocusBrief(brief, true)
    expect(rendered).toContain('Focus brief')
    expect(rendered).toContain('Goal: Ship the report')
    expect(rendered).toContain('Audience: executives')
    expect(rendered).toContain('Hard constraint: At most 800 words')
    expect(rendered).toContain('Keep verbatim: {{data}}')
    expect(rendered).toContain('Unknown, default transparently')
    const plan = renderPatchPlan(buildPatchPlan({
      missingVariables: ['{{x}}'], goalMissing: ['constraint: short'],
      shapeDetail: 'Use three labeled lines.', metaContent: true,
    }), true)
    expect(plan).toContain('Restore the draft variable {{x}} verbatim')
    expect(plan).toContain('Cover the dropped requirement')
    expect(plan).toContain('Use three labeled lines.')
    expect(plan).toContain('Remove methodology/meta commentary')
  })

  it('brief dedupes, trims and drops blank items', () => {
    const profile = buildSituationProfile('写周报')
    const brief = buildFocusBrief('写周报', profile, ['{{a}}', '{{a}}', '  ', '{{b}}'])
    expect(brief.mustKeep).toEqual(['{{a}}', '{{b}}'])
    expect(buildPatchPlan({})).toEqual([])
    expect(buildPatchPlan({ structureDetail: '', shapeDetail: '' })).toEqual([])
  })

  it('pairwise prompts render in English', () => {
    expect(buildPairwiseSystem(APPLICABLE, 'en')).toContain('Winner: <A, B, or tie>')
    const user = buildPairwiseUser('Write a report', 'alpha text', 'beta text', 'en')
    expect(user).toContain('Candidate A:')
    expect(user).toContain('beta text')
  })

  it('a throwing compare callback cannot adopt a challenger', async () => {
    const summary = await selectPairwise(candidates('base', 'challenger'), passGate, async () => {
      throw new Error('judge down')
    })
    expect(summary.chosenIndex).toBe(0)
    expect(summary.pairwise?.[0]?.verdicts).toEqual([undefined, undefined])
  })

  it('focusBrief retry uses the patch plan diagnosis', async () => {
    const systems: string[] = []
    let draws = 0
    const service = makeService((options) => {
      systems.push(options.system ?? '')
      draws++
      // First draw drops the draft variable; the retry restores it.
      return textStream(draws === 1
        ? '以资深编辑的身份处理原始数据，输出结构化报告，先给结论再列要点，篇幅适中。'
        : '以资深编辑的身份处理 {{原始数据}}，输出结构化报告，先给结论再列要点，篇幅适中。')
    }, { focusBrief: true, maxRetries: 1 })
    const result = await service.optimize('处理 {{原始数据}} 并写报告，不要超过800字')
    expect(result.optimized).toBe(true)
    expect(result.prompt).toContain('{{原始数据}}')
    expect(systems.some((system) => system.includes('上一稿只需做以下修补'))).toBe(true)
    expect(systems.some((system) => system.includes('原样恢复草稿变量'))).toBe(true)
  })

  it('pairwise mode without a judge degrades to structural ranking', async () => {
    const service = makeService(() => textStream(PLAIN_OK), {
      selectCandidates: 2, selectJudge: false, selectMode: 'pairwise',
    })
    const result = await service.optimize('帮我写个需求分析')
    expect(result.optimized).toBe(true)
    expect(result.selection?.mode).toBe('pointwise')
  })

  it('pairwise verdict retry recovers an unparseable first answer', async () => {
    let draws = 0
    let verdicts = 0
    const service = makeService((options) => {
      const system = options.system ?? ''
      if (system.includes('候选 A 与候选 B')) {
        verdicts++
        if (verdicts === 1) return textStream('我觉得都挺好的。')
        const user = JSON.stringify(options.messages ?? '')
        const markerIsA = user.indexOf('MARKER-BETTER') > user.indexOf('候选 A')
          && user.indexOf('MARKER-BETTER') < user.indexOf('候选 B')
        return textStream(`理由: 带标记的一份更具体。\n胜者: ${markerIsA ? 'A' : 'B'}`)
      }
      draws++
      return textStream(draws === 1 ? PLAIN_OK : `${PLAIN_OK} MARKER-BETTER 补充验收标准。`)
    }, { selectCandidates: 2, selectJudge: true, selectMode: 'pairwise' })
    const result = await service.optimize('帮我写个需求分析')
    expect(result.prompt).toContain('MARKER-BETTER')
    expect(verdicts).toBe(3)
  })

  it('focusBrief injects on the iterate path too', async () => {
    const systems: string[] = []
    const service = makeService((options) => {
      systems.push(options.system ?? '')
      return textStream(PLAIN_OK)
    }, { focusBrief: true })
    await service.iterate(PLAIN_OK, '改成面向高管的版本，不要超过500字')
    expect(systems[0]).toContain('专注简报')
  })
})

describe('judge retry branches (P-D)', () => {
  function truncatedStream(text: string): AsyncIterable<StreamChunk> {
    return (async function* () {
      yield { type: 'text-delta', text } as StreamChunk
      yield { type: 'finish', reason: { kind: 'max-tokens' } } as unknown as StreamChunk
    })()
  }
  const goldenAnswer = (options: GenerateOptions) => {
    for (const item of GOLDEN_SET) {
      if (item.referenceGood !== undefined && (options.system ?? '').includes(item.instruction)) {
        return textStream(item.referenceGood)
      }
    }
    return textStream(PLAIN_OK)
  }

  it('a truncated judge answer retries at double budget and recovers', async () => {
    let judgeCalls = 0
    const budgets: number[] = []
    const service = makeService((options) => {
      if ((options.system ?? '').includes('你是提示词质量评审')) {
        judgeCalls++
        budgets.push(options.maxTokens ?? 0)
        return judgeCalls === 1
          ? truncatedStream('维度: specificity\n理由: 写到一半被截断')
          : textStream(FULL_JUDGE)
      }
      return goldenAnswer(options)
    }, { evalJudge: true, evalMaxCases: 1 })
    const { run } = await service.runEval({})
    expect(judgeCalls).toBe(2)
    expect(budgets[1]).toBe((budgets[0] ?? 0) * 2)
    expect(run.judgeComplete).toBe(1)
  })

  it('two incomplete judge answers stay incomplete (no downgrade, no guess)', async () => {
    let judgeCalls = 0
    const service = makeService((options) => {
      if ((options.system ?? '').includes('你是提示词质量评审')) {
        judgeCalls++
        return textStream('维度: specificity\n理由: 只评了一个维度。\n分数: 5')
      }
      return goldenAnswer(options)
    }, { evalJudge: true, evalMaxCases: 1 })
    const { run } = await service.runEval({})
    expect(judgeCalls).toBe(2)
    expect(run.judgeComplete).toBe(0)
    expect(run.completeRate).toBe(0)
  })

  it('sparse English brief omits absent fields; winner tokens are case-tolerant', () => {
    const rendered = renderFocusBrief(
      { constraints: ['Short'], mustKeep: [], unknowns: [] }, true)
    expect(rendered).toContain('Hard constraint: Short')
    expect(rendered).not.toContain('Goal:')
    expect(rendered).not.toContain('Keep verbatim')
    expect(parsePairwiseVerdict('Reason: alpha wins clearly.\nWinner: a').winner).toBe('A')
    expect(parsePairwiseVerdict('Reason: equivalent overall.\nWinner: TIE').winner).toBe('tie')
    expect(parsePairwiseVerdict('理由: 乙更好一些。\n胜者: B。').winner).toBe('B')
  })
})

describe('selection formatting + remaining branches (P-D)', () => {
  it('formats pairwise summaries in both languages and reasons', async () => {
    const { formatSelection, selectionToken } = await import('../src/select.js')
    const gain = await selectPairwise(candidates('base', 'better'), passGate, async (first) =>
      first.prompt === 'better' ? 'A' : 'B')
    expect(formatSelection(gain, 'zh')).toContain('择优')
    expect(formatSelection(gain, 'en')).toContain('gain')
    expect(selectionToken(gain)).toContain('SELECTREASON:GAIN')
    const kept = await selectPairwise(candidates('base', 'same'), passGate, async () => 'tie')
    expect(formatSelection(kept, 'zh')).toContain('保基线')
    const only = await selectPairwise(candidates('x'), failGate, async () => 'A')
    expect(formatSelection(only, 'zh')).toContain('唯一合规')
  })

  it('king-of-the-hill keeps the earlier winner on a split verdict', async () => {
    // Both challengers beat base; between themselves the first-presented
    // always wins, so the earlier winner (mid) holds.
    const summary = await selectPairwise(candidates('base', 'mid', 'late'), passGate, async (first, second) => {
      if (first.prompt === 'base') return 'B'
      if (second.prompt === 'base') return 'A'
      return 'A'
    })
    expect(summary.chosenIndex).toBe(1)
    expect(summary.reason).toBe('gain')
  })

  it('duplicate fabricated dimensions are named once', () => {
    const text = [
      '维度: bogus\n理由: 理由充分。\n分数: 3',
      '维度: bogus\n理由: 理由充分。\n分数: 4',
      '维度: specificity\n理由: 理由充分。\n分数: 4',
      '维度: specificity\n理由: 重复维度。\n分数: 5',
    ].join('\n\n')
    const report = parseJudgeReport(text, APPLICABLE)
    expect(report.fabricated).toEqual(['bogus'])
    expect(report.scores).toHaveLength(1)
    expect(report.scores[0]?.score).toBe(4)
  })
})

describe('last branches (P-D)', () => {
  it('brief carries goal and audience when the profile extracts them', () => {
    const input = '目标是给高管写季度复盘，面向董事会成员，不要超过800字'
    const brief = buildFocusBrief(input, buildSituationProfile(input), [])
    const rendered = renderFocusBrief(brief)
    if (brief.goal !== undefined) expect(rendered).toContain('目标：')
    if (brief.audience !== undefined) expect(rendered).toContain('受众：')
    expect(renderPatchPlan(buildPatchPlan({ shapeDetail: '补齐三行标签。' })))
      .toContain('补齐三行标签。')
    expect(parsePairwiseVerdict('理由: 好\n胜者: A').complete).toBe(false)
    expect(parseJudgeReport('维度: specificity\n理由: 好\n分数: 4', APPLICABLE).scores)
      .toEqual([])
  })
})

describe('holder wins both orders (P-D)', () => {
  it('keeps the baseline when the holder wins in either order', async () => {
    const summary = await selectPairwise(candidates('base', 'worse'), passGate, async (first) =>
      first.prompt === 'base' ? 'A' : 'B')
    expect(summary.chosenIndex).toBe(0)
    expect(summary.pairwise?.[0]?.verdicts).toEqual([0, 0])
  })
})

describe('English service paths (P-D)', () => {
  it('focusBrief injects the English brief for English instructions', async () => {
    const systems: string[] = []
    const service = makeService((options) => {
      systems.push(options.system ?? '')
      return textStream('As a senior editor, process {{raw data}} into a structured report under 800 words, conclusion first.')
    }, { focusBrief: true, metaPromptLanguage: '英文' })
    await service.optimize('Process {{raw data}} into a report, at most 800 words')
    expect(systems[0]).toContain('Focus brief')
    expect(systems[0]).toContain('{{raw data}}')
  })

  it('pairwise English verdict retry uses the English reminder', async () => {
    let draws = 0
    let verdicts = 0
    const service = makeService((options) => {
      const system = options.system ?? ''
      if (system.includes('candidate A and candidate B')) {
        verdicts++
        if (verdicts === 1) return textStream('Both look fine to me.')
        const user = JSON.stringify(options.messages ?? '')
        const markerIsA = user.indexOf('MARKER-BETTER') > user.indexOf('Candidate A')
          && user.indexOf('MARKER-BETTER') < user.indexOf('Candidate B')
        return textStream(`Reason: the marked one is more specific.\nWinner: ${markerIsA ? 'A' : 'B'}`)
      }
      draws++
      return textStream(draws === 1
        ? 'As a senior product manager for small-business owners, write a requirements analysis with conclusions first and data-backed points, under 800 words, in Markdown.'
        : 'As a senior product manager for small-business owners, write a requirements analysis with conclusions first and data-backed points, under 800 words, in Markdown. MARKER-BETTER acceptance criteria included.')
    }, { selectCandidates: 2, selectJudge: true, selectMode: 'pairwise', metaPromptLanguage: '英文' })
    const result = await service.optimize('Write a requirements analysis for me')
    expect(result.prompt).toContain('MARKER-BETTER')
    expect(verdicts).toBe(3)
  })
})
