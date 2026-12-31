// prompt-optimizer browser client half — hand-written in the harness ModuleLoader
// format (no bundler needed). Declared via package.json `dsh.client` and exported
// as `./client`; the harness serves this file and registers the plugin.
//
// UI:
// - ✨ optimize button (composer tool row, left): optimizes the current draft,
//   offers a one-click ↺ restore, shows spinner/error states.
// - aria-live announcements for success/failure/undo (screen readers).
//
// The role-document language is resolved automatically from the instruction
// (`metaPromptLanguage: 'auto'`, the default) — no language button is shipped.
//
// UI/UX: 28px hit area with a 16px stroke icon; theme-token colors; hover and
// active feedback; :focus-visible ring; disabled state; aria-label + tooltip.
window.__ModuleLoader__.load({
  id: 'oss-prompt-optimizer',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })
    var React = require('react')

    var name = 'prompt-optimizer-client'
    // The `commands` Remote namespace is generated and mounted at boot (strict
    // descriptor), so it is injectable — unlike a custom @Remote namespace,
    // which this deployment cannot claim on the host. Buttons drive the host's
    // `/optimize` and `/auto-optimize` commands through `remote.commands.execute`.
    //
    // 1.8.2: the inject list is the MINIMUM the client half cannot work without.
    // `configForms`, `sessions` and `locale` are all read defensively through
    // `ctx.get()`, so listing them here only turned "settings page missing" into
    // "the whole client half never loads". Gating everything on them is what made
    // a single renamed service take the ✨ button offline.
    //
    // RULE (R2): every `ctx.<name>` read in this file must appear in `inject`,
    // because reading a service that is not injected THROWS at access time.
    // Optional services therefore have to go through `ctx.get('<name>')` and be
    // null-checked — `inject` is a hard gate, `ctx.get()` is not.
    // `tests/client-inject-contract.test.ts` scans for direct reads, and
    // `scripts/client-probe.mjs` re-checks the built artifact.
    var inject = ['remote']
    // The Host plugin entry id AND the settings namespace are the same string
    // (`cordis.patch.yml` `insert.id`), which is what `configForms.get()` keys on.
    var SETTINGS_NS = 'prompt-optimizer'
    var NS = 'prompt-optimizer-client'
    // Every string a user can see lives here, in both languages. The ✨ button
    // used to build its title/aria text from hardcoded Chinese literals, which
    // is the other half of "the UI does not follow the language": a dictionary
    // that is complete except for the one control the user interacts with is
    // still a control stuck in one language (1.13.1).
    var zh = {
      'section.nav': '提示词优化',
      'section.sub': 'oss-prompt-optimizer · 配置与运行状态',
      'action.status': '查看运行状态',
      'action.reset': '恢复全部默认',
      'saved': '已保存：',
      'reset.all.done': '已恢复全部默认',
      'opt.on': '开启',
      'opt.off': '关闭',
      'field.meta': '默认 {default} · 当前 {current}',
      'btn.label': '优化提示词',
      'btn.title': '优化提示词 (prompt-optimizer)',
      'btn.busy': '正在优化…（点击取消）',
      'btn.cancel': '取消优化',
      'btn.undo': '恢复优化前的提示词',
      'btn.failed': '优化失败',
      'announce.cancelled': '已取消优化',
      'announce.restored': '已恢复优化前的原文',
      'announce.optimized': '提示词已优化，可点击撤销按钮恢复原文',
      'announce.optimized.cost': '提示词已优化（消耗约 {tokens} tokens），可点击撤销按钮恢复原文',
      'error.prefix': '优化失败：',
      'error.retry': '优化失败，请重试',
      'save.failed': '保存失败：',
      'save.rejected': '宿主拒绝了这次修改：',
      'restore.failed': '恢复失败：',
      'panel.loading': '正在读取宿主配置…',
      'panel.unavailable': '宿主未提供可写的配置服务（本页面可能不是本机地址）。请在 cordis.patch.yml 中修改本插件配置。',
      'panel.readonly': '当前连接只能读取配置，改动不会写入宿主。',
      'status.unknown.session': '设置页无法确定当前会话——请在对话中运行 /optimize --status 查看状态。',
      'status.fetch.failed': '无法获取状态：',
      'hint': '核心开关与高级区（模型来源 / 超时 / 上下文预算 / 预览）均可即时生效、无需重启；其余配置（温度 / 模板 / 评测等，大多已调优）写在 cordis.patch.yml 中。',
      'group.output': '输出', 'group.context': '情境感知', 'group.cache': '缓存', 'group.run': '运行', 'group.auto': '自动', 'group.advanced': '高级',
      'field.outputStyle': '输出形态', 'field.situationProfileLevel': '情境感知画像', 'field.contextAware': '上下文感知（自动采集对话背景）',
      'field.cacheEnabled': '结果缓存（相同请求零调用）', 'field.optimizationProfile': '优化档位', 'field.localTemplate': '本地模板（零 token）',
      'field.autoOptimize': '自动优化（前缀触发）', 'field.autoAdapt': '自迭代学习（越用越好用）',
      'field.provider': '模型 provider（空 = 跟随宿主默认）', 'field.model': '模型 model（与 provider 成对）',
      'field.timeoutMs': '单次调用超时 timeoutMs（毫秒）', 'field.contextMaxMessages': '上下文条数上限（0 = 不采集）',
      'field.contextMaxTokens': '上下文 token 预算（0 = 不截断）', 'field.previewBeforeWrite': '写回前预览（diff 确认后才写回）', 'field.shortcutOptimize': '优化快捷键（mod+shift+o，空/none 关闭）', 'field.historyEnabled': '历史/收藏（默认关，开启后原文存本机）', 'field.enhanceMode': '增强管线（澄清卡 + 项目画像）', 'opt.enhOff': '关闭', 'opt.enhClarify': '澄清卡', 'opt.enhFull': '完整（含项目画像）', 'enhance.applied': '本次增强应用了：{items}', 'action.uiLocale': '界面语言', 'uiLocale.auto': '跟随宿主', 'uiLocale.set': '界面语言已切换为：{mode}（仅影响本插件面板）', 'sel.summary': '候选对照：采纳 {chosen}/{total}（{reason}，{mode}）', 'sel.gain': '候选胜出', 'sel.baseline': '保留基线', 'sel.onlyEligible': '仅存合格候选', 'sel.modePairwise': '两两对比', 'sel.modePointwise': '逐个评分', 'sel.match': '  #{holder} ↔ #{challenger}：{outcome}', 'sel.matchWon': '挑战者胜（双序一致）', 'sel.matchKept': '持有者保持', 'action.profile': '项目画像', 'action.profileClear': '清除画像', 'profile.cleared': '已清除', 'action.clearHistory': '清除历史', 'action.clearHistoryConfirm': '再点一次确认清除历史', 'history.cleared': '历史已清除', 'shortcut.invalid': '快捷键非法或与浏览器保留组合冲突，未保存：', 'preview.favorite': '收藏', 'preview.favorited': '已收藏（需先开启历史）',
      'opt.plain': '纯文本（最省 token）', 'opt.rtg': '三要素标签', 'opt.sections': '四段结构',
      'opt.full': '完整（角色/任务/目标）', 'opt.minimal': '精简', 'opt.balanced': '均衡', 'opt.fast': '快速（省时，跳过部分校验）',
      'opt.localOff': '关闭（默认，LLM 优化）', 'opt.localOn': '开启', 'opt.hybrid': '混合',
      'model.source.follow': '当前模型来源：跟随宿主默认模型', 'model.source.pinned': '当前模型来源：已固定 provider/model',
      'model.source.half': 'provider 与 model 须成对填写；只填一个会在优化时报错（NO_MODEL_ROUTE）。',
      'field.invalid': '数值超出允许范围，未保存：',
      'preview.title': '优化预览', 'preview.original': '原文', 'preview.optimized': '优化后',
      'preview.apply': '应用到输入框', 'preview.discard': '放弃', 'preview.copy': '复制优化结果', 'preview.copied': '已复制',
      'preview.copyFailed': '复制失败，请手动选中文本复制', 'preview.concise': '更简洁', 'preview.detailed': '更详细', 'preview.technical': '更技术',
      'preview.changed': '输入框内容已变化，再点一次「应用」将覆盖当前内容',
      'preview.announce': '优化完成，预览已打开，确认后才写回',
      'stage.analyzing': '分析中', 'stage.generating': '生成中', 'stage.validating': '校验中', 'stage.elapsed': '{seconds} 秒',
      'error.card.title': '优化失败（草稿未改动）', 'error.retryBtn': '重试', 'error.dismiss': '关闭',
      'error.settingsHint': '可在 设置 → 提示词优化 的高级区调整；其余配置在 cordis.patch.yml。',
      'undo.confirm': '输入框已编辑，再点一次恢复原文（将覆盖当前编辑）',
      'error.guide.EMPTY_INPUT': '指令为空。输入指令后再优化。',
      'error.guide.NO_MODEL_ROUTE': '没有可用模型路由。去设置高级区成对填 provider/model，或清空两者跟随宿主默认。',
      'error.guide.TIMEOUT': '单次调用超时。重试，或在设置高级区调大 timeoutMs。',
      'error.guide.MAX_TOKENS': '输出超长。精简输入，或调大 maxTokens 后重启。',
      'error.guide.TOO_MANY_CALLS': '调用次数达上限。精简输入重试，或调大 maxCalls 后重启。',
      'error.guide.BUDGET_EXCEEDED': '累计 token 达上限。精简输入重试，或调大 maxTotalTokens 后重启。',
      'error.guide.MISSING_SECTIONS': '输出缺少必需段落。直接重试。',
      'error.guide.THIN_SECTIONS': '输出段落过短。补充细节后重试。',
      'error.guide.THIN_OUTPUT': '输出过短。补充细节后重试。',
      'error.guide.HEADINGS_IN_PLAIN': '纯文本模式输出带标题。直接重试。',
      'error.guide.GOAL_MISALIGNED': '输出丢失目标或约束。重试或把目标写明确。',
      'error.guide.VARIABLES_MISSING': '输出丢失或改名了草稿变量。直接重试。',
      'error.guide.META_CONTENT': '输出混入解释性内容。直接重试。',
      'error.guide.TOOL_CALL': '模型意外请求工具。重试或换模型。',
      'error.guide.UNSUPPORTED_FINISH': '模型结束原因不支持。重试或换模型。',
      'error.guide.NO_TEXT': '模型未输出文本。直接重试。',
      'error.guide.UNSUPPORTED_ENV': '宿主缺少所需接口。升级 DeepSeek Harness 到兼容版本。',
      'error.guide.UNKNOWN': '宿主或模型服务未分类错误（可能版本不兼容或装错 profile）。看原文，核对版本与安装 profile 后重试。',
    }
    var en = {
      'section.nav': 'Prompt Optimizer',
      'section.sub': 'oss-prompt-optimizer · config & status',
      'action.status': 'View status',
      'action.reset': 'Reset all to defaults',
      'saved': 'Saved: ',
      'reset.all.done': 'All defaults restored',
      'opt.on': 'On',
      'opt.off': 'Off',
      'field.meta': 'Default {default} · current {current}',
      'btn.label': 'Optimize prompt',
      'btn.title': 'Optimize prompt (prompt-optimizer)',
      'btn.busy': 'Optimizing… (click to cancel)',
      'btn.cancel': 'Cancel optimization',
      'btn.undo': 'Restore the prompt from before optimization',
      'btn.failed': 'Optimization failed',
      'announce.cancelled': 'Optimization cancelled',
      'announce.restored': 'Original draft restored',
      'announce.optimized': 'Prompt optimized — click undo to restore the original draft',
      'announce.optimized.cost': 'Prompt optimized (~{tokens} tokens) — click undo to restore the original draft',
      'error.prefix': 'Optimization failed: ',
      'error.retry': 'Optimization failed — please retry',
      'save.failed': 'Save failed: ',
      'save.rejected': 'The host refused the change: ',
      'restore.failed': 'Restore failed: ',
      'panel.loading': 'Reading host configuration…',
      'panel.unavailable': 'This host exposes no writable configuration service (this page may not be a local address). Edit this plugin in cordis.patch.yml instead.',
      'panel.readonly': 'This connection can only read configuration; changes will not reach the host.',
      'status.unknown.session': 'The settings page cannot determine the current session — run /optimize --status in a conversation to see the status.',
      'status.fetch.failed': 'Unable to fetch status: ',
      'hint': 'Core switches and the advanced section (model source / timeout / context budget / preview) apply immediately, no restart; the remaining options (temperature / templates / evaluation — mostly pre-tuned) live in cordis.patch.yml.',
      'group.output': 'Output', 'group.context': 'Context', 'group.cache': 'Cache', 'group.run': 'Run', 'group.auto': 'Auto', 'group.advanced': 'Advanced',
      'field.outputStyle': 'Output style', 'field.situationProfileLevel': 'Situation profile', 'field.contextAware': 'Context awareness (collect conversation background)',
      'field.cacheEnabled': 'Result cache (repeat requests cost zero calls)', 'field.optimizationProfile': 'Optimization profile', 'field.localTemplate': 'Local template (zero tokens)',
      'field.autoOptimize': 'Auto-optimize (prefix trigger)', 'field.autoAdapt': 'Self-iteration learning',
      'field.provider': 'Model provider (empty = follow host default)', 'field.model': 'Model id (pair with provider)',
      'field.timeoutMs': 'Per-call timeout timeoutMs (ms)', 'field.contextMaxMessages': 'Context message cap (0 = collect none)',
      'field.contextMaxTokens': 'Context token budget (0 = no truncation)', 'field.previewBeforeWrite': 'Preview before write-back (confirm the diff first)', 'field.shortcutOptimize': 'Optimize shortcut (mod+shift+o, empty/none disables)', 'field.historyEnabled': 'History / favorites (off by default; stores raw text locally)', 'field.enhanceMode': 'Enhancement pipeline (clarify cards + project profile)', 'opt.enhOff': 'Off', 'opt.enhClarify': 'Clarify cards', 'opt.enhFull': 'Full (with project profile)', 'enhance.applied': 'This enhancement applied: {items}', 'action.uiLocale': 'UI language', 'uiLocale.auto': 'follow host', 'uiLocale.set': 'UI language set to: {mode} (this plugin panel only)', 'sel.summary': 'Candidate comparison: adopted {chosen}/{total} ({reason}, {mode})', 'sel.gain': 'challenger won', 'sel.baseline': 'baseline kept', 'sel.onlyEligible': 'only eligible candidate', 'sel.modePairwise': 'pairwise', 'sel.modePointwise': 'pointwise', 'sel.match': '  #{holder} vs #{challenger}: {outcome}', 'sel.matchWon': 'challenger won (both orders)', 'sel.matchKept': 'holder kept', 'action.profile': 'Project profile', 'action.profileClear': 'Clear profile', 'profile.cleared': 'cleared', 'action.clearHistory': 'Clear history', 'action.clearHistoryConfirm': 'Click again to confirm clearing history', 'history.cleared': 'History cleared', 'shortcut.invalid': 'Invalid or browser-reserved shortcut, not saved: ', 'preview.favorite': 'Favorite', 'preview.favorited': 'Favorited (history must be enabled)',
      'opt.plain': 'Plain text (fewest tokens)', 'opt.rtg': 'Role/Task/Goal labels', 'opt.sections': 'Four sections',
      'opt.full': 'Full (role/task/goal)', 'opt.minimal': 'Minimal', 'opt.balanced': 'Balanced', 'opt.fast': 'Fast (skips some checks)',
      'opt.localOff': 'Off (default, LLM optimize)', 'opt.localOn': 'On', 'opt.hybrid': 'Hybrid',
      'model.source.follow': 'Model source: following the host default model', 'model.source.pinned': 'Model source: pinned provider/model',
      'model.source.half': 'Provider and model must be filled together; one alone fails at optimize time (NO_MODEL_ROUTE).',
      'field.invalid': 'Value out of range, not saved: ',
      'preview.title': 'Optimization preview', 'preview.original': 'Original', 'preview.optimized': 'Optimized',
      'preview.apply': 'Apply to composer', 'preview.discard': 'Discard', 'preview.copy': 'Copy optimized result', 'preview.copied': 'Copied',
      'preview.copyFailed': 'Copy failed — select the text manually', 'preview.concise': 'More concise', 'preview.detailed': 'More detailed', 'preview.technical': 'More technical',
      'preview.changed': 'The composer changed; click Apply again to overwrite it',
      'preview.announce': 'Optimization done — preview open, nothing written back yet',
      'stage.analyzing': 'Analyzing', 'stage.generating': 'Generating', 'stage.validating': 'Validating', 'stage.elapsed': '{seconds}s',
      'error.card.title': 'Optimization failed (draft untouched)', 'error.retryBtn': 'Retry', 'error.dismiss': 'Dismiss',
      'error.settingsHint': 'Adjust in Settings → Prompt Optimizer (advanced section); other options live in cordis.patch.yml.',
      'undo.confirm': 'Composer edited — click again to restore the original (overwrites your edit)',
      'error.guide.EMPTY_INPUT': 'The instruction is empty. Type one first.',
      'error.guide.NO_MODEL_ROUTE': 'No model route. Fill provider/model together in Settings advanced, or clear both to follow the host default.',
      'error.guide.TIMEOUT': 'A call timed out. Retry, or raise timeoutMs in Settings advanced.',
      'error.guide.MAX_TOKENS': 'Output too long. Shorten the input, or raise maxTokens and restart.',
      'error.guide.TOO_MANY_CALLS': 'Call budget exhausted. Shorten and retry, or raise maxCalls and restart.',
      'error.guide.BUDGET_EXCEEDED': 'Token budget exhausted. Shorten and retry, or raise maxTotalTokens and restart.',
      'error.guide.MISSING_SECTIONS': 'Output is missing required sections. Retry.',
      'error.guide.THIN_SECTIONS': 'Output sections are too thin. Add detail and retry.',
      'error.guide.THIN_OUTPUT': 'Output is too thin. Add detail and retry.',
      'error.guide.HEADINGS_IN_PLAIN': 'Plain-style output carried headings. Retry.',
      'error.guide.GOAL_MISALIGNED': 'Output dropped the goal or a constraint. Retry or state the goal clearly.',
      'error.guide.VARIABLES_MISSING': 'Output dropped or renamed a draft variable. Retry.',
      'error.guide.META_CONTENT': 'Output mixed in explanatory content. Retry.',
      'error.guide.TOOL_CALL': 'The model requested a tool. Retry or switch model.',
      'error.guide.UNSUPPORTED_FINISH': 'Unsupported finish reason. Retry or switch model.',
      'error.guide.NO_TEXT': 'The model produced no text. Retry.',
      'error.guide.UNSUPPORTED_ENV': 'The host lacks a needed interface. Upgrade DeepSeek Harness to a compatible version.',
      'error.guide.UNKNOWN': 'Unclassified host/model error (possibly version mismatch or wrong profile). Read the original, check version and profile, then retry.',
    }

    /** Shallow-merge `extra` into `base` (this file ships unbuilt — no object spread). */
    function merged(base, extra) {
      for (var key in extra) if (Object.prototype.hasOwnProperty.call(extra, key)) base[key] = extra[key]
      return base
    }

    // One idempotent stylesheet for the buttons (injected once; global classes
    // are unique to this plugin so they never collide with product styles).
    function ensureStyles() {
      if (typeof document === 'undefined' || document.getElementById('po-optimize-btn-styles')) return
      var style = document.createElement('style')
      style.id = 'po-optimize-btn-styles'
      style.textContent = [
        '.po-optimize-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary, inherit);cursor:pointer;transition:background-color .15s ease,color .15s ease,opacity .15s ease,transform .1s ease}',
        '.po-optimize-btn:hover:not(:disabled),.po-optimize-btn:focus-visible{background:var(--dsw-alias-bg-layer-1, rgba(0,0,0,.06));color:var(--dsw-alias-brand-primary, inherit)}',
        '.po-optimize-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary, currentColor);outline-offset:1px}',
        '.po-optimize-btn:active:not(:disabled){transform:scale(.94)}',
        '.po-optimize-btn:disabled{opacity:.4;cursor:not-allowed}',
        '.po-optimize-btn.is-undo{color:var(--dsw-alias-brand-primary, inherit)}',
        '.po-optimize-btn.has-error{color:var(--dsw-alias-state-error-primary, #d93026)}',
        '.po-cost{display:inline-flex;align-items:center;font-size:12px;line-height:1;color:var(--dsw-alias-label-secondary, inherit);margin-left:6px;white-space:nowrap;transition:opacity .15s ease}',
        '.po-status-pre{margin:0;font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-text-primary, inherit);max-height:40vh;overflow:auto}',
        '.po-section{padding:4px 2px}.po-section-head{display:flex;align-items:center;gap:10px;margin-bottom:14px}.po-section-title{font-size:15px;font-weight:600;color:var(--dsw-alias-text-primary, inherit)}.po-section-sub{font-size:12px;color:var(--dsw-alias-label-secondary, inherit);margin-top:2px}',
        '.po-field{margin-bottom:12px}.po-field-label{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;color:var(--dsw-alias-text-primary, inherit);margin-bottom:4px}.po-field-default{font-size:11px;color:var(--dsw-alias-label-secondary, inherit)}',
        '.po-field-input{width:100%;box-sizing:border-box;padding:5px 8px;font-size:13px;border:1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,.18));border-radius:6px;background:var(--dsw-alias-bg-layer-1, transparent);color:var(--dsw-alias-text-primary, inherit)}.po-field-input:focus{outline:2px solid var(--dsw-alias-brand-primary, currentColor);outline-offset:0;border-color:transparent}.po-field-input:disabled{opacity:.55;cursor:not-allowed}',
        '.po-status-toggle{margin-top:4px;padding:6px 16px;font-size:13px;border:none;border-radius:6px;background:var(--dsw-alias-brand-primary, #0052d9);color:#fff;cursor:pointer}.po-status-toggle:hover{opacity:.9}',
        '.po-status-panel{position:static;max-width:none;background:var(--dsw-alias-bg-layer-2, #fff);border:1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,.12));border-radius:8px;padding:10px 12px;margin-top:12px}',
        '.po-reset{margin-top:4px;padding:2px 8px;font-size:12px;border:1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,.18));border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary, inherit);cursor:pointer}.po-reset:hover{color:var(--dsw-alias-brand-primary, inherit);border-color:currentColor}',
        '.po-hint{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary, inherit)}',
        '.po-group-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary, inherit);margin:16px 0 8px;text-transform:uppercase;letter-spacing:.04em}',
        '.po-wrap{position:relative;display:inline-flex;align-items:center}',
        '.po-card{position:absolute;bottom:calc(100% + 8px);left:0;width:min(540px,82vw);max-height:62vh;overflow:auto;z-index:60;background:var(--dsw-alias-bg-layer-2, #fff);border:1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,.16));border-radius:10px;box-shadow:0 10px 32px rgba(0,0,0,.22);padding:12px;color:var(--dsw-alias-text-primary, inherit)}',
        '.po-card-title{font-size:13px;font-weight:600;margin-bottom:8px}',
        '.po-diff{font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-word;border:1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,.12));border-radius:6px;padding:8px;max-height:34vh;overflow:auto}',
        '.po-diff-add{background:rgba(46,160,67,.14)}.po-diff-del{background:rgba(217,48,38,.12);text-decoration:line-through}',
        '.po-diff-el-aud{box-shadow:inset 3px 0 0 rgba(31,111,235,.8)}.po-diff-el-con{box-shadow:inset 3px 0 0 rgba(154,103,0,.8)}.po-diff-el-acc{box-shadow:inset 3px 0 0 rgba(46,160,67,.8)}.po-diff-el-term{box-shadow:inset 3px 0 0 rgba(130,80,223,.8)}',
        '.po-enhance-line{font-size:12px;color:var(--dsw-alias-fg-muted,rgba(0,0,0,.6));margin-top:6px}',
        '.po-card-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}',
        '.po-card-btn{padding:5px 12px;font-size:12px;border:1px solid var(--dsw-alias-border-subtle, rgba(0,0,0,.2));border-radius:6px;background:transparent;color:var(--dsw-alias-text-primary, inherit);cursor:pointer}.po-card-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary, currentColor);color:var(--dsw-alias-brand-primary, inherit)}.po-card-btn:disabled{opacity:.45;cursor:not-allowed}',
        '.po-card-btn-primary{background:var(--dsw-alias-brand-primary, #0052d9);border-color:transparent;color:#fff}',
        '.po-progress{display:inline-flex;align-items:center;font-size:12px;color:var(--dsw-alias-label-secondary, inherit);margin-left:6px;white-space:nowrap}',
        '.po-error-text{font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word}',
        '.po-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;margin:-1px}',
      ].join('')
      document.head.appendChild(style)
    }

    // Sparkles glyph (Lucide-style, stroke draws in currentColor).
    function SparklesIcon() {
      return React.createElement(
        'svg',
        { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' }),
        React.createElement('path', { d: 'M20 3v4' }),
        React.createElement('path', { d: 'M22 5h-4' }),
        React.createElement('path', { d: 'M4 17v2' }),
        React.createElement('path', { d: 'M5 18H3' }),
      )
    }

    // Rotating arc spinner (SMIL animation — no CSS keyframes needed).
    function SpinnerIcon() {
      return React.createElement(
        'svg',
        { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', 'aria-hidden': true },
        React.createElement('circle', { cx: 12, cy: 12, r: 8, stroke: 'var(--dsw-alias-brand-primary, currentColor)', strokeWidth: 2.5, opacity: 0.25 }),
        React.createElement(
          'path',
          { d: 'M20 12a8 8 0 0 0-8-8', stroke: 'var(--dsw-alias-brand-primary, currentColor)', strokeWidth: 2.5, strokeLinecap: 'round' },
          React.createElement('animateTransform', { attributeName: 'transform', type: 'rotate', from: '0 12 12', to: '360 12 12', dur: '0.8s', repeatCount: 'indefinite' }),
        ),
      )
    }

    // Undo / rotate-ccw glyph: restores the pre-optimization draft.
    function UndoIcon() {
      return React.createElement(
        'svg',
        { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }),
        React.createElement('path', { d: 'M3 3v5h5' }),
      )
    }

    // Unwrap the gateway envelope { ok, value } to the CommandExecution result.
    function resultOf(response) {
      var execution = response && response.ok ? response.value : undefined
      return execution && execution.result
    }

    // Editable core fields shown on the Settings-sidebar page (a curated subset;
    // the full 45+ fields live on the plugin card auto-rendered by the settings
    // Plugins section from the registered namespace schema). 核心 = 需要用户
    // 决策的开关类；温度/输出 token/预算等默认已调优，不进本页。
    var PO_FIELDS = [
      { key: 'outputStyle', labelKey: 'field.outputStyle', type: 'select', groupKey: 'group.output', defaultValue: 'plain',
        options: [['plain', 'opt.plain'], ['role-task-goal', 'opt.rtg'], ['sections', 'opt.sections']] },
      { key: 'situationProfileLevel', labelKey: 'field.situationProfileLevel', type: 'select', groupKey: 'group.context', defaultValue: 'full',
        options: [['full', 'opt.full'], ['minimal', 'opt.minimal'], ['off', 'opt.off']] },
      { key: 'contextAware', labelKey: 'field.contextAware', type: 'boolean', groupKey: 'group.context', defaultValue: true },
      { key: 'cacheEnabled', labelKey: 'field.cacheEnabled', type: 'boolean', groupKey: 'group.cache', defaultValue: true },
      { key: 'optimizationProfile', labelKey: 'field.optimizationProfile', type: 'select', groupKey: 'group.run', defaultValue: 'balanced',
        options: [['balanced', 'opt.balanced'], ['fast', 'opt.fast']] },
      { key: 'localTemplate', labelKey: 'field.localTemplate', type: 'select', groupKey: 'group.run', defaultValue: 'off',
        options: [['off', 'opt.localOff'], ['on', 'opt.localOn'], ['hybrid', 'opt.hybrid']] },
      { key: 'autoOptimize', labelKey: 'field.autoOptimize', type: 'boolean', groupKey: 'group.auto', defaultValue: true },
      { key: 'autoAdapt', labelKey: 'field.autoAdapt', type: 'boolean', groupKey: 'group.auto', defaultValue: true },
      { key: 'provider', labelKey: 'field.provider', type: 'text', groupKey: 'group.advanced', defaultValue: '', listId: 'po-provider-catalog' },
      { key: 'model', labelKey: 'field.model', type: 'text', groupKey: 'group.advanced', defaultValue: '', listId: 'po-model-catalog' },
      { key: 'timeoutMs', labelKey: 'field.timeoutMs', type: 'number', groupKey: 'group.advanced', defaultValue: 60000, step: 1000, min: 1, max: 2147483647 },
      { key: 'contextMaxMessages', labelKey: 'field.contextMaxMessages', type: 'number', groupKey: 'group.advanced', defaultValue: 10, step: 1, min: 0, max: 100 },
      { key: 'contextMaxTokens', labelKey: 'field.contextMaxTokens', type: 'number', groupKey: 'group.advanced', defaultValue: 800, step: 100, min: 0, max: 200000 },
      { key: 'previewBeforeWrite', labelKey: 'field.previewBeforeWrite', type: 'boolean', groupKey: 'group.advanced', defaultValue: false },
      { key: 'shortcutOptimize', labelKey: 'field.shortcutOptimize', type: 'text', groupKey: 'group.advanced', defaultValue: 'mod+shift+o' },
      { key: 'historyEnabled', labelKey: 'field.historyEnabled', type: 'boolean', groupKey: 'group.advanced', defaultValue: false },
      { key: 'enhanceMode', labelKey: 'field.enhanceMode', type: 'select', groupKey: 'group.advanced', defaultValue: 'off',
        options: [['off', 'opt.enhOff'], ['clarify', 'opt.enhClarify'], ['full', 'opt.enhFull']] },
    ]

    // Batch 5 shortcut parsing (mirrors src/shortcut.ts; client ships unbuilt).
    // Invalid/reserved specs return null and simply never bind.
    var PO_RESERVED = ['mod+c','mod+v','mod+x','mod+a','mod+z','mod+shift+z','mod+s','mod+p','mod+f','mod+r','mod+t','mod+w','mod+n','mod+q','ctrl+c','ctrl+v','ctrl+x','ctrl+a','ctrl+z','ctrl+s','meta+c','meta+v','meta+x','meta+a','meta+z','meta+s','meta+q']
    function parseShortcutSpec(spec) {
      var raw = typeof spec === 'string' ? spec.trim().toLowerCase() : ''
      if (raw === '' || raw === 'none' || raw === 'off') return null
      var tokens = raw.split('+').map(function (x) { return x.trim() }).filter(Boolean)
      var mods = {}
      var key = null
      for (var i = 0; i < tokens.length; i++) {
        var tok = tokens[i] === 'control' ? 'ctrl' : (tokens[i] === 'cmd' || tokens[i] === 'command') ? 'meta' : tokens[i] === 'option' ? 'alt' : tokens[i] === 'esc' ? 'escape' : tokens[i]
        if (['mod','ctrl','meta','alt','shift'].indexOf(tok) !== -1) {
          if (mods[tok]) return null
          mods[tok] = true
        } else if (/^[a-z0-9]$/.test(tok) || /^f([1-9]|1[0-2])$/.test(tok) || ['enter','escape','tab','space','backspace','delete','arrowup','arrowdown','arrowleft','arrowright','home','end','pageup','pagedown'].indexOf(tok) !== -1) {
          if (key !== null) return null
          key = tok
        } else return null
      }
      if (key === null) return null
      var order = ['mod','ctrl','meta','alt','shift'].filter(function (m) { return mods[m] })
      if (order.length === 0 && !/^f([1-9]|1[0-2])$/.test(key)) return null
      if (PO_RESERVED.indexOf(order.concat([key]).join('+')) !== -1) return null
      return { mods: mods, key: key }
    }
    function shortcutMatches(event, parsed) {
      if (!parsed || event.repeat || event.isComposing) return false
      var isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '')
      var key = event.key === ' ' ? 'space' : String(event.key || '').toLowerCase()
      if (key !== parsed.key) return false
      var wantCtrl = !!(parsed.mods.ctrl || (parsed.mods.mod && !isMac))
      var wantMeta = !!(parsed.mods.meta || (parsed.mods.mod && isMac))
      return !!event.ctrlKey === wantCtrl && !!event.metaKey === wantMeta
        && !!event.altKey === !!parsed.mods.alt && !!event.shiftKey === !!parsed.mods.shift
    }


    // ---------------------------------------------------------------------
    // Composer contract adaptation (1.8.2)
    //
    // The slot props shape is a harness-internal contract and it MOVED between
    // releases: 0.1.0-rc.6 passed the input snapshot as `props.input.draft`,
    // 0.1.5-rc.2 replaced it with a `props.useInput(selector)` hook and strips
    // the raw snapshot. Reading only one shape meant the button silently stayed
    // disabled forever with no error anywhere. Each accessor below tries every
    // known shape in turn and type-guards the result.
    // ---------------------------------------------------------------------

    /** Read the current draft text from any known slot-props shape. */
    function resolveDraft(props) {
      if (!props) return ''
      var useInput = props.useInput
      if (typeof useInput === 'function') {
        var viaHook = useInput(function (state) {
          return state && typeof state.draft === 'string' ? state.draft : ''
        })
        if (typeof viaHook === 'string') return viaHook
      }
      var snapshot = props.input
      if (snapshot && typeof snapshot.draft === 'string') return snapshot.draft
      var legacy = props.hooks && props.hooks.input
      if (legacy && typeof legacy.draft === 'string') return legacy.draft
      return ''
    }

    /** Write access to the composer draft, from any known slot-props shape. */
    function resolveInputActions(props) {
      if (!props) return null
      var direct = props.inputActions
      if (direct && typeof direct.setDraft === 'function') return direct
      var hooked = props.hooks && props.hooks.inputActions
      if (hooked && typeof hooked.setDraft === 'function') return hooked
      return null
    }

    /** Whether props carry any known draft-reading contract. Pure. */
    function hasInputContract(props) {
      if (!props) return false
      if (typeof props.useInput === 'function') return true
      if (props.input && typeof props.input.draft === 'string') return true
      var legacy = props.hooks && props.hooks.input
      return !!(legacy && typeof legacy.draft === 'string')
    }

    /**
     * Whether the harness exposes the composer contract this plugin needs.
     * Pure — the hook-backed draft must already have been resolved by the
     * caller, so no React hook is invoked from a predicate.
     *
     * When false, the button renders nothing at all (a missing button beats one
     * that can never be clicked) and the prop names are logged once, so the next
     * contract change diagnoses itself instead of silently disabling the UI.
     */
    function composerSupported(props, draft, inputActions) {
      return typeof draft === 'string' && inputActions !== null && hasInputContract(props)
    }

    /** Log the unsupported-props diagnosis once per session. */
    var unsupportedLogged = false
    function warnUnsupportedComposer(props) {
      if (unsupportedLogged) return
      unsupportedLogged = true
      console.warn(
        '[prompt-optimizer] unsupported composer contract — the optimize button is not rendered. props keys:',
        props ? Object.keys(props) : props,
      )
    }

    async function apply(ctx) {
      var slots = ctx.get('slots')
      if (slots === undefined) return
      // `locale` is deliberately NOT in `inject`, so it must be read through
      // `ctx.get()` — never as `ctx.locale`. Direct property access on a
      // service outside `inject` throws `cannot get property "locale" without
      // inject`, and an uncaught throw here aborts this entire `apply()`. 1.8.2
      // shipped exactly that: the inject list was cut down, this line was left
      // behind, and every real machine lost BOTH the ✨ button and the settings
      // page. `ctx.get()` returns the service when the host provides one and
      // `undefined` when it does not, and never throws.
      var locale = ctx.get('locale')
      // Whether the host installed a locale face decides whether the slot
      // registrations may DECLARE a namespace (`locale: NS`). Declaring one is
      // what makes the renderer synthesize the `t` seat for our components
      // (`kit['t'] = localeSeat(face, entry.locale)`, re-derived per locale
      // revision — see the section component below) — but the renderer THROWS
      // when an entry declares a namespace and no face is installed, and that
      // throw takes the section down with it. So the declaration is gated on the
      // face being here, and a host without one keeps working through the
      // per-call lookup below.
      var localeFace = locale && typeof locale.bind === 'function' ? locale : null
      var localeOption = localeFace === null ? {} : { locale: NS }

      // Registration is lazy for the same reason the lookup is: this plugin's
      // `apply()` can run before the locale plugin's, which is `async` and awaits
      // its native bootstrap before `ctx.provide('locale', …)`. Attempting once
      // here and once at the first lookup covers both orders, and
      // `dictsRegistered` keeps it to exactly one registration.
      var dictsRegistered = false
      function ensureDictionary() {
        if (dictsRegistered) return
        var live = ctx.get('locale')
        if (!live || typeof live.register !== 'function') return
        dictsRegistered = true
        ctx.effect(function () {
          try {
            return live.register(NS, { zh: zh, en: en })
          } catch (error) {
            // A plugin update re-runs this file while the previous fiber's
            // registrations may still be standing, and the runtime refuses a
            // duplicate namespace+locale pair ("already has locale"). The
            // disposer is identity-guarded — it removes only the entries it
            // registered — so the dictionaries already in place stay valid and
            // carrying on is the safe resolution. An uncaught throw here would
            // abort `apply()` and take the ✨ button and the settings page with
            // it, which is strictly worse than keeping an old-but-equal copy of
            // the same strings.
            console.warn('[prompt-optimizer] dictionary registration skipped:', error && error.message)
            return undefined
          }
        })
      }
      ensureDictionary()

      // No translator is captured, deliberately. `locale.bind(NS)` returns a
      // LIVE closure — it reads the active language at call time, so a frozen
      // `t` was never the failure mode it looked like — but a binding taken now
      // can only ever see the face that exists now: one provided after this
      // `apply()` ran is invisible to it, and then every label resolves to the
      // raw key for the whole session. Resolving per call costs one store lookup
      // per rendered string and cannot go stale — the same rule `executeCommand`
      // follows for `remote.commands`.
      // Stage two (P2): a manual UI-locale preference overrides the host
      // locale for THIS plugin's strings. Persisted in localStorage (never
      // sent anywhere); 'auto' (absent/unknown) falls through to the host.
      function uiLocalePref() {
        try {
          if (typeof localStorage === 'undefined') return null
          var value = localStorage.getItem('po.uiLocale')
          return value === 'zh' || value === 'en' ? value : null
        } catch (error) { return null }
      }

      function translate(key, params) {
        ensureDictionary()
        var pref = uiLocalePref()
        if (pref !== null) {
          var dict = pref === 'zh' ? zh : en
          var value = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined
          if (typeof value === 'string') {
            if (params !== undefined && params !== null && typeof params === 'object') {
              return value.replace(/\{(\w+)\}/g, function (whole, name) {
                return Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : whole
              })
            }
            return value
          }
        }
        var live = ctx.get('locale')
        if (!live || typeof live.bind !== 'function') return key
        var bound = live.bind(NS)
        return params === undefined ? bound(key) : bound(key, params)
      }

      // One-shot self-check, ~2.5 s after activation so a host preference that
      // merely lands late is not mistaken for a fault. Silent whenever our copy
      // resolves in the active language — every healthy session — and otherwise
      // names which layer is wrong, instead of leaving "the settings are in
      // English" to be re-derived from scratch each time it is reported.
      // Removable in one edit: this function plus its single call site.
      var lastLocaleWarning
      function diagnoseLocale() {
        var live = ctx.get('locale')
        if (!live || typeof live.bind !== 'function' || typeof live.getSnapshot !== 'function') return
        var snapshot
        try { snapshot = live.getSnapshot() } catch (error) { return }
        if (!snapshot || typeof snapshot !== 'object') return
        var active = typeof snapshot.active === 'string' ? snapshot.active : ''
        var expected = active === 'zh' ? zh['section.nav'] : en['section.nav']
        var got = live.bind(NS)('section.nav')
        if (got === expected) return
        var who = got === 'section.nav'
          ? 'our dictionary never reached the runtime'
          : 'the runtime resolved another language (host-side)'
        var message = '[prompt-optimizer] locale self-check: the settings copy is not in the active language'
          + ' — active=' + active
          + ' revision=' + String(snapshot.revision)
          + ' resolve("section.nav")=' + JSON.stringify(got)
          + ' expected=' + JSON.stringify(expected)
          + ' ⇒ ' + who
        if (message === lastLocaleWarning) return
        lastLocaleWarning = message
        console.warn(message)
      }
      if (typeof setTimeout === 'function') setTimeout(diagnoseLocale, 2500)

      // `remote.commands` is a NESTED service name, not a property of the
      // `remote` service: dsh-api-gateway registers every remote namespace
      // separately as `remote.<namespace>` (`remoteServiceKey`, and each
      // namespace is mounted as its own cordis `Service`). Because the value of
      // `ctx.get('remote')` is a Service, cordis rewrites a read of `.commands`
      // on it into a read of `ctx['remote.commands']` — straight back through
      // the inject gate — so `ctx.get('remote').commands` throws
      // `cannot get property "remote.commands" without inject`, and
      // `ctx.remote.commands` throws the same. `ctx.get()` with the full dotted
      // name is the only safe read, and it must stay out of `inject`: a nested
      // name in the gate would turn "this namespace is not mounted yet" into
      // "the whole client half never loads".
      //
      // Resolved per call rather than once here: a namespace is mounted by
      // whichever contribution carries it, which may happen after this
      // `apply()` already ran. Caching the lookup would pin the button to a
      // channel that was still missing at registration time.
      function executeCommand(sessionId, command, args, signal) {
        var channel = ctx.get('remote.commands')
        if (!channel || typeof channel.execute !== 'function') {
          return Promise.reject(new Error('remote.commands is unavailable'))
        }
        return channel.execute(sessionId, command, args, signal)
      }

      // ✨ Optimize button (composer tool row, left).
      slots.inject('conversation.input.left', function () {
        return slots.register(
          merged({
            name: 'conversation.input.left',
            id: 'prompt-optimizer',
            order: 10,
            // A thunk, not a literal: the label is re-read whenever the slot
            // ledger is projected, so it follows the active language without
            // re-registering (`SlotLabel = string | (() => string)`).
            label: function () { return translate('btn.label') },
          }, localeOption),
          function OptimizeButton(props) {
            ensureStyles()
            var t = props && typeof props.t === 'function' ? props.t : translate
            var busyState = React.useState(false)
            var busy = busyState[0]
            var setBusy = busyState[1]
            var undoState = React.useState(null)
            var undo = undoState[0]
            var setUndo = undoState[1]
            // Enhancement report of the last run (stage one); drives the
            // "applied" line and the element coloring of the preview diff.
            var enhanceState = React.useState(null)
            var enhance = enhanceState[0]
            var setEnhance = enhanceState[1]
            // Arena panel data (best-of-N selection); null when the run drew a
            // single candidate.
            var selState = React.useState(null)
            var sel = selState[0]
            var setSel = selState[1]
            var undoArmState = React.useState(false)
            var undoArmed = undoArmState[0]
            var setUndoArmed = undoArmState[1]
            // Persistent error card state: { code, text, draft } (batch 3 M13).
            var errorState = React.useState(null)
            var error = errorState[0]
            var setError = errorState[1]
            // Preview state: { original, optimized, applyArmed } (batch 3 M4).
            var previewState = React.useState(null)
            var preview = previewState[0]
            var setPreview = previewState[1]
            var stageState = React.useState(null)
            var stage = stageState[0]
            var setStage = stageState[1]
            var elapsedState = React.useState(0)
            var elapsed = elapsedState[0]
            var setElapsed = elapsedState[1]
            var cancelRef = React.useRef(null)
            var generationRef = React.useRef(0)
            var costState = React.useState(null)
            var cost = costState[0]
            var setCost = costState[1]
            var announceState = React.useState('')
            var announce = announceState[0]
            var setAnnounce = announceState[1]
            var shortcutState = React.useState('mod+shift+o')
            var shortcutSpec = shortcutState[0]
            var setShortcutSpec = shortcutState[1]
            var clickRef = React.useRef(null)
            React.useEffect(function () {
              var forms = ctx.get('configForms')
              if (!forms || typeof forms.get !== 'function') return undefined
              var form
              try { form = forms.get(SETTINGS_NS) } catch (err) { return undefined }
              if (!form || typeof form.getSnapshot !== 'function') return undefined
              function readSpec() {
                var snap = form.getSnapshot()
                var value = snap && snap.value ? snap.value.shortcutOptimize : undefined
                if (typeof value === 'string') setShortcutSpec(value)
              }
              readSpec()
              if (typeof form.subscribe !== 'function') return undefined
              return form.subscribe(readSpec)
            }, [])
            React.useEffect(function () {
              if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
              var parsed = parseShortcutSpec(shortcutSpec)
              if (parsed === null) return undefined
              function onKeyDown(event) {
                if (!shortcutMatches(event, parsed)) return
                if (clickRef.current === null) return
                event.preventDefault()
                clickRef.current()
              }
              document.addEventListener('keydown', onKeyDown)
              return function () { document.removeEventListener('keydown', onKeyDown) }
            }, [shortcutSpec])
            var draft = resolveDraft(props)
            var inputActions = resolveInputActions(props)
            if (!composerSupported(props, draft, inputActions)) {
              warnUnsupportedComposer(props)
              return null
            }
            var canOptimize = draft.trim().length > 0 && !busy && preview === null
            var canUndo = !busy && preview === null && undo !== null && draft === undo.optimized
            var canUndoEdited = !busy && preview === null && undo !== null && draft !== undo.optimized && draft !== undo.original

            function showError(code, text, failedDraft) {
              setError({ code: code || 'UNKNOWN', text: text, draft: failedDraft })
              setAnnounce(t('error.prefix') + text)
            }

            function fetchCost() {
              executeCommand(props.sessionId, '/optimize --stats', [])
                .then(function (statsResponse) {
                  var statsResult = resultOf(statsResponse)
                  var match = statsResult && typeof statsResult.text === 'string'
                    ? /OPTIMIZE_STATS:TOKENS:(\d+)/.exec(statsResult.text)
                    : null
                  if (match) {
                    setCost(match[1])
                    if (typeof setTimeout === 'function') setTimeout(function () { setCost(null) }, 4000)
                  }
                })
                .catch(function () { /* stats are best-effort */ })
            }

            // One client-protocol run (optimize or direction iterate). Real
            // stage comes from polling the host registry; elapsed is local.
            function runClient(payload, originalDraft, isIterate) {
              var generation = generationRef.current + 1
              generationRef.current = generation
              var runId = 'po-' + Date.now() + '-' + generation
              payload.runId = runId
              setBusy(true)
              setError(null)
              setEnhance(null)
              setSel(null)
              setStage('analyzing')
              setElapsed(0)
              var startedAt = Date.now()
              var tick = typeof setInterval === 'function'
                ? setInterval(function () { setElapsed(Math.floor((Date.now() - startedAt) / 1000)) }, 250)
                : null
              var poll = typeof setInterval === 'function'
                ? setInterval(function () {
                    executeCommand(props.sessionId, '/optimize --client ' + JSON.stringify({ op: 'progress', runId: runId }), [])
                      .then(function (response) {
                        var result = resultOf(response)
                        var match = result && typeof result.text === 'string'
                          ? /^OPTIMIZE_PROGRESS:(analyzing|generating|validating)\|/.exec(result.text)
                          : null
                        if (match && generationRef.current === generation) setStage(match[1])
                      })
                      .catch(function () { /* progress is best-effort */ })
                  }, 700)
                : null
              var controller = typeof AbortController === 'function' ? new AbortController() : null
              cancelRef.current = controller
              var signal = controller ? controller.signal : undefined
              executeCommand(props.sessionId, '/optimize --client ' + JSON.stringify(payload), [], signal)
                .then(function (response) {
                  // Cancel race guard: a host that ignores abort must not
                  // write back after the user cancelled (batch 3).
                  if (generationRef.current !== generation) return
                  if (controller && controller.signal.aborted) {
                    setAnnounce(t('announce.cancelled'))
                    return
                  }
                  if (response === undefined || response.ok === false) {
                    var errMsg = response && response.error && typeof response.error.message === 'string'
                      ? response.error.message
                      : t('error.retry')
                    showError('UNKNOWN', errMsg, originalDraft)
                    return
                  }
                  var result = resultOf(response)
                  var text = result && typeof result.text === 'string' ? result.text : ''
                  var okMatch = /^OPTIMIZE_RESULT:PREVIEW=([01])\n(?:SEL=([^\n]*)\n)?(?:ENHANCE=([^\n]*)\n)?([\s\S]*)$/.exec(text)
                  var errMatch = /^OPTIMIZE_ERROR:([A-Z_]+)\n([\s\S]*)$/.exec(text)
                  if (result && result.kind === 'success' && okMatch) {
                    var optimized = okMatch[4]
                    var enhance = null
                    if (okMatch[3]) {
                      try { enhance = JSON.parse(okMatch[3]) } catch (e) { enhance = null }
                    }
                    setEnhance(enhance)
                    var sel = null
                    if (okMatch[2]) {
                      try { sel = JSON.parse(okMatch[2]) } catch (e) { sel = null }
                    }
                    setSel(sel)
                    if (isIterate || okMatch[1] === '1') {
                      setPreview({ original: originalDraft, optimized: optimized, applyArmed: false })
                      setAnnounce(t('preview.announce'))
                    } else {
                      setUndo({ original: originalDraft, optimized: optimized })
                      setUndoArmed(false)
                      inputActions.setDraft(optimized)
                      setAnnounce(t('announce.optimized'))
                      fetchCost()
                    }
                  } else if (errMatch) {
                    showError(errMatch[1], errMatch[2], originalDraft)
                  } else if (result && result.kind === 'error' && text.length > 0) {
                    showError('UNKNOWN', text, originalDraft)
                  } else {
                    console.error('prompt-optimizer: unexpected command result', response)
                    showError('UNKNOWN', t('error.retry'), originalDraft)
                  }
                })
                .catch(function (err) {
                  if (generationRef.current !== generation) return
                  if (controller && controller.signal.aborted) {
                    setAnnounce(t('announce.cancelled'))
                    return
                  }
                  console.error('prompt-optimizer: command call failed', err)
                  showError('UNKNOWN', err instanceof Error ? err.message : String(err), originalDraft)
                })
                .finally(function () {
                  if (tick !== null && typeof clearInterval === 'function') clearInterval(tick)
                  if (poll !== null && typeof clearInterval === 'function') clearInterval(poll)
                  if (generationRef.current === generation) {
                    setBusy(false)
                    setStage(null)
                    cancelRef.current = null
                  }
                })
            }

            function onClick() {
              if (busy) {
                generationRef.current += 1
                if (cancelRef.current) {
                  cancelRef.current.abort()
                  cancelRef.current = null
                }
                setBusy(false)
                setStage(null)
                setAnnounce(t('announce.cancelled'))
                return
              }
              if (canUndo || canUndoEdited) {
                if (canUndoEdited && !undoArmed) {
                  setUndoArmed(true)
                  setAnnounce(t('undo.confirm'))
                  return
                }
                inputActions.setDraft(undo.original)
                // Stage three (#6): an undo right after an enhanced write-back
                // is the adoption inverse — report best-effort, never block.
                if (enhance !== null) {
                  executeCommand(props.sessionId, '/optimize --client ' + JSON.stringify({ op: 'enhance-undo' }), [])
                    .catch(function () { /* adoption signal is best-effort */ })
                }
                setUndo(null)
                setUndoArmed(false)
                setAnnounce(t('announce.restored'))
                return
              }
              if (!canOptimize) return
              runClient({ op: 'optimize', draft: draft }, draft, false)
            }

            clickRef.current = onClick

            function applyPreview() {
              if (preview === null) return
              if (draft !== preview.original && !preview.applyArmed) {
                setPreview({ original: preview.original, optimized: preview.optimized, applyArmed: true })
                setAnnounce(t('preview.changed'))
                return
              }
              setUndo({ original: preview.original, optimized: preview.optimized })
              setUndoArmed(false)
              inputActions.setDraft(preview.optimized)
              setPreview(null)
              setAnnounce(t('announce.optimized'))
              fetchCost()
            }

            function favoritePreview() {
              executeCommand(props.sessionId, '/optimize --favorite last', [])
                .then(function (response) {
                  var result = resultOf(response)
                  setAnnounce(result && result.kind === 'success' ? t('preview.favorited') : t('error.retry'))
                })
                .catch(function () { setAnnounce(t('error.retry')) })
            }

            function copyPreview() {
              if (preview === null) return
              var done = function () { setAnnounce(t('preview.copied')) }
              var fail = function () { setAnnounce(t('preview.copyFailed')) }
              if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(preview.optimized).then(done).catch(fail)
              } else {
                fail()
              }
            }

            function directionPreview(direction) {
              if (preview === null || busy) return
              runClient(
                { op: 'iterate', lastOptimized: preview.optimized, direction: direction },
                preview.original,
                true,
              )
            }

            // Element coloring for enhanced runs (stage one): classify an
            // added line by the execution element it carries so the preview
            // shows WHAT the enhancement added, not just that it changed.
            // Pure string matching — no protocol, no model calls.
            function elementClass(line) {
              if (enhance === null) return undefined
              if (/(受众|Audience|面向|读者)/.test(line)) return 'po-diff-el-aud'
              if (/(术语|Recurring terms|原样保留)/.test(line)) return 'po-diff-el-term'
              if (/(禁止|必须|不得|Constraint|constraint|Must not|must not)/.test(line)) return 'po-diff-el-con'
              if (/(验收|标准|成功|Acceptance|acceptance|criteria|Done when)/.test(line)) return 'po-diff-el-acc'
              return undefined
            }

            // Line-level diff (LCS, capped): beyond the cap the two texts are
            // shown plainly instead of risking an O(n*m) blow-up.
            function diffRows(original, optimized) {
              var a = original.split('\n')
              var b = optimized.split('\n')
              if (a.length > 200 || b.length > 200) {
                return [
                  React.createElement('div', { key: 'o' }, t('preview.original')),
                  React.createElement('pre', { key: 'op', className: 'po-diff' }, original),
                  React.createElement('div', { key: 'n' }, t('preview.optimized')),
                  React.createElement('pre', { key: 'np', className: 'po-diff' }, optimized),
                ]
              }
              var dp = []
              for (var i = 0; i <= a.length; i++) dp.push(new Array(b.length + 1).fill(0))
              for (var x = a.length - 1; x >= 0; x--) {
                for (var y = b.length - 1; y >= 0; y--) {
                  dp[x][y] = a[x] === b[y] ? dp[x + 1][y + 1] + 1 : Math.max(dp[x + 1][y], dp[x][y + 1])
                }
              }
              var rows = []
              var i2 = 0
              var j2 = 0
              while (i2 < a.length && j2 < b.length) {
                if (a[i2] === b[j2]) { rows.push([' ', a[i2]]); i2++; j2++ }
                else if (dp[i2 + 1][j2] >= dp[i2][j2 + 1]) { rows.push(['-', a[i2]]); i2++ }
                else { rows.push(['+', b[j2]]); j2++ }
              }
              while (i2 < a.length) { rows.push(['-', a[i2]]); i2++ }
              while (j2 < b.length) { rows.push(['+', b[j2]]); j2++ }
              return [React.createElement('div', { key: 'diff', className: 'po-diff' },
                rows.map(function (row, index) {
                  var extra = row[0] === '+' ? elementClass(row[1]) : undefined
                  return React.createElement('div', {
                    key: index,
                    className: row[0] === '+' ? 'po-diff-add' + (extra ? ' ' + extra : '') : row[0] === '-' ? 'po-diff-del' : undefined,
                  }, row[0] + ' ' + row[1])
                }))]
            }

            var icon = SparklesIcon
            var title = t('btn.title')
            var aria = t('btn.label')
            var className = 'po-optimize-btn'
            if (busy) {
              icon = SpinnerIcon
              title = t('btn.busy')
              aria = t('btn.cancel')
            } else if (canUndo || canUndoEdited) {
              icon = UndoIcon
              title = canUndoEdited && !undoArmed ? t('undo.confirm') : t('btn.undo')
              aria = t('btn.undo')
              className += ' is-undo'
            } else if (error !== null) {
              className += ' has-error'
              title = t('error.prefix') + error.text
              aria = t('btn.failed')
            }

            var children = [
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: className,
                  onClick: onClick,
                  disabled: !canOptimize && !canUndo && !canUndoEdited && !busy,
                  title: title,
                  'aria-label': aria,
                },
                React.createElement(icon),
              ),
            ]
            if (busy && stage !== null) {
              children.push(React.createElement('span', { key: 'progress', className: 'po-progress', 'aria-hidden': true },
                t('stage.' + stage) + ' · ' + t('stage.elapsed', { seconds: elapsed })))
            }
            if (cost !== null && !busy) {
              children.push(React.createElement('span', { key: 'cost', className: 'po-cost', 'aria-hidden': true }, '≈' + cost + ' tokens'))
            }
            if (preview !== null) {
              var previewChildren = [
                React.createElement('div', { key: 'title', className: 'po-card-title' }, t('preview.title')),
              ]
              // Arena panel (best-of-N): who ran, who won and why, per match.
              // Counts and verdicts only — the protocol never carries judge
              // reasoning, so nothing here can quote the prompt.
              if (sel !== null && sel.candidates > 1) {
                var reasonText = sel.reason === 'gain'
                  ? t('sel.gain')
                  : sel.reason === 'only-eligible' ? t('sel.onlyEligible') : t('sel.baseline')
                var selLines = [
                  t('sel.summary', {
                    chosen: String(sel.chosenIndex + 1),
                    total: String(sel.candidates),
                    reason: reasonText,
                    mode: sel.mode === 'pairwise' ? t('sel.modePairwise') : t('sel.modePointwise'),
                  }),
                ]
                for (var mi = 0; mi < (sel.matches || []).length; mi++) {
                  var match = sel.matches[mi]
                  selLines.push(t('sel.match', {
                    holder: String(match.holder + 1),
                    challenger: String(match.challenger + 1),
                    outcome: match.won ? t('sel.matchWon') : t('sel.matchKept'),
                  }))
                }
                previewChildren.push(React.createElement('div', { key: 'sel', className: 'po-enhance-line' }, selLines.join('\n')))
              }
              // Stage one: "this enhancement applied ..." above the diff, so
              // the user sees the WHAT before reading the diff itself.
              if (enhance !== null && enhance.applied && enhance.applied.length > 0) {
                previewChildren.push(React.createElement('div', { key: 'enhance', className: 'po-enhance-line' },
                  t('enhance.applied', { items: enhance.applied.join(', ') })))
              }
              previewChildren = previewChildren.concat(diffRows(preview.original, preview.optimized))
              if (preview.applyArmed) {
                previewChildren.push(React.createElement('div', { key: 'changed', className: 'po-hint', style: { marginTop: 8 } }, t('preview.changed')))
              }
              previewChildren.push(React.createElement('div', { key: 'row', className: 'po-card-row' },
                React.createElement('button', { type: 'button', className: 'po-card-btn po-card-btn-primary', disabled: busy, onClick: applyPreview }, t('preview.apply')),
                React.createElement('button', { type: 'button', className: 'po-card-btn', disabled: busy, onClick: function () { setPreview(null) } }, t('preview.discard')),
                React.createElement('button', { type: 'button', className: 'po-card-btn', disabled: busy, onClick: copyPreview }, t('preview.copy')),
                React.createElement('button', { type: 'button', className: 'po-card-btn', disabled: busy, onClick: favoritePreview }, t('preview.favorite')),
                React.createElement('button', { type: 'button', className: 'po-card-btn', disabled: busy, onClick: function () { directionPreview('concise') } }, t('preview.concise')),
                React.createElement('button', { type: 'button', className: 'po-card-btn', disabled: busy, onClick: function () { directionPreview('detailed') } }, t('preview.detailed')),
                React.createElement('button', { type: 'button', className: 'po-card-btn', disabled: busy, onClick: function () { directionPreview('technical') } }, t('preview.technical')),
              ))
              children.push(React.createElement('div', { key: 'preview', className: 'po-card', role: 'dialog', 'aria-label': t('preview.title') }, previewChildren))
            }
            if (error !== null && preview === null) {
              var guide = t('error.guide.' + error.code)
              children.push(React.createElement('div', { key: 'error', className: 'po-card', role: 'alertdialog', 'aria-label': t('error.card.title') },
                React.createElement('div', { className: 'po-card-title' }, t('error.card.title')),
                React.createElement('div', { className: 'po-error-text' }, error.text),
                guide !== 'error.guide.' + error.code
                  ? React.createElement('div', { className: 'po-hint', style: { marginTop: 6 } }, guide)
                  : null,
                React.createElement('div', { className: 'po-hint', style: { marginTop: 6 } }, t('error.settingsHint')),
                React.createElement('div', { className: 'po-card-row' },
                  React.createElement('button', {
                    type: 'button', className: 'po-card-btn po-card-btn-primary', disabled: busy,
                    onClick: function () { runClient({ op: 'optimize', draft: error.draft }, error.draft, false) },
                  }, t('error.retryBtn')),
                  React.createElement('button', {
                    type: 'button', className: 'po-card-btn',
                    onClick: function () { setError(null) },
                  }, t('error.dismiss')),
                ),
              ))
            }
            children.push(React.createElement(
              'span',
              { key: 'live', role: 'status', 'aria-live': 'polite', className: 'po-visually-hidden' },
              announce,
            ))
            return React.createElement('span', { className: 'po-wrap' }, children)
          },
        )
      })


        // Settings-sidebar page（设置 → 侧边栏「Prompt 优化器」）— 1.8.0.
        // SVG-marked header + core fields + live status. The section shell renders
        // the nav entry from `id`/`order`/`label`; the mark lives inside the page
        // header (settings.section owns no nav-icon seat by contract).
        function PromptOptimizerSection(props) {
          ensureStyles()
          // Framework-synthesized `t` seat (see the button above). The renderer
          // re-derives it per locale revision (`localeSeat(face, entry.locale)`),
          // so preferring it is what puts this page on the documented path; the
          // per-call lookup covers hosts that installed no locale face.
          var t = props && typeof props.t === 'function' ? props.t : translate
          // 0.2.0 replaced the 0.1.x `ctx.settingsScope` service with
          // `ctx.configForms`; the two names never coexisted in any release, so
          // there is no dual path to keep. The form is keyed by this plugin's
          // HOST ENTRY ID, whose settings namespace is the same string
          // (`configForms.get()` builds `new ConfigFormController(owner,
          // { namespace: entryId }, …)`).
          var configForms = ctx.get('configForms')
          var formRef = React.useRef(null)
          var snapState = React.useState(null)
          var snap = snapState[0]
          var setSnap = snapState[1]
          var savedState = React.useState('')
          var savedMsg = savedState[0]
          var setSavedMsg = savedState[1]
          React.useEffect(function () {
            if (!configForms || typeof configForms.get !== 'function') return undefined
            var form
            try {
              form = configForms.get(SETTINGS_NS)
            } catch (err) {
              console.error('prompt-optimizer: config form lookup failed', err)
              return undefined
            }
            if (!form || typeof form.getSnapshot !== 'function') return undefined
            formRef.current = form
            setSnap(form.getSnapshot())
            if (typeof form.subscribe !== 'function') return undefined
            return form.subscribe(function () { setSnap(form.getSnapshot()) })
          }, [])
          // Re-render on a language change. The renderer already re-renders every
          // outlet when the locale revision bumps, which keeps the `t` seat
          // above fresh — but that only covers the seat path. On the fallback
          // path (`translate`) nothing else would ever invalidate this render,
          // so the page would keep whatever language it was first painted in
          // until some unrelated state happened to change. One subscription
          // makes both paths correct. The counter's value is never read;
          // bumping it is the whole point.
          // Model catalog suggestions (batch 3 M3): best-effort read of the
          // host's remote.models namespace. Its shape is not a contract this
          // plugin can rely on, so every access is defensive and failure
          // simply leaves the text inputs without suggestions.
          var catalogState = React.useState({ providers: [], models: [] })
          var catalog = catalogState[0]
          var setCatalog = catalogState[1]
          React.useEffect(function () {
            var models = ctx.get('remote.models')
            if (!models || typeof models.catalog !== 'function') return undefined
            var cancelled = false
            try {
              Promise.resolve(models.catalog()).then(function (raw) {
                if (cancelled) return
                var rows = Array.isArray(raw) ? raw : raw && Array.isArray(raw.models) ? raw.models : []
                var providers = []
                var modelIds = []
                for (var i = 0; i < rows.length; i++) {
                  var row = rows[i]
                  if (!row || typeof row !== 'object') continue
                  var provider = typeof row.provider === 'string' ? row.provider : typeof row.providerId === 'string' ? row.providerId : ''
                  var model = typeof row.model === 'string' ? row.model : typeof row.id === 'string' ? row.id : typeof row.modelId === 'string' ? row.modelId : ''
                  if (provider && providers.indexOf(provider) === -1) providers.push(provider)
                  if (model && modelIds.indexOf(model) === -1) modelIds.push(model)
                }
                setCatalog({ providers: providers, models: modelIds })
              }).catch(function () { /* suggestions are best-effort */ })
            } catch (err) { /* suggestions are best-effort */ }
            return function () { cancelled = true }
          }, [])
          var localeRevisionState = React.useState(0)
          var setLocaleRevision = localeRevisionState[1]
          React.useEffect(function () {
            var live = ctx.get('locale')
            if (!live || typeof live.subscribe !== 'function') return undefined
            return live.subscribe(function () { setLocaleRevision(function (n) { return n + 1 }) })
          }, [])

      /** Show a transient status line under the buttons. */
      function flashSaved(message) {
        setSavedMsg(message)
        if (typeof setTimeout === 'function') setTimeout(function () { setSavedMsg('') }, 2500)
      }

      // 写一个字段。`ConfigForm.set()` 解析为 **boolean**（true = 宿主已接受），
      // 不是「resolve 就算成功」：旧页面只看 .then 就打「已保存」，正是这个假成功
      // 让一个根本没落库的设置页看起来正常（issue #3）。
      function setField(key, value) {
        var form = formRef.current
        if (!form) return
        form.set(key, value)
          .then(function (accepted) {
            if (accepted === false) flashSaved(t('save.rejected') + key)
            else flashSaved(t('saved') + key)
          })
          .catch(function (err) {
            setSavedMsg(t('save.failed') + (err instanceof Error ? err.message : String(err)))
          })
      }

      // 恢复某字段为默认：清空用户层，字段回退到 composition/默认层。
      // 0.2.0 把 0.1.x 的 `clear` 改名为 `unset`，同样返回 boolean。
      function clearField(key) {
        var form = formRef.current
        if (!form || typeof form.unset !== 'function') return Promise.resolve()
        return form.unset(key)
          .then(function (accepted) {
            if (accepted === false) flashSaved(t('save.rejected') + key)
          })
          .catch(function (err) {
            setSavedMsg(t('restore.failed') + (err instanceof Error ? err.message : String(err)))
          })
      }

      // 恢复全部核心字段为默认（底部统一按钮）。
      function clearAllFields() {
        if (!formRef.current) return
        var jobs = []
        for (var i = 0; i < PO_FIELDS.length; i++) jobs.push(clearField(PO_FIELDS[i].key))
        Promise.all(jobs).then(function () { flashSaved(t('reset.all.done')) })
      }

          // 状态查看：settings.section 无 sessionId props——从 sessions 服务取
          // 当前（首个）会话 id 执行 `/optimize --status`；取不到时提示走命令。
          var clearArmState = React.useState(false)
          var clearArmed = clearArmState[0]
          var setClearArmed = clearArmState[1]
          var statusState = React.useState(null)
          var statusText = statusState[0]
          var setStatusText = statusState[1]
          function getSessionId() {
            var sessions = ctx.get('sessions')
            if (!sessions) return undefined
            try {
              var list = sessions.list && typeof sessions.list.getSnapshot === 'function' ? sessions.list.getSnapshot() : undefined
              if (list && list.byId) {
                var ids = Object.keys(list.byId)
                return ids.length > 0 ? ids[0] : undefined
              }
            } catch (err) { /* best-effort */ }
            return undefined
          }
          function fetchStatus() {
            var sessionId = getSessionId()
            if (sessionId === undefined) {
              setStatusText(t('status.unknown.session'))
              return
            }
            executeCommand(sessionId, '/optimize --status', [])
              .then(function (response) {
                var result = resultOf(response)
                if (result && result.kind === 'success' && typeof result.text === 'string') {
                  setStatusText(result.text.replace(/^STATUS_OK\n?/, ''))
                }
              })
              .catch(function (err) {
                setStatusText(t('status.fetch.failed') + (err instanceof Error ? err.message : String(err)))
              })
          }

          // `status` is what makes a dead panel visible instead of silent:
          // 'loading' until the Host's `settings.describe` reached this client,
          // 'ready' while a section stands, 'unavailable' when the namespace is
          // not served to this client (or the connection keeps preferences
          // process-local — a non-loopback page). The old page rendered inputs
          // for every state and called them "current", which is how "saved but
          // never written" stayed invisible.
          var status = snap && typeof snap.status === 'string' ? snap.status : 'loading'
          var resolved = snap && snap.value && typeof snap.value === 'object' ? snap.value : {}
          var writable = snap ? snap.writable !== false : false
          var canEdit = formRef.current !== null && status === 'ready' && writable

          var groups = []
          for (var i = 0; i < PO_FIELDS.length; i++) {
            var f = PO_FIELDS[i]
            if (groups.length === 0 || groups[groups.length - 1].name !== f.groupKey) {
              groups.push({ name: f.groupKey, fields: [] })
            }
            groups[groups.length - 1].fields.push(f)
          }

          var children = []
          children.push(
            React.createElement('div', { className: 'po-section-head', key: 'head' },
              React.createElement(SparklesIcon),
              React.createElement('div', null,
                React.createElement('div', { className: 'po-section-title' }, t('section.nav')),
                React.createElement('div', { className: 'po-section-sub' }, t('section.sub')),
              ),
            ),
          )

          // Degradation notice: say what is wrong, not merely that something is.
          if (!canEdit) {
            children.push(
              React.createElement('div', { className: 'po-hint', key: 'availability', style: { marginBottom: 10 } },
                t(formRef.current === null || status === 'unavailable' ? 'panel.unavailable' : status === 'ready' ? 'panel.readonly' : 'panel.loading'),
              ),
            )
          }

          for (var g = 0; g < groups.length; g++) {
            var grp = groups[g]
            children.push(React.createElement('div', { className: 'po-group-title', key: 'group-' + grp.name }, t(grp.name)))
            if (grp.name === 'group.advanced') {
              var pinnedProvider = typeof resolved.provider === 'string' ? resolved.provider.trim() : ''
              var pinnedModel = typeof resolved.model === 'string' ? resolved.model.trim() : ''
              var sourceKey = pinnedProvider && pinnedModel
                ? 'model.source.pinned'
                : pinnedProvider || pinnedModel ? 'model.source.half' : 'model.source.follow'
              children.push(React.createElement('div', { className: 'po-hint', key: 'model-source', style: { marginBottom: 10 } }, t(sourceKey)))
              children.push(React.createElement('datalist', { key: 'provider-catalog', id: 'po-provider-catalog' },
                catalog.providers.map(function (value) { return React.createElement('option', { key: value, value: value }) })))
              children.push(React.createElement('datalist', { key: 'model-catalog', id: 'po-model-catalog' },
                catalog.models.map(function (value) { return React.createElement('option', { key: value, value: value }) })))
            }
            for (var j = 0; j < grp.fields.length; j++) {
              var field = grp.fields[j]
              var current = resolved[field.key]
              var input
              // 通用变更处理：data-po-key 定位字段（避免 var 闭包陷阱与 bind 预绑丢事件对象）。
              function onFieldChange(ev) {
                if (!ev || !ev.target) return
                var key = ev.target.getAttribute('data-po-key')
                if (!key) return
                var value = ev.target.value
                var def = null
                for (var k = 0; k < PO_FIELDS.length; k++) {
                  if (PO_FIELDS[k].key === key) { def = PO_FIELDS[k]; break }
                }
                if (def !== null && def.type === 'boolean') value = ev.target.value === 'true'
                else if (def !== null && def.type === 'number') {
                  var n = Number(ev.target.value)
                  if (!Number.isFinite(n) || (def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) {
                    flashSaved(t('field.invalid') + key)
                    return
                  }
                  value = Math.round(n)
                } else if (def !== null && def.type === 'text') {
                  value = String(ev.target.value).trim()
                  if (key === 'shortcutOptimize' && value !== '' && value.toLowerCase() !== 'none' && value.toLowerCase() !== 'off' && parseShortcutSpec(value) === null) {
                    flashSaved(t('shortcut.invalid') + value)
                    return
                  }
                }
                setField(key, value)
              }
              if (field.type === 'select' || field.type === 'boolean') {
                input = React.createElement(
                  'select',
                  { className: 'po-field-input', 'data-po-key': field.key, disabled: !canEdit, value: field.type === 'boolean' ? (current ? 'true' : 'false') : String(current ?? ''), onChange: onFieldChange },
                  field.type === 'boolean'
                    ? [React.createElement('option', { key: 't', value: 'true' }, t('opt.on')), React.createElement('option', { key: 'f', value: 'false' }, t('opt.off'))]
                    : field.options.map(function (opt) {
                        return React.createElement('option', { key: opt[0], value: opt[0] }, t(opt[1]))
                      }),
                )
              } else {
                input = React.createElement('input', {
                  // key remounts the uncontrolled input when the host value
                  // changes externally (restore-defaults, another surface).
                  key: field.key + ':' + String(current ?? ''),
                  className: 'po-field-input', type: field.type === 'text' ? 'text' : 'number',
                  step: field.step, min: field.min, max: field.max, list: field.listId,
                  'data-po-key': field.key, disabled: !canEdit,
                  defaultValue: current !== undefined ? String(current) : '',
                  onBlur: onFieldChange,
                })
              }
              children.push(
                React.createElement('div', { className: 'po-field', key: field.key },
                  React.createElement('div', { className: 'po-field-label' },
                    React.createElement('span', null, t(field.labelKey)),
                    React.createElement('span', { className: 'po-field-default' },
                      t('field.meta', { default: String(field.defaultValue ?? '—'), current: String(current ?? '—') }),
                    ),
                  ),
                  input,
                ),
              )
            }
          }

          children.push(
            React.createElement('div', { key: 'action-row', style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 } },
              React.createElement('button', { className: 'po-status-toggle', onClick: function () {
                if (statusText !== null) { setStatusText(null); return }
                fetchStatus()
              } }, t('action.status')),
              React.createElement('button', { className: 'po-status-toggle', onClick: function () {
                var current = uiLocalePref()
                var next = current === null ? 'zh' : current === 'zh' ? 'en' : null
                try {
                  if (typeof localStorage !== 'undefined') {
                    if (next === null) localStorage.removeItem('po.uiLocale')
                    else localStorage.setItem('po.uiLocale', next)
                  }
                } catch (error) { /* storage unavailable: the toggle stays session-local */ }
                setStatusText(t('uiLocale.set', { mode: next === null ? t('uiLocale.auto') : next }))
              } }, t('action.uiLocale') + ': ' + (uiLocalePref() === null ? t('uiLocale.auto') : uiLocalePref())),
              React.createElement('button', { className: 'po-status-toggle', onClick: function () {
                var sessionId = getSessionId()
                if (sessionId === undefined) { setStatusText(t('status.unknown.session')); return }
                executeCommand(sessionId, '/optimize --enhance', [])
                  .then(function (response) {
                    var result = resultOf(response)
                    setStatusText(result && typeof result.text === 'string' ? result.text.replace(/^STATUS_OK\n?/, '') : t('status.fetch.failed'))
                  })
                  .catch(function (err) { setStatusText(t('status.fetch.failed') + (err instanceof Error ? err.message : String(err))) })
              } }, t('action.profile')),
              React.createElement('button', { className: 'po-status-toggle', onClick: function () {
                var sessionId = getSessionId()
                if (sessionId === undefined) { setStatusText(t('status.unknown.session')); return }
                executeCommand(sessionId, '/optimize --enhance clear', [])
                  .then(function (response) {
                    var result = resultOf(response)
                    setStatusText(result && typeof result.text === 'string' ? result.text : t('status.fetch.failed'))
                  })
                  .catch(function (err) { setStatusText(t('status.fetch.failed') + (err instanceof Error ? err.message : String(err))) })
              } }, t('action.profileClear')),
              React.createElement('button', { className: 'po-reset', type: 'button', disabled: !canEdit, onClick: clearAllFields }, t('action.reset')),
              React.createElement('button', { className: 'po-reset', type: 'button', onClick: function () {
                if (!clearArmed) { setClearArmed(true); flashSaved(t('action.clearHistoryConfirm')); return }
                setClearArmed(false)
                var sessionId = getSessionId()
                if (sessionId === undefined) { setStatusText(t('status.unknown.session')); return }
                executeCommand(sessionId, '/optimize --history clear', [])
                  .then(function () { flashSaved(t('history.cleared')) })
                  .catch(function (err) { flashSaved(t('save.failed') + (err instanceof Error ? err.message : String(err))) })
              } }, t(clearArmed ? 'action.clearHistoryConfirm' : 'action.clearHistory')),
              savedMsg !== '' ? React.createElement('span', { className: 'po-hint', key: 'saved' }, savedMsg) : null,
            ),
          )

          if (statusText !== null) {
            children.push(
              React.createElement(
                'div', { className: 'po-status-panel', key: 'status', style: { position: 'static', marginTop: 12, maxWidth: 'none' } },
                React.createElement('pre', { className: 'po-status-pre' }, statusText),
              ),
            )
          }

          children.push(
            React.createElement('div', { className: 'po-hint', key: 'hint', style: { marginTop: 14 } },
              t('hint'),
            ),
          )

          return React.createElement('div', { className: 'po-section' }, children)
        }

      slots.inject('settings.section', function () {
        return slots.register(
          // `locale: NS` (via `localeOption`) is what makes the renderer hand the
          // component its `t` seat, and the label a thunk that is re-read per
          // ledger projection, so the nav row follows the active language
          // without re-registration. It is declared only when a locale face is
          // actually installed: the renderer throws for an entry that declares a
          // namespace nobody provides.
          merged({
            name: 'settings.section',
            id: 'prompt-optimizer',
            order: 90,
            label: function () { return translate('section.nav') },
          }, localeOption),
          PromptOptimizerSection,
        )
      })
    }

    exports.name = name
    exports.inject = inject
    exports.apply = apply
    return module.exports
  },
})
