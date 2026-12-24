import { PromptOptimizerService } from './optimizer.js';
/** Loader-diagnostic plugin name. */
export declare const name = "prompt-optimizer";
/**
 * Services required before the plugin loads.
 *
 * 1.8.2: reduced from `['llm','tools','systemPrompt','commands']` to the one
 * service the plugin genuinely cannot work without. The rest are injected per
 * feature through `ctx.inject()` inside `PromptOptimizerService`, so a harness
 * service rename disables a single feature instead of the whole plugin.
 */
export declare const inject: string[];
export { Config, LIVE_CONFIG_KEYS } from './config.js';
export type { Config as ConfigType, PromptExample } from './config.js';
export { BUILTIN_EXAMPLE_INPUTS, EVAL_CONTAMINATION_SOURCES, EXAMPLE_CONTAINMENT_THRESHOLD, SCENE_REFERENCE_TEXTS, buildIteratePrompt, buildOptimizePrompt, detectLanguage, detectTaskType, isJapanese, META_ITERATE, META_ITERATE_EN, META_PROMPT } from './meta.js';
export type { MetaLanguage, TaskType } from './meta.js';
import { OptimizeErrorCode as OptimizeErrorCodeValue } from './errors.js';
export { OptimizeError, OPTIMIZE_ERROR_TEXT, OPTIMIZE_ERROR_GUIDE, INCOMPLETE_SECTIONS_MESSAGE, metaContentMessage, plainHeadingsMessage, thinOutputMessage, thinSectionsMessage } from './errors.js';
export declare const OptimizeErrorCode: {
    readonly EMPTY_INPUT: 'EMPTY_INPUT';
    readonly NO_MODEL_ROUTE: 'NO_MODEL_ROUTE';
    readonly TIMEOUT: 'TIMEOUT';
    readonly MAX_TOKENS: 'MAX_TOKENS';
    readonly TOO_MANY_CALLS: 'TOO_MANY_CALLS';
    readonly BUDGET_EXCEEDED: 'BUDGET_EXCEEDED';
    readonly MISSING_SECTIONS: 'MISSING_SECTIONS';
    readonly THIN_SECTIONS: 'THIN_SECTIONS';
    readonly THIN_OUTPUT: 'THIN_OUTPUT';
    readonly HEADINGS_IN_PLAIN: 'HEADINGS_IN_PLAIN';
    readonly GOAL_MISALIGNED: 'GOAL_MISALIGNED';
    readonly VARIABLES_MISSING: 'VARIABLES_MISSING';
    readonly META_CONTENT: 'META_CONTENT';
    readonly TOOL_CALL: 'TOOL_CALL';
    readonly UNSUPPORTED_FINISH: 'UNSUPPORTED_FINISH';
    readonly NO_TEXT: 'NO_TEXT';
    readonly UNSUPPORTED_ENV: 'UNSUPPORTED_ENV';
    readonly UNKNOWN: 'UNKNOWN';
};
export type OptimizeErrorCode = (typeof OptimizeErrorCodeValue)[keyof typeof OptimizeErrorCodeValue];
export { MaxTokensError, PromptOptimizerService, PROMPT_OPTIMIZER_TIMEOUT_CODE } from './optimizer.js';
export type { OptimizeOptions, OptimizeResult, OptimizeStage } from './optimizer.js';
export { PROMPT_OPTIMIZER_EVENTS, toLearningSignal } from './events.js';
export type { LearningSignal, OptimizeMethod, OptimizeOutcomePayload, OptimizeStartPayload } from './events.js';
export { ACTIVE_SLICE_PERCENT, ARMS, LEARNING_MAX_BUCKETS, armKey, armTemperatureBias, bucketOf, clampTemperature, createLearningState, decide, lengthBucketOf, loadLearningState, observe, parseArm, parseLearningState, posteriorMean, rewardOf, warmupFromScores, } from './learning.js';
export type { Arm, BanditDecision, BetaStat, DecideOptions, LearningMode, LearningProfile, LearningLocal, LearningState, LengthBucket, } from './learning.js';
export { SEMANTIC_DEFAULT_THRESHOLD, semanticMatch } from './cache.js';
export type { SemanticScorer } from './cache.js';
export { adviseFromRuns, formatMetaAdvice } from './metaopt.js';
export type { MetaAdvice, MetaAdviceReport } from './metaopt.js';
export { renderOptimizeResult } from './tool.js';
export { AUTO_OPTIMIZE_NOTE, AUTO_OPTIMIZE_NOTE_EN, isTriggered, messageText, optimizedMessage, registerAutoOptimizeHook } from './hook.js';
export { missingVariables, scanVariables, variableBlock, variableDiagnosis } from './variables.js';
export { describeDegradations, formatCompatReport, probeCapabilities } from './compat/index.js';
export type { Capabilities, Degradation } from './compat/index.js';
export { buildContextBlock, contextMessageRole, contextMessageText, gatherConversationContext, sessionCacheScope, sessionIdFromAgent } from './context.js';
export { dataFenceMarker, fenceData } from './fence.js';
export type { ContextMessage, GatherContextOptions } from './context.js';
export { buildSituationProfile, detectMeasurable, detectTaskSubtype, goalAlignment, goalDrift, mergeGoals, renderSituationBlock, subtypeLabel } from './situation.js';
export type { GoalDrift, GoalProfile, RoleProfile, SituationProfile, SituationProfileLevel, TaskProfile, TaskSubtype } from './situation.js';
export { registerOptimizeCommand } from './command.js';
export { configureSettingsPage } from './settings.js';
export type { SettingsPage } from './settings.js';
export { adoptLiveConfig, followVolatileUpdates, isVolatileRef, plainConfig, VOLATILE_UPDATE_EVENT } from './live-config.js';
export type { VolatileRef } from './live-config.js';
export { formatStatus } from './status.js';
export type { StatusSnapshot, StatusEvent } from './status.js';
export { selectCandidatePure, selectPairwise, scoreCandidates, candidateTemperature, structuralScore, formatSelection, selectionToken } from './select.js';
export type { Candidate, CandidateGate, CandidateJudge, CandidateScore, PairwiseCompareFn, PairwiseMatch, SelectionSummary } from './select.js';
export { feedbackBias, feedbackItems, formatFeedback, mergeItems, normalizeItem } from './feedback.js';
export type { FeedbackLedger, MessageFeedbackLike } from './feedback.js';
export { DEFAULT_TEMPLATES, validateTemplateSet } from './templates.js';
export type { TemplateSet } from './templates.js';
export { assertInput, estimateTokens, hasAllSections, hasOptimizedSections, hasSubstantialContent, hasValidSections, REQUIRED_SECTIONS, sectionBody, truncateByTokens, truncateInput, } from './validate.js';
export default PromptOptimizerService;
export { EVAL_JUDGE_COMPLETE_RATE_MIN, EVAL_LENGTH_BUDGET_TOLERANCE, GOLDEN_SET, GOLDEN_SET_VERSION, INJECTION_PROBES, WEAK_REFERENCE, buildRun, compareEvalAb, evalAbToken, formatEvalAb, calibratesAsExpected, checkDeterministic, compareToBaseline, contaminationViolations, deterministicPasses, evalCasesDigest, evalConfigFingerprint, evalTextHash, evalVerdictToken, formatEvalComparison, formatEvalRun, normalizeForCanary, selectCases, } from './eval.js';
export type { CaseResult, ContaminationViolation, DeterministicResult, EvalCalls, EvalCase, EvalComparison, EvalComparisonOptions, EvalFingerprintInput, EvalOutputStyle, EvalRun, } from './eval.js';
export { DEFAULT_RUBRIC, JUDGE_MAX_TOKENS, aggregateJudge, applicableDimensions, buildJudgeSystem, buildJudgeUser, buildPairwiseSystem, buildPairwiseUser, parseJudgeReport, parsePairwiseVerdict, resolveRubric, } from './judge.js';
export type { DimensionScore, JudgeContract, JudgeReport, PairwiseVerdict, RubricDimension } from './judge.js';
export { buildFocusBrief, buildPatchPlan, focusBriefIsEmpty, renderFocusBrief, renderPatchPlan } from './focus.js';
export type { FocusBrief, PatchPlanItem } from './focus.js';
export { bigramContainment } from './cache.js';
export { expandReferences, hasCurrentSessionToken, hasReferenceToken, isSensitiveFileName } from './references.js';
export type { ExpandedReference, ReferenceExpansion, ReferenceExpansionOptions, ReferenceRejectReason, RejectedReference, } from './references.js';
export { buildClarifyingQuestions, clarifyAnswersBlock } from './clarify.js';
export { isTransientProviderError } from './llm.js';
export { deriveSessionContext } from './context.js';
export { RESERVED_SHORTCUTS, matchesShortcut, parseShortcut, validateShortcut } from './shortcut.js';
export type { ParsedShortcut, ShortcutEventLike, ShortcutValidation } from './shortcut.js';
export { HISTORY_ENTRY_MAX_CHARS, HISTORY_MAX_ENTRIES, appendHistory, historyEntryId, historyPreview, makeHistoryEntry, parseHistoryEntries, toggleFavorite, } from './history.js';
export type { PromptHistoryEntry } from './history.js';
