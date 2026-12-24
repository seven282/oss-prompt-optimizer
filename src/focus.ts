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

import { buildClarifyingQuestions } from './clarify.js'
import type { SituationProfile } from './situation.js'

/** Caps keep the brief a checklist, not a second copy of the instruction. */
export const FOCUS_BRIEF_MAX_CONSTRAINTS = 6
export const FOCUS_BRIEF_MAX_MUST_KEEP = 8
export const FOCUS_BRIEF_ITEM_MAX_CHARS = 120

/** The distilled checklist one optimization run must not drift from. */
export interface FocusBrief {
  /** Explicit goal sentence, when the profile found one. */
  goal?: string
  /** Hard constraint clauses (必须/不要/不超过…), capped and trimmed. */
  constraints: string[]
  /** Tokens that must survive verbatim (draft `{{变量}}` and the like). */
  mustKeep: string[]
  /** Perceived audience, when extracted. */
  audience?: string
  /**
   * Unknowns the instruction left open, each with the default to assume —
   * the same deterministic questions `clarifyQuestions` surfaces, reused
   * here as generation guidance instead of user-facing questions.
   */
  unknowns: string[]
}

function capItems(items: readonly string[], max: number): string[] {
  const seen = new Set<string>()
  const kept: string[] = []
  for (const item of items) {
    const trimmed = item.trim().slice(0, FOCUS_BRIEF_ITEM_MAX_CHARS)
    if (trimmed.length === 0 || seen.has(trimmed)) continue
    seen.add(trimmed)
    kept.push(trimmed)
    if (kept.length >= max) break
  }
  return kept
}

/**
 * Build the brief for one instruction from its situation profile and the
 * draft variables that must survive. Pure: same inputs, same brief, so the
 * rendered block is stable inside a cache key.
 */
export function buildFocusBrief(
  input: string,
  profile: SituationProfile,
  variables: readonly string[] = [],
  en = false,
): FocusBrief {
  return {
    ...(profile.goal.primary !== undefined
      ? { goal: profile.goal.primary.trim().slice(0, FOCUS_BRIEF_ITEM_MAX_CHARS) }
      : {}),
    constraints: capItems(profile.goal.constraints, FOCUS_BRIEF_MAX_CONSTRAINTS),
    mustKeep: capItems(variables, FOCUS_BRIEF_MAX_MUST_KEEP),
    ...(profile.role.audience !== undefined ? { audience: profile.role.audience } : {}),
    unknowns: buildClarifyingQuestions(input, 3, en, profile),
  }
}

/** Whether the brief carries anything worth injecting. */
export function focusBriefIsEmpty(brief: FocusBrief): boolean {
  return brief.goal === undefined
    && brief.constraints.length === 0
    && brief.mustKeep.length === 0
    && brief.audience === undefined
    && brief.unknowns.length === 0
}

/**
 * Render the brief as a system-prompt appendix. The header states the two
 * rules that keep it from leaking into the deliverable: it is an internal
 * checklist (never copied into the output), and unknowns are defaulted
 * transparently rather than invented silently.
 */
export function renderFocusBrief(brief: FocusBrief, en = false): string {
  if (focusBriefIsEmpty(brief)) return ''
  const lines: string[] = []
  if (en) {
    lines.push('Focus brief (internal checklist distilled from the instruction — do not copy it into the output):')
    if (brief.goal !== undefined) lines.push(`- Goal: ${brief.goal}`)
    if (brief.audience !== undefined) lines.push(`- Audience: ${brief.audience}`)
    for (const constraint of brief.constraints) lines.push(`- Hard constraint: ${constraint}`)
    if (brief.mustKeep.length > 0) lines.push(`- Keep verbatim: ${brief.mustKeep.join(' ')}`)
    for (const unknown of brief.unknowns) lines.push(`- Unknown, default transparently: ${unknown}`)
    lines.push('Check the output against every line above before finishing; where the instruction is silent, state the default you assumed instead of inventing a requirement.')
  } else {
    lines.push('专注简报（由原指令提炼的内部核对清单，不要复述进产出）：')
    if (brief.goal !== undefined) lines.push(`- 目标：${brief.goal}`)
    if (brief.audience !== undefined) lines.push(`- 受众：${brief.audience}`)
    for (const constraint of brief.constraints) lines.push(`- 硬约束：${constraint}`)
    if (brief.mustKeep.length > 0) lines.push(`- 必须原样保留：${brief.mustKeep.join(' ')}`)
    for (const unknown of brief.unknowns) lines.push(`- 未知项，透明默认：${unknown}`)
    lines.push('产出前逐条核对上面清单；原指令未说明处，标注所采用的默认假设，不要虚构要求。')
  }
  return `\n\n${lines.join('\n')}`
}

/** One repair the retry must make; `detail` names the exact gap. */
export interface PatchPlanItem {
  kind: 'missing-variable' | 'goal' | 'structure' | 'meta-content' | 'shape'
  detail: string
}

/**
 * Assemble a patch plan from the pipeline's deterministic failure signals.
 * Empty signals yield an empty plan — the caller then keeps its prose
 * diagnosis, so the plan only ever replaces vagueness with specifics.
 */
export function buildPatchPlan(signals: {
  missingVariables?: readonly string[]
  goalMissing?: readonly string[]
  structureDetail?: string
  metaContent?: boolean
  shapeDetail?: string
}): PatchPlanItem[] {
  const items: PatchPlanItem[] = []
  for (const variable of signals.missingVariables ?? []) {
    items.push({ kind: 'missing-variable', detail: variable })
  }
  for (const missing of signals.goalMissing ?? []) {
    items.push({ kind: 'goal', detail: missing })
  }
  if (signals.structureDetail !== undefined && signals.structureDetail.length > 0) {
    items.push({ kind: 'structure', detail: signals.structureDetail })
  }
  if (signals.shapeDetail !== undefined && signals.shapeDetail.length > 0) {
    items.push({ kind: 'shape', detail: signals.shapeDetail })
  }
  if (signals.metaContent === true) items.push({ kind: 'meta-content', detail: '' })
  return items
}

/**
 * Render the plan as the retry diagnosis: numbered repairs plus the
 * keep-the-rest instruction. A rewrite-from-scratch retry re-rolls every
 * part that already passed; the plan spends the retry on the gaps only.
 */
export function renderPatchPlan(items: readonly PatchPlanItem[], en = false): string {
  if (items.length === 0) return ''
  const describe = (item: PatchPlanItem): string => {
    switch (item.kind) {
      case 'missing-variable':
        return en
          ? `Restore the draft variable ${item.detail} verbatim (renaming counts as losing it).`
          : `原样恢复草稿变量 ${item.detail}（改名即丢失）。`
      case 'goal':
        return en
          ? `Cover the dropped requirement: ${item.detail}.`
          : `补上被丢掉的要求：${item.detail}。`
      case 'structure':
        return item.detail
      case 'shape':
        return item.detail
      case 'meta-content':
        return en
          ? 'Remove methodology/meta commentary; output only the executable prompt.'
          : '删掉方法论/元内容附录，只输出可执行的提示词本身。'
    }
  }
  const lines = items.map((item, index) => `${index + 1}. ${describe(item)}`)
  return en
    ? `The previous draft needs only these repairs — apply them and keep everything else unchanged; do not rewrite from scratch:\n${lines.join('\n')}`
    : `上一稿只需做以下修补——逐条修好，其余部分保持不变，不要推倒重写：\n${lines.join('\n')}`
}
