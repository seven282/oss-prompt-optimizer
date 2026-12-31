/**
 * Branch-completion tests for the enhancement pipeline data layer (profile /
 * clarify cards / enhance context). The aggregate branch gate is 95%, so every
 * optional-signal branch here is asserted on both sides — the cover-up for the
 * 1.14.60 CI miss (94.44% on push) that shipped before the gate was re-run.
 */
import { describe, expect, it } from 'vitest'
import { buildProjectProfile, profileBlock, sanitizeProfile } from '../src/profile.js'
import { buildClarifyCards } from '../src/clarify.js'
import { buildEnhanceContext } from '../src/enhance.js'

describe('buildProjectProfile — uncovered branches', () => {
  it('ignores unknown extensions and marker-free snippets', () => {
    expect(buildProjectProfile({ files: ['notes.txt', 'README.md'], snippets: ['plain prose only'] })).toBeNull()
  })

  it('honors limits: stack cap, term cap and the recurrence floor', () => {
    const profile = buildProjectProfile(
      {
        files: ['a.ts', 'b.ts', 'c.py'],
        historyInputs: [
          'alpha beta gamma',
          'alpha beta delta',
          'alpha gamma delta',
          'alpha beta gamma delta',
        ],
      },
      { stack: 1, terms: 1, minTermHits: 4 },
    )
    expect(profile!.stack).toEqual(['typescript'])
    expect(profile!.terms).toEqual(['alpha'])
  })

  it('conventions alone produce a profile; more than four are capped', () => {
    const one = buildProjectProfile({ adoptedConventions: ['输出形态: sections'] })
    expect(one!.conventions).toEqual(['输出形态: sections'])
    expect(one!.stack).toEqual([])
    const many = buildProjectProfile({
      adoptedConventions: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'],
    })
    expect(many!.conventions).toHaveLength(4)
  })

  it('profileBlock renders the English conflict rule and the terms line', () => {
    const block = profileBlock({ stack: ['python'], terms: ['cordis'], conventions: ['output style: sections'] }, true)
    expect(block).toContain('the raw instruction wins on any conflict')
    expect(block).toContain('- Stack: python')
    expect(block).toContain('- Recurring terms (keep verbatim): cordis')
    expect(block).toContain('- Adopted conventions: output style: sections')
  })

  it('a profile whose lines are all empty collapses to an empty block', () => {
    expect(profileBlock({ stack: [], terms: [], conventions: [] }, true)).toBe('')
  })
})

describe('buildClarifyCards — uncovered branches', () => {
  it('zero questions produce zero cards', () => {
    expect(buildClarifyCards('写个方案', 0, false)).toEqual([])
  })

  it('English cards use the generic option sets and defaults', () => {
    const cards = buildClarifyCards('write a plan', 5, true)
    const audience = cards.find((card) => card.question.includes('audience'))
    expect(audience?.options[0]).toBe('General audience')
    expect(audience?.defaultAnswer).toBe('General audience')
    const format = cards.find((card) => card.question.includes('format'))
    expect(format?.options).toContain('Markdown sections')
    expect(format?.defaultAnswer).toBe('Concise structured text')
    const other = cards.find((card) => !card.question.includes('audience') && !card.question.includes('format'))
    expect(other?.options).toEqual(['As stated in the task'])
    expect(other?.defaultAnswer).toBe('As stated in the task')
  })

  it('audience options from history are de-duplicated and capped at three', () => {
    const cards = buildClarifyCards('写个方案', 3, false, undefined, {
      historyInputs: ['面向团队', '面向团队', '面向终端用户', '面向团队', '面向管理层'],
    })
    const audience = cards.find((card) => card.question.includes('受众'))
    expect(audience?.options).toEqual(['面向团队', '面向终端用户', '面向管理层'])
  })
})

describe('profile/clarify — remaining branch outcomes', () => {
  it('files without an extension contribute nothing; extension-less split hits the fallback', () => {
    expect(buildProjectProfile({ files: ['noext'] })).toBeNull()
  })

  it('history with only short/generic words yields no terms (match-null and skip branches)', () => {
    expect(buildProjectProfile({ historyInputs: ['a b c', 'do it now'] })).toBeNull()
    expect(buildProjectProfile({ historyInputs: ['please make this with that'] })).toBeNull()
  })

  it('full mode with stack+terms but no conventions omits the conventions label', () => {
    const ctx = buildEnhanceContext('写个方案', 'full', false, 3, {
      files: ['main.py'],
      historyInputs: ['cordis loader', 'cordis loader', 'cordis loader'],
    })
    expect(ctx.report.applied).toEqual(['技术栈', '高频术语'])
  })

  it('English cards derive audience chips from English history phrasing', () => {
    const cards = buildClarifyCards('write a plan', 3, true, undefined, {
      historyInputs: ['explain it for the team', 'document for the team'],
    })
    const audience = cards.find((card) => card.question.includes('audience'))
    expect(audience?.options[0]).toBe('for the te')
  })

  it('zh format cards name the concise default', () => {
    const cards = buildClarifyCards('写个方案', 5, false)
    const format = cards.find((card) => card.question.includes('格式'))
    expect(format?.defaultAnswer).toBe('简洁结构化文本')
  })
})

describe('sanitizeProfile', () => {
  it('rejects non-objects and empties; crops and filters entries', () => {
    expect(sanitizeProfile(null)).toBeNull()
    expect(sanitizeProfile('x')).toBeNull()
    expect(sanitizeProfile({})).toBeNull()
    const profile = sanitizeProfile({
      stack: ['x'.repeat(50)],
      terms: [42, 'ok', ''],
      conventions: [],
    })
    expect(profile!.stack[0]).toHaveLength(40)
    expect(profile!.terms).toEqual(['ok'])
    expect(profile!.conventions).toEqual([])
  })

  it('keeps a fully valid profile intact', () => {
    const profile = sanitizeProfile({ stack: ['python'], terms: ['cordis'], conventions: ['c'] })
    expect(profile).toEqual({ stack: ['python'], terms: ['cordis'], conventions: ['c'] })
  })
})

describe('buildEnhanceContext — uncovered branches', () => {
  it('English labels when en=true with stack and terms', () => {
    const ctx = buildEnhanceContext('write a script', 'full', true, 3, {
      files: ['main.py'],
      historyInputs: ['cordis loader', 'cordis loader', 'cordis loader'],
    })
    expect(ctx.report.applied).toEqual(['stack', 'recurring terms'])
    expect(ctx.profileBlock).toContain('- Stack: python')
  })

  it('full mode with no signals: no block, no applied fields', () => {
    const ctx = buildEnhanceContext('写个方案', 'full', false, 3)
    expect(ctx.profileBlock).toBe('')
    expect(ctx.report.profileApplied).toBe(false)
    expect(ctx.report.applied).toEqual([])
  })

  it('full mode with conventions only reports only conventions', () => {
    const ctx = buildEnhanceContext('写个方案', 'full', true, 3, {
      adoptedConventions: ['output style: sections'],
    })
    expect(ctx.report.applied).toEqual(['conventions'])
    expect(ctx.profileBlock).toContain('output style: sections')
  })
})
