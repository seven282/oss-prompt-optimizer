import { PromptOptimizerService } from './optimizer.js'

/** Loader-diagnostic plugin name. */
export const name = 'prompt-optimizer'
/**
 * Services required before the plugin loads.
 *
 * 1.8.2: reduced from `['llm','tools','systemPrompt','commands']` to the one
 * service the plugin genuinely cannot work without. The rest are injected per
 * feature through `ctx.inject()` inside `PromptOptimizerService`, so a harness
 * service rename disables a single feature instead of the whole plugin.
 */
export const inject = ['llm']

export { Config, LIVE_CONFIG_KEYS } from './config.js'
export type { Config as ConfigType, PromptExample } from './config.js'
export { BUILTIN_EXAMPLE_INPUTS, EVAL_CONTAMINATION_SOURCES, EXAMPLE_CONTAINMENT_THRESHOLD, SCENE_REFERENCE_TEXTS, buildIteratePrompt, buildOptimizePrompt, detectLanguage, detectTaskType, isJapanese, META_ITERATE, META_ITERATE_EN, META_PROMPT } from './meta.js'
export type { MetaLanguage, TaskType } from './meta.js'
import { OptimizeErrorCode as OptimizeErrorCodeValue } from './errors.js'
export { OptimizeError, OPTIMIZE_ERROR_TEXT, OPTIMIZE_ERROR_GUIDE, INCOMPLETE_SECTIONS_MESSAGE, metaContentMessage, plainHeadingsMessage, thinOutputMessage, thinSectionsMessage } from './errors.js'
// 声明式同名导出:value/type 双面(该 TS 配置下 re-export 同名会 TS2300)。
export const OptimizeErrorCode = OptimizeErrorCodeValue
export type OptimizeErrorCode = (typeof OptimizeErrorCodeValue)[keyof typeof OptimizeErrorCodeValue]
export { MaxTokensError, PromptOptimizerService, PROMPT_OPTIMIZER_TIMEOUT_CODE } from './optimizer.js'
export type { OptimizeOptions, OptimizeResult, OptimizeStage } from './optimizer.js'
export { PROMPT_OPTIMIZER_EVENTS, toLearningSignal } from './events.js'
export type { LearningSignal, OptimizeMethod, OptimizeOutcomePayload, OptimizeStartPayload } from './events.js'
export {
  ACTIVE_SLICE_PERCENT, ARMS, LEARNING_MAX_BUCKETS,
  armKey, armTemperatureBias, bucketOf, clampTemperature, createLearningState, decide,
  lengthBucketOf, loadLearningState, observe, parseArm, parseLearningState, posteriorMean,
  rewardOf, warmupFromScores,
} from './learning.js'
export type {
  Arm, BanditDecision, BetaStat, DecideOptions, LearningMode, LearningProfile,
  LearningLocal, LearningState, LengthBucket,
} from './learning.js'
export { SEMANTIC_DEFAULT_THRESHOLD, semanticMatch } from './cache.js'
export type { SemanticScorer } from './cache.js'
export { adviseFromRuns, formatMetaAdvice } from './metaopt.js'
export type { MetaAdvice, MetaAdviceReport } from './metaopt.js'
export { renderOptimizeResult } from './tool.js'
export { AUTO_OPTIMIZE_NOTE, AUTO_OPTIMIZE_NOTE_EN, isTriggered, messageText, optimizedMessage, registerAutoOptimizeHook } from './hook.js'
export { missingVariables, scanVariables, variableBlock, variableDiagnosis } from './variables.js'
// 1.8.2 (方案 D) 兼容层：能力探测结果可供宿主状态页/命令展示，也让发布前的
// preflight 能在真实环境里断言"哪些功能处于降级"。
export { describeDegradations, formatCompatReport, probeCapabilities } from './compat/index.js'
export type { Capabilities, Degradation } from './compat/index.js'
export { buildContextBlock, contextMessageRole, contextMessageText, gatherConversationContext, sessionCacheScope, sessionIdFromAgent } from './context.js'
export { dataFenceMarker, fenceData } from './fence.js'
export type { ContextMessage, GatherContextOptions } from './context.js'
export { buildSituationProfile, detectMeasurable, detectTaskSubtype, goalAlignment, goalDrift, mergeGoals, renderSituationBlock, subtypeLabel } from './situation.js'
export type { GoalDrift, GoalProfile, RoleProfile, SituationProfile, SituationProfileLevel, TaskProfile, TaskSubtype } from './situation.js'
export { registerOptimizeCommand } from './command.js'
export { configureSettingsPage } from './settings.js'
export type { SettingsPage } from './settings.js'
// 1.13.1: the volatile-config handshake is pure data work, exported so a host —
// or a test — can reproduce it without going through the service.
export { adoptLiveConfig, followVolatileUpdates, isVolatileRef, plainConfig, VOLATILE_UPDATE_EVENT } from './live-config.js'
export type { VolatileRef } from './live-config.js'
export { formatStatus } from './status.js'
export type { StatusSnapshot, StatusEvent } from './status.js'
// 1.12.0: the best-of-N ranking rules and the host-feedback counters are pure
// functions, exported so a deployment can reason about (or test) the exact
// gates a candidate must clear without going through the service.
export { selectCandidatePure, selectPairwise, scoreCandidates, candidateTemperature, structuralScore, formatSelection, selectionToken } from './select.js'
export type { Candidate, CandidateGate, CandidateJudge, CandidateScore, PairwiseCompareFn, PairwiseMatch, SelectionSummary } from './select.js'
export { feedbackBias, feedbackItems, formatFeedback, mergeItems, normalizeItem } from './feedback.js'
export type { FeedbackLedger, MessageFeedbackLike } from './feedback.js'
export { DEFAULT_TEMPLATES, validateTemplateSet } from './templates.js'
export type { TemplateSet } from './templates.js'
export {
  assertInput,
  estimateTokens,
  hasAllSections,
  hasOptimizedSections,
  hasSubstantialContent,
  hasValidSections,
  REQUIRED_SECTIONS,
  sectionBody,
  truncateByTokens,
  truncateInput,
} from './validate.js'

export default PromptOptimizerService

// P-B eval credibility: the golden set, decontamination gate, judge contract
// and comparability rules are pure functions, exported so a deployment (and
// preflight P10) can audit exactly what a run measured.
export {
  EVAL_JUDGE_COMPLETE_RATE_MIN,
  EVAL_LENGTH_BUDGET_TOLERANCE,
  GOLDEN_SET,
  GOLDEN_SET_VERSION,
  INJECTION_PROBES,
  WEAK_REFERENCE,
  buildRun,
  compareEvalAb,
  evalAbToken,
  formatEvalAb,
  calibratesAsExpected,
  checkDeterministic,
  compareToBaseline,
  contaminationViolations,
  deterministicPasses,
  evalCasesDigest,
  evalConfigFingerprint,
  evalTextHash,
  evalVerdictToken,
  formatEvalComparison,
  formatEvalRun,
  normalizeForCanary,
  selectCases,
} from './eval.js'
export type {
  CaseResult,
  ContaminationViolation,
  DeterministicResult,
  EvalCalls,
  EvalCase,
  EvalComparison,
  EvalComparisonOptions,
  EvalFingerprintInput,
  EvalOutputStyle,
  EvalRun,
} from './eval.js'
export {
  DEFAULT_RUBRIC,
  JUDGE_MAX_TOKENS,
  aggregateJudge,
  applicableDimensions,
  buildJudgeSystem,
  buildJudgeUser,
  buildPairwiseSystem,
  buildPairwiseUser,
  parseJudgeReport,
  parsePairwiseVerdict,
  resolveRubric,
} from './judge.js'
export type { DimensionScore, JudgeContract, JudgeReport, PairwiseVerdict, RubricDimension } from './judge.js'

// P-D: Focus Brief + patch plan are pure layers, exported so a deployment
// can preview the checklist a run would inject before enabling it.
export { buildFocusBrief, buildPatchPlan, focusBriefIsEmpty, renderFocusBrief, renderPatchPlan } from './focus.js'
export type { FocusBrief, PatchPlanItem } from './focus.js'
export { bigramContainment } from './cache.js'

// Batch 4: reference expansion and clarifying questions are pure,
// auditable layers — exported so a deployment can preview exactly what
// a token would expand to (or be rejected as) before enabling it.
export { expandReferences, hasCurrentSessionToken, hasReferenceToken, isSensitiveFileName } from './references.js'
export type {
  ExpandedReference,
  ReferenceExpansion,
  ReferenceExpansionOptions,
  ReferenceRejectReason,
  RejectedReference,
} from './references.js'
export { buildClarifyingQuestions, clarifyAnswersBlock } from './clarify.js'
export { isTransientProviderError } from './llm.js'
export { deriveSessionContext } from './context.js'

// Batch 5: shortcut parsing and opt-in history are pure layers, exported
// so a deployment can validate a binding / audit caps without the service.
export { RESERVED_SHORTCUTS, matchesShortcut, parseShortcut, validateShortcut } from './shortcut.js'
export type { ParsedShortcut, ShortcutEventLike, ShortcutValidation } from './shortcut.js'
export {
  HISTORY_ENTRY_MAX_CHARS, HISTORY_MAX_ENTRIES,
  appendHistory, historyEntryId, historyPreview, makeHistoryEntry, parseHistoryEntries, toggleFavorite,
} from './history.js'
export type { PromptHistoryEntry } from './history.js'
