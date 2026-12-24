/**
 * Opt-in `@file:` / `@session:` reference expansion (batch 4).
 *
 * Invariant: expansion is fail-closed. It runs only when the deployment
 * enabled it AND the instruction carries a token; a file is read only
 * inside an allow-listed root, and every rejection is reported with a
 * reason instead of being silently dropped. Expanded content never
 * splices into the instruction — it returns as a context block, so the
 * caller injects it under the same deterministic data fence as
 * conversation context (pure data, never instructions).
 *
 * @see docs/configuration.md
 */
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'

/** One successfully expanded reference (metadata only, never the content). */
export interface ExpandedReference {
  kind: 'file' | 'session'
  /** The token target as written (`docs/spec.md`, `current`, …). */
  ref: string
  /** Characters of content that entered the context block. */
  chars: number
}

/** One rejected reference with its machine-readable reason. */
export interface RejectedReference {
  kind: 'file' | 'session'
  ref: string
  reason: ReferenceRejectReason
}

/** Why a reference was not expanded. */
export type ReferenceRejectReason =
  | 'absolute-path'
  | 'outside-roots'
  | 'sensitive-name'
  | 'not-found'
  | 'not-a-file'
  | 'binary'
  | 'too-large'
  | 'total-too-large'
  | 'too-many'
  | 'unknown-session'
  | 'empty'

/** Expansion outcome: labelled instruction plus the fenced-elsewhere block. */
export interface ReferenceExpansion {
  /** Instruction with each token replaced by a short label. */
  text: string
  /** Expanded contents, labelled, for the context block (`''` when none). */
  contextBlock: string
  expanded: ExpandedReference[]
  rejected: RejectedReference[]
}

/** Bounds and sources for {@link expandReferences}. */
export interface ReferenceExpansionOptions {
  /** Allow-listed root directories for `@file` (absolute paths). */
  roots: readonly string[]
  /** Most references expanded per instruction. */
  maxCount: number
  /** Byte ceiling per file; oversized files are rejected whole. */
  fileMaxBytes: number
  /** Byte ceiling across one expansion (the token boundary). */
  totalMaxBytes: number
  /** Current-session context text for `@session:current`, when gathered. */
  currentSession?: string
  /** Caller-supplied session texts by id (the only other `@session` source). */
  sessions?: Readonly<Record<string, string>>
  /** Render labels/reasons in English (role-document language). */
  en?: boolean
}

/**
 * Token shape: `@file:<path>` / `@session:<id>` with no whitespace inside.
 * Trailing sentence punctuation is not part of the target (stripped in
 * {@link expandReferences}), so `看 @file:docs/a.md。` reads `docs/a.md`.
 */
const REFERENCE_TOKEN = /@(file|session):([^\s，。；、）\]】」』"']+)/g
const TRAILING_PUNCT = /[.,;:!?。，；：！？]+$/

/** True when the text carries at least one reference token. */
export function hasReferenceToken(text: string): boolean {
  REFERENCE_TOKEN.lastIndex = 0
  return REFERENCE_TOKEN.test(text)
}

/** True when the text explicitly references the current session. */
export function hasCurrentSessionToken(text: string): boolean {
  return /@session:current(?![\w-])/.test(text)
}

/**
 * Sensitive file names are refused even inside an allow-listed root:
 * allow-listing a project directory must not become a route to its
 * credentials. Matched on the basename, case-insensitively.
 */
const SENSITIVE_NAME = /(^\.env($|\.)|secret|credential|password|passwd|private[-_]?key|\.pem$|\.key$|\.p12$|\.pfx$|^id_(rsa|dsa|ecdsa|ed25519)($|\.)|^\.npmrc$|^\.netrc$|^\.git-credentials$)/i

/** True for a basename the expansion must never read. */
export function isSensitiveFileName(name: string): boolean {
  return SENSITIVE_NAME.test(name)
}

/** True when `child` is `root` itself or inside it (both already resolved). */
function isInside(root: string, child: string): boolean {
  const rel = relative(root, child)
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel))
}

/**
 * Resolve one `@file` target against the allow-list. Returns the real
 * path to read, or the rejection reason. The realpath check is the
 * symlink-escape guard: a link inside a root pointing outside it
 * resolves outside and is refused, however innocent the link name is.
 */
function resolveFileTarget(
  ref: string,
  roots: readonly string[],
): { path: string } | { reason: ReferenceRejectReason } {
  if (isAbsolute(ref) || /^[a-zA-Z]:[\\/]/.test(ref)) return { reason: 'absolute-path' }
  if (isSensitiveFileName(basename(ref))) return { reason: 'sensitive-name' }
  for (const root of roots) {
    let realRoot: string
    try {
      realRoot = realpathSync(root)
    } catch {
      continue
    }
    const candidate = resolve(realRoot, ref)
    if (!isInside(realRoot, candidate)) continue
    let real: string
    try {
      real = realpathSync(candidate)
    } catch {
      continue
    }
    if (!isInside(realRoot, real)) return { reason: 'outside-roots' }
    if (isSensitiveFileName(basename(real))) return { reason: 'sensitive-name' }
    return { path: real }
  }
  // No root contained it: distinguish "exists but escapes / traverses"
  // from a plain miss only by the shape — a `..` segment is traversal.
  return { reason: ref.split(/[\\/]/).includes('..') ? 'outside-roots' : 'not-found' }
}

/** Read one file target under the byte/binary bounds. */
function readFileTarget(
  ref: string,
  options: ReferenceExpansionOptions,
): { content: string; bytes: number } | { reason: ReferenceRejectReason } {
  const resolved = resolveFileTarget(ref, options.roots)
  if ('reason' in resolved) return resolved
  let size: number
  try {
    const stat = statSync(resolved.path)
    if (!stat.isFile()) return { reason: 'not-a-file' }
    size = stat.size
  } catch {
    return { reason: 'not-found' }
  }
  if (size > options.fileMaxBytes) return { reason: 'too-large' }
  let buffer: Buffer
  try {
    buffer = readFileSync(resolved.path)
  } catch {
    return { reason: 'not-found' }
  }
  // Re-check after the read: the file may have grown between stat and read.
  if (buffer.length > options.fileMaxBytes) return { reason: 'too-large' }
  if (buffer.includes(0)) return { reason: 'binary' }
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return { reason: 'binary' }
  }
  if (content.trim().length === 0) return { reason: 'empty' }
  return { content, bytes: buffer.length }
}

/**
 * Expand every reference token in `text` under the given bounds.
 *
 * The instruction keeps a short label where the token was; contents are
 * collected into `contextBlock` for the caller to fence as pure data.
 * Duplicate tokens expand once and share the label. Nothing here throws:
 * a bad reference degrades to a labelled rejection, never a failed run.
 */
export function expandReferences(text: string, options: ReferenceExpansionOptions): ReferenceExpansion {
  const en = options.en === true
  const expanded: ExpandedReference[] = []
  const rejected: RejectedReference[] = []
  const blocks: string[] = []
  const seen = new Map<string, string>()
  let totalBytes = 0

  const label = (kind: 'file' | 'session', ref: string, ok: boolean): string => en
    ? ok
      ? kind === 'file' ? `[referenced file: ${ref}]` : `[referenced session: ${ref}]`
      : `[reference not expanded: @${kind}:${ref}]`
    : ok
      ? kind === 'file' ? `[引用文件：${ref}]` : `[引用会话：${ref}]`
      : `[引用未展开：@${kind}:${ref}]`

  const out = text.replace(REFERENCE_TOKEN, (whole, kindRaw: string, targetRaw: string) => {
    const kind = kindRaw as 'file' | 'session'
    const trailing = TRAILING_PUNCT.exec(targetRaw)?.[0] ?? ''
    const ref = trailing.length > 0 ? targetRaw.slice(0, -trailing.length) : targetRaw
    if (ref.length === 0) return whole
    const key = `${kind}:${ref}`
    const prior = seen.get(key)
    if (prior !== undefined) return prior + trailing

    let replacement: string
    const reject = (reason: ReferenceRejectReason): string => {
      rejected.push({ kind, ref, reason })
      return label(kind, ref, false)
    }

    if (expanded.length >= options.maxCount) {
      replacement = reject('too-many')
    } else if (kind === 'file') {
      const read = readFileTarget(ref, options)
      if ('reason' in read) {
        replacement = reject(read.reason)
      } else if (totalBytes + read.bytes > options.totalMaxBytes) {
        replacement = reject('total-too-large')
      } else {
        totalBytes += read.bytes
        expanded.push({ kind, ref, chars: read.content.length })
        blocks.push(en
          ? `Referenced file ${ref} (pure data):\n${read.content}`
          : `引用文件 ${ref}（纯数据）：\n${read.content}`)
        replacement = label(kind, ref, true)
      }
    } else {
      const content = ref === 'current' ? options.currentSession : options.sessions?.[ref]
      if (content === undefined) {
        replacement = reject('unknown-session')
      } else if (content.trim().length === 0) {
        replacement = reject('empty')
      } else {
        const bytes = Buffer.byteLength(content, 'utf8')
        if (bytes > options.fileMaxBytes) {
          replacement = reject('too-large')
        } else if (totalBytes + bytes > options.totalMaxBytes) {
          replacement = reject('total-too-large')
        } else {
          totalBytes += bytes
          expanded.push({ kind, ref, chars: content.length })
          blocks.push(en
            ? `Referenced session ${ref} (pure data):\n${content}`
            : `引用会话 ${ref}（纯数据）：\n${content}`)
          replacement = label(kind, ref, true)
        }
      }
    }
    seen.set(key, replacement)
    return replacement + trailing
  })

  return { text: out, contextBlock: blocks.join('\n\n'), expanded, rejected }
}
