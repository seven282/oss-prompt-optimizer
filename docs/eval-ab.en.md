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
