/**
 * The optimizer meta-prompt, in two languages: `META_PROMPT` (zh) and
 * `META_PROMPT_EN` (en), selected by `buildOptimizePrompt`'s `metaLanguage`
 * argument. Both keep the same `{{...}}` tokens, so the substitution chain is
 * shared.
 *
 * Substitutions: `{{原始指令}}` is the raw instruction; `{{语言规则}}`,
 * `{{额外要求}}`, `{{示例}}`, `{{任务类型}}`, `{{长度预算}}`, `{{情境画像}}`
 * and `{{上下文信息}}` are optional and empty when their condition is off;
 * `{{输出结构}}` and `{{自查}}` depend on `outputStyle`. The
 * instruction-is-data rule is the injection guardrail.
 *
 * @module meta
 */
/** The language of the role document (the optimizer's system prompt). */
export type MetaLanguage = 'zh' | 'en';
/**
 * Whether the text reads as Japanese: kana make up at least 10% of the
 * non-whitespace characters (a stray kana quoted inside Chinese text does
 * not flip the verdict). P-C decision: Japanese keeps the English role
 * document — a third skeleton would triple template maintenance — but the
 * output-language rule explicitly retains Japanese (see `metaBlocks`), so
 * the optimized prompt itself stays Japanese.
 */
export declare function isJapanese(input: string): boolean;
/**
 * Detect the dominant language of a raw instruction: `'zh'` when CJK
 * ideographs make up at least 30% of the non-whitespace characters,
 * `'en'` otherwise. Japanese (kana, even with kanji) and any other
 * language fall back to the English role document — the safe default of
 * the two shipped versions. Pure function.
 */
export declare function detectLanguage(input: string): MetaLanguage;
/**
 * Coarse task categories the optimizer can react to (content-aware roles and
 * format defaults). A pure heuristic: keyword scoring per category, with a
 * fixed tie-break priority `code > analysis > ops > writing` (writing markers
 * like "写" are the most generic and only win on their own). `'other'` when
 * nothing matches — the role document then stays silent on the category.
 */
export type TaskType = 'code' | 'writing' | 'analysis' | 'ops' | 'other';
/**
 * Pick the item whose keyword list scores highest against `lower` (each
 * keyword matched as a case-insensitive substring scores 1). The strictly-
 * greater comparison keeps the FIRST item on ties, so iteration order is the
 * tie-break priority. Returns the winner and its score (score 0 → no winner).
 * Shared by `detectTaskType` (category table) and `detectTaskSubtype`
 * (subcategory tables) — adding a keyword category only edits the table.
 */
export declare function bestScoreByKeywords<T extends {
    keywords: readonly string[];
}>(items: readonly T[], lower: string): {
    item: T | undefined;
    score: number;
};
/** Detect the coarse task category of a raw instruction. Pure function. */
export declare function detectTaskType(input: string): TaskType;
/**
 * Role library (1.4.9): one ready-to-use "identity + capability + behavior"
 * reference per task category. Injected alongside the `{{任务类型}}` hints so
 * the model has a concrete role fallback when the situation profile carries
 * no explicit role (low-confidence cases) — never injected into the profile.
 */
export declare const ROLE_LIBRARY: Record<Exclude<TaskType, 'other'>, {
    zh: string;
    en: string;
}>;
/**
 * Scene-template library (1.5.1): one compact Role/Task/Format skeleton per
 * subcategory. Injected into the `{{任务类型}}` block when the subtype is
 * detected — the model fills in the specifics instead of inventing a shape.
 * Also drives the `/template <scene>` quick command (no model call).
 */
export declare const SUB_TOPIC_TEMPLATES: Record<TaskSubtype, {
    zh: string;
    en: string;
}>;
/**
 * Render a ready-to-fill four-section template for a subcategory (drives the
 * `/template <scene>` quick command — no model call). The scene skeleton is
 * quoted as reference, then a fillable Role/Task/Context/Format skeleton.
 * D-4 修复：占位符与主模板（templates.ts）一致——中英共用中文占位符。
 */
export declare function renderSceneTemplate(subtype: TaskSubtype, en: boolean, outputStyle?: 'sections' | 'plain' | 'role-task-goal'): string;
/**
 * Match a `/template` query against subcategory keys and their zh/en labels.
 * Returns the best-matching subcategory or `undefined`.
 */
export declare function matchScene(query: string): TaskSubtype | undefined;
import { type TemplateSet } from './templates.js';
import type { PromptExample } from './config.js';
import { type GoalDrift, type SituationProfile, type SituationProfileLevel, type TaskSubtype } from './situation.js';
/**
 * 过配门控（A1，1.6.8）：内置示例与原始指令主题几乎重合时不再注入该示例。
 * 根因实测：推拿文案指令命中为其定制的孪生示例后，输出逐字搬运示例内容
 * （「先梳理核心亮点，再分层叙述…」）——示例越像输入，克隆压力越大，
 * 「不要照抄」免责声明压不过 few-shot 模仿。判定用双条件，缺一不判过配：
 * 1. 覆盖率：|bigrams(示例input) ∩ bigrams(指令)| / |bigrams(示例input)| ≥ 阈值。
 *    不用 Jaccard——它会被长指令稀释（推拿对实测仅 ≈0.17，无法区分）；
 *    覆盖率直接衡量「示例被指令覆盖了多少」（推拿对 ≈0.56，无关对 <0.2）。
 * 2. 长度比：指令长度 > 示例 input × 比例阈值。指令携带了示例没有的细节时，
 *    示例只剩预制的内容决策，与用户需求纯竞争；而「帮我做一份融资路演PPT」
 *    这类与示例逐字一致的短语变体（长度比 ≈1）是刻意编码的理想结构，必须保留。
 */
/**
 * The containment threshold shared by the overfit gate below and the eval
 * decontamination gate (`eval.ts` `contaminationViolations`): one number, so
 * "too close to a built-in example" means the same thing at injection time
 * and at measurement time.
 */
export declare const EXAMPLE_CONTAINMENT_THRESHOLD = 0.45;
/**
 * Every built-in few-shot example INPUT (both languages, task-type and
 * subtype pairs), de-duplicated and frozen. Exported read-only for the eval
 * decontamination gate: a golden-set instruction that restates one of these
 * measures memorized example output, not the meta-prompt.
 */
export declare const BUILTIN_EXAMPLE_INPUTS: readonly string[];
/**
 * Every scene-reference text injected into the meta-prompt (role library +
 * sub-topic skeletons, both languages), frozen. The scene block is injected
 * even in plain style, so it is a contamination source for the golden set
 * exactly like the few-shot examples are.
 */
export declare const SCENE_REFERENCE_TEXTS: readonly string[];
/** All built-in texts a golden-set instruction must stay clear of. */
export declare const EVAL_CONTAMINATION_SOURCES: readonly string[];
export { DEFAULT_TEMPLATES, META_ITERATE, META_ITERATE_EN, META_PROMPT, META_PROMPT_EN, validateTemplateSet } from './templates.js';
export type { TemplateSet } from './templates.js';
/** Token budget for the injected example block (P-E); trailing examples drop past it. */
export declare const EXAMPLE_BLOCK_MAX_TOKENS = 1200;
export declare function isCompactInstruction(input: string): boolean;
/**
 * Fill the raw instruction and optional tuning blocks into the meta-prompt.
 * @param input - the raw instruction to optimize.
 * @param language - `'auto'` or empty keeps the default language rule; any
 *   other non-empty value pins the output language.
 * @param extraInstructions - optional deployment-specific rules; empty/absent
 *   removes the block.
 * @param examples - optional few-shot demonstrations; injected only in the
 *   `'sections'` style (a four-section example would fight the plain-style
 *   no-headings instruction); empty/absent removes the block.
 * @param outputStyle - `'sections'` (default) emits the four section
 *   headings; `'plain'` emits a heading-free continuous prompt.
 * @param metaLanguage - the language of the role document itself: `'zh'`
 *   (default) uses the Chinese system prompt, `'en'` the English one. Both
 *   share the same placeholders and output-structure rules.
 * @param diagnosis - optional diagnosis feedback from a previous failed
 *   attempt (missing / thin sections etc.); injected as a corrective block
 *   before the self-check. Absent on the first attempt.
 * @param templates - the role-document skeleton set to build from; defaults
 *   to the built-in templates (see `templates.ts`).
 * @param context - optional conversation context (background reference only);
 *   injected as the `{{上下文信息}}` block when non-empty.
 * @param taskType - detected task category; `undefined` auto-detects from
 *   `input` and injects the `{{任务类型}}` hint when not `'other'`.
 * @param maxOutputTokens - optional suggested output-length cap (soft
 *   guideline only); `undefined`/`0` injects no `{{长度预算}}` block.
 * @param profile - optional situation profile (role/task/goal); `undefined`
 *   auto-builds it from `input` (and `context`, for role cues) and injects
 *   the `{{情境画像}}` block when it carries usable signals.
 * @param level - optional injection budget for the situation block
 *   (`'off'`/`'minimal'`/`'full'`); `undefined` behaves as `'full'`.
 */
export declare function buildOptimizePrompt(input: string, language?: string, extraInstructions?: string, examples?: readonly PromptExample[], outputStyle?: 'sections' | 'plain' | 'role-task-goal', metaLanguage?: MetaLanguage, diagnosis?: string, templates?: TemplateSet, context?: string, taskType?: TaskType, maxOutputTokens?: number, profile?: SituationProfile, level?: SituationProfileLevel, builtinExamples?: boolean, compact?: boolean, sceneRefEnabled?: boolean, projectProfileBlock?: string): string;
/**
 * Fill a previously optimized prompt and a new requirement into the iteration
 * meta-prompt. Shares the same tuning blocks and `metaLanguage` selection as
 * `buildOptimizePrompt`. The two data slots are substituted in a single pass
 * so neither piece of data can clobber a placeholder-like literal inside the
 * other. Accepts the same trailing `diagnosis` feedback as
 * `buildOptimizePrompt`.
 * @param templates - the role-document skeleton set to build from; defaults
 *   to the built-in templates (see `templates.ts`).
 * @param context - optional conversation context (background reference only);
 *   injected as the `{{上下文信息}}` block when non-empty.
 * @param taskType - detected task category; `undefined` auto-detects from
 *   the iteration instruction and injects the `{{任务类型}}` hint when not
 *   `'other'`.
 * @param maxOutputTokens - optional suggested output-length cap (soft
 *   guideline only); `undefined`/`0` injects no `{{长度预算}}` block.
 * @param profile - optional situation profile (role/task/goal); `undefined`
 *   auto-builds it from the iteration instruction (and `context`, for role
 *   cues) and injects the `{{情境画像}}` block when it carries usable signals.
 * @param drift - optional goal drift vs the previous round; appends a change
 *   line to the situation block for iteration prompts.
 * @param level - optional injection budget for the situation block
 *   (`'off'`/`'minimal'`/`'full'`); `undefined` behaves as `'full'`.
 */
export declare function buildIteratePrompt(lastResult: string, instruction: string, language?: string, extraInstructions?: string, examples?: readonly PromptExample[], outputStyle?: 'sections' | 'plain' | 'role-task-goal', metaLanguage?: MetaLanguage, diagnosis?: string, templates?: TemplateSet, context?: string, taskType?: TaskType, maxOutputTokens?: number, profile?: SituationProfile, drift?: GoalDrift, level?: SituationProfileLevel, builtinExamples?: boolean, compact?: boolean, sceneRefEnabled?: boolean, projectProfileBlock?: string): string;
