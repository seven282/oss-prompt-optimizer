import { probeCapabilities, PROMPT_OPTIMIZER_MESSAGE_SOURCE } from './compat/capability.js';
import { contextMessageRole, contextMessageText, gatherConversationContext, sessionCacheScope, sessionIdFromAgent } from './context.js';
import { detectLanguage } from './meta.js';
import { hasCurrentSessionToken } from './references.js';
import { OptimizeError, OptimizeErrorCode } from './errors.js';
/**
 * Concatenated text of one user message's text blocks (skips tool-result etc.).
 * Delegates to `contextMessageText` — the single shared text-extraction
 * implementation (kept as a public alias because `index.ts` re-exports it).
 */
export function messageText(message) {
    return contextMessageText(message);
}
/** Whether a message text carries the configured auto-optimize trigger. */
export function isTriggered(text, prefix) {
    return prefix.length > 0 && text.startsWith(prefix);
}
/** Short note prefixed to the replacement so the model knows the text was optimized. */
export const AUTO_OPTIMIZE_NOTE = '（原始指令已由 prompt-optimizer 自动优化为以下提示词，请按此执行）';
/** English twin of {@link AUTO_OPTIMIZE_NOTE} (role-document language en). */
export const AUTO_OPTIMIZE_NOTE_EN = '(The raw instruction was auto-optimized by prompt-optimizer into the prompt below; follow it.)';
/**
 * Whether a message is this plugin's own replacement, in any of the shapes a
 * host may hand back: the current source kind, the legacy plugin attribution,
 * or — when the source was stripped in transit — the note the replacement
 * text starts with. The hook never re-optimizes its own output: in all-mode
 * the replacement is itself a non-empty user text, so without this guard a
 * host that re-enters `agent/pre-step` with the replaced messages would loop.
 */
export function isPromptOptimizerMessage(message, text) {
    const source = message.source;
    if (source?.kind === 'prompt-optimizer')
        return true;
    if (source?.kind === 'plugin' && source.plugin === 'prompt-optimizer')
        return true;
    return text.startsWith(AUTO_OPTIMIZE_NOTE) || text.startsWith(AUTO_OPTIMIZE_NOTE_EN);
}
/**
 * Build the replacement user message carrying the optimized prompt. When
 * `includeOriginal` is true, the original instruction text is kept alongside
 * the optimized prompt so the model can compare wording.
 *
 * `createUserMessage` is resolved through the compat layer (1.8.2) instead of
 * being imported from `@deepseek-ai/dsh-llm`, so a harness upgrade that drops
 * the export degrades the auto-optimize hook rather than breaking the process.
 * Passing a capability set explicitly lets callers reuse one probe result.
 */
export function optimizedMessage(optimized, includeOriginal = false, original = '', capabilities = probeCapabilities(), en = false) {
    const createUserMessage = capabilities.createUserMessage;
    if (createUserMessage === null) {
        throw new OptimizeError(OptimizeErrorCode.UNSUPPORTED_ENV, 'prompt-optimizer: host does not expose createUserMessage, autoOptimize cannot build messages');
    }
    const body = includeOriginal && original.length > 0
        ? (en
            ? `Raw instruction:\n${original}\n\nOptimized prompt:\n${optimized}`
            : `原始指令：\n${original}\n\n优化后提示词：\n${optimized}`)
        : optimized;
    return createUserMessage({
        content: [{ type: 'text', text: `${en ? AUTO_OPTIMIZE_NOTE_EN : AUTO_OPTIMIZE_NOTE}\n\n${body}` }],
        source: PROMPT_OPTIMIZER_MESSAGE_SOURCE,
    });
}
/**
 * Register the auto-optimize hook: an `agent/pre-step` waterfall listener that
 * replaces the first eligible user message with the optimized prompt before it
 * enters the model step. The listener is registered even when
 * `config.autoOptimize` starts false and re-reads the switch on every use:
 * the field is volatile (settings-panel edits mutate the snapshot in place),
 * so gating registration on the initial value would make turning it on in
 * the panel a save that never takes effect until restart.
 *
 * A message is eligible when it carries the trigger prefix, or — with
 * `config.autoOptimizeAll` — when it has any non-empty text. The prefix is
 * stripped before optimization. With `config.contextAware`, the messages
 * before the eligible one are gathered (bounded by `contextMaxMessages` /
 * `contextMaxTokens`) and injected as conversation context. Graceful
 * degradation: an empty instruction or any optimization failure preserves
 * the original messages (`next()`). At most one message per step is
 * optimized. Effect-scoped: the listener is removed on plugin dispose.
 *
 * Degradation (1.8.2): when the host exposes no `createUserMessage`, the
 * replacement message cannot be built, so the hook is not registered at all and
 * a single warning is logged. Everything else keeps working.
 */
export function registerAutoOptimizeHook(ctx, config, service, capabilities = probeCapabilities()) {
    if (capabilities.createUserMessage === null) {
        ctx.logger?.warn?.('prompt-optimizer: autoOptimize is disabled — host does not expose createUserMessage');
        return;
    }
    if (typeof ctx.on !== 'function') {
        // Registration is unconditional now (live switch), so a host surface
        // without the event bus must degrade this feature, not the plugin load.
        ctx.logger?.warn?.('prompt-optimizer: autoOptimize is disabled — host does not expose ctx.on');
        return;
    }
    ctx.on('agent/pre-step', async (payload, next) => {
        // Live switch (see above): read per use, never captured at registration.
        if (!config.autoOptimize)
            return next();
        const prefix = config.autoOptimizePrefix;
        let attempted = false;
        let replaced = false;
        const nextMessages = [];
        for (let index = 0; index < payload.messages.length; index++) {
            const message = payload.messages[index];
            const text = messageText(message);
            // All-mode (config `autoOptimizeAll` or the runtime `/auto-optimize`
            // switch) optimizes every non-empty text message; otherwise only
            // trigger-prefixed messages are eligible.
            const allMode = service.isAutoOptimizeAll();
            // Anti-loop: our own replacement is never eligible, in any mode.
            const matches = !isPromptOptimizerMessage(message, text)
                && (allMode ? text.trim().length > 0 : isTriggered(text, prefix));
            if (!attempted && matches) {
                attempted = true;
                const instruction = (allMode ? text : text.slice(prefix.length)).trim();
                // Context-aware mode: the messages before this one are the
                // conversation context; the instruction itself is excluded.
                // An explicit `@session:current` token gathers even when the
                // ambient context switch is off (batch 4 opt-in).
                const wantContext = config.contextAware
                    || (config.referenceExpansion === true && hasCurrentSessionToken(instruction));
                const context = wantContext
                    ? gatherConversationContext(payload.messages.slice(0, index).map((prior) => ({
                        content: prior.content,
                        role: contextMessageRole(prior),
                    })), {
                        maxMessages: config.contextMaxMessages,
                        maxTokens: config.contextMaxTokens,
                        en: (service.resolveMetaLanguage?.(instruction) ?? detectLanguage(instruction)) === 'en',
                    })
                    : '';
                // Same source as the cache scope: a real session id wires the
                // session-goal registry; no id → no sessionId (never a shared
                // global entry).
                const sessionId = sessionIdFromAgent(payload.agent);
                try {
                    const result = await service.optimize(instruction, {
                        signal: payload.signal,
                        cacheScope: sessionCacheScope(payload.agent, 'hook'),
                        ...(sessionId !== undefined ? { sessionId } : {}),
                        ...(context.length > 0 ? { context } : {}),
                    });
                    if (result.optimized) {
                        nextMessages.push(optimizedMessage(result.prompt, config.hookIncludeOriginal, instruction, capabilities, (service.resolveMetaLanguage?.(instruction) ?? detectLanguage(instruction)) === 'en'));
                        replaced = true;
                        continue;
                    }
                }
                catch {
                    // Optimization failed (model error, timeout, cancellation): keep the
                    // original message and let the step proceed unoptimized.
                }
            }
            nextMessages.push(message);
        }
        if (!replaced)
            return next();
        return { kind: 'enter', messages: nextMessages };
    });
}
