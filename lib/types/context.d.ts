/** Minimum shape of a conversation message the gatherer can read. */
export interface ContextMessage {
    /**
     * Speaker role as the host reported it (`user` / `assistant` / …).
     * Optional and read defensively: a missing or non-string role renders
     * as `unknown` rather than throwing.
     */
    role?: unknown;
    /**
     * Text blocks (the `content` of `UserMessage` / dsh-session `Message`) or a
     * plain text string (defensive: some surfaces hand over already-rendered
     * text). Only `{ type: 'text' }` blocks are read; tool results and other
     * block kinds are skipped.
     */
    content: readonly {
        type: string;
        text?: string;
    }[] | string;
}
/**
 * The receiving session's id, duck-typed off the agent —
 * `agent.session.id`, `agent.session.sessionId`, then `agent.sessionId` —
 * because the session API is not part of this package's typed surface.
 * Returns `undefined` for any other shape (never throws): callers must
 * then NOT wire a session id at all, so unrelated sessions never share
 * one global registry entry.
 */
export declare function sessionIdFromAgent(agent: unknown): string | undefined;
/**
 * Cache scope for one internal caller (hook / command / tool): the receiving
 * session when the host exposes its id on the agent, else the caller's fixed
 * domain. Fuzzy cache reuse is confined to one scope, so a fixed domain
 * still isolates by context and route, it just cannot separate two sessions
 * of the same caller. Same source as {@link sessionIdFromAgent}, so cache
 * scope and session-goal registry always agree on the session identity.
 */
export declare function sessionCacheScope(agent: unknown, fallback: string): string;
/**
 * Speaker label for one context message, read defensively from the host
 * message's `role` field. Missing / non-string / blank roles render as
 * `unknown`; brackets and newlines are stripped so a crafted role cannot
 * forge another speaker's label line.
 */
export declare function contextMessageRole(message: ContextMessage): string;
/** Concatenated text of one message's text blocks (or the raw string). */
export declare function contextMessageText(message: ContextMessage): string;
/** Options for {@link gatherConversationContext}. */
export interface GatherContextOptions {
    /** Maximum number of recent messages to include; `<= 0` returns no context. */
    maxMessages: number;
    /**
     * Token budget for the joined context; `<= 0` disables the token guard.
     * Over budget, whole oldest messages are dropped first so the newest
     * survive intact; only a single remaining message is truncated in place.
     */
    maxTokens: number;
    /** Token estimator (harness `tokenMeter` or the heuristic default). */
    estimate?: (text: string) => number;
    /** Render the truncation marker in English (role-document language). */
    en?: boolean;
}
/**
 * Gather the recent conversation context from a message list: take the last
 * `maxMessages` messages, keep only their non-empty text, label each with
 * its speaker (`[user] …` / `[assistant] …` / `[unknown] …`), and bound
 * the result by the token budget. Returns `''` when there is nothing to
 * use (empty list, all empty texts, or `maxMessages <= 0`).
 *
 * Duplicates keep their LAST occurrence (the most recent saying of a line
 * is the live one). Over the token budget, whole oldest messages drop
 * first — the newest context is what the current instruction refers to —
 * and only when one message remains is it truncated in place with a marker.
 */
export declare function gatherConversationContext(messages: readonly ContextMessage[], options: GatherContextOptions): string;
/**
 * Wrap gathered context in the language-dependent guardrail block. Returns
 * `''` for empty input so the placeholder renders away cleanly. The guardrail
 * mirrors the meta-prompt's instruction-is-data rule: context is background
 * reference only — never to be executed, repeated, or leaked. In the
 * `'sections'` output style an extra rule tells the optimizer it MAY use the
 * context's facts to enrich the output's `## Context` section (方案 A) — this
 * is what makes the four-section result actually reflect the conversation.
 */
export declare function buildContextBlock(context: string, metaLanguage: 'zh' | 'en', outputStyle?: 'sections' | 'plain' | 'role-task-goal'): string;
/**
 * Best-effort current-session context from an agent's live session
 * (batch 4): duck-types `agent.session.deriveMessages()`, drops the
 * last message (the current command/turn record itself), and gathers
 * the rest under the given bounds. Any missing method or error yields
 * `undefined` — context is never a reason to fail a run. Shared by the
 * command and tool layers so `@session:current` means the same thing
 * on every surface.
 */
export declare function deriveSessionContext(agent: unknown, bounds: {
    maxMessages: number;
    maxTokens: number;
}, en?: boolean): string | undefined;
