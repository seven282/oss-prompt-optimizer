import { probeCapabilities } from './compat/capability.js';
import { deriveSessionContext, sessionCacheScope, sessionIdFromAgent } from './context.js';
import { hasCurrentSessionToken } from './references.js';
import { OptimizeErrorCode } from './errors.js';
/** Tool-facing description for `prompt_optimize`. */
const PROMPT_OPTIMIZE_DESCRIPTION = 'Optimize a raw instruction into a professional, ready-to-execute prompt. Returns the optimized prompt text. ' +
    'To iterate on an already optimized prompt, pass it as `lastOptimized` together with the new requirement as `iterateInstruction`.';
/** Chinese twin, used when `metaPromptLanguage` is pinned to 中文. */
const PROMPT_OPTIMIZE_DESCRIPTION_ZH = '把原始指令优化为可直接执行的专业提示词，返回优化后的提示词文本。' +
    '要在已优化提示词上迭代时，把它放在 `lastOptimized`，新要求放在 `iterateInstruction`。';
/** Render the canonical value to model-facing text (pure, replay-safe). */
export function renderOptimizeResult(value) {
    if (value.optimized) {
        return [{ type: 'text', text: value.prompt }];
    }
    // Explicit fallback labeling: the caller must not mistake the original for
    // the optimized prompt.
    return [
        {
            type: 'text',
            text: `⚠️ Prompt optimization failed, the following is the ORIGINAL instruction (not an optimized prompt):\n\n${value.prompt}\n\nReason: [${value.errorCode ?? 'UNKNOWN'}] ${value.error ?? 'unknown error'}`,
        },
    ];
}
/**
 * System-prompt guidance that tells the model the tool exists.
 *
 * Split out of {@link registerPromptOptimizeTool} (1.8.2) so it can be gated on
 * `systemPrompt` alone: if the host drops either service, only that half
 * disappears instead of both.
 */
export function registerPromptOptimizeGuidance(ctx, metaLanguage = 'en') {
    ctx.systemPrompt.section({
        name: 'tool:prompt_optimize',
        order: 112,
        text: metaLanguage === 'zh'
            ? '使用 prompt_optimize 工具把原始指令优化为专业提示词。原始指令放在 `instruction`；temperature 与 maxTokens 为可选的单次调用覆盖。'
            : 'Use the prompt_optimize tool to turn a raw instruction into a professional optimized prompt. Pass the raw instruction as `instruction`; temperature and maxTokens are optional per-call overrides.',
    });
}
/**
 * Register the `prompt_optimize` tool. Both registrations are effect-scoped and
 * unregister on plugin dispose.
 *
 * `defineTool` is resolved through the compat layer (1.8.2) rather than being
 * imported from `@deepseek-ai/dsh-tools`. When the host does not expose it the
 * tool is simply not registered and one warning is logged — the `/optimize`
 * command and the input-box button keep working, because neither goes through
 * the tool registry.
 */
export function registerPromptOptimizeTool(ctx, config, service, capabilities = probeCapabilities()) {
    const defineTool = capabilities.defineTool;
    if (defineTool === null) {
        ctx.logger?.warn?.('prompt-optimizer: prompt_optimize tool not registered — host does not expose defineTool');
        return;
    }
    ctx.tools.register(defineTool({
        name: 'prompt_optimize',
        description: config.metaPromptLanguage === '中文' ? PROMPT_OPTIMIZE_DESCRIPTION_ZH : PROMPT_OPTIMIZE_DESCRIPTION,
        parameters: {
            instruction: {
                type: 'string',
                required: true,
                description: 'The raw instruction to optimize into a professional prompt.',
            },
            temperature: {
                type: 'number',
                description: 'Optional sampling-temperature override for this call (0–2).',
            },
            maxTokens: {
                type: 'integer',
                description: 'Optional max-output-token override for this call.',
            },
            lastOptimized: {
                type: 'string',
                description: 'A previously optimized prompt to iterate on. When present, `iterateInstruction` must also be provided and the tool iterates instead of optimizing from scratch.',
            },
            iterateInstruction: {
                type: 'string',
                description: 'The new requirement to apply to `lastOptimized` (only valid together with `lastOptimized`).',
            },
            localTemplate: {
                type: 'string',
                enum: ['on', 'off', 'hybrid'],
                description: 'Optional local-render override (1.5.6): `off` (default) forces the LLM pipeline; `on` renders locally whenever a subcategory matches (zero token); `hybrid` renders locally when goal anchors align, otherwise refines via a cheap LLM call.',
            },
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    prompt: { type: 'string', required: true },
                    optimized: { type: 'boolean', required: true },
                    error: { type: 'string' },
                    errorCode: { type: 'string', enum: [...Object.values(OptimizeErrorCode)] },
                    retries: { type: 'integer', required: true },
                    outputTokens: { type: 'integer' },
                    local: { type: 'boolean' },
                    clarifyingQuestions: { type: 'array', items: { type: 'string' } },
                    references: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            expanded: {
                                type: 'array',
                                required: true,
                                items: {
                                    type: 'object',
                                    additionalProperties: false,
                                    properties: {
                                        kind: { type: 'string', enum: ['file', 'session'], required: true },
                                        ref: { type: 'string', required: true },
                                        chars: { type: 'integer', required: true },
                                    },
                                },
                            },
                            rejected: {
                                type: 'array',
                                required: true,
                                items: {
                                    type: 'object',
                                    additionalProperties: false,
                                    properties: {
                                        kind: { type: 'string', enum: ['file', 'session'], required: true },
                                        ref: { type: 'string', required: true },
                                        reason: { type: 'string', required: true, enum: ['absolute-path', 'outside-roots', 'sensitive-name', 'not-found', 'not-a-file', 'binary', 'too-large', 'total-too-large', 'too-many', 'unknown-session', 'empty'] },
                                    },
                                },
                            },
                        },
                    },
                    sections: {
                        type: 'array',
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                name: { type: 'string', required: true },
                                content: { type: 'string', required: true },
                            },
                        },
                    },
                },
            },
            render: (_args, value) => renderOptimizeResult(value),
            presentationMeta: (_args, value) => ({
                optimized: value.optimized,
                retries: value.retries,
                ...(value.outputTokens !== undefined ? { outputTokens: value.outputTokens } : {}),
                ...(value.sections !== undefined ? { sections: value.sections } : {}),
                ...(value.local !== undefined ? { local: value.local } : {}),
                ...(value.clarifyingQuestions !== undefined ? { clarifyingQuestions: value.clarifyingQuestions } : {}),
                ...(value.references !== undefined ? { references: value.references } : {}),
            }),
        },
        // The host tool budget must cover the whole run, not one call:
        // the derived ceiling mirrors the service's runTimeoutMs default.
        timeoutMs: (config.runTimeoutMs ?? 0) > 0 ? config.runTimeoutMs : config.timeoutMs * ((config.maxCalls ?? 4) + 2),
        isConcurrencySafe: () => true,
        async execute(args, exec) {
            const sessionId = sessionIdFromAgent(exec.agent);
            // `@session:current` is an explicit opt-in: gather the current
            // session context for it when reference expansion is enabled,
            // even though the tool otherwise runs context-blind.
            const instructionText = args.lastOptimized !== undefined ? (args.iterateInstruction ?? '') : args.instruction;
            const context = config.referenceExpansion === true && hasCurrentSessionToken(instructionText)
                ? deriveSessionContext(exec.agent, { maxMessages: config.contextMaxMessages, maxTokens: config.contextMaxTokens })
                : undefined;
            const base = {
                ...(context !== undefined ? { context } : {}),
                signal: exec.signal,
                cacheScope: sessionCacheScope(exec.agent, 'tool'),
                ...(sessionId !== undefined ? { sessionId } : {}),
                ...(args.temperature !== undefined ? { temperature: args.temperature } : {}),
                ...(args.maxTokens !== undefined ? { maxTokens: args.maxTokens } : {}),
                ...(args.localTemplate !== undefined ? { localTemplate: args.localTemplate } : {}),
            };
            if (args.lastOptimized !== undefined) {
                return service.iterate(args.lastOptimized, args.iterateInstruction ?? '', base);
            }
            return service.optimize(args.instruction, base);
        },
        presentCall: (args) => ({
            card: 'generic',
            title: 'prompt_optimize',
            kind: 'other',
            rawInput: args.instruction,
        }),
    }));
}
