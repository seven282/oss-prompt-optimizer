import { describe, expect, it, vi } from 'vitest'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Config } from '../src/config.js'
import {
  AUTO_OPTIMIZE_NOTE,
  isPromptOptimizerMessage,
  isTriggered,
  messageText,
  optimizedMessage,
  registerAutoOptimizeHook,
} from '../src/hook.js'
import type { Capabilities } from '../src/compat/capability.js'
import type { OptimizeOptions, PromptOptimizerService } from '../src/optimizer.js'

const BASE_CONFIG: Config = {
  temperature: 0.2,
  maxTokens: 1200,
  maxRetries: 1,
  maxCalls: 4,
  maxInputChars: 4000,
  maxInputTokens: 3000,
  timeoutMs: 1000,
  outputLanguage: 'auto',
  outputStyle: 'sections',
  metaPromptLanguage: '中文',
  autoOptimize: true,
  autoOptimizePrefix: '/optimize ',
  minSectionChars: 10,
  maxTokenRetryFactor: 2,
  maxTokensCap: 8000,
  maxTotalTokens: 20000,
  retryTemperatureStep: 0.3,
  skipIfAlreadyOptimized: false,
  selfRefine: false,
  templateId: 'default',
  autoOptimizeAll: false,
  hookIncludeOriginal: false,
  contextAware: false,
  contextMaxMessages: 6,
  contextMaxTokens: 1500,
  outputLengthMaxTokens: 800,
  situationProfileLevel: 'full',
  goalAlignmentRetry: true,
  optimizationProfile: 'balanced',
  earlyStop: true,
  cacheEnabled: true,
  cacheMaxEntries: 200,
  cacheTtlMs: 600000,
  cacheFuzzyMatch: true,
  cacheFuzzyThreshold: 0.6,
  senseNeeds: false,
  earlyStopTailChunks: 12,
  earlyStopTailGrowth: 48,
  builtinExamples: true,
  sceneRefEnabled: true,
  classifier: 'heuristic',
  localTemplate: 'off',
  hybridAlignThreshold: 0.4,
  autoAdapt: false,
  previewBeforeWrite: false,
  provider: '',
  model: '',
  minAdaptEpisodes: 10,
  persistState: false,
  evalThreshold: 0.6,
  evalRegressionTolerance: 0.02,
  evalMaxCases: 8,
  evalJudge: false,
  evalMineSessions: false,
  evalMineLimit: 5,
  // Best-of-N selection + host feedback signals (1.12.0): off/minimal by default.
  selectCandidates: 1,
  selectMinGain: 0.05,
  selectJudge: true,
  selectMode: 'pointwise',
  focusBrief: false,
  feedbackAdapt: true,
  feedbackScanLimit: 8,
  learning: 'off',
  learningExploreFloor: 0.1,
    learningWarmupObservations: 50,
  runTimeoutMs: 0,
  transientRetries: 1,
  transientRetryDelayMs: 1,
  referenceExpansion: false,
  referenceRoots: [],
  referenceMaxCount: 8,
  referenceFileMaxBytes: 32768,
  referenceTotalMaxBytes: 65536,
  clarifyQuestions: false,
  clarifyMaxQuestions: 3, shortcutOptimize: 'mod+shift+o', historyEnabled: false, historyMaxEntries: 50, enhanceMode: 'off',
}

const FOUR_SECTIONS = `## Role
专家

## Task
写周报

## Context
团队周会

## Format
Markdown`

function userMessage(text: string) {
  return createUserMessage({
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  })
}

type Listener = (payload: {
  agent: unknown
  messages: ReturnType<typeof userMessage>[]
  turn: number
  step: number
  signal: AbortSignal
}, next: () => Promise<unknown>) => Promise<unknown>

interface HookHarness {
  on: ReturnType<typeof vi.fn>
  warn: ReturnType<typeof vi.fn>
  listener: Listener | undefined
}

function makeHarness(): HookHarness {
  const state: HookHarness = { on: undefined as never, warn: vi.fn(), listener: undefined }
  const on = vi.fn((_event: string, handler: Listener) => {
    state.listener = handler
    return () => {}
  })
  state.on = on
  return state
}

function register(
  state: HookHarness,
  config: Config,
  service: PromptOptimizerService,
  capabilities?: Capabilities,
) {
  const ctx = { on: state.on, logger: { warn: state.warn } } as never
  if (capabilities === undefined) registerAutoOptimizeHook(ctx, config, service)
  else registerAutoOptimizeHook(ctx, config, service, capabilities)
}

function nextDecision(messages: ReturnType<typeof userMessage>[]) {
  return vi.fn(async () => ({ kind: 'enter', messages }) as const)
}

describe('helpers', () => {
  it('extracts concatenated text blocks', () => {
    const message = createUserMessage({
      content: [
        { type: 'text', text: '前' },
        { type: 'text', text: '后' },
      ],
      source: { kind: 'user' },
    })
    expect(messageText(message)).toBe('前后')
  })

  it('matches only when the prefix is present and non-empty', () => {
    expect(isTriggered('/optimize 写周报', '/optimize ')).toBe(true)
    expect(isTriggered('写周报', '/optimize ')).toBe(false)
    expect(isTriggered('写周报', '')).toBe(false)
  })

  it('builds a replacement message carrying the optimized prompt', () => {
    const message = optimizedMessage(FOUR_SECTIONS)
    const text = messageText(message)
    expect(text).toContain(AUTO_OPTIMIZE_NOTE)
    expect(text).toContain(FOUR_SECTIONS)
    // Producer attribution uses the plugin's own dsh 0.2 kind, not `user`.
    expect(message.source).toEqual({ kind: 'prompt-optimizer' })
  })
})

describe('registerAutoOptimizeHook', () => {
  /** Mock service; `all` drives `isAutoOptimizeAll()` (the hook reads it live). */
  function mockService(optimizeImpl: () => Promise<unknown>, all = false) {
    const optimize = vi.fn((_rawInput: string, _options?: OptimizeOptions) => optimizeImpl())
    const service = {
      optimize,
      isAutoOptimizeAll: vi.fn(() => all),
    } as unknown as PromptOptimizerService
    return { service, optimize }
  }

  it('registers while disabled and follows the live autoOptimize switch', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    // The settings panel mutates this snapshot in place (volatile field), so
    // the test flips the same object the listener captured.
    const config = { ...BASE_CONFIG, autoOptimize: false }
    register(state, config, service)
    expect(state.on).toHaveBeenCalledTimes(1)

    const run = async () => {
      const messages = [userMessage('/optimize 帮我写周报')]
      const next = nextDecision(messages)
      await state.listener!(
        { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
        next,
      )
      return next
    }

    // Initially off: pass-through, no model work.
    expect(await run()).toHaveBeenCalled()
    expect(service.optimize).not.toHaveBeenCalled()

    // Panel turns it on: the already-registered listener picks it up.
    config.autoOptimize = true
    expect(await run()).not.toHaveBeenCalled()
    expect(service.optimize).toHaveBeenCalledTimes(1)

    // And off again: hot in both directions, no restart.
    config.autoOptimize = false
    expect(await run()).toHaveBeenCalled()
    expect(service.optimize).toHaveBeenCalledTimes(1)
  })

  it('does not register without createUserMessage, and warns even when disabled', () => {
    const state = makeHarness()
    const capabilities = { defineTool: null, createUserMessage: null, BlockAssembler: null } as unknown as Capabilities
    register(state, { ...BASE_CONFIG, autoOptimize: false }, {} as PromptOptimizerService, capabilities)
    expect(state.on).not.toHaveBeenCalled()
    expect(state.warn).toHaveBeenCalledWith(expect.stringContaining('createUserMessage'))
  })

  it('degrades with a warning when the host has no event bus', () => {
    const warn = vi.fn()
    const ctx = { logger: { warn } } as never
    expect(() => registerAutoOptimizeHook(ctx, BASE_CONFIG, {} as PromptOptimizerService)).not.toThrow()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ctx.on'))
  })

  it('never re-optimizes its own replacement in all-mode (anti-loop)', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }), true)
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('帮我写周报')]
    const decision = await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      nextDecision(messages),
    ) as { kind: 'enter'; messages: ReturnType<typeof userMessage>[] }
    expect(service.optimize).toHaveBeenCalledTimes(1)

    // Feed the replacement straight back in: it must pass through untouched.
    const next = nextDecision(decision.messages)
    await state.listener!(
      { agent: {}, messages: decision.messages, turn: 0, step: 1, signal: new AbortController().signal },
      next,
    )
    expect(next).toHaveBeenCalled()
    expect(service.optimize).toHaveBeenCalledTimes(1)
  })

  it('skips legacy-attributed and note-only own messages, then optimizes the next user message', async () => {
    const legacy = createUserMessage({
      content: [{ type: 'text', text: '旧版优化结果' }],
      source: { kind: 'plugin', plugin: 'prompt-optimizer' } as never,
    })
    const noteOnly = userMessage(`${AUTO_OPTIMIZE_NOTE}\n\n${FOUR_SECTIONS}`)
    expect(isPromptOptimizerMessage(legacy, messageText(legacy))).toBe(true)
    expect(isPromptOptimizerMessage(noteOnly, messageText(noteOnly))).toBe(true)
    expect(isPromptOptimizerMessage(userMessage('普通消息'), '普通消息')).toBe(false)

    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }), true)
    register(state, BASE_CONFIG, service)
    const messages = [legacy, noteOnly, userMessage('帮我写月报')]
    const next = nextDecision(messages)
    const decision = await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    ) as { kind: 'enter'; messages: ReturnType<typeof userMessage>[] }
    // Skipped own messages do not consume the one-per-step attempt.
    expect(service.optimize).toHaveBeenCalledTimes(1)
    expect(service.optimize).toHaveBeenCalledWith('帮我写月报', expect.anything())
    expect(decision.messages[0]).toBe(legacy)
    expect(decision.messages[1]).toBe(noteOnly)
  })

  it('scopes the cache to the session when the agent exposes one, else the hook domain', async () => {
    const state = makeHarness()
    const { service, optimize } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    register(state, BASE_CONFIG, service)

    const withSession = [userMessage('/optimize 帮我写周报')]
    await state.listener!(
      { agent: { session: { id: 'sess-1' } }, messages: withSession, turn: 0, step: 0, signal: new AbortController().signal },
      nextDecision(withSession),
    )
    expect(optimize.mock.calls[0]![1]?.cacheScope).toBe('session:sess-1')

    const anonymous = [userMessage('/optimize 帮我写月报')]
    await state.listener!(
      { agent: {}, messages: anonymous, turn: 0, step: 0, signal: new AbortController().signal },
      nextDecision(anonymous),
    )
    expect(optimize.mock.calls[1]![1]?.cacheScope).toBe('hook')
  })

  it('replaces a triggered message with the optimized prompt', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('/optimize 帮我写周报')]
    const next = nextDecision(messages)
    const decision = await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )

    expect(service.optimize).toHaveBeenCalledWith('帮我写周报', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(decision).toEqual({ kind: 'enter', messages: [expect.any(Object)] })
    const replaced = (decision as { kind: 'enter'; messages: ReturnType<typeof userMessage>[] }).messages[0]
    expect(messageText(replaced)).toContain(FOUR_SECTIONS)
    expect(next).not.toHaveBeenCalled()
  })

  it('preserves the message when the prefix is absent', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => null)
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('普通消息，没有触发前缀')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    expect(service.optimize).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalled()
  })

  it('preserves the message when optimization fails', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => { throw new Error('model exploded') })
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('/optimize 帮我写周报')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    expect(next).toHaveBeenCalled()
  })

  it('preserves the message when optimization falls back unoptimized', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: '/optimize 帮我写周报', optimized: false, error: 'missing sections', retries: 1 }))
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('/optimize 帮我写周报')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    expect(next).toHaveBeenCalled()
  })

  it('optimizes at most one message per step', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('/optimize 第一条'), userMessage('/optimize 第二条')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    expect(service.optimize).toHaveBeenCalledTimes(1)
  })

  it('optimizes every text message when the runtime all-mode is on', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }), true)
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('普通消息，没有触发前缀')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    // The full text is the instruction (no prefix stripped).
    expect(service.optimize).toHaveBeenCalledWith('普通消息，没有触发前缀', expect.anything())
    expect(next).not.toHaveBeenCalled()
  })

  it('keeps the original instruction in the replacement when hookIncludeOriginal', async () => {
    const state = makeHarness()
    const { service } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    register(state, { ...BASE_CONFIG, hookIncludeOriginal: true }, service)

    const messages = [userMessage('/optimize 帮我写周报')]
    const next = nextDecision(messages)
    const decision = await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    const replaced = (decision as { kind: 'enter'; messages: ReturnType<typeof userMessage>[] }).messages[0]
    const text = messageText(replaced)
    expect(text).toContain('帮我写周报')
    expect(text).toContain(FOUR_SECTIONS)
  })

  it('passes no context when contextAware is off', async () => {
    const state = makeHarness()
    const { service, optimize } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    register(state, BASE_CONFIG, service)

    const messages = [userMessage('上一轮'), userMessage('/optimize 帮我写周报')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    const options = optimize.mock.calls[0]![1]
    expect(options?.context).toBeUndefined()
  })

  it('gathers prior messages as context when contextAware is on', async () => {
    const state = makeHarness()
    const { service, optimize } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    register(state, { ...BASE_CONFIG, contextAware: true, contextMaxMessages: 6, contextMaxTokens: 1500 }, service)

    const messages = [userMessage('第一轮：明确了需求'), userMessage('第二轮：预算 5 万'), userMessage('/optimize 帮我写周报')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    const options = optimize.mock.calls[0]![1]
    expect(options?.context).toContain('第一轮：明确了需求')
    expect(options?.context).toContain('第二轮：预算 5 万')
    // The instruction itself (with its trigger prefix) is not part of the context.
    expect(options?.context).not.toContain('帮我写周报')
  })

  it('omits the context key when there are no prior messages', async () => {
    const state = makeHarness()
    const { service, optimize } = mockService(async () => ({ prompt: FOUR_SECTIONS, optimized: true, retries: 0 }))
    register(state, { ...BASE_CONFIG, contextAware: true }, service)

    const messages = [userMessage('/optimize 帮我写周报')]
    const next = nextDecision(messages)
    await state.listener!(
      { agent: {}, messages, turn: 0, step: 0, signal: new AbortController().signal },
      next,
    )
    const options = optimize.mock.calls[0]![1]
    expect(options?.context).toBeUndefined()
  })
})
