#!/usr/bin/env node
/**
 * Zero-dependency format check (`pnpm check:format`).
 *
 * This repo deliberately has no linter (AGENTS.md: do not introduce one;
 * the client half's static check is tsconfig.client.json). This script is
 * not a linter: it checks only the three mechanical properties that make
 * diffs noisy and Windows checkouts diverge, over every tracked text file:
 *
 *   1. no trailing whitespace;
 *   2. file ends with exactly one final newline (no missing, no blank tail);
 *   3. no tab indentation (the tree is space-indented; a tab-indented block
 *      renders at a different width in every editor and in GitHub diffs).
 *
 * Excluded, with reasons: `lib/` and `pnpm-lock.yaml` are generated
 * (tsc emits trailing spaces on wrapped lines; both are drift/lockfile
 * checked by other gates, and hand-fixing generated output is churn).
 * Binary files (NUL byte) are skipped. Line endings are already pinned to
 * LF by .gitattributes (`* text=auto eol=lf`); a CRLF in the tree is
 * reported here too because it means the pin was bypassed.
 *
 * Measured before introduction (2026-12-23): 4 trailing-whitespace lines,
 * all in generated lib/; 1 missing final newline (src/meta.ts, fixed);
 * 0 tab indentation; 0 CRLF. So the check covers the whole tree, not only
 * new files.
 *
 * Usage: node scripts/check-format.mjs [--json <path>]
 */

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const jsonFlag = argv.indexOf('--json')
const jsonPath = jsonFlag === -1 ? null : (argv[jsonFlag + 1] ?? null)

const EXCLUDED = [/^lib\//, /^pnpm-lock\.yaml$/]

const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((rel) => !EXCLUDED.some((re) => re.test(rel)))

const issues = []
let checked = 0
for (const rel of tracked) {
  const data = readFileSync(join(root, rel))
  if (data.includes(0)) continue
  checked += 1
  const text = data.toString('utf8')
  if (text.includes('\r\n')) issues.push({ file: rel, message: 'CRLF line endings (tree is LF-pinned by .gitattributes)' })
  if (text.length > 0 && !text.endsWith('\n')) issues.push({ file: rel, message: 'missing final newline' })
  if (text.endsWith('\n\n')) issues.push({ file: rel, message: 'blank line(s) at end of file' })
  text.split('\n').forEach((line, i) => {
    if (/[ \t]$/.test(line) && line.trim() !== '') issues.push({ file: rel, message: `line ${i + 1}: trailing whitespace` })
    else if (/^[ \t]+$/.test(line)) issues.push({ file: rel, message: `line ${i + 1}: whitespace-only line` })
    if (/^\t/.test(line) || /^ +\t/.test(line)) issues.push({ file: rel, message: `line ${i + 1}: tab indentation` })
  })
}

if (issues.length === 0) {
  console.log(`check-format: PASS — ${checked} tracked text file(s), no trailing whitespace / tab indent / final-newline issues`)
} else {
  console.error(`check-format: FAIL (${issues.length})\n${issues.map((i) => `  ${i.file}: ${i.message}`).join('\n')}`)
}
if (jsonPath) writeFileSync(jsonPath, `${JSON.stringify({ pass: issues.length === 0, checked, issues }, null, 2)}\n`)
process.exitCode = issues.length === 0 ? 0 : 1
