#!/usr/bin/env node
/**
 * Preflight gate for oss-prompt-optimizer — P1–P12.
 *
 * Every step turns one invariant that keeps this plugin from blocking `dsh web`
 * into a command anyone can run, and every "should be empty" assertion ships a
 * control proving it can be non-empty.
 *
 * P12 (docs consistency) is advisory: it reports WARN rather than FAIL, because
 * documentation drift cannot stop the host from booting.
 *
 * @see docs/compatibility.md §6 — what each step proves, and its controls
 * @see docs/compatibility.md §7 — the incidents each step exists to prevent
 * Usage:  pnpm preflight  [--skip-tests] [--offline] [--dsh-home <path>] [--browser-e2e]
 */

import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const skipTests = argv.includes('--skip-tests')
const offline = argv.includes('--offline')
const browserE2e = argv.includes('--browser-e2e')
const dshHomeIndex = argv.indexOf('--dsh-home')
const dshHomeArg = dshHomeIndex === -1 ? null : (argv[dshHomeIndex + 1] ?? null)

const PASS = 'PASS'
const FAIL = 'FAIL'
const SKIP = 'SKIP'
/** Advisory findings: reported, never counted as a failure. */
const WARN = 'WARN'
const results = []

function record(id, title, status, detail) {
  results.push({ id, title, status, detail })
}

function readManifest() {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
}

// ---------------------------------------------------------------------------
// P1 — dependency-surface audit over the built artifacts
// ---------------------------------------------------------------------------

/** Packages that may be imported statically: the framework, plus self-installed deps. */
function staticImportAllowlist(manifest) {
  const allowed = new Set(['@deepseek-ai/cordis'])
  for (const name of Object.keys(manifest.dependencies ?? {})) allowed.add(name)
  return allowed
}

/** Recursively collect every `.js` file under `dir`. */
function collectJs(dir, acc = []) {
  if (!existsSync(dir)) return acc
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collectJs(full, acc)
    else if (entry.isFile() && entry.name.endsWith('.js')) acc.push(full)
  }
  return acc
}

/** Specifiers of every top-level static `import` / `export … from`. */
function staticSpecifiers(source) {
  const specifiers = []
  const patterns = [
    /^[ \t]*import\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm,
    /^[ \t]*export\s+(?:\*|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/gm,
  ]
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specifiers.push(match[1])
  }
  return specifiers
}

/** `@scope/name/sub` → `@scope/name`; `name/sub` → `name`. */
function packageNameOf(specifier) {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

function checkDependencySurface(manifest) {
  const allowlist = staticImportAllowlist(manifest)
  const files = collectJs(join(root, 'lib'))
  if (files.length === 0) {
    record('P1', 'dependency surface', FAIL, 'lib/ is empty — run `pnpm build` first')
    return
  }
  const violations = []
  for (const file of files) {
    for (const specifier of staticSpecifiers(readFileSync(file, 'utf8'))) {
      if (specifier.startsWith('.') || specifier.startsWith('node:')) continue
      if (allowlist.has(packageNameOf(specifier))) continue
      violations.push(`${relative(root, file)} imports ${specifier}`)
    }
  }
  const detail = violations.length === 0
    ? `${files.length} artifact file(s) scanned; only ${[...allowlist].join(' + ')} imported statically`
    : `illegal host import(s):\n    ${violations.join('\n    ')}`
  record('P1', 'dependency surface', violations.length === 0 ? PASS : FAIL, detail)
}

// ---------------------------------------------------------------------------
// P2 — every `dsh.client.inject` id must resolve in a real profile
// ---------------------------------------------------------------------------

/** Candidate dsh home directories, most specific first. `--dsh-home` overrides. */
function dshHomes() {
  if (dshHomeArg) return [dshHomeArg]
  const homes = []
  if (process.env.DSH_HOME) homes.push(process.env.DSH_HOME)
  const user = process.env.USERPROFILE ?? process.env.HOME
  if (user) homes.push(join(user, '.dsh'))
  return homes
}

/** Profile directories under a dsh home, excluding the shared `node_modules` anchor. */
function dshProfileDirs(home) {
  try {
    return readdirSync(join(home, 'profiles'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
      .map((entry) => join(home, 'profiles', entry.name))
  } catch {
    return []
  }
}

/** Where the host would load this plugin from, when it is already installed. */
function installedCopy(home, packageName) {
  if (typeof packageName !== 'string' || packageName === '') return null
  for (const profile of dshProfileDirs(home)) {
    const candidate = join(profile, 'node_modules', ...packageName.split('/'))
    if (existsSync(join(candidate, 'package.json'))) return { dir: candidate, profile }
  }
  return null
}

/**
 * Which layer of the host a resolution came from. Diagnostic only.
 *
 * Node resolves symlinks to their real path by default (`--preserve-symlinks` is
 * off), so a package the profile reaches through a junction into the CLI bundle
 * reports as living outside `$DSH_HOME` — which is exactly the fact worth
 * surfacing: the profile layer was *not* what satisfied it. Both sides are
 * canonicalised before comparing, because a `$DSH_HOME` given as a symlink and
 * a resolved path on another drive make `relative()` return an absolute path,
 * which silently defeats a `startsWith('..')` test.
 */
function resolutionLayer(home, profile, resolvedPath) {
  const rel = relative(canonical(home), canonical(resolvedPath))
  if (isAbsolute(rel) || rel.startsWith('..')) return 'dsh CLI bundle'
  const forward = rel.split(sep).join('/')
  if (forward.startsWith(`profiles/${basename(profile)}/node_modules/`)) return 'plugin profile'
  if (forward.startsWith('profiles/node_modules/')) return 'shared anchor'
  return 'dsh home'
}

/** `realpathSync` that degrades to the input instead of throwing. */
function canonical(path) {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/**
 * P2 resolves each id from the directory the host actually loads the plugin
 * from, instead of enumerating a fixed list of `node_modules` directories.
 *
 * The enumeration approach was wrong in a way that mattered: Node walks *up*
 * from the importing file, and a real profile layer often reaches the dsh CLI
 * bundle through junctions, so the plugin's host packages can come from a
 * global-prefix directory the old check never looked at. It could therefore
 * report PASS while the host resolved something else entirely. Resolving from
 * the real install directory cannot diverge that way, because it is the same
 * lookup the host performs.
 */
function checkInjectExistence(manifest) {
  const ids = manifest.dsh?.client?.inject ?? []
  if (ids.length === 0) {
    record('P2', 'dsh.client.inject existence', SKIP, 'manifest declares no client inject ids')
    return
  }

  let fallback = null

  for (const home of dshHomes()) {
    if (!existsSync(join(home, 'profiles'))) continue

    const installed = installedCopy(home, manifest.name)
    if (installed === null) {
      // No installed copy to anchor a faithful resolution on. Remember the
      // layers as a last resort, but keep looking for a home that has one.
      const bases = [
        join(home, 'profiles', 'web', 'node_modules'),
        join(home, 'profiles', 'node_modules'),
      ].filter((base) => existsSync(base))
      if (bases.length > 0 && fallback === null) fallback = { home, bases }
      continue
    }

    const require_ = createRequire(join(installed.dir, 'package.json'))
    const dead = []
    const layers = new Set()
    for (const id of ids) {
      try {
        layers.add(resolutionLayer(home, installed.profile, require_.resolve(id)))
      } catch (error) {
        dead.push(`${id} (${error.code ?? error.message})`)
      }
    }
    const where = relative(home, installed.dir).split(sep).join('/')
    record(
      'P2',
      'dsh.client.inject existence',
      dead.length === 0 ? PASS : FAIL,
      dead.length === 0
        ? `resolved as the host would, from ${where}: all ${ids.length} id(s) resolve via ${[...layers].join(' + ')}`
        : `resolved as the host would, from ${where}:\n    dead id(s):\n    ${dead.join('\n    ')}`,
    )
    return
  }

  if (fallback !== null) {
    const { home, bases } = fallback
    const missing = ids.filter((id) => !bases.some((base) => existsSync(join(base, ...id.split('/')))))
    record(
      'P2',
      'dsh.client.inject existence',
      missing.length === 0 ? PASS : FAIL,
      missing.length === 0
        ? `${home} — all ${ids.length} id(s) present in the profile layers (approximate: ${manifest.name} is not installed, so Node's real lookup order was not exercised)`
        : `${home} — dead id(s): ${missing.join(', ')} (approximate)`,
    )
    return
  }

  record(
    'P2',
    'dsh.client.inject existence',
    SKIP,
    'no reachable dsh profile — run locally before publishing (offline CI cannot check this)',
  )
}

// ---------------------------------------------------------------------------
// P3 — client artifact consistency
// ---------------------------------------------------------------------------

function checkArtifactConsistency() {
  const source = join(root, 'client', 'client.js')
  const artifact = join(root, 'lib', 'client.js')
  if (!existsSync(source)) {
    record('P3', 'client artifact consistency', FAIL, 'client/client.js is missing')
    return
  }
  if (!existsSync(artifact)) {
    record('P3', 'client artifact consistency', FAIL, 'lib/client.js is missing — run `pnpm build`')
    return
  }
  const a = readFileSync(source)
  const b = readFileSync(artifact)
  if (a.equals(b)) {
    record('P3', 'client artifact consistency', PASS, `lib/client.js matches client/client.js (${a.length} B)`)
  } else {
    record(
      'P3',
      'client artifact consistency',
      FAIL,
      `lib/client.js (${b.length} B) differs from client/client.js (${a.length} B) — run \`node scripts/copy-client.mjs\``,
    )
  }
}

// ---------------------------------------------------------------------------
// P4 — typecheck, test, build
// ---------------------------------------------------------------------------

/**
 * Locate a pnpm CLI entry point without depending on PATH shims resolving.
 *
 * The shim directory is scanned from `PATH` and each hit is mapped to the
 * `node_modules/pnpm/bin/pnpm.mjs` that sits beside it, because a global pnpm
 * install puts the shim at `<prefix>/pnpm.cmd` and the CLI at
 * `<prefix>/node_modules/pnpm/bin/pnpm.mjs`. Hard-coding `APPDATA/npm` misses
 * any prefix configured elsewhere (a machine whose npm prefix lives on another
 * drive, say), and the `shell: true` fallback that used to catch that case
 * would happily invoke an unrelated pnpm.
 */
function findPnpmCli() {
  const candidates = [process.env.npm_execpath]
  candidates.push(join(process.env.APPDATA ?? '', 'npm', 'node_modules', 'pnpm', 'bin', 'pnpm.mjs'))
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue
    if (!existsSync(join(dir, 'pnpm.cmd')) && !existsSync(join(dir, 'pnpm'))) continue
    candidates.push(join(dir, 'node_modules', 'pnpm', 'bin', 'pnpm.mjs'))
  }
  // Windows shells export a *shim* as `npm_execpath` (`pnpm.cmd` / `pnpm.ps1`),
  // and `node <shim>` dies with ERR_UNKNOWN_FILE_EXTENSION before pnpm ever runs.
  // Only a JavaScript CLI entry may be handed to `process.execPath`, so the
  // shim candidate falls through to the PATH-derived `node_modules/pnpm/bin`.
  return (
    candidates.find(
      (candidate) => candidate && /\.(mjs|cjs|js)$/.test(candidate) && existsSync(candidate),
    ) ?? null
  )
}

function runScript(name) {
  const cli = findPnpmCli()
  if (cli === null) throw new Error('pnpm CLI not found on PATH — cannot run the build chain')
  // `--config.verify-deps-before-run=false` matters: a bare `pnpm run` re-verifies
  // the dependency graph first and, when the link farm looks stale, silently
  // reinstalls it. A toolchain check must not mutate `node_modules` — that turns a
  // read-only gate into a package-manager operation that fails for reasons that
  // have nothing to do with this plugin.
  return execFileSync(
    process.execPath,
    [cli, 'run', '--config.verify-deps-before-run=false', name],
    { cwd: root, stdio: 'pipe', encoding: 'utf8', env: process.env },
  )
}

function checkBuildChain() {
  const steps = [
    'typecheck',
    ...(skipTests ? [] : ['test']),
    'build',
  ]
  for (const name of steps) {
    try {
      runScript(name)
      record(`P4.${name}`, name, PASS, 'ok')
    } catch (error) {
      const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim()
      const tail = out.split(/\r?\n/).slice(-12).join('\n    ')
      record(`P4.${name}`, name, FAIL, tail || String(error.message))
      return
    }
  }
}

// ---------------------------------------------------------------------------
// P5 — compatibility report (informational)
// ---------------------------------------------------------------------------

const HOST_PACKAGES = [
  '@deepseek-ai/dsh',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-timeout',
  '@deepseek-ai/cordis',
]

function checkCompatibilityReport() {
  const require_ = createRequire(pathToFileURL(join(root, 'package.json')).href)
  const versions = HOST_PACKAGES.map((name) => {
    try {
      return `${name}@${JSON.parse(readFileSync(require_.resolve(`${name}/package.json`), 'utf8')).version}`
    } catch {
      return `${name}@not-installed`
    }
  })
  let capability = 'capability probe unavailable — build the plugin first'
  const probeEntry = join(root, 'lib', 'compat', 'capability.js')
  if (existsSync(probeEntry)) {
    try {
      // Importing the built file is exactly what the host does, and the compat
      // layer is written to never throw, so this is safe even when degraded.
      const module = require_(probeEntry)
      capability = module.formatCompatReport(module.probeCapabilities())
    } catch (error) {
      capability = `capability probe failed: ${error.message}`
    }
  }
  record('P5', 'compatibility report', PASS, `${versions.join('  ')}\n    ${capability}`)
}

// ---------------------------------------------------------------------------
// P6 — startup independence (invariant I1, dynamic half)
// ---------------------------------------------------------------------------

function checkStartupIndependence() {
  const probe = join(root, 'scripts', 'startup-probe.mjs')
  if (!existsSync(probe)) {
    record('P6', 'startup independence', FAIL, 'scripts/startup-probe.mjs is missing')
    return
  }
  if (!existsSync(join(root, 'lib', 'index.js'))) {
    record('P6', 'startup independence', FAIL, 'lib/index.js is missing — run `pnpm build`')
    return
  }
  try {
    const out = execFileSync(process.execPath, [probe], {
      cwd: root,
      stdio: 'pipe',
      encoding: 'utf8',
      env: process.env,
    })
    const passes = out.split(/\r?\n/).filter((line) => line.startsWith('[PASS]'))
    record(
      'P6',
      'startup independence',
      PASS,
      `${passes.length} check(s) held with every host package sealed\n    ${passes.join('\n    ')}`,
    )
  } catch (error) {
    const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim()
    record('P6', 'startup independence', FAIL, out.split(/\r?\n/).slice(-10).join('\n    '))
  }
}

// ---------------------------------------------------------------------------
// P7 — client inject contract (rules R2 / R2b)
// ---------------------------------------------------------------------------

/**
 * P7 delegates to `scripts/client-probe.mjs` rather than reimplementing the
 * rules here: the probe needs a real cordis context, and the artifact it checks
 * (`lib/client.js`) is produced by P4's build, so it must run after P4 — like
 * P6. `tests/client-inject-contract.test.ts` and `tests/client-apply.test.ts`
 * cover the same rules at the source level, where `pnpm test` runs them; this
 * keeps the gate in place for `--skip-tests` runs.
 *
 * The probe's `[SKIP]` lines are surfaced in the detail rather than hidden: the
 * namespace-root derivation cannot run without a dsh install, and a skipped
 * check that reads like a passed one is how a gate rots.
 */
function checkClientInjectContract() {
  const probe = join(root, 'scripts', 'client-probe.mjs')
  if (!existsSync(probe)) {
    record('P7', 'client inject contract', FAIL, 'scripts/client-probe.mjs is missing')
    return
  }
  if (!existsSync(join(root, 'lib', 'client.js'))) {
    record('P7', 'client inject contract', FAIL, 'lib/client.js is missing — run `pnpm build`')
    return
  }
  try {
    const out = execFileSync(process.execPath, [probe], {
      cwd: root,
      stdio: 'pipe',
      encoding: 'utf8',
      env: process.env,
    })
    const passes = out.split(/\r?\n/).filter((line) => line.startsWith('[PASS]'))
    const skips = out.split(/\r?\n/).filter((line) => line.startsWith('[SKIP]'))
    record(
      'P7',
      'client inject contract',
      PASS,
      `${passes.length} check(s) held, including the negative controls`
        + `${skips.length > 0 ? ` (skipped: ${skips.join('; ')})` : ''}\n    ${passes.join('\n    ')}`,
    )
  } catch (error) {
    const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim()
    record('P7', 'client inject contract', FAIL, out.split(/\r?\n/).slice(-14).join('\n    '))
  }
}

// ---------------------------------------------------------------------------
// P8 — committed runtime artifacts (the DSH STORE fixed-commit contract)
// ---------------------------------------------------------------------------

/**
 * Every path the manifest promises a consumer, flattened and de-duplicated.
 * `package.json` is dropped: it is always packed, whatever `files` says.
 */
function declaredRuntimePaths(manifest) {
  const found = []
  const push = (value) => {
    if (typeof value !== 'string') return
    if (!value.startsWith('./') && !value.startsWith('lib/')) return
    const path = value.replace(/^\.\//, '')
    if (path === 'package.json') return
    if (!found.includes(path)) found.push(path)
  }
  push(manifest.main)
  push(manifest.types)
  for (const entry of Object.values(manifest.exports ?? {})) {
    if (typeof entry === 'string') push(entry)
    else if (entry && typeof entry === 'object') {
      for (const value of Object.values(entry)) push(value)
    }
  }
  return found
}

function gitLines(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    .split(/\r?\n/)
    .filter(Boolean)
}

function checkCommittedRuntimeArtifacts(manifest) {
  if (!existsSync(join(root, '.git'))) {
    record('P8', 'committed runtime artifacts', SKIP, 'not a git checkout (published tarball) — nothing to compare')
    return
  }

  const declared = declaredRuntimePaths(manifest)
  if (declared.length === 0) {
    record('P8', 'committed runtime artifacts', FAIL, 'the manifest declares no runtime paths — check main/types/exports')
    return
  }

  // A gate that cannot fail proves nothing, so prove the two probes discriminate
  // before trusting them: `package.json` is tracked (so `ls-files` can say yes)
  // and `node_modules` is ignored (so `check-ignore` can say yes).
  const controls = []
  try {
    controls.push(gitLines(['ls-files', '--error-unmatch', 'package.json']).length > 0)
  } catch {
    controls.push(false)
  }
  try {
    execFileSync('git', ['check-ignore', '-q', 'node_modules'], { cwd: root, stdio: 'ignore' })
    controls.push(true)
  } catch {
    controls.push(false)
  }
  if (controls.some((ok) => !ok)) {
    record(
      'P8',
      'committed runtime artifacts',
      FAIL,
      `the probes cannot discriminate in this checkout (tracked-probe=${controls[0]}, ignore-probe=${controls[1]})`,
    )
    return
  }

  const missing = []
  const ignored = []
  const untracked = []
  for (const path of declared) {
    if (!existsSync(join(root, path))) {
      missing.push(path)
      continue
    }
    try {
      execFileSync('git', ['check-ignore', '-q', path], { cwd: root, stdio: 'ignore' })
      ignored.push(path)
    } catch {
      /* not ignored — good */
    }
    try {
      gitLines(['ls-files', '--error-unmatch', path])
    } catch {
      untracked.push(path)
    }
  }

  // `git status` cannot see ignored files, so the ignore probe above is what
  // catches the 1.8.4 shape; this one catches a rebuilt-but-uncommitted lib/.
  //
  // Staged-but-uncommitted counts as drift too. An earlier version compared the
  // worktree against the *index*, so `git add lib` made the gate go green while
  // the change still lived only in the index — and the store validates a commit,
  // not an index. `HEAD` is the right baseline because HEAD is what a pinned
  // commit resolves to.
  const drift = gitLines(['status', '--porcelain', '--', 'lib']).filter(
    (line) => line.slice(0, 2) !== '??',
  )

  const problems = []
  if (missing.length > 0) problems.push(`not on disk: ${missing.join(', ')}`)
  if (ignored.length > 0) problems.push(`gitignored: ${ignored.join(', ')}`)
  if (untracked.length > 0) problems.push(`untracked: ${untracked.join(', ')}`)
  if (drift.length > 0) problems.push(`not committed in lib/ (run: git add lib && git commit): ${drift.slice(0, 6).join(' | ')}`)

  if (problems.length > 0) {
    record('P8', 'committed runtime artifacts', FAIL, problems.join('\n    '))
    return
  }
  record(
    'P8',
    'committed runtime artifacts',
    PASS,
    `${declared.length} declared path(s) on disk, tracked and clean (${declared.join(', ')})`,
  )
}

// ---------------------------------------------------------------------------
// P9 — desktop/web dual compatibility
// ---------------------------------------------------------------------------

/**
 * The desktop app ships its own harness runtime inside an Electron `app.asar`
 * (a different dsh release line from the CLI/web one). This gate reads that
 * runtime and fails when its version tuple is not enumerated by
 * `dsh.compatibility.dsh` / `dshReleases`, or when a `dsh.client.inject` id is
 * absent from it. SKIPs when no desktop install exists, so CI stays green while
 * a developer machine with the app installed gets the real check.
 */
function checkDesktopCompatibility() {
  const script = join(root, 'scripts', 'check-desktop-compat.mjs')
  if (!existsSync(script)) {
    record('P9', 'desktop compatibility', FAIL, 'scripts/check-desktop-compat.mjs is missing')
    return
  }
  try {
    const stdout = execFileSync(process.execPath, [script], { encoding: 'utf8' })
    const text = stdout.trim()
    const first = text.split(/\r?\n/)[0] ?? ''
    const detail = text.replace(/^P9 desktop compatibility:\s*(PASS|SKIP)\s*(—\s*)?/, '')
    record('P9', 'desktop compatibility', first.includes('SKIP') ? SKIP : PASS, detail)
  } catch (error) {
    const details = [error?.stdout, error?.stderr]
      .filter((part) => typeof part === 'string' && part.trim().length > 0)
      .join('\n')
      .trim()
    record(
      'P9',
      'desktop compatibility',
      FAIL,
      details.replace(/^P9 desktop compatibility:\s*FAIL\s*(—\s*)?/, '') || String(error?.message ?? error),
    )
  }
}

// ---------------------------------------------------------------------------
// P10 — evaluation-grader calibration
// ---------------------------------------------------------------------------

/**
 * The evaluation harness is now what decides whether a change made the output
 * better, so the grader is the component most worth testing: a scorer that
 * accepts anything reports every edit as an improvement. This gate runs
 * `scripts/check-eval-grader.mjs` against the BUILT `lib/` artifacts — P4 runs
 * the suite against `src/`, which cannot catch a packaging mistake that drops
 * the golden set or the judge from the published bundle — and it asserts the
 * NEGATIVE cases (a reason-less score, a score written before its reason, a
 * fabricated dimension, a within-noise drop) so a permissive grader fails here.
 */
function checkEvalGrader() {
  const script = join(root, 'scripts', 'check-eval-grader.mjs')
  if (!existsSync(script)) {
    record('P10', 'eval grader calibration', FAIL, 'scripts/check-eval-grader.mjs is missing')
    return
  }
  try {
    const stdout = execFileSync(process.execPath, [script], { encoding: 'utf8' })
    const text = stdout.trim()
    const first = text.split(/\r?\n/)[0] ?? ''
    const detail = text.replace(/^P10 eval grader:\s*(PASS|SKIP)\s*(—\s*)?/, '')
    record('P10', 'eval grader calibration', first.includes('SKIP') ? SKIP : PASS, detail)
  } catch (error) {
    const details = [error?.stdout, error?.stderr]
      .filter((part) => typeof part === 'string' && part.trim().length > 0)
      .join('\n')
      .trim()
    record(
      'P10',
      'eval grader calibration',
      FAIL,
      details.replace(/^P10 eval grader:\s*FAIL\s*(—\s*)?/, '') || String(error?.message ?? error),
    )
  }
}

// ---------------------------------------------------------------------------
// P11 — settings surface in a real browser (opt-in: `--browser-e2e`)
// ---------------------------------------------------------------------------
/**
 * The one gate that crosses every boundary at once, and therefore the one that
 * would have caught issue #3 ("save says OK, nothing is stored"): it boots a
 * real `dsh web`, lets a real Chromium complete the token→cookie handshake,
 * loads the served client bundle, mounts the settings slot and watches a field
 * edit land in the profile patch on disk. Nothing here is faked, which is also
 * why it cannot run in CI: it needs an installed Chromium and a real host boot.
 *
 * It is read from the child's `--json` evidence rather than from stdout, because
 * unlike the other delegated probes this one prints a full human-readable log.
 */
function checkSettingsInBrowser() {
  if (!browserE2e) return
  const script = join(root, 'scripts', 'e4-settings-browser.mjs')
  if (!existsSync(script)) {
    record('P11', 'settings surface in a real browser', FAIL, 'scripts/e4-settings-browser.mjs is missing')
    return
  }
  const evidencePath = join(tmpdir(), `po-p11-${process.pid}.json`)
  try {
    execFileSync(process.execPath, [script, '--json', evidencePath], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      timeout: 15 * 60 * 1000,
    })
    const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'))
    const checks = Array.isArray(evidence.checks) ? evidence.checks : []
    const failed = checks.filter((c) => !c.ok).map((c) => `${c.id} ${c.label}`)
    const gaps = Array.isArray(evidence.gaps) ? evidence.gaps : []
    const detail = `${checks.filter((c) => c.ok).length}/${checks.length} check(s) — ${evidence.plugin} on ${evidence.dshHost || 'unknown host'}`
      + (failed.length ? `\n    failing: ${failed.join('; ')}` : '')
      + (gaps.length ? `\n    gaps: ${gaps.map((g) => `${g.id} ${g.label}`).join('; ')}` : '')
    record('P11', 'settings surface in a real browser', evidence.verdict === 'PASS' ? PASS : FAIL, detail)
  } catch (error) {
    const details = [error?.stdout, error?.stderr]
      .filter((part) => typeof part === 'string' && part.trim().length > 0)
      .join('\n')
      .trim()
    record(
      'P11',
      'settings surface in a real browser',
      FAIL,
      details.split(/\r?\n/).slice(-12).join('\n    ') || String(error?.message ?? error),
    )
  } finally {
    // One named file, never a pattern: this runs next to a real user's temp dir.
    if (existsSync(evidencePath)) rmSync(evidencePath, { force: true })
  }
}

// ---------------------------------------------------------------------------
// P12 — docs consistency (advisory)
// ---------------------------------------------------------------------------

/**
 * Docs drifted because nothing checked them, so the checks are the drift that
 * actually happened: the two READMEs grew different section orders, four docs
 * named the same settings screen four ways, and retired names stayed in prose.
 * Advisory because documentation cannot keep `dsh web` from booting — it must
 * never turn a green release red, only say what has drifted.
 */
function checkDocsConsistency() {
  const script = join(root, 'scripts', 'check-docs.mjs')
  if (!existsSync(script)) {
    record('P12', 'docs consistency', FAIL, 'scripts/check-docs.mjs is missing')
    return
  }
  try {
    const stdout = execFileSync(process.execPath, [script], { encoding: 'utf8' }).trim()
    const clean = stdout.includes(': PASS')
    record('P12', 'docs consistency', clean ? PASS : WARN, stdout.replace(/^P12 docs consistency:\s*(PASS|WARN[^-]*)\s*—\s*/, ''))
  } catch (error) {
    const details = [error?.stdout, error?.stderr]
      .filter((part) => typeof part === 'string' && part.trim().length > 0)
      .join('\n')
      .trim()
    record('P12', 'docs consistency', FAIL, details.split(/\r?\n/).slice(-12).join('\n    ') || String(error?.message ?? error))
  }
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

const manifest = readManifest()
console.log('preflight — oss-prompt-optimizer')
checkDependencySurface(manifest)
checkInjectExistence(manifest)
checkArtifactConsistency()
if (offline) record('P4', 'build chain', SKIP, 'skipped (--offline)')
else checkBuildChain()
checkCompatibilityReport()
checkStartupIndependence()
checkClientInjectContract()
checkCommittedRuntimeArtifacts(manifest)
checkDesktopCompatibility()
checkEvalGrader()
checkSettingsInBrowser()
checkDocsConsistency()
checkOfflineQualityGate()

// ---------------------------------------------------------------------------
// P13 — offline quality gate (format + coverage aggregate)
// ---------------------------------------------------------------------------

/**
 * The fast path (`--offline --skip-tests`) skipped the coverage and format
 * gates, and that is exactly how 1.14.60 shipped with branches at 94.44%
 * (floor 95) and went red in CI after publish. This step closes the blind
 * spot: it runs the format check and the full suite WITH coverage, then
 * asserts the aggregate floor the CI gate enforces. Costs ~40s in exchange
 * for "preflight green == CI green".
 */
function checkOfflineQualityGate() {
  if (!(skipTests && offline)) {
    record('P13', 'offline quality gate', SKIP, 'not the fast path (full P4/test path covers this)')
    return
  }
  const formatScript = join(root, 'scripts', 'check-format.mjs')
  if (!existsSync(formatScript)) {
    record('P13', 'offline quality gate', FAIL, 'scripts/check-format.mjs is missing')
    return
  }
  try {
    execFileSync(process.execPath, [formatScript], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim()
    record('P13', 'offline quality gate', FAIL, out.split(/\r?\n/).slice(-3).join(' | '))
    return
  }
  let stdout = ''
  try {
    stdout = execFileSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--coverage', '--reporter', 'dot'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000, maxBuffer: 64 * 1024 * 1024,
    })
  } catch (error) {
    const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim()
    record('P13', 'offline quality gate', FAIL, out.split(/\r?\n/).slice(-4).join(' | '))
    return
  }
  // The human-readable aggregate line is printed by check-coverage.mjs, which
  // the full (non-offline) path runs. Here we compute the src/ aggregate
  // branches directly from the v8 JSON report.
  const reportPath = join(root, 'coverage', 'coverage-final.json')
  if (!existsSync(reportPath)) {
    record('P13', 'offline quality gate', FAIL, 'coverage/coverage-final.json was not produced')
    return
  }
  const report = JSON.parse(readFileSync(reportPath, 'utf8'))
  let total = 0
  let hit = 0
  const srcMark = `${sep}src${sep}`
  for (const [file, coverage] of Object.entries(report)) {
    if (!file.includes(srcMark)) continue
    const branchMap = coverage.branchMap ?? {}
    const branchCounts = coverage.b ?? {}
    for (const key of Object.keys(branchMap)) {
      for (const count of branchCounts[key] ?? []) {
        total++
        if (count > 0) hit++
      }
    }
  }
  if (total === 0) {
    record('P13', 'offline quality gate', FAIL, 'no branch entries found in the coverage report')
    return
  }
  const branches = Math.round(100 * hit / total * 100) / 100
  if (branches < 95) {
    record('P13', 'offline quality gate', FAIL, `branches ${branches}% < floor 95% — write branch tests before shipping`)
    return
  }
  record('P13', 'offline quality gate', PASS, `format ok; src branches ${branches}% ≥ 95% (${hit}/${total})`)
}

let failed = 0
let warned = 0
for (const result of results) {
  if (result.status === FAIL) failed++
  if (result.status === WARN) warned++
  console.log(`  [${result.status}] ${result.id.padEnd(11)} ${result.title}`)
  if (result.detail) console.log(`         ${result.detail}`)
}
const outcome = failed > 0
  ? `${failed} check(s) FAILED`
  : warned > 0 ? `OK (${warned} warning(s))` : 'OK'
console.log(`\npreflight: ${outcome}`)
// `process.exitCode` rather than `process.exit()`: calling `process.exit()` right
// after synchronous stdio writes can trip a libuv assertion on Windows before
// the streams flush, hiding the actual result behind an abort.
process.exitCode = failed === 0 ? 0 : 1
