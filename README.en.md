# oss-prompt-optimizer

[![npm](https://img.shields.io/npm/v/oss-prompt-optimizer?label=npm)](https://www.npmjs.com/package/oss-prompt-optimizer)
[![CI](https://github.com/seven282/oss-prompt-optimizer/actions/workflows/ci.yml/badge.svg)](https://github.com/seven282/oss-prompt-optimizer/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](package.json)

[简体中文](README.md) | English

> Turn a casually written sentence into a professional, ready-to-use prompt.
> Click ✨, press the shortcut, or type `/optimize`.

A DeepSeek Harness (dsh) plugin: variable fidelity, context awareness, three
output shapes, and a built-in eval A/B gate. A built-in meta-prompt drives the
rewrite through the harness `LLM` service — it **never calls an external API
and never touches credentials**.

The npm package and repository are named `oss-prompt-optimizer`; inside the harness the
**entry id and settings namespace** are `prompt-optimizer`.

![Settings panel: Prompt Optimizer](https://raw.githubusercontent.com/seven282/oss-prompt-optimizer/main/docs/assets/1.png)
![Input-box ✨ button and the optimized result](https://raw.githubusercontent.com/seven282/oss-prompt-optimizer/main/docs/assets/2.png)

## Table of contents

- [Quick start](#quick-start)
- [Features](#features)
- [Usage](#usage)
- [Configuration](#configuration)
- [Permissions and data](#permissions-and-data)
- [Compatibility](#compatibility)
- [Development](#development)
- [Troubleshooting](#troubleshooting)
- [Lifecycle events](#lifecycle-events)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)

## Quick start

```sh
# web profile
dsh plugin --profile web add oss-prompt-optimizer
# pinned install (replace with the version you want)
dsh plugin --profile web add oss-prompt-optimizer@1.13.4
# uninstall
dsh plugin --profile web remove oss-prompt-optimizer
```

On the **desktop app**, install from the **Plugins page** by searching for
`oss-prompt-optimizer` (the desktop profile name is not published — do not guess one by
renaming the web command); uninstall from the same page. Settings live under Settings
(bottom left) → Prompt Optimizer in the sidebar; since dsh 0.3 the plugin's entry on the
**Plugins page** also leads to its settings.

Restart the harness (`dsh web`) after installing or removing the plugin so the bundle layer
takes effect. Then pick any entry point:

| Entry point | Action |
|---|---|
| Input-box button | Click **✨** in the composer toolbar — optimizes the current draft and writes it back |
| Command | `/optimize rewrite this requirement as a clear prompt` |
| Template | `/template weekly report` — no model call at all |
| Agent tool | The `prompt_optimize` tool, called with `instruction` |

## Features

**Entry points**

- **`prompt_optimize` tool** — agents call it with an `instruction` and get the optimized prompt
  back; passing `lastOptimized` plus `iterateInstruction` iterates on a previous result instead.
- **`ctx.promptOptimizer` service** — other plugins call `optimize(rawInput, { signal })` or
  `iterate(last, instruction, { signal })`; the browser side goes through
  `ctx.remote.promptOptimizer`.
- **Input-box ✨ button** — a persistent icon in the composer toolbar. While optimizing it shows the
  analyzing / generating / validating stage and elapsed time; clicking again cancels (a late result
  never writes back). Success shows a transient "≈N tokens" hint and switches to an undo state (↺);
  undo after editing the draft asks for a second confirming click. Failure shows a persistent error
  card with cause, next step and retry, and the draft is kept.

**Output shape**

- **Three `outputStyle` values** — `plain` by default (heading-free text, fewest tokens),
  `role-task-goal` (the `角色：/任务：/目标：` labels), and `sections` (`## Role` / `## Task` /
  `## Context` / `## Format`, also the internal reference frame during optimization).
- **Role-document language auto-detection** — Chinese instructions use the Chinese role document,
  English ones the English document; `/optimize --language` pins or restores detection.
- **Variable fidelity** — `{{variables}}` in your draft are scanned deterministically and must
  survive verbatim; the output is checked in code and a dropped/renamed variable retries with a
  diagnosis. Unknowns are filled defaults-first (labeled "Assumption"); only factual key inputs
  become "To be supplied" placeholders with the default handling stated — no invented facts,
  numbers, or stated stack.
- **Three-part role definition** — the role is written as identity + capability + behavior (no
  "you are" prefix required), with a per-task-type tip (code → capability, writing → identity +
  genre, analysis → identity + method, ops → behavior + steps).

**Quality and measurement**

- **Post-validation with retry** — a missing, thin or short section triggers a retry that injects
  the
  previous diagnosis (missing section names, thin sections with counts) into the next call; a
  persistent failure returns the original input or previous result with a stable error code
  (`MISSING_SECTIONS` / `THIN_SECTIONS` / `THIN_OUTPUT` / `TIMEOUT` / `NO_MODEL_ROUTE`).
- **Measurement loop `/optimize-eval`** — three layers, cheapest first: the structural gate (the
  **same validation function the pipeline uses**, not a copy), per-case expectations (substrings
  that
  must or must not appear), and a weighted 1–5 judge score where the judge **must write its reason
  before its score**. The golden set (26 cases: 8 core + 13 injection probes) is held out from the
  built-in examples and scene skeletons behind a containment decontamination gate; a judge complete
  rate below 95% or a configuration fingerprint that differs from the baseline downgrades the
  verdict to `no-score` (not comparable) instead of averaging over a shrunken denominator. Eval runs
  isolated — no cache, episode, or stats writes, no adaptation drift, local template off and one
  candidate by default — so it measures the meta-prompt itself. A regression makes the command
  return an error result, so scripts and CI can branch.
- **Best-of-N selection** — with `selectCandidates > 1`, several candidates are generated
  concurrently
  (temperature ladder `base + i·0.35`) and the best one is kept. Three rules are fixed: the gate
  decides eligibility and the score only ranks; a candidate must beat the baseline `selectMinGain`
  to replace it; a dimension the judge skipped leaves the candidate unscored.
  Every judge dimension carries 5/3/1 score anchors, an incomplete report retries once;
  `selectMode: 'pairwise'`
  switches to both-orders head-to-head verdicts (adopted only when both orders agree).
  ⚠️ The local-template path produces no candidates.
- **Focus Brief (opt-in)** — with `focusBrief: true`, goal / constraints / must-keeps /
  unknowns are distilled into a deterministic checklist appended to the role document, and retry
  diagnoses become a numbered repair plan; zero extra calls, off leaves the prompt byte-identical.
- **Enhancement pipeline (enhanceMode, off by default)** — `clarify` attaches chip-style clarifying
  cards (question + clickable candidate answers + applied default); `full` also injects a **project
  profile**: stack / recurring terms / adopted conventions extracted deterministically from `@file`
  references and session history (zero model calls, pure data, instruction wins on conflict), plus
  an enhanceReport listing what the enhancement applied.
- **Enhancement UX (stage two)** — the preview diff is colored by element (audience / constraints /
  acceptance / terms) with an "applied" line on top; re-optimizing the same input folds the previous
  output into favorite versions (cap 5); the settings panel gets a manual UI-language toggle
  (follow host / zh / en).
- **Arena comparison** — with `selectCandidates > 1` the preview card shows a candidate
  comparison: adopted index, reason (challenger won / baseline kept / only eligible) and per-match
  pairwise verdicts; counts and verdicts only, never judge reasoning.
- **Persisted profile** — the project profile persists in state.json (0600); the settings
  panel can view and clear it, and it survives restarts. `/optimize --enhance [clear]` mirrors it.
- **Undo = adoption inverse** — hitting ↺ after an enhanced write-back reports one `enhance-undo`;
  `/optimize --stats` gains ENHUND (undo rate is the adoption-rate inverse).
- **Adoption signal (stage three)** — `/optimize --stats` gains ENHRUNS / ENHANS: enhanced runs and
  answered clarifying cards, the server-side proxy for enhancement engagement.
- **Host feedback signal** — reads the host's `messageFeedback` (human thumbs up/down) and turns it
  into a **temperature bias** (≥50% negative → +0.1, ≤20% → −0.1, no effect below 3 samples). It
  judges **past answers**, so it only biases and states why — it never poses as a quality score.

**Performance and cost**

- **Result caching** — an in-memory LRU + TTL cache; identical requests return with **zero model
  calls**. Keys fingerprint the template set and every output-affecting config factor, so a config
  change invalidates instead of serving a stale-regime result. `cacheEnabled` is on by default and
  clears on restart. Desktop real-device checks:
  [docs/desktop-p9-checklist.en.md](docs/desktop-p9-checklist.en.md) (not yet verified on device).
- **Duration controls** — stream early-stop (**off by default**, opt in with `earlyStop: true`, with
  sentence-boundary protection), first-call output-budget linkage (oversized output falls back to
  resume), and an `optimizationProfile: 'fast'` one-click speed profile.
- **Real usage ledger** — reads the host `usage` block, accumulates real tokens and derives a
  **cache
  hit rate**. When the provider reports nothing the output says so explicitly instead of mixing
  estimates with measurements. Surfaced by `/optimize --stats` and `--status`.
- **Model identity and OTel signal** — `--status` gains a "target model" line, and the lifecycle
  payloads carry `route` plus an OpenTelemetry GenAI-shaped `genAi` (keyed by the OTel spec
  attribute
  names, so it goes straight to `span.setAttributes(payload.genAi)`). **Per run**: after a
  zero-model
  call the plugin reports no model — and no token counts it never measured.

**Perception and learning**

- **Context awareness** — the recent conversation before the instruction (with speaker labels) is
  injected into the meta-prompt with a "pure data / background reference" guardrail;
  `contextAware: false` disables it.
- **Data fencing** — drafts, iteration instructions, context and judge texts are separated from
  system instructions by a deterministic fence; `$&` and slot literals survive verbatim and cannot
  forge a guardrail segment.
- **Reference expansion (off by default)** — only with `referenceExpansion` on and a
  `referenceRoots` allow-list do `@file:<relative-path>` / `@session:current` tokens expand;
  traversal, symlink escapes, sensitive names, binary content and oversize are rejected and
  reported, and content enters the data fence as pure data. Clarifying questions
  (`clarifyQuestions`, off by default) ride along with the result, name their defaults, and never
  block optimization. Boundaries: [docs/configuration.en.md](docs/configuration.en.md).
- **Situation awareness** — the raw instruction plus conversation context becomes **role / task /
  goal** profiles injected into the meta-prompt; a dropped goal or constraint triggers an in-budget
  retry. The hook/command/tool pass the real session id for **per-session goal carry-over**
  (30-minute TTL, empty goals do not renew it), and `situationProfileLevel` controls the budget.
- **Self-iteration system** — three layers, zero tokens: session learning → smart defaults → user
  overrides, in increasing priority. It starts applying after 10 optimizations. Data persists to
  `~/.dsh/oss-prompt-optimizer/state.json` (`$DSH_HOME` and `stateFile` override the path).
- **Local templates `/template`** — 22 subcategories. `/template <scene> <instruction>` renders a
  finished result locally through the pure-function layer: **zero tokens, ~5ms**.

**Integration and operations**

- **Auto-optimize hook** — messages starting with `/optimize ` are optimized before they reach the
  model (the prefix is stripped); unprefixed messages pass through untouched. `/optimize --auto`
  toggles it.
- **Settings panel** — Settings (bottom left) → **Prompt Optimizer** in the sidebar. Eight core
  switches plus an advanced section (model source / timeout / context budget / preview before
  write-back), 16 fields total, apply immediately and persist. When the host exposes no writable
  config service the panel **degrades to read-only and says why**.
- **Optional preview mode** — `previewBeforeWrite` is off by default (direct write-back stays).
  When on, ✨ first shows an original / optimized diff with copy and concise / detailed / technical
  direction re-optimization; only confirming writes back, discarding keeps the draft untouched. The
  auto-optimize hook has no preview (the message goes straight to the model); recover by turning the
  hook off or using ✨ / the command.
- **Client copy follows the interface language** — the translator is resolved per call rather than
  captured during `apply()`, and the ✨ button's `title` / `aria-label` and announcements are in the
  dictionary.
- Every registration (tool, commands, hook, settings) lives in effect scope and is removed on
  dispose.

## Usage

| Command | Purpose |
|---|---|
| `/optimize <instruction>` | Optimize a raw instruction |
| `/template <scene> [instruction]` | Return a fillable four-section template; with an instruction it renders a finished result locally. The 22 subcategories are shown in [docs/subcategory-examples.md](docs/subcategory-examples.md) |
| `/optimize-eval <subcommand>` | Measure the optimizer's own output quality (a run costs real model calls) |

Flags for `/optimize`:

| Flag | Purpose |
|---|---|
| `--language auto\|中文\|英文\|status` | Role-document language |
| `--auto on\|off\|toggle\|status` | Auto-optimize switch |
| `--set-profile fast\|balanced` | Override the duration profile |
| `--set-local on\|off\|hybrid` | Override the local-template mode |
| `--set-temperature <0-2>` | Override the sampling temperature |
| `--clear` | Clear every temporary override, restore configured values |
| `--status` | Runtime status: effective params and their source, stats, real usage, selection and host feedback, eval score, preference summary, recent events |
| `--stats` | Usage statistics; the last line carries the machine-readable `MODEL:` / `PROVIDER:` / `EFFORT:` |
| `--select` | The last selection's candidate count, winner and score (with a hint on enabling it) |
| `--feedback` | Host feedback counts and the temperature bias |
| `--insights` | This session's learning insights (task-type distribution, preferred configs, success rate) |
| `--enhance [clear]` | The persisted project profile (stack / recurring terms / conventions; `clear` wipes it) |
| `--history [fav\|show <n>\|clear]` | History / favorites (needs `historyEnabled`; no raw text stored by default) |
| `--favorite [n]` | Favorite/unfavorite a history entry (latest by default) |

`--language`, `--auto` and `--set-*` are **global overrides**: they apply to every session
(not just the current one) and fall back to the configured values on restart.

`/optimize-eval` subcommands: `run [label] [--all] [--mine]` (8 core cases by default),
`ab [label] [--variant local:on|select:N]` (paired control/variant run with
fingerprints and a non-inferiority gate), `ab-compare <labelA> <labelB>`
(offline pairing, zero calls), `baseline [label]`, `show`, `list`, `rubric`,
`cases`. See [docs/eval-ab.en.md](docs/eval-ab.en.md). `--mine` only takes effect when
`evalMineSessions: true` is set in config (once enabled, runs mine even without the flag);
mining searches **every session on this machine** and sends the matched instruction
snippets **to the model** as eval cases, in memory only — never written to disk.
Typical use: `run` plus `baseline` before touching a template or the pipeline, then `run` again
afterwards and let the trailing `DELTA` show the change really was an improvement.

## Configuration

The settings panel lists **eight core switches plus eight advanced fields**
(advanced edits also apply immediately):

| Field | Default | Purpose |
|---|---|---|
| `outputStyle` | `plain` | Output shape (plain / role-task-goal / sections) |
| `situationProfileLevel` | `full` | Situation-profile injection budget (full / minimal / off) |
| `contextAware` | `true` | Inject the recent conversation |
| `cacheEnabled` | `true` | Result caching |
| `optimizationProfile` | `balanced` | Duration profile (balanced / fast) |
| `localTemplate` | `off` | Local-template mode (off / on / hybrid) |
| `autoOptimize` | `true` | Prefix-triggered auto-optimization |
| `autoAdapt` | `true` | Self-iteration adaptation |
| `provider` / `model` | empty | Model source: both empty follows the host default model; a pair pins the route; exactly one filled fails with `NO_MODEL_ROUTE` at optimize time. Catalog suggestions appear when the host exposes one, otherwise type manually |
| `timeoutMs` | `60000` | Per-call model timeout (ms); panel edits apply immediately to ✨ / command / hook, the tool-layer timeout updates on restart |
| `contextMaxMessages` | `10` | Recent messages gathered for context; `0` disables |
| `contextMaxTokens` | `800` | Context token budget; `0` disables truncation |
| `previewBeforeWrite` | `false` | Preview before ✨ write-back (off by default = direct write) |
| `shortcutOptimize` | `mod+shift+o` | ✨ shortcut (empty/`none` disables) |
| `historyEnabled` | `false` | History / favorites (off by default) |

Everything else (temperature, templates, evaluation, selection…) is tuned by default and
lives in `cordis.patch.yml`. Settings are saved by the host per profile: web and desktop profiles do
not sync automatically, and the desktop profile name is not public — do not guess it from the web
command (desktop real-device verification is still pending, P9).

```yaml
- insert:
    - id: prompt-optimizer
      name: 'oss-prompt-optimizer'
      config:
        autoOptimize: true
        autoOptimizePrefix: '/optimize '
        outputStyle: sections
```

> Every config key, default and side effect:
> **[docs/configuration.en.md](docs/configuration.en.md)**
> Invalid configuration (wrong type, out of range, unknown key) fails loudly at load time.

## Permissions and data

| Item | Actual behaviour |
|---|---|
| Reads | The current instruction; with `referenceExpansion` on, files referenced by `@file` inside the allow-list (off by default, see the configuration doc); with `contextAware` on (default) the recent conversation (bounded by `contextMaxMessages` / `contextMaxTokens`) is injected into the meta-prompt; host feedback reads rating / category / has-note only, never note text. Eval mining is off by default; when enabled it searches every local session and sends matched snippets to the model |
| Writes | Only `state.json` (default `$DSH_HOME/oss-prompt-optimizer/state.json`, else `~/.dsh/oss-prompt-optimizer/state.json`); set `persistState: false` and restart to stop. Uninstall does not delete it — remove it manually |
| `state.json` contents | Stats and usage ledger, the last 200 episode metadata records (no instruction text), 20 events, the last 10 eval runs (including judge rationale text and labels, which may quote instruction fragments), and learning numbers. Writes set the file to `0600` and its directory to `0700` (best-effort on Windows); reads have a size ceiling and an oversized file is ignored whole |
| Network | This plugin has **no direct network code**, but the instruction and context are sent through the host `llm` service to the configured provider / model — "no direct network" does not mean data stays on this machine |
| Process and trust boundary | Same Node process as the host, client half inside the host Web UI; no fine-grained permission declaration, installing means trusting this code. Lifecycle events broadcast the untruncated input and full result to same-process subscribers, with no off switch |
| In-memory cache | On by default, 200 entries / 10 minutes, holding instruction, context and result plaintext in memory; turning it off stops use but does not clear entries — expiry or restart does |
| Credentials | Never reads credential files or touches keys; every model call goes through the host `LLM` service |

## Compatibility

This plugin runs in the **same Node process** as dsh, which imposes one hard constraint:

> **No internal defect in this plugin may prevent `dsh web` from starting.**

dsh's domain packages are still at `0.2.x` / `0.3.x` release candidates, so exports get moved and
renamed. That yields three rules:

- **R1** — `src/**` may only statically import `@deepseek-ai/cordis` and packages this plugin
  installs via its own `dependencies`; every other host package goes through `src/compat/loader.ts`,
  which loads it synchronously and lazily (a failure returns `null`, never throws).
- **R2** — `client/client.js` only reads services that are declared in `inject`; optional services
  (`locale` / `sessions` / `configForms`) always go through **`ctx.get('<name>')`** with a null
  check.
- **R2b** — a dotted service name (`remote.commands`) is a **separate service**, not a property of
  its parent: read it whole via `ctx.get('remote.commands')`, and resolve it **at call time**.

Failure modes, the host-contract change table and the upgrade verification flow:
**[docs/compatibility.en.md](docs/compatibility.en.md)**

| Host change | Consequence |
|---|---|
| A helper is moved out of a package / renamed | That feature degrades + one WARN line; the host and every other feature keep working |
| A service is renamed | Only that feature disappears (per-feature gating, no whole-plugin failure) |
| Settings service replaced (0.1.x `settingsScope` → 0.2.0 `configForms`) | The panel turns **read-only and says why** when the form is absent or unwritable, and a refused write reports "the host refused the change" |
| Domain packages jump versions | Runtime capability probing decides the usable surface; anything unavailable degrades |

Degradation is never silent: the plugin **always prints one compat report line** at construction
(`info` when healthy, `warn` when degraded).

### Runtime requirements

Declared per release in the manifest (`engines` + `dsh.compatibility`):

| Item | Value |
|---|---|
| Node.js | `>=22` (the plugin's own floor; the host requires more: dsh 0.2.2+ needs Node `>=24.9.0`, 0.3 needs `^24.22.3 \|\| >=26.13.1`) |
| DSH range | `^0.2.0-rc.2 \|\| ^0.2.1-rc.3 \|\| ^0.2.2-rc.1 \|\| ^0.3.0-rc.4 \|\| ^0.4.0-rc.2` |
| Verified releases | `0.2.0-rc.2`, `0.2.1-rc.3`, `0.2.2-rc.1`, `0.2.2-rc.5`, `0.3.0-rc.4`, `0.4.0-rc.2` (desktop runtime is also proven by P9) |

The range must enumerate tuples with `||`; writing `>=0.1.5-rc.1 <0.2.0` matches **no**
`0.2.0-rc.*`. By the semver prerelease rule a prerelease version only satisfies a range when some
comparator carries the *same* `[major.minor.patch]` plus a prerelease.

## Development

```sh
pnpm install --frozen-lockfile   # install from the lockfile (sandbox: add --store-dir .pnpm-store --cache-dir .pnpm-cache)
pnpm run typecheck    # tsc --noEmit (src/tests) + client check for client/*.js (tsconfig.client.json)
pnpm test             # vitest (mocked llm, no real credentials needed)
pnpm test:coverage    # coverage gate: src >=95% on all four dimensions + per-file floors; client has its own ratchet floor
pnpm run build        # tsc -p tsconfig.build.json + copy-client (client.js -> lib/client.js)
pnpm check:docs --strict   # docs gate (blocking in CI; advisory as preflight P12)
pnpm check:format     # zero-dependency format check (trailing whitespace / final newline / tab indent)
pnpm check:dist-tags  # watch npm dist-tags against the declared dsh range (needs network)
pnpm preflight        # gates P1-P12; P11 needs --browser-e2e (real browser, outside the sandbox)
pnpm e3               # disposable-profile acceptance: install → start → uninstall (outside the sandbox)
pnpm e4               # settings surface in a real browser: handshake → fields → write-through (outside the sandbox)
```

Every test uses a mocked `llm` stream and never reads `.credentials.yaml`.

> **`lib/` is tracked.** It *is* the published artifact: `main` / `types` / `exports` all point into
> it, and DSH STORE only reads a fixed commit — it never runs install, prepare or build. So a change
> under `src/` must rebuild and commit `lib/` in the same commit; gate P8 fails when the artifacts
> > are
> missing, ignored, or carry uncommitted drift.

## Troubleshooting

**The ✨ button and the settings page both disappear** — the whole client half failed to register.
Check the console for `failed to apply loader entry … cannot get property "X" without inject`: that
is
the direct symptom of R2 / R2b (reading a service that was never injected, or reading a dotted
service
name as a property of its parent).

**Settings fields are greyed out, or the panel says "the host refused the change"** — a deliberate
degradation: the host exposes no writable form (`configForms` missing, `status !== 'ready'`, or
`writable === false`). Configuration still resolves from `cordis.patch.yml`, so nothing stops
working.

**Optimization fails** — the ✨ error card names the cause and next step for the error code, keeps
your draft, and offers retry. Common cases: `NO_MODEL_ROUTE` (only one of provider / model filled,
or the host has no default model: fill both or pick a host default), `TIMEOUT` (raise the advanced
timeout or use the fast profile), wrong profile / version mismatch (plugin missing or host refuses
to load: check the install profile and the `engines.dsh` range under Compatibility).

**The console logs `GET /api/changes.summary 404`** — **not this plugin's error, and not a host
bug.**
The route belongs to the host package `@deepseek-ai/dsh-client-ui-deliverables` (the "changes this
turn" side panel); its data source is the **in-process memory** of `dsh-workspace-changes`, so only
turns served by the current `dsh` process are queryable — the host source comments say it outright:
*"404 once the Host no longer serves it"*. File changes live on disk and in git; the panel is only a
summary view. Check the evidence yourself: this repository references neither `changes.summary` nor
`changes.diff`, and it emits no `workspace/changes` events.

## Lifecycle events

The `promptOptimizer` service emits events on the cordis event bus at key points of an
optimization / iteration; other plugins can subscribe:

| Event | When | Payload |
|---|---|---|
| `prompt-optimizer/optimize:start` | input validated, before the first model call | `{ method, input }` |
| `prompt-optimizer/optimize:success` | success (`optimized: true`) | `{ method, input, result, durationMs, route?, genAi? }` |
| `prompt-optimizer/optimize:failure` | fallback (`optimized: false`) | `{ method, input, result, durationMs, route?, genAi? }` |

- `method` is `'optimize'` or `'iterate'` (both share the three events); `input` is the untruncated
  raw input; `result` is the full `OptimizeResult`; `durationMs` is the pipeline duration.
- **`route`** — the model this run actually called: `{ provider, model, reasoningEffort? }`. The
  `MODEL:` / `PROVIDER:` / `EFFORT:` fields of `--stats` and the "target model" line of `--status`
  report the same fact, and all of them are **per run**: a zero-model call carries **no** `route`.
- **`genAi`** — the same fact in OpenTelemetry GenAI shape, keyed by the literal spec attribute
  names,
  so it can go straight to a span:

  ```ts
  ctx.on('prompt-optimizer/optimize:success', ({ genAi }) => {
    if (genAi) span.setAttributes(genAi)
  })
  ```

  It carries `gen_ai.operation.name` (`'chat'`), `gen_ai.provider.name`, `gen_ai.request.model`,
  `gen_ai.conversation.id` (when the caller supplied a `sessionId`) and the five `gen_ai.usage.*`
  counts. Two honesty rules: **no model call means no `genAi` block at all**, and **an adapter that
  reports no usage leaves all five counts out**. `gen_ai.response.model` is not emitted — the
  harness
  reports the model a request asked for, never a distinct model that served it.
- **Fire-and-forget**: listener errors are swallowed and never affect the pipeline.
- TypeScript subscribers get typed payloads directly (the `declare module '@deepseek-ai/cordis'`
  augmentation ships with the package), or can reference the names via `PROMPT_OPTIMIZER_EVENTS`.
- No events for pass-through (`skipIfAlreadyOptimized` hit) or invalid input.

## Contributing

- Read **[AGENTS.md](AGENTS.md)** first: file responsibilities, hard constraints, naming rules, the
  glossary and the gate list all live there.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/); **a change
  under `src/` must ship the rebuilt `lib/` in the same commit**.
- Two documentation rules: feature and config changes are **mirrored in both languages**, and every
  command or path named in the docs must be greppable in the repository.
- Tests must run offline (mocked `llm` stream, no credentials).

## Security

- **No direct API calls, no credentials**: every model call goes through the harness `LLM` service,
  and tests never read `.credentials.yaml`.
- **Privacy**: the episode log persists behavioural metadata only (task type, duration, tokens,
  acceptance) — **never the instruction text**; `messageFeedback` records only the rating, the
  category and whether a note existed, and **the note text is never copied** into memory, the state
  file, an event or a log; instructions mined for evaluation are used **in memory only**.
- **Guardrails**: empty input errors out, oversized input is truncated, output below the length
  floor
  triggers a retry, and cancellation is handled at the UI layer.

## License

[MIT](LICENSE) — free to use, modify and distribute (including commercially). See the `LICENSE`
file.
