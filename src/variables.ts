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

/** Slot names owned by the plugin itself (meta-prompt + scene fillables). */
const PLUGIN_SLOT_NAMES: ReadonlySet<string> = new Set([
  '形态规则', '输出结构', '自查', '语言规则', '额外要求', '任务类型',
  '长度预算', '情境画像', '诊断反馈', '示例', '上下文信息', '变量保真',
  '原始指令', '上次结果', '迭代指令', '角色', '任务', '背景与约束', '输出格式',
])

/** One `{{…}}` token: no nested braces, no newline, bounded length. */
const VARIABLE_RE = /\{\{[^{}\n]{1,64}\}\}/g

/**
 * Scan draft texts for user variables, de-duplicated in first-seen order.
 * Tokens are kept exactly as written (inner spacing included) so the
 * post-output check can demand the identical string back. Plugin slot
 * names (trimmed) are excluded.
 */
export function scanVariables(...texts: readonly string[]): string[] {
  const seen = new Set<string>()
  const variables: string[] = []
  for (const text of texts) {
    for (const token of text.match(VARIABLE_RE) ?? []) {
      const name = token.slice(2, -2).trim()
      if (name.length === 0 || PLUGIN_SLOT_NAMES.has(name) || seen.has(token)) continue
      seen.add(token)
      variables.push(token)
    }
  }
  return variables
}

/** Variables from `required` absent verbatim from `output` (renames count). */
export function missingVariables(required: readonly string[], output: string): string[] {
  return required.filter((variable) => !output.includes(variable))
}

/**
 * The `{{变量保真}}` block: empty when the draft declares no variables, so
 * variable-free prompts pay zero tokens for the rule.
 */
export function variableBlock(variables: readonly string[], en: boolean): string {
  if (variables.length === 0) return ''
  const list = variables.join(en ? ', ' : '、')
  return en
    ? `- Variable fidelity: the draft variables ${list} must appear in the output exactly as written (spelling, case, and braces unchanged), each at least once — never rename, expand, fill in, or drop them.\n`
    : `- 变量保真：草稿变量 ${list} 必须在输出中原样出现（拼写、大小写、括号不变），每个至少一次——不得改名、展开、填值或删除。\n`
}

/** Bilingual diagnosis for a retry after variables were dropped or renamed. */
export function variableDiagnosis(missing: readonly string[], en: boolean): string {
  const list = missing.join(en ? ', ' : '、')
  return en
    ? `The output dropped or renamed draft variables: ${list}. Rewrite it keeping every listed variable exactly as written, each at least once.`
    : `输出丢失或改名了草稿变量：${list}。请重写并原样保留所列每个变量，每个至少出现一次。`
}
