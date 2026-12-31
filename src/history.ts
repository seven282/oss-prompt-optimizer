/**
 * Opt-in prompt history / favorites (batch 5, default off).
 * Entries hold raw input+output text, so recording requires explicit
 * opt-in; storage rides state.json (0600) with hard caps below.
 * @see docs/configuration.md
 */

/** Hard ceiling on stored entries regardless of configuration. */
export const HISTORY_MAX_ENTRIES = 200
/** Per-field character ceiling; longer text is cropped with a marker. */
export const HISTORY_ENTRY_MAX_CHARS = 16000

export interface PromptHistoryEntry {
  id: string
  ts: number
  method: 'optimize' | 'iterate'
  input: string
  output: string
  favorite: boolean
  /**
   * Previous outputs for the same input (阶段二 收藏版本化): newest first,
   * capped at `HISTORY_MAX_VERSIONS`. Present only when a re-optimization of
   * an identical input produced a different output — identical re-runs never
   * create a version, so the list stays meaningful.
   */
  versions?: string[]
}

/** Hard ceiling on kept versions per entry (newest first, oldest dropped). */
export const HISTORY_MAX_VERSIONS = 5

function crop(text: string): string {
  return text.length <= HISTORY_ENTRY_MAX_CHARS
    ? text
    : `${text.slice(0, HISTORY_ENTRY_MAX_CHARS)}…[truncated]`
}

/** Deterministic short id from timestamp + content lengths (no text leaked). */
export function historyEntryId(ts: number, input: string, output: string): string {
  let hash = 5381
  const sample = `${input.length}:${output.length}:${input.slice(0, 64)}${output.slice(0, 64)}`
  for (let i = 0; i < sample.length; i++) hash = ((hash << 5) + hash + sample.charCodeAt(i)) >>> 0
  return `${ts.toString(36)}-${hash.toString(36)}`
}

/** Build one entry, cropping oversized fields. */
export function makeHistoryEntry(
  method: 'optimize' | 'iterate',
  input: string,
  output: string,
  ts = Date.now(),
): PromptHistoryEntry {
  return {
    id: historyEntryId(ts, input, output),
    ts,
    method,
    input: crop(input),
    output: crop(output),
    favorite: false,
  }
}

/**
 * Append with caps: newest wins, oldest non-favorite evicted first.
 * Favorites are never auto-evicted; when every slot is a favorite the
 * new entry is dropped instead of silently deleting a kept prompt.
 */
export function appendHistory(
  entries: readonly PromptHistoryEntry[],
  entry: PromptHistoryEntry,
  maxEntries: number,
): PromptHistoryEntry[] {
  const cap = Math.max(1, Math.min(HISTORY_MAX_ENTRIES, Math.floor(maxEntries) || 1))
  // Stage two favorites versioning: a re-optimization of an identical input
  // folds the predecessor output (and its chain) into the new entry, newest
  // first. Identical outputs never create a version - a plain cache hit must
  // not grow the list - and the cap keeps entries bounded.
  const predecessor = [...entries].reverse().find((item) => item.input === entry.input && item.output !== entry.output)
  if (predecessor !== undefined && predecessor.output !== entry.output) {
    const chain = [predecessor.output, ...(predecessor.versions ?? [])].filter(
      (version, index, all) => all.indexOf(version) === index,
    )
    entry = { ...entry, versions: chain.slice(0, HISTORY_MAX_VERSIONS) }
  }
  const next = [...entries.filter((item) => item.id !== entry.id), entry]
  while (next.length > cap) {
    const index = next.findIndex((item) => !item.favorite)
    if (index === -1) return [...entries]
    next.splice(index, 1)
  }
  return next
}

/** Sanitize untrusted persisted entries (hand-edited state file). */
export function parseHistoryEntries(raw: unknown): PromptHistoryEntry[] {
  if (!Array.isArray(raw)) return []
  const entries: PromptHistoryEntry[] = []
  for (const item of raw) {
    if (item === null || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    if (typeof record.input !== 'string' || typeof record.output !== 'string') continue
    const ts = typeof record.ts === 'number' && Number.isFinite(record.ts) ? record.ts : 0
    entries.push({
      id: typeof record.id === 'string' && record.id.length > 0
        ? record.id
        : historyEntryId(ts, record.input, record.output),
      ts,
      method: record.method === 'iterate' ? 'iterate' : 'optimize',
      input: crop(record.input),
      output: crop(record.output),
      favorite: record.favorite === true,
      ...(Array.isArray(record.versions)
        ? { versions: record.versions
            .filter((version): version is string => typeof version === 'string')
            .map((version) => crop(version))
            .slice(0, HISTORY_MAX_VERSIONS) }
        : {}),
    })
  }
  return entries.slice(-HISTORY_MAX_ENTRIES)
}

/** Toggle favorite by id; returns the updated entry or undefined. */
export function toggleFavorite(
  entries: PromptHistoryEntry[],
  id: string,
): PromptHistoryEntry | undefined {
  const entry = entries.find((item) => item.id === id)
  if (entry === undefined) return undefined
  entry.favorite = !entry.favorite
  return entry
}

/** One-line preview for list rendering (whitespace collapsed, capped). */
export function historyPreview(entry: PromptHistoryEntry, maxChars = 60): string {
  const flat = entry.input.replace(/\s+/g, ' ').trim()
  return flat.length <= maxChars ? flat : `${flat.slice(0, maxChars)}…`
}
