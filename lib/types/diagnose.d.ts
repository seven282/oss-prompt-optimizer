import type { OptimizeErrorCode as OptimizeErrorCodeType } from './errors.js';
import type { MetaLanguage } from './meta.js';
/** Head/tail budget for the failed-output summary fed to a diagnosis retry. */
export declare const FAILED_OUTPUT_HEAD_CHARS = 240;
export declare const FAILED_OUTPUT_TAIL_CHARS = 240;
/**
 * Bounded summary of the output that just failed validation (P-E): head +
 * tail with an explicit omission marker, fenced as pure data. The retry
 * model repairs what it can see instead of regenerating blind, while the
 * cap keeps the diagnosis from re-billing a whole failed generation and
 * the fence keeps instructions embedded in the failed text inert.
 */
export declare function failedOutputSummary(prompt: string, en: boolean): string;
/** Append the failed-output summary to a diagnosis (no-op without either). */
export declare function withFailedOutput(diagnosis: string | undefined, prompt: string, language: MetaLanguage): string | undefined;
/**
 * Build corrective feedback for the next retry from the last failed output:
 * which sections were missing / too thin (sections style) or that the body
 * was too short (plain style). Returns `undefined` when there is no
 * actionable structure diagnosis — the retry then keeps the plain
 * temperature bump instead. The text follows the role-document language.
 * Pure function; no harness dependency (unit-testable without `llm`).
 */
export declare function buildDiagnosis(opts: {
    outputStyle: 'sections' | 'plain';
    minSectionChars: number;
    language: MetaLanguage;
    prompt: string;
    failureCode: OptimizeErrorCodeType;
}): string | undefined;
/**
 * The terse-only instruction for a `selfRefine` round (private, not a
 * public template). Follows the role-document language. Pure function.
 */
export declare function refineInstruction(language: MetaLanguage): string;
