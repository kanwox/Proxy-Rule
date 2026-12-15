<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.png" />
  <img alt="Proxy Rule" src="./docs/assets/banner-light.png" width="880" />
</picture>

<p>单源构建 · 多端同构的现代代理分流规则库</p>

[![Verify](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/verify.yml?branch=main&style=flat-square&label=Verify&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/verify.yml)
[![Sync Rules](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/sync-rules.yml?branch=main&style=flat-square&label=Sync%20Rules&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/sync-rules.yml)
[![Check URLs](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/check-urls.yml?branch=main&style=flat-square&label=Check%20URLs&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/check-urls.yml)
[![MIT License](https://img.shields.io/github/license/kanwox/Proxy-Rule?style=flat-square&label=License&labelColor=334155&color=475569)](./LICENSE)

<p>
  <a href="#快速导入">快速导入</a> ·
  <a href="#独立规则订阅">独立规则订阅</a> ·
  <a href="#架构说明">架构说明</a> ·
  <a href="./docs/client-capability-matrix.md">能力矩阵</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 快速导入

| 客户端 | 适用平台 | 规则格式 | 文档 | 配置原件 |
| :--- | :--- | :--- | :---: | :---: |
| **Clash** | Windows / macOS / Linux / Android（mihomo 内核） | `mrs` | [使用说明](./clients/Clash/README.md) | [ClashRule.js](./clients/Clash/ClashRule.js) |
| **Concord** | 多平台（上游 [`concord-net/concord`](https://github.com/concord-net/concord)） | `mrs` | [使用说明](./clients/Concord/README.md) | [ConcordRule.js](./clients/Concord/ConcordRule.js) |
| **Egern** | iOS / iPadOS / macOS / tvOS | `egern` | [使用说明](./clients/Egern/README.md) | [Egern.yaml](./clients/Egern/Egern.yaml) |
| **Loon** | iOS / macOS / tvOS（零 MMDB 依赖） | `surge` | [使用说明](./clients/Loon/README.md) | [Loon.conf](./clients/Loon/Loon.conf) |
| **Quantumult X** | iOS / iPadOS / macOS / tvOS | `quantumult-x` | [使用说明](./clients/QuantumultX/README.md) | [QuantumultX.conf](./clients/QuantumultX/QuantumultX.conf) |
| **Shadowrocket** | iOS / macOS / tvOS | `domain-set` + `surge` | [使用说明](./clients/Shadowrocket/README.md) | [Shadowrocket.conf](./clients/Shadowrocket/Shadowrocket.conf) |
| **Stash** | iOS / iPadOS / macOS / tvOS | `mrs` | [使用说明](./clients/Stash/README.md) | [Stash.yaml](./clients/Stash/Stash.yaml) |
| **Surfboard** | Android | `domain-set` + `surge` | [使用说明](./clients/Surfboard/README.md) | [Surfboard.conf](./clients/Surfboard/Surfboard.conf) |
| **Surge** | iOS / Mac | `domain-set` + `surge` | [使用说明](./clients/Surge/README.md) | [Surge.conf](./clients/Surge/Surge.conf) |

<details>
<summary>展开复制 9 端 CDN / GitHub Raw 导入链接</summary>

#### jsdMirror CDN

```text
Clash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js
Concord       https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js
Egern         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Egern/Egern.yaml
Loon          https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Loon/Loon.conf
Quantumult X  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/QuantumultX/QuantumultX.conf
Shadowrocket  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Shadowrocket/Shadowrocket.conf
Stash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml
Surfboard     https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf
Surge         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surge/Surge.conf
```

#### GitHub Raw

```text
Clash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
Concord       https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
Egern         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
Loon          https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
Quantumult X  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
Shadowrocket  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
Stash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
Surfboard     https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
Surge         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
```

</details>

> [!TIP]
> 首次启用需联网拉取 `@rules` 分支的远程规则集，导入前请查阅对应客户端说明填写节点订阅并核对最低版本要求。

---

## 独立规则订阅

编译产物每日自动推送至独立孤儿分支 `@rules`，提供 **26 个规则集 × 6 种原生格式**（含 22 个原子域名集、聚合流媒体 `tv` 及 3 个 IP 集）。完整索引见 [规则集目录](./rules/README.md)，增补或剔除规则见 [自定义补丁说明](./rules/custom/README.md)。

| 格式目录 | 适用客户端 / 内核 | CDN 订阅路径模板 |
| :--- | :--- | :--- |
| `mrs` | Clash（mihomo 内核）、Concord、Stash | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/mrs/<domain\|ip>/<id>.mrs` |
| `sing-box` | sing-box 1.8+ | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/sing-box/<domain\|ip>/<id>.srs` |
| `surge` | Loon、Surge / Surfboard / Shadowrocket IP 集 | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/surge/<id>.list` |
| `domain-set` | Surge、Surfboard、Shadowrocket 纯域名集 | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/domain-set/<id>.list` |
| `quantumult-x` | Quantumult X（全量 `opt-parser=false`） | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/quantumult-x/<id>.list` |
| `egern` | Egern | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/egern/<id>.yaml` |

---

## 架构说明

```text
MetaCubeX + AWAvenue + rules/custom/ ─▶ 统一 IR 规范化 ─▶ 6 格式编译 & 熔断校验 ─▶ @rules 分支 ─▶ 9 端同构分流
```

| 维度 | 设计摘要 |
| :--- | :--- |
| **规则同源** | 统一以 `MetaCubeX/meta-rules-dat` 与 `TG-Twilight/AWAvenue-Ads-Rule` 为双上游，叠加 `rules/custom/` 补丁，经去重与父后缀覆盖剪枝后单源多端编译，并内置骤降超 50% 安全熔断 |
| **同构分流** | 全 9 端对齐 19 条远程规则顺序：`ads` → `synology` → `[NTP]` → 常用平台 → `ai`（优先于 `github`）→ 聚合 `tv` → `proxy` → 完整 `cn` + 本仓 `cn-ip` → `兜底` |
| **原生性能** | Clash / Concord / Stash 采用二进制 `.mrs`；Surge / Surfboard / Shadowrocket 域名集全用 `DOMAIN-SET`；Quantumult X 全部 `opt-parser=false`；Loon 彻底免外部 MMDB |
| **DNS 与防回环** | 全端配置加密 DNS、统一 `real-ip` 白名单（仅返回真实 IP，不改变分流策略）、局域网 / Portal 系统 DNS 定向、防代理回环与按端适配的 QUIC 治理 |
| **策略组体系** | 静态配置标配 HK / JP / SG / TW / US 地区测速组，Clash 与 Concord 支持按订阅动态建组（最高 23 地区）；内置 13 个独立业务组并统一过滤非节点信息条目 |

完整构建管线与安全设计见 [系统架构](./docs/architecture.md)，各端最低版本、DoH3 / DoQ、QUIC 与 `no-resolve` 语义差异见 [客户端能力矩阵](./docs/client-capability-matrix.md)。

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
<summary><b>如何在本地校验配置、试跑规则编译或巡检外链？</b></summary>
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
