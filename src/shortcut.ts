/**
 * Configurable keyboard shortcut parsing/matching (batch 5).
 * Invalid or reserved bindings never match — the button stays clickable.
 * @see docs/configuration.md
 */

export interface ParsedShortcut {
  mod: boolean
  ctrl: boolean
  meta: boolean
  alt: boolean
  shift: boolean
  key: string
  canonical: string
}

export interface ShortcutValidation {
  ok: boolean
  /** Normalized spec (`''` = disabled) when ok. */
  normalized?: string
  error?: 'empty-key' | 'unknown-token' | 'duplicate-modifier' | 'multiple-keys' | 'needs-modifier' | 'reserved'
}

const MODIFIERS = new Set(['mod', 'ctrl', 'control', 'meta', 'cmd', 'command', 'alt', 'option', 'shift'])
const NAMED_KEYS = new Set([
  'enter', 'escape', 'tab', 'space', 'backspace', 'delete',
  'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'home', 'end', 'pageup', 'pagedown',
])
/** Browser/OS editing combos a plugin must not steal. */
export const RESERVED_SHORTCUTS: readonly string[] = [
  'mod+c', 'mod+v', 'mod+x', 'mod+a', 'mod+z', 'mod+shift+z', 'mod+s',
  'mod+p', 'mod+f', 'mod+r', 'mod+t', 'mod+w', 'mod+n', 'mod+q',
  'ctrl+c', 'ctrl+v', 'ctrl+x', 'ctrl+a', 'ctrl+z', 'ctrl+s',
  'meta+c', 'meta+v', 'meta+x', 'meta+a', 'meta+z', 'meta+s', 'meta+q',
]

function isKeyToken(token: string): boolean {
  return /^[a-z0-9]$/.test(token) || NAMED_KEYS.has(token) || /^f([1-9]|1[0-2])$/.test(token)
}

/** Parse a spec like `mod+shift+o`; `''`/`none`/`off` means disabled (null). */
export function parseShortcut(spec: string): ParsedShortcut | null {
  const validation = validateShortcut(spec)
  if (!validation.ok || validation.normalized === undefined || validation.normalized === '') return null
  const parts = validation.normalized.split('+')
  const key = parts[parts.length - 1] ?? ''
  return {
    mod: parts.includes('mod'),
    ctrl: parts.includes('ctrl'),
    meta: parts.includes('meta'),
    alt: parts.includes('alt'),
    shift: parts.includes('shift'),
    key,
    canonical: validation.normalized,
  }
}

/** Validate + normalize a user-supplied shortcut spec. Never throws. */
export function validateShortcut(spec: string): ShortcutValidation {
  const raw = typeof spec === 'string' ? spec.trim().toLowerCase() : ''
  if (raw === '' || raw === 'none' || raw === 'off') return { ok: true, normalized: '' }
  const tokens = raw.split('+').map((token) => token.trim()).filter((token) => token.length > 0)
  const seen = new Set<string>()
  let key: string | undefined
  for (const token of tokens) {
    const normalized = token === 'control' ? 'ctrl'
      : token === 'cmd' || token === 'command' ? 'meta'
        : token === 'option' ? 'alt'
          : token === 'esc' ? 'escape'
            : token
    if (MODIFIERS.has(token)) {
      if (seen.has(normalized)) return { ok: false, error: 'duplicate-modifier' }
      seen.add(normalized)
    } else if (isKeyToken(normalized)) {
      if (key !== undefined) return { ok: false, error: 'multiple-keys' }
      key = normalized
    } else {
      return { ok: false, error: 'unknown-token' }
    }
  }
  if (key === undefined) return { ok: false, error: 'empty-key' }
  const isFunctionKey = /^f([1-9]|1[0-2])$/.test(key)
  if (seen.size === 0 && !isFunctionKey) return { ok: false, error: 'needs-modifier' }
  const order = ['mod', 'ctrl', 'meta', 'alt', 'shift'].filter((name) => seen.has(name))
  const canonical = [...order, key].join('+')
  if (RESERVED_SHORTCUTS.includes(canonical)) return { ok: false, error: 'reserved' }
  return { ok: true, normalized: canonical }
}

export interface ShortcutEventLike {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
  isComposing?: boolean
}

/** Whether a keyboard event exactly matches the parsed shortcut. */
export function matchesShortcut(
  event: ShortcutEventLike,
  shortcut: ParsedShortcut | null,
  isMac = false,
): boolean {
  if (shortcut === null || event.repeat === true || event.isComposing === true) return false
  const key = event.key.toLowerCase() === ' ' ? 'space' : event.key.toLowerCase()
  if (key !== shortcut.key) return false
  const wantCtrl = shortcut.ctrl || (shortcut.mod && !isMac)
  const wantMeta = shortcut.meta || (shortcut.mod && isMac)
  return (event.ctrlKey === true) === wantCtrl
    && (event.metaKey === true) === wantMeta
    && (event.altKey === true) === shortcut.alt
    && (event.shiftKey === true) === shortcut.shift
}
