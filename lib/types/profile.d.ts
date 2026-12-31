/**
 * Project profile: the project-context block behind `enhanceMode` (stage one of
 * the enhancement pipeline). Deterministic only — every field below is extracted
 * from signals the user already handed us (referenced files, session history,
 * adopted preferences) with zero model calls, so the block costs nothing and
 * never hallucinates. The rendered block is fenced upstream as pure data and
 * carries its own conflict rule: the raw instruction wins over the profile.
 *
 * Empty in, empty out: with no usable signals the profile is `null` and the
 * `{{项目画像}}` placeholder collapses to `''` — byte-identical output for
 * everyone who keeps `enhanceMode: 'off'`.
 *
 * @module profile
 */
/** Extracted project profile. */
export interface ProjectProfile {
    /** Detected tech stack, most frequent first (e.g. `typescript`, `react`). */
    readonly stack: readonly string[];
    /** Recurring project terms worth preserving verbatim in outputs. */
    readonly terms: readonly string[];
    /** Conventions adopted in past runs (rendered verbatim). */
    readonly conventions: readonly string[];
}
/** Input signals for {@link buildProjectProfile}. */
export interface ProfileSignals {
    /** Referenced file paths (@file/@session expansions). */
    readonly files?: readonly string[];
    /** Snippets of referenced content (import lines are scanned for the stack). */
    readonly snippets?: readonly string[];
    /** Raw instructions seen this session (oldest first). */
    readonly historyInputs?: readonly string[];
    /** Conventions already adopted by the user (rendered verbatim). */
    readonly adoptedConventions?: readonly string[];
}
/**
 * Build the profile. Everything is frequency-ranked and capped so the block
 * stays inside its token budget; ties keep first-seen order (stable for the
 * cache fingerprint).
 */
export declare function buildProjectProfile(signals: ProfileSignals, limits?: {
    stack?: number;
    terms?: number;
    minTermHits?: number;
}): ProjectProfile | null;
/**
 * Sanitize an untrusted persisted profile (hand-edited state file): keep only
 * string arrays, crop entries, enforce the caps. Anything invalid → `null`
 * (loading is best-effort; repair, never throw).
 */
export declare function sanitizeProfile(raw: unknown): ProjectProfile | null;
/**
 * Render the `{{项目画像}}` block. The caller fences it as pure data; the conflict
 * rule (instruction wins) is stated inside the block so it survives custom
 * templates that keep the placeholder but move it.
 */
export declare function profileBlock(profile: ProjectProfile | null, en: boolean): string;
