/**
 * Enhancement pipeline stage one (`enhanceMode`): the project profile block,
 * the chip-style clarifying cards and the service wiring. The load-bearing
 * invariant is the default: `enhanceMode: 'off'` must keep every output and
 * result byte-identical to the legacy pipeline.
 */
import { describe, expect, it } from 'vitest'
import { buildProjectProfile, profileBlock } from '../src/profile.js'
import { buildClarifyCards } from '../src/clarify.js'
import { buildEnhanceContext } from '../src/enhance.js'
import { PromptOptimizerService } from '../src/optimizer.js'
import { Config } from '../src/config.js'
import { plainConfig } from '../src/live-config.js'
import { DEFAULT_CONFIG, FOUR_SECTIONS, makeCtx, textStream } from './optimizer.test.js'

describe('buildProjectProfile', () => {
  it('extracts stack from file extensions and snippet markers, ranked', () => {
    const profile = buildProjectProfile({
      files: ['src/app.tsx', 'src/api.ts', 'tests/x.py'],
      snippets: ["import express from 'express'"],
    })
    expect(profile).not.toBeNull()
    expect(profile!.stack[0]).toBe('typescript-react')
    expect(profile!.stack).toContain('typescript')
    expect(profile!.stack).toContain('python')
  })

  it('keeps only recurring terms above the hit floor, generic words dropped', () => {
    const profile = buildProjectProfile({
      historyInputs: [
        'optimize the cordis loader for the cordis runtime',
        'cordis loader tests failed, fix the cordis loader',
        'refactor the cordis loader docs',
      ],
    })
    expect(profile!.terms).toContain('cordis')
    expect(profile!.terms).toContain('loader')
    expect(profile!.terms).not.toContain('this')
    expect(profile!.terms).not.toContain('tests')
  })

  it('returns null when no signals survive — empty in, empty out', () => {
    expect(buildProjectProfile({})).toBeNull()
    expect(buildProjectProfile({ files: ['notes.txt'] })).toBeNull()
  })
})

describe('profileBlock', () => {
  it('renders lines with the conflict rule and collapses null to empty', () => {
    const block = profileBlock({ stack: ['typescript'], terms: ['cordis'], conventions: [] }, false)
    expect(block).toContain('项目画像')
    expect(block).toContain('以原始指令为准')
    expect(block).toContain('- 技术栈：typescript')
    expect(profileBlock(null, false)).toBe('')
  })
})

describe('buildClarifyCards', () => {
  it('attaches options and defaults to the detected gaps', () => {
    const cards = buildClarifyCards('帮我写一份发布公告', 3, false, undefined, {
      historyInputs: ['面向团队 deployment 指南'],
    })
    expect(cards.length).toBeGreaterThan(0)
    for (const card of cards) {
      expect(card.options.length).toBeGreaterThan(0)
      expect(card.defaultAnswer.length).toBeGreaterThan(0)
    }
    const audience = cards.find((card) => card.question.includes('受众'))
    expect(audience?.options[0]).toBe('面向团队 deplo')
  })

  it('a fully specified instruction yields no cards', () => {
    const cards = buildClarifyCards(
      '给零基础用户写 300 字 Markdown 分段公告，禁止夸大功能，目标是读者能照着一次安装成功',
      3,
      false,
    )
    expect(cards).toHaveLength(0)
  })
})

describe('buildEnhanceContext', () => {
  it('clarify mode produces cards but no profile block', () => {
    const ctx = buildEnhanceContext('帮我写个脚本', 'clarify', false, 3, {
      historyInputs: ['cordis loader', 'cordis loader', 'cordis loader'],
    })
    expect(ctx.profileBlock).toBe('')
    expect(ctx.report.mode).toBe('clarify')
    expect(ctx.report.profileApplied).toBe(false)
  })

  it('full mode injects the block and reports applied fields', () => {
    const ctx = buildEnhanceContext('帮我写个脚本', 'full', false, 3, {
      files: ['main.py'],
      historyInputs: ['cordis loader', 'cordis loader', 'cordis loader'],
      adoptedConventions: ['输出形态: sections'],
    })
    expect(ctx.profileBlock).toContain('技术栈：python')
    expect(ctx.report.profileApplied).toBe(true)
    expect(ctx.report.applied).toContain('技术栈')
    expect(ctx.report.applied).toContain('高频术语')
    expect(ctx.report.applied).toContain('既有约定')
  })
})

describe('enhanceMode service wiring', () => {
  it('off keeps the result free of enhancement fields (byte-identical default)', async () => {
    const service = new PromptOptimizerService(makeCtx([textStream(FOUR_SECTIONS)]).ctx as never, plainConfig({ ...DEFAULT_CONFIG, enhanceMode: 'off' }))
    const result = await service.optimize('写一份发布公告')
    expect(result.clarifyCards).toBeUndefined()
    expect(result.enhanceReport).toBeUndefined()
  })

  it('clarify mode attaches cards and the report', async () => {
    const service = new PromptOptimizerService(makeCtx([textStream(FOUR_SECTIONS)]).ctx as never, plainConfig({ ...DEFAULT_CONFIG, enhanceMode: 'clarify' }))
    const result = await service.optimize('帮我写个脚本')
    expect(result.enhanceReport?.mode).toBe('clarify')
    expect(result.enhanceReport?.profileApplied).toBe(false)
  })
})
