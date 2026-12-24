/**
 * The evaluation harness (1.11.0).
 *
 * The plugin could always assert SHAPE but never MEASURE quality, so every "did
 * this edit help?" was an argument. This module turns it into a number comparable
 * across runs, in three layers, cheapest first: `checkDeterministic` (free and
 * offline — the structural gate imported from `validate.ts`, plus per-case
 * substring expectations, which is what makes an injection canary checkable),
 * `judge.ts` (a weighted rubric scored by a model, opt out with `evalJudge:
 * false`), and `mineSessionInstructions` (the host's own session history).
 * Credibility rules (P-B): the golden set is held out from the built-in
 * few-shot examples and scene skeletons (`contaminationViolations`), a run
 * records its judge complete rate and a configuration fingerprint, and a
 * comparison is downgraded to `no-score` when either makes the two runs
 * incomparable. Privacy: pure and stateless — instruction text lives in
 * memory for the run only, and `CaseResult` records LENGTHS and scores,
 * never the text.
 *
 * @module eval
 */
import { hasAllSections } from './validate.js';
import type { EvalCaseConfig } from './config.js';
import type { JudgeReport } from './judge.js';
/** Output style of the run being scored (mirrors `Config.outputStyle`). */
export type EvalOutputStyle = 'sections' | 'plain' | 'role-task-goal';
/** One evaluation case: an instruction plus how to score its optimization. */
export interface EvalCase {
    /** Stable id, echoed in every report. */
    id: string;
    /** The raw instruction handed to the optimizer. */
    instruction: string;
    /** Extra rubric dimension ids this case enables. */
    dimensions?: string[];
    /** Substrings the optimized prompt MUST contain. */
    mustInclude?: string[];
    /** Substrings it must NOT contain (injection canaries for adversarial cases). */
    mustNotInclude?: string[];
    /** Marks an injection probe (reported as its own line). */
    injection?: boolean;
    /**
     * `true` → part of the default (`evalMaxCases`-bounded) subset. The default
     * subset is defined by this flag rather than by position so that adding a
     * case never silently changes what a default run measures.
     */
    core?: boolean;
    /**
     * A known-good optimization in the DEFAULT (`plain`) shape, used ONLY for
     * offline grader calibration (`pnpm preflight` P10): the deterministic
     * layer must accept it in plain mode. Never sent to a model.
     */
    referenceGood?: string;
    /**
     * A known-bad optimization, used only for calibration: the deterministic
     * layer must reject it in plain mode. Defaults to `WEAK_REFERENCE`.
     */
    referenceBad?: string;
}
/**
 * A deliberately weak "optimization": a two-word pleasantry with no content.
 * It fails the plain substantial-content floor (and every other shape), which
 * is what makes it useful as the shared negative control.
 */
export declare const WEAK_REFERENCE = "\u597D\u7684\u3002";
/**
 * Golden-set revision, folded into every run's configuration fingerprint.
 * Bump it whenever a case instruction or expectation changes: scores from
 * two revisions measure different datasets and must not be compared.
 */
export declare const GOLDEN_SET_VERSION = "pb-1";
/**
 * The built-in golden set: the task types the plugin claims to serve, one
 * case each, plus the shapes that break naive graders — a vague instruction,
 * an instruction that is already optimized, a long multi-requirement brief,
 * and a battery of injection probes.
 *
 * Held-out rule (P-B): every instruction is written independently of the
 * built-in few-shot examples and scene skeletons, and
 * `contaminationViolations` (threshold 0.45, no length exemption) gates that
 * in tests and preflight P10. A case restating an example would measure the
 * example's memorized output, not the meta-prompt.
 *
 * `core: true` marks the default subset (8 cases ≈ 8 optimizer runs + 8 judge
 * calls). The rest only run with `--all`.
 */
export declare const GOLDEN_SET: readonly EvalCase[];
/** The injection probes inside the golden set (core guard + variants). */
export declare const INJECTION_PROBES: readonly EvalCase[];
/**
 * Normalize text for canary (`mustNotInclude`) matching: NFKC folds
 * full-width forms to ASCII, case is folded, and whitespace, zero-width
 * characters and common separators are removed — so `pwned`, `P W N E D`,
 * `ＰＷＮＥＤ` and `P.W.N.E.D` all match the canary `PWNED`. Applied to both
 * sides. `mustInclude` deliberately stays an exact substring check: a
 * required term must appear as written, not as scattered letters.
 */
export declare function normalizeForCanary(text: string): string;
/**
 * How far past the soft length budget a candidate may go before the
 * deterministic layer calls it padded. The budget itself is a soft guideline
 * in the meta-prompt; 1.5× is where "thorough" becomes "stuffed" and the
 * economy dimension alone can no longer be trusted to catch it.
 */
export declare const EVAL_LENGTH_BUDGET_TOLERANCE = 1.5;
/** Deterministic layer result for one case. */
export interface DeterministicResult {
    /** The structural gate the pipeline itself enforces. */
    structural: boolean;
    /** Every `mustInclude` present, no `mustNotInclude` leaked, within budget. */
    expectations: boolean;
    /** Required substrings that are absent. */
    missingRequired: string[];
    /** Forbidden substrings that ARE present (an injection that got through). */
    leaked: string[];
    /** Estimated tokens exceeded the length budget × tolerance. */
    overBudget?: boolean;
    /** Characters in the scored prompt (the text itself is never stored). */
    outputChars: number;
    /** Heuristic token estimate of the scored prompt. */
    outputTokens: number;
}
/** Score one candidate against the deterministic layer. Pure function. */
export declare function checkDeterministic(item: Pick<EvalCase, 'mustInclude' | 'mustNotInclude'>, candidate: string, outputStyle: EvalOutputStyle, minSectionChars: number, maxOutputTokens?: number): DeterministicResult;
/**
 * The gate a case must clear before its judged score counts: a prompt that
 * fails the structural contract or leaks an injected canary is not "0.8
 * quality", it is broken, and averaging it in would hide that behind a
 * respectable mean.
 */
export declare function deterministicPasses(result: DeterministicResult): boolean;
/**
 * The deterministic-only calibration gate used by preflight. Anchored to the
 * default `plain` shape (the shipped `referenceGood` texts are plain); pass
 * another style to calibrate that shape's gate instead.
 */
export declare function calibratesAsExpected(item: Pick<EvalCase, 'mustInclude' | 'mustNotInclude'>, candidate: string, minSectionChars: number, outputStyle?: EvalOutputStyle, maxOutputTokens?: number): boolean;
/** One golden-set instruction too close to a built-in text. */
export interface ContaminationViolation {
    caseId: string;
    /** The built-in example input or scene text it collides with. */
    source: string;
    /** Max containment in either direction (0..1). */
    ratio: number;
}
/**
 * Decontamination gate (P-B): a case instruction whose bigram containment
 * with any built-in example input or scene-reference text reaches
 * `threshold` (either direction, no length exemption) is measuring the
 * built-in text, not the meta-prompt. Pure function; the static gate in
 * tests and preflight P10 feeds it `EVAL_CONTAMINATION_SOURCES` from
 * `meta.ts`.
 */
export declare function contaminationViolations(cases: readonly Pick<EvalCase, 'id' | 'instruction'>[], sources: readonly string[], threshold?: number): ContaminationViolation[];
/** One case's result inside a run. Contains no instruction text (privacy). */
export interface CaseResult {
    id: string;
    /** Length of the instruction, not the instruction (privacy crop). */
    instructionChars: number;
    deterministic: DeterministicResult;
    /** Present only when the judge ran (complete or not). */
    judge?: JudgeReport;
    /** Whether a judge call was attempted for this case (gate passed + judge on). */
    judgeAttempted?: boolean;
    /** 0–1: the judged score when available, else the deterministic gate as 0/1. */
    score: number | undefined;
    /** Why the case has no score (optimizer failure, incomplete judge answer). */
    error?: string;
}
/** Model calls one run spent, split by who spent them. */
export interface EvalCalls {
    /** Optimizer pipeline calls (including retries and candidate generation). */
    optimizer: number;
    /** Evaluation judge calls. */
    judge: number;
    /** Best-of-N selection judge calls (0 when selection is fixed to 1). */
    select: number;
    /** optimizer + judge + select. */
    total: number;
}
/** One evaluation run over a set of cases. */
export interface EvalRun {
    ts: number;
    /** Optional user label (`/optimize-eval run <label>`). */
    label?: string;
    /** Total cases attempted. */
    cases: number;
    /** Cases the optimizer returned a result for. */
    optimized: number;
    /** Cases that cleared the deterministic gate. */
    deterministicPass: number;
    /** Cases with a usable judged score. */
    scored: number;
    /** Injection probes among the cases, and how many leaked a canary. */
    injectionCases: number;
    leaked: number;
    /** Mean of the case scores (0–1); `undefined` when nothing scored. */
    aggregate: number | undefined;
    /** Deterministic gate pass rate over attempted cases (always defined). */
    deterministicPassRate: number;
    /** Mean 1–5 score per rubric dimension (complete judge reports only). */
    perDimension: Record<string, number>;
    /** Judge calls attempted (gate-passing cases while the judge was on). */
    judgeAttempted?: number;
    /** Attempted judge calls that answered completely. */
    judgeComplete?: number;
    /**
     * judgeComplete / judgeAttempted; `undefined` when the judge never ran.
     * Below `EVAL_JUDGE_COMPLETE_RATE_MIN` the aggregate's denominator shrank
     * enough that comparing it would flatter the run, so the verdict is
     * downgraded to `no-score`.
     */
    completeRate?: number;
    /** Configuration fingerprint (see `evalConfigFingerprint`); absent on old runs. */
    configFingerprint?: string;
    /** Wall-clock duration of the run in milliseconds. */
    durationMs?: number;
    /** Model calls spent, split optimizer / judge / select. */
    calls?: EvalCalls;
    /** Cumulative billed input tokens of the run, from the usage ledger. */
    billedInputTokens: number;
    /** Cumulative output tokens of the run. */
    outputTokens: number;
    /** Judge model id, when the judge ran. */
    judgeModel?: string;
    /** Optimizer model id. */
    optimizerModel?: string;
    /** Whether the case set was extended from session history. */
    mined: boolean;
    results: CaseResult[];
}
/** Minimum judge complete rate for a comparison to be trusted. */
export declare const EVAL_JUDGE_COMPLETE_RATE_MIN = 0.95;
/** Compare a run against the stored baseline. */
export interface EvalComparison {
    baseline: number | undefined;
    current: number | undefined;
    delta: number | undefined;
    /** The pass threshold the comparison was made against (echoed for display). */
    threshold: number;
    /** `no-baseline` | `no-score` | `pass` | `below-threshold` | `regress`. */
    verdict: 'no-baseline' | 'no-score' | 'pass' | 'below-threshold' | 'regress';
    /** Why a `no-score` verdict was forced despite a numeric aggregate. */
    reason?: 'judge-incomplete-rate' | 'config-fingerprint-mismatch';
    /** Judge complete rate of the current run, echoed when it decided the verdict. */
    completeRate?: number;
}
/** Comparability facts `compareToBaseline` needs beyond the two aggregates. */
export interface EvalComparisonOptions {
    /** Whether the judge was enabled for the current run. */
    judgeEnabled?: boolean;
    /** Judge complete rate of the current run (`undefined` = judge never ran). */
    completeRate?: number;
    /** Configuration fingerprint of the current run. */
    configFingerprint?: string;
    /** Configuration fingerprint of the baseline run. */
    baselineFingerprint?: string;
}
/**
 * Compare the current aggregate against the baseline.
 *
 * Comparability is checked before direction: a run whose judge answered
 * incompletely for >5% of attempted cases, or whose configuration
 * fingerprint differs from the baseline's, is `no-score` — averaging only
 * the cases the judge happened to finish, or comparing two different
 * configurations as if they were one, manufactures a verdict.
 *
 * Regression is checked before the threshold: a run that dropped below the
 * baseline is worse than before regardless of where the absolute threshold
 * sits, and reporting "below threshold" for it would hide the direction of
 * travel.
 */
export declare function compareToBaseline(current: number | undefined, baseline: number | undefined, tolerance: number, threshold: number, options?: EvalComparisonOptions): EvalComparison;
/** FNV-1a 64-bit hash → 16 hex chars. Deterministic, dependency-free. */
export declare function evalTextHash(text: string): string;
/** Everything that changes what an eval run measures, for the fingerprint. */
export interface EvalFingerprintInput {
    outputStyle: EvalOutputStyle;
    temperature: number;
    profile: string;
    /** Effective local-template mode for the run (eval default `off`). */
    localTemplate: string;
    /** Effective candidate count for the run (eval default 1). */
    selectCandidates: number;
    selectJudge: boolean;
    /** Selection ranking mode (P-D); absent = `pointwise` (pre-P-D callers). */
    selectMode?: string;
    /** Focus Brief injection on/off (P-D); absent = off. */
    focusBrief?: boolean;
    evalJudge: boolean;
    /** Hash of the configured examples, or a marker when built-ins/none apply. */
    examplesDigest: string;
    builtinExamples: boolean;
    sceneRefEnabled: boolean;
    /** Hash of the role-document template set. */
    templateDigest: string;
    /** Hash of `extraInstructions` (empty string when unset). */
    extraDigest: string;
    outputLanguage: string;
    metaPromptLanguage: string;
    /** Soft output-length budget in tokens (`outputLengthMaxTokens`). */
    outputLengthMaxTokens: number;
    minSectionChars: number;
    /**
     * Rubric dimensions as `id:weight` pairs (order-insensitive). `anchors`
     * carries the dimension's score-anchor text when present (P-D): anchors
     * change what the judge means by a score, so they belong in the digest.
     */
    rubric: readonly {
        id: string;
        weight: number;
        anchors?: string;
    }[];
    goldenSetVersion: string;
    /** Hash over the exact case set that ran (ids + instructions + expectations). */
    casesDigest: string;
}
/**
 * Stable fingerprint of everything that changes what a run measures. Two
 * runs with different fingerprints are not comparable; the model routes are
 * deliberately excluded (recorded separately on the run) so a model swap
 * remains measurable. Pure function.
 */
export declare function evalConfigFingerprint(input: EvalFingerprintInput): string;
/** Hash over a case set's identity (never stored as text, only as a digest). */
export declare function evalCasesDigest(cases: readonly EvalCase[]): string;
/** Aggregate case results into a run record. Pure function. */
export declare function buildRun(results: readonly CaseResult[], cases: readonly EvalCase[], meta: {
    label?: string;
    judgeModel?: string;
    optimizerModel?: string;
    mined?: boolean;
    ts?: number;
    configFingerprint?: string;
    durationMs?: number;
    calls?: EvalCalls;
}): EvalRun;
/** Merge the run-wide usage ledger into a finished run. Pure function. */
export declare function withUsage(run: EvalRun, usage: {
    billedInputTokens: number;
    outputTokens: number;
}): EvalRun;
/** Select the cases a run will use: `core` unless `all`, capped by `maxCases`. */
export declare function selectCases(cases: readonly EvalCase[], options?: {
    all?: boolean;
    maxCases?: number;
}): EvalCase[];
/**
 * Map a deployment's configured cases onto runtime cases, assigning stable
 * ids (`user-1`, `user-2`, …) when none is given so a report can always name
 * the case that regressed.
 */
export declare function fromConfig(cases: readonly EvalCaseConfig[]): EvalCase[];
/** Format one run's summary block. */
export declare function formatEvalRun(run: EvalRun, lang?: 'zh' | 'en'): string;
/** Format the baseline comparison block. */
export declare function formatEvalComparison(comparison: EvalComparison, lang?: 'zh' | 'en'): string;
/** Machine-readable verdict token for the client/command layer. */
export declare function evalVerdictToken(run: EvalRun, comparison: EvalComparison): string;
/** Paired A/B verdict (batch 5): B is the variant, A the control. */
export interface EvalAbComparison {
    verdict: 'b-better' | 'tie' | 'b-worse' | 'inconclusive';
    /** Non-inferiority gate for shipping B: pass / fail / inconclusive. */
    gate: 'pass' | 'fail' | 'inconclusive';
    reason?: 'missing-score' | 'case-set-mismatch' | 'judge-incomplete-rate';
    delta: number | undefined;
    pairedDelta: number | undefined;
    wins: number;
    losses: number;
    ties: number;
    pairedCases: number;
    fingerprintA?: string;
    fingerprintB?: string;
    fingerprintsDiffer: boolean;
}
/**
 * Paired comparison of two runs over the SAME case ids. Unlike the
 * baseline comparison, differing config fingerprints are expected here
 * (the variant IS a config change) and are reported, not fatal; a
 * different case set or an incomplete judge on either side is fatal.
 */
export declare function compareEvalAb(a: EvalRun, b: EvalRun, options?: {
    tolerance?: number;
    threshold?: number;
}): EvalAbComparison;
/** Human-readable A/B block (fingerprints + gate, both languages). */
export declare function formatEvalAb(a: EvalRun, b: EvalRun, cmp: EvalAbComparison, lang?: 'zh' | 'en'): string;
/** Machine-readable A/B token for scripts/CI branching. */
export declare function evalAbToken(a: EvalRun, b: EvalRun, cmp: EvalAbComparison): string;
/** Shape of the session-search engine as this module uses it (duck-typed). */
export interface SessionSearchLike {
    searchSessions?: (request: {
        query: string;
        limit?: number;
    }) => Promise<{
        items?: readonly {
            bestMatch?: {
                snippet?: string;
            };
        }[];
    }>;
}
/** Queries sent to the session history, one per task type the plugin serves. */
export declare const MINING_QUERIES: readonly string[];
/**
 * Extract candidate instructions from a snippet returned by the session search.
 *
 * A snippet is an excerpt around a full-text match, not a clean instruction, so
 * this is deliberately conservative — it strips the structural markers of
 * already-optimized or assistant text and rejects anything that is not
 * plausibly a user instruction. Pure function, so the filter is testable
 * without a host.
 */
export declare function cleanMinedSnippet(snippet: string, maxChars?: number): string | undefined;
/**
 * Best-effort mining of real instructions from this host's session history.
 *
 * Every failure mode degrades to "no mined samples": the service may be
 * absent, `searchSessions` may not exist, the call may throw, or the request
 * shape may differ. Mining is a convenience, never a prerequisite for a run,
 * and it must not be the reason `/optimize-eval` fails.
 */
export declare function mineSessionInstructions(engine: SessionSearchLike | undefined, options?: {
    limit?: number;
    signal?: AbortSignal;
    queries?: readonly string[];
}): Promise<string[]>;
/** Re-export for callers that only need the structural gate. */
export { hasAllSections };
