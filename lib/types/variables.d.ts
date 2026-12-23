/**
 * Draft-variable fidelity (P-C): `{{变量}}` placeholders the user wrote into
 * their own draft must survive optimization verbatim — they are the user's
 * template slots, not text to rename, expand, or fill in. Three layers:
 * deterministic scan of the draft, an explicit preservation rule injected
 * into the meta-prompt, and a post-output check whose misses feed the
 * diagnosis-retry loop. The plugin's own slot names are excluded: a draft
 * mentioning `{{原始指令}}` is quoting the machinery, not declaring a slot.
 *
 * @module variables
 */
/**
 * Scan draft texts for user variables, de-duplicated in first-seen order.
 * Tokens are kept exactly as written (inner spacing included) so the
 * post-output check can demand the identical string back. Plugin slot
 * names (trimmed) are excluded.
 */
export declare function scanVariables(...texts: readonly string[]): string[];
/** Variables from `required` absent verbatim from `output` (renames count). */
export declare function missingVariables(required: readonly string[], output: string): string[];
/**
 * The `{{变量保真}}` block: empty when the draft declares no variables, so
 * variable-free prompts pay zero tokens for the rule.
 */
export declare function variableBlock(variables: readonly string[], en: boolean): string;
/** Bilingual diagnosis for a retry after variables were dropped or renamed. */
export declare function variableDiagnosis(missing: readonly string[], en: boolean): string;
