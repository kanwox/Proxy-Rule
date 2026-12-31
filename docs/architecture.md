[← 返回首页](../README.md) · [客户端支持说明](./client-capability-matrix.md) · [规则集目录](../rules/README.md)

# 工作原理

本仓库将客户端配置、构建脚本与编译后的规则文件分分支维护，由 GitHub Actions 每日拉取上游、清洗编译、校验并发布，确保 9 款客户端共享同一套规则。

## 仓库与分支划分

```text
main 分支（配置、脚本与文档）
├── clients/
│   ├── Clash/{ClashRule.js,ClashRule.yaml}
│   ├── Concord/{ConcordRule.js,ConcordRule.yaml}
│   ├── Surge/Surge.conf
│   ├── Stash/Stash.yaml
│   ├── Loon/Loon.conf
│   ├── Shadowrocket/Shadowrocket.conf
│   ├── QuantumultX/QuantumultX.conf
│   ├── Egern/Egern.yaml
│   └── Surfboard/Surfboard.conf
├── rules/
│   ├── manifest.json                # 29 个规则集的来源与格式清单
│   └── custom/                      # 本地增补（extra）与白名单排除（exclude）
├── scripts/
│   ├── ci/                          # CI 二进制下载与校验（fetch-release-bin.mjs）
│   ├── rules/                       # 解析、编译、校验与同步脚本
│   ├── verify/                      # 静态配置、脚本运行时与规则管线校验模块
│   ├── build-yaml.mjs               # Clash / Concord 配置格式同步与一致性校验
│   ├── verify.mjs                   # 离线全量校验入口
│   └── check-urls.mjs               # 外链与 Surge 官方校验入口
└── docs/                            # 工作原理与客户端支持说明

rules 分支（每日自动发布的编译产物）
├── mrs/{domain,ip}/*.mrs            # Clash（mihomo 内核）/ Concord / Stash
├── sing-box/{domain,ip}/*.srs       # sing-box 1.10+
├── domain-set/*.list                # Surge / Surfboard / Shadowrocket 纯域名集
├── surge/*.list                     # Loon 与各端 IP 规则（含 cn-ip-no-resolve.list）
├── quantumult-x/*.list              # Quantumult X 原生规则（全量 opt-parser=false）
├── egern/*.yaml                     # Egern 原生 YAML 规则
├── metadata.json                    # 当次发布的条目统计与指纹
└── README.md                        # 分支说明与产物目录
```

## 规则构建流程

```mermaid
flowchart LR
  SRC["MetaCubeX + 秋风广告规则 + rules/custom/"] --> PARSE["清洗去重与合并"]
  PARSE --> BUILD["编译 6 种原生格式"]
  BUILD --> CHECK["格式 / 魔数 / 骤降熔断校验"]
  CHECK --> PUB["发布至 rules 分支"]
```

- **清单驱动（`rules/manifest.json`）**：声明 2 个上游来源与全部 29 个规则集，指定 `private-ip` 在 Quantumult X 格式中通过 CIDR 差集剔除回环与未指定网段、`cn-ip` 额外为 Surfboard 生成带 `no-resolve` 的版本。
- **清洗与补丁（`scripts/rules/parsers.mjs`）**：统一解析域名与 IP 网段，合并 `rules/custom/extra/` 增补条目、剔除 `rules/custom/exclude/` 白名单条目，去重排序并剪除被父后缀覆盖的子域名。
- **多格式编译（`scripts/rules/compilers.mjs`）**：基于同一份清洗结果输出 6 种客户端原生格式，并调用官方 `mihomo` 与 `sing-box` 二进制工具生成 `.mrs` 与 `.srs`。
- **发布前校验（`scripts/rules/validate.mjs`）**：检查每份产物的条目下限、语法与 `.mrs` / `.srs` 文件魔数，拦截 Quantumult X 中的回环段与 `no-resolve`；与上次发布统计对比，若出现规则集意外消失、单集条数骤降超过 50% 或高基数（≥50）暴增超过 3 倍，立即中止发布。

## 规则集构成

| 分类 | 数量 | 包含规则集 | 说明 |
| :--- | :---: | :--- | :--- |
| 业务域名 | 24 | `private`、`synology`、`games-download-cn`、`apple-cn`、`microsoft-cn`、`ai`、`github`、`google`、`apple`、`microsoft`、`youtube`、`twitter`、`tiktok`、`telegram`、`spotify`、`steam`、`paypal`、`netflix`、`disney`、`primevideo`、`apple-tvplus`、`hbo`、`proxy`、`cn` | 源自 MetaCubeX，输出全 6 种格式 |
| 广告域名 | 1 | `ads` | 源自秋风广告规则，叠加白名单补丁 |
| 聚合流媒体 | 1 | `tv` | 合并 5 个流媒体规则集 |
| IP 网段 | 3 | `private-ip`、`telegram-ip`、`cn-ip` | `private-ip` 对 QX 输出无回环版；`cn-ip` 另出无解析版 |

## 自动化与离线检查

仓库内所有脚本仅使用 Node.js 内置模块，零第三方 npm 依赖；GitHub Actions 均锁定完整 Commit SHA 并声明最小权限：

- **离线回归与内核校验（`.github/workflows/verify.yml`）**：每次提交与 PR 自动运行 `node scripts/verify.mjs`，离线验证编码格式、9 端配置规则顺序、策略组引用、正则一致性、Clash / Concord 双格式一致性、脚本运行时逻辑与规则编译单测；并行拉取官方 `mihomo` 与 `concord` 二进制对 Clash / Concord 完整配置及覆写脚本输出执行真实内核校验。
- **每日规则发布（`.github/workflows/sync-rules.yml`）**：每日 `UTC 02:17` 自动拉取编译并执行校验，仅在规则内容发生变化时以单次提交更新 `rules` 分支，避免无变动提交。
- **每周外链巡检（`.github/workflows/check-urls.yml`）**：每周一 `UTC 03:23` 检查上游规则源、图标、加密 DNS 可用性，并调用 Surge 官方在线接口验证 `clients/Surge/Surge.conf`。

## 本地校验与规则试跑命令

仓库脚本仅依赖 Node.js 内置模块，无需安装第三方 npm 依赖：

```bash
node scripts/verify.mjs
node scripts/build-yaml.mjs --check
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
node scripts/check-urls.mjs
```
