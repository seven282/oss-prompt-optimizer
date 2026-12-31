import { type ClarifyCard } from './clarify.js';
/** What the enhancement actually applied to this run. */
export interface EnhanceReport {
    /** The active mode (`'full'` implies everything `'clarify'` does). */
    readonly mode: 'clarify' | 'full';
    /** Whether a non-empty project profile block was injected. */
    readonly profileApplied: boolean;
    /** Human-readable labels of the applied profile fields, in block order. */
    readonly applied: readonly string[];
}
/** Everything one enhanced run attaches to its prompt and result. */
export interface EnhanceContext {
    /** Rendered `{{项目画像}}` block; `''` when no signals produced a profile. */
    readonly profileBlock: string;
    /** Chip-style clarifying cards (may be empty for a fully specified input). */
    readonly cards: readonly ClarifyCard[];
    /** Structured summary for the result payload. */
    readonly report: EnhanceReport;
}
/** Signals the caller collected for this run. */
export interface EnhanceSignals {
    /** Referenced file paths from the expansion report (`@file` only). */
    readonly files?: readonly string[];
    /** Recent session instruction inputs (oldest first). */
    readonly historyInputs?: readonly string[];
    /** Conventions already adopted (rendered verbatim into the block). */
    readonly adoptedConventions?: readonly string[];
}
/**
 * Build the enhance context for one run. Deterministic; `cards` mirrors the
 * plain clarifying questions (same detection, same order) with candidate
 * answers inferred from `signals.historyInputs`.
 */
export declare function buildEnhanceContext(input: string, mode: 'clarify' | 'full', en: boolean, maxQuestions: number, signals?: EnhanceSignals): EnhanceContext;
