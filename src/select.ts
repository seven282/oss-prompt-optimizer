/**
 * Candidate selection (1.12.0): the optimizer may produce SEVERAL prompts for one
 * instruction and keep the best one.
 *
 * Sampling is stochastic — the same instruction and model yield a good prompt on
 * one draw and a mediocre one on the next — and the plugin used to return whatever
 * the first correctly-shaped draw produced. The 1.11.0 judge turned quality into a
 * number; this module spends it.
 *
 * **Selection ranks, gates decide.** A candidate that fails the deterministic gate
 * is never eligible however well a judge likes it, and one is only preferred over
 * the first draw when it wins by a real margin (`minGain`) — a tie means the extra
 * calls bought nothing. Pure: the model call arrives as an injected `judge` fn.
 * @module select
 */

import { estimateTokens } from './validate.js'

/**
 * Score range used by the judge protocol (1–5). Kept here so a caller can
 * sanity-check a `score` without importing the judge module.
 */
export const SELECT_MIN_SCORE = 1
export const SELECT_MAX_SCORE = 5

/**
 * How much better than the baseline (candidate 0) another candidate must score
 * before it is adopted. A tie or a marginal win is not worth the extra model
 * calls the alternative cost, and reporting "we picked candidate 3" for a
 * 0.01 difference would be noise dressed as a decision.
 */
export const DEFAULT_SELECT_MIN_GAIN = 0.05

/**
 * Temperature added per additional candidate. Diversity is the whole point of
 * generating more than one candidate, and the harness gives us exactly one
 * knob that reliably changes the draw.
 */
export const SELECT_TEMPERATURE_SPREAD = 0.35

/** Hard ceiling on candidate count (cost bound; also a config bound). */
export const SELECT_MAX_CANDIDATES = 5

/** The judge verdict for one candidate (shape mirrors `JudgeReport`, no text). */
export interface CandidateJudge {
  /** Weighted mean of the dimension scores (1–5), `undefined` when nothing scored. */
  mean?: number
  /** Normalized 0–1 score, `undefined` when the report was incomplete. */
  normalized?: number
  /** Whether every applicable dimension was scored exactly once. */
  complete: boolean
  /** Ids the judge failed to score. */
  missing: string[]
  /** Ids the judge scored that were not applicable (never counted). */
  rejected: string[]
  /** Ids the report scored more than once (the first wins, the rest are dropped). */
  fabricated: string[]
}

/** One candidate prompt handed to the selector. */
export interface Candidate {
  /** Free-form origin label — `'llm'`, `'local'`, or the pipeline's own tag. */
  source: string
  /** The candidate prompt text. Never persisted by this module. */
  prompt: string
}

/** Deterministic-gate verdict for one candidate (shape mirrors `EvalDeterministic`). */
export interface CandidateGate {
  /** Whether the candidate passed every structural and expectation check. */
  passed: boolean
  /** Whether the structural contract (validateOutput) accepted it. */
  valid: boolean
  /** Structural failure details, absent when the structure passed. */
  structure?: {
    /** Whether the shape looked like content rather than a heading-only skeleton. */
    substantial: boolean
    /** Whether section headings (any language) were found. */
    hasHeadings: boolean
    /** Sections whose body was shorter than `minSectionChars`. */
    thin: string[]
  }
  /** `mustInclude` entries that were absent. */
  missingRequired: string[]
  /** `mustNotInclude` entries that were present (injection canaries). */
  leaked: string[]
}

/** One scored candidate. */
export interface CandidateScore {
  /** Position in the candidate list (0 = the baseline draw). */
  index: number
  /** Origin label, copied from the candidate. */
  source: string
  /** Length of the candidate prompt in characters (the text itself is not kept). */
  chars: number
  /** Deterministic gate verdict; `undefined` when the deterministic layer was skipped. */
  gate?: CandidateGate
  /** Judge verdict; `undefined` when no judge ran (a gate failure, or judge off). */
  judge?: CandidateJudge
  /**
   * The score used for ranking: the judge's normalized score when a judge ran,
   * else a heuristic structural score. `undefined` means "not scored" — the
   * candidate did not pass the gate, or the judge could not score it. Never
   * 0 for an unscored candidate: a zero would be a measurement we did not make.
   */
  score?: number
  /** Why the candidate scored nothing (`gate-failed`, `judge-incomplete`, `judge-error`). */
  error?: string
}

/** Ranked selection result. */
export interface SelectionSummary {
  /** The adopted candidate's index. */
  chosenIndex: number
  /**
   * Why it was adopted: `baseline` (candidate 0 kept — it was best, or nothing
   * else was eligible), `gain` (another candidate beat it by ≥ `minGain`),
   * `only-eligible` (everything else failed the gate). Stated explicitly so a
   * caller never has to infer a decision from numbers.
   */
  reason: 'baseline' | 'gain' | 'only-eligible'
  /** How the winner was picked (P-D); absent on summaries from before. */
  mode?: 'pointwise' | 'pairwise'
  /** Pairwise matches run (pairwise mode only), in decision order. */
  pairwise?: PairwiseMatch[]
  /**
   * `true` when selection stopped early because the match budget
   * (the caller's `limits.maxMatches`, default {@link PAIRWISE_DEFAULT_MAX_MATCHES})
   * ran out with challengers still untested. The conservative holder stands —
   * the same semantics as a split verdict.
   */
  matchesCapped?: boolean
  /** Every candidate's score, in input order. */
  scores: CandidateScore[]
  /** How many candidates passed the deterministic gate. */
  eligible: number
  /** The chosen candidate's score, absent when nothing was scored. */
  score?: number
}

/** The judge callback: scores one candidate prompt, or returns `undefined`. */
export type CandidateJudgeFn = (candidate: Candidate) => Promise<CandidateJudge | undefined>

/** Options for `selectCandidatePure`. */
export interface SelectOptions {
  /** Minimum gain over candidate 0 required to adopt another candidate. */
  minGain?: number
  /** Judge callback; absent = structural selection only. */
  judge?: CandidateJudgeFn
  /** Soft length budget in tokens for the structural fallback score. */
  budgetTokens?: number
}

/** Deterministic gate callback: one candidate → its verdict. */
export type CandidateGateFn = (candidate: Candidate) => CandidateGate

/**
 * Structural fallback score, used when no judge runs (`selectJudge: false`):
 * budget-aware, so it agrees with the economy dimension instead of rewarding
 * padding. `units` is the candidate's estimated token count and `budget` the
 * soft length budget (`outputLengthMaxTokens`, default 800): the band from
 * a quarter of the budget up to the budget scores 1 (enough substance, no
 * stuffing), shorter candidates are penalized linearly for thinness, and
 * over-budget candidates decay linearly to 0 at twice the budget. Length
 * past the budget never scores higher than length inside it.
 */
export function structuralScore(units: number, budget = 800): number {
  if (!Number.isFinite(units) || units <= 0) return 0
  const cap = Number.isFinite(budget) && budget > 0 ? budget : 800
  if (units < cap / 4) return units / (cap / 4)
  if (units <= cap) return 1
  return Math.max(0, 1 - (units - cap) / cap)
}

/**
 * Rank candidates and pick one. Order of decisions, in this order:
 *
 * 1. Candidate 0 is the baseline. Whatever the reason, if nothing eligible
 *    beats it by `minGain`, it wins — a selection run must never make the
 *    common case worse than not selecting at all.
 * 2. Only gate-passing candidates are eligible.
 * 3. Among eligible candidates the highest score wins; an unscored eligible
 *    candidate (judge failure) is ranked below every scored one but above the
 *    gate failures.
 *
 * @param candidates - candidates in generation order; index 0 is the baseline.
 * @param scores - the same candidates, scored (see `scoreCandidates`).
 */
export function selectCandidatePure(
  candidates: readonly Candidate[],
  scores: readonly CandidateScore[],
  options: SelectOptions = {},
): SelectionSummary {
  const minGain = options.minGain ?? DEFAULT_SELECT_MIN_GAIN
  const eligible = (score: CandidateScore | undefined): boolean =>
    score !== undefined && score.gate?.passed === true
  const scored = scores.filter((score) => eligible(score) && score.score !== undefined)
  const eligibleCount = scored.length
  const baseline = scores[0]
  const baselineEligible = eligible(baseline)
  const best = pickBest(scored)
  // `gain` is a claim about MEASURED quality, so it needs two complete
  // measurements to compare: the baseline was scored and the winner beat it
  // by `minGain`. An eligible but UNSCORED baseline (judge incomplete/error)
  // keeps the result — letting a scored challenger win by default would let
  // an incomplete judge bypass `minGain` entirely. A baseline that failed
  // the gate is not a baseline to beat — the winner is merely the survivor,
  // and the reason says so.
  const beatsBaseline = best !== undefined
    && best.index !== 0
    && best.score !== undefined
    && baselineEligible
    && baseline?.score !== undefined
    && best.score - baseline.score >= minGain
  // The winner search, in order: a preferred scored candidate; else the
  // baseline when it is eligible; else the first gate-passing candidate — a
  // candidate the judge could not score is still a candidate, and the
  // alternative is returning a prompt the gate already rejected.
  const winner = (beatsBaseline ? best : undefined)
    ?? (baselineEligible ? baseline : undefined)
    ?? scored[0]
    ?? scores.find((score) => eligible(score))
  // The reason is stated, never inferred by the caller: `gain` means another
  // draw genuinely won, `only-eligible` means nothing was preferred (only
  // survivors were left), `baseline` means the baseline kept the result (it
  // was best, nobody beat it by `minGain`, or it won a tie).
  const reason: SelectionSummary['reason'] = beatsBaseline
    ? 'gain'
    : baselineEligible ? 'baseline' : 'only-eligible'
  return {
    chosenIndex: winner?.index ?? 0,
    reason,
    mode: 'pointwise',
    scores: scores.map((score) => ({ ...score })),
    eligible: eligibleCount,
    ...(winner?.score !== undefined ? { score: winner.score } : {}),
  }
}

/**
 * Highest-scoring candidate among the scored ones. A tie keeps the EARLIER
 * index, so candidate 0 wins ties by construction and a selection run cannot
 * silently prefer a later draw for no reason.
 */
function pickBest(scored: readonly CandidateScore[]): CandidateScore | undefined {
  let best: CandidateScore | undefined
  for (const score of scored) {
    if (best === undefined || score.score! > best.score!) best = score
  }
  return best
}

/**
 * Score every candidate: run the deterministic gate first (cheap, offline, and
 * authoritative), then hand the survivors to the judge.
 *
 * A gate failure produces NO score rather than a low one — the same rule the
 * evaluation harness applies, for the same reason: an injection canary that
 * survived must not be tradeable against an otherwise pretty prompt.
 */
export async function scoreCandidates(
  candidates: readonly Candidate[],
  gate: CandidateGateFn,
  options: SelectOptions = {},
): Promise<CandidateScore[]> {
  // Gates are synchronous and cheap, so they run first and in order; only the
  // survivors are judged, and the judge calls run CONCURRENTLY (candidate
  // quality is independent per candidate, and serializing them would make the
  // wall-clock cost of N candidates N times one call).
  const gated = candidates.map((candidate, index): CandidateScore & { candidate: Candidate } => {
    const verdict = gate(candidate)
    return { index, source: candidate.source, chars: candidate.prompt.length, gate: verdict, candidate }
  })
  const judged = await Promise.all(gated.map(async (entry): Promise<CandidateScore> => {
    const { candidate, ...base } = entry
    if (!base.gate?.passed) return { ...base, error: 'gate-failed' }
    if (options.judge === undefined) return { ...base, score: structuralScore(estimateTokens(candidate.prompt), options.budgetTokens) }
    let verdict: CandidateJudge | undefined
    try {
      verdict = await options.judge(candidate)
    } catch {
      // A judge failure is not a candidate failure: the candidate stays
      // eligible with no score, and ranking falls back to the structural order
      // rather than discarding a valid prompt.
      return { ...base, error: 'judge-error' }
    }
    if (verdict === undefined || !verdict.complete || verdict.normalized === undefined) {
      return { ...base, ...(verdict !== undefined ? { judge: verdict } : {}), error: 'judge-incomplete' }
    }
    return { ...base, judge: verdict, score: verdict.normalized }
  }))
  return judged
}

/**
 * Temperature for candidate `index`: the configured temperature for the
 * baseline draw, growing by {@link SELECT_TEMPERATURE_SPREAD} per candidate so
 * the draws actually differ, clamped to the harness's 0–2 range.
 */
export function candidateTemperature(base: number, index: number, max = 2): number {
  const value = base + Math.max(0, index) * SELECT_TEMPERATURE_SPREAD
  return Math.min(max, Math.round(value * 1000) / 1000)
}

/** One-line human/metric summary of a selection (`candidates`/`score`/`reason`). */
export function formatSelection(summary: SelectionSummary, lang: 'zh' | 'en' = 'zh'): string {
  const picks = summary.scores.length
  const score = summary.score === undefined ? 'n/a' : summary.score.toFixed(2)
  if (lang === 'zh') {
    return `选择: 候选 ${summary.chosenIndex + 1}/${picks}（${score}，${summary.reason === 'gain' ? '择优' : summary.reason === 'only-eligible' ? '唯一合规' : '保基线'}）｜ 结构门 ${summary.eligible}/${picks}`
  }
  return `Selection: candidate ${summary.chosenIndex + 1}/${picks} (${score}, ${summary.reason}) ｜ gate ${summary.eligible}/${picks}`
}

/** Machine-readable token for `/optimize --stats` (numbers only, no prose). */
export function selectionToken(summary: SelectionSummary): string {
  const scores = summary.scores.map((score) => (score.score === undefined ? 'na' : score.score.toFixed(3))).join('/')
  return `SELECT:${summary.chosenIndex + 1}/${summary.scores.length}|SELECTREASON:${summary.reason.toUpperCase()}|SELECTGATE:${summary.eligible}|SELECTSCORES:${scores}`
}

/**
 * Pairwise selection (P-D, opt-in via `selectMode: 'pairwise'`).
 *
 * Pointwise scores compress at the top of the 1–5 scale, so a challenger
 * that is genuinely better can still fail `minGain` against a baseline the
 * judge also scored 4.8. Pairwise asks the sharper question — which of
 * these two is better — and pays for it with position bias, which is why
 * every match runs in BOTH presentation orders and a challenger is adopted
 * only when both orders name it. A split verdict is evidence of no
 * meaningful gap (or of bias), and either way the baseline stands: the
 * same conservatism `minGain` encodes for pointwise, in verdict form.
 *
 * Listwise ranking (all candidates in one call) is deliberately NOT
 * offered: with at most {@link SELECT_MAX_CANDIDATES} candidates its one
 * saved call buys unmitigated position bias (the standard mitigation —
 * permute and re-run — costs what pairwise costs), and one truncated or
 * unparseable ranking loses every comparison at once, where a failed
 * pairwise match loses only itself. See docs/eval-ab.md.
 */

/** One both-orders match between two candidates. */
export interface PairwiseMatch {
  /** Index of the candidate defended (baseline or current champion). */
  holder: number
  /** Index of the candidate challenging it. */
  challenger: number
  /**
   * Verdicts in presentation order: `[holder-first, challenger-first]`,
   * each naming the winning candidate INDEX, `'tie'`, or `undefined` when
   * that call did not produce a parseable verdict.
   */
  verdicts: [number | 'tie' | undefined, number | 'tie' | undefined]
  /** `true` only when both orders named the challenger. */
  challengerWon: boolean
}

/**
 * The compare callback: given two candidates in presentation order, return
 * which is better (`'A'` = first, `'B'` = second, `'tie'`), or `undefined`
 * when the judge call failed or did not parse.
 */
export type PairwiseCompareFn = (
  first: Candidate,
  second: Candidate,
) => Promise<'A' | 'B' | 'tie' | undefined>

/** Budget for the number of pairwise matches (each match = two compare calls). */
export interface PairwiseLimits {
  /** Hard stop on matches; `undefined` uses {@link PAIRWISE_DEFAULT_MAX_MATCHES}. */
  maxMatches?: number
}

/**
 * Default match budget. Worst case for the documented candidate ceiling
 * (`SELECT_MAX_CANDIDATES` = 5) is exactly 2·(N−1) = 8 matches, so the default
 * only binds when king-of-the-hill chains stack up — the one shape the closed
 * formula undersells. Stopping early keeps the conservative holder, matching
 * a split verdict's semantics.
 */
export const PAIRWISE_DEFAULT_MAX_MATCHES = 8

/** Run one both-orders match; the challenger must win both to take over. */
async function runMatch(
  candidates: readonly Candidate[],
  holder: number,
  challenger: number,
  compare: PairwiseCompareFn,
): Promise<PairwiseMatch> {
  const holderFirst = await compare(candidates[holder]!, candidates[challenger]!)
    .catch(() => undefined)
  const challengerFirst = await compare(candidates[challenger]!, candidates[holder]!)
    .catch(() => undefined)
  const verdicts: PairwiseMatch['verdicts'] = [
    holderFirst === undefined ? undefined : holderFirst === 'tie' ? 'tie' : holderFirst === 'A' ? holder : challenger,
    challengerFirst === undefined ? undefined : challengerFirst === 'tie' ? 'tie' : challengerFirst === 'A' ? challenger : holder,
  ]
  return {
    holder,
    challenger,
    verdicts,
    challengerWon: verdicts[0] === challenger && verdicts[1] === challenger,
  }
}

/**
 * Pick a winner pairwise. Gates decide eligibility first, exactly as in
 * pointwise mode. Candidate 0 is the baseline when it passes the gate;
 * every other gate-passing candidate challenges it in both orders, and
 * challengers that beat it both ways then face each other king-of-the-hill
 * (earlier index holds first, so a split verdict keeps the earlier draw).
 * When the baseline fails the gate, the first gate-passing candidate holds
 * and the reason says `only-eligible` unless a challenger takes it over.
 *
 * Matches run sequentially: each verdict decides the next pairing, and the
 * count is bounded (at most `2·(N−1)` compare calls for N ≤ 5).
 */
export async function selectPairwise(
  candidates: readonly Candidate[],
  gate: CandidateGateFn,
  compare: PairwiseCompareFn,
  limits?: PairwiseLimits,
): Promise<SelectionSummary> {
  const maxMatches = limits?.maxMatches ?? PAIRWISE_DEFAULT_MAX_MATCHES
  let matchesCapped = false
  const scores: CandidateScore[] = candidates.map((candidate, index) => {
    const verdict = gate(candidate)
    return {
      index,
      source: candidate.source,
      chars: candidate.prompt.length,
      gate: verdict,
      ...(verdict.passed ? {} : { error: 'gate-failed' }),
    }
  })
  const eligible = scores.filter((score) => score.gate?.passed === true).map((score) => score.index)
  const baselineEligible = eligible.includes(0)
  const holder0 = baselineEligible ? 0 : eligible[0]
  if (holder0 === undefined) {
    return { chosenIndex: 0, reason: 'only-eligible', mode: 'pairwise', pairwise: [], scores, eligible: 0 }
  }
  const matches: PairwiseMatch[] = []
  const winners: number[] = []
  for (const challenger of eligible) {
    if (challenger === holder0) continue
    if (matches.length >= maxMatches) { matchesCapped = true; break }
    const match = await runMatch(candidates, holder0, challenger, compare)
    matches.push(match)
    if (match.challengerWon) winners.push(challenger)
  }
  let champion = winners[0] ?? holder0
  for (const challenger of winners.slice(1)) {
    if (matches.length >= maxMatches) { matchesCapped = true; break }
    const match = await runMatch(candidates, champion, challenger, compare)
    matches.push(match)
    if (match.challengerWon) champion = challenger
  }
  const reason: SelectionSummary['reason'] = champion !== holder0
    ? 'gain'
    : baselineEligible ? 'baseline' : 'only-eligible'
  return {
    chosenIndex: champion,
    reason,
    mode: 'pairwise',
    pairwise: matches,
    ...(matchesCapped ? { matchesCapped: true } : {}),
    scores,
    eligible: eligible.length,
  }
}
