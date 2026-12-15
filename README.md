<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.png" />
  <img alt="Proxy Rule" src="./docs/assets/banner-light.png" width="880" />
</picture>

<p>面向多平台代理客户端的自托管规则集与分流配置仓库。<br />单一可信上游编译，每日自动同步，全端保持一致的分流逻辑与原生性能。</p>

[![Verify](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/verify.yml?branch=main&style=flat-square&label=Verify&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/verify.yml)
[![Sync Rules](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/sync-rules.yml?branch=main&style=flat-square&label=Sync%20Rules&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/sync-rules.yml)
[![Check URLs](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/check-urls.yml?branch=main&style=flat-square&label=Check%20URLs&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/check-urls.yml)
[![MIT License](https://img.shields.io/github/license/kanwox/Proxy-Rule?style=flat-square&label=License&labelColor=334155&color=475569)](./LICENSE)

<p>
  <a href="#核心特性">核心特性</a> ·
  <a href="#客户端接入">客户端接入</a> ·
  <a href="#规则集订阅">规则集订阅</a> ·
  <a href="#仓库结构">仓库结构</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 核心特性

- **单一可信来源**：仅取材 `MetaCubeX/meta-rules-dat` 与 `TG-Twilight/AWAvenue-Ads-Rule` 双上游并叠加 `rules/custom/` 本地补丁；经统一规范化、去重、父后缀剪枝及骤降超 50% 安全熔断后，每日自动发布至独立孤儿分支 `@rules`。
- **按端原生编译**：针对各客户端内核特性原生输出 6 种格式——Clash（mihomo 内核）、Concord 与 Stash 采用二进制 `.mrs`；sing-box 输出 `.srs`；Surge、Surfboard 与 Shadowrocket 纯域名集启用 `DOMAIN-SET`；Quantumult X 全量原生 `opt-parser=false`；Loon 彻底免外部 MMDB 依赖。
- **跨端行为同构**：全 9 端对齐同一套 19 级规则优先级（广告拦截 → 常用平台与 AI → 聚合流媒体 `tv` → 境外代理 → 完整 `cn` 与本仓 `cn-ip` → 兜底），并统一加密 DNS、`real-ip` 白名单与防代理回环机制。

---

## 客户端接入

### 动态覆写脚本

导入脚本后自动识别节点订阅，按地区动态生成测速组（最高 23 个地区）与完整规则体系。

| 客户端 | 内核与格式 | 使用说明 | 配置原件 |
| :--- | :--- | :---: | :---: |
| **Clash** | mihomo 内核 · `mrs` | [使用说明](./clients/Clash/README.md) | [ClashRule.js](./clients/Clash/ClashRule.js) |
| **Concord** | 上游 [`concord-net/concord`](https://github.com/concord-net/concord) · `mrs` | [使用说明](./clients/Concord/README.md) | [ConcordRule.js](./clients/Concord/ConcordRule.js) |

### 完整配置文件

标配 HK / JP / SG / TW / US 测速组与 13 个独立业务组，导入后填入节点订阅即可启用。

| 客户端 | 适用平台 | 规则格式 | 使用说明 | 配置原件 |
| :--- | :--- | :--- | :---: | :---: |
| **Surge** | iOS / Mac | `domain-set` + `surge` | [使用说明](./clients/Surge/README.md) | [Surge.conf](./clients/Surge/Surge.conf) |
| **Stash** | iOS / iPadOS / macOS / tvOS | `mrs` | [使用说明](./clients/Stash/README.md) | [Stash.yaml](./clients/Stash/Stash.yaml) |
| **Loon** | iOS / macOS / tvOS（零 MMDB） | `surge` | [使用说明](./clients/Loon/README.md) | [Loon.conf](./clients/Loon/Loon.conf) |
| **Shadowrocket** | iOS / macOS / tvOS | `domain-set` + `surge` | [使用说明](./clients/Shadowrocket/README.md) | [Shadowrocket.conf](./clients/Shadowrocket/Shadowrocket.conf) |
| **Quantumult X** | iOS / iPadOS / macOS / tvOS | `quantumult-x` | [使用说明](./clients/QuantumultX/README.md) | [QuantumultX.conf](./clients/QuantumultX/QuantumultX.conf) |
| **Egern** | iOS / iPadOS / macOS / tvOS | `egern` | [使用说明](./clients/Egern/README.md) | [Egern.yaml](./clients/Egern/Egern.yaml) |
| **Surfboard** | Android | `domain-set` + `surge` | [使用说明](./clients/Surfboard/README.md) | [Surfboard.conf](./clients/Surfboard/Surfboard.conf) |

<details>
<summary>展开复制 9 端导入链接（jsdMirror CDN / GitHub Raw）</summary>

#### jsdMirror CDN

```text
# 动态覆写脚本
Clash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js
Concord       https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js

# 完整配置文件
Surge         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surge/Surge.conf
Stash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml
Loon          https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Loon/Loon.conf
Shadowrocket  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Shadowrocket/Shadowrocket.conf
Quantumult X  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/QuantumultX/QuantumultX.conf
Egern         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Egern/Egern.yaml
Surfboard     https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf
```

#### GitHub Raw

```text
# 动态覆写脚本
Clash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
Concord       https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js

# 完整配置文件
Surge         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
Stash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
Loon          https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
Shadowrocket  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
Quantumult X  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
Egern         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
Surfboard     https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

</details>

> [!TIP]
> 首次启用需联网拉取 `@rules` 分支的远程规则集，导入前请查阅对应客户端说明填写节点订阅并核对最低版本要求。

---

## 规则集订阅

独立孤儿分支 `@rules` 每日自动构建 **26 个规则集 × 6 种原生格式**（含 22 个原子域名集、聚合流媒体 `tv` 与 3 个 IP 集）。无需使用本仓完整配置也可单独引用任意规则集，完整清单与补丁规范详见 [规则集目录](./rules/README.md) 与 [自定义补丁说明](./rules/custom/README.md)。

```text
BASE = https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules
# 亦可替换为 GitHub Raw：https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules

$BASE/mrs/{domain|ip}/<id>.mrs        # Clash（mihomo 内核）/ Concord / Stash
$BASE/sing-box/{domain|ip}/<id>.srs   # sing-box 1.8+
$BASE/domain-set/<id>.list            # Surge / Surfboard / Shadowrocket 纯域名集
$BASE/surge/<id>.list                 # Loon 与各端 IP 集（含 cn-ip-no-resolve.list）
$BASE/quantumult-x/<id>.list          # Quantumult X（全量原生 opt-parser=false）
$BASE/egern/<id>.yaml                 # Egern 原生 YAML 规则集
```

---

## 仓库结构

```text
clients/            # 9 端客户端配置、覆写脚本与独立说明文档
rules/              # 上游规则清单（manifest.json）与自定义增删补丁
scripts/            # 零外部依赖的规则编译引擎、离线回归校验与外链巡检
docs/               # 头图视觉资产、系统架构说明与客户端能力矩阵
.github/workflows/  # 离线校验、每日规则编译发布与每周外链巡检工作流
```

延伸阅读：[系统架构与编译管线](./docs/architecture.md) · [客户端能力矩阵](./docs/client-capability-matrix.md) · [规则集完整目录](./rules/README.md) · [自定义补丁指南](./rules/custom/README.md)

---

## 常见问题

<details>
<summary><b>首次启动较慢或拉取规则出现 403 限流怎么办？</b></summary>
<br />

首次加载需拉取 `@rules` 分支规则集与策略组图标，请在客户端日志中确认下载完成。若遇到 `cdn.jsdmirror.com` 瞬时 `403` 限流，稍候重试即可；也可修改 Clash / Concord 脚本顶部的 `CDN_PREFIX`，或在静态配置中将镜像前缀替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/...`。

</details>

<details>
<summary><b>为什么部分地区策略组未显示或为空？</b></summary>
<br />

地区策略组按节点名称正则自动归类，并统一排除“流量 / 到期 / 官网 / 群组”等非节点信息条目。请确认订阅中包含对应地区的有效节点；Clash 与 Concord 默认在地区节点数达到 `REGION_MIN_NODES`（默认 `2`）时动态建组。

</details>

<details>
<summary><b>如何在本地执行零依赖校验、试跑规则编译或巡检外链？</b></summary>
<br />

仓库所有工程脚本均为零外部依赖的 Node.js ES Module，可在根目录直接运行：

```bash
# 全量离线回归校验
node scripts/verify.mjs

# 试跑规则构建管线（跳过二进制编译，仅生成并校验文本产物）
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary

# 巡检上游源、镜像一致性与 Surge 官方在线配置校验
node scripts/check-urls.mjs
```

</details>

---

<div align="center">
  <sub>以 <a href="./LICENSE">MIT License</a> 开源 · 上游规则数据与图标版权归各自原作者所有 · 不提供任何网络节点 · 请遵守当地法律法规</sub>
</div>
