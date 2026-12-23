import { describe, expect, it } from 'vitest'
import { Config, LIVE_CONFIG_KEYS } from '../src/config.js'
import { isVolatileRef } from '../src/live-config.js'

/** Schemastery's callable types input as the full output; the loader passes
 *  partial user config, so tests cast through `never` to model that. */
const raw = (input: unknown) => Config(input as never) as unknown as Record<string, unknown>

/**
 * The loader hands `LIVE_CONFIG_KEYS` over as cosmokit references, not values
 * (`live-config.ts` is what unwraps them). Every assertion below is about the
 * VALUE the plugin ends up reading, so unwrap once here — and the dedicated
 * test further down pins which keys are references.
 */
const validate = (input: unknown): Record<string, unknown> => {
  const value = raw(input)
  const plain: Record<string, unknown> = {}
  for (const key of Object.keys(value)) {
    const field = value[key]
    plain[key] = isVolatileRef(field) ? field.get() : field
  }
  return plain
}

describe('Config schema', () => {
  it('fills defaults for an empty config', () => {
    const value = validate({})
    expect(value).toMatchObject({
      temperature: 0.2,
      maxTokens: 1200,
      maxRetries: 1,
      maxCalls: 4,
      maxInputChars: 4000,
      timeoutMs: 60000,
      outputLanguage: 'auto',
      outputStyle: 'plain',
      metaPromptLanguage: 'auto',
      autoOptimize: true,
      autoOptimizePrefix: '/optimize ',
      minSectionChars: 10,
      maxTokenRetryFactor: 1.5,
      maxTokensCap: 8000,
      maxTotalTokens: 20000,
      retryTemperatureStep: 0.3,
      skipIfAlreadyOptimized: true,
      selfRefine: false,
      templateId: 'default',
      autoOptimizeAll: false,
      hookIncludeOriginal: false,
      contextAware: true,
      contextMaxMessages: 10,
      contextMaxTokens: 800,
      outputLengthMaxTokens: 800,
      situationProfileLevel: 'full',
      goalAlignmentRetry: true,
      optimizationProfile: 'balanced',
      earlyStop: false,
      cacheEnabled: true,
      cacheMaxEntries: 200,
      cacheTtlMs: 600000,
      cacheFuzzyMatch: true,
      cacheFuzzyThreshold: 0.6,
      senseNeeds: false,
      maxInputTokens: 3000,
    })
    expect(value.provider).toBe('')
    expect(value.model).toBe('')
    expect(value.previewBeforeWrite).toBe(false)
    expect(value.extraInstructions).toBeUndefined()
    expect(value.examples).toEqual([])
    expect(value.metaPromptTemplate).toEqual({})
  })

  it('accepts explicit values including new fields', () => {
    const value = validate({
      temperature: 0.5,
      maxRetries: 3,
      outputLanguage: '英文',
      outputStyle: 'plain',
      metaPromptLanguage: '英文',
      autoOptimize: true,
      autoOptimizePrefix: '/优化 ',
      extraInstructions: '必须面向产品经理',
      examples: [{ input: 'a', output: 'b' }],
      minSectionChars: 20,
      maxTokenRetryFactor: 2,
      retryTemperatureStep: 0.5,
      skipIfAlreadyOptimized: true,
      selfRefine: true,
      templateId: 'default',
      autoOptimizeAll: true,
      hookIncludeOriginal: true,
      contextAware: true,
      contextMaxMessages: 10,
      contextMaxTokens: 2000,
      maxInputTokens: 5000,
      metaPromptTemplate: { optimizeZh: '定制模板' },
      goalAlignmentRetry: false,
      optimizationProfile: 'fast',
      earlyStop: false,
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash',
    })
    expect(value).toMatchObject({
      temperature: 0.5,
      maxRetries: 3,
      outputLanguage: '英文',
      outputStyle: 'plain',
      metaPromptLanguage: '英文',
      autoOptimize: true,
      autoOptimizePrefix: '/优化 ',
      extraInstructions: '必须面向产品经理',
      examples: [{ input: 'a', output: 'b' }],
      minSectionChars: 20,
      maxTokenRetryFactor: 2,
      retryTemperatureStep: 0.5,
      skipIfAlreadyOptimized: true,
      selfRefine: true,
      templateId: 'default',
      autoOptimizeAll: true,
      hookIncludeOriginal: true,
      contextAware: true,
      contextMaxMessages: 10,
      contextMaxTokens: 2000,
      maxInputTokens: 5000,
      metaPromptTemplate: { optimizeZh: '定制模板' },
      goalAlignmentRetry: false,
      optimizationProfile: 'fast',
      earlyStop: false,
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash',
    })
  })

  it('fails loudly on invalid values', () => {
    expect(() => validate({ temperature: 3 })).toThrow()
    expect(() => validate({ temperature: -0.1 })).toThrow()
    expect(() => validate({ maxTokens: 0 })).toThrow()
    expect(() => validate({ maxRetries: -1 })).toThrow()
    expect(() => validate({ maxRetries: 1.5 })).toThrow()
    expect(() => validate({ maxCalls: 0 })).toThrow()
    expect(() => validate({ maxCalls: 21 })).toThrow()
    expect(() => validate({ maxCalls: 1.5 })).toThrow()
    expect(() => validate({ maxInputChars: 0 })).toThrow()
    expect(() => validate({ timeoutMs: 0 })).toThrow()
    expect(() => validate({ provider: 42 })).toThrow()
    expect(() => validate({ minSectionChars: -1 })).toThrow()
    expect(() => validate({ maxTokenRetryFactor: 0.5 })).toThrow()
    expect(() => validate({ maxTokensCap: 0 })).toThrow()
    expect(() => validate({ maxTokensCap: 200000 })).toThrow()
    expect(() => validate({ maxTokensCap: 1.5 })).toThrow()
    expect(() => validate({ retryTemperatureStep: 3 })).toThrow()
    expect(() => validate({ examples: [{ input: 'a' }] })).toThrow()
    expect(() => validate({ outputStyle: 'foo' })).toThrow()
    expect(() => validate({ metaPromptLanguage: '日文' })).toThrow()
    expect(() => validate({ templateId: 42 })).toThrow()
    expect(() => validate({ metaPromptTemplate: 'foo' })).toThrow()
    expect(() => validate({ contextMaxMessages: -1 })).toThrow()
    expect(() => validate({ contextMaxMessages: 1.5 })).toThrow()
    expect(() => validate({ contextMaxTokens: -1 })).toThrow()
    expect(() => validate({ contextAware: 'yes' })).toThrow()
    expect(() => validate({ situationProfileLevel: 'verbose' })).toThrow()
    expect(() => validate({ situationProfileLevel: 'minimal' })).not.toThrow()
    expect(() => validate({ cacheMaxEntries: -1 })).toThrow()
    expect(() => validate({ cacheMaxEntries: 1.5 })).toThrow()
    expect(() => validate({ cacheTtlMs: -1 })).toThrow()
    expect(() => validate({ cacheEnabled: 'no' })).toThrow()
    expect(() => validate({ cacheFuzzyThreshold: 1.5 })).toThrow()
    expect(() => validate({ cacheFuzzyThreshold: -0.1 })).toThrow()
    expect(() => validate({ senseNeeds: 'yes' })).toThrow()
    expect(() => validate({ metaPromptLanguage: 'auto' })).not.toThrow()
  })

  it('passes unknown keys through the schema (the constructor rejects them loudly)', () => {
    // Schemastery object schemas tolerate unknown keys; PromptOptimizerService
    // rejects them at construction so a config typo still fails the load.
    const value = validate({ unknownKey: true })
    expect(value).toMatchObject({ unknownKey: true, temperature: 0.2 })
  })

  it('declares exactly LIVE_CONFIG_KEYS as volatile references', () => {
    // Two facts in one assertion, and both matter:
    //  - a `volatile()` node is what makes the settings panel able to render a
    //    form AT ALL (dsh-settings' `volatileForm()` returns undefined for a
    //    schema without one, and the namespace then never reaches the client);
    //  - the volatile set is exactly the set the service unwraps, so a field
    //    added to the list without the other half fails here rather than in
    //    production as "truthy reference read as a boolean".
    const value = raw({})
    const volatile = Object.keys(value).filter((key) => isVolatileRef(value[key]))
    expect(volatile.sort()).toEqual([...LIVE_CONFIG_KEYS].sort())
    // Control: the schema has far more keys than the live list, so the filter
    // above is genuinely discriminating rather than everything-is-volatile.
    expect(Object.keys(value).length).toBeGreaterThan(LIVE_CONFIG_KEYS.length * 4)
    expect(isVolatileRef(value.temperature)).toBe(false)
  })

  it('reports the default through a volatile reference', () => {
    // The panel reads `snapshot.value[key]`, which comes from the same
    // references — a reference that lost its default would show "—" for a field
    // the user never touched.
    const autoOptimize = raw({}).autoOptimize
    expect(isVolatileRef(autoOptimize)).toBe(true)
    expect(isVolatileRef(autoOptimize) ? autoOptimize.get() : undefined).toBe(true)
  })
})
