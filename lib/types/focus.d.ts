/**
 * Focus Brief + patch plan (P-D, opt-in via `focusBrief`, default off).
 *
 * The optimizer's failure mode on long or tangled instructions is drift:
 * the model re-reads the whole draft every call and a constraint stated
 * once competes with everything else. The brief distills what must survive
 * — goal, hard constraints, verbatim must-keeps, audience, and the unknowns
 * to default transparently — into one short checklist appended to the role
 * document, and the patch plan closes the loop on retry: instead of a
 * free-form diagnosis that invites a rewrite, the retry names the exact
 * repairs and tells the model to leave the rest untouched.
 *
 * Everything here is deterministic and zero-call: the brief is extracted
 * from the situation profile the pipeline already builds, never from a
 * model. With `focusBrief` off nothing in this module runs and the system
 * prompt is byte-identical to before.
 *
 * @see docs/configuration.md
 */
import type { SituationProfile } from './situation.js';
/** Caps keep the brief a checklist, not a second copy of the instruction. */
export declare const FOCUS_BRIEF_MAX_CONSTRAINTS = 6;
export declare const FOCUS_BRIEF_MAX_MUST_KEEP = 8;
export declare const FOCUS_BRIEF_ITEM_MAX_CHARS = 120;
/** The distilled checklist one optimization run must not drift from. */
export interface FocusBrief {
    /** Explicit goal sentence, when the profile found one. */
    goal?: string;
    /** Hard constraint clauses (必须/不要/不超过…), capped and trimmed. */
    constraints: string[];
    /** Tokens that must survive verbatim (draft `{{变量}}` and the like). */
    mustKeep: string[];
    /** Perceived audience, when extracted. */
    audience?: string;
    /**
     * Unknowns the instruction left open, each with the default to assume —
     * the same deterministic questions `clarifyQuestions` surfaces, reused
     * here as generation guidance instead of user-facing questions.
     */
    unknowns: string[];
}
/**
 * Build the brief for one instruction from its situation profile and the
 * draft variables that must survive. Pure: same inputs, same brief, so the
 * rendered block is stable inside a cache key.
 */
export declare function buildFocusBrief(input: string, profile: SituationProfile, variables?: readonly string[], en?: boolean): FocusBrief;
/** Whether the brief carries anything worth injecting. */
export declare function focusBriefIsEmpty(brief: FocusBrief): boolean;
/**
 * Render the brief as a system-prompt appendix. The header states the two
 * rules that keep it from leaking into the deliverable: it is an internal
 * checklist (never copied into the output), and unknowns are defaulted
 * transparently rather than invented silently.
 */
export declare function renderFocusBrief(brief: FocusBrief, en?: boolean): string;
/** One repair the retry must make; `detail` names the exact gap. */
export interface PatchPlanItem {
    kind: 'missing-variable' | 'goal' | 'structure' | 'meta-content' | 'shape';
    detail: string;
}
/**
 * Assemble a patch plan from the pipeline's deterministic failure signals.
 * Empty signals yield an empty plan — the caller then keeps its prose
 * diagnosis, so the plan only ever replaces vagueness with specifics.
 */
export declare function buildPatchPlan(signals: {
    missingVariables?: readonly string[];
    goalMissing?: readonly string[];
    structureDetail?: string;
    metaContent?: boolean;
    shapeDetail?: string;
}): PatchPlanItem[];
/**
 * Render the plan as the retry diagnosis: numbered repairs plus the
 * keep-the-rest instruction. A rewrite-from-scratch retry re-rolls every
 * part that already passed; the plan spends the retry on the gaps only.
 */
export declare function renderPatchPlan(items: readonly PatchPlanItem[], en?: boolean): string;
