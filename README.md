# oss-prompt-optimizer

[![npm](https://img.shields.io/npm/v/oss-prompt-optimizer?label=npm)](https://www.npmjs.com/package/oss-prompt-optimizer)
[![CI](https://github.com/seven282/oss-prompt-optimizer/actions/workflows/ci.yml/badge.svg)](https://github.com/seven282/oss-prompt-optimizer/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](package.json)

[English](README.en.md) | 简体中文

> 把随手写的一句话改写成专业、可直接使用的提示词——点 ✨、按快捷键，或敲 `/optimize`。

DeepSeek Harness（dsh）插件：变量保真、上下文感知、三种输出形态，附评测 A/B 门。
由内置元提示词驱动，经 harness 的 `LLM` 服务完成 —— **不直连任何 API、不触碰凭据**。

npm 包名与仓库名是 `oss-prompt-optimizer`；安装后在宿主里的**条目 id 与设置命名空间**是 `prompt-optimizer`。

![设置面板：提示词优化](https://raw.githubusercontent.com/seven282/oss-prompt-optimizer/main/docs/assets/1.png)
![输入框 ✨ 按钮与优化结果](https://raw.githubusercontent.com/seven282/oss-prompt-optimizer/main/docs/assets/2.png)

## 目录

- [快速开始](#快速开始)
- [功能](#功能)
- [使用](#使用)
- [配置](#配置)
- [权限与数据](#权限与数据)
- [兼容性](#兼容性)
- [开发](#开发)
- [故障排查](#故障排查)
- [生命周期事件](#生命周期事件)
- [贡献](#贡献)
- [安全](#安全)
- [许可证](#许可证)

## 快速开始

```sh
# web profile
dsh plugin --profile web add oss-prompt-optimizer
# 锁版本安装（把版本号换成目标版本）
dsh plugin --profile web add oss-prompt-optimizer@1.13.4
# 卸载
dsh plugin --profile web remove oss-prompt-optimizer
```

**桌面端**在应用的 **Plugins 页**搜索 `oss-prompt-optimizer` 安装（桌面 profile 名未公开，
不要照抄 web 的命令改名猜测）；卸载同样在 Plugins 页对该条目操作。设置入口：左下角
「设置」→ 左侧栏「提示词优化」；dsh 0.3 起也可从 **Plugins 页**打开本插件条目进入设置。

安装或卸载后需**重启 harness**（`dsh web`）使 bundle 层生效。然后任选一种用法：

| 用法 | 操作 |
|---|---|
| 输入框按钮 | 点 composer 工具行的 **✨** —— 优化当前草稿并写回输入框 |
| 命令 | `/optimize 把这段需求改写成清晰的提示词` |
| 模板 | `/template 周报` —— 零模型调用 |
| agent 调用 | 工具 `prompt_optimize`，传 `instruction` |

## 功能

**调用入口**

- **工具 `prompt_optimize`** — agent 可调用；传 `instruction` 返回优化后的提示词，传 `lastOptimized` + `iterateInstruction` 迭代改写。
- **服务 `ctx.promptOptimizer`** — 其他插件可编程调用 `optimize(rawInput, { signal })` / `iterate(last, instruction, { signal })`；
  浏览器端经 `ctx.remote.promptOptimizer`。
- **输入框 ✨ 按钮** — composer 工具行的常驻图标；优化中显示分析 / 生成 / 校验阶段与已用时，再点即取消（迟到结果不会写回）；
  成功后短暂显示「消耗 ≈N tokens」并切换为撤销态（↺），编辑过草稿时撤销需二次确认；失败显示常驻错误卡（原因与下一步、重试入口），草稿不丢失。

**输出形态**

- **三种 `outputStyle`** — 默认 `plain`（无标题纯文本，最省 token）、`role-task-goal`（`角色：/任务：/目标：` 三要素标签）、`sections`（`## Role` /
  `## Task` / `## Context` / `## Format` 四段，也是优化时的内部参考框架）。
- **角色文档语言自动切换** — 中文指令用中文角色文档、英文指令用英文；`/optimize --language` 可固定或恢复自动检测。
- **变量保真** — 草稿里的 `{{变量}}` 被确定性扫描并要求原样保留，输出后代码核对，丢失/改名自动诊断重试；未知项默认优先补齐（标注「假设」），事实型关键输入才写「待补充」并给出默认处理，不编造事实/数字/技术栈。
- **角色定义三重结构** — 角色按「身份＋能力＋行为」三要素撰写（不强制「你是」开头）；并按任务类型给写法建议（代码→能力导向、文案→身份＋文体、分析→身份＋方法、运维→行为约束＋步骤）。

**质量与度量**

- **后置校验与重试** — 输出缺段 / 过薄 / 过短时自动重试，并把上次诊断（缺失段落名、过薄段落与字数）注入下一次调用的系统提示词；仍失败则返回原文或上次结果 + 错误说明 + 稳定错误码（`MISSING_SECTIONS` /
  `THIN_SECTIONS` / `THIN_OUTPUT` / `TIMEOUT` / `NO_MODEL_ROUTE`）。
- **评测闭环 `/optimize-eval`** — 三层指标从省到贵：结构门（**与优化管线同一份校验函数**，不是复刻）→ 逐例期望（必须/绝不能包含的子串）→ 加权判官评分（1–5 分维度，判官**必须先写理由再给分**）。
  金标集 26 例（core 8 + 注入探针 13）全部为 held-out 指令，与内置示例/场景骨架有 containment 去污染门守着；判官不完整率 ≥5% 或配置指纹与基线不同时判
`no-score`（不可比），不拿缩小分母的均分冒充结论。评测走隔离通道：不写缓存/episode/stats，不触发自适应漂移，默认本地模板关、择优 1
候选，测的正是元提示词本身。判回归时命令返回错误结果，便于脚本与 CI 直接分支。
- **择优 best-of-N** — `selectCandidates > 1` 时并发生成多个候选（温度阶梯 `base + i·0.35`）并保留最好的一个。三条规则不可动摇：门控决定资格、分数只决定排序；必须赢过基线
  `selectMinGain` 才换人；判官漏评维度即不计分。判官每维度带 5/3/1 分数锚点，不完整报告自动重试一次；
  `selectMode: 'pairwise'` 可切换为正反双序两两对比（双序都胜才换人）。⚠️ 本地模板路径不产生候选。
- **专注简报（opt-in）** — `focusBrief: true` 时把目标/硬约束/必须保留/未知项提炼成确定性清单附在角色文档后，
  重试诊断改为编号修补计划；零额外调用，默认关时提示词逐字不变。
- **增强管线（enhanceMode，默认关）** — `clarify` 附澄清卡（问题 + 可点选候选答案 + 未答默认值），
  `full` 另注入**项目画像**：从 `@file` 引用与会话历史确定性提取技术栈/高频术语/既有约定（零模型调用，
  纯数据围栏、指令优先），并附 enhanceReport 说明「本次增强应用了什么」。
- **增强体验（阶段二）** — 预览 diff 按要素着色（受众/约束/验收/术语），顶部一行「本次增强应用了：…」；
  同一输入重新优化自动折叠旧产出为收藏版本（上限 5）；设置页可手动切换面板界面语言（跟随宿主/中文/英文）。
- **Arena 对照** — `selectCandidates > 1` 时预览卡顶部显示候选对照：采纳序号、
  原因（胜出/保留基线/仅存合格）与两两对比逐场判决；只展示计数与判决，不携带判官理由。
- **画像落库可见** — 项目画像随 state.json（0600）持久化，设置页高级区可查看/清除，
  重启不丢；`/optimize --enhance [clear]` 同口径。
- **撤销即采纳反向信号** — 增强写回后点 ↺ 会回传一次 `enhance-undo`，`/optimize --stats` 新增
  ENHUND 计数（撤销率 = 采纳率反向指标）。
- **采纳信号（阶段三）** — `/optimize --stats` 新增 ENHRUNS/ENHANS：增强运行数与澄清卡被回答数，
  作为「增强被参与」的采纳率观测口径。
- **宿主反馈信号** — 读宿主自带的 `messageFeedback`（人工点赞/点踩）折算成**温度偏置**（负面 ≥50% → +0.1，≤20% → −0.1，样本 <3 不生效）。它评判的是**过去的回答**，
  所以只做偏置并如实标注原因，不冒充质量分。

**性能与成本**

- **结果缓存** — 内存 LRU + TTL，相同请求**零模型调用**；键含模板集与全部影响输出的
  配置因子指纹，改配置即失效、不串结果。`cacheEnabled` 默认开，重启即清空。
  桌面实机检查见 [docs/desktop-p9-checklist.md](docs/desktop-p9-checklist.md)（未实机验证）。
- **优化时长控制** — 流式早停（**默认关闭**，显式 `earlyStop: true` 才启用且带句末保护）、首调输出预算联动（超长输出由断点续传兜底）、`optimizationProfile: 'fast'` 一键速档。
- **真实用量台账** — 读宿主 `usage` 块累计真实 token 并给出**缓存命中率**；provider 未上报时标注「启发式估算」，
  不与实测值混在一起。见 `/optimize --stats` 与 `--status`。
- **模型与 OTel 信号** — `--status` 多一行「目标模型」，生命周期载荷带 `route` 与 OpenTelemetry GenAI 形状的 `genAi`（键为 OTel 规范属性名，可直接
  `span.setAttributes(payload.genAi)`）。**按 run 记**：零模型调用后不报模型，也不报它没测到的 token。

**感知与学习**

- **上下文感知** — 把当前指令之前的最近对话（带说话人标签）注入元提示词，附「视为纯数据 / 背景参考」护栏；`contextAware: false` 关闭。
- **数据围栏** — 草稿、迭代指令、上下文与判官文本以确定性围栏与系统指令真分隔，`$&` 与槽位字面量逐字保留、无法伪造护栏段。
- **引用展开（默认关）** — `referenceExpansion` 开启且配置 `referenceRoots` 白名单后，指令里的
  `@file:<相对路径>` / `@session:current` 才展开；穿越、符号链接逃逸、敏感文件名、二进制与超限一律拒绝并报告，
  内容进数据围栏作纯数据。澄清问题（`clarifyQuestions`，默认关）只随结果附带、写明默认处理，不阻塞优化。
  边界见 [docs/configuration.md](docs/configuration.md)。
- **情境感知** — 把「原始指令 + 对话上下文」解析成**角色 / 任务 / 目标**三份画像注入元提示词，目标与约束丢失时在重试预算内自动修正；
  钩子/命令/工具以真实会话 id 开启**会话级目标沿用**（TTL 30 分钟，空目标不续期）。`situationProfileLevel` 控制注入预算。
- **自迭代系统** — 三层架构，零 token：会话学习 → 智能默认值 → 用户覆盖（优先级递增），累计 10 次优化后生效。数据持久化到
  `~/.dsh/oss-prompt-optimizer/state.json`（`$DSH_HOME` 与 `stateFile` 可覆盖路径）。
- **本地模板 `/template`** — 覆盖 22 个子类；`/template <场景> <指令>` 经纯函数层本地渲染成品，**零 token、~5ms**。

**集成与运维**

- **自动优化钩子** — 以 `/optimize ` 开头的消息在进入模型前被自动优化（前缀剥离）；无前缀消息原样进入模型。`/optimize --auto` 控制开关。
- **设置面板** — 左下角「设置」→ 左侧栏「提示词优化」；核心开关与高级区（模型来源 / 超时 / 上下文预算 / 写回前预览）共 16 项，
  改动**即时生效并持久化**。宿主无设置服务或当前连接不可写时，面板**降级为只读并写明原因**。
- **可选预览模式** — `previewBeforeWrite` 默认关（保持直写）；开启后 ✨ 先展示原文 / 优化结果 diff，可复制、按更简洁 / 更详细 / 更技术方向再优化，
  确认后才写回，放弃则草稿原样保留。自动优化钩子路径无预览（消息直接进入模型），恢复靠关闭钩子或改用 ✨ / 命令。
- **客户端文案跟随界面语言** — 翻译器按调用现取（而非 `apply()` 时捕获），✨ 按钮的全部 `title` / `aria-label` 与播报文案一并进字典。
- 全部注册（工具 / 命令 / 钩子 / 设置项）均为 effect 作用域，插件卸载自动清理。

## 使用

| 命令 | 作用 |
|---|---|
| `/optimize <指令>` | 优化一条原始指令 |
| `/template <场景> [指令]` | 返回可填写的四段模板；带指令时本地渲染成品。22 个子类示例见 [docs/subcategory-examples.md](docs/subcategory-examples.md) |
| `/optimize-eval <子命令>` | 评测优化器自身的输出质量（跑一轮真花模型调用） |

`/optimize` 的旗标：

| 旗标 | 作用 |
|---|---|
| `--language auto\|中文\|英文\|status` | 角色文档语言 |
| `--auto on\|off\|toggle\|status` | 自动优化开关 |
| `--set-profile fast\|balanced` | 临时覆盖优化时长档位 |
| `--set-local on\|off\|hybrid` | 临时覆盖本地模板模式 |
| `--set-temperature <0-2>` | 临时覆盖采样温度 |
| `--clear` | 清除全部临时覆盖，恢复配置值 |
| `--status` | 运行时状态：生效参数与来源、统计、真实用量、择优与宿主反馈、评测成绩、偏好摘要、最近事件 |
| `--stats` | 用量统计，末行含机器可读的 `MODEL:` / `PROVIDER:` / `EFFORT:` |
| `--select` | 上次择优的候选数、胜者与分数（未开启时说明如何开启） |
| `--feedback` | 宿主反馈计数与温度偏置 |
| `--insights` | 当前会话的学习洞察（任务类型分布、偏好配置、成功率） |
| `--enhance [clear]` | 已落库的项目画像（技术栈/高频术语/既有约定；`clear` 清除） |
| `--history [fav\|show <编号>\|clear]` | 历史/收藏（需开启 `historyEnabled`，默认不存原文） |
| `--favorite [编号]` | 收藏/取消收藏一条历史（默认最近一条） |

`--language` / `--auto` / `--set-*` 都是**全局覆盖**：对所有会话生效（不是只对当前会话），重启后回落配置值。

`/optimize-eval` 子命令：`run [标签] [--all] [--mine]`（默认 core 子集 8 例）、
`ab [标签] [--variant local:on|select:N]`（配对跑，输出指纹与非劣门）、
`ab-compare <标签A> <标签B>`（离线配对，零调用）、`baseline [标签]`、`show`、
`list`、`rubric`、`cases`。见 [docs/eval-ab.md](docs/eval-ab.md)。
`--mine` 只有在配置开启 `evalMineSessions: true` 时才生效（开启后无旗标也会挖掘）；挖掘会检索**本机全部会话**，命中的指令片段会作为评测样本**送模型**，只在内存中使用、不落盘。
典型用法：改模板或管线前先 `run` + `baseline` 固定基准，改完再 `run`，用末行的 `DELTA` 证明这次改动**确实**更好。

## 配置

设置面板列**核心开关 8 项 + 高级区 8 项**（高级区改动同样即时生效）：

| 字段 | 默认 | 作用 |
|---|---|---|
| `outputStyle` | `plain` | 输出形态（plain / role-task-goal / sections） |
| `situationProfileLevel` | `full` | 情境画像注入预算（full / minimal / off） |
| `contextAware` | `true` | 注入最近对话 |
| `cacheEnabled` | `true` | 结果缓存 |
| `optimizationProfile` | `balanced` | 优化时长档位（balanced / fast） |
| `localTemplate` | `off` | 本地模板模式（off / on / hybrid） |
| `autoOptimize` | `true` | 前缀触发的自动优化 |
| `autoAdapt` | `true` | 自迭代适配 |
| `provider` / `model` | 空 | 模型来源：都空 = 跟随宿主默认模型；成对填写 = 固定（pinned）；只填其一在优化时报 `NO_MODEL_ROUTE`。宿主提供模型目录时给出输入建议，目录不可用则手填 |
| `timeoutMs` | `60000` | 单次模型调用超时（毫秒）；面板改动对 ✨ / 命令 / 钩子即时生效，工具层超时在重启后更新 |
| `contextMaxMessages` | `10` | 上下文采集最近消息条数上限；`0` 关闭 |
| `contextMaxTokens` | `800` | 上下文 token 预算；`0` 关闭截断 |
| `previewBeforeWrite` | `false` | ✨ 写回前预览（默认关 = 直写） |
| `shortcutOptimize` | `mod+shift+o` | ✨ 快捷键（空/`none` 关闭，保留组合不绑定） |
| `historyEnabled` | `false` | 历史/收藏（默认关，开启后原文存本机 `state.json`） |

其余（温度 / 模板 / 评测 / 择优…）默认已调优，写在 `cordis.patch.yml`。设置由宿主按 profile 保存：web 与桌面各自 profile 的设置互不自动同步；
桌面 profile 名未公开，不要照抄 web 命令猜名（桌面真机验证仍待 P9）。

```yaml
- insert:
    - id: prompt-optimizer
      name: 'oss-prompt-optimizer'
      config:
        autoOptimize: true
        autoOptimizePrefix: '/optimize '
        outputStyle: sections
```

> 全部配置键、默认值与副作用：**[docs/configuration.md](docs/configuration.md)**
> 非法配置（类型错误、越界、未知键）在加载时响亮失败。

## 权限与数据

| 项 | 实际行为 |
|---|---|
| 读什么 | 当前指令；`referenceExpansion` 开启时按白名单读被 `@file` 引用的文件（默认关，见配置文档）；`contextAware` 默认开时读最近对话（上限见 `contextMaxMessages` / `contextMaxTokens`）注入元提示词；宿主反馈只读 rating / 分类 / 是否含备注，不读备注原文。评测挖掘默认关，开启后检索本机全部会话并把命中片段送模型 |
| 写什么 | 仅 `state.json`（默认 `$DSH_HOME/oss-prompt-optimizer/state.json`，无 `DSH_HOME` 时 `~/.dsh/oss-prompt-optimizer/state.json`）；`persistState: false` 并重启可停写。卸载不删除该文件，需手动删 |
| `state.json` 内容 | 统计与用量台账、最近 200 条 episode 元数据（不含指令原文）、20 条事件、最近 10 次评测（含判官理由文本与标签，可能引用指令片段）、学习数值。写入时文件设 `0600`、目录 `0700`（Windows 上尽力而为）；读取有大小上限，超限整文件忽略 |
| 网络 | 本插件**无直连网络代码**，但指令与上下文会经宿主 `llm` 服务发给所配置的 provider / model——「无直连」不等于数据不出本机 |
| 进程与信任边界 | 与宿主同 Node 进程、客户端半边在宿主 Web UI 内；无细粒度权限声明，安装即信任本插件代码。生命周期事件向同进程订阅者广播未截断原文与完整结果，无关闭开关 |
| 内存缓存 | 默认开，200 条 / 10 分钟，存指令、上下文与结果明文于内存；关闭缓存停止使用但不立即清空，过期或重启清除 |
| 凭据 | 不读凭据文件、不触碰密钥；模型调用全经宿主 `LLM` 服务 |

## 兼容性

本插件与 dsh 运行在**同一个 Node 进程**里，因此有一条硬约束：

> **插件的任何内部缺陷都不得阻止 `dsh web` 启动。**

dsh 的域包仍在 `0.2.x` / `0.3.x` 的 rc 阶段，导出会被搬迁或改名，所以有三条硬规则：

- **R1** — `src/**` 只允许静态 import `@deepseek-ai/cordis` 与本包 `dependencies` 里的包；其余宿主包一律经 `src/compat/loader.ts`
  同步懒加载（失败返回 `null`，永不抛错）。
- **R2** — `client/client.js` 只直读已注入的服务；可选服务（`locale` / `sessions` / `configForms`）一律走 **`ctx.get('<name>')`** 并判空。
- **R2b** — 带点的服务名（`remote.commands`）是**独立服务名**，不是父级属性；必须整体 `ctx.get('remote.commands')`，且在**调用时**解析。

失败模式一览、宿主契约变化对照表与升级验证流程：**[docs/compatibility.md](docs/compatibility.md)**

| 宿主变化 | 后果 |
|---|---|
| 某工具函数被移出包 / 改名 | 该功能降级 + 一行 WARN；宿主与其余功能正常 |
| 某服务改名 | 仅对应功能消失（按功能门禁，不再整插件失效） |
| 设置面服务换代（0.1.x `settingsScope` → 0.2.0 `configForms`） | 面板取不到或不可写时**降级为只读并写明原因**，写入被拒时提示「宿主拒绝了这次修改」 |
| 域包整体升级 | 运行时能力探测决定可用面；不可用即降级 |

降级不是静默的：插件构造时**必定打印一行 compat report**（健康 `info`，降级 `warn`）。

### 运行环境

manifest 里以 `engines` + `dsh.compatibility` 逐版本声明：

| 项 | 值 |
|---|---|
| Node.js | `>=22`（插件自身下限；宿主 dsh 0.2.2 起要求 Node `>=24.9.0`、0.3 要求 `^24.22.3 \|\| >=26.13.1`，以宿主为准） |
| DSH 范围 | `^0.2.0-rc.2 \|\| ^0.2.1-rc.3 \|\| ^0.2.2-rc.1 \|\| ^0.3.0-rc.4 \|\| ^0.4.0-rc.2` |
| 已验证版本 | `0.2.0-rc.2`、`0.2.1-rc.3`、`0.2.2-rc.1`、`0.2.2-rc.5`、`0.3.0-rc.4`、`0.4.0-rc.2`（桌面运行时另由 P9 实测） |

范围必须**逐 tuple 用 `||` 枚举**，不能写成 `>=0.1.5-rc.1 <0.2.0`：按 semver 的预发布规则，带预发布号的版本只有当比较集中存在**同一 `[major.minor.patch]`
且带预发布**的项时才满足范围，那种写法**匹配不到任何 `0.2.0-rc.*`**。

## 开发

```sh
pnpm install --frozen-lockfile   # 按 lockfile 安装（沙箱内加 --store-dir .pnpm-store --cache-dir .pnpm-cache）
pnpm run typecheck    # tsc --noEmit（src/tests）+ 客户端 client/*.js 检查（tsconfig.client.json）
pnpm test             # vitest（mock llm，不依赖真实密钥）
pnpm test:coverage    # 覆盖率门禁：src 四维 ≥95% + 每文件下限，client 单设 ratchet 下限
pnpm run build        # tsc -p tsconfig.build.json + copy-client（client.js → lib/client.js）
pnpm check:docs --strict   # 文档门禁（CI 阻断；preflight 内 P12 为提示级）
pnpm check:format     # 零依赖格式检查（尾随空白 / 末尾换行 / tab 缩进）
pnpm check:dist-tags  # 巡检 npm dist-tags 是否仍在声明的 dsh 范围内（需联网）
pnpm preflight        # 门禁 P1–P12；P11 需 --browser-e2e（真浏览器，沙箱外跑）
pnpm e3               # 一次性 Profile 验收：安装 → 启动 → 卸载（沙箱外跑）
pnpm e4               # 设置面真浏览器验收：换证 → 字段渲染 → 写盘（沙箱外跑）
```

测试全部使用 mock 的 `llm` 流，绝不读取 `.credentials.yaml`。

> **`lib/` 是入库的。** 它就是发布产物：`main` / `types` / `exports` 全部指向它，而 DSH STORE
> 只读固定 Commit、不跑 install / prepare / build。因此**改了 `src/` 必须重建并同笔提交 `lib/`** ——
> 门禁 P8 会在产物缺失、被忽略或存在未提交漂移时直接 FAIL。

## 故障排查

**✨ 按钮与设置页同时消失** — 客户端半边整体未注册。看控制台是否有 `failed to apply loader entry … cannot get property "X" without inject`：这是 R2 /
R2b 的直接症状（直读未注入的服务，或把带点服务名当父级属性读）。

**设置页字段灰掉，或提示「宿主拒绝了这次修改」** — 面板读不到可写表单时的**有意降级**：宿主无 `configForms` 服务、`status !== 'ready'` 或 `writable === false`。配置仍走
`cordis.patch.yml`，功能不受影响。

**优化失败** — ✨ 错误卡会写明错误码对应的原因与下一步，草稿保留，可直接重试。常见：`NO_MODEL_ROUTE`（provider / model 只填其一，或宿主无默认模型：
成对填写或在宿主选默认模型）、`TIMEOUT`（调大高级区超时或换快档）、装错 profile / 版本不兼容（插件不出现或宿主拒绝加载：核对安装 profile 与
`engines.dsh` 范围，见兼容性一节）。

**控制台报 `GET /api/changes.summary 404`** — **不是本插件的错误，也不是宿主 bug**。该路由属于宿主自带包
`@deepseek-ai/dsh-client-ui-deliverables`（右侧栏「本轮改动」），数据源是 `dsh-workspace-changes` 的**进程内内存**，只在当前 `dsh` 进程跑过的轮次可查，
宿主源码注释自己就写着 *"404 once the Host no longer serves it"*。文件改动在磁盘与 git 里，面板只是摘要视图。判定依据：本仓库不引用 `changes.summary` /
`changes.diff`，也不产生 `workspace/changes` 事件。

## 生命周期事件

`promptOptimizer` 服务在优化 / 迭代的关键时点通过 cordis 事件总线发事件，其他插件可订阅：

| 事件 | 时机 | 载荷 |
|---|---|---|
| `prompt-optimizer/optimize:start` | 输入校验通过、首次模型调用前 | `{ method, input }` |
| `prompt-optimizer/optimize:success` | 成功（`optimized: true`） | `{ method, input, result, durationMs, route?, genAi? }` |
| `prompt-optimizer/optimize:failure` | 降级（`optimized: false`） | `{ method, input, result, durationMs, route?, genAi? }` |

- `method` 为 `'optimize'` 或 `'iterate'`（共用三个事件）；`input` 为未截断的原始输入；`result` 为完整 `OptimizeResult`；`durationMs` 为管线耗时。
- **`route`** — 本次实际调用的模型：`{ provider, model, reasoningEffort? }`。与 `--stats` 的 `MODEL:` / `PROVIDER:` / `EFFORT:` 及
  `--status` 的「目标模型」行报的是同一件事，且**按 run 记**：零模型调用后**不带** `route`。
- **`genAi`** — 同一件事的 OpenTelemetry GenAI 形状，键就是规范属性名字符串，可直接交给 span：

  ```ts
  ctx.on('prompt-optimizer/optimize:success', ({ genAi }) => {
    if (genAi) span.setAttributes(genAi)
  })
  ```

  含 `gen_ai.operation.name`（`'chat'`）、`gen_ai.provider.name`、`gen_ai.request.model`、`gen_ai.conversation.id`（调用方给了
  `sessionId` 时）与五个 `gen_ai.usage.*` 计数。两条诚实规则：**无模型调用则整个 `genAi` 不出现**；**适配器没上报 usage
  时五个计数一起缺席**。`gen_ai.response.model` 不发（宿主只报告被请求的模型）。
- **fire-and-forget**：监听器抛错被吞掉，不影响优化管线。
- TypeScript 订阅方直接获得载荷类型（`declare module '@deepseek-ai/cordis'` 增强已随包发布），也可用 `PROMPT_OPTIMIZER_EVENTS` 常量引用事件名。
- 跳过透传（`skipIfAlreadyOptimized` 命中）与输入非法不发事件。

## 贡献

- 改造前先读 **[AGENTS.md](AGENTS.md)**：文件职责、硬约定、命名规范、术语表、门禁清单都在那里。
- 提交信息用 [Conventional Commits](https://www.conventionalcommits.org/)；**改 `src/` 必须同笔提交重建后的 `lib/`**。
- 文档改动遵循两条：功能 / 配置变更**中英两处同步**；文档里出现的命令与路径必须能在仓库里 grep 到。
- 测试必须能离线跑（mock `llm` 流，不读凭据）。

## 安全

- **不直连 API、不读凭据**：所有模型调用经 harness 的 `LLM` 服务；测试永不读取 `.credentials.yaml`。
- **隐私**：episode 日志只持久化行为元数据（任务类型 / 耗时 / token / 接受率），**不存指令原文**；`messageFeedback` 只记 rating、分类与是否含备注，**备注原文永不复制**到内存、
  状态文件、事件或日志；评测挖掘到的指令**只在内存中使用**。
- **护栏**：空输入报错、超长输入截断、输出短于下限时重试，取消由 UI 层处理。

## 许可证

[MIT](LICENSE) — 自由使用、修改与分发（含商业用途），详见 `LICENSE` 文件。
