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
/** One clarifying question with clickable candidate answers (chips). */
export interface ClarifyCard {
    /** The question text (same wording as the plain questions). */
    readonly question: string;
    /** Candidate answers inferred from signals, most likely first. */
    readonly options: readonly string[];
    /** The default applied when the question goes unanswered. */
    readonly defaultAnswer: string;
}
/** Minimal shape of the context signals the cards may draw from. */
export interface ProfileSignalsLike {
    /** Raw instructions seen this session (oldest first). */
    readonly historyInputs?: readonly string[];
}
/**
 * Clarifying cards for one instruction — the chips variant of
 * {@link buildClarifyingQuestions}. Same detection logic and order; each card
 * adds candidate answers inferred from session signals plus the default that
 * applies when unanswered, so a UI can render clickable chips exactly the way
 * mature enhancement flows do. Options never include instructions — they are
 * facts about the task.
 */
export declare function buildClarifyCards(input: string, maxQuestions: number, en: boolean, profile?: SituationProfile, signals?: ProfileSignalsLike): ClarifyCard[];
