/** One successfully expanded reference (metadata only, never the content). */
export interface ExpandedReference {
    kind: 'file' | 'session';
    /** The token target as written (`docs/spec.md`, `current`, …). */
    ref: string;
    /** Characters of content that entered the context block. */
    chars: number;
}
/** One rejected reference with its machine-readable reason. */
export interface RejectedReference {
    kind: 'file' | 'session';
    ref: string;
    reason: ReferenceRejectReason;
}
/** Why a reference was not expanded. */
export type ReferenceRejectReason = 'absolute-path' | 'outside-roots' | 'sensitive-name' | 'not-found' | 'not-a-file' | 'binary' | 'too-large' | 'total-too-large' | 'too-many' | 'unknown-session' | 'empty';
/** Expansion outcome: labelled instruction plus the fenced-elsewhere block. */
export interface ReferenceExpansion {
    /** Instruction with each token replaced by a short label. */
    text: string;
    /** Expanded contents, labelled, for the context block (`''` when none). */
    contextBlock: string;
    expanded: ExpandedReference[];
    rejected: RejectedReference[];
}
/** Bounds and sources for {@link expandReferences}. */
export interface ReferenceExpansionOptions {
    /** Allow-listed root directories for `@file` (absolute paths). */
    roots: readonly string[];
    /** Most references expanded per instruction. */
    maxCount: number;
    /** Byte ceiling per file; oversized files are rejected whole. */
    fileMaxBytes: number;
    /** Byte ceiling across one expansion (the token boundary). */
    totalMaxBytes: number;
    /** Current-session context text for `@session:current`, when gathered. */
    currentSession?: string;
    /** Caller-supplied session texts by id (the only other `@session` source). */
    sessions?: Readonly<Record<string, string>>;
    /** Render labels/reasons in English (role-document language). */
    en?: boolean;
}
/** True when the text carries at least one reference token. */
export declare function hasReferenceToken(text: string): boolean;
/** True when the text explicitly references the current session. */
export declare function hasCurrentSessionToken(text: string): boolean;
/** True for a basename the expansion must never read. */
export declare function isSensitiveFileName(name: string): boolean;
/**
 * Expand every reference token in `text` under the given bounds.
 *
 * The instruction keeps a short label where the token was; contents are
 * collected into `contextBlock` for the caller to fence as pure data.
 * Duplicate tokens expand once and share the label. Nothing here throws:
 * a bad reference degrades to a labelled rejection, never a failed run.
 */
export declare function expandReferences(text: string, options: ReferenceExpansionOptions): ReferenceExpansion;
