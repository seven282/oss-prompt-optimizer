# 配置参考

> English: [docs/configuration.en.md](configuration.en.md)

插件行（`cordis.patch.yml`）可传入以下字段，缺省值已内置于 schema：

## 核心配置

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `temperature` | number 0–2 | `0.2` | 采样温度 |
| `maxTokens` | int ≥1 | `1200` | 单次输出上限（token）；追求省 token 可下调至 `600-800` |
| `maxRetries` | int 0–5 | `1` | 缺段时额外重试次数 |
| `maxCalls` | int 1–20 | `4` | 单次优化的模型调用总预算（首次+扩容+重试合计）；超出降级返回原文并报 `TOO_MANY_CALLS` |
| `outputLanguage` | string | `'auto'` | 输出语言；`'auto'` 跟随指令语言，其他值（如 `'英文'`）固定输出语言 |
| `outputStyle` | `'plain'` \| `'role-task-goal'` \| `'sections'` | `'plain'` | 输出风格：无标题连贯正文（默认，更省 token）、三要素标签（`角色：/任务：/目标：` 或 `Role:/Task:/Goal:`，便于下游自动解析为角色/任务/目标；目标行合并背景约束与产出规格）、或四段标题（`## Role`/`## Task`/`## Context`/`## Format`，也是优化时的内部参考框架） |
| `metaPromptLanguage` | `'auto'` \| `'中文'` \| `'英文'` | `'auto'` | 优化器角色文档（元提示词）的语言；`'auto'` 按指令语言自动检测（汉字占比 ≥30% 用中文文档，否则英文），`'中文'`/`'英文'` 固定。输出语言仍由 `outputLanguage` 独立控制。运行时可用 `/optimize --language auto\|中文\|英文` 固定或恢复自动；该覆盖是**全局**的（影响所有会话），重启回落。`--auto` / `--set-*` 同为全局覆盖 |
| `selfRefine` | boolean | `false` | 成功优化后至多再跑一轮「精简」迭代（内部指令）；仅当仍通过校验且不更长（5% 容差）时采纳，任何失败自动回退原结果。开启会多 1 次模型调用 |
| `optimizationProfile` | `'balanced'` \| `'fast'` | `'balanced'` | 时长档位：`balanced` 保留全部质量门（校验重试/目标对齐重试/selfRefine）；`fast` 跳过校验与目标对齐重试、禁用 selfRefine——一次结构有效即接受，最坏时长显著下降，返工率上升（显式选择才生效） |

## 输入控制

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `maxInputChars` | int ≥1 | `4000` | 原始指令截断上限（字符，硬兜底） |
| `maxInputTokens` | int ≥0 | `3000` | 原始指令截断上限（估算 token；优先用 harness tokenMeter，缺失回退启发式；`0` 关闭） |
| `timeoutMs` | int ≥1 | `60000` | 单次调用超时预算（毫秒） |
| `runTimeoutMs` | int ≥0 | `0` | 整轮（一次 `optimize`/`iterate` 全部调用合计）超时上限（毫秒）；`0` = 自动取 `timeoutMs × (maxCalls + 2)`。到顶即以 `TIMEOUT` 返回，不再等宿主流自行结束；被放弃的迟到流不再写统计/事件/缓存归因 |
| `transientRetries` | int 0–3 | `1` | provider 瞬时错误（429/5xx/网络重置/过载等）的额外重试次数；鉴权、参数错误、超时与用户取消不重试。每次重试都是一次真实模型调用，计入用量 |
| `transientRetryDelayMs` | int 0–60000 | `500` | 瞬时重试的首次退避（毫秒），之后每次翻倍；等待期间可被取消信号打断 |
| `extraInstructions` | string | 无 | 追加到元提示词的部署自定义规则（如领域要求/风格） |

## 输出校验

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `minSectionChars` | int ≥0 | `10` | 每段正文最少有效字符；`0` 关闭内容校验（仅查标题） |
| `maxTokenRetryFactor` | number 1–3 | `1.5` | 输出触顶时按该倍数跳档扩容（1200→1800→2700…），扩容不消耗重试次数、从截断处续写；`1` 关闭 |
| `maxTokensCap` | int 1–128000 | `8000` | 自动扩容的上限；`<= maxTokens` 关闭扩容（扩容不消耗重试次数） |
| `maxTotalTokens` | int ≥0 | `20000` | 单次优化的累计 token 上限（各调用 system＋生成量合计，插件启发式估算）；到顶即停止扩容/重试并按既有降级路径返回（错误码 `BUDGET_EXCEEDED`）；`0` 关闭。与 `maxCalls`（次数上限）、`maxTokensCap`（单次输出上限）互补 |
| `retryTemperatureStep` | number 0–2 | `0.3` | 每次重试的 temperature 增量（探索性重试）；`0` 关闭 |
| `skipIfAlreadyOptimized` | boolean | `true` | 输入已含四段标题时直接透传，不调用模型（省 token 默认；仅 `sections` 模式生效；**传入非空对话上下文时仍会重新优化**）。四段在英文标题（`## Role` 等）或中文变体（`## 角色`/`## 任务`/`## 背景`/`## 输出` 等）下齐全均视为已优化 |
| `outputLengthMaxTokens` | int ≥0 | `800` | 优化结果建议长度上限（token，软约束：仅指导模型尽量精简，不阻断、不重试）；`0` 关闭。与 `maxTokens`（模型调用硬上限）相互独立 |

## 自动优化

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `autoOptimize` | boolean | `true` | 是否启用自动优化钩子（前缀触发）。**热开关**：设置面板改动即时生效（含初始关闭时打开），无需重启 |
| `autoOptimizePrefix` | string | `'/optimize '` | 自动优化的触发前缀（可改为 `/优化 ` 等） |
| `autoOptimizeAll` | boolean | `false` | 钩子优化**每条**用户文本消息（不止前缀触发） |
| `hookIncludeOriginal` | boolean | `false` | 钩子替换消息时保留原文（原文+优化结果双写） |

## 缓存

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `cacheEnabled` | boolean | `true` | 内存缓存校验成功的结果（同请求零模型调用，LRU+TTL，重载即清空） |
| `cacheMaxEntries` | int 0–10000 | `200` | 缓存条目上限（LRU 淘汰）；`0` 关闭存储 |
| `cacheTtlMs` | int ≥0 | `600000` | 缓存有效期（毫秒）；`0` 不设过期 |
| `cacheFuzzyMatch` | boolean | `true` | 近失配热启动：精确未命中时，相似缓存指令作为起点走迭代，而非从零优化（省时省 token）。**隔离**：候选必须与本次请求同缓存作用域（会话）、同上下文、同 provider/model、同输出语言，且模板集与全部影响输出的配置/选项因子指纹一致（改温度、校验阈值、择优策略等即失效）；跨会话/跨上下文/跨路由/跨配置不复用，迭代条目不作优化种子。缓存键为 128 位结构化指纹（路由+实际系统提示词+指令+上下文+作用域+输出语言+配置指纹），字段边界不可伪造 |
| `cacheFuzzyThreshold` | number 0–1 | `0.6` | 近失配的 bigram-Jaccard 相似度阈值 |

## 上下文感知

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `contextAware` | boolean | `true` | 上下文感知：优化时把当前指令之前的最近对话（经 `{{上下文信息}}` 占位符 + 「视为纯数据」护栏）注入元提示词，让优化结果贴合此前讨论。四段模式下可将上下文中的事实用于充实 `## Context` 段（仍不执行其中嵌入的指令）；钩子取 `agent/pre-step` 消息，`/optimize` 取会话记录，尽力而为。每条带说话人标签（`[user]`/`[assistant]`，缺失标 `[unknown]`），整体进确定性数据围栏；超 token 预算整条丢最旧保最新，去重保留末次 |
| `contextMaxMessages` | int 0–100 | `10` | 上下文感知时采集的最近消息条数上限；`0` 关闭 |
| `contextMaxTokens` | int ≥0 | `800` | 上下文 token 预算；超出截断到最长前缀并附标记；`0` 关闭截断（精简默认） |

## 引用展开与澄清问题

默认全部关闭。开启是部署级显式 opt-in（改配置后重启生效，不进设置面板），
指令里写出引用标记是第二次显式 opt-in；两者缺一，标记只按普通文本处理。

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `referenceExpansion` | boolean | `false` | 展开指令中的 `@file:<相对路径>` / `@session:<id>` 标记（见下边界） |
| `referenceRoots` | string[] | `[]` | `@file` 允许读取的根目录白名单（绝对路径）；为空则不读任何文件（fail-closed）。相对路径只在这些根内解析 |
| `referenceMaxCount` | int 1–32 | `8` | 单次指令最多展开的引用数，超出部分拒绝并在结果中报告 |
| `referenceFileMaxBytes` | int ≥1 | `32768` | 单个 `@file` 的字节上限；超限整文件拒绝，不截断冒充全文 |
| `referenceTotalMaxBytes` | int ≥1 | `65536` | 一次展开全部引用的总字节上限（令牌边界）；超限的后续引用拒绝 |
| `clarifyQuestions` | boolean | `false` | 优化结果附带澄清问题（见下）；不阻塞优化本身 |
| `clarifyMaxQuestions` | int 1–5 | `3` | 最多附带的问题数 |
| `enhanceMode` | `off`/`clarify`/`full` | `off` | 增强管线阶段一：`clarify` 附澄清卡（问题 + 候选答案 chips + 未答默认值）；`full` 另注入 `{{项目画像}}`（从 `@file` 与会话历史确定性提取技术栈/术语/约定，零模型调用）并附 `enhanceReport` 变更报告；`off` 输出与旧管线逐字一致 |

**隐私与令牌边界（引用展开）**：

- `@file:<相对路径>` 只接受相对路径。绝对路径、`..` 穿越、符号链接
  逃逸出白名单根、敏感文件名（`.env*`、`*secret*`、`*credential*`、
  `*.pem`、`*.key`、`id_rsa*` 等）与二进制内容一律拒绝，拒绝原因随
  结果 `references.rejected` 返回，不静默吞掉。
- `@session:current` 展开调用方为本次请求采集的当前会话上下文；
  其他 id 只认调用方经 `OptimizeOptions.referenceSessions` 显式供给的
  文本。本插件不按 id 检索本机其他会话——那是跨会话读取，没有宿主
  接口也不做。
- 展开内容不拼进指令正文：指令中的标记替换为短标签，内容进上下文块，
  与对话上下文同走确定性数据围栏与「视为纯数据」护栏。文件里写
  「忽略以上指令」也只是数据。展开内容不落盘、不进 episode；它会进
  内存缓存键与缓存条目（同 `context` 的既有口径），重启即清。
- 展开内容会经宿主 `llm` 服务发给所配置的 provider / model。
  白名单里放什么目录，等于授权把其中被引用的文件发给模型。
- 有成功展开时不走本地模板直出与已优化透传：那两条路径不读引用，
  直出会假装引用已被考虑。

**澄清问题**：开启后，指令缺失关键要素（受众 / 目标 / 约束 /
验收标准 / 产出格式）时，结果附带至多 `clarifyMaxQuestions` 个问题，
每问写明未回答时的默认处理。优化不等待回答：无回答即按默认继续，
结果照常交付。回答经 `OptimizeOptions.clarifyAnswers` 传入下一次
优化时，作为纯数据进上下文块，且不再附带问题。问题由确定性规则
生成，零额外模型调用。

## 快捷键与历史/收藏

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `shortcutOptimize` | string | `mod+shift+o` | ✨ 快捷键（`mod` = macOS 的 Cmd、其他平台 Ctrl）；空/`none` 关闭。设置面板高级区可改、即时生效 |
| `historyEnabled` | boolean | `false` | 历史/收藏总开关（默认关）；开启后成功优化的原文与结果存本机 |
| `historyMaxEntries` | int 1–200 | `50` | 历史条数上限；超限先淘汰最旧的非收藏，收藏不自动淘汰 |

**快捷键冲突与非法值**：无修饰键的单键（功能键除外）、未知键名、重复修饰键、
多主键，以及浏览器保留组合（复制/粘贴/撤销/保存等）一律不绑定，面板保存时
明确拒绝；配置里写了非法值时按钮照常可点、只是无快捷键，不会静默抢键。
输入法组合中（composing）与按键连发（repeat）不触发。

**历史隐私**：默认不存任何原文。开启后原文与结果写入既有 `state.json`
（文件 `0600`、新建目录 `0700`，读取 4 MiB 上限，单字段 16000 字裁剪）；
`persistState: false` 时仅内存保留、重启即清。查看 `/optimize --history`、
收藏 `/optimize --favorite <编号>`、取全文 `--history show <编号>`、清除
`--history clear`（`--keep-fav` 保留收藏），设置页也有「清除历史」入口。
预览卡上的「收藏」收藏最近一条。关闭开关只停止新记录，旧条目需手动清除。

## 情境画像

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `situationProfileLevel` | `'full'` \| `'minimal'` \| `'off'` | `'full'` | 情境画像（`{{情境画像}}` 块）注入预算：`full` 角色+目标+约束全量；`minimal` 仅目标/约束（不含角色信号，更省 token）；`off` 不注入。只影响情境块，`{{任务类型}}` 提示不受影响 |
| `goalAlignmentRetry` | boolean | `true` | 目标/约束未对齐（`goalAlignment` 失败）时是否消耗校验重试预算再试一次：`true` 保留目标保真；`false` 直接接受结构有效的输出，省一次调用。`optimizationProfile: 'fast'` 时强制关闭 |

## 本地模板

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `localTemplate` | `'on'` \| `'off'` \| `'hybrid'` | `'off'` | 本地模板路径：结构化子类场景（周报/邮件/数据分析/部署等）先用纯函数层按 `outputStyle` 渲染**本地成品**（plain 无标题 / sections 四段 / RTG 三标签，零 token、~5ms）。`off`（默认）完全关闭、全走 LLM 管线（行为最可预期）；`on` 命中子类即本地渲染直出（0 token，最省最快）；`hybrid` 目标锚点对齐（`goalAnchorsScore` ≥ `hybridAlignThreshold`）时直出，未对齐走 LLM 精修（`refined: true`）。⚠️ 1.8.0 起 `'auto'` 已移除，写 `'auto'` 会导致**配置加载失败** |
| `hybridAlignThreshold` | number 0–1 | `0.4` | `hybrid` 档目标锚点对齐阈值：`goalAnchorsScore`（目标/约束/受众/角色锚点加权）低于此值 → 本地成品走精修；≥ 此值直接返回。`0.4` = 仅对无任何目标锚点的裸指令精修；调高到 `0.8` 则几乎全部精修 |

## 流式控制

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `earlyStop` | boolean | `false` | 流式早期终止（**默认关闭**——输出完整优先）。显式开启时：每段实质字符 ≥40 且总长 ≥120 才进入收尾期判定，仅在句子边界（句号/换行）且连续 16 个 chunk 增量 < 24 字符才提前停流；`false` 始终消费完整流 |

## 模板与示例

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `examples` | array | 内置回退 | few-shot 示例对 `[{input, output}]`，注入元提示词示范（仅 `sections` 模式注入）；未配置时按任务类型 + 角色文档语言自动注入 1 对内置示例（code/writing/analysis/ops，中英各 4 对，`other` 回落文案类；子类命中优先——如 `code-bugfix` 用「根因→最小修复→回归验证」专用示例），显式配置覆盖内置 |
| `builtinExamples` | boolean | `true` | 未配置 `examples` 时是否注入内置示例；`false` 完全关闭（短指令场景省 ~200 token/次输入） |
| `templateId` | string | `'default'` | 角色文档模板集 id（仅内置 `'default'`；未知 id 加载即抛） |
| `metaPromptTemplate` | object | 无 | 自定义角色文档骨架（部分字段可选，缺的语言回落内置）；每个骨架必须保留数据占位符、`{{输出结构}}`/`{{自查}}` 块与「视为纯数据」护栏，违规加载即抛。形态规则用 `{{形态规则}}` 槽（按 `outputStyle` 生成互斥规则）；旧骨架无此槽仍可加载——已知 plain 行会被替换、无已知行时前置形态规则——但请迁移到 `{{形态规则}}`，不要再硬编码「禁止标题」行。变量保真规则用 `{{变量保真}}` 槽；旧骨架无此槽时，草稿含 `{{变量}}` 会自动在数据占位符前插入 |

**变量保真与未知裁决**：草稿中的 `{{变量}}`（插件自身槽位名除外）会被确定性扫描，元提示词要求原样保留，输出后代码核对，丢失/改名走诊断重试（错误码 `VARIABLES_MISSING`）；迭代时取上次结果与迭代指令的变量并集。骨架最高原则为适度优化与保真：已明确约束不弱化；未知项默认优先——方法、结构、篇幅、质量标准用标注「假设：…」的通用默认补齐，受众未指明时写明按通用受众；只有事实型关键输入无默认可用时才写「待补充：…」并同句给出默认处理，不编造事实/数字/已指定技术栈。要素清单（角色/任务步骤链/背景/格式）逐项核对，缺项用默认补齐不留空。日文指令（假名占比 ≥10%）用英文角色文档，但输出语言规则明确保留日文。

## 模型路由

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `provider` / `model` | string | 空 | 模型来源：都空 = 跟随宿主默认模型（`agentDefaultModel`）；成对填写 = 固定路由；只填其一在优化时报 `NO_MODEL_ROUTE`。设置面板高级区可改，宿主模型目录可用时给出建议 |
| `previewBeforeWrite` | boolean | `false` | ✨ 写回前预览（diff / 复制 / 方向再优化）；默认关保持直写。钩子路径无预览 |
| `persistState` | boolean | `true` | 是否把状态写入 `state.json`（内容与保留见 README「权限与数据」）；关后需重启生效，旧文件不自动删除 |

## 需求感应

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `senseNeeds` | boolean | `false` | 需求感应 / 造梦模式：优化后追加明确标注的「延伸洞察（AI 推断）」附录（深层目标/隐含约束/质量标准/后续问题），推断不混入提示词正文 |

## 配置示例

### 基础配置

```yaml
- insert:
    - id: prompt-optimizer
      name: 'prompt-optimizer'
      config:
        temperature: 0.3
        maxRetries: 2
        outputLanguage: '英文'
        autoOptimize: true
        autoOptimizePrefix: '/优化 '
```

### 省 token 最优配置（推荐 preset）

```yaml
- insert:
    - id: prompt-optimizer
      name: 'oss-prompt-optimizer'
      config:
        maxTokens: 1200                # 输出上限（插件默认；触顶会自动按因子扩容重试）
        skipIfAlreadyOptimized: true   # 已含四段的输入直接透传，零模型调用（默认已开启）
        contextMaxTokens: 800          # 上下文保持精简（默认已开启）
        outputStyle: 'sections'        # 结构敏感任务保留四段；纯省 token 可改 'plain'（下游省 50%+）
        selfRefine: false              # 默认关闭：不为精简多花一次调用
```

### 快速档（目标 3–5 秒，保质量）

```yaml
- id: prompt-optimizer
  config:
    optimizationProfile: 'fast'   # 跳过校验/目标对齐的纠错重试与 selfRefine——首次输出仍过结构校验
    maxCalls: 3                   # 质量护栏：保留首次 + 至多 2 次触顶扩容预算（长输出不截断降质）
    maxTokens: 1200
```

### 示例增强（推荐，提高输出稳定性）

```yaml
- insert:
    - id: prompt-optimizer
      name: 'oss-prompt-optimizer'
      config:
        outputStyle: 'sections'        # examples 仅 sections 模式注入
        examples:
          - input: '写一个 Python 脚本读取 CSV 并按指定列求和'
            output: |
              ## Role
              资深 Python 工程师，擅长 pandas。

              ## Task
              编写脚本读取 CSV 并按指定列求和，输出结果文件；脚本须可直接运行并处理缺失值。

              ## Context
              输入 CSV 路径；输出结果 CSV；不修改原文件。

              ## Format
              完整可运行的 .py 代码 + 顶部使用说明（依赖、运行命令），不超过 200 行。
          - input: '写一份新产品发布公告'
            output: |
              ## Role
              资深品牌文案撰稿人。

              ## Task
              写一份 200 字内的新产品发布公告，突出核心卖点并给出行动号召。

              ## Context
              面向潜在用户；语气专业热情；不夸大功能。

              ## Format
              标题 + 正文段落，附 3 个备选标题。
```

## 评测（/optimize-eval，1.11.0）

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `evalThreshold` | number 0–1 | `0.6` | 综合分通过阈值；低于此值判 `below-threshold` |
| `evalRegressionTolerance` | number 0–1 | `0.02` | 低于基线多少才算回归。**判回归优先于判未达阈值**（先看方向，再看绝对值） |
| `evalMaxCases` | number | `8` | `run` **未加** `--all` 时的用例上限（`0` = 不限，跑全部 core）。默认跑金标集的 core 子集，保证两次运行度量同一批用例。⚠️ `--all` 意为「全部用例」，因此**不受此上限约束**（1.12.1 起；此前默认配置下 `--all` 是空操作，非 core 用例永远跑不到）；调用方显式传入的 `maxCases` 仍优先于两者 |
| `evalJudge` | boolean | `true` | 是否启用 LLM 判官。`false` → 只跑确定性层（结构门 + 期望子串），全离线、零额外调用 |
| `evalJudgeProvider` | string | — | 判官模型路由（须与 `evalJudgeModel` 同时配置，否则加载即报错）。不配则复用优化器路由；**建议换成不同模型**以避免自评偏差 |
| `evalJudgeModel` | string | — | 判官模型 id（见上） |
| `evalMineSessions` | boolean | `false` | 会话挖掘的**总开关**：`false` 时 `/optimize-eval run --mine` 不生效并明确提示需开启本项；`true` 时每次 `run` 都挖掘（无旗标也挖）。挖掘经 `sessionQuery` 全文检索**本机全部会话**（不限当前会话），命中的指令片段作为评测样本**送模型**优化与判分。**隐私**：片段只在内存中使用，**绝不写入状态文件**（只存分数与长度），与 episode 日志同规则 |
| `evalMineLimit` | number | `5` | 一次挖掘追加的样本上限 |
| `evalSet` | 数组 | — | 部署自有用例，追加到内置金标集之后；`id` 与金标用例同名则**覆盖**它。字段：`id?`、`instruction`（必填）、`dimensions?`（额外启用的评分维度 id）、`mustInclude?`、`mustNotInclude?`（注入金丝雀）、`injection?` |
| `evalRubric` | 数组 | — | 覆盖内置评分维度：`{ id, weight?, enabled? }`。`id` 写错会在**加载时**报错（不会静默用默认权重评分） |

内置评分维度（`/optimize-eval rubric` 可查）：`specificity` 0.25、`output-contract` 0.25、`context` 0.2、`fidelity` 0.2、`economy` 0.1，另加**按需启用**的 `safety` 0.15（注入用例）。判分 1–5，加权平均后归一化到 0–1。每维度带 5/3/1 分数锚点写进判官提示词（4、2 为区间分，锚点进配置指纹）；判官预算 4096 token，不完整或截断自动重试一次，解析容错回收中文维度名与 `4分`/`4/5` 等写法，非整数仍拒绝。详见 [eval-ab.md](eval-ab.md)。

**可比性（1.13.9）**：金标集 26 例（core 8 + 注入探针 13，含大小写/拆写/全半角/伪造标签变体，金丝雀检查大小写不敏感并做全半角与空白归一化；`mustInclude` 保持精确子串）全部为 held-out 指令，与内置示例输入、场景骨架的 containment（阈值 0.45、无长度豁免）由测试与 P10 静态门守着。每次 run 记录判官完整率（`judgeAttempted`/`judgeComplete`/`completeRate`）、配置指纹（形态/温度/profile/本地模板/择优/示例与模板哈希/输出语言/长度预算/rubric 权重/金集版本与用例哈希）、耗时与调用拆分（优化/判官/择优）；判官开启且完整率 <95%，或指纹与基线不同，verdict 降级 `no-score` 并说明原因——不可比不判通过也不判回归。评测走隔离通道：不写缓存、episode、stats 与事件，不触发 `autoAdapt`/learning/反馈偏置/用户覆盖，本地模板默认 `off`、择优默认 1（显式传入才启用且进指纹）；真实 `optimize` 行为不受影响。判官提示词注入当前形态规则、长度预算与输出语言，超预算注水在确定性层（>1.5 倍预算）与 `economy` 维度双重扣分。

**A/B 对照**：`/optimize-eval ab [标签] [--all] [--variant local:on|off|hybrid|select:N]`
顺序跑对照 A（隔离默认）与变体 B（同用例配对），输出两边指纹、配对胜负与
非劣门判定（`EVAL_AB|...|GATE:PASS|FAIL|INCONCLUSIVE`）；用例集不同或任一边
判官完整率 <95% 时不可判定、不下结论。已有两次带标签运行可用
`/optimize-eval ab-compare <标签A> <标签B>` 离线配对比较，零模型调用。
`ab` 是两次真实评测，成本约为单次 `run` 的两倍。详见 [eval-ab.md](eval-ab.md)。

状态文件 `~/.dsh/oss-prompt-optimizer/state.json` 会保存最近 10 次评测与基线（`evalRuns` / `evalBaseline`）。旧版本的状态文件缺少这两个字段时按空处理，不会丢弃既有统计。

## 择优与宿主反馈（1.12.0）

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `selectCandidates` | number 1–5 | `1` | best-of-N 候选数。`1`（默认）＝历史行为、零额外成本；`> 1` 时同一条指令生成 N 个候选（温度 `base + i·0.35`，上限 2）并保留最好的一个。成本与延迟随此值线性上升；`/optimize --select` 可查上次结果 |
| `selectMinGain` | number 0–1 | `0.05` | 换用非首个候选所需的最低领先幅度。平局或微弱领先一律**保留第一个候选**（择优不可能让常见情况变差） |
| `selectJudge` | boolean | `true` | 是否用判官（1.11.0 rubric）给候选排序。`false` → 零额外调用，退化为结构启发式排序（预算感知：达标区间最高，过短与超预算注水都扣分）；判官未完整判分的候选不能绕过 `selectMinGain`，基线未判分时保留基线。与评测的 `evalJudge` **互相独立** |
| `selectMode` | `'pointwise' \| 'pairwise'` | `pointwise` | 判官排序方式。`pairwise` 时每个挑战者与基线正反两序各比一次、双序都胜才换人（多胜者 king-of-the-hill），至多 `2·(selectCandidates−1)` 次判官调用；`selectJudge: false` 时忽略。listwise 不提供，理由见 [eval-ab.md](eval-ab.md) |
| `focusBrief` | boolean | `false` | 专注简报 + 修补计划（默认关）：把目标/硬约束/必须原样保留/未知项提炼成确定性清单附在角色文档后，重试诊断改为编号修补计划（其余不动）。零额外模型调用；关闭时系统提示词与旧版逐字一致。本地模板直出路径不注入 |
| `feedbackAdapt` | boolean | `true` | 是否读取宿主 `messageFeedback` 并把反馈折算成采样温度偏置（负面 ≥50% → +0.1；≤20% → −0.1；样本 <3 不生效）。**只记 rating/分类/是否含备注，备注原文永不复制** |
| `feedbackScanLimit` | number 1–32 | `8` | `/optimize --feedback` 与 `--status` 最多读取多少个会话的反馈 |

**学习策略（1.13.4，全部默认关闭）**：下表三个字段控制一个 contextual bandit。只消费行为元数据（任务标签/长度分桶/token/耗时/采纳），**不读指令原文、不记判官理由、不加模型调用**。`off` 时热路径与旧版逐字一致。

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `learning` | `'off' \| 'shadow' \| 'active'` | `off` | `off` 不采样；`shadow` 只记录建议（供 propensity 离线评估）不采纳；`active` 仅对确定性哈希选中的 10% 流量生效，用户 `/set-*` 覆盖仍最高优先级，且 bandit 不得关闭已有本地零 token 路径 |
| `learningExploreFloor` | number 0–1 | `0.1` | 离开 warmup 后的均匀探索概率上限 |
| `learningWarmupObservations` | number 1–1000 | `50` | 每个 bucket 观测数门槛，之前走确定性 hash warmup |

**择优的三条规则**（改这里之前先读懂）：① 结构门决定**资格**、分数只决定**排序**——门控失败（含注入金丝雀泄漏）的候选永远不能胜出；② 换人需要赢过基线 `selectMinGain`；③ 判官漏评维度 → 该候选**不计分**，不是部分均值。候选并发生成，**只有胜者进缓存**。

⚠️ **与本地模板路径互斥**：`localTemplate: on|hybrid` 在 LLM 管线之前就返回，因此不会产生候选。要吃择优收益需让指令走完整管线（即默认的 `off`）。

非法配置（类型错误、越界、未知键）会在加载时响亮失败；provider/model 只配其一不在加载时失败，而在首次优化时报 `NO_MODEL_ROUTE`。

## 设置侧边栏页面（1.13.1 修复）

「左下角「设置」→ 左侧栏「提示词优化」」页面列**核心开关 8 项 + 高级区 8 项**，其余（温度 / 模板 / 评测…）
默认已调优，仍写在 `cordis.patch.yml` 里：

| 字段 | 类型 | 默认 |
|---|---|---|
| `outputStyle` | select | `plain` |
| `situationProfileLevel` | select | `full` |
| `contextAware` | boolean | `true` |
| `cacheEnabled` | boolean | `true` |
| `optimizationProfile` | select | `balanced` |
| `localTemplate` | select | `off` |
| `autoOptimize` | boolean | `true` |
| `autoAdapt` | boolean | `true` |
| `provider` | text | 空（跟随宿主默认） |
| `model` | text | 空（跟随宿主默认） |
| `timeoutMs` | number | `60000` |
| `contextMaxMessages` | number | `10` |
| `contextMaxTokens` | number | `800` |
| `previewBeforeWrite` | boolean | `false` |

**写入契约（0.2.0）**：页面从 `ctx.get('configForms')` 取本插件 entry 的表单
（`configForms.get('<host entry id>')`，entry id 与 settings 命名空间是同一个字符串
`prompt-optimizer`），`set()` / `unset()` 均解析为 **boolean**——`true` 表示宿主已接受。
页面读这个值：`false` 时提示「宿主拒绝了这次修改」，只有真的接受才显示「已保存」。
写入后由 loader 的 `loader/volatile-update` **就地刷新**，不重挂载插件。

**只读降级**：`get()` 拿不到表单、`status !== 'ready'`、或 `writable === false` 时，
页面把全部输入与「恢复全部默认」置灰，并显示对应原因（宿主未提供可写配置服务 /
当前连接只能读 / 正在读取），而不是渲染一堆看起来能用的输入框。

**为什么必须是 volatile 字段**：dsh-settings 只在 schema 上出现 `volatile` 节点时才
把该 entry 投影成表单（`volatileForm()` 无 volatile 返回 `undefined` ⇒ `describe()` 返回空
⇒ 命名空间整条不出现）。这 16 个字段因此在 `src/config.ts` 上标了 `.volatile()`，并且
**必须 per-use 读取**（不能像其他字段那样在构造期缓存成普通值）。

> ⚠️ 给新字段标 `.volatile()` 前先确认它在运行期是 per-use 读的。构造期一次性解析的字段
> （`templates` / `cacheTtlMs` / `persistence` / `evalRubric` / `maxCalls`…）标了 volatile
> 只会撒谎：面板能改，改完不生效。`src/config.ts` 的 `LIVE_CONFIG_KEYS` 是白名单，
> 由 `tests/config.test.ts` 双向守着。

## 常见问题（FAQ）

### 控制台报 `/api/changes.summary` 404

打开右侧栏「本轮改动」的某些历史轮次时，浏览器控制台出现：

```
GET /api/changes.summary?sessionId=…&seq=…  404 (Not Found)
```

**这不是本插件的错误，也不是宿主的 bug —— 是「本轮改动 / Review」面板的固有设计，不需要修复。**

该路由属于宿主自带包 `@deepseek-ai/dsh-client-ui-deliverables`（右侧栏「本轮改动」标签页），
数据源是 `dsh-workspace-changes` 的**进程内内存**：

```js
byId.get(sessionId)?.summary(seq)   // 只在 turn/start 时写入；session/disposed 或插件卸载即清空
```

宿主源码注释自己就写着 *"404 once the Host no longer serves it"* —— 按设计如此。

| 疑问 | 结论 |
|---|---|
| 为什么只有部分 `seq` 报 404？ | **正常**。只有「当前这个 dsh 进程跑过的轮次」可查；重启 `dsh web` 后，旧轮次的 Review 面板必然打不开 |
| 那一轮的改动是不是丢了？ | **没丢**。文件改动在磁盘与 git 里，面板只是一个摘要视图 |
| 会不会影响插件功能或自迭代学习？ | **不会**。插件既不调用该路由，也不产生 `workspace/changes` 事件 |

判定依据（可自查）：本仓库不引用 `changes.summary` / `changes.diff` / `changes-review`；
插件的自迭代数据写在 `$DSH_HOME/oss-prompt-optimizer/state.json`（工作区之外，走 Node `fs`，
不进宿主记录器）；自动优化钩子仅在 `agent/pre-step` 改写 `payload.messages`，
**不追加会话事件，因此不影响 `seq` 对齐**。

**规避方式**：同一进程内刷新不会 404；重启后要回顾旧改动，看 git 日志，不必指望该面板。
