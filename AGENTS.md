# AGENTS.md

本文件定义 Proxy-Rule 仓库的维护、编写与校验规范。所有面向代码、配置、脚本与文档的改动均须遵守。

## 仓库结构

- `clients/`：9 款客户端配置与使用说明（Clash、Concord、Shadowrocket、Surge、Stash、Loon、Quantumult X、Egern、Surfboard）
- `rules/`：规则清单（`manifest.json`）、本地增补（`custom/extra/`）与白名单排除（`custom/exclude/`）
- `scripts/`：离线校验（`verify.mjs`、`verify/`）、静态 YAML 同步（`build-yaml.mjs`）、规则编译管线（`rules/`）、CI 二进制下载校验（`ci/fetch-release-bin.mjs`）与外链巡检（`check-urls.mjs`）
- `docs/`：架构说明（`architecture.md`）与客户端能力矩阵（`client-capability-matrix.md`）
- `.github/workflows/`：离线回归校验、每日规则发布与每周外链巡检工作流

## 文字与注释规范

所有文档、配置注释、脚本注释与文件头注释必须遵循以下原则：

1. **规范、克制、有用**：只写对理解当前配置、代码意图、参数语义或运行时约束有直接价值的内容；配置或代码本身已清晰表达的内容不重复注释。
2. **严禁废话与无关内容**：禁止客套话、总结套话、情绪化表达或推销式形容词，不写与当前配置、脚本或使用方式无关的内容。
3. **严禁修改痕迹与过程叙事**：正文与注释只描述当前状态，不记录变更历史、迁移过程或与旧实现的对比。禁止出现“原为 X / 现改为 Y”“不再使用 X”“取代 X”“已移除 X”“本次新增”“为消除/修复某问题而调整”等表述；修改背景与历史原因归入 Git commit message。
4. **用户面与工程面分离**：面向用户的文档与配置文件头部仅说明用途与配置项填法，不暴露内部构建脚本、校验机制或同步流程。

## 多格式平等定位

- Clash 与 Concord 各提供两种并行格式：覆写脚本（`ClashRule.js` / `ConcordRule.js`）与完整配置（`ClashRule.yaml` / `ConcordRule.yaml`），分别适配支持脚本覆写与使用静态配置的客户端或运行环境。
- 在 `README.md`、客户端说明及配置头部注释中对 `.js` 与 `.yaml` 平等呈现，不将 `.yaml` 描述为 `.js` 的派生附属版本，不在 `.yaml` 头部或面向用户的文档中出现“由脚本自动生成”等构建过程痕迹。
- 仓库内部维护以 `.js` 为规则与策略同步源：修改 `ClashRule.js`、`ConcordRule.js` 或 `scripts/build-yaml.mjs` 后，同步执行生成脚本保持对应 `.yaml` 一致。

## 工程与格式约定

- **零外部依赖**：`scripts/` 下所有 `.mjs` 脚本仅使用 Node.js 内置模块，不引入第三方 npm 依赖。
- **编码与换行**：所有文本文件必须为严格 UTF-8（无 BOM）、LF 换行，且文件末尾保留单个换行符。
- **缩进与格式**：遵循 `.editorconfig`（`.js` / `.mjs` 为 4 空格，`.yml` / `.yaml` / `.json` 及其他文件为 2 空格）。
- **规则来源与工作流安全**：规则增删通过 `rules/manifest.json` 与 `rules/custom/` 维护；`.github/workflows/*.yml` 中的 Action 均锁定完整 Commit SHA 并声明最小权限。

## 校验命令

修改 Clash / Concord 覆写脚本或 YAML 同步脚本后，运行：

```bash
node scripts/build-yaml.mjs
node scripts/build-yaml.mjs --check
```

提交前必须全部通过离线回归校验：

```bash
node scripts/verify.mjs
```

涉及规则源或规则编译逻辑时，按需执行冒烟构建与外链巡检：

```bash
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
node scripts/check-urls.mjs
```
