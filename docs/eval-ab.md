# 评测 A/B 对照

[English](eval-ab.en.md) | 简体中文

## 入口

- 真实配对运行：`/optimize-eval ab [标签] [--all] [--variant local:on|off|hybrid|select:N]`
  顺序跑对照 A（隔离默认：本地模板关、单候选）与变体 B，标签记为
  `<标签>-a` / `<标签>-b`。这是两次真实评测，模型调用约为单次 `run` 的两倍；
  默认只跑 core 子集，`--all` 跑全部用例。
- 离线配对比较：`/optimize-eval ab-compare <标签A> <标签B>` 比较两次已记录
  运行，零模型调用。标签见 `/optimize-eval list`。

## 指纹与可比性

每次运行记录配置指纹（形态、温度、模板与示例哈希、本地模板、择优、
rubric 权重、金集版本与用例哈希等）。A/B 中指纹不同是预期内的——变体
本身就是配置变化——输出会并列两边指纹供核对。但以下情况不可判定
（`inconclusive`，不下结论）：两次用例集不同、任一边判官完整率低于
95%、任一边无综合分。

## 门判定

判定看 B 相对 A 的综合分差与 `evalRegressionTolerance`：超出容差为
`b-better` / `b-worse`，容差内为 `tie`。非劣门 `GATE:PASS` 要求 B 不劣于
A（容差内）且不低于 `evalThreshold`；`b-worse` 或低于阈值为 `GATE:FAIL`。
输出末行机器可读：`EVAL_AB|A:..|B:..|DELTA:..|VERDICT:..|GATE:..|WINS:..`，
脚本与 CI 可直接分支。配对胜/负/平按同一用例 id 逐例比较。

## 成本与隐私

`ab` 的每次运行与 `run` 同口径：隔离通道，不写缓存、episode、stats 与
事件；只存分数、长度与判官理由，不存指令原文。跑前先估成本：core 8 例
约 16 次优化加判官调用（判官开启时），`--all` 按全部用例放大。
