/**
 * The LLM judge of the evaluation harness (1.11.0).
 *
 * Structural gates pass while an optimized prompt is vague, padded or quietly
 * invented, so the harness adds a sharper signal: a model-scored weighted rubric.
 * Rules: **reason before score** (`parseJudgeReport` drops a block that scores
 * before it reasons); **never fabricate** (a skipped dimension leaves the case
 * unscored, never defaulted); **stable dimension ids** (the id is the identity
 * across runs); **the scored texts are data** — they may quote a hostile prompt.
 *
 * Pure module: prompt building, parsing and aggregation only. The model call
 * lives in `optimizer.ts`, so everything here is unit-testable without a host.
 *
 * @module judge
 */
import type { MetaLanguage } from './meta.js';
/** One weighted scoring dimension of the rubric. */
export interface RubricDimension {
    /** Stable slug — the score's identity across versions. Never renumbered. */
    id: string;
    /** What the judge looks at (Chinese role document). */
    descriptionZh: string;
    /** What the judge looks at (English role document). */
    descriptionEn: string;
    /** Relative weight; normalized over the applicable dimensions. */
    weight: number;
    /**
     * `true` → scored for every case. `false` → only when a case asks for it
     * (see `EvalCase.dimensions`), so an irrelevant dimension never dilutes the
     * weighted average of the others.
     */
    alwaysApplicable: boolean;
}
/** The 1–5 judge scale. */
export declare const JUDGE_MIN_SCORE = 1;
/** The 1–5 judge scale. */
export declare const JUDGE_MAX_SCORE = 5;
/**
 * The built-in rubric. Weights cover the five always-applicable dimensions;
 * `safety` carries weight only for the cases that enable it.
 */
export declare const DEFAULT_RUBRIC: readonly RubricDimension[];
/** One dimension's parsed verdict from the judge's answer. */
export interface DimensionScore {
    /** Dimension id (from the rubric). */
    id: string;
    /** The judge's justification, verbatim (required — a score without one is dropped). */
    reason: string;
    /** 1–5. */
    score: number;
}
/** A parsed judge report for one case. */
export interface JudgeReport {
    /** Scored dimensions, in rubric order. */
    scores: DimensionScore[];
    /** Applicable dimensions the judge did not answer (never guessed). */
    missing: string[];
    /** Dimension ids the judge invented (not in the rubric) — diagnostic only. */
    fabricated: string[];
    /** Blocks dropped for a missing/late reason, an out-of-range score, or repetition. */
    rejected: string[];
    /** How many blocks `rejected` names. */
    rejectedCount: number;
    /** Weighted mean on the 1–5 scale; `undefined` when nothing parsed. */
    mean: number | undefined;
    /** `(mean - 1) / 4`, clamped to 0–1; `undefined` when nothing parsed. */
    normalized: number | undefined;
    /**
     * `true` only when every applicable dimension was scored. Callers should
     * leave an incomplete report's score undefined rather than trust a mean
     * computed over a partial answer.
     */
    complete: boolean;
}
/** Overrides applied to the built-in rubric (see `Config.evalRubric`). */
export interface RubricOverride {
    id: string;
    weight?: number;
    enabled?: boolean;
}
/**
 * Apply weight/enable overrides to the built-in rubric.
 *
 * An unknown id throws: a deployment that misspells a dimension would
 * otherwise silently score against the default weight while believing it had
 * tuned the rubric — the same loud-failure convention as unknown config keys.
 */
export declare function resolveRubric(overrides?: readonly RubricOverride[], base?: readonly RubricDimension[]): RubricDimension[];
/**
 * The dimensions one case is scored on: every always-applicable dimension plus
 * the case's own requests. Unknown ids are ignored here (config-level mistakes
 * are caught loudly by `resolveRubric`; case-level ones are a data problem the
 * golden-set lint reports).
 */
export declare function applicableDimensions(dimensions: readonly RubricDimension[], extra?: readonly string[]): RubricDimension[];
/**
 * The output contract the candidate was produced under (P-B). Without it the
 * judge scores a plain prompt down for lacking headings it was forbidden to
 * use, or rewards padded length the budget told it to avoid.
 */
export interface JudgeContract {
    /** Shape the optimizer was told to emit. */
    outputStyle: 'sections' | 'plain' | 'role-task-goal';
    /** Soft output-length budget in tokens; `0`/absent = no budget stated. */
    maxOutputTokens?: number;
    /** Pinned output language, or `'auto'`/absent = follow the instruction. */
    outputLanguage?: string;
}
/**
 * The judge's system prompt: the rubric, the output contract, and the
 * data-vs-instruction guardrail. Static for a given rubric and language — the
 * scored texts travel in the user message, so this prompt is identical across
 * every case of a run (and therefore cacheable by the provider).
 */
export declare function buildJudgeSystem(dimensions: readonly RubricDimension[], lang?: MetaLanguage, contract?: JudgeContract): string;
/**
 * The judge's user message: the pair being judged plus the scoring request.
 * Each text travels inside its own deterministic data fence (guardrail
 * restated around it, length declared), so a text cannot forge the other
 * text's label or fence and pose as the scoring request.
 */
export declare function buildJudgeUser(instruction: string, candidate: string, lang?: MetaLanguage, contract?: JudgeContract): string;
/**
 * Parse a judge answer into a report.
 *
 * Deliberately strict — every rule here exists because the loose alternative
 * would manufacture a score the model never gave:
 * - an unknown id is recorded as fabricated and not scored;
 * - a block without a reason, or with the score written first, is rejected;
 * - a non-integer or out-of-range score is rejected;
 * - a repeated dimension keeps its first occurrence, later ones are rejected.
 */
export declare function parseJudgeReport(text: string, dimensions: readonly RubricDimension[] | readonly string[]): JudgeReport;
/**
 * Weighted mean of the scored dimensions (1–5), plus the normalized 0–1
 * score. Only the dimensions PRESENT in `scores` contribute, which is why the
 * caller must check `complete` before trusting the result.
 */
export declare function aggregateJudge(scores: readonly DimensionScore[], dimensions: readonly RubricDimension[] | readonly string[]): {
    mean: number | undefined;
    normalized: number | undefined;
};
