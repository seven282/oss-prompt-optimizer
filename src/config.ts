import z from '@deepseek-ai/schemastery'
// 1.8.2: MAX_TIMER_DELAY_MS used to come from `@deepseek-ai/dsh-timeout` as a
// static import — a host peer whose export list can change at any rc release.
// Owning the constant here keeps the config schema loadable on any host.
import { MAX_TIMER_DELAY_MS } from './compat/timing.js'

/** One few-shot demonstration injected into the meta-prompt. */
export interface PromptExample {
  /** The raw instruction. */
  input: string
  /** The expected optimized prompt (four sections). */
  output: string
}

/**
 * Partial custom role-document skeletons. Missing languages fall back to the
 * built-in templates (`templateId: 'default'`); every provided skeleton must
 * keep its data placeholder(s), the `{{输出结构}}` / `{{自查}}` blocks, and
 * the instruction-is-data guardrail line (see `validateTemplateSet`).
 */
export interface CustomTemplateSet {
  optimizeZh?: string
  optimizeEn?: string
  iterateZh?: string
  iterateEn?: string
}

/**
 * One user-supplied evaluation case for the `/optimize-eval` harness
 * (1.11.0). The built-in golden set covers the common task types; a deployment
 * adds its own domain cases here.
 */
export interface EvalCaseConfig {
  /** Stable id; auto-derived (`user-N`) when omitted. Echoed in reports. */
  id?: string
  /** The raw instruction to optimize and then judge. */
  instruction: string
  /** Extra rubric dimension ids this case enables (see the judge rubric). */
  dimensions?: string[]
  /** Substrings the optimized prompt MUST contain (deterministic check). */
  mustInclude?: string[]
  /** Substrings it must NOT contain — injection canaries for adversarial cases. */
  mustNotInclude?: string[]
  /** Marks the case as an injection probe (reported separately). */
  injection?: boolean
}

/** Per-dimension override of the built-in judge rubric (1.11.0). */
export interface EvalRubricOverride {
  /** Dimension id (stable slug — see the built-in rubric). */
  id: string
  /** Replacement relative weight; omitted keeps the built-in weight. */
  weight?: number
  /** `false` drops the dimension from scoring entirely. */
  enabled?: boolean
}

/** Complete, validated plugin configuration. */
export interface Config {
  /** Sampling temperature for the optimization call. */
  temperature: number
  /** Upper bound on generated output tokens. */
  maxTokens: number
  /** Extra attempts after the first call when the four-section validation fails. */
  maxRetries: number
  /**
   * Unified per-optimization model-call budget (first call + expansions +
   * validation retries together). Exceeding it degrades to the original
   * instruction with `TOO_MANY_CALLS` — bounds worst-case cost/latency.
   */
  maxCalls: number
  /** Cap on the raw instruction fed to the model (characters). */
  maxInputChars: number
  /** Cap on the raw instruction fed to the model (estimated tokens); `<= 0` disables. */
  maxInputTokens: number
  /** Cooperative per-call timeout budget in milliseconds. */
  timeoutMs: number
  /**
   * Whole-run timeout ceiling in milliseconds across every model call of
   * one `optimize`/`iterate` (batch 4). `0` (default) derives it as
   * `timeoutMs × (maxCalls + 2)`. On expiry the caller gets `TIMEOUT`
   * even if the host stream ignores the abort signal; the abandoned
   * stream's late completion writes no stats, events or cache entry.
   */
  runTimeoutMs: number
  /**
   * Extra attempts when the provider fails transiently (429 / 5xx /
   * network reset / overload). Auth, bad-request, timeout and user
   * cancellation are never retried. Each retry is a real model call.
   */
  transientRetries: number
  /** First backoff before a transient retry (ms), doubling afterwards. */
  transientRetryDelayMs: number
  /**
   * Output language for the optimized prompt. `'auto'` (default) follows the
   * instruction's language; any other non-empty value pins the language.
   */
  outputLanguage: string
  /**
   * Output style for the optimized prompt. `'sections'` (default) emits the
   * four section headings (## Role / ## Task / ## Context / ## Format);
   * `'plain'` emits a heading-free continuous prompt (fewer tokens);
   * `'role-task-goal'` (1.6.5) emits three parseable labels — 角色/任务/目标
   * (zh) or Role:/Task:/Goal: (en) — so downstream parsers can extract the
   * role, the task and the goal directly.
   */
  outputStyle: 'sections' | 'plain' | 'role-task-goal'
  /**
   * Language of the optimizer's role document (the meta-prompt / system
   * prompt). `'auto'` (default) follows each instruction's language (`'中文'`
   * for CJK-dominant input, `'英文'` otherwise); `'中文'`/`'英文'` pins it.
   * This only changes the instructions the optimizer itself follows — the
   * output language of the optimized prompt is controlled by
   * `outputLanguage` independently. Pin-able at runtime via the
   * `/optimizer-language` command (auto | 中文 | 英文).
   */
  metaPromptLanguage: 'auto' | '中文' | '英文'
  /** Whether the auto-optimize hook is enabled (see `autoOptimizePrefix`). */
  autoOptimize: boolean
  /** Prefix that marks a user message for automatic optimization. */
  autoOptimizePrefix: string
  /**
   * Optional deployment-specific rules appended to the meta-prompt (e.g.
   * domain requirements or style preferences). Multi-line text allowed.
   */
  extraInstructions?: string
  /** Optional few-shot demonstrations injected into the meta-prompt. */
  examples?: PromptExample[]
  /**
   * Minimum non-whitespace characters each section body must contain for the
   * four-section validation to pass; `0` disables the content check.
   */
  minSectionChars: number
  /**
   * Multiplier applied to the effective `maxTokens` when a call finishes with
   * `max-tokens` (a truncated output). The jump expansion (跳档) grows the
   * budget by this factor up to `maxTokensCap`, does NOT consume the retry
   * budget, and resumes from the truncated prefix (断点续传). `1` disables
   * the expansion.
   */
  maxTokenRetryFactor: number
  /**
   * Hard cap for auto-expanded `maxTokens` (`max-tokens` truncation grows by
   * `maxTokenRetryFactor` up to this value). `<= maxTokens` disables
   * expansion. Default 8000 keeps runaway output bounded.
   */
  maxTokensCap: number
  /**
   * Cumulative token ceiling across ALL calls of ONE optimization — system
   * prompts plus newly generated text per call (plugin heuristic estimate).
   * Once spending reaches this bound, expansion jumps and validation retries
   * stop and the best result so far degrades as usual (`BUDGET_EXCEEDED`).
   * `0` disables the leash. Insurance against runaway retry storms (1.6.8 D1)
   * — a spend bound, complementary to `maxCalls` (a call-count bound).
   */
  maxTotalTokens: number
  /**
   * Temperature increment applied per retry attempt (bounded by 2), giving
   * retries more diversity. `0` disables the bump.
   */
  retryTemperatureStep: number
  /**
   * When true, an input that already carries the four headings passes through
   * unchanged (no model call — the token-saving default; re-optimizing an
   * already-optimized prompt costs nothing). Recognized under the canonical
   * English headings or their Chinese variants (`## 角色` / `## 任务` /
   * `## 背景` / `## 输出` etc., see `hasOptimizedSections`).
   */
  skipIfAlreadyOptimized: boolean
  /**
   * When true, a successful optimization runs one optional refinement round:
   * the result is passed through the iteration pipeline with a terse-only
   * instruction and adopted only if it still passes validation and is not
   * longer (5% tolerance). Default `false` — costs one extra model call
   * when enabled; any refinement failure keeps the original result.
   */
  selfRefine: boolean
  /** When true, the auto-optimize hook optimizes every user text message, not only prefixed ones. */
  autoOptimizeAll: boolean
  /** When true, the hook's replacement message keeps the original instruction text alongside the optimized prompt. */
  hookIncludeOriginal: boolean
  /**
   * When true, validated optimization results are cached in memory keyed by
   * the exact request (route + system + truncated instruction + truncated
   * context): a repeat returns the previous result with zero model calls.
   * In-memory only, never persisted (see ADR-008).
   */
  cacheEnabled: boolean
  /** Max cached results before LRU eviction; `0` disables storage. */
  cacheMaxEntries: number
  /** Cache TTL in milliseconds; `0` disables expiry. */
  cacheTtlMs: number
  /**
   * Near-miss warm start (阶段 1A): on an exact cache miss, a similar cached
   * instruction (or the same instruction with a different context) seeds an
   * `iterate` refinement instead of optimizing from scratch — cheaper, faster,
   * and the result reflects the NEW input.
   */
  cacheFuzzyMatch: boolean
  /** Bigram-Jaccard similarity threshold for the near-miss warm start (0..1). */
  cacheFuzzyThreshold: number
  /**
   * 需求感应 / 造梦模式 (阶段 2A, default off): when enabled, the optimizer
   * also infers the user's deeper needs — deep goal, implicit constraints,
   * quality criteria, likely follow-ups — and appends them as a clearly
   * marked `--- 延伸洞察（AI 推断）---` appendix after the optimized prompt.
   * Inferred content never mixes into the four-section body.
   */
  senseNeeds: boolean
  /**
   * When true, optimization includes recent conversation context (the
   * messages before the instruction, injected as the `{{上下文信息}}` block
   * with the pure-data guardrail). `true` (default) keeps the optimizer aware
   * of the conversation; set `false` to make it blind to it.
   */
  contextAware: boolean
  /** Maximum number of recent messages gathered as context when `contextAware` is on. */
  contextMaxMessages: number
  /**
   * Token budget for the gathered context; `<= 0` disables the token guard.
   * The context is truncated to the longest prefix within budget. The lean
   * default keeps context background-sized (most short discussions fit).
   */
  contextMaxTokens: number
  /**
   * Suggested upper bound for the length of the optimized prompt (in tokens),
   * injected into the role document as a soft guideline — the model aims to
   * stay within it but nothing is rejected or retried when it exceeds. `0`
   * disables the hint. Distinct from `maxTokens` (the hard per-call output
   * cap of the model call).
   */
  outputLengthMaxTokens: number
  /**
   * Injection budget for the situation profile (`{{情境画像}}` block):
   * `'full'` (default) injects role + goal + constraints (and the iteration
   * drift line), `'minimal'` injects goal/constraints only (no role signals,
   * leaner), `'off'` injects nothing. Only controls the situation block —
   * the `{{任务类型}}` hint is unaffected.
   */
  situationProfileLevel: 'off' | 'minimal' | 'full'
  /**
   * Whether a goal-alignment miss consumes a validation retry (latency
   * optimization P0-2). `true` (default) keeps the situation layer's retry:
   * when the output drops the instruction's goal/constraint and retry budget
   * remains, fold the misalignment into the diagnosis and retry. `false`
   * accepts the structurally-valid output as-is — saves the retry call at
   * the cost of goal fidelity. `optimizationProfile: 'fast'` forces `false`.
   */
  goalAlignmentRetry: boolean
  /**
   * Latency/speed profile (latency optimization P1-2). `'balanced'` (default)
   * keeps every quality gate (validation retries, goal-alignment retries,
   * self-refine). `'fast'` trades corrective calls for time: validation
   * retries and goal-alignment retries are skipped and `selfRefine` is
   * disabled — the output is accepted after the first structurally-valid
   * attempt, so worst-case latency drops at the cost of more rework.
   */
  optimizationProfile: 'balanced' | 'fast'
  /**
   * Early-stop the stream once the output is structurally valid and enters
   * its tail (latency optimization P1-1). `false` (default, since 1.4.5)
   * always consumes the full stream — output completeness wins. `true`
   * explicitly enables early-stop: once the four sections (or plain content)
   * pass the hardened validation (≥40 chars per section, ≥120 total) and the
   * stream keeps producing little new content, stop at a sentence boundary —
   * saves tail-token latency without truncating mid-sentence.
   */
  earlyStop: boolean
  /**
   * Whether to inject the built-in few-shot example pair when no explicit
   * `examples` are configured (1.4.0+). `false` disables the built-ins —
   * useful for short instructions where the example pair would dominate the
   * prompt-side token budget (1.4.6). Explicit `examples` always win.
   */
  builtinExamples: boolean
  /**
   * Whether to inject scene reference (role library + sub-topic templates)
   * when a task subtype is detected. `true` (default) injects the scene
   * reference block; `false` disables it — saves ~200 input tokens per call
   * but loses the subtype-specific role/skeleton guidance.
   */
  sceneRefEnabled: boolean
  /**
   * Task classifier backend (ADR-011): `'heuristic'` (default) wraps the
   * keyword/regex heuristics; `'llm'` is the opt-in service-layer LLM
   * classifier — until the LLM implementation ships, `'llm''` falls back to
   * the heuristic with a warning.
   */
  classifier: 'heuristic' | 'llm'
  /**
   * Local zero-token template render (1.5.6, 方案 A): when the instruction
   * maps to a well-structured subcategory with extractable signals, answer
   * with a locally rendered four-section template — no LLM call, no tokens.
   * `'off'` (the default since 1.8.0 — every instruction goes through the full
   * LLM pipeline, the most predictable behaviour) disables the local path;
   * `'on'` renders locally whenever a subcategory matches; `'hybrid'` (1.6.1)
   * renders locally and then checks goal-anchor alignment — aligned results
   * return at zero tokens, misaligned ones go through a cheap LLM refinement
   * (`refined: true`, ~400-800 tokens vs ~1300-2300 for the full pipeline).
   * The removed `'auto'` mode fails the schema (`unknown literal`), so a
   * config that still carries it does not load — see docs/configuration.md.
   */
  localTemplate: 'on' | 'off' | 'hybrid'
  /**
   * Goal-anchor alignment threshold for `localTemplate: 'hybrid'` (1.6.1):
   * when `goalAnchorsScore(profile)` is below this value the local render is
   * refined by a cheap LLM call; at or above it the result returns as-is at
   * zero tokens. 0.4 = refine only instructions with no goal/constraint/
   * audience anchor at all; 0.8 = refine almost everything.
   */
  hybridAlignThreshold: number
  /**
   * Template set id for the optimizer role documents. `'default'` (the only
   * built-in) uses the shipped skeletons; unknown ids fail the load loudly.
   * Custom skeletons come from `metaPromptTemplate`.
   */
  templateId: string
  /**
   * Optional custom role-document skeletons (partial sets allowed: missing
   * languages fall back to the built-in ones). Each skeleton must keep its
   * data placeholder(s), the `{{输出结构}}` / `{{自查}}` blocks, and the
   * instruction-is-data guardrail line — violations fail the load loudly.
   */
  metaPromptTemplate?: CustomTemplateSet
  /**
   * Optional pinned provider route; provider and model must be set together.
   * Empty (the default) follows the host default model selection.
   */
  provider: string
  /** Optional pinned model id; empty follows the host default selection. */
  model: string
  /**
   * When true, the ✨ button shows the optimized prompt in a preview card
   * (diff / copy / direction re-optimize) and only writes it back to the
   * draft after the user confirms. Default `false` keeps direct write-back.
   */
  previewBeforeWrite: boolean
  /** Stream early-stop: consecutive low-growth chunks threshold (default 16, since 1.4.5). */
  earlyStopTailChunks?: number
  /** Stream early-stop: single chunk growth threshold considered "tail" (default 24, since 1.4.5). */
  earlyStopTailGrowth?: number
  /**
   * Auto-adaptation engine (self-iteration, default on). When enabled, the
   * optimizer tracks usage patterns (episode log) and automatically adjusts
   * profile, local template mode, and temperature based on user behavior.
   * Adaptation kicks in only after `minAdaptEpisodes` (default 10) episodes.
   */
  autoAdapt: boolean
  /** Minimum episodes before adaptation kicks in (avoid small-sample bias). */
  minAdaptEpisodes: number
  /**
   * Persist run statistics, the episode log (privacy-cropped), and recent
   * events to disk so `--status` and the auto-iteration system survive
   * restarts (1.8.1). Off restores the pre-1.8.1 in-memory behavior.
   */
  persistState: boolean
  /** Optional override for the state file path (default `~/.dsh/oss-prompt-optimizer/state.json`). */
  stateFile?: string
  /**
   * Evaluation harness (1.11.0, driven by `/optimize-eval`). The plugin can
   * measure its own output instead of only asserting structural shape: the
   * golden set + `evalSet` instructions are optimized and then scored by
   * deterministic checks plus an LLM judge, giving a number that can be
   * compared against the previous run.
   */
  /** Normalized (0..1) score a run must reach for the verdict to be `pass`. */
  evalThreshold: number
  /** How far a run may fall below the baseline before it counts as a regression. */
  evalRegressionTolerance: number
  /**
   * Cases per `run` when `--all` is NOT passed; `0` = every core case. `--all`
   * means every case and therefore ignores this cap (an explicit per-call
   * `maxCases` still overrides both), so the knob bounds a default run's cost
   * without making `--all` a no-op.
   */
  evalMaxCases: number
  /**
   * Whether the LLM judge runs. `false` (with `evalJudge: false`) keeps the
   * harness fully offline: structural + expectation checks only, zero extra
   * model calls beyond the optimization itself.
   */
  evalJudge: boolean
  /** Optional judge route; both must be set together (else the optimizer's route is reused). */
  evalJudgeProvider?: string
  /** Optional judge model id; must be set together with `evalJudgeProvider`. */
  evalJudgeModel?: string
  /**
   * Mine candidate instructions from this host's own session history
   * (`sessionQuery` full-text search) to extend the evaluation set
   * (1.11.0, default `false`). **Privacy**: mined instructions are used
   * in-memory for the run and are never written to the state file — only
   * scores and lengths are persisted, mirroring the episode log's crop rule.
   */
  evalMineSessions: boolean
  /** Maximum mined instructions appended to a mined run. */
  evalMineLimit: number
  /** Deployment-specific evaluation cases, appended to the built-in golden set. */
  evalSet?: EvalCaseConfig[]
  /** Weight/enable overrides for the built-in judge rubric. */
  evalRubric?: EvalRubricOverride[]
  /**
   * Best-of-N selection (1.12.0 P1-A). `1` (the default) generates exactly one
   * candidate — the historical behaviour, no extra cost. `> 1` generates that
   * many candidates for ONE instruction (each one pipeline run at a slightly
   * higher temperature) and keeps the best: the deterministic gate decides
   * eligibility, the judge ranks the survivors, and another candidate is only
   * adopted when it beats the first draw by `selectMinGain`. Cost and latency
   * scale with this number; the winner alone enters the result cache.
   */
  selectCandidates: number
  /** Minimum gain over the first candidate required to adopt another one (0–1). */
  selectMinGain: number
  /**
   * Whether selection ranks candidates with the LLM judge (1.11.0 rubric).
   * `false` keeps selection fully offline: gate-passing candidates are ranked
   * by a structural heuristic instead, at zero extra model calls.
   */
  selectJudge: boolean
  /**
   * How the judge ranks candidates (P-D). `pointwise` (default) scores each
   * candidate 1–5 and adopts a challenger only past `selectMinGain`.
   * `pairwise` compares each challenger against the baseline head-to-head
   * in both presentation orders and adopts it only when both orders agree —
   * sharper when scores compress at the top of the scale, at up to
   * `2·(selectCandidates−1)` judge calls. Ignored when `selectJudge` is
   * `false` (structural ranking has no verdicts to compare).
   */
  selectMode: 'pointwise' | 'pairwise'
  /**
   * Focus Brief + patch plan (P-D, default off): distill goal / hard
   * constraints / verbatim must-keeps / unknowns into a deterministic
   * checklist appended to the role document, and turn retry diagnoses into
   * a numbered repair plan. Zero extra model calls; off leaves the system
   * prompt byte-identical. See `src/focus.ts`.
   */
  focusBrief: boolean
  /**
   * Read the host's own per-message feedback (`messageFeedback.list`, 1.12.0
   * P1-B) and use it as a sampling bias: a session whose messages were judged
   * mostly negative gets more diversity, mostly positive gets less. Counts
   * only — the free-text note is never copied, stored, or logged.
   */
  feedbackAdapt: boolean
  /** Sessions whose feedback is read for `/optimize --feedback`/`--status`. */
  feedbackScanLimit: number
  /**
   * Contextual-bandit learning switch (2026-11-22 algorithm adoption).
   * `off` (default) is byte-for-byte the old behaviour — no decision is made
   * and nothing extra is recorded. `shadow` computes a strategy suggestion
   * and logs it in the episode/event but never applies it, so the policy can
   * be evaluated offline with propensity weighting. `active` applies the
   * suggestion to a deterministic 10% slice of runs (see `optimizer.ts`).
   * Only numeric/enumerated metadata is ever consumed — no instruction text,
   * no reason, no judge rationale is stored, and no model call is added.
   */
  learning: 'off' | 'shadow' | 'active'
  /** Uniform-exploration probability once a bucket leaves warmup (0–1). */
  learningExploreFloor: number
  /** Observations per bucket before Thompson sampling replaces the hash warmup. */
  learningWarmupObservations: number
  /**
   * Reference expansion (batch 4, default off): expand `@file:<relative
   * path>` / `@session:<id>` tokens in the instruction. Deployment-level
   * opt-in plus the token itself are both required; expanded content
   * enters the context block as fenced pure data and is sent to the
   * configured provider. See docs/configuration.md for the boundaries.
   */
  referenceExpansion: boolean
  /** Allow-listed roots `@file` may read; empty reads nothing (fail-closed). */
  referenceRoots: string[]
  /** Most references expanded per instruction. */
  referenceMaxCount: number
  /** Byte ceiling per referenced file; oversized files are rejected whole. */
  referenceFileMaxBytes: number
  /** Byte ceiling across one expansion (the token boundary). */
  referenceTotalMaxBytes: number
  /**
   * Clarifying questions (batch 4, default off): attach at most
   * `clarifyMaxQuestions` deterministic questions about missing elements
   * to the result. Never blocks — unanswered questions fall back to the
   * defaults named in each question.
   */
  clarifyQuestions: boolean
  /** Most clarifying questions attached to one result. */
  clarifyMaxQuestions: number
  /**
   * Enhancement pipeline stage one (default `'off'`): enrich an instruction
   * from the user's own project context instead of static templates alone.
   * `'clarify'` attaches chip-style clarifying cards (question + candidate
   * answers + default) to the result; `'full'` additionally injects the
   * deterministic `{{项目画像}}` block (stack / recurring terms / adopted
   * conventions, extracted from referenced files, session history and
   * preferences) and attaches a structured enhance report. `'off'` keeps
   * every output byte-identical to the legacy pipeline.
   */
  enhanceMode: 'off' | 'clarify' | 'full'
  /**
   * Keyboard shortcut for the ✨ button (batch 5), e.g. `mod+shift+o`
   * (`mod` = Cmd on macOS, Ctrl elsewhere). `''`/`none` disables it.
   * Invalid or browser-reserved specs never bind (see `shortcut.ts`).
   */
  shortcutOptimize: string
  /**
   * Opt-in prompt history / favorites (batch 5, default off): when on,
   * successful runs store raw input+output in state.json (0600, capped)
   * for `/optimize --history`. Off stores nothing.
   */
  historyEnabled: boolean
  /** Most history entries kept (favorites are never auto-evicted). */
  historyMaxEntries: number
}

/**
 * Fields the settings panel can change **without restarting the plugin**.
 *
 * These — and only these — are declared `volatile()` in the schema below. The
 * loader turns each one into a live reference, commits an edit to it in place
 * (`updateVolatile`), and emits `loader/volatile-update`; the plugin then
 * refreshes its plain-value copy (`live-config.ts`).
 *
 * ⭐ Two properties are required of a key on this list, and both are checked by
 * tests rather than by the type system:
 *
 * 1. **The panel needs at least one of them.** dsh-settings projects a Config
 *    schema through `volatileForm()`; a schema with no volatile node yields no
 *    form at all, the namespace never reaches `configForms.describe()`, and the
 *    client form sits at `unavailable` forever. Without a volatile field there
 *    is no editable panel, whatever the client does.
 * 2. **The field must be read per use, never cached at construction.** Anything
 *    resolved once in the constructor (`templates`, the cache's capacity, the
 *    persistence adapter, the judge rubric) cannot change in place: marking such
 *    a field volatile would let the panel report a successful save while the
 *    running service kept the old behaviour — the exact failure this list has to
 *    avoid.
 *
 * The list mirrors the client's `PO_FIELDS` (the core switches on the plugin's
 * own settings page); `tests/client-apply.test.ts` asserts the two stay aligned.
 */
export const LIVE_CONFIG_KEYS = [
  'outputStyle',
  'situationProfileLevel',
  'contextAware',
  'cacheEnabled',
  'optimizationProfile',
  'localTemplate',
  'autoOptimize',
  'autoAdapt',
  // Batch 3 advanced panel fields: each is read per use (route resolution,
  // per-call deadline, context gathering, ✨ click), so a panel edit takes
  // effect on the next run without a restart.
  'provider',
  'model',
  'timeoutMs',
  'contextMaxMessages',
  'contextMaxTokens',
  'previewBeforeWrite',
  // Batch 5: read per keypress / per completed run, so panel edits apply live.
  'shortcutOptimize',
  'historyEnabled',
  // Enhancement pipeline stage one: read per call, so a panel edit applies to
  // the next optimization without a restart.
  'enhanceMode',
] as const

/**
 * Loader schema: validates configuration and fills defaults at plugin load.
 * Invalid configuration fails the load loudly (harness convention).
 *
 * ⚠️ Two shapes meet here; the `as unknown as` at the end of the literal is the
 * seam between them, not a silenced mismatch:
 *
 *  - **Runtime** — the live keys carry `volatile()`, so schemastery hands the
 *    loader cosmokit *references* (`{ get(), [Symbol.for('cosmokit.volatile.write')] }`)
 *    for them rather than values. `adoptLiveConfig()` (`live-config.ts`) reads
 *    those references into a plain `Config` before the plugin ever touches them.
 *  - **Published types** — `Config` stays the plain-value shape, so
 *    `@deepseek-ai/cosmokit` never becomes part of this package's public surface
 *    for every consumer.
 *
 * schemastery types the schema faithfully (volatile fields *are* references),
 * so a plain output type can no longer be inferred. `tests/config.test.ts`
 * pins both halves: the volatile set matches `LIVE_CONFIG_KEYS`, and the
 * remaining keys really are plain values.
 */
export const Config: z<Config> = z.object({
  temperature: z.number().min(0).max(2).default(0.2),
  maxTokens: z.number().step(1).min(1).max(128000).default(1200),
  maxRetries: z.number().step(1).min(0).max(5).default(1),
  maxCalls: z.number().step(1).min(1).max(20).default(4),
  maxInputChars: z.number().step(1).min(1).max(100000).default(4000),
  maxInputTokens: z.number().step(1).min(0).max(200000).default(3000),
  timeoutMs: z.number().step(1).min(1).max(MAX_TIMER_DELAY_MS).default(60000).volatile(),
  runTimeoutMs: z.number().step(1).min(0).max(MAX_TIMER_DELAY_MS).default(0),
  transientRetries: z.number().step(1).min(0).max(3).default(1),
  transientRetryDelayMs: z.number().step(1).min(0).max(60000).default(500),
  outputLanguage: z.string().default('auto'),
  // ---- live fields (see LIVE_CONFIG_KEYS) -------------------------------
  outputStyle: z.union(['sections', 'plain', 'role-task-goal']).default('plain').volatile(),
  metaPromptLanguage: z.union(['auto', '中文', '英文']).default('auto'),
  autoOptimize: z.boolean().default(true).volatile(),
  autoOptimizePrefix: z.string().default('/optimize '),
  extraInstructions: z.string(),
  examples: z.array(z.object({
    input: z.string().required(),
    output: z.string().required(),
  })),
  minSectionChars: z.number().step(1).min(0).max(10000).default(10),
  maxTokenRetryFactor: z.number().min(1).max(3).default(1.5),
  maxTokensCap: z.number().step(1).min(1).max(128000).default(8000),
  maxTotalTokens: z.number().step(1).min(0).default(20000),
  retryTemperatureStep: z.number().min(0).max(2).default(0.3),
  skipIfAlreadyOptimized: z.boolean().default(true),
  selfRefine: z.boolean().default(false),
  autoOptimizeAll: z.boolean().default(false),
  hookIncludeOriginal: z.boolean().default(false),
  cacheEnabled: z.boolean().default(true).volatile(),
  cacheMaxEntries: z.number().step(1).min(0).max(10000).default(200),
  cacheTtlMs: z.number().step(1).min(0).max(MAX_TIMER_DELAY_MS).default(600000),
  cacheFuzzyMatch: z.boolean().default(true),
  cacheFuzzyThreshold: z.number().min(0).max(1).default(0.6),
  senseNeeds: z.boolean().default(false),
  contextAware: z.boolean().default(true).volatile(),
  contextMaxMessages: z.number().step(1).min(0).max(100).default(10).volatile(),
  contextMaxTokens: z.number().step(1).min(0).max(200000).default(800).volatile(),
  outputLengthMaxTokens: z.number().step(1).min(0).max(200000).default(800),
  situationProfileLevel: z.union(['off', 'minimal', 'full']).default('full').volatile(),
  goalAlignmentRetry: z.boolean().default(true),
  optimizationProfile: z.union(['balanced', 'fast']).default('balanced').volatile(),
  earlyStop: z.boolean().default(false),
  builtinExamples: z.boolean().default(true),
  sceneRefEnabled: z.boolean().default(true),
  classifier: z.union(['heuristic', 'llm']).default('heuristic'),
  localTemplate: z.union(['on', 'off', 'hybrid']).default('off').volatile(),
  hybridAlignThreshold: z.number().min(0).max(1).default(0.4),
  templateId: z.string().default('default'),
  metaPromptTemplate: z.object({
    optimizeZh: z.string(),
    optimizeEn: z.string(),
    iterateZh: z.string(),
    iterateEn: z.string(),
  }),
  provider: z.string().default('').volatile(),
  model: z.string().default('').volatile(),
  previewBeforeWrite: z.boolean().default(false).volatile(),
  earlyStopTailChunks: z.number().step(1).min(1).max(100).default(16),
  earlyStopTailGrowth: z.number().step(1).min(1).max(200).default(24),
  autoAdapt: z.boolean().default(true).volatile(),
  minAdaptEpisodes: z.number().step(1).min(5).max(100).default(10),
  persistState: z.boolean().default(true),
  stateFile: z.string().required(false),
  evalThreshold: z.number().min(0).max(1).default(0.6),
  evalRegressionTolerance: z.number().min(0).max(1).default(0.02),
  evalMaxCases: z.number().step(1).min(0).max(200).default(8),
  evalJudge: z.boolean().default(true),
  evalJudgeProvider: z.string(),
  evalJudgeModel: z.string(),
  evalMineSessions: z.boolean().default(false),
  evalMineLimit: z.number().step(1).min(0).max(50).default(5),
  evalSet: z.array(z.object({
    id: z.string(),
    instruction: z.string().required(),
    dimensions: z.array(z.string()),
    mustInclude: z.array(z.string()),
    mustNotInclude: z.array(z.string()),
    injection: z.boolean(),
  })),
  evalRubric: z.array(z.object({
    id: z.string().required(),
    weight: z.number().min(0).max(1),
    enabled: z.boolean(),
  })),
  selectCandidates: z.number().step(1).min(1).max(5).default(1),
  selectMinGain: z.number().min(0).max(1).default(0.05),
  selectJudge: z.boolean().default(true),
  selectMode: z.union(['pointwise', 'pairwise']).default('pointwise'),
  focusBrief: z.boolean().default(false),
  feedbackAdapt: z.boolean().default(true),
  feedbackScanLimit: z.number().step(1).min(1).max(32).default(8),
  learning: z.union(['off', 'shadow', 'active']).default('off'),
  learningExploreFloor: z.number().min(0).max(1).default(0.1),
  learningWarmupObservations: z.number().step(1).min(1).max(1000).default(50),
  referenceExpansion: z.boolean().default(false),
  referenceRoots: z.array(z.string()).default([]),
  referenceMaxCount: z.number().step(1).min(1).max(32).default(8),
  referenceFileMaxBytes: z.number().step(1).min(1).max(1048576).default(32768),
  referenceTotalMaxBytes: z.number().step(1).min(1).max(4194304).default(65536),
  clarifyQuestions: z.boolean().default(false),
  clarifyMaxQuestions: z.number().step(1).min(1).max(5).default(3),
  enhanceMode: z.union(['off', 'clarify', 'full']).default('off').volatile()
    .description('Enhancement pipeline: clarify adds chip-style clarifying cards; full also injects the project profile (stack/terms/conventions) and a change report. off keeps legacy output.'),
  shortcutOptimize: z.string().default('mod+shift+o').volatile()
    .description('Accelerator for the optimize button, e.g. mod+shift+o; empty disables. Invalid or reserved specs never bind.'),
  historyEnabled: z.boolean().default(false).volatile()
    .description('Opt-in. Stores raw input+output per run (local state, 0600, capped) for /optimize --history; off stores nothing.'),
  historyMaxEntries: z.number().step(1).min(1).max(200).default(50),
}) as unknown as z<Config>
