#!/usr/bin/env node
/**
 * Dist-tag watch — compare the npm dist-tags of `@deepseek-ai/dsh` against
 * the plugin's declared `engines.dsh` range and fail when the `latest` host
 * is no longer covered. This is the P2 answer to the recurring "the newest
 * harness rejects the plugin" surprise: the manifest range enumerates 0.x
 * prerelease tuples with `||` (semver prereleases only match a comparator
 * carrying the same [major.minor.patch]), so a new host release is always
 * out of range until someone adds a tuple — and only an out-of-band check
 * can notice that. CI boots the *claimed* hosts (compat-matrix); this boots
 * nothing and just watches the registry.
 *
 * Exit 0 = every dist-tag we care about is covered; exit 1 = a dist-tag
 * (currently `latest`) fell outside the declared range. `next` / `alpha` are
 * reported informationally but never fail the run: pre-releases channels are
 * explicitly not support targets.
 *
 * Usage: node scripts/check-dist-tags.mjs [--json <path>]  (needs network)
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const jsonPath = argv.includes('--json') ? argv[argv.indexOf('--json') + 1] : ''

const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const range = manifest.engines?.dsh ?? manifest.dsh?.compatibility?.dsh ?? ''
if (!range) {
  console.error('check-dist-tags: manifest declares no dsh range')
  process.exit(2)
}

/**
 * Same-tuple coverage test, mirroring tests/manifest-contract.test.ts:
 * a `^X.Y.Z-rc.N` clause can only ever match prereleases of X.Y.Z, so a
 * version is covered iff some clause strips its comparator and starts with
 * the version's [major.minor.patch].
 */
function coveredByTuple(version, declaredRange) {
  const clauses = declaredRange.split('||').map((c) => c.trim()).filter(Boolean)
  const tuple = version.replace(/-.*$/, '')
  return clauses.some((clause) => clause.replace(/^[\^~>=< ]+/, '').startsWith(tuple))
}

const res = await fetch('https://registry.npmjs.org/@deepseek-ai/dsh',
  { headers: { accept: 'application/vnd.npm.install-v1+json' } })
if (!res.ok) {
  console.error(`check-dist-tags: registry query failed (HTTP ${res.status})`)
  process.exit(2)
}
const meta = await res.json()
const tags = meta['dist-tags'] ?? {}

const GATE_TAGS = ['latest']
const rows = []
let failed = false
for (const [tag, version] of Object.entries(tags)) {
  const covered = coveredByTuple(version, range)
  const gated = GATE_TAGS.includes(tag)
  if (gated && !covered) failed = true
  rows.push({ tag, version, covered, gated })
}

const summary = { checkedAt: new Date().toISOString(), range, tags: rows, verdict: failed ? 'STALE' : 'FRESH' }
const lines = rows.map(({ tag, version, covered, gated }) =>
  `  ${tag.padEnd(6)} ${version.padEnd(16)} ${covered ? 'covered' : 'NOT covered'}${gated ? ' (gates this check)' : ''}`)
const banner = failed
  ? `check-dist-tags: STALE — the manifest range does not cover a gated dist-tag of @deepseek-ai/dsh.\n${lines.join('\n')}\n  range: ${range}\n  → add a tuple to engines.dsh / dsh.compatibility.dsh, run E3 against that host, record a dshReleases verdict.`
  : `check-dist-tags: fresh — all gated dist-tags of @deepseek-ai/dsh are covered.\n${lines.join('\n')}\n  range: ${range}`
console.log(banner)

if (process.env.GITHUB_STEP_SUMMARY) {
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, banner + '\n')
}
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(summary, null, 2) + '\n')
process.exit(failed ? 1 : 0)
