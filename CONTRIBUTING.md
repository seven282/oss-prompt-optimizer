# 贡献指南

感谢关注本插件。这份文件只讲「人」的流程；改造代码时的机械约定（文件职责、
术语表、命名规则）见 [AGENTS.md](AGENTS.md)，兼容性硬规则的唯一权威是
[docs/compatibility.md](docs/compatibility.md)。

## 环境

- Node.js 22、pnpm 12（`package.json` 的 `packageManager` 已钉版本，corepack 用户自动对齐）。
- `pnpm install --frozen-lockfile` 安装依赖。

## 常用命令

| 命令 | 作用 |
|---|---|
| `pnpm typecheck` | `src`/`tests` 与客户端 `client/*.js` 两套类型检查 |
| `pnpm test` | 全部测试（不读密钥，CI 可跑） |
| `pnpm test:coverage` | 覆盖率门禁：`src/` 四维 ≥95% + 每文件下限；`client/client.js` 单设 ratchet 下限（口径见 `scripts/check-coverage.mjs`） |
| `pnpm build` | 产出 `lib/`（发布产物，入库；含 copy-client） |
| `pnpm preflight` | P1–P12 门禁全量（P11 需 `--browser-e2e`，P12 文档提示级） |
| `pnpm check:docs --strict` | 文档一致性（CI 阻断；不加 `--strict` 时仅提示） |
| `pnpm check:format` | 零依赖格式检查：尾随空白 / 末尾换行 / tab 缩进（本仓库无 linter，不要引入） |

## 提交前必须通过

1. `pnpm typecheck` 与 `pnpm test:coverage` 全绿（覆盖率口径见上表）。
2. `pnpm check:docs --strict` 与 `pnpm check:format` 全绿。
3. `node scripts/preflight.mjs --offline --skip-tests` 全绿。
4. **改过 `src/` 或 `client/` 就必须 `pnpm build`，且 `lib/` 与源码同一笔提交**
   （P8 会校验产物新鲜度）。
5. 提交信息用英文 conventional commits（`feat` / `fix` / `docs` / `chore`…），
   正文说明「为什么」。

## 约定速览

- 版本号十进制进位：`1.3.9` 的下一版是 `1.4.0`，不存在 `1.3.10`。
- `CHANGELOG.md` 只增不改，`###` 标题仅用
  `Added / Changed / Deprecated / Removed / Fixed / Security`。
- 不要给宿主包新增顶层静态 `import`（兼容性规则 R1，见
  [docs/compatibility.md](docs/compatibility.md)）；违反会被 P1 拦下。

## 发布清单（用户主导）

发版前逐项核对；`pnpm check:docs --strict` 会机检其中标 ★ 的一致性：

1. ★ `package.json` 的 `version` 已按十进制进位升版（`1.3.9` → `1.4.0`，不存在尾位 ≥10）。
2. ★ `CHANGELOG.md` 顶部新增同版本中文条目（`###` 只用六类标题），与 `version` 一致。
3. `pnpm build` 后 `lib/` 与 `src/` / `client/` 同一笔提交（DSH STORE 只读固定 Commit、不跑构建）。
4. 全量门禁绿：`pnpm typecheck`、`pnpm test:coverage`、`pnpm check:docs --strict`、
   `pnpm check:format`、`node scripts/preflight.mjs --offline --skip-tests`，CI 全绿（含 compat-matrix）。
5. ★ 兼容声明同步：`engines.dsh` 与 `dsh.compatibility.dsh` 同值，README / AGENTS 的范围文案
   与之逐字一致；新增一档宿主时 `dshReleases` 加精确版本、CI `compat-matrix` 同步加档，
   且该档 E3 真机装得上才标 `compatible`（见 [docs/compatibility.md](docs/compatibility.md)）。
6. 打 tag（`v<version>`）并推送；npm 发布由用户手动执行（login + publish + 2FA），
   发布前核对 `npm view oss-prompt-optimizer dist-tags --json`，不要假设 latest 等于本地版本。
7. DSH STORE / 插件市场条目指向的固定 Commit 更新到本次发版提交，确认该提交含完整 `lib/`。
