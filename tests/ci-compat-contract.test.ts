import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * CI contract test — the workflow facts that must not drift from the
 * manifest or from each other, checked at the source level so a drift fails
 * in `pnpm test` instead of surfacing as a red (or silently green) CI run.
 *
 * The load-bearing one is the compat matrix: `dsh.compatibility.dshReleases`
 * in package.json is the single source of truth for claimed host releases,
 * but a workflow matrix cannot read the manifest before checkout, so ci.yml
 * repeats the list. This test is the seam that keeps the copy honest —
 * adding a release to the manifest without a CI leg (or a leg without a
 * manifest verdict) fails here. The same goes for each leg's Node version,
 * which follows that host's declared `engines.node`.
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')
const dependabot = readFileSync(join(root, '.github/dependabot.yml'), 'utf8')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  dsh?: { compatibility?: { dshReleases?: Record<string, string> } }
}

interface CompatLeg {
  dsh: string
  node: number
}

/** The two `fromJSON(...)` leg lists in the compat matrix, PR list first. */
function compatLegs(): { pullRequest: CompatLeg[]; full: CompatLeg[] } {
  const lists = [...ci.matchAll(/fromJSON\('(\[.*?\])'\)/g)].map(
    (match) => JSON.parse(match[1]!) as CompatLeg[],
  )
  expect(lists).toHaveLength(2)
  return { pullRequest: lists[0]!, full: lists[1]! }
}

describe('compat-matrix contract', () => {
  it('boots every dshReleases verdict on main/dispatch, newest only on PRs', () => {
    const claimed = Object.keys(manifest.dsh?.compatibility?.dshReleases ?? {})
    expect(claimed.length).toBeGreaterThan(0)
    const { pullRequest, full } = compatLegs()
    // Same set, same order: the manifest order is release order.
    expect(full.map((leg) => leg.dsh)).toEqual(claimed)
    expect(pullRequest.map((leg) => leg.dsh)).toEqual([claimed[claimed.length - 1]])
    // The job itself is not gated away from PRs any more.
    expect(ci).not.toContain("if: github.event_name != 'pull_request'")
  })

  it('runs each leg on the Node its host declares', () => {
    // Evidence: `npm view @deepseek-ai/dsh@<version> engines` —
    // 0.2.0-rc.2 / 0.2.1-rc.3 declare none (kept on Node 22, where they
    // have always been verified), 0.2.2-* declares >=24.9.0 and
    // 0.3.0-rc.4 declares ^24.22.3 || >=26.13.1 (both Node 24 legs).
    const expectedNode: Record<string, number> = {
      '0.2.0-rc.2': 22,
      '0.2.1-rc.3': 22,
      '0.2.2-rc.1': 24,
      '0.2.2-rc.5': 24,
      '0.3.0-rc.4': 24,
      '0.4.0-rc.2': 24,
    }
    const { pullRequest, full } = compatLegs()
    for (const leg of [...full, ...pullRequest]) {
      expect(expectedNode[leg.dsh], `node for dsh ${leg.dsh}`).toBe(leg.node)
    }
    expect(ci).toContain('node-version: ${{ matrix.node }}')
  })

  it('keeps the E3 evidence mandatory and records the resolved host tree', () => {
    expect(ci).toContain('if-no-files-found: error')
    expect(ci).toContain('npm ls --prefix "$RUNNER_TEMP/host" --json')
    expect(ci).toContain('host-deps-${{ matrix.dsh }}.json')
  })
})

describe('workflow hardening contract', () => {
  it('never cancels a main run, still cancels superseded PR runs', () => {
    expect(ci).toContain("cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}")
  })

describe('dist-tag watch contract', () => {
  const watch = readFileSync(join(root, '.github/workflows/dist-tag-watch.yml'), 'utf8')
  const manifestFull = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>
  }

  it('wires the scheduled check through the package script and pinned actions', () => {
    expect(watch).toContain('schedule:')
    expect(watch).toContain('workflow_dispatch:')
    expect(manifestFull.scripts?.['check:dist-tags']).toBe('node scripts/check-dist-tags.mjs')
    expect(watch).toContain('run: node scripts/check-dist-tags.mjs')
    const usesRe = new RegExp('uses: (\\S+)@(\\S+) # (v\\S+)', 'g')
    for (const [, action, ref, version] of [...watch.matchAll(usesRe)]) {
      expect(ref, `${action} must be pinned to a full SHA`).toMatch(/^[0-9a-f]{40}$/)
      expect(version, `${action} version comment`).toBeTruthy()
    }
  })

  it('gates only on tags the manifest range can ever cover — reverse control', () => {
    // A stable-tag style comparator would make the tuple test vacuous; lock
    // the script to the same-tuple rule the manifest contract relies on.
    const script = readFileSync(join(root, 'scripts/check-dist-tags.mjs'), 'utf8')
    expect(script).toContain("split('||')")
    expect(script).toContain("replace(/-.*$/, '')")
  })
});
  it('pins every action to a full SHA with a version comment', () => {
    const uses = [...ci.matchAll(/uses:\s*(\S+)@(\S+)(?:\s+#\s*(v\S+))?/g)]
    expect(uses.length).toBeGreaterThan(0)
    for (const [, action, ref, version] of uses) {
      expect(ref, `${action} ref`).toMatch(/^[0-9a-f]{40}$/)
      expect(version, `${action} version comment`).toBeTruthy()
    }
  })

  it('does not persist checkout credentials in any job', () => {
    const checkouts = [...ci.matchAll(/uses:\s*actions\/checkout@/g)]
    const persisted = [...ci.matchAll(/persist-credentials:\s*false/g)]
    expect(checkouts.length).toBeGreaterThan(0)
    expect(persisted).toHaveLength(checkouts.length)
    expect(ci).not.toContain('persist-credentials: true')
  })

  it('keeps audit advisory for findings but blocking for infrastructure', () => {
    // No job-level continue-on-error swallowing "the audit never ran".
    const auditJob = ci.slice(ci.indexOf('\n  audit:'), ci.indexOf('\n  # Windows'))
    expect(auditJob).toContain('node-version: 22')
    expect(auditJob).toContain('continue-on-error: true')
    expect(auditJob).toContain("steps.audit.outputs.kind == 'infrastructure'")
    expect(auditJob).toContain('::warning')
    // The continue-on-error is on the audit step, not the job: it appears
    // after `steps:`, never in the job header before it.
    expect(auditJob.indexOf('continue-on-error')).toBeGreaterThan(auditJob.indexOf('steps:'))
  })
})

describe('dependabot contract', () => {
  it('keeps host packages out of the routine group, in their own migration group', () => {
    expect(dependabot).toContain('host-migration:')
    expect(dependabot).toContain('exclude-patterns:')
    for (const pattern of ['@deepseek-ai/dsh-*', '@deepseek-ai/cordis', '@deepseek-ai/schemastery']) {
      // Once as an exclusion from minor-and-patch, once in host-migration.
      expect(dependabot.split(pattern).length - 1, pattern).toBe(2)
    }
  })
})
