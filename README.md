<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.png" />
  <img alt="Proxy Rule" src="./docs/assets/banner-light.png" width="840" />
</picture>

<p><strong>统一架构的多平台代理配置与自托管规则仓库</strong><br />单源每日编译 6 种原生格式，为 9 款主流客户端提供一致、稳定、开箱即用的分流体验。</p>

[![Verify](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/verify.yml?branch=main&style=flat-square&label=Verify&labelColor=1e293b)](https://github.com/kanwox/Proxy-Rule/actions/workflows/verify.yml)
[![Sync Rules](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/sync-rules.yml?branch=main&style=flat-square&label=Sync%20Rules&labelColor=1e293b)](https://github.com/kanwox/Proxy-Rule/actions/workflows/sync-rules.yml)
[![Check URLs](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/check-urls.yml?branch=main&style=flat-square&label=Check%20URLs&labelColor=1e293b)](https://github.com/kanwox/Proxy-Rule/actions/workflows/check-urls.yml)
[![Clients](https://img.shields.io/badge/Clients-9-334155?style=flat-square&labelColor=1e293b)](#客户端配置)
[![Rulesets](https://img.shields.io/badge/Rulesets-26%20%C3%97%206-334155?style=flat-square&labelColor=1e293b)](#独立规则订阅)
[![License](https://img.shields.io/github/license/kanwox/Proxy-Rule?style=flat-square&label=License&labelColor=1e293b&color=475569)](./LICENSE)

<p>
  <a href="#项目概览">项目概览</a> ·
  <a href="#客户端配置">客户端配置</a> ·
  <a href="#分流架构与策略">分流架构与策略</a> ·
  <a href="#独立规则订阅">独立规则订阅</a> ·
  <a href="#仓库与文档">仓库与文档</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 项目概览

不同平台的代理客户端常依赖分散的第三方规则源，容易遇到格式不统一、策略组割裂、外链失效与解析开销高等问题。**Proxy Rule** 将规则构建与客户端配置整合在同一套工程体系内，实现从上游同步到多端落地的全链路可控：

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <strong>单源自托管，每日自动构建</strong><br />
      仅锁定 <code>MetaCubeX</code> 与 <code>AWAvenue</code> 两处稳定上游，叠加本地增删补丁，由 GitHub Actions 每日编译体检并发布至独立的 <code>rules</code> 分支。
    </td>
    <td width="50%" valign="top">
      <strong>6 种原生格式，免转换损耗</strong><br />
      同源直接生成 <code>.mrs</code>、<code>.srs</code>、<code>DOMAIN-SET</code>、<code>surge</code>、<code>quantumult-x</code> 与 <code>egern</code> 原生文件，客户端免二次解析、加载更快。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>9 端策略统一，切换零成本</strong><br />
      全平台共享一致的地区优选组与 13 个独立业务组，涵盖 AI、国际流媒体与常用海外服务，跨设备切换客户端无需重新适应。
    </td>
    <td width="50%" valign="top">
      <strong>安全默认配置，开箱即用</strong><br />
      内置加密 DNS、真实 IP 白名单、防回环保护与 DNS+规则双层去广告，默认启用 IPv6，不破坏局域网访问与系统对时。
    </td>
  </tr>
</table>

---

## 客户端配置

按客户端类型分为 **JS 覆写脚本** 与 **完整配置文件**，下方均直接提供国内访问更稳的 CDN 镜像与 GitHub 原链（桌面端可直接右键复制链接，移动端或需要一键复制纯 URL 可展开下方快捷复制区）。

| 客户端 | 适用平台 | 类型与原生格式 | 导入链接 | 文档 |
| :--- | :--- | :--- | :--- | :---: |
| **Clash** | Win / macOS / Linux / Android | JS 覆写 · `.mrs` | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js) | [使用说明](./clients/Clash/README.md) |
| **Concord** | Win / macOS / Linux / Android | JS 覆写 · `.mrs` | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js) | [使用说明](./clients/Concord/README.md) |
| **Surge** | iOS / macOS | 完整配置 · `DOMAIN-SET` | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surge/Surge.conf) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf) | [使用说明](./clients/Surge/README.md) |
| **Stash** | iOS / macOS / tvOS | 完整配置 · `.mrs` | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml) | [使用说明](./clients/Stash/README.md) |
| **Loon** | iOS / macOS / tvOS | 完整配置 · 免 MMDB | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Loon/Loon.conf) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf) | [使用说明](./clients/Loon/README.md) |
| **Shadowrocket** | iOS / macOS / tvOS | 完整配置 · `DOMAIN-SET` | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Shadowrocket/Shadowrocket.conf) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf) | [使用说明](./clients/Shadowrocket/README.md) |
| **Quantumult X** | iOS / macOS / tvOS | 完整配置 · 原生免解析 | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/QuantumultX/QuantumultX.conf) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf) | [使用说明](./clients/QuantumultX/README.md) |
| **Egern** | iOS / iPadOS / macOS / tvOS | 完整配置 · 原生 YAML | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Egern/Egern.yaml) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml) | [使用说明](./clients/Egern/README.md) |
| **Surfboard** | Android | 完整配置 · `DOMAIN-SET` | [CDN 镜像](https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf) · [GitHub](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf) | [使用说明](./clients/Surfboard/README.md) |

> [!TIP]
> **接入方式**：**Clash / Concord** 在客户端「覆写 / 扩展脚本」中直接粘贴远程链接并绑定节点订阅即可；其余 **7 款完整配置** 请先打开对应「使用说明」，按指引填入你的节点订阅链接后再导入启用。

<details>
<summary>展开一键复制纯链接（每条独立代码块，点击右上角即可直接复制）</summary>

#### CDN 镜像（国内推荐）

**Clash**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js
```

**Concord**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js
```

**Surge**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surge/Surge.conf
```

**Stash**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml
```

**Loon**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Loon/Loon.conf
```

**Shadowrocket**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Shadowrocket/Shadowrocket.conf
```

**Quantumult X**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/QuantumultX/QuantumultX.conf
```

**Egern**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Egern/Egern.yaml
```

**Surfboard**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf
```

#### GitHub 原链

**Clash**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
```

**Concord**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
```

**Surge**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
```

**Stash**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
```

**Loon**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
```

**Shadowrocket**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
```

**Quantumult X**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
```

**Egern**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
```

**Surfboard**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

</details>

---

## 分流架构与策略

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/architecture-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/architecture-light.png" />
  <img alt="Proxy Rule 架构与分流流程" src="./docs/assets/architecture-light.png" width="880" />
</picture>

</div>

### 策略组体系

全部 9 款客户端采用统一的策略层级与节点过滤规则，自动排除“剩余流量 / 到期时间 / 官网公告”等无效条目：

| 策略层级 | 分组构成 | 行为说明 |
| :--- | :--- | :--- |
| **核心路由** | `主代理` · `静态` · `DIRECT` | 全局代理入口、清洗后的全量手动选点池、本地直连出口 |
| **地区优选** | `HK` · `JP` · `SG` · `TW` · `US` *(脚本最高 23 地区)* | 静态配置标配 5 地区自动优选；Clash / Concord 按订阅节点动态建组 |
| **13 业务组** | **AI** *(ChatGPT / Claude / Gemini / Copilot / Cursor / Grok 等)*<br />**TV** *(Netflix / Disney+ / HBO Max / Prime Video / Apple TV+)*<br />**常用服务**：`Google` · `YouTube` · `Apple` · `Microsoft` · `GitHub` · `Telegram` · `X` · `TikTok` · `Spotify` · `Steam` · `PayPal` | 每个业务组均可独立指定主代理、任意地区组、直连或具体节点；全端统一 `AI → GitHub` 匹配优先级 |

### 核心工程设计

- **真实 IP 白名单与系统 DNS 定向**：全端统一覆盖局域网（含 `.home`）、NTP 对时、STUN、Captive Portal 连通性检测、Steam LANCache 与运营商一键登录等域名，避免 Fake-IP 引起内网访问或公共 Wi-Fi 登录异常。
- **双层去广告防护**：基于 `AWAvenue-Ads-Rule` 并叠加本地防误杀白名单，支持 DNS 拒答的客户端优先在解析层直接拦截，规则层全程兜底；广告规则按天更新，其余规则按周更新。
- **全端免外部数据库**：中国大陆 IP 分流统一使用本仓每日自建的 `cn-ip` 规则集，不再依赖第三方 GeoIP / MMDB 数据库，更新节奏与准确性完全可控。
- **默认双栈与防泄漏 DNS**：全端默认启用 IPv6（覆写脚本尊重订阅中的显式关闭），优先使用 DoH / DoH3 加密解析并严格分离国内外 DNS 查询；各端版本门槛与细节差异详见 [客户端支持说明](./docs/client-capability-matrix.md)。

---

## 独立规则订阅

如果你已有自己的代理配置，也可以直接引用本仓库 `rules` 分支每日自动发布的 **26 个规则集 × 6 种原生格式**，完整规则清单与条目说明请见 [规则集目录](./rules/README.md) 与 [自定义补丁说明](./rules/custom/README.md)。

| 格式 | 适用客户端 | 路径模板 |
| :--- | :--- | :--- |
| `mrs` | Clash（mihomo 内核）/ Concord / Stash | `mrs/{domain,ip}/<id>.mrs` |
| `sing-box` | sing-box 1.8+ | `sing-box/{domain,ip}/<id>.srs` |
| `domain-set` | Surge / Surfboard / Shadowrocket 纯域名规则 | `domain-set/<id>.list` |
| `surge` | Loon 与各端 IP 规则集（含 `cn-ip-no-resolve.list`） | `surge/<id>.list` |
| `quantumult-x` | Quantumult X（原生格式，全量 `opt-parser=false`） | `quantumult-x/<id>.list` |
| `egern` | Egern 原生 YAML 规则集 | `egern/<id>.yaml` |

<details>
<summary>展开复制规则集基础前缀（CDN 镜像 / GitHub 原链）</summary>

**CDN 镜像前缀（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules
```

**GitHub 原链前缀**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules
```

</details>

---

## 仓库与文档

| 路径 / 文档 | 说明 |
| :--- | :--- |
| [`clients/`](./clients) | 9 款客户端的覆写脚本、完整配置与独立使用指南 |
| [`rules/README.md`](./rules/README.md) | 26 个规则集分类目录、上游来源与体检机制说明 |
| [`rules/custom/README.md`](./rules/custom/README.md) | 本地增补规则（`extra`）与广告防误杀白名单（`exclude`）维护指南 |
| [`docs/architecture.md`](./docs/architecture.md) | 仓库分支划分、自动编译流水线与熔断校验工作原理 |
| [`docs/client-capability-matrix.md`](./docs/client-capability-matrix.md) | 9 款客户端版本门槛、DNS、QUIC 与规则能力详细对照 |
| [`scripts/`](./scripts) | 零第三方依赖的规则构建、离线回归校验与外链巡检脚本 |

---

## 常见问题

<details>
<summary>首次启动较慢或日志提示 403 限流怎么办？</summary>
<br />

首次启用需要联网下载规则集与策略组图标，请在客户端日志中确认全部拉取成功。若短时并发刷新触发 `cdn.jsdmirror.com` 瞬时 `403` 限流，等待片刻重试即可；也可在 Clash / Concord 脚本顶部修改 `CDN_PREFIX`，或在静态配置中将镜像前缀替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/...`。

</details>

<details>
<summary>为什么某些地区策略组没有显示或显示为空？</summary>
<br />

策略组按节点名称自动归类地区，并会自动过滤“剩余流量 / 到期时间 / 官网”等提示条目。请先确认你的订阅中包含对应地区的有效节点；Clash 与 Concord 默认某地区存在 2 个及以上有效节点时才会自动创建该地区组。

</details>

<details>
<summary>如何在本地运行配置检查或试跑规则构建？</summary>
<br />

仓库内全部脚本均基于 Node.js 内置模块编写，无需安装 npm 依赖，在根目录直接执行即可：

```bash
node scripts/verify.mjs
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
node scripts/check-urls.mjs
```

</details>

---

<div align="center">
  <sub>以 <a href="./LICENSE">MIT License</a> 开源 · 上游规则与图标版权归原作者所有 · 仅供网络路由测试与技术交流 · 不提供任何节点 · 请遵守当地法律法规</sub>
</div>
