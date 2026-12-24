import type { FinishReason } from '@deepseek-ai/dsh-llm'
import type { StreamAssembler } from './compat/capability.js'
import { OptimizeError, OptimizeErrorCode } from './errors.js'

/**
 * Raised when a model call stops because the output hit `maxTokens`.
 * `partial` carries the text assembled before truncation — the resume
 * (断点续传) path appends it to the accumulated output and asks the next
 * call to continue from there. Re-exported from `./optimizer.js` (and
 * `index.js`) to keep the public API surface unchanged.
 */
export class MaxTokensError extends OptimizeError {
  /** The text produced before the `max-tokens` finish (empty when none). */
  readonly partial: string

  constructor(partial = '') {
    super(OptimizeErrorCode.MAX_TOKENS, 'prompt-optimizer: model output reached maxTokens')
    this.name = 'MaxTokensError'
    this.partial = partial
  }
}

/** Translate a terminal finish reason into a thrown error, or accept `stop`. Pure function. */
export function finishToError(finish: FinishReason): Error | undefined {
  const kind = (finish as { kind: string }).kind
  switch (finish.kind) {
    case 'stop':
      return undefined
    case 'error':
    case 'aborted': {
      // C-2 修复：统一为 OptimizeError（可被 instanceof 识别、errorCode 归因不落
      // UNKNOWN），harness 原始 code 经 detailCode 保留（message 含原文）。
      const error = new OptimizeError(
        OptimizeErrorCode.UNKNOWN,
        `prompt-optimizer: ${finish.failure.message}`,
      )
      Object.assign(error, { detailCode: finish.failure.code })
      return error
    }
    case 'max-tokens':
      return new MaxTokensError()
    case 'tool-calls':
      return new OptimizeError(OptimizeErrorCode.TOOL_CALL, 'prompt-optimizer: model unexpectedly requested a tool')
    default:
      return new OptimizeError(
        OptimizeErrorCode.UNSUPPORTED_FINISH,
        `prompt-optimizer: unsupported finish reason "${kind}"`,
      )
  }
}

/**
 * Concatenate the text blocks of a finished stream assembler. Pure function.
 *
 * Takes the structural {@link StreamAssembler} rather than the host's
 * `BlockAssembler` type: the assembler is resolved at runtime by the compat
 * loader (1.8.2), and a real host `BlockAssembler` satisfies this interface
 * unchanged.
 */
export function assembleStream(assembler: StreamAssembler): string {
  return assembler
    .blocks()
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
}

/**
 * Extended MaxTokensError that carries the partial output for resume (断点续传).
 * Created by optimizer.ts when handling max-tokens truncation, allowing safe
 * attachment of partial data without unsafe type assertions.
 */
export class MaxTokensErrorWithPartial extends MaxTokensError {
  constructor(
    partial: string,
    original: MaxTokensError
  ) {
    super(partial)
    this.name = 'MaxTokensErrorWithPartial'
    // Preserve original error's stack and cause information
    if (original.cause) {
      this.cause = original.cause
    }
  }
}

/** HTTP statuses that describe a transient provider condition. */
const TRANSIENT_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504])
/** Network error codes that describe a transient transport condition. */
const TRANSIENT_CODES = new Set([
  'ECONNRESET', 'ECONNABORTED', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND',
  'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT',
])
/** Message fragments for hosts that report neither status nor code. */
const TRANSIENT_MESSAGE = /(rate.?limit|too many requests|overloaded|temporarily unavailable|service unavailable|bad gateway|gateway timeout|internal server error|try again later|connection (?:reset|closed|timed out)|network (?:error|timeout))/i
/** Statuses/messages that must never be retried, however they are phrased. */
const PERMANENT_MESSAGE = /(unauthorized|forbidden|invalid api key|authentication|bad request|invalid request|not found|quota|billing)/i

/**
 * Classify a provider failure as transient (batch 4 P2): worth one more
 * attempt after a backoff. Shape-based like the timeout classifier —
 * status, code (including the `detailCode` `finishToError` preserves),
 * then message — because the host error type is not a typed surface.
 * Our own errors (timeout, max-tokens, validation…) are never transient:
 * retrying them here would double-spend against the pipeline's budgets.
 */
export function isTransientProviderError(error: unknown): boolean {
  if (error instanceof OptimizeError) {
    const detail = (error as { detailCode?: unknown }).detailCode
    return typeof detail === 'string' && isTransientShape(detail, error.message)
  }
  if (error === null || typeof error !== 'object') return false
  const record = error as { status?: unknown; statusCode?: unknown; code?: unknown; name?: unknown; message?: unknown }
  if (record.name === 'AbortError' || record.name === 'TimeoutReason') return false
  const status = typeof record.status === 'number' ? record.status
    : typeof record.statusCode === 'number' ? record.statusCode : undefined
  if (status !== undefined) return TRANSIENT_STATUSES.has(status) && !PERMANENT_MESSAGE.test(typeof record.message === 'string' ? record.message : '')
  const code = typeof record.code === 'string' ? record.code : ''
  const message = typeof record.message === 'string' ? record.message : ''
  return isTransientShape(code, message)
}

/** Shared code/message classification for raw and wrapped provider errors. */
function isTransientShape(code: string, message: string): boolean {
  if (PERMANENT_MESSAGE.test(message) || PERMANENT_MESSAGE.test(code)) return false
  if (TRANSIENT_CODES.has(code.toUpperCase())) return true
  const statusInCode = /^(\d{3})$/.exec(code.trim())
  if (statusInCode !== null) return TRANSIENT_STATUSES.has(Number(statusInCode[1]))
  return TRANSIENT_MESSAGE.test(message) || TRANSIENT_MESSAGE.test(code)
}
