[← 返回主页](../README.md) · [客户端能力矩阵](./client-capability-matrix.md) · [规则集目录](../rules/README.md) · [V2 迁移指南](./migration-v2.md)

# 系统架构说明

本文档说明 Proxy-Rule V2 的整体工程设计，包括双分支发布模型、单一上游规则编译管线、多端配置同构原则以及零依赖自动化校验体系。

## 1. 设计原则

- **单一真相源（Single Source of Truth）**：所有业务域名与 IP 规则统一源自两个高可信上游仓库（`MetaCubeX/meta-rules-dat` 与 `TG-Twilight/AWAvenue-Ads-Rule`）及本仓 `rules/custom/` 补丁，不再混用多个风格各异的第三方转译规则源。
- **多端同构（Cross-Client Parity）**：9 个客户端（Clash、Concord、Egern、Loon、Quantumult X、Shadowrocket、Stash、Surfboard、Surge）共享一致的策略组架构、19 条远程规则匹配顺序、DNS 防泄漏边界、Real-IP 白名单与防回环语义。
- **产物与源码隔离**：编译生成的二进制与文本规则集全部推送至独立的单提交孤儿分支 `rules`，不污染 `main` 分支的 Git 历史与体积。
- **零外部依赖与离线确定性校验**：规则编译脚本与全量回归测试均使用纯 Node.js 内置模块（ES Module）编写，`verify.yml` 在 PR / push 阶段 100% 离线运行，无网络波动导致的假失败。

## 2. 仓库拓扑与双分支模型

```text
Proxy-Rule (main 分支 — 源码、配置、文档与 CI)
├── clients/                     # 9 端客户端配置 / 脚本与独立文档
│   ├── clash/                   # clash.js + README.md
│   ├── concord/                 # concord.js + README.md
│   ├── egern/                   # egern.yaml + README.md
│   ├── loon/                    # loon.conf + README.md
│   ├── quantumult-x/            # quantumult-x.conf + README.md
│   ├── shadowrocket/            # shadowrocket.conf + README.md
│   ├── stash/                   # stash.yaml + README.md
│   ├── surfboard/               # surfboard.conf + README.md
│   └── surge/                   # surge.conf + README.md
├── rules/                       # 规则构建清单与自定义补丁
│   ├── manifest.json            # 双上游与 26 个规则集的声明式清单
│   ├── README.md                # 规则集独立订阅索引
│   └── custom/                  # extra 增补与 exclude 白名单补丁
├── scripts/
│   ├── rules/                   # parsers / compilers / validate / sync
│   ├── verify/                  # 静态配置、文档、运行时与规则管线单测
│   ├── verify.mjs               # 离线校验总入口
│   └── check-urls.mjs           # 外链存活性与 Surge 官方在线校验
├── docs/                        # 视觉资产、系统架构、能力矩阵与迁移指南
└── .github/                     # 3 条工作流、Dependabot 与 Issue 表单模板

Proxy-Rule (rules 孤儿分支 — 每日自动构建产物)
├── mrs/{domain,ip}/*.mrs        # mihomo / Concord / Stash 二进制规则集
├── domain-set/*.list            # Surge / Surfboard / Shadowrocket 纯域名集
├── surge/*.list                 # Surge/Loon/Surfboard/Shadowrocket 规则集 (+ cn-ip-no-resolve.list)
├── quantumult-x/*.list          # Quantumult X 原生 HOST/IP 规则集 (全量 opt-parser=false)
├── egern/*.yaml                 # Egern 原生 YAML 规则集
├── sing-box/{domain,ip}/*.srs   # sing-box 1.8+ 二进制规则集
├── metadata.json                # 各规则集条目数、哈希与上次基线快照
└── README.md                    # 自动生成的产物状态总览
```

## 3. 单源多格式规则构建管线

规则引擎位于 `scripts/rules/`，以声明式清单 `rules/manifest.json` 驱动，完整数据流如下：

```mermaid
flowchart TD
  M["rules/manifest.json (双上游与 26 规则集定义)"] --> FETCH["1. 拉取上游源 (MetaCubeX / AWAvenue)"]
  PATCH["rules/custom/{extra,exclude}/*.txt"] --> PARSE
  FETCH --> PARSE["2. parsers.mjs 解析为统一 IR {domains, domainSuffixes, ipv4, ipv6}"]
  PARSE --> NORM["3. mergeIR / applyExcludePatch / normalizeIR (去重 · 排序 · 父后缀覆盖剪枝)"]
  NORM --> COMPOSE["4. 聚合规则集合成 (tv = netflix + disney + primevideo + apple-tvplus + hbo)"]
  COMPOSE --> COMP["5. compilers.mjs 编译 6 种目标格式"]
  COMP --> VAL["6. validate.mjs 语法 / 魔数 / 安全熔断校验"]
  VAL --> PUB["7. 对比差异并单提交孤儿推送至 rules 分支"]
```

### 关键工程保障

1. **统一 IR 与父后缀覆盖剪枝（`scripts/rules/parsers.mjs`）**
   - 将 MetaCubeX `+.domain` / 裸域名、AWAvenue `.domain` / 裸域名、IPv4/IPv6 CIDR 与本仓补丁统一归一化为标准 IR 对象 `{ domains, domainSuffixes, ipv4, ipv6 }`。
   - 执行白名单剔除（`applyExcludePatch`）、字典序去重排序，以及父后缀覆盖剪枝（例如已存在 `example.com` 后缀时自动剪除冗余子域 `a.example.com`），显著缩减各端规则体积并避免冗余匹配。
2. **多格式原生编译（`scripts/rules/compilers.mjs`）**
   - `mrs/{domain,ip}`：输出 mihomo 文本源并调用官方 `mihomo convert-ruleset` 编译为 Zstd 压缩 `.mrs`。
   - `sing-box/{domain,ip}`：输出无空数组的 `version: 2` JSON 并调用官方 `sing-box rule-set compile` 编译为 `.srs`。
   - `domain-set`：面向 Surge / Surfboard / Shadowrocket 输出纯域名列表（`.suffix` 与精确域名）。
   - `surge`：面向 Loon 与各端 IP 集输出标准 `DOMAIN` / `DOMAIN-SUFFIX` / `IP-CIDR` / `IP-CIDR6`，并为 Surfboard 额外编译带条目级 `no-resolve` 的 `cn-ip-no-resolve.list`。
   - `quantumult-x`：原生输出 `HOST` / `HOST-SUFFIX` / `IP-CIDR` / `IP6-CIDR`，**严格禁止输出 `no-resolve`**，并在清单层将 `private-ip` 排除在 QX 产物之外以杜绝回环风险。
   - `egern`：输出原生 `domain_set` / `domain_suffix_set` / `ip_cidr_set` / `ip_cidr6_set` YAML，按清单声明自动写入 `no_resolve: true`。
3. **编译校验与安全熔断（`scripts/rules/validate.mjs`）**
   - 校验每个规则集达到最小条目阈值（`minCount`）且所有行符合对应格式语法。
   - 对 `quantumult-x` 产物强制扫描并阻断任何 `no-resolve` 关键字与回环段（`127.0.0.0/8`、`0.0.0.0/8`、`::1/128` 等）。
   - 二进制产物校验魔数：`.mrs` 校验 Zstd 魔数 `28 b5 2f fd`，`.srs` 校验 `53 52 53`。
   - **骤降熔断（Safety Gate）**：与 `rules` 分支上次发布的 `metadata.json` 比对，任意规则集条目数骤降超过 50% 时立即中止发布，防止上游故障或空文件污染客户端。

## 4. 26 个规则集全景

| 分类 | 数量 | 规则集标识 | 上游来源 | 输出格式 |
| :--- | :---: | :--- | :--- | :--- |
| 原子域名（业务与分流） | 21 | `private`、`synology`、`youtube`、`twitter`、`tiktok`、`telegram`、`spotify`、`ai`、`github`、`steam`、`paypal`、`netflix`、`disney`、`primevideo`、`apple-tvplus`、`hbo`、`google`、`apple`、`microsoft`、`proxy`、`cn` | `MetaCubeX/meta-rules-dat@meta`（`geosite/*`）+ `rules/custom/` | 全 6 种格式 |
| 原子域名（广告拦截） | 1 | `ads` | `TG-Twilight/AWAvenue-Ads-Rule@main` + `rules/custom/exclude/ads.txt` | 全 6 种格式 |
| 聚合域名 | 1 | `tv`（由 `netflix` / `disney` / `primevideo` / `apple-tvplus` / `hbo` 合成） | 合成自上述 5 个原子规则集 | 全 6 种格式 |
| 原子 IP | 3 | `private-ip`（`noResolve: true`）、`telegram-ip`（`noResolve: true`）、`cn-ip`（`noResolve: false`，另出 `surge/cn-ip-no-resolve.list`） | `MetaCubeX/meta-rules-dat@meta`（`geoip/*`） | `mrs`、`surge`、`egern`、`sing-box`（`telegram-ip` 与 `cn-ip` 另含 `quantumult-x`，`private-ip` 严禁含 `quantumult-x`） |

## 5. 多端配置同构原则

1. **统一规则顺序（19 条核心远程规则集）**：
   `ads`（24h 更新）→ `synology` → `[NTP]` → `youtube` → `twitter` → `tiktok` → `telegram` → `telegram-ip` → `spotify` → `ai`（严格早于 `github`）→ `github` → `steam` → `paypal` → `tv` → `google` → `apple` → `microsoft` → `proxy` → `cn` → `cn-ip` → `FINAL / default`。
2. **统一节点过滤与地区正则**：9 端使用同源的 `excludeFilter`（剔除流量、到期、官网、群组等非节点信息）以及高度对齐的 `HK / JP / SG / TW / US` 地区匹配正则（Clash 与 Concord 进一步支持最高 23 个地区动态建组），由 `scripts/verify/docs-and-workflows.mjs` 做全量正反例矩阵回归测试。
3. **跨端安全基线对齐**：全 9 端统一覆写 Real-IP 白名单、Portal / LANCache 系统 DNS 定向、`.home` 直连以及按客户端能力定制的防回环与 QUIC 治理策略，详见 [客户端能力矩阵](./client-capability-matrix.md)。

## 6. 自动化工作流与供应链安全

仓库配置 3 条分工明确的 GitHub Actions 工作流，所有第三方 Action 均采用 **40 位完整 Commit SHA 钉死**，配合 `persist-credentials: false`、最小 `permissions` 与 `.github/dependabot.yml`（含 `cooldown` 冷静期）：

| 工作流 | 触发方式 | 核心职责 |
| :--- | :--- | :--- |
| [`.github/workflows/verify.yml`](../.github/workflows/verify.yml) | `push`（`main`）、`pull_request`、手动触发 | 100% 离线运行 `node scripts/verify.mjs`：编码/LF、YAML/SVG 结构、9 端静态规则与策略图环检测、正则一致性、Clash/Concord 运行时回归与规则管线单测 |
| [`.github/workflows/sync-rules.yml`](../.github/workflows/sync-rules.yml) | 每日 `UTC 02:00`、手动触发 | 下载官方 Linux amd64 `mihomo` 与 `sing-box`，执行 `scripts/rules/sync.mjs` 全量编译与熔断校验，有实质变更时单提交孤儿推送至 `rules` 分支 |
| [`.github/workflows/check-urls.yml`](../.github/workflows/check-urls.yml) | 每周一 `UTC 03:00`、手动触发 | 运行 `node scripts/check-urls.mjs`：巡检上游规则源、本仓 `rules` 分支产物、图标、加密 DNS 连通性与 Surge 官方在线配置校验 API |
