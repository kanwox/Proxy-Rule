<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.svg" />
  <img alt="Proxy Rule — 单源构建 · 多端同构 · 现代智能分流规则库" src="./docs/assets/banner-light.svg" width="100%" />
</picture>

<br />

[![Verify](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/verify.yml?branch=main&style=flat-square&label=Verify&logo=githubactions&logoColor=white)](https://github.com/kanwox/Proxy-Rule/actions/workflows/verify.yml)
[![Sync Rules](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/sync-rules.yml?branch=main&style=flat-square&label=Sync%20Rules&logo=githubactions&logoColor=white)](https://github.com/kanwox/Proxy-Rule/actions/workflows/sync-rules.yml)
[![Check URLs](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/check-urls.yml?branch=main&style=flat-square&label=Check%20URLs&logo=githubactions&logoColor=white)](https://github.com/kanwox/Proxy-Rule/actions/workflows/check-urls.yml)
[![Clients](https://img.shields.io/badge/Clients-9-4F46E5?style=flat-square)](#-客户端导入)
[![Formats](https://img.shields.io/badge/Formats-6-0284C7?style=flat-square)](#-规则集独立订阅)
[![License](https://img.shields.io/github/license/kanwox/Proxy-Rule?style=flat-square&color=10B981&label=MIT)](./LICENSE)

<p>
  <a href="#-客户端导入"><b>客户端导入</b></a> ·
  <a href="#-架构与分流流水线"><b>架构与流水线</b></a> ·
  <a href="#-规则集独立订阅"><b>规则集订阅</b></a> ·
  <a href="./docs/client-capability-matrix.md"><b>能力矩阵</b></a> ·
  <a href="./docs/architecture.md"><b>系统架构</b></a> ·
  <a href="./docs/migration-v2.md"><b>V2 迁移指南</b></a> ·
  <a href="./CHANGELOG.md"><b>更新日志</b></a>
</p>

</div>

---

## 📥 客户端导入

9 端配置均指向本仓每日自动构建的独立 `rules` 分支，彻底消除多方第三方规则源漂移与口径不一致。

| 客户端 | 适用平台 | 规则格式 | 使用说明 | 配置原件 |
| :--- | :--- | :--- | :---: | :---: |
| **Clash** | Windows / macOS / Linux / Android（mihomo 内核） | `mrs/{domain,ip}` | [文档](./clients/clash/README.md) | [clash.js](./clients/clash/clash.js) |
| **Concord** | 多平台（上游 [`concord-net/concord`](https://github.com/concord-net/concord)） | `mrs/{domain,ip}` | [文档](./clients/concord/README.md) | [concord.js](./clients/concord/concord.js) |
| **Egern** | iOS / iPadOS / macOS / tvOS | `egern/*.yaml` | [文档](./clients/egern/README.md) | [egern.yaml](./clients/egern/egern.yaml) |
| **Loon** | iOS / macOS / tvOS（零 MMDB 依赖） | `surge/*.list` | [文档](./clients/loon/README.md) | [loon.conf](./clients/loon/loon.conf) |
| **Quantumult X** | iOS / iPadOS / macOS / tvOS | `quantumult-x/*.list` | [文档](./clients/quantumult-x/README.md) | [quantumult-x.conf](./clients/quantumult-x/quantumult-x.conf) |
| **Shadowrocket** | iOS / macOS / tvOS | `domain-set` + `surge` | [文档](./clients/shadowrocket/README.md) | [shadowrocket.conf](./clients/shadowrocket/shadowrocket.conf) |
| **Stash** | iOS / iPadOS / macOS / tvOS | `mrs/{domain,ip}` | [文档](./clients/stash/README.md) | [stash.yaml](./clients/stash/stash.yaml) |
| **Surfboard** | Android | `domain-set` + `surge` | [文档](./clients/surfboard/README.md) | [surfboard.conf](./clients/surfboard/surfboard.conf) |
| **Surge** | iOS / Mac | `domain-set` + `surge` | [文档](./clients/surge/README.md) | [surge.conf](./clients/surge/surge.conf) |

<details>
<summary><b>📋 一键复制完整镜像链接（CDN / GitHub Raw）</b></summary>

#### jsdMirror 镜像链接（国内网络推荐）

```text
Clash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/clash/clash.js
Concord       https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/concord/concord.js
Egern         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/egern/egern.yaml
Loon          https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/loon/loon.conf
Quantumult X  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/quantumult-x/quantumult-x.conf
Shadowrocket  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/shadowrocket/shadowrocket.conf
Stash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/stash/stash.yaml
Surfboard     https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/surfboard/surfboard.conf
Surge         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/surge/surge.conf
```

#### GitHub Raw 直链

```text
Clash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/clash/clash.js
Concord       https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/concord/concord.js
Egern         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/egern/egern.yaml
Loon          https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/loon/loon.conf
Quantumult X  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/quantumult-x/quantumult-x.conf
Shadowrocket  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/shadowrocket/shadowrocket.conf
Stash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/stash/stash.yaml
Surfboard     https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/surfboard/surfboard.conf
Surge         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/surge/surge.conf
```

</details>

> [!TIP]
> 首次加载需联网拉取 `rules` 分支的远程规则集，导入前请先阅读对应客户端文档填写节点订阅并核对最低版本要求。若从 V1 升级，请先查阅 [V2 迁移指南](./docs/migration-v2.md) 更新导入链接。

---

## 🧭 架构与分流流水线

### 单源多格式构建链路

本仓采用**单一上游 → 统一中间表示（IR）→ 多格式编译 + 熔断校验 → 独立 `rules` 分支**架构，每日 `UTC 02:00` 自动同步并发布 26 个规则集的 6 种原生格式产物：

```mermaid
flowchart LR
  subgraph SRC["双上游与本仓补丁"]
    U1["MetaCubeX/meta-rules-dat (geosite / geoip)"]
    U2["TG-Twilight/AWAvenue-Ads-Rule (广告过滤)"]
    U3["rules/custom/ (extra 增补 · exclude 白名单)"]
  end

  subgraph PIPE["编译与安全熔断"]
    IR["统一 IR 解析与规范化 (去重 · 排序 · 父后缀剪枝)"]
    CMP["多格式编译器 (26 规则集 · 含聚合 tv)"]
    VAL["语法 / 魔数 / 骤降超 50% 熔断校验"]
  end

  subgraph OUT["独立 rules 分支产物 (6 种格式)"]
    F1["mrs/{domain,ip}/*.mrs"]
    F2["domain-set/*.list"]
    F3["surge/*.list (+ cn-ip-no-resolve)"]
    F4["quantumult-x/*.list"]
    F5["egern/*.yaml"]
    F6["sing-box/{domain,ip}/*.srs"]
  end

  U1 --> IR
  U2 --> IR
  U3 --> IR
  IR --> CMP --> VAL
  VAL --> F1
  VAL --> F2
  VAL --> F3
  VAL --> F4
  VAL --> F5
  VAL --> F6
```

### 核心分流流水线

全 9 端保持同构的规则优先级与 19 条核心远程规则顺序，兼顾防回环、低延迟直连与精准应用分流：

```mermaid
flowchart LR
  IN["入站请求"] --> LOOP["防代理回环"]
  LOOP --> LAN["局域网 / 私网直连"]
  LAN --> ADS["广告拦截 (ads · 24h)"]
  ADS --> NAS["Synology / NTP 直连"]
  NAS --> APP["核心应用分流 (AI 优先于 GitHub · 聚合 TV)"]
  APP --> PROXY["海外常用服务 (proxy)"]
  PROXY --> CN["大陆直连 (完整 cn + 本仓 cn-ip)"]
  CN --> FINAL["兜底策略 (主代理)"]
```

### 策略组层级与核心设计

```text
主代理
├─ 地区测速组 (静态配置标配 HK / JP / SG / TW / US，Clash / Concord 按订阅动态建组，最高 23 个地区组；默认隐藏，Loon 与 Quantumult X 不支持隐藏)
├─ 静态 (有效节点平铺，便捷手动选点)
└─ DIRECT / 直连 (直连)

13 大独立业务组 (可任意指定主代理 / 地区组 / 直连 / 具体节点)
├─ 常用平台：Google · Apple · Microsoft · GitHub · Telegram · X · YouTube · TikTok · Spotify · Steam · PayPal
├─ 人工智能：AI (ChatGPT · Claude · Gemini · Copilot · Cursor · Perplexity · Grok 等，全 9 端统一且优先于 GitHub)
└─ 流媒体聚合：TV (Netflix · Disney+ · HBO / Max · Prime Video · Apple TV+，全 9 端统一由聚合规则集 tv 驱动)
```

- **全端同构自托管规则**：全部 9 端统一使用本仓 `rules` 分支的完整 `cn` 域名集与本仓 `cn-ip`（Loon 彻底取消外部 MMDB 依赖；Surfboard 使用带 `no-resolve` 的 `cn-ip-no-resolve.list` 防解析阻塞）；流媒体合并为单条聚合规则集 `tv`（同时保留 5 个原子规则集供独立订阅）；原有手写 Synology 与 Apple TV+ 内联规则已全部收编至托管规则集。
- **按端发挥原生匹配性能**：Clash / Concord / Stash 使用二进制 `.mrs`；Surge / Surfboard / Shadowrocket 的 17 个域名规则集全部使用原生纯域名 `DOMAIN-SET`；Quantumult X 全部 19 条远程规则集原生输出 `HOST` / `HOST-SUFFIX` / `IP-CIDR` / `IP6-CIDR` 并统一设 `opt-parser=false`（免解析器开销，且严格不含回环段与 `no-resolve`）；Egern 全部使用原生 `egern/*.yaml`。
- **分层广告防护**：广告规则源自 [`TG-Twilight/AWAvenue-Ads-Rule`](https://github.com/TG-Twilight/AWAvenue-Ads-Rule) 并结合本仓 `rules/custom/exclude/ads.txt` 剔除误杀（支持周期的客户端统一 `86400` 秒每日更新）。Clash、Concord、Stash（`rcode://name_error`）、Egern、Loon 与 Quantumult X 均支持 DNS 层拒绝；各端同步保留规则层拦截，Surge 开启 `pre-matching` 预匹配，Stash 默认 `REJECT-DROP,no-track`。
- **真实 IP 白名单与系统 DNS 定向**：全 9 端统一覆盖局域网（含 `.home`）、NTP 对时、STUN 探测、Captive Portal / NCSI、Steam LANCache、运营商一键登录及主机游戏联机域名，并将局域网与 Portal / LANCache 定向至系统 DNS。`real-ip` 仅跳过 Fake-IP 返回真实 IP，不等同于直连策略（例如 `msftconnecttest.com` 仍按规则归入 `Microsoft` 组）。
- **IPv6 默认开启**：各端默认启用 IPv6（Clash / Concord 尊重订阅显式 `ipv6: false`；Quantumult X 省略 `no-ipv6` 默认启用；Stash 自动解析 AAAA，Tunnel IPv6 在客户端界面开关控制），纯 IPv4 环境可按需关闭。

> [!NOTE]
> 各客户端最低版本门槛、DoH3 / DoQ、QUIC 治理、防回环、`no-resolve` 与 `real-ip` 语义差异详见 [客户端能力矩阵](./docs/client-capability-matrix.md)；完整构建原理见 [系统架构说明](./docs/architecture.md)。

---

## 📦 规则集独立订阅

即使不使用本仓完整客户端配置，也可直接订阅 `rules` 分支产出的 **26 个规则集 × 6 种原生格式**（含 22 个原子域名集、1 个聚合流媒体 `tv` 与 3 个 IP 集 `private-ip` / `telegram-ip` / `cn-ip`，外加 `surge/cn-ip-no-resolve.list`）：

| 格式目录 | 适用客户端 / 内核 | 订阅路径模板（jsdMirror CDN） |
| :--- | :--- | :--- |
| `mrs/{domain,ip}/` | Clash（mihomo 内核）、Concord、Stash | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/mrs/<domain\|ip>/<id>.mrs` |
| `domain-set/` | Surge、Surfboard、Shadowrocket（纯域名集） | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/domain-set/<id>.list` |
| `surge/` | Surge（IP 集）、Loon、Surfboard（IP 集）、Shadowrocket（IP 集） | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/surge/<id>.list` |
| `quantumult-x/` | Quantumult X（全量 `opt-parser=false`） | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/quantumult-x/<id>.list` |
| `egern/` | Egern（原生 YAML 规则集） | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/egern/<id>.yaml` |
| `sing-box/{domain,ip}/` | sing-box 1.8+（`.srs` 二进制规则集） | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/sing-box/<domain\|ip>/<id>.srs` |

完整 26 个规则集清单、文件索引与更新策略见 [规则集目录](./rules/README.md)；增补或剔除规则的补丁规范见 [自定义补丁说明](./rules/custom/README.md)。

---

## ❓ 常见问题

<details>
<summary><b>Q: 为什么首次启动较慢或拉取规则时提示 403？</b></summary>
<br />

**A:** 首次启动需联网拉取 `rules` 分支的远程规则集与策略组图标，请在客户端日志中确认下载完成。若短时并发请求遇到 `cdn.jsdmirror.com` 瞬时 `403` 限流，等待片刻重试即可；亦可按需修改 Clash / Concord 脚本顶部的 `CDN_PREFIX`，或在静态配置中将镜像前缀替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/...` 直链。

</details>

<details>
<summary><b>Q: 为什么个别地区策略组没有显示或为空？</b></summary>
<br />

**A:** 策略组按节点名称正则自动归类，并统一过滤包含“流量 / 到期 / 官网 / 群组”等非节点信息条目。请确认订阅中包含对应地区的有效节点；Clash / Concord 默认当某地区节点数达到 `REGION_MIN_NODES`（默认 `2`）时才动态建组。

</details>

<details>
<summary><b>Q: 如何本地校验配置、测试规则构建或巡检外链？</b></summary>
<br />

**A:** 本仓全部工程脚本均采用零外部依赖的 Node.js ES Module，可在仓库根目录直接运行：

```bash
# 1. 全量离线校验（编码 / 语法 / 9 端一致性 / 规则管线单测 / 运行时回归）
node scripts/verify.mjs

# 2. 本地试跑规则编译管线（跳过 mihomo / sing-box 二进制，仅生成并校验文本格式）
node scripts/rules/sync.mjs --skip-binary

# 3. 巡检上游规则源、图标、加密 DNS 与 Surge 官方在线配置校验
node scripts/check-urls.mjs
```

</details>

<details>
<summary><b>Q: 从 V1 升级到 V2 需要修改哪些内容？</b></summary>
<br />

**A:** V2 将 9 端配置统一整理至 `clients/<client>/` 目录并切换至本仓 `rules` 分支规则集。旧版路径已废弃，请参考 [V2 迁移指南](./docs/migration-v2.md) 中的路径映射表更新客户端导入链接与覆写引用。

</details>

---

<div align="center">
  <sub>本仓库配置、脚本与文档以 <a href="./LICENSE">MIT License</a> 开源 · 上游规则数据与图标版权归各自原作者所有 · 仅供网络路由研究与技术交流 · 不提供任何网络节点 · 请遵守当地法律法规</sub>
</div>
