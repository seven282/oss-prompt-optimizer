import { OptimizeError, OptimizeErrorCode, OPTIMIZE_ERROR_TEXT } from './errors.js';
import { deriveSessionContext, sessionCacheScope, sessionIdFromAgent } from './context.js';
import { hasCurrentSessionToken } from './references.js';
import { detectLanguage, matchScene, renderSceneTemplate } from './meta.js';
import { buildLocalTemplate, localTemplateGate } from './local.js';
import { formatEvalAb, formatEvalComparison, formatEvalRun, evalAbToken, evalVerdictToken } from './eval.js';
import { historyPreview } from './history.js';
import { formatMetaAdvice } from './metaopt.js';
import { formatStatus } from './status.js';
/** Stable machine-readable token for the current role-document language mode. */
function metaLanguageToken(language) {
    if (language === 'auto')
        return 'META_LANGUAGE:AUTO';
    return language === 'en' ? 'META_LANGUAGE:EN' : 'META_LANGUAGE:ZH';
}
/**
 * Best-effort conversation context from the receiving agent's live session.
 * The exact session API is duck-typed (`agent.session.deriveMessages()`),
 * so a missing method or any error yields `undefined` — the optimization
 * then simply runs without context. Session messages include the current
 * command record; the last message is dropped so the command line itself is
 * not treated as user context.
 */
function sessionContext(agent, service, instruction = '') {
    // An explicit `@session:current` token (with reference expansion
    // enabled) is itself the opt-in, so it gathers even when the ambient
    // `contextAware` switch is off.
    const explicit = service.isReferenceExpansionEnabled?.() === true && hasCurrentSessionToken(instruction);
    if (agent === undefined || (!service.isContextAware() && !explicit))
        return undefined;
    return deriveSessionContext(agent, service.contextConfig(), service.getMetaPromptLanguage?.() === 'en');
}
/** Direction presets for preview re-optimization (batch 3, M4). */
const ITERATE_DIRECTIONS = {
    concise: { zh: '在不丢失目标、约束与关键信息的前提下，把这份提示词改得更简洁：删冗余、合并重复表述。保留原有结构与语言；若原文含「延伸洞察」附录，保留附录。', en: 'Make this prompt more concise without losing the goal, constraints or key information: cut redundancy and merge repetition. Keep the structure and language; keep any insights appendix.' },
    detailed: { zh: '把这份提示词改得更详细：补齐隐含的约束、验收标准与边界情况，但不引入原文没有的新目标。保留原有结构与语言；若原文含「延伸洞察」附录，保留附录。', en: 'Make this prompt more detailed: fill in implicit constraints, acceptance criteria and edge cases without adding goals the original does not have. Keep the structure and language; keep any insights appendix.' },
    technical: { zh: '把这份提示词改得更技术化：术语精确、参数与格式写明、验收可机检，但不改变目标。保留原有结构与语言；若原文含「延伸洞察」附录，保留附录。', en: 'Make this prompt more technical: precise terminology, explicit parameters and formats, machine-checkable acceptance, same goal. Keep the structure and language; keep any insights appendix.' },
};
/**
 * Progress registry for ✨ runs, keyed by the client-generated runId. The
 * service is a singleton and its stats are global last-run data, so progress
 * must be per-run or concurrent sessions would read each other's stage.
 * Entries are dropped when the run settles; a poll after that reads `done`.
 */
const clientProgress = new Map();
/** Machine token prefix for client-protocol successes. */
function clientSuccess(preview, text) {
    return { kind: 'success', text: `OPTIMIZE_RESULT:PREVIEW=${preview ? 1 : 0}\n${text}` };
}
/** Machine token prefix for client-protocol failures (error code survives). */
function clientError(code, text) {
    return { kind: 'error', text: `OPTIMIZE_ERROR:${code}\n${text}` };
}
/**
 * Register the `/optimize` and `/template` commands. The browser client drives
 * the input-box buttons through the already-generated `commands` Remote
 * namespace (`ctx.remote.commands.execute(sessionId, ...)`) — the one
 * client→host RPC path that ships with strict descriptors and is guaranteed to
 * be claimed by the host gateway (custom `@Remote` namespaces require SRC
 * discovery, which is unreliable in deployed compositions).
 *
 * The `/optimize` command supports sub-commands via flags:
 *   `/optimize <instruction>`           — optimize a raw instruction
 *   `/optimize --stats`                 — report run statistics
 *   `/optimize --status`                — live status (params/source/stats/prefs/events)
 *   `/optimize --language <mode>`       — switch role-document language
 *   `/optimize --auto <on|off|toggle>`  — switch auto-optimize mode
 *
 * Effect-scoped: the registrations are removed on plugin dispose.
 */
export function registerOptimizeCommand(ctx, service) {
    /** Shared optimize handler; `senseNeeds` enables the 造梦模式 appendix (/dream). */
    const optimizeHandler = async (invocation, senseNeeds) => {
        const text = invocation.rawInput.trim();
        if (text.length === 0) {
            return { kind: 'error', text: 'prompt-optimize: 请提供要优化的指令' };
        }
        try {
            const context = sessionContext(invocation.agent, service, text);
            const sessionId = sessionIdFromAgent(invocation.agent);
            const result = await service.optimize(text, {
                signal: invocation.signal,
                senseNeeds,
                cacheScope: sessionCacheScope(invocation.agent, 'command'),
                ...(sessionId !== undefined ? { sessionId } : {}),
                ...(context !== undefined && context.length > 0 ? { context } : {}),
            });
            if (result.optimized)
                return { kind: 'success', text: result.prompt };
            return { kind: 'error', text: result.error ?? 'prompt-optimize: 优化失败' };
        }
        catch (error) {
            if (error instanceof OptimizeError) {
                // 稳定码优先；UNKNOWN 码透传原始 message（含 harness 错误细节，如
                // provider 报错原文——C-2 修复后 terminal error finish 归为 UNKNOWN）。
                if (error.code === OptimizeErrorCode.UNKNOWN && error.message.length > 0) {
                    return { kind: 'error', text: error.message };
                }
                return { kind: 'error', text: OPTIMIZE_ERROR_TEXT[error.code] };
            }
            return { kind: 'error', text: `prompt-optimize: ${error instanceof Error ? error.message : String(error)}` };
        }
    };
    /**
     * Client protocol (batch 3): `/optimize --client <JSON>` is the ✨ button's
     * machine channel — preview flag, error codes, iterate directions and real
     * progress polling all ride it, while hand-typed `/optimize` output stays
     * exactly as before. Payload: {op, runId, draft?, lastOptimized?, direction?}.
     */
    const clientHandler = async (invocation) => {
        let payload;
        try {
            payload = JSON.parse(invocation.rawInput.trim().replace(/^--client\s*/, ''));
        }
        catch {
            return clientError(OptimizeErrorCode.UNKNOWN, 'prompt-optimize: malformed client payload');
        }
        const runId = typeof payload.runId === 'string' && payload.runId.length > 0 ? payload.runId : undefined;
        if (payload.op === 'progress') {
            const entry = runId !== undefined ? clientProgress.get(runId) : undefined;
            return {
                kind: 'success',
                text: entry === undefined
                    ? 'OPTIMIZE_PROGRESS:done|0'
                    : `OPTIMIZE_PROGRESS:${entry.stage}|${entry.attempt}`,
            };
        }
        const onProgress = runId === undefined
            ? undefined
            : (stage, attempt) => {
                const entry = clientProgress.get(runId);
                if (entry !== undefined) {
                    entry.stage = stage;
                    entry.attempt = attempt;
                }
            };
        if (runId !== undefined)
            clientProgress.set(runId, { stage: 'analyzing', attempt: 0, startedAt: Date.now() });
        try {
            const draftText = typeof payload.draft === 'string' ? payload.draft : '';
            const context = sessionContext(invocation.agent, service, draftText);
            const cacheScope = sessionCacheScope(invocation.agent, 'command');
            const sessionId = sessionIdFromAgent(invocation.agent);
            const shared = {
                signal: invocation.signal,
                cacheScope,
                ...(sessionId !== undefined ? { sessionId } : {}),
                ...(context !== undefined && context.length > 0 ? { context } : {}),
                ...(onProgress !== undefined ? { onProgress } : {}),
            };
            let result;
            if (payload.op === 'iterate') {
                const last = typeof payload.lastOptimized === 'string' ? payload.lastOptimized : '';
                const direction = typeof payload.direction === 'string' && payload.direction in ITERATE_DIRECTIONS
                    ? payload.direction
                    : undefined;
                if (last.trim().length === 0 || direction === undefined) {
                    return clientError(OptimizeErrorCode.EMPTY_INPUT, 'prompt-optimize: iterate needs lastOptimized and a direction');
                }
                const lang = detectLanguage(last) === 'en' ? 'en' : 'zh';
                result = await service.iterate(last, ITERATE_DIRECTIONS[direction][lang], shared);
            }
            else if (payload.op === 'optimize') {
                const draft = typeof payload.draft === 'string' ? payload.draft : '';
                if (draft.trim().length === 0) {
                    return clientError(OptimizeErrorCode.EMPTY_INPUT, 'prompt-optimize: 请提供要优化的指令');
                }
                result = await service.optimize(draft, shared);
            }
            else if (payload.op === 'enhance-undo') {
                // Stage three (#6): undo after an enhanced write-back — adoption inverse.
                service.recordEnhanceUndo();
                return { kind: 'success', text: 'ENHANCE_UNDO:OK' };
            }
            else {
                return clientError(OptimizeErrorCode.UNKNOWN, 'prompt-optimize: unknown client op');
            }
            if (result.optimized) {
                // Enhancement pipeline stage one: carry the report so the preview can
                // show "this enhancement added ..." and color the diff by element.
                const report = result.enhanceReport;
                // Best-of-N selection (Arena panel): counts and verdicts only — never
                // judge reasoning, which would quote the prompt.
                const selection = result.selection;
                let text = report
                    ? `ENHANCE=${JSON.stringify({ mode: report.mode, profileApplied: report.profileApplied, applied: report.applied })}
${result.prompt}`
                    : result.prompt;
                if (selection !== undefined) {
                    text = `SEL=${JSON.stringify({
                        chosenIndex: selection.chosenIndex,
                        reason: selection.reason,
                        mode: selection.mode ?? 'pointwise',
                        eligible: selection.eligible,
                        candidates: selection.scores.length,
                        matches: (selection.pairwise ?? []).map((match) => ({
                            holder: match.holder,
                            challenger: match.challenger,
                            won: match.challengerWon,
                        })),
                    })}
${text}`;
                }
                return clientSuccess(service.isPreviewBeforeWrite(), text);
            }
            return clientError(result.errorCode ?? OptimizeErrorCode.UNKNOWN, result.error ?? 'prompt-optimize: 优化失败');
        }
        catch (error) {
            if (error instanceof OptimizeError) {
                return clientError(error.code, error.code === OptimizeErrorCode.UNKNOWN && error.message.length > 0 ? error.message : OPTIMIZE_ERROR_TEXT[error.code]);
            }
            return clientError(OptimizeErrorCode.UNKNOWN, `prompt-optimize: ${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            if (runId !== undefined)
                clientProgress.delete(runId);
        }
    };
    // Unified `/optimize` command with flag-based sub-commands.
    ctx.commands.register({
        name: 'optimize',
        description: 'Optimize a raw instruction (--stats / --status / --select / --feedback / --language / --auto / --insights / --set-*)',
        input: { hint: '<指令> | --stats | --status | --select | --feedback | --language auto|中文|英文 | --auto on|off|toggle | --insights | --set-profile balanced|fast' },
        handler: async (invocation) => {
            const raw = invocation.rawInput.trim();
            // --- Flag: --client (✨ machine protocol, batch 3) ---
            if (raw.startsWith('--client'))
                return clientHandler(invocation);
            // --- Flag: --stats ---
            if (raw === '--stats' || raw.startsWith('--stats ')) {
                const stats = service.getStats();
                // 1.10.0: the trailing REAL*/USAGE* fields are provider-reported; the
                // leading TOKENS/INPUT pair stays the heuristic estimate, because a
                // caller that used the token before this version must keep working and
                // `USAGECALLS:0` is what tells the two apart.
                const last = stats.lastRunUsage;
                const real = last === null
                    ? 'REALIN:0|REALOUT:0|REALCALLS:0'
                    : `REALIN:${last.inputTokens + last.cacheReadTokens + last.cacheWriteTokens}|REALOUT:${last.outputTokens}|REALCALLS:${last.calls}`;
                // 1.12.0: SELECT* reports the best-of-N outcome (`SELRUNS:0` when the
                // feature never ran), FEEDBACK* the host signal counts.
                const select = `SELRUNS:${stats.selectRuns}|SELGAINS:${stats.selectGains}|SELCAND:${stats.lastSelectCandidates}|SELCHOSEN:${stats.lastSelectChosen}|SELSCORE:${stats.lastSelectScore}|SELGATE:${stats.lastSelectGate}`;
                const feedback = `FBSESSIONS:${stats.feedbackSessions}|FBPOS:${stats.feedbackPositive}|FBNEG:${stats.feedbackNegative}|FBBIAS:${stats.feedbackBiasApplied}`;
                // 1.13.0: which model the last run actually called. Empty values mean
                // the run called no model (cache hit / local render). Appended last so
                // a consumer written against the older prefix keeps parsing.
                const route = stats.lastRunRoute;
                const model = route === null
                    ? 'MODEL:|PROVIDER:|EFFORT:'
                    : `MODEL:${route.model}|PROVIDER:${route.provider}|EFFORT:${route.reasoningEffort ?? ''}`;
                return {
                    kind: 'success',
                    text: `OPTIMIZE_STATS:TOKENS:${stats.lastOutputTokens}|INPUT:${stats.lastInputTokens}|CALLS:${stats.lastRunCalls}|LASTMSCALL:${stats.lastCallMs}|LOCAL:${stats.local}|REFINED:${stats.refined}|${real}|CACHER:${stats.cacheReadTokens}|CACHEW:${stats.cacheWriteTokens}|USAGECALLS:${stats.usageCalls}|${select}|${feedback}|ENHRUNS:${stats.enhanceRuns}|ENHANS:${stats.enhanceAnswered}|ENHUND:${stats.enhanceUndone}|${model}`,
                };
            }
            // --- Flag: --feedback (1.12.0 P1-B) ---
            // Reads the host's own per-message judgments. Counts and category slugs
            // only: the free-text note a human typed is never copied out of the host
            // store, so this output can be pasted or logged safely.
            if (raw === '--feedback' || raw.startsWith('--feedback ')) {
                const lang = service.getMetaPromptLanguage() === 'en' ? 'en' : 'zh';
                try {
                    await service.scanFeedback();
                }
                catch {
                    // Reading signals is best-effort; render whatever is already known.
                }
                return { kind: 'success', text: service.formatFeedbackSignals(lang) };
            }
            // --- Flag: --select (1.12.0 P1-A) ---
            // The best-of-N outcome of the last run, spelled out: which candidate was
            // adopted, why, and what each one scored. The reasoning behind a choice
            // has to be readable, or "we picked #2" is a claim without a reason.
            if (raw === '--select' || raw.startsWith('--select ')) {
                const lang = service.getMetaPromptLanguage() === 'en' ? 'en' : 'zh';
                const stats = service.getStats();
                if (stats.lastSelectCandidates <= 1) {
                    return {
                        kind: 'success',
                        text: lang === 'zh'
                            ? 'prompt-optimize: 未启用择优（selectCandidates=1）——单候选时为历史行为。设为 >1（如 3）后 /optimize 会生成多个候选并按判官分数择优。'
                            : 'prompt-optimize: selection off (selectCandidates=1) — single-candidate behaviour is unchanged. Set it >1 (e.g. 3) to generate several candidates and keep the best.',
                    };
                }
                const parts = [
                    lang === 'zh'
                        ? `prompt-optimize: 上次择优 ${stats.lastSelectChosen}/${stats.lastSelectCandidates}（分数 ${stats.lastSelectScore > 0 ? stats.lastSelectScore.toFixed(2) : 'n/a'}，结构门通过 ${stats.lastSelectGate}）`
                        : `prompt-optimize: last selection ${stats.lastSelectChosen}/${stats.lastSelectCandidates} (score ${stats.lastSelectScore > 0 ? stats.lastSelectScore.toFixed(2) : 'n/a'}, ${stats.lastSelectGate} passed the gate)`,
                    lang === 'zh'
                        ? `  累计 ${stats.selectRuns} 次择优，${stats.selectGains} 次换用非首个候选`
                        : `  ${stats.selectRuns} selection run(s), ${stats.selectGains} replaced the first draw`,
                ];
                const detail = service.selectSummary();
                if (detail !== undefined)
                    parts.push(detail);
                return { kind: 'success', text: parts.join('\n') };
            }
            // --- Flag: --language ---
            if (raw.startsWith('--language')) {
                const arg = raw.replace(/^--language\s*/, '').trim();
                if (arg === '' || arg === 'status') {
                    return { kind: 'success', text: metaLanguageToken(service.getMetaPromptLanguage()) };
                }
                if (arg === 'auto' || arg === '中文' || arg === '英文') {
                    service.setMetaPromptLanguage(arg === 'auto' ? 'auto' : arg === '英文' ? 'en' : 'zh');
                    return { kind: 'success', text: metaLanguageToken(service.getMetaPromptLanguage()) };
                }
                return { kind: 'error', text: 'prompt-optimize: 用法 /optimize --language auto | 中文 | 英文 | status' };
            }
            // --- Flag: --enhance (stage five #5: project profile visibility) ---
            if (raw.startsWith('--enhance')) {
                const arg = raw.replace(/^--enhance\s*/, '').trim();
                if (arg === 'clear') {
                    service.clearProjectProfile();
                    return { kind: 'success', text: 'prompt-optimize: 项目画像已清除 / project profile cleared' };
                }
                const en = service.getMetaPromptLanguage() === 'en';
                const lines = service.projectProfileLines(en);
                if (lines.length === 0) {
                    return { kind: 'success', text: en
                            ? 'prompt-optimize: no project profile yet — it is extracted when enhanceMode=full runs with signals (files/history).'
                            : 'prompt-optimize: 暂无项目画像——enhanceMode=full 且有信号（文件/历史）时会自动提取。' };
                }
                return { kind: 'success', text: `OPTIMIZE_PROFILE:\n${lines.join('\n')}` };
            }
            // --- Flag: --auto ---
            if (raw.startsWith('--auto')) {
                const arg = raw.replace(/^--auto\s*/, '').trim().toLowerCase();
                const current = service.isAutoOptimizeAll();
                let next;
                switch (arg) {
                    case 'on':
                        next = true;
                        break;
                    case 'off':
                        next = false;
                        break;
                    case 'toggle':
                        next = !current;
                        break;
                    case 'status':
                        return { kind: 'success', text: current ? 'AUTO_OPTIMIZE:ON' : 'AUTO_OPTIMIZE:OFF' };
                    default:
                        return { kind: 'error', text: 'prompt-optimize: 用法 /optimize --auto on | off | toggle | status' };
                }
                service.setAutoOptimizeAll(next);
                return { kind: 'success', text: next ? 'AUTO_OPTIMIZE:ON' : 'AUTO_OPTIMIZE:OFF' };
            }
            // --- Flag: --set-profile / --set-local / --set-temperature ---
            if (raw.startsWith('--set-profile')) {
                const arg = raw.replace(/^--set-profile\s*/, '').trim().toLowerCase();
                if (arg === 'clear') {
                    service.clearUserOverride('profile');
                    return { kind: 'success', text: 'SET_PROFILE:CLEAR' };
                }
                if (arg === 'balanced' || arg === 'fast') {
                    service.setUserOverride('profile', arg);
                    return { kind: 'success', text: `SET_PROFILE:${arg.toUpperCase()}` };
                }
                return { kind: 'error', text: '用法: /optimize --set-profile balanced|fast|clear' };
            }
            if (raw.startsWith('--set-local')) {
                const arg = raw.replace(/^--set-local\s*/, '').trim().toLowerCase();
                if (arg === 'clear') {
                    service.clearUserOverride('local');
                    return { kind: 'success', text: 'SET_LOCAL:CLEAR' };
                }
                if (['on', 'off', 'hybrid'].includes(arg)) {
                    service.setUserOverride('local', arg);
                    return { kind: 'success', text: `SET_LOCAL:${arg.toUpperCase()}` };
                }
                return { kind: 'error', text: '用法: /optimize --set-local on|off|hybrid|clear' };
            }
            if (raw.startsWith('--set-temperature')) {
                const arg = raw.replace(/^--set-temperature\s*/, '').trim();
                if (arg === 'clear') {
                    service.clearUserOverride('temperature');
                    return { kind: 'success', text: 'SET_TEMPERATURE:CLEAR' };
                }
                const n = parseFloat(arg);
                if (Number.isFinite(n) && n >= 0 && n <= 2) {
                    service.setUserOverride('temperature', arg);
                    return { kind: 'success', text: `SET_TEMPERATURE:${n}` };
                }
                return { kind: 'error', text: '用法: /optimize --set-temperature 0.0-2.0|clear' };
            }
            // --- Flags: --history / --favorite (batch 5, opt-in) ---
            if (raw === '--history' || raw.startsWith('--history ')) {
                const arg = raw.replace(/^--history\s*/, '').trim();
                const lang = service.getMetaPromptLanguage() === 'en' ? 'en' : 'zh';
                if (arg === 'clear' || arg === 'clear --keep-fav') {
                    const removed = service.clearPromptHistory(arg.includes('--keep-fav'));
                    return { kind: 'success', text: `HISTORY_CLEARED:${removed}` };
                }
                if (arg.startsWith('show ')) {
                    const entries = service.getPromptHistory();
                    const index = Number.parseInt(arg.slice(5).trim(), 10);
                    const entry = Number.isInteger(index) ? entries[index - 1] : entries.find((e) => e.id === arg.slice(5).trim());
                    if (entry === undefined)
                        return { kind: 'error', text: 'prompt-optimize: 历史条目不存在（先 /optimize --history 看编号）' };
                    return { kind: 'success', text: entry.output };
                }
                const favoritesOnly = arg === 'fav';
                const entries = service.getPromptHistory(favoritesOnly);
                if (entries.length === 0) {
                    return { kind: 'success', text: service.isHistoryEnabled()
                            ? (lang === 'zh' ? 'prompt-optimize: 历史为空。' : 'prompt-optimize: history is empty.')
                            : (lang === 'zh'
                                ? 'prompt-optimize: 历史未开启——在设置开启 historyEnabled 后，成功优化的原文与结果才会存入本机 state.json（0600、上限裁剪）；默认不存任何原文。'
                                : 'prompt-optimize: history is off — enable historyEnabled in Settings to store successful runs locally in state.json (0600, capped); by default no raw text is stored.') };
                }
                const lines = entries.map((entry, i) => `  ${i + 1}. ${entry.favorite ? '★' : '☆'} [${entry.id}] ${historyPreview(entry)}`);
                return { kind: 'success', text: `prompt-optimize: ${favoritesOnly ? '收藏' : '历史'} ${entries.length} 条（--history show <编号> 取全文，--favorite <编号> 收藏/取消，--history clear 清除）\n${lines.join('\n')}` };
            }
            if (raw === '--favorite' || raw.startsWith('--favorite ')) {
                const arg = raw.replace(/^--favorite\s*/, '').trim();
                const entries = service.getPromptHistory();
                const index = Number.parseInt(arg, 10);
                const target = arg === '' || arg === 'last'
                    ? undefined
                    : Number.isInteger(index) && String(index) === arg ? entries[index - 1]?.id : arg;
                if (arg !== '' && arg !== 'last' && target === undefined) {
                    return { kind: 'error', text: 'prompt-optimize: 历史条目不存在（先 /optimize --history 看编号）' };
                }
                const updated = service.togglePromptFavorite(target);
                if (updated === undefined) {
                    return { kind: 'error', text: service.isHistoryEnabled()
                            ? 'prompt-optimize: 历史为空，无可收藏。'
                            : 'prompt-optimize: 历史未开启（historyEnabled），无可收藏。' };
                }
                return { kind: 'success', text: `HISTORY_FAVORITE:${updated.favorite ? 'ON' : 'OFF'}:${updated.id}` };
            }
            // --- Flag: --insights ---
            if (raw === '--insights' || raw.startsWith('--insights ')) {
                const lang = service.getMetaPromptLanguage() === 'en' ? 'en' : 'zh';
                const insights = service.getInsights(lang);
                return { kind: 'success', text: insights };
            }
            // --- Flag: --status (P1, 1.7.9) 运行时状态 ---
            if (raw === '--status' || raw.startsWith('--status ')) {
                const lang = service.getMetaPromptLanguage() === 'en' ? 'en' : 'zh';
                const snapshot = service.getStatus(raw === '--status' ? '' : raw.slice('--status '.length));
                return { kind: 'success', text: `STATUS_OK\n${formatStatus(snapshot, lang)}` };
            }
            // --- Default: optimize instruction ---
            return optimizeHandler(invocation, false);
        },
    });
    // Evaluation harness (1.11.0): measure the optimizer's own output instead of
    // only asserting its shape. `/optimize-eval run` optimizes the case set,
    // scores it (deterministic gate + weighted judge rubric) and compares the
    // aggregate against the recorded baseline. Kept as its own command because a
    // run costs real model calls: it is an explicit act, never a side effect of
    // `/optimize`.
    ctx.commands.register({
        name: 'optimize-eval',
        description: 'Measure the optimizer against the golden set (run / ab / ab-compare / baseline / show / list / rubric / cases)',
        input: { hint: 'run [label] [--all] [--mine] | ab [label] [--all] [--variant local:on|off|hybrid|select:N] | ab-compare <labelA> <labelB> | baseline [label] | show | list | rubric | cases' },
        handler: async (invocation) => {
            const raw = invocation.rawInput.trim();
            const [head = '', ...rest] = raw.split(/\s+/);
            const lang = service.getMetaPromptLanguage() === 'en' ? 'en' : 'zh';
            // --- show: last run + baseline comparison ---
            if (head === 'show' || head === '') {
                const summary = service.getEvalSummary();
                if (summary.last === undefined) {
                    return { kind: 'success', text: 'prompt-optimize: 还没有评测记录，先跑 /optimize-eval run' };
                }
                const parts = [formatEvalRun(summary.last, lang)];
                if (summary.comparison !== undefined)
                    parts.push(formatEvalComparison(summary.comparison, lang));
                return { kind: 'success', text: parts.join('\n') };
            }
            // --- list: recent runs ---
            if (head === 'list') {
                const runs = service.getEvalRuns();
                if (runs.length === 0)
                    return { kind: 'success', text: 'prompt-optimize: 还没有评测记录。' };
                const lines = runs.map((run) => {
                    const when = new Date(run.ts).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', { hour12: false });
                    const score = run.aggregate === undefined ? 'n/a' : run.aggregate.toFixed(3);
                    return `  ${when}  ${score}  结构门 ${run.deterministicPass}/${run.cases}${run.label !== undefined ? `  ${run.label}` : ''}`;
                });
                return { kind: 'success', text: `prompt-optimize: 最近 ${runs.length} 次评测\n${lines.join('\n')}` };
            }
            // --- rubric: the dimensions actually in effect ---
            if (head === 'rubric') {
                const lines = service.getEvalRubric().map((dimension) => `  ${dimension.id}  权重 ${dimension.weight}  ${dimension.alwaysApplicable ? '' : '（按需启用）'}${lang === 'zh' ? dimension.descriptionZh : dimension.descriptionEn}`);
                return { kind: 'success', text: `prompt-optimize: 评测维度\n${lines.join('\n')}` };
            }
            // --- cases: the case ids a run would use ---
            if (head === 'cases') {
                const all = rest.includes('--all');
                const cases = service.listEvalCases({ all });
                const lines = cases.map((item) => `  ${item.id}${item.core ? ' [core]' : ''}${item.injection ? ' [注入探针]' : ''}`);
                return { kind: 'success', text: `prompt-optimize: ${all ? '全部' : '默认（core）'}用例 ${cases.length} 条\n${lines.join('\n')}` };
            }
            // --- advise: P4 offline meta-optimization advice (opt-in, text-free) ---
            if (head === 'advise') {
                const report = service.getMetaAdvice();
                return { kind: 'success', text: formatMetaAdvice(report, lang) };
            }
            // --- ab-compare: paired-compare two recorded runs (offline, no calls) ---
            if (head === 'ab-compare') {
                const [labelA, labelB] = rest.filter((token) => !token.startsWith('--'));
                const a = labelA !== undefined ? service.findEvalRun(labelA) : undefined;
                const b = labelB !== undefined ? service.findEvalRun(labelB) : undefined;
                if (a === undefined || b === undefined) {
                    return { kind: 'error', text: '用法: /optimize-eval ab-compare <labelA> <labelB>（label 见 /optimize-eval list）' };
                }
                const comparison = service.compareEvalRuns(a, b);
                const text = [formatEvalAb(a, b, comparison, lang), evalAbToken(a, b, comparison)].join('\n');
                return comparison.gate === 'fail' ? { kind: 'error', text } : { kind: 'success', text };
            }
            // --- ab: real paired run, control A vs variant B (two eval runs) ---
            if (head === 'ab') {
                const all = rest.includes('--all');
                const variantToken = rest.find((token) => token.startsWith('--variant='))
                    ?? (rest.includes('--variant') ? `--variant=${rest[rest.indexOf('--variant') + 1] ?? ''}` : undefined);
                const variant = variantToken?.slice('--variant='.length) ?? '';
                let variantLocalTemplate;
                let variantSelectCandidates;
                if (variant.startsWith('local:')) {
                    const value = variant.slice('local:'.length);
                    if (value !== 'on' && value !== 'off' && value !== 'hybrid') {
                        return { kind: 'error', text: '用法: --variant local:on|off|hybrid 或 select:1-5' };
                    }
                    variantLocalTemplate = value;
                }
                else if (variant.startsWith('select:')) {
                    const value = Number.parseInt(variant.slice('select:'.length), 10);
                    if (!Number.isInteger(value) || value < 1 || value > 5) {
                        return { kind: 'error', text: '用法: --variant local:on|off|hybrid 或 select:1-5' };
                    }
                    variantSelectCandidates = value;
                }
                else if (variant !== '') {
                    return { kind: 'error', text: '用法: --variant local:on|off|hybrid 或 select:1-5' };
                }
                const label = rest.find((token) => !token.startsWith('--') && token !== variant);
                try {
                    const { a, b, comparison } = await service.runEvalAb({
                        all,
                        signal: invocation.signal,
                        ...(label !== undefined ? { label } : {}),
                        ...(variantLocalTemplate !== undefined ? { variantLocalTemplate } : {}),
                        ...(variantSelectCandidates !== undefined ? { variantSelectCandidates } : {}),
                    });
                    const text = [formatEvalRun(a, lang), formatEvalRun(b, lang), formatEvalAb(a, b, comparison, lang), evalAbToken(a, b, comparison)].join('\n');
                    return comparison.gate === 'fail' ? { kind: 'error', text } : { kind: 'success', text };
                }
                catch (error) {
                    return { kind: 'error', text: `prompt-optimize: A/B 评测失败 ${error instanceof Error ? error.message : String(error)}` };
                }
            }
            // --- baseline: record a run as the comparison point ---
            if (head === 'baseline') {
                const label = rest.find((token) => !token.startsWith('--'));
                const recorded = service.setEvalBaseline(label);
                if (recorded === undefined) {
                    return { kind: 'error', text: 'prompt-optimize: 没有可记录的评测运行，先跑 /optimize-eval run' };
                }
                const score = recorded.aggregate === undefined ? 'n/a' : recorded.aggregate.toFixed(3);
                return { kind: 'success', text: `EVAL_BASELINE:SET:${score}|CASES:${recorded.cases}` };
            }
            if (head !== 'run') {
                return { kind: 'error', text: '用法: /optimize-eval run [label] [--all] [--mine] | ab [label] [--all] [--variant local:on|select:N] | ab-compare <labelA> <labelB> | baseline [label] | show | list | rubric | cases | advise' };
            }
            // --- run ---
            const all = rest.includes('--all');
            const mine = rest.includes('--mine');
            // `--mine` cannot bypass the config opt-in: mining searches every
            // session on this machine and sends the snippets to the model, so the
            // deployment-level switch (`evalMineSessions`) is the consent gate and
            // the flag only asks. Refuse loudly instead of silently not mining.
            if (mine && !service.isEvalMineEnabled()) {
                return {
                    kind: 'error',
                    text: lang === 'zh'
                        ? 'prompt-optimize: --mine 未生效——会话挖掘需先在配置中开启 evalMineSessions: true（开启后无旗标也会挖掘）。挖掘会检索本机全部会话，命中的指令片段会作为评测样本送模型。'
                        : 'prompt-optimize: --mine has no effect — session mining must first be enabled with evalMineSessions: true in config (once enabled, runs mine even without the flag). Mining searches every session on this machine and sends the matched instruction snippets to the model as eval cases.',
                };
            }
            const label = rest.find((token) => !token.startsWith('--'));
            try {
                const { run, comparison } = await service.runEval({
                    all,
                    mine,
                    signal: invocation.signal,
                    ...(label !== undefined ? { label } : {}),
                });
                const text = [formatEvalRun(run, lang), formatEvalComparison(comparison, lang), evalVerdictToken(run, comparison)].join('\n');
                // A regression is reported as an error result so a caller (script, CI,
                // another plugin) can branch on it without parsing the prose.
                return comparison.verdict === 'regress'
                    ? { kind: 'error', text }
                    : { kind: 'success', text };
            }
            catch (error) {
                if (error instanceof OptimizeError) {
                    return { kind: 'error', text: error.code === OptimizeErrorCode.UNKNOWN ? error.message : OPTIMIZE_ERROR_TEXT[error.code] };
                }
                return { kind: 'error', text: `prompt-optimize: 评测失败 ${error instanceof Error ? error.message : String(error)}` };
            }
        },
    });
    // Quick scene template (1.5.1): `/template <场景>` returns a ready-to-fill
    // four-section template for a detected subcategory — no model call, zero
    // latency/cost. The client renders it as-is.
    // 1.5.6 方案 B: `/template <场景> <指令>`（如 `/template 周报 总结本周进展`）
    // 返回「预填版」——指令经 localTemplateGate 门控通过时用 buildLocalTemplate
    // 本地渲染成品四段（零 token）；门控拒绝时回退骨架并提示走 /optimize。
    ctx.commands.register({
        name: 'template',
        description: 'Return a ready-to-fill scene template (no model call)',
        handler: async (invocation) => {
            const arg = invocation.rawInput.trim();
            if (arg.length === 0) {
                return { kind: 'error', text: 'prompt-optimize: 用法 /template <场景>（如：周报、邮件、数据分析、部署…）' };
            }
            // 先尝试「场景 + 指令」拆分：首 token 必须独立命中场景（防止把整串当
            // 场景名的关键词子串误匹配），剩余部分作为预填指令。
            let subtype;
            let instruction;
            const parts = arg.split(/\s+/);
            if (parts.length >= 2) {
                const head = parts[0] ?? '';
                const rest = parts.slice(1).join(' ').trim();
                const headMatch = matchScene(head);
                if (headMatch !== undefined && rest.length > 0) {
                    subtype = headMatch;
                    instruction = rest;
                }
            }
            // 无指令拆分 → 整体匹配场景（`/template 周报` 或 `数据分析` 等）。
            if (subtype === undefined) {
                subtype = matchScene(arg);
            }
            if (subtype === undefined) {
                return { kind: 'error', text: `prompt-optimize: 未识别场景 "${arg}"；支持：周报/邮件/文案/翻译/创作/润色/简历/演讲/演示/数据分析/研究/评估/预测/bug修复/新功能/重构/审查/脚本/部署/安装/排查/运维` };
            }
            const en = service.getMetaPromptLanguage() === 'en';
            if (instruction !== undefined) {
                const gate = localTemplateGate(instruction, 'hybrid');
                if (gate.ok) {
                    return { kind: 'success', text: buildLocalTemplate(instruction, subtype, en ? 'en' : 'zh', undefined, service.getOutputStyle()) };
                }
                // 门控拒绝：回退骨架，附提示。
                // P3（learning≠off 才启用）：bandit 若更偏好预填，附一行建议，让用户
                // 知道可以更具体地补充可抽取信号。learning off 时这段输出与旧版逐字一致。
                const route = service.templateRouteSuggestion(arg);
                const routeHint = route === 'prefill'
                    ? (en
                        ? '\n\n（路由建议：补充具体目标/受众后可走零 token 预填）'
                        : '\n\n（路由建议：补充具体目标/受众后可走零 token 预填）')
                    : '';
                return {
                    kind: 'success',
                    text: `${renderSceneTemplate(subtype, en, service.getOutputStyle())}\n\n（未识别可本地填充的信号——个性化需求请用 /optimize 走完整优化）${routeHint}`,
                };
            }
            return { kind: 'success', text: renderSceneTemplate(subtype, en, service.getOutputStyle()) };
        },
    });
}
