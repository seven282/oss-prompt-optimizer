import { describe, expect, it } from 'vitest'
import * as compat from '../src/compat/index.js'
import * as surface from '../src/index.js'

/**
 * Public-surface test — the package entry point itself.
 *
 * Every other suite imports the module it tests directly, so `src/index.ts`
 * (and the `src/compat/index.ts` barrel it re-exports) could break — a renamed
 * export, a dropped re-export, a widened `inject` — while the whole suite
 * stayed green and only the host noticed at load time. Importing the entry
 * here also puts both barrels inside the coverage denominator for real:
 * before this file they measured 0% and silently rode along under the
 * aggregate threshold.
 */

describe('package entry point', () => {
  it('declares the loader name and the minimal inject list', () => {
    expect(surface.name).toBe('prompt-optimizer')
    // R2's server-side twin: only `llm` is a hard gate; every other service
    // is feature-scoped through ctx.inject() so a host rename degrades one
    // feature instead of blocking `dsh web` startup.
    expect(surface.inject).toEqual(['llm'])
  })

  it('re-exports the service, config and headline helpers', () => {
    for (const key of [
      'PromptOptimizerService',
      'Config',
      'LIVE_CONFIG_KEYS',
      'buildOptimizePrompt',
      'buildIteratePrompt',
      'detectLanguage',
      'OptimizeError',
      'OptimizeErrorCode',
      'PROMPT_OPTIMIZER_EVENTS',
      'registerOptimizeCommand',
      'registerAutoOptimizeHook',
      'configureSettingsPage',
      'formatStatus',
      'describeDegradations',
      'formatCompatReport',
      'probeCapabilities',
    ] as const) {
      expect(surface[key], key).toBeDefined()
    }
    expect(surface.LIVE_CONFIG_KEYS.length).toBeGreaterThan(0)
  })

  it('compat barrel re-exports the loader and capability surface', () => {
    for (const key of [
      'loadHostPackage',
      'resolveExport',
      'probeCapabilities',
      'formatCompatReport',
      'scopedInject',
      'deepFreeze',
      'deadline',
    ] as const) {
      expect(compat[key], key).toBeDefined()
    }
  })
})
