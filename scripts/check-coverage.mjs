#!/usr/bin/env node
/**
 * Coverage floors that vitest thresholds cannot express — run by
 * `pnpm test:coverage` right after `vitest run --coverage`.
 *
 * The denominator is explicit: `src/` TypeScript + `client/client.js`
 * (vitest.config.ts `include`). The two halves are NOT held to one number:
 *
 *   - `src/` aggregate: statements/branches/functions/lines all >= 95
 *     (also declared as the `src/**` glob threshold in vitest.config.ts;
 *     re-checked here so this script alone tells the whole story).
 *   - `src/` per file: floors below. An aggregate-only gate lets one file
 *     rot to 0% while neighbours carry it — that is exactly how the two
 *     barrel files (`src/index.ts`, `src/compat/index.ts`) sat at 0%.
 *     Floors are ratchets set under the measured per-file minimums
 *     (2026-12-23: S 94.55 persistence, B 84.38 preference, F 87.50
 *     preference, L 95.74 persistence) — raise them as files improve,
 *     never lower them to make a run pass.
 *   - `client/client.js`: its own ratchet, NOT 95. Measured 2026-12-23 at
 *     S 58.85 / B 48.25 / F 62.50 / L 58.11 once the client-apply suite
 *     loads it through `vm.Script` with a real filename (before that, V8
 *     attributed nothing and it read 0%). The uncovered bulk is settings-
 *     page rendering paths a fake host cannot drive to 95 without a real
 *     browser; the floor is the measured value rounded down, so any
 *     regression below today's level fails. Blending it into the global
 *     number instead would either break the src 95 gate or force lowering
 *     it — neither is acceptable, so the halves stay separate and labelled.
 *
 * Also writes `coverage/uncovered.md`: every file under 100% lines with its
 * uncovered line ranges. CI appends it to the job summary (always()).
 *
 * Usage: node scripts/check-coverage.mjs [coverage-final.json]
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const reportPath = process.argv[2] ? resolve(process.argv[2]) : join(root, 'coverage', 'coverage-final.json')

const SRC_AGGREGATE = { statements: 95, branches: 95, functions: 95, lines: 95 }
const SRC_PER_FILE = { statements: 90, branches: 80, functions: 85, lines: 95 }
const CLIENT_FLOOR = { statements: 66, branches: 53, functions: 63, lines: 67 }

if (!existsSync(reportPath)) {
  console.error(`check-coverage: ${relative(root, reportPath)} missing — run vitest --coverage first`)
  process.exit(1)
}

const pct = (covered, total) => (total === 0 ? 100 : (covered / total) * 100)

function measure(entry) {
  const statements = Object.values(entry.s)
  const functions = Object.values(entry.f)
  const branches = Object.values(entry.b).flat()
  const lineHits = new Map()
  for (const [id, loc] of Object.entries(entry.statementMap)) {
    const line = loc.start.line
    lineHits.set(line, Math.max(lineHits.get(line) ?? 0, entry.s[id]))
  }
  const lines = [...lineHits.values()]
  const count = (xs) => ({ covered: xs.filter((x) => x > 0).length, total: xs.length })
  return {
    statements: count(statements),
    branches: count(branches),
    functions: count(functions),
    lines: count(lines),
    uncoveredLines: [...lineHits.entries()].filter(([, hits]) => hits === 0).map(([line]) => line).sort((a, b) => a - b),
  }
}

function ranges(sorted) {
  const out = []
  for (const line of sorted) {
    const last = out[out.length - 1]
    if (last && line === last[1] + 1) last[1] = line
    else out.push([line, line])
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ')
}

const raw = JSON.parse(readFileSync(reportPath, 'utf8'))
const files = Object.entries(raw).map(([path, entry]) => ({
  rel: relative(root, path).split('\\').join('/'),
  ...measure(entry),
}))
const srcFiles = files.filter((f) => f.rel.startsWith('src/'))
const clientFiles = files.filter((f) => f.rel.startsWith('client/'))

const failures = []
const check = (label, metrics, floors) => {
  for (const dim of Object.keys(floors)) {
    const value = pct(metrics[dim].covered, metrics[dim].total)
    if (value < floors[dim]) failures.push(`${label}: ${dim} ${value.toFixed(2)}% < floor ${floors[dim]}%`)
  }
}

const aggregate = {}
for (const dim of Object.keys(SRC_AGGREGATE)) {
  aggregate[dim] = {
    covered: srcFiles.reduce((sum, f) => sum + f[dim].covered, 0),
    total: srcFiles.reduce((sum, f) => sum + f[dim].total, 0),
  }
}
check('src/ aggregate', aggregate, SRC_AGGREGATE)
for (const file of srcFiles) check(file.rel, file, SRC_PER_FILE)
if (clientFiles.length === 0) {
  failures.push('client/client.js absent from coverage report — denominator shrank, refusing to pass')
}
for (const file of clientFiles) check(`${file.rel} (client ratchet)`, file, CLIENT_FLOOR)

const fmt = (m) => Object.keys(SRC_AGGREGATE).map((d) => `${d} ${pct(m[d].covered, m[d].total).toFixed(2)}%`).join(' / ')
console.log(`coverage src/ aggregate: ${fmt(aggregate)} (floor 95 each)`)
for (const file of clientFiles) console.log(`coverage ${file.rel}: ${fmt(file)} (client ratchet S${CLIENT_FLOOR.statements}/B${CLIENT_FLOOR.branches}/F${CLIENT_FLOOR.functions}/L${CLIENT_FLOOR.lines})`)
console.log(`coverage per-file floors (src/): S${SRC_PER_FILE.statements}/B${SRC_PER_FILE.branches}/F${SRC_PER_FILE.functions}/L${SRC_PER_FILE.lines} across ${srcFiles.length} files`)

const under = files.filter((f) => f.uncoveredLines.length > 0)
const summary = [
  '## Coverage — uncovered lines',
  '',
  `Denominator: \`src/\` TypeScript (aggregate floor 95 x4, per-file floors S${SRC_PER_FILE.statements}/B${SRC_PER_FILE.branches}/F${SRC_PER_FILE.functions}/L${SRC_PER_FILE.lines})`,
  `+ \`client/client.js\` (separate ratchet S${CLIENT_FLOOR.statements}/B${CLIENT_FLOOR.branches}/F${CLIENT_FLOOR.functions}/L${CLIENT_FLOOR.lines}, not blended into the 95).`,
  '',
  `src/ aggregate: ${fmt(aggregate)}`,
  ...clientFiles.map((f) => `${f.rel}: ${fmt(f)}`),
  '',
  under.length === 0 ? 'Every file at 100% lines.' : '| File | Lines % | Uncovered lines |',
  ...(under.length === 0 ? [] : ['|---|---|---|', ...under.map((f) => `| \`${f.rel}\` | ${pct(f.lines.covered, f.lines.total).toFixed(2)} | ${ranges(f.uncoveredLines)} |`)]),
  '',
].join('\n')
writeFileSync(join(dirname(reportPath), 'uncovered.md'), summary)
console.log(`coverage uncovered list: ${relative(root, join(dirname(reportPath), 'uncovered.md'))} (${under.length} file(s) under 100% lines)`)

if (failures.length > 0) {
  console.error(`check-coverage: FAIL\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log('check-coverage: PASS')
