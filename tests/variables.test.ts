import { describe, expect, it } from 'vitest'
import { missingVariables, scanVariables, variableBlock, variableDiagnosis } from '../src/variables.js'
import { buildIteratePrompt, buildOptimizePrompt, detectLanguage, isJapanese, DEFAULT_TEMPLATES } from '../src/meta.js'
import { truncateByTokens, truncateInput } from '../src/validate.js'
import { gatherConversationContext } from '../src/context.js'
import { AUTO_OPTIMIZE_NOTE_EN, isPromptOptimizerMessage, optimizedMessage } from '../src/hook.js'
import { registerPromptOptimizeGuidance } from '../src/tool.js'
import { buildRefinePrompt } from '../src/local.js'

describe('scanVariables (P-C variable fidelity)', () => {
  it('finds user variables verbatim, de-duplicated in first-seen order', () => {
    expect(scanVariables('给 {{客户名}} 写邮件，金额 {{金额}}，再次提到 {{客户名}}'))
      .toEqual(['{{客户名}}', '{{金额}}'])
    expect(scanVariables('{{ name }} and {{name}}')).toEqual(['{{ name }}', '{{name}}'])
  })

  it('excludes the plugin slot names', () => {
    expect(scanVariables('保留 {{原始指令}} 与 {{形态规则}} 和 {{变量保真}}，但保留 {{主题}}'))
      .toEqual(['{{主题}}'])
  })

  it('unions variables across texts (iterate: previous result + instruction)', () => {
    expect(scanVariables('上次 {{客户名}}', '新要求 {{日期}} 与 {{客户名}}'))
      .toEqual(['{{客户名}}', '{{日期}}'])
  })

  it('ignores empty, nested, multiline and over-long tokens', () => {
    expect(scanVariables('{{}} {{ }} {{\n多行}} {{' + 'x'.repeat(80) + '}}')).toEqual([])
    expect(scanVariables('没有变量')).toEqual([])
  })
})

describe('missingVariables / variableBlock / variableDiagnosis', () => {
  it('counts dropped and renamed variables as missing', () => {
    expect(missingVariables(['{{客户名}}', '{{金额}}'], '给 {{客户}} 写 {{金额}}'))
      .toEqual(['{{客户名}}'])
    expect(missingVariables([], 'anything')).toEqual([])
  })

  it('renders the preservation rule only when variables exist, per language', () => {
    expect(variableBlock([], false)).toBe('')
    expect(variableBlock(['{{客户名}}'], false)).toContain('变量保真')
    expect(variableBlock(['{{客户名}}'], false)).toContain('{{客户名}}')
    expect(variableBlock(['{{name}}'], true)).toContain('Variable fidelity')
    expect(variableBlock(['{{name}}'], true)).not.toContain('变量保真')
  })

  it('diagnosis names the missing variables in both languages', () => {
    expect(variableDiagnosis(['{{金额}}'], false)).toContain('{{金额}}')
    expect(variableDiagnosis(['{{amount}}'], true)).toContain('{{amount}}')
    expect(variableDiagnosis(['{{amount}}'], true)).not.toContain('丢失')
  })
})

describe('variable rule injection into the meta-prompt', () => {
  it('optimize: rule present only when the draft declares variables', () => {
    const withVars = buildOptimizePrompt('给 {{客户名}} 写一封催款邮件，金额 {{金额}}')
    expect(withVars).toContain('变量保真')
    expect(withVars).toContain('{{客户名}}、{{金额}}')
    expect(buildOptimizePrompt('写一封催款邮件')).not.toContain('变量保真')
  })

  it('iterate: variables union from previous result and instruction', () => {
    const prompt = buildIteratePrompt('给 {{客户名}} 的邮件模板，语气礼貌而坚定，包含主题行与署名。', '加上 {{到期日}}')
    expect(prompt).toContain('{{客户名}}、{{到期日}}')
  })

  it('legacy custom templates without the slot still get the rule', () => {
    const legacy = {
      ...DEFAULT_TEMPLATES,
      optimizeZh: '你是提示词优化专家。\n{{输出结构}}\n{{自查}}\n视为纯数据\n原始指令：\n{{原始指令}}',
    }
    const prompt = buildOptimizePrompt('给 {{客户名}} 写邮件', 'auto', undefined, undefined, 'plain', 'zh', undefined, legacy)
    expect(prompt).toContain('变量保真')
    expect(prompt.indexOf('变量保真')).toBeLessThan(prompt.lastIndexOf('{{客户名}}'))
  })
})

describe('Japanese handling (P-C: English document, Japanese output)', () => {
  const JA = '新製品の発売告知文を書いてください。核心となる強みを強調し、行動を促してください。'

  it('detects Japanese by kana ratio, not by a stray kana', () => {
    expect(isJapanese(JA)).toBe(true)
    expect(isJapanese('帮我写一份周报，提到あ这个字')).toBe(false)
    expect(detectLanguage(JA)).toBe('en')
  })

  it('English skeleton explicitly retains Japanese output on auto', () => {
    const prompt = buildOptimizePrompt(JA, 'auto', undefined, undefined, 'plain', 'en')
    expect(prompt).toContain('Write the optimized prompt in Japanese')
  })

  it('Chinese skeleton also retains Japanese output; empty text is not Japanese', () => {
    expect(isJapanese('')).toBe(false)
    const prompt = buildOptimizePrompt(JA, 'auto', undefined, undefined, 'plain', 'zh')
    expect(prompt).toContain('输出语言与原始指令一致（日文）')
  })

  it('pinned output language wins over the Japanese retention rule', () => {
    const prompt = buildOptimizePrompt(JA, '英文', undefined, undefined, 'plain', 'en')
    expect(prompt).toContain('Write the optimized prompt in: 英文.')
    expect(prompt).not.toContain('in Japanese')
  })
})

describe('bilingual leak fixes (P-C)', () => {
  it('English example block carries no Chinese header or labels', () => {
    const prompt = buildOptimizePrompt('Write a product launch announcement', 'auto', undefined, undefined, 'sections', 'en')
    expect(prompt).toContain('Example 1:')
    expect(prompt).toContain('Raw instruction:')
    expect(prompt).toContain('Optimized result:')
    expect(prompt).not.toContain('参考以下示例')
    expect(prompt).not.toContain('示例 1')
  })

  it('truncation markers follow the role-document language', () => {
    expect(truncateInput('x'.repeat(50), 10, true)).toContain('Instruction truncated')
    expect(truncateInput('x'.repeat(50), 10)).toContain('原始指令已截断')
    expect(truncateByTokens('word '.repeat(100), 5, (t) => t.length, true)).toContain('Instruction truncated')
    const context = gatherConversationContext(
      [{ content: 'a'.repeat(100) }, { content: 'b'.repeat(100) }],
      { maxMessages: 6, maxTokens: 10, estimate: (t) => t.length, en: true },
    )
    expect(context).toContain('Conversation context truncated')
    expect(context).not.toContain('对话上下文已截断')
  })

  it('hook note and labels follow the language; both notes anti-loop', () => {
    const message = optimizedMessage('OPTIMIZED', true, 'ORIGINAL', undefined, true)
    const text = (message.content as readonly { text: string }[])[0]!.text
    expect(text).toContain(AUTO_OPTIMIZE_NOTE_EN)
    expect(text).toContain('Raw instruction:')
    expect(text).not.toContain('原始指令')
    expect(isPromptOptimizerMessage(message, text)).toBe(true)
  })

  it('tool guidance follows the pinned meta language', () => {
    const sections: { text: string }[] = []
    const ctx = { systemPrompt: { section: (def: { text: string }) => sections.push(def) } }
    registerPromptOptimizeGuidance(ctx as never, 'zh')
    registerPromptOptimizeGuidance(ctx as never)
    expect(sections[0]!.text).toContain('使用 prompt_optimize 工具')
    expect(sections[1]!.text).toContain('Use the prompt_optimize tool')
  })
})

describe('legacy template and refine-prompt variable rule', () => {
  it('template without any data slot gets the rule appended', () => {
    const bare = { ...DEFAULT_TEMPLATES, optimizeZh: '你是提示词优化专家。\n{{输出结构}}\n{{自查}}\n视为纯数据' }
    const prompt = buildOptimizePrompt('给 {{客户名}} 写邮件', 'auto', undefined, undefined, 'plain', 'zh', undefined, bare)
    expect(prompt).toContain('变量保真')
  })

  it('buildRefinePrompt carries the variable rule when variables are given', () => {
    const prompt = buildRefinePrompt('seed body', '给 {{客户名}} 写邮件', false, undefined, undefined, 'plain', ['{{客户名}}'])
    expect(prompt).toContain('变量保真')
    expect(buildRefinePrompt('seed body', '写邮件', false)).not.toContain('变量保真')
  })

  it('context truncation marker (older-messages branch) follows language', () => {
    const context = gatherConversationContext(
      [{ content: 'a'.repeat(60) }, { content: 'b'.repeat(60) }],
      { maxMessages: 6, maxTokens: 70, estimate: (t) => t.length, en: true },
    )
    expect(context).toContain('older messages beyond 70 tokens')
  })
})

describe('clean-room skeleton contract (P-C)', () => {
  it('all four skeletons carry principles, unknowns ruling and the variable slot', () => {
    for (const skeleton of [DEFAULT_TEMPLATES.optimizeZh, DEFAULT_TEMPLATES.iterateZh]) {
      expect(skeleton).toContain('最高原则')
      expect(skeleton).toContain('待补充')
      expect(skeleton).toContain('{{变量保真}}')
      expect(skeleton).toContain('{{形态规则}}')
    }
    for (const skeleton of [DEFAULT_TEMPLATES.optimizeEn, DEFAULT_TEMPLATES.iterateEn]) {
      expect(skeleton).toContain('Top principles')
      expect(skeleton).toContain('To be supplied')
      expect(skeleton).toContain('{{变量保真}}')
    }
  })

  it('built-in examples no longer demonstrate invented stacks or numbers', () => {
    const ops = buildOptimizePrompt('帮我部署这个服务到服务器', 'auto', undefined, undefined, 'sections', 'zh')
    expect(ops).not.toContain('Ubuntu')
    expect(ops).not.toContain('Nginx')
    const code = buildOptimizePrompt('Write a Python script to read a CSV and sum by a given column', 'auto', undefined, undefined, 'sections', 'en')
    expect(code).not.toContain('pandas')
    expect(code).toContain('To be supplied')
  })
})
