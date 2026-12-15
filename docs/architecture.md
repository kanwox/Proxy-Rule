[← 返回首页](../README.md) · [客户端支持说明](./client-capability-matrix.md) · [规则集目录](../rules/README.md)

# 工作原理

本仓库把“客户端配置与构建代码”和“编译后的规则文件”分开维护，由 GitHub Actions 每日自动拉取上游、清洗编译、执行体检并发布，确保 9 款客户端始终共享同一套干净、准确的规则。

## 仓库与分支划分

```text
main 分支（源码、配置与文档）
├── clients/
│   ├── Clash/ClashRule.js           # Clash 覆写脚本与说明
│   ├── Concord/ConcordRule.js       # Concord 覆写脚本与说明
│   ├── Surge/Surge.conf             # Surge 配置与说明
│   ├── Stash/Stash.yaml             # Stash 配置与说明
│   ├── Loon/Loon.conf               # Loon 配置与说明
│   ├── Shadowrocket/Shadowrocket.conf
│   ├── QuantumultX/QuantumultX.conf
│   ├── Egern/Egern.yaml
│   └── Surfboard/Surfboard.conf
├── rules/
│   ├── manifest.json                # 26 个规则集的来源与格式清单
│   └── custom/                      # 本地增补（extra）与防误杀白名单（exclude）
├── scripts/
│   ├── rules/                       # 解析、编译、体检与同步脚本
│   ├── verify.mjs                   # 离线全量检查入口
│   └── check-urls.mjs               # 外链与 Surge 官方校验入口
└── docs/                            # 头图资产、工作原理与客户端支持说明

rules 分支（每日自动发布的编译产物）
├── mrs/{domain,ip}/*.mrs            # Clash（mihomo 内核）/ Concord / Stash
├── sing-box/{domain,ip}/*.srs       # sing-box 1.8+
├── domain-set/*.list                # Surge / Surfboard / Shadowrocket 纯域名集
├── surge/*.list                     # Loon 与各端 IP 规则（含 cn-ip-no-resolve.list）
├── quantumult-x/*.list              # Quantumult X 原生规则（全量 opt-parser=false）
├── egern/*.yaml                     # Egern 原生 YAML 规则
└── metadata.json                    # 本次发布的条目统计与变更指纹
```

## 规则是如何自动生成的

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/architecture-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./assets/architecture-light.png" />
  <img alt="Proxy Rule 架构与分流流程" src="./assets/architecture-light.png" width="880" />
</picture>

</div>

- **清单驱动（`rules/manifest.json`）**：声明 2 个上游来源与全部 26 个规则集，并明确 `private-ip` 不输出到 Quantumult X、`cn-ip` 额外为 Surfboard 生成带 `no-resolve` 的版本。
- **清洗与补丁（`scripts/rules/parsers.mjs`）**：统一解析域名与 IP 网段，合并 `rules/custom/extra/` 增补条目、剔除 `rules/custom/exclude/` 白名单误杀，再去重排序并移除被父后缀覆盖的多余子域名。
- **多格式编译（`scripts/rules/compilers.mjs`）**：基于同一份清洗结果直接输出 6 种客户端原生格式，并调用官方 `mihomo` 与 `sing-box` 二进制工具生成 `.mrs` 与 `.srs`。
- **发布前自动体检（`scripts/rules/validate.mjs`）**：检查每份产物的条目下限、语法、`.mrs` / `.srs` 文件魔数，拦截 Quantumult X 中的回环段与 `no-resolve`；若任一规则集条目数相比上次骤降超过 50%，立即中止发布，避免上游异常影响客户端。

## 规则集构成

| 分类 | 数量 | 包含规则集 | 说明 |
| :--- | :---: | :--- | :--- |
| 业务域名 | 21 | `private`、`synology`、`ai`、`github`、`google`、`apple`、`microsoft`、`youtube`、`twitter`、`tiktok`、`telegram`、`spotify`、`steam`、`paypal`、`netflix`、`disney`、`primevideo`、`apple-tvplus`、`hbo`、`proxy`、`cn` | 源自 MetaCubeX，输出全 6 种格式 |
| 广告域名 | 1 | `ads` | 源自秋风广告规则，叠加白名单补丁 |
| 聚合流媒体 | 1 | `tv` | 合并 5 个流媒体规则集，简化客户端配置 |
| IP 网段 | 3 | `private-ip`、`telegram-ip`、`cn-ip` | `private-ip` 排除 QX；`cn-ip` 另出无解析版 |

## 自动化与离线检查

仓库内所有脚本均仅使用 Node.js 内置模块，零第三方 npm 依赖；全部 GitHub Actions 均锁定完整 Commit SHA 与最小权限：

- **离线回归检查（`.github/workflows/verify.yml`）**：每次提交与 PR 自动运行 `node scripts/verify.mjs`，完全离线验证编码格式、9 端配置规则顺序、策略组引用、正则一致性、Clash / Concord 运行时逻辑与规则编译单测。
- **每日规则发布（`.github/workflows/sync-rules.yml`）**：每日 `UTC 02:00` 自动拉取编译并执行安全体检，仅在规则内容发生实质变化时以单次提交更新 `rules` 分支，保持历史轻量干净。
- **每周外链巡检（`.github/workflows/check-urls.yml`）**：每周一检查上游规则源、图标、加密 DNS 可用性，并调用 Surge 官方在线接口验证 `clients/Surge/Surge.conf`。
