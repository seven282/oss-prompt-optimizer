/**
 * Configurable keyboard shortcut parsing/matching (batch 5).
 * Invalid or reserved bindings never match — the button stays clickable.
 * @see docs/configuration.md
 */
export interface ParsedShortcut {
    mod: boolean;
    ctrl: boolean;
    meta: boolean;
    alt: boolean;
    shift: boolean;
    key: string;
    canonical: string;
}
export interface ShortcutValidation {
    ok: boolean;
    /** Normalized spec (`''` = disabled) when ok. */
    normalized?: string;
    error?: 'empty-key' | 'unknown-token' | 'duplicate-modifier' | 'multiple-keys' | 'needs-modifier' | 'reserved';
}
/** Browser/OS editing combos a plugin must not steal. */
export declare const RESERVED_SHORTCUTS: readonly string[];
/** Parse a spec like `mod+shift+o`; `''`/`none`/`off` means disabled (null). */
export declare function parseShortcut(spec: string): ParsedShortcut | null;
/** Validate + normalize a user-supplied shortcut spec. Never throws. */
export declare function validateShortcut(spec: string): ShortcutValidation;
export interface ShortcutEventLike {
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    repeat?: boolean;
    isComposing?: boolean;
}
/** Whether a keyboard event exactly matches the parsed shortcut. */
export declare function matchesShortcut(event: ShortcutEventLike, shortcut: ParsedShortcut | null, isMac?: boolean): boolean;
