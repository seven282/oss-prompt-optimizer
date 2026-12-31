/**
 * Enhancement pipeline stage one (`enhanceMode`, 默认 off): deterministic glue
 * between the project profile and the clarifying cards.
 *
 * `clarify` attaches chip-style clarifying cards (question + candidate answers
 * + default) to the result; `full` additionally injects the `{{项目画像}}`
 * block — stack / recurring terms / adopted conventions extracted from
 * referenced files, session history and current conventions — and a structured
 * report of what was applied, so a UI can show "this enhancement added …".
 * Everything here is zero-model-call and deterministic: the block costs
 * nothing, never hallucinates, and is fenced upstream as pure data.
 *
 * @module enhance
 */
import { buildProjectProfile, profileBlock, type ProjectProfile } from './profile.js'
import { buildClarifyCards, type ClarifyCard } from './clarify.js'

/** What the enhancement actually applied to this run. */
export interface EnhanceReport {
  /** The active mode (`'full'` implies everything `'clarify'` does). */
  readonly mode: 'clarify' | 'full'
  /** Whether a non-empty project profile block was injected. */
  readonly profileApplied: boolean
  /** Human-readable labels of the applied profile fields, in block order. */
  readonly applied: readonly string[]
}

/** Everything one enhanced run attaches to its prompt and result. */
export interface EnhanceContext {
  /** Rendered `{{项目画像}}` block; `''` when no signals produced a profile. */
  readonly profileBlock: string
  /** The raw extracted profile, or `null` (persisted for the panel display). */
  readonly profile: ProjectProfile | null
  /** Chip-style clarifying cards (may be empty for a fully specified input). */
  readonly cards: readonly ClarifyCard[]
  /** Structured summary for the result payload. */
  readonly report: EnhanceReport
}

/** Signals the caller collected for this run. */
export interface EnhanceSignals {
  /** Referenced file paths from the expansion report (`@file` only). */
  readonly files?: readonly string[]
  /** Recent session instruction inputs (oldest first). */
  readonly historyInputs?: readonly string[]
  /** Conventions already adopted (rendered verbatim into the block). */
  readonly adoptedConventions?: readonly string[]
}

/**
 * Build the enhance context for one run. Deterministic; `cards` mirrors the
 * plain clarifying questions (same detection, same order) with candidate
 * answers inferred from `signals.historyInputs`.
 */
export function buildEnhanceContext(
  input: string,
  mode: 'clarify' | 'full',
  en: boolean,
  maxQuestions: number,
  signals: EnhanceSignals = {},
): EnhanceContext {
  const cards = buildClarifyCards(input, maxQuestions, en, undefined, {
    historyInputs: signals.historyInputs,
  })
  let block = ''
  let profile: ProjectProfile | null = null
  if (mode === 'full') {
    profile = buildProjectProfile({
      files: signals.files,
      historyInputs: signals.historyInputs,
      adoptedConventions: signals.adoptedConventions,
    })
    block = profileBlock(profile, en)
  }
  const applied: string[] = []
  if (profile !== null) {
    if (profile.stack.length > 0) applied.push(en ? 'stack' : '技术栈')
    if (profile.terms.length > 0) applied.push(en ? 'recurring terms' : '高频术语')
    if (profile.conventions.length > 0) applied.push(en ? 'conventions' : '既有约定')
  }
  return {
    profileBlock: block,
    profile,
    cards,
    report: { mode, profileApplied: profile !== null, applied },
  }
}
