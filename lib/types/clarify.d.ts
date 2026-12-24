/**
 * Optional clarifying questions (batch 4): deterministic, non-blocking.
 *
 * Invariant: questions ride along with a finished result and each names
 * the default used when unanswered — optimization never waits for an
 * answer, and generating questions costs zero model calls. Answers come
 * back through `OptimizeOptions.clarifyAnswers` on a later call and
 * enter the context block as pure data.
 *
 * @see docs/configuration.md
 */
import { type SituationProfile } from './situation.js';
/**
 * Clarifying questions for one instruction, most valuable first, capped
 * at `maxQuestions`. A fully specified instruction yields `[]` — asking
 * about what was already stated is noise, not clarification.
 */
export declare function buildClarifyingQuestions(input: string, maxQuestions: number, en: boolean, profile?: SituationProfile): string[];
/**
 * Render caller-supplied answers as a context block. The caller fences
 * the whole context as pure data, so answers cannot act as instructions
 * to the optimizer — they are facts about the task, nothing more.
 * Blank answers are dropped; all-blank yields `''`.
 */
export declare function clarifyAnswersBlock(answers: readonly string[] | undefined, en: boolean): string;
