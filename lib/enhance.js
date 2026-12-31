/**
 * Enhancement pipeline stage one (`enhanceMode`, 默认 off): deterministic glue
 * between the project profile and the clarifying cards.
 *
 * `clarify` attaches chip-style clarifying cards (question + candidate answers
 * + default) to the result; `full` additionally injects the `{{项目画像}}`
 * block — stack / recurring terms / adopted conventions extracted from
 * referenced files, session history and current conventions — and a structured
 * report of what was applied, so a UI can show "this enhancement added …".
 * Everything here is zero-model-call and deterministic: the block costs
 * nothing, never hallucinates, and is fenced upstream as pure data.
 *
 * @module enhance
 */
import { buildProjectProfile, profileBlock } from './profile.js';
import { buildClarifyCards } from './clarify.js';
/**
 * Build the enhance context for one run. Deterministic; `cards` mirrors the
 * plain clarifying questions (same detection, same order) with candidate
 * answers inferred from `signals.historyInputs`.
 */
export function buildEnhanceContext(input, mode, en, maxQuestions, signals = {}) {
    const cards = buildClarifyCards(input, maxQuestions, en, undefined, {
        historyInputs: signals.historyInputs,
    });
    let block = '';
    let profile = null;
    if (mode === 'full') {
        profile = buildProjectProfile({
            files: signals.files,
            historyInputs: signals.historyInputs,
            adoptedConventions: signals.adoptedConventions,
        });
        block = profileBlock(profile, en);
    }
    const applied = [];
    if (profile !== null) {
        if (profile.stack.length > 0)
            applied.push(en ? 'stack' : '技术栈');
        if (profile.terms.length > 0)
            applied.push(en ? 'recurring terms' : '高频术语');
        if (profile.conventions.length > 0)
            applied.push(en ? 'conventions' : '既有约定');
    }
    return {
        profileBlock: block,
        profile,
        cards,
        report: { mode, profileApplied: profile !== null, applied },
    };
}
