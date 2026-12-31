import { Service, type Context } from '@deepseek-ai/cordis';
import { type Capabilities } from './compat/index.js';
import { Config, type Config as ConfigType } from './config.js';
import { type StatusSnapshot } from './status.js';
import { type MetaLanguage } from './meta.js';
import { type PromptHistoryEntry } from './history.js';
import { type RubricDimension } from './judge.js';
import { type EvalAbComparison, type EvalComparison, type EvalRun } from './eval.js';
import { type SelectionSummary } from './select.js';
import { type FeedbackLedger } from './feedback.js';
import { type MetaAdviceReport } from './metaopt.js';
import { type AdaptationHints, type UserOverrides } from './adapt.js';
import { type OptimizeStats } from './optimizer/usage.js';
import { type OptimizeOptions, type OptimizeResult } from './optimizer/results.js';
export type { ModelRoute, OptimizeStats, RunUsage } from './optimizer/usage.js';
export type { OptimizeOptions, OptimizeResult, OptimizeStage } from './optimizer/results.js';
export { MaxTokensError } from './llm.js';
/** Stable capability-owned timeout reason code for optimization calls. */
export declare const PROMPT_OPTIMIZER_TIMEOUT_CODE = "PROMPT_OPTIMIZER_TIMEOUT";
/**
 * The `promptOptimizer` service (class-form plugin): optimizes raw
 * instructions into professional four-section prompts through the harness
 * `llm` service, and registers the `prompt_optimize` tool, the `/optimize`
 * command, and the auto-optimize hook. Configuration is validated by the
 * loader; the model route comes from `agentDefaultModel` unless the plugin
 * config supplies an explicit provider/model pair.
 */
export declare class PromptOptimizerService extends Service {
    /**
     * Hard gate: only `llm` is genuinely required — without it there is nothing
     * to optimize with. `tools` / `systemPrompt` / `commands` / `settings` are
     * injected per feature in the constructor (1.8.2), so a service the harness
     * renames disables that one feature instead of preventing the plugin — and
     * thereby the whole `dsh web` process — from loading.
     */
    static inject: string[];
    static Config: import("@deepseek-ai/schemastery").default<Config>;
    private readonly config;
    /**
     * The config object the loader resolved, kept by identity: its live
     * `volatile()` fields are cosmokit references, and the loader mutates those
     * references in place on a live edit. `liveConfigListener` re-reads them.
     */
    private readonly rawConfig;
    /** Host capability probe result (1.8.2): see compat/capability.ts. */
    private readonly capabilities;
    /**
     * dsh-settings 接入句柄（1.8.0 设置页 / 0.2.0 起走 volatile 热更新）：
     * `null` 表示宿主没有 settings 服务，设置页降级为 `cordis.patch.yml`。
     */
    private settingsPage;
    /** P1（1.7.9）最近优化事件（FIFO，供 --status/状态按钮展示）。 */
    private readonly recentEvents;
    /** The active role-document template set (resolved and validated at construction). */
    private readonly templates;
    /** P-E: hash of the resolved template set; part of every cache fingerprint. */
    private readonly templateHash;
    /** Runtime override for "optimize every message" (flipped by `/auto-optimize`). */
    private runtimeAutoOptimizeAll;
    /**
     * Runtime override for the role-document language (flipped by the
     * `/optimizer-language` command and the input-box language button).
     * `undefined` falls back to the configured `metaPromptLanguage`.
     */
    private runtimeMetaPromptLanguage;
    /** In-memory validated-result cache (LRU + TTL, see ADR-008). */
    private readonly cache;
    /** Episode log for auto-iteration (behavior collection). */
    private readonly episodes;
    /**
     * Contextual-bandit posteriors (2026-11-22). Holds only numeric Beta counts
     * keyed by `bucket|arm`; no instruction text ever reaches it. Rebuilt from a
     * persisted snapshot at construction (with half-life decay) and folded back
     * on user feedback.
     */
    private readonly learningState;
    /** Layer 3: User overrides (runtime, set via commands). */
    private userOverrides;
    /** Lightweight run statistics (观测, roadmap 要优化的功能 #2). */
    private readonly stats;
    /**
     * Per-run attribution (batch 4 P2): the AsyncLocalStorage store of the
     * run currently executing on this async chain. The fallback covers
     * calls made outside any run wrapper (none in the public surface) so
     * attribution reads never throw.
     */
    private readonly runContext;
    private readonly fallbackRunState;
    /** The current run's attribution state (see `RunState`). */
    private get runState();
    /** P1（1.8.1）state persistence adapter (noop when persistState off). */
    private readonly persistence;
    /** The resolved judge rubric (1.11.0); construction fails loudly on an unknown override id. */
    private readonly evalRubric;
    /** Evaluation runs, oldest first (capped at `PERSIST_MAX_EVAL_RUNS`). */
    private evalRuns;
    /** The run new evaluations are compared against (`null` until one is recorded). */
    private evalBaseline;
    /** Opt-in prompt history (batch 5); empty unless historyEnabled. */
    private promptHistory;
    /**
     * Host feedback ledgers per session (1.12.0 P1-B), newest write wins, capped
     * at `FEEDBACK_MAX_SESSIONS`. Counts only — see `feedback.ts` for what is
     * deliberately never copied.
     */
    private readonly feedbackLedgers;
    /**
     * The last best-of-N outcome (1.12.0 P1-A), for `/optimize --select`. Kept
     * in memory only: it describes one run, and a stale selection report after a
     * restart would be a report about a run nobody can inspect.
     */
    private lastSelection;
    /**
     * The current run's enhancement context (stage one). Kept on the service —
     * like `lastSelection` — so the wrapper can attach cards/report to the
     * result after the inner pipeline finishes, without threading yet another
     * parameter through every early return.
     */
    private lastEnhance;
    /**
     * Last extracted project profile (阶段五 #5): persisted via state.json so the
     * settings panel can show what the enhancement pipeline knows about the
     * project even before the next run. Deterministic lists only.
     */
    private projectProfile;
    /** Debounce timer for state persistence. */
    private persistTimer;
    /** Pending state captured at debounce time. */
    private pendingPersist;
    constructor(ctx: Context, config: ConfigType);
    /**
     * Whether the host can assemble a streamed model response. When false,
     * `/optimize` reports `UNSUPPORTED_ENV` instead of fabricating a result.
     */
    canAssembleStream(): boolean;
    /** Capability probe result, exposed for status rendering and tests. */
    hostCapabilities(): Capabilities;
    /**
     * Error raised when the host lacks the exports this operation needs. The
     * message names the missing capability so the failure is actionable without
     * reading the source.
     */
    private unsupportedEnv;
    /**
     * Debounce a state snapshot for persistence (1.8.1). Merges bursts of
     * events into a single write; a disposal flush covers process exit.
     */
    private schedulePersist;
    /** Snapshot the current stats/episodes/events for persistence. */
    private stateSnapshot;
    /** Flush any pending debounced state (disposal / explicit). */
    private flushPersist;
    /** Whether the auto-optimize hook should optimize every user text message. */
    isAutoOptimizeAll(): boolean;
    /** Set the runtime "optimize every message" override. */
    setAutoOptimizeAll(value: boolean): void;
    /**
     * The active role-document language mode: runtime override (pinned via
     * `/optimizer-language`), else the configured `metaPromptLanguage`.
     * `'auto'` means each call resolves the language from its input.
     */
    getMetaPromptLanguage(): 'auto' | MetaLanguage;
    /** Resolve the role-document language for one call: `'auto'` detects it from `input`. */
    resolveMetaLanguage(input: string): MetaLanguage;
    /** Set the runtime role-document language override; `'auto'` clears it (fall back to config). */
    setMetaPromptLanguage(language: 'auto' | MetaLanguage): void;
    /** Whether context-aware optimization is enabled by config. */
    /** Whether the ✨ button previews before write-back (live panel switch). */
    isPreviewBeforeWrite(): boolean;
    /** Normalized ✨ shortcut spec, or '' when disabled/invalid/reserved. */
    getShortcutOptimize(): string;
    /** Whether opt-in prompt history recording is on. */
    isHistoryEnabled(): boolean;
    /** History entries newest-first (copies); favoritesOnly filters. */
    getPromptHistory(favoritesOnly?: boolean): PromptHistoryEntry[];
    /** Toggle favorite by id (or the newest entry when id omitted). */
    togglePromptFavorite(id?: string): PromptHistoryEntry | undefined;
    /** Clear history; keepFavorites preserves starred entries. Returns removed count. */
    clearPromptHistory(keepFavorites?: boolean): number;
    /** Report a real pipeline stage to the caller's observer, if any. */
    private reportProgress;
    isContextAware(): boolean;
    /** The configured output style (command layer renders /template in it). */
    getOutputStyle(): 'sections' | 'plain' | 'role-task-goal';
    /**
     * Whether eval session mining is enabled by configuration. The command
     * layer reads this to refuse `--mine` explicitly instead of letting the
     * flag look like it worked; `runEval` enforces the same gate itself.
     */
    isEvalMineEnabled(): boolean;
    /**
     * Whether `@file:`/`@session:` reference expansion is enabled by
     * configuration. The command/hook/tool layers read this to gather the
     * current-session context for an explicit `@session:current` token
     * even when `contextAware` is off — the token is the opt-in.
     */
    isReferenceExpansionEnabled(): boolean;
    /** Effective whole-run timeout: explicit config, else derived (batch 4). */
    private effectiveRunTimeoutMs;
    /**
     * Run one top-level optimization under its per-run attribution state
     * and the whole-run timeout ceiling (batch 4 P2).
     *
     * The ceiling is a race, not only a signal: a host stream that ignores
     * abort cannot hold the caller past it. On expiry the run is marked
     * abandoned, so when the late stream settles it writes no stats,
     * events, episodes or cache entry — attribution stays with the runs
     * the caller actually saw complete. Nested calls (eval cases, the
     * fuzzy warm start) reuse the enclosing run's state and get the same
     * deadline signal without a second abandonment mark.
     */
    private withRunDeadline;
    /**
     * Prepare one instruction for the pipeline (batch 4): expand reference
     * tokens when opted in, and fold clarification answers into the
     * context. Returns the (possibly labelled) instruction, the options
     * carrying the merged context, and the expansion report to attach to
     * the result. Expanded content joins the context block, so it is
     * fenced as pure data exactly like conversation context.
     */
    private prepareInstruction;
    /**
     * Attach clarifying questions and the reference report to a finished
     * result (batch 4). Questions are deterministic and non-blocking: the
     * result already embodies the defaults each question names. Answers
     * supplied with this call suppress new questions.
     */
    private attachBatch4;
    /**
     * Stage three (#6): the user hit ↺ right after an enhanced write-back —
     * the adoption inverse. Best-effort by protocol; a failed report only
     * undercounts.
     */
    recordEnhanceUndo(): void;
    /** The persisted project profile, as display lines (`[]` when none). */
    projectProfileLines(en: boolean): string[];
    /** Forget the persisted project profile (panel button / `--enhance clear`). */
    clearProjectProfile(): void;
    /** The configured context-gathering bounds (messages / tokens). */
    contextConfig(): {
        maxMessages: number;
        maxTokens: number;
    };
    /**
     * Get early-stop thresholds from config or use defaults.
     */
    private getEarlyStopThresholds;
    /** The per-call prompt-build context (config fields + resolved language + optional context). */
    private promptContext;
    /**
     * Build the enhancement context (stage one) for one run. Signals: the run's
     * expanded `@file` references, recent session instructions (opt-in history,
     * capped) and the non-default output style as an adopted convention. All
     * deterministic, zero model calls.
     */
    private buildEnhance;
    /**
     * Goal-misalignment feedback injected into the next retry's `{{诊断反馈}}`
     * block (situation layer P0). Lists the goal/constraint labels that the
     * output lost, in the role-document language.
     */
    private goalDiagnosis;
    /**
     * Purity-gate diagnosis: the output carried meta/methodology content.
     * The shape named in the correction follows the active output style —
     * telling a plain/RTG run to emit "the four sections" would fight the
     * very contract validation enforces.
     */
    private metaContentDiagnosis;
    /** TTL for a session's registered goal (P2 会话级目标注册表). */
    private static readonly GOAL_TTL_MS;
    /** Cap on registered sessions; the least recently used entry is evicted beyond it. */
    private static readonly GOAL_REGISTRY_MAX;
    /** Clean interval for expired registry entries (5 minutes). */
    private static readonly GOAL_REGISTRY_CLEAN_INTERVAL;
    /** Last time the registry was cleaned (for periodic cleanup). */
    private lastRegistryClean;
    /**
     * Clean expired entries from the goal registry.
     */
    private cleanExpiredRegistry;
    /** Per-session registered goals: sessionId → goal + last-seen timestamp. */
    private readonly goalRegistry;
    /**
     * Merge the session's registered goal into the current instruction's
     * profile and refresh the registry (P2). Fallback semantics — the current
     * instruction wins whenever it states something; previously-stated goals
     * and constraints carry forward only when the current call leaves them
     * unstated. Expired entries are dropped on access.
     */
    private mergeSessionGoal;
    /**
     * P-E fingerprint of every factor that can change the output besides the
     * rendered system prompt itself: template-set hash (a template edit
     * invalidates), sampling/budget knobs, validation thresholds, retry and
     * selection policy, and per-call option overrides. The rendered system
     * already carries template text, examples, extra instructions, context,
     * situation, sense-needs and focus-brief content; this fingerprint covers
     * what the system text cannot show. Anything output-affecting added to
     * config or options must be added here in the same change.
     */
    private configFingerprint;
    /**
     * Cache key for one request (P-E): 128-bit structured fingerprint over
     * route (incl. reasoning effort) + the exact no-diagnosis system prompt
     * the pipeline will send + truncated input + context + scope + output
     * language + the config fingerprint. Length-prefixed encoding means no
     * field content can forge another request's key.
     */
    private cacheKeyFor;
    /**
     * 阶段 2A 造梦模式: when `senseNeeds` is on, append the needs-sensing block
     * to the system prompt. The block relaxes the strict "output only the
     * prompt" rule for this call and demands a clearly marked inference appendix.
     */
    private withSenseNeeds;
    /**
     * Focus Brief appendix (P-D, opt-in): append the distilled checklist when
     * `focusBrief` is on. `undefined` brief (the default) returns the system
     * prompt untouched — byte-identical to the pre-P-D prompt. The brief is
     * part of the cache-key system string at both call sites, so toggling the
     * switch never serves a result produced under the other setting.
     */
    private withFocusBrief;
    /** Build the brief when opted in; `undefined` keeps the default path. */
    private focusBriefFor;
    /**
     * 阶段 1A 近失配热启动: the best cached validated entry whose instruction
     * matches the current one (identical → score 1; else bigram-Jaccard above
     * `cacheFuzzyThreshold`). The returned entry seeds an `iterate` refinement.
     *
     * Isolation: similarity alone never qualifies an entry. Scope, context,
     * route, kind, output language and the P-E version/config fingerprint
     * must all match the current request — otherwise a similar instruction
     * from another session, another template/config regime, or the iterate
     * pipeline would silently seed this run.
     */
    private fuzzyCandidate;
    /** Fire `optimize:start`; a throwing listener must never break the pipeline. */
    private emitStart;
    /**
     * The model identity of one finished run (1.13.0): the portable route plus
     * the same facts under the OpenTelemetry GenAI attribute names. `undefined`
     * when the run never called a model — a cache hit or a local render emits
     * neither a route nor a GenAI block, because there is no inference to
     * describe and a zero-filled block would invent a span.
     */
    private routeSignal;
    /** Fire `optimize:success` or `optimize:failure` based on the outcome. */
    private emitCompleted;
    /**
     * Fold one provider-reported usage into both the cumulative ledger and the
     * current run's accumulator (1.10.0).
     *
     * Called from `generateOnce`'s cleanup block rather than at a single return
     * site, so a call that ends in a timeout, an abort or a truncation error
     * still contributes whatever the provider reported before the stream died —
     * a cancelled call is precisely the one whose cost you want to see. A call
     * that reports nothing (adapter without usage support) adds nothing and does
     * not increment `usageCalls`, which is what keeps "reported 0 tokens" and
     * "reported nothing" distinguishable.
     */
    private recordUsage;
    /**
     * The judge rubric in effect (resolved at construction from
     * `evalRubric` overrides). Exposed for `/optimize-eval rubric` and tests.
     */
    getEvalRubric(): readonly RubricDimension[];
    /** The cases a run would use, in order (ids only — no instruction text). */
    listEvalCases(options?: {
        all?: boolean;
        maxCases?: number;
    }): {
        id: string;
        core: boolean;
        injection: boolean;
    }[];
    /** Recent evaluation runs, newest first (copies). */
    getEvalRuns(): EvalRun[];
    /** The recorded baseline run, if any (copy). */
    getEvalBaseline(): EvalRun | undefined;
    /**
     * Record the most recent run (or the one matching `label`) as the baseline.
     * Explicit rather than automatic: a regression gate is only meaningful when
     * the reference point is a run the user chose to stand behind.
     */
    setEvalBaseline(label?: string): EvalRun | undefined;
    /** Last run + baseline + their comparison, for status rendering. */
    /**
     * P4 offline meta-optimization advice (opt-in, never on the hot path):
     * structured, text-free suggestions derived from past eval runs' numeric
     * dimension scores. Returns structured data; rendering is in `command.ts`.
     */
    getMetaAdvice(): MetaAdviceReport;
    getEvalSummary(): {
        last: EvalRun | undefined;
        baseline: EvalRun | undefined;
        comparison: EvalComparison | undefined;
    };
    /**
     * The case pool for a run: the built-in golden set, then the deployment's
     * own cases. Ids are de-duplicated (a configured case may deliberately
     * override a golden one by reusing its id).
     *
     * `all` means "every case", so the configured `evalMaxCases` cap does not
     * apply to it: asking for all golden cases and silently receiving 8 of
     * them is not a cap, it is a lie — and it is exactly what the docs promised
     * against before 1.12.1. An EXPLICIT `maxCases` still wins over `all`, so a
     * caller that wants a bounded slice of everything keeps that ability.
     */
    private evalCasePool;
    /** The judge route: an explicit `evalJudgeProvider`/`evalJudgeModel` pair, else the optimizer's. */
    private resolveJudgeRoute;
    /**
     * Run one evaluation: optimize every case, score it, compare against the
     * baseline and record the result.
     *
     * Cost is bounded by `evalMaxCases` (the `core` subset by default) and each
     * case costs one optimization plus — when `evalJudge` is on — one judge
     * call. The whole run's provider-reported usage is folded into the record
     * from the usage ledger, so "what did measuring cost" has an answer.
     */
    runEval(options?: Parameters<PromptOptimizerService['runEvalInner']>[0]): Promise<{
        run: EvalRun;
        comparison: EvalComparison;
    }>;
    /**
     * Real A/B entry (batch 5): run control A (isolation defaults) and
     * variant B sequentially over the same cases, then paired-compare.
     * Costs two eval runs of real model calls — explicit command only.
     */
    runEvalAb(options?: {
        all?: boolean;
        label?: string;
        signal?: AbortSignal;
        variantLocalTemplate?: 'on' | 'off' | 'hybrid';
        variantSelectCandidates?: number;
    }): Promise<{
        a: EvalRun;
        b: EvalRun;
        comparison: EvalAbComparison;
    }>;
    /** Paired-compare two runs with this deployment's tolerance/threshold. */
    compareEvalRuns(a: EvalRun, b: EvalRun): EvalAbComparison;
    /** Find a recorded run by label (newest match), for offline A/B compare. */
    findEvalRun(label: string): EvalRun | undefined;
    private runEvalInner;
    /** Optimize + score one case. Never throws: a failure becomes a scored 0 with a reason. */
    private evalOneCase;
    /**
     * The deterministic gate for one candidate (1.12.0 P1-A), in the shape the
     * selector consumes. Built on `checkDeterministic` — the SAME function the
     * evaluation harness uses — so "what selection accepts" and "what the eval
     * harness scores" cannot drift apart.
     */
    private candidateGateFor;
    /**
     * The judge usable for candidate selection: an explicit
     * `evalJudgeProvider`/`evalJudgeModel` pair, else the optimizer's own route.
     * Selection has its OWN switch (`selectJudge`) rather than reusing the
     * evaluation harness's `evalJudge`: turning the harness's judge off is a
     * statement about measuring, and silently turning ranking off with it would
     * make `/optimize` pick a candidate without scoring any of them.
     *
     * Ranking with the model that produced the candidates carries a
     * self-preference bias, which is why a distinct judge route is the
     * documented recommendation rather than the default assumption.
     */
    private judgeRouteForSelection;
    /**
     * Score ONE candidate prompt against the same gates and judge the evaluation
     * harness uses (1.12.0). Extracted from `evalOneCase` so selection and
     * measurement share one implementation, and so the rules are stated once:
     *
     * - the deterministic gate is decided FIRST and is absolute — a broken
     *   candidate (missing expected content, leaked canary) scores nothing;
     * - a gate-passing candidate with NO judge route scores 1, exactly the
     *   pre-1.12 contract for an offline run;
     * - an incomplete judge answer yields `undefined`, never a partial mean;
     * - the judge call is one `generateOnce` at temperature 0.
     *
     * The presence of `judgeRoute` is the only thing that decides whether a judge
     * runs: the two callers resolve it from their OWN switch (`evalJudge` for the
     * harness, `selectJudge` for ranking), so neither feature can silently
     * disable the other's measurement.
     */
    private scoreCandidate;
    /**
     * One pairwise comparison for `selectMode: 'pairwise'` (P-D): same rubric,
     * anchors and contract as the pointwise judge, forced-choice question.
     * An unparseable or failed verdict returns `undefined` — the match then
     * cannot adopt a challenger, it never guesses a winner. One retry on an
     * incomplete verdict, mirroring `scoreCandidate`.
     */
    private compareCandidates;
    /**
     * The host's per-message feedback service, if this deployment has one. Duck
     * typed (no host package is a dependency) and resolved per call: a host that
     * renames or drops the service loses this signal only.
     */
    private messageFeedbackService;
    /** Whether this host can answer feedback reads at all (for status/commands). */
    hasFeedbackService(): boolean;
    /**
     * Refresh one session's feedback ledger when it is stale, and return what is
     * known. Best-effort by contract: a host that never answers, answers with a
     * business rejection (no such session), or throws leaves the previous ledger
     * (or nothing) in place — feedback must never break an optimization.
     */
    private syncFeedback;
    /**
     * Read the host feedback of up to `feedbackScanLimit` recent sessions (for
     * `/optimize --feedback` and `--status`). Explicit sessions are refreshed by
     * request; the rest come from the in-memory ledgers already read.
     */
    scanFeedback(explicit?: readonly string[]): Promise<FeedbackLedger[]>;
    /** Every feedback ledger currently held (copies, for formatting/tests). */
    getFeedbackLedgers(): FeedbackLedger[];
    /**
     * The last best-of-N outcome, formatted for `/optimize --select`. `undefined`
     * when no selection ever ran in this process — a caller must be able to tell
     * "selection is off" from "selection ran and here is what it did".
     */
    selectSummary(lang?: 'zh' | 'en'): string | undefined;
    /** The last selection's raw scores, for tests and structured callers. */
    getLastSelection(): SelectionSummary | undefined;
    /** Format the feedback readback for the command layer. */
    formatFeedbackSignals(lang?: 'zh' | 'en'): string;
    /** Fold every ledger into one for the bias calculation. */
    private aggregateFeedback;
    /** Snapshot of the run statistics (观测; copy so callers cannot mutate). */
    getStats(): OptimizeStats;
    /**
     * Get usage insights from the episode log (auto-iteration, 1.8.0).
     * Returns formatted text for the `/optimize --insights` command.
     */
    getInsights(lang?: 'zh' | 'en'): string;
    /**
     * P1（1.7.9）运行时状态快照：当前生效参数（含来源）、运行统计、偏好模型、
     * 最近事件。供 `/optimize --status` 与客户端状态按钮渲染。
     */
    getStatus(rawInput?: string): StatusSnapshot;
    /**
     * Update feedback for the most recent episode (auto-iteration, 1.8.0).
     * Called by client.js when the user accepts/rejects the optimized result.
     * @param index - Episode index (negative = from end, -1 = most recent)
     * @param accepted - Whether the user used the result
     */
    updateFeedback(index: number, accepted: boolean): void;
    /**
     * Compute adaptation hints based on accumulated episode data.
     * Only active when `autoAdapt: true` and enough episodes exist.
     */
    computeAdaptationHints(): AdaptationHints;
    /**
     * P3 reuse #2 — a read-only routing suggestion for `/template` (2026-11-22).
     * Uses the same bucket convention and the same posterior state as the main
     * policy, but never changes params and never emits an event. Returns the
     * `local` dimension the bandit currently favours for this scene, or
     * `undefined` when learning is off (the default) — so the command stays
     * byte-for-byte unchanged unless the operator opts in.
     *
     * `prefill` favours the zero-token prefilled template; `skeleton` favours the
     * fill-in skeleton. The caller keeps its rule-based gate as the final word.
     */
    templateRouteSuggestion(scene: string): 'prefill' | 'skeleton' | undefined;
    /** Layer 3: Set a user override for profile/localTemplate/temperature. */
    setUserOverride(key: 'profile' | 'local' | 'temperature', value: string): void;
    /** Layer 3: Clear a user override (revert to config/smart defaults). */
    clearUserOverride(key: 'profile' | 'local' | 'temperature'): void;
    /** Layer 3: Clear all user overrides. */
    clearAllUserOverrides(): void;
    /** Layer 3: Get current user overrides (for display). */
    getUserOverrides(): Readonly<UserOverrides>;
    /** Estimate the token count of one text (harness tokenMeter, heuristic fallback). */
    private estimateTextTokens;
    /** Parse the four sections out of a successful optimized prompt. */
    private sectionsOf;
    /**
     * Contextual-bandit decision for one run (P0–P2, 2026-11-22).
     *
     * Returns `undefined` when `learning: 'off'` (the default) — in that mode
     * not even a hash is computed, so the old hot path is byte-for-byte intact.
     * Otherwise the bucket is built from enumerated labels + a length bucket
     * (never from the wording), a decision is sampled, and the resulting signal
     * is stored for the episode/event. `shadow` records but does not apply;
     * `active` applies to a deterministic 10% slice only.
     */
    private banditFor;
    /**
     * Resolve effective parameters using 3-layer architecture.
     * Called at the start of optimize() to determine which profile/local/temperature to use.
     *
     * Priority: Layer 3 (user override) > bandit (active slice) > Layer 1 (session
     * learning) > Layer 2 (smart defaults) > base config.
     */
    private resolveEffectiveParams;
    /**
     * Optimize one raw instruction. Never throws for a model-quality failure:
     * when the model cannot produce all four sections within the retry budget,
     * the original instruction is returned with an explanation.
     */
    optimize(rawInput: string, options?: OptimizeOptions): Promise<OptimizeResult>;
    /** The optimization pipeline proper; see {@link optimize} for the wrapper. */
    private optimizeInner;
    /**
     * The feedback temperature bias for one session, read on demand and cached
     * for `FEEDBACK_TTL_MS`. A caller without a session id (the client button
     * path) gets no bias rather than an extrapolation from other sessions.
     */
    private biasForSession;
    /**
     * Best-of-N selection (1.12.0 P1-A): generate `selectCandidates` candidate
     * prompts for ONE instruction and adopt the best.
     *
     * Cost model, stated because it is the whole trade: N candidates cost up to
     * N times the generation calls (the configured `maxCalls` budget applies
     * WITHIN a candidate, so the worst case is N× that), plus one judge call per
     * gate-passing candidate. It is off by default (`selectCandidates: 1`) and
     * the default N is deliberately 3 — enough for the draw to differ, small
     * enough that a failure is affordable.
     *
     * Rules, in order:
     * 1. Every candidate runs the SAME pipeline, at `base + i·0.35` temperature
     *    (clamped to 2). Diversity comes from sampling — no structural variation
     *    is fabricated, because a deliberately hobbled candidate would be a
     *    straw man in the comparison.
     * 2. The deterministic gate decides eligibility FIRST. A candidate that
     *    leaks a canary or misses required content can never win, however well a
     *    judge likes it.
     * 3. `selectJudge: true` ranks survivors with the 1.11.0 judge rubric; off,
     *    or with no judge route, the ranking is the structural heuristic at zero
     *    extra calls.
     * 4. Another candidate replaces candidate 0 only by `selectMinGain` or more.
     *    A tie keeps the baseline, so enabling selection cannot make the common
     *    case worse.
     * 5. Only the winner is cached, and the run reports which candidate it chose
     *    and why — a different candidate is a claim that needs a visible reason.
     */
    private selectBestCandidate;
    /** Shared selection tail: stats, winner cache write, result assembly. */
    private finishSelection;
    /**
     * Iterate on a previously optimized prompt with a new requirement. Runs the
     * same generation pipeline as `optimize` but frames the model call around
     * the previous result. Never throws for a model-quality failure: the
     * previous result is returned unchanged with an explanation instead.
     */
    iterate(lastOptimized: string, instruction: string, options?: OptimizeOptions): Promise<OptimizeResult>;
    /** The iteration pipeline proper; see {@link iterate} for the wrapper. */
    private iterateInner;
    /**
     * Shared generation pipeline: resolve the route, then retry the model call
     * until the output passes validation or the retry budget is exhausted. A
     * failed run returns `fallbackPrompt` (the raw instruction for `optimize`,
     * the previous result for `iterate`) with an explanation and error code.
     */
    private runPipeline;
    /**
     * One optional refinement round after a successful optimization
     * (`selfRefine`): re-run the iteration pipeline with the terse-only
     * instruction, then adopt the result only if it still passes validation
     * and is not longer than the original (5% tolerance). Any failure is
     * swallowed — the original result stands.
     */
    private refineOnce;
    /**
     * One model call: stream with the pre-built system prompt and return the
     * text. With `continueFrom` (断点续传), the user message asks the model to
     * continue from the truncated prefix instead of regenerating it — only the
     * continuation text is returned and the caller merges it.
     */
    /**
     * Seed optimization (1.6.1 hybrid / 1.6.2 auto): a single LLM call turns
     * the locally rendered reference template into a finished prompt against
     * the original instruction — input side stays ~300-500 tokens vs
     * ~1000-1500 for the full pipeline. The extracted goal/constraint/audience
     * anchors are injected (goal-aware), and the output is checked with
     * `goalAlignment` — when anchors are missing and `goalAlignmentRetry` is
     * on, one retry injects the missing anchors as diagnosis. If the call
     * errors or the output fails validation, the seed is returned unchanged
     * so the user still gets a complete four-section result.
     * `stats.refined` is incremented; the caller emits the completion event.
     */
    private refineLocal;
    /**
     * One model call with bounded transient-error retry (batch 4 P2).
     * Only provider-transient failures (429/5xx/network/overload) retry,
     * after an abortable doubling backoff; auth, bad-request, timeout,
     * max-tokens and user cancellation surface immediately. Every attempt
     * is a real call: it increments the run's call count and usage, and
     * the whole-run deadline bounds the total.
     */
    private generateOnce;
    /** Backoff sleep that a cancellation signal interrupts immediately. */
    private sleepAbortable;
    private generateOnceAttempt;
    /** Resolve the model route: explicit config pair, else the harness default. */
    private resolveRoute;
}
export default PromptOptimizerService;
