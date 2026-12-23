/**
 * Machine-readable error codes for the prompt-optimizer capability. Every
 * failure path — the loud `OptimizeError` throws and the graceful
 * `OptimizeResult.errorCode` fallback field — shares this vocabulary so
 * callers (commands, tools, other plugins) can react programmatically
 * instead of matching on message text.
 */

/** Stable, typed error-code vocabulary. */
export const OptimizeErrorCode = {
  /** The instruction was empty or not a string. */
  EMPTY_INPUT: 'EMPTY_INPUT',
  /** No model route could be resolved (incomplete config pair / no default model). */
  NO_MODEL_ROUTE: 'NO_MODEL_ROUTE',
  /** The per-call deadline elapsed before the model call finished. */
  TIMEOUT: 'TIMEOUT',
  /** The model output hit `maxTokens`. */
  MAX_TOKENS: 'MAX_TOKENS',
  /** The unified call budget (`maxCalls`) was exhausted. */
  TOO_MANY_CALLS: 'TOO_MANY_CALLS',
  /**
   * The cumulative token budget of one optimization (`maxTotalTokens`,
   * 1.6.8 D1) ran out — expansion jumps and validation retries stop and the
   * best result so far degrades as usual.
   */
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  /** The output was missing one or more required sections. */
  MISSING_SECTIONS: 'MISSING_SECTIONS',
  /** A section body was shorter than `minSectionChars`. */
  THIN_SECTIONS: 'THIN_SECTIONS',
  /** A plain-style output was shorter than `minSectionChars`. */
  THIN_OUTPUT: 'THIN_OUTPUT',
  /** A plain-style output still carried four-section headings. */
  HEADINGS_IN_PLAIN: 'HEADINGS_IN_PLAIN',
  /** The output dropped the instruction's goal or a constraint (situation alignment). */
  GOAL_MISALIGNED: 'GOAL_MISALIGNED',
  /** The output dropped or renamed a `{{变量}}` from the user's draft (P-C). */
  VARIABLES_MISSING: 'VARIABLES_MISSING',
  /**
   * The output carried meta/methodology content (optimization criteria,
   * "core constraint logic", a summary section) instead of only the
   * optimized prompt itself (1.6.3 purity gate).
   */
  META_CONTENT: 'META_CONTENT',
  /** The model unexpectedly requested a tool call. */
  TOOL_CALL: 'TOOL_CALL',
  /** The model returned an unrecognized finish reason. */
  UNSUPPORTED_FINISH: 'UNSUPPORTED_FINISH',
  /** The model produced no text at all. */
  NO_TEXT: 'NO_TEXT',
  /**
   * The host does not expose a capability this operation needs (1.8.2). The
   * plugin probes host packages at startup instead of importing them
   * statically, so a harness upgrade that drops an export disables one
   * feature — and says so — rather than taking the process down.
   */
  UNSUPPORTED_ENV: 'UNSUPPORTED_ENV',
  /** Any other failure not covered above. */
  UNKNOWN: 'UNKNOWN',
} as const

/** Union of all stable error codes. */
export type OptimizeErrorCode = (typeof OptimizeErrorCode)[keyof typeof OptimizeErrorCode]

/** An error carrying a stable machine-readable code. */
export class OptimizeError extends Error {
  constructor(
    readonly code: OptimizeErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'OptimizeError'
  }
}

/** Command-facing Chinese text per error code (stable, caller-rendered). */
export const OPTIMIZE_ERROR_TEXT: Record<OptimizeErrorCode, string> = {
  [OptimizeErrorCode.EMPTY_INPUT]: 'prompt-optimize: 指令不能为空',
  [OptimizeErrorCode.NO_MODEL_ROUTE]: 'prompt-optimize: 未配置模型路由，请配置 provider/model 或挂载 agentDefaultModel 服务',
  [OptimizeErrorCode.TIMEOUT]: 'prompt-optimize: 优化超时，请稍后重试或调大 timeoutMs',
  [OptimizeErrorCode.MAX_TOKENS]: 'prompt-optimize: 输出超出长度上限（已按 maxTokenRetryFactor 自动扩容至 maxTokensCap 仍不够），请调大 maxTokens 或 maxTokensCap',
  [OptimizeErrorCode.TOO_MANY_CALLS]: 'prompt-optimize: 优化调用次数已达上限（maxCalls），请调大 maxCalls 或精简输入',
  [OptimizeErrorCode.BUDGET_EXCEEDED]: 'prompt-optimize: 优化累计 token 消耗已达上限（maxTotalTokens），请调大 maxTotalTokens 或精简输入',
  [OptimizeErrorCode.MISSING_SECTIONS]: 'prompt-optimize: 模型输出缺少必需段落（## Role / ## Task / ## Context / ## Format）',
  [OptimizeErrorCode.THIN_SECTIONS]: 'prompt-optimize: 模型输出的段落内容过短',
  [OptimizeErrorCode.THIN_OUTPUT]: 'prompt-optimize: 模型输出的内容过短',
  [OptimizeErrorCode.HEADINGS_IN_PLAIN]: 'prompt-optimize: 模型输出包含小节标题（plain 模式不应出现 ## Role 等标题）',
  [OptimizeErrorCode.GOAL_MISALIGNED]: 'prompt-optimize: 模型输出丢失了原始指令的目标或约束，请重试',
  [OptimizeErrorCode.VARIABLES_MISSING]: 'prompt-optimize: 模型输出丢失或改名了草稿中的 {{变量}}，请重试',
  [OptimizeErrorCode.META_CONTENT]: 'prompt-optimize: 模型输出包含解释性/方法论内容，仅允许输出优化后的提示词本身',
  [OptimizeErrorCode.TOOL_CALL]: 'prompt-optimize: 模型意外请求调用工具',
  [OptimizeErrorCode.UNSUPPORTED_FINISH]: 'prompt-optimize: 模型返回了不支持的结束原因',
  [OptimizeErrorCode.NO_TEXT]: 'prompt-optimize: 模型未输出任何文本',
  [OptimizeErrorCode.UNSUPPORTED_ENV]: 'prompt-optimize: 当前宿主缺少本功能所需的接口（模型输出装配/消息构造），该功能已自动关闭',
  [OptimizeErrorCode.UNKNOWN]: 'prompt-optimize: 未知错误',
}

/** One row of the user-facing error guide (batch 3, M13). */
export interface OptimizeErrorGuide {
  /** What went wrong, in plain language. */
  causeZh: string
  causeEn: string
  /** What the user can do next. */
  actionZh: string
  actionEn: string
  /** Whether the ✨ draft is guaranteed untouched on this failure. */
  draftKept: boolean
  /** Whether retrying as-is can plausibly succeed. */
  retryable: boolean
  /** Whether the settings panel can fix the cause. */
  settingsFixable: boolean
}

/**
 * Error-code → cause → action table, shared by the client error card and the
 * README troubleshooting section. Host-side failures with no plugin code
 * (engines rejection, wrong profile install) surface as `UNKNOWN` with the
 * host's own text; the UNKNOWN row points at version/profile checks.
 */
export const OPTIMIZE_ERROR_GUIDE: Record<OptimizeErrorCode, OptimizeErrorGuide> = {
  [OptimizeErrorCode.EMPTY_INPUT]: { causeZh: '指令为空', causeEn: 'The instruction is empty', actionZh: '输入指令后再优化', actionEn: 'Type an instruction first', draftKept: true, retryable: false, settingsFixable: false },
  [OptimizeErrorCode.NO_MODEL_ROUTE]: { causeZh: '没有可用的模型路由（provider/model 只填了一个，或宿主没有默认模型）', causeEn: 'No model route (provider/model half-filled, or the host has no default model)', actionZh: '在设置面板高级区成对填写 provider/model，或清空两者跟随宿主默认模型', actionEn: 'Fill provider and model together in the settings advanced section, or clear both to follow the host default', draftKept: true, retryable: true, settingsFixable: true },
  [OptimizeErrorCode.TIMEOUT]: { causeZh: '单次模型调用超过超时预算', causeEn: 'A model call exceeded the timeout budget', actionZh: '重试，或在设置面板高级区调大 timeoutMs', actionEn: 'Retry, or raise timeoutMs in the settings advanced section', draftKept: true, retryable: true, settingsFixable: true },
  [OptimizeErrorCode.MAX_TOKENS]: { causeZh: '输出超过长度上限且自动扩容仍不够', causeEn: 'Output exceeded the length cap even after auto-expansion', actionZh: '精简输入，或在 cordis.patch.yml 调大 maxTokens/maxTokensCap 后重启', actionEn: 'Shorten the input, or raise maxTokens/maxTokensCap in cordis.patch.yml and restart', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.TOO_MANY_CALLS]: { causeZh: '优化调用次数达到上限', causeEn: 'The optimization call budget was exhausted', actionZh: '精简输入后重试，或调大 maxCalls 后重启', actionEn: 'Shorten the input and retry, or raise maxCalls and restart', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.BUDGET_EXCEEDED]: { causeZh: '累计 token 消耗达到上限', causeEn: 'The cumulative token budget was exhausted', actionZh: '精简输入后重试，或调大 maxTotalTokens 后重启', actionEn: 'Shorten the input and retry, or raise maxTotalTokens and restart', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.MISSING_SECTIONS]: { causeZh: '模型输出缺少必需段落', causeEn: 'The model output is missing required sections', actionZh: '直接重试；反复出现可换模型或改输出形态', actionEn: 'Retry; if it repeats, switch model or output style', draftKept: true, retryable: true, settingsFixable: true },
  [OptimizeErrorCode.THIN_SECTIONS]: { causeZh: '模型输出段落过短', causeEn: 'The model output sections are too thin', actionZh: '补充指令细节后重试', actionEn: 'Add detail to the instruction and retry', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.THIN_OUTPUT]: { causeZh: '模型输出过短', causeEn: 'The model output is too thin', actionZh: '补充指令细节后重试', actionEn: 'Add detail to the instruction and retry', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.HEADINGS_IN_PLAIN]: { causeZh: '纯文本模式下输出带了小节标题', causeEn: 'The plain-style output carried section headings', actionZh: '直接重试', actionEn: 'Retry', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.GOAL_MISALIGNED]: { causeZh: '输出丢失了原始目标或约束', causeEn: 'The output dropped the original goal or a constraint', actionZh: '直接重试，或把目标写得更明确', actionEn: 'Retry, or state the goal more explicitly', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.VARIABLES_MISSING]: { causeZh: '输出丢失或改名了草稿变量', causeEn: 'The output dropped or renamed a draft variable', actionZh: '直接重试', actionEn: 'Retry', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.META_CONTENT]: { causeZh: '输出混入了解释性内容', causeEn: 'The output mixed in explanatory content', actionZh: '直接重试', actionEn: 'Retry', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.TOOL_CALL]: { causeZh: '模型意外请求调用工具', causeEn: 'The model unexpectedly requested a tool call', actionZh: '直接重试；反复出现可换模型', actionEn: 'Retry; if it repeats, switch model', draftKept: true, retryable: true, settingsFixable: true },
  [OptimizeErrorCode.UNSUPPORTED_FINISH]: { causeZh: '模型返回了不支持的结束原因', causeEn: 'The model returned an unsupported finish reason', actionZh: '直接重试；反复出现可换模型', actionEn: 'Retry; if it repeats, switch model', draftKept: true, retryable: true, settingsFixable: true },
  [OptimizeErrorCode.NO_TEXT]: { causeZh: '模型未输出文本', causeEn: 'The model produced no text', actionZh: '直接重试', actionEn: 'Retry', draftKept: true, retryable: true, settingsFixable: false },
  [OptimizeErrorCode.UNSUPPORTED_ENV]: { causeZh: '当前宿主缺少本功能所需的接口', causeEn: 'The host lacks an interface this feature needs', actionZh: '升级 DeepSeek Harness 到兼容版本后重试', actionEn: 'Upgrade DeepSeek Harness to a compatible version and retry', draftKept: true, retryable: false, settingsFixable: false },
  [OptimizeErrorCode.UNKNOWN]: { causeZh: '宿主或模型服务返回了未分类错误（也可能是版本不兼容或装错 profile）', causeEn: 'The host or model service returned an unclassified error (possibly a version mismatch or wrong-profile install)', actionZh: '看错误原文；核对 dsh 版本与安装 profile（web/桌面）后重试', actionEn: 'Read the original error; check the dsh version and install profile (web/desktop), then retry', draftKept: true, retryable: true, settingsFixable: false },
}

// ---------------------------------------------------------------------------
// Validation failure messages — co-located with error codes for cohesion.
// Originally lived in validate.ts; moved here (1.6.9) to separate "what went
// wrong" (errors.ts) from "how to detect it" (validate.ts).
// ---------------------------------------------------------------------------

/** Stable failure message when a plain-style output was shorter than `minSectionChars`. */
export function thinOutputMessage(minChars: number): string {
  return `optimized prompt has fewer than ${minChars} meaningful characters`
}

/** Stable failure message when a plain-style output carries section headings. */
export function plainHeadingsMessage(): string {
  return 'optimized prompt contains section headings (## Role / ## Task / ## Context / ## Format or 【】/###/bold labels) in plain style'
}

/** Stable failure message when the output carries meta/methodology content. */
export function metaContentMessage(): string {
  return 'optimized prompt contains meta/methodology content (e.g. "优化标准", "核心约束逻辑", a "总结：" afterword) — only the prompt itself is allowed'
}

/** Stable failure message when the model omits one or more sections. */
export const INCOMPLETE_SECTIONS_MESSAGE =
  'optimized prompt is missing one or more required sections (## Role / ## Task / ## Context / ## Format)'

/** Stable failure message when a section body is empty or too short. */
export function thinSectionsMessage(minChars: number): string {
  return `optimized prompt has a section with fewer than ${minChars} meaningful characters`
}
