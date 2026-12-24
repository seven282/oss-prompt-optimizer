# Evaluation A/B comparison

[简体中文](eval-ab.md) | English

## Entry points

- Real paired run: `/optimize-eval ab [label] [--all] [--variant local:on|off|hybrid|select:N]`
  runs control A (isolation defaults: local template off, one candidate)
  and variant B sequentially, labelled `<label>-a` / `<label>-b`. This is
  two real evaluations — roughly twice the model calls of one `run`. The
  core subset runs by default; `--all` runs every case.
- Offline pairing: `/optimize-eval ab-compare <labelA> <labelB>` compares
  two recorded runs at zero model calls. Labels come from
  `/optimize-eval list`.

## Fingerprints and comparability

Every run records a configuration fingerprint (style, temperature,
template/example hashes, local template, selection, rubric weights,
golden-set version and case hash). In an A/B, differing fingerprints are
expected — the variant is a configuration change — and both are printed
for audit. These cases are inconclusive (no verdict): different case
sets, either side's judge complete rate below 95%, or a missing aggregate
on either side.

## Gate

The verdict compares B against A within `evalRegressionTolerance`:
beyond it, `b-better` / `b-worse`; inside it, `tie`. The non-inferiority
gate `GATE:PASS` requires B no worse than A (within tolerance) and at or
above `evalThreshold`; `b-worse` or below threshold is `GATE:FAIL`. The
last line is machine-readable:
`EVAL_AB|A:..|B:..|DELTA:..|VERDICT:..|GATE:..|WINS:..`, so scripts and
CI can branch on it. Paired wins/losses/ties compare the same case ids.

## Cost and privacy

Each side of `ab` follows the same isolation as `run`: no cache, episode,
stats or event writes; only scores, lengths and judge rationale are
stored, never instruction text. Estimate cost first: 8 core cases are
about 16 optimizations plus judge calls (judge on); `--all` scales to the
full set.

## Judge anchors, fault tolerance and pairwise (P-D)

Every rubric dimension carries 5/3/1 score anchors in the judge prompt
(4 and 2 are in-between grades), and the anchor text enters the
configuration fingerprint: changing anchors changes the measure, so old
baselines stop being comparable. The judge answer budget is 4096 tokens
(reasoning models think before they score; a small budget truncates the
trailing dimensions). An incomplete or truncated report retries once
(missing dimensions named, budget doubled after truncation); only a
still-incomplete retry counts against the complete rate. Parser
tolerance recovers only scores the model actually gave: Chinese
dimension names, `4分`, `4/5`, bold labels and wrapped reasons parse;
non-integers such as `3.5` are still rejected, never guessed.

Selection can switch to `selectMode: 'pairwise'` (default `pointwise`):
each challenger faces the baseline in both presentation orders and is
adopted only when both orders name it; multiple winners then face off
king-of-the-hill. When absolute scores compress at the top of the scale,
a forced choice is sharper than a score gap, and both-orders agreement
turns position bias into visible disagreement instead of a wrong pick.
Cost is at most `2·(selectCandidates−1)` judge calls.

Listwise ranking (all candidates in one call) is **not offered**: with
at most 5 candidates, the one saved call buys unmitigated position bias
(the standard mitigation — permute and re-run — costs what pairwise
costs), and one truncation or parse failure loses every comparison at
once, where pairwise loses only one match.
