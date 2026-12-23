/**
 * Runtime capability probing.
 *
 * The plugin deliberately does **not** gate on the harness version number — a
 * bump does not imply a contract change and a patch release can move an export
 * (the 1.8.1 `deepFreeze` incident was exactly that). It probes whether the
 * functions it actually calls are present and of the expected kind instead.
 *
 * Host types are always imported with a top-level `import type …`: under
 * `verbatimModuleSyntax` the inline `import { type X }` form survives as
 * `import {} from '…'`, which still fetches the host module at instantiation.
 * P1 fails the build if that regresses.
 * @module compat/capability
 * @see docs/compatibility.md §2
 */

import type { createUserMessage, ContentBlock, FinishReason, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { defineTool } from '@deepseek-ai/dsh-tools'
import { resolveConstructor, resolveExport } from './loader.js'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** User-role messages produced by this plugin (dsh 0.2 producer kind). */
    'prompt-optimizer': {
      kind: 'prompt-optimizer'
    }
  }
}

/**
 * Producer source for every user-role message this plugin builds.
 *
 * dsh 0.2 removed the shared catch-all `plugin` kind: `MessageSourceMap` is
 * merge-extensible and each producer declares its own `kind` (above), so the
 * attribution survives in the durable log instead of collapsing to `user`.
 * Consumers fall through unknown kinds, and `createUserMessage` does not
 * validate the tag at runtime.
 */
export const PROMPT_OPTIMIZER_MESSAGE_SOURCE = { kind: 'prompt-optimizer' } as const

/** The host function used to declare a tool. */
export type DefineToolFn = typeof defineTool
/** The host function used to build a user message block. */
export type CreateUserMessageFn = typeof createUserMessage

/**
 * Structural view of `@deepseek-ai/dsh-llm`'s `BlockAssembler` — only the
 * members this plugin calls. Kept structural (rather than importing the class
 * type) so the assembler can be produced by the loader; the host class
 * satisfies it as-is, which keeps the existing tests passing a real
 * `BlockAssembler` unchanged.
 */
export interface StreamAssembler {
  /** Feed one raw chunk, in stream order. */
  push(chunk: StreamChunk): void
  /** All blocks assembled so far. */
  blocks(): ContentBlock[]
  /** Terminal finish reason (`{ kind: 'stop' }` when the stream ended without one). */
  readonly finish: FinishReason
}

/** Constructor of a {@link StreamAssembler}. */
export type StreamAssemblerCtor = new () => StreamAssembler

/** Host capabilities the plugin needs, each independently optional. */
export interface Capabilities {
  /** `defineTool` from `@deepseek-ai/dsh-tools`. */
  readonly defineTool: DefineToolFn | null
  /** `createUserMessage` from `@deepseek-ai/dsh-llm`. */
  readonly createUserMessage: CreateUserMessageFn | null
  /** `BlockAssembler` constructor from `@deepseek-ai/dsh-llm`. */
  readonly BlockAssembler: StreamAssemblerCtor | null
}

/** Package + export names, kept in one place so tests can assert on them. */
export const CAPABILITY_SOURCES = {
  defineTool: ['@deepseek-ai/dsh-tools', 'defineTool'],
  createUserMessage: ['@deepseek-ai/dsh-llm', 'createUserMessage'],
  BlockAssembler: ['@deepseek-ai/dsh-llm', 'BlockAssembler'],
} as const

/**
 * Resolve every host capability once. Missing entries come back as `null`;
 * the caller decides what to disable (see {@link DEGRADATION_NOTES}).
 */
export function probeCapabilities(): Capabilities {
  const [toolsPkg, defineToolName] = CAPABILITY_SOURCES.defineTool
  const [llmPkg, createUserMessageName] = CAPABILITY_SOURCES.createUserMessage
  const [assemblerPkg, assemblerName] = CAPABILITY_SOURCES.BlockAssembler
  return {
    defineTool: resolveExport<DefineToolFn>(toolsPkg, defineToolName, 'function'),
    createUserMessage: resolveExport<CreateUserMessageFn>(llmPkg, createUserMessageName, 'function'),
    BlockAssembler: resolveConstructor<StreamAssembler>(assemblerPkg, assemblerName),
  }
}

/** One-line status per capability, e.g. `defineTool=ok BlockAssembler=MISSING`. */
export function formatCapabilitySummary(caps: Capabilities): string {
  return [
    `defineTool=${caps.defineTool === null ? 'MISSING' : 'ok'}`,
    `createUserMessage=${caps.createUserMessage === null ? 'MISSING' : 'ok'}`,
    `BlockAssembler=${caps.BlockAssembler === null ? 'MISSING' : 'ok'}`,
  ].join(' ')
}

/** Feature that a missing capability switches off. */
export interface Degradation {
  /** Capability key that is absent. */
  readonly capability: keyof Capabilities
  /** Feature that stops working. */
  readonly feature: string
  /** What still works, so the log line is actionable rather than alarming. */
  readonly stillWorks: string
}

/** Static truth table: missing capability → disabled feature → surviving surface. */
export const DEGRADATION_NOTES: readonly Degradation[] = [
  {
    capability: 'defineTool',
    feature: 'the `prompt_optimize` tool is not registered',
    stillWorks: 'the `/optimize` command and the input-box button still work',
  },
  {
    capability: 'createUserMessage',
    feature: 'autoOptimize prefix replacement is disabled',
    stillWorks: 'manual optimization, commands and the input-box button still work',
  },
  {
    capability: 'BlockAssembler',
    feature: 'streamed optimization cannot be assembled',
    stillWorks: 'nothing — `/optimize` reports UNSUPPORTED_ENV instead of failing silently',
  },
]

/** Degradations implied by `caps`, in {@link DEGRADATION_NOTES} order. */
export function describeDegradations(caps: Capabilities): Degradation[] {
  return DEGRADATION_NOTES.filter((note) => caps[note.capability] === null)
}

/**
 * Single startup log line. Always emitted once, so a degraded start is
 * discoverable instead of silent (degradation is otherwise invisible).
 */
export function formatCompatReport(caps: Capabilities): string {
  const summary = formatCapabilitySummary(caps)
  const degraded = describeDegradations(caps)
  if (degraded.length === 0) {
    return `prompt-optimizer: host compat ok (${summary})`
  }
  const details = degraded.map((d) => `${d.capability}: ${d.feature}; ${d.stillWorks}`).join(' | ')
  return `prompt-optimizer: host compat DEGRADED (${summary}) — ${details}`
}
