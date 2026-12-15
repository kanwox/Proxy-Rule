<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.png" />
  <img alt="Proxy Rule" src="./docs/assets/banner-light.png" width="880" />
</picture>

<p>多平台代理分流配置与自托管规则仓库。<br />统一上游每日自动更新，直接生成各软件原生格式。</p>

[![Verify](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/verify.yml?branch=main&style=flat-square&label=Verify&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/verify.yml)
[![Sync Rules](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/sync-rules.yml?branch=main&style=flat-square&label=Sync%20Rules&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/sync-rules.yml)
[![Check URLs](https://img.shields.io/github/actions/workflow/status/kanwox/Proxy-Rule/check-urls.yml?branch=main&style=flat-square&label=Check%20URLs&labelColor=334155)](https://github.com/kanwox/Proxy-Rule/actions/workflows/check-urls.yml)
[![MIT License](https://img.shields.io/github/license/kanwox/Proxy-Rule?style=flat-square&label=License&labelColor=334155&color=475569)](./LICENSE)

<p>
  <a href="#核心优势">核心优势</a> ·
  <a href="#快速获取">快速获取</a> ·
  <a href="#独立规则订阅">独立规则订阅</a> ·
  <a href="#仓库结构">仓库结构</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 核心优势

| 特点 | 说明 |
| :--- | :--- |
| **规则自托管** | 双上游每日自动构建至 `rules` 分支，稳定可控 |
| **原生高性能** | 直接编译 6 种客户端原生格式，无需中转解析 |
| **全端一致** | 9 款客户端统一地区测速组与 13 个业务分组 |
| **开箱即用** | 内置加密 DNS 与防回环，填入订阅即可启用 |

---

## 快速获取

默认提供国内访问更稳的 jsdMirror CDN 链接，点击每条链接右上角复制图标即可直接粘贴导入；如需 GitHub 原链，可展开下方原链区或进入对应使用说明。

### 覆写脚本

#### Clash · mihomo 内核（Clash Verge Rev / Clash Party / FlClash） · [使用说明](./clients/Clash/README.md) · [查看源码](./clients/Clash/ClashRule.js)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js
```

#### Concord · 上游 [concord-net/concord](https://github.com/concord-net/concord) · [使用说明](./clients/Concord/README.md) · [查看源码](./clients/Concord/ConcordRule.js)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js
```

### 完整配置

#### Surge · iOS / Mac · [使用说明](./clients/Surge/README.md) · [查看原件](./clients/Surge/Surge.conf)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surge/Surge.conf
```

#### Stash · iOS / macOS / tvOS · [使用说明](./clients/Stash/README.md) · [查看原件](./clients/Stash/Stash.yaml)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml
```

#### Loon · iOS / macOS / tvOS（免外部数据库） · [使用说明](./clients/Loon/README.md) · [查看原件](./clients/Loon/Loon.conf)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Loon/Loon.conf
```

#### Shadowrocket · iOS / macOS / tvOS · [使用说明](./clients/Shadowrocket/README.md) · [查看原件](./clients/Shadowrocket/Shadowrocket.conf)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Shadowrocket/Shadowrocket.conf
```

#### Quantumult X · iOS / macOS / tvOS · [使用说明](./clients/QuantumultX/README.md) · [查看原件](./clients/QuantumultX/QuantumultX.conf)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/QuantumultX/QuantumultX.conf
```

#### Egern · iOS / macOS / tvOS · [使用说明](./clients/Egern/README.md) · [查看原件](./clients/Egern/Egern.yaml)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Egern/Egern.yaml
```

#### Surfboard · Android · [使用说明](./clients/Surfboard/README.md) · [查看原件](./clients/Surfboard/Surfboard.conf)

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf
```

<details>
<summary>展开获取 GitHub 原链（每条独立一键复制）</summary>

#### Clash

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
```

#### Concord

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
```

#### Surge

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
```

#### Stash

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
```

#### Loon

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
```

#### Shadowrocket

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
```

#### Quantumult X

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
```

#### Egern

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
```

#### Surfboard

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

</details>

---

## 独立规则订阅

`rules` 分支每日更新 26 个规则集 × 6 种原生格式，可脱离本仓完整配置单独引用，详见 [规则集目录](./rules/README.md) 与 [自定义补丁](./rules/custom/README.md)。

**CDN 基础前缀（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules
```

**GitHub 原链基础前缀**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules
```

| 格式 | 适用客户端 | 路径结构 |
| :--- | :--- | :--- |
| `mrs` | Clash（mihomo 内核）/ Concord / Stash | `mrs/{domain,ip}/<id>.mrs` |
| `sing-box` | sing-box 1.8+ | `sing-box/{domain,ip}/<id>.srs` |
| `domain-set` | Surge / Surfboard / Shadowrocket 域名集 | `domain-set/<id>.list` |
| `surge` | Loon 与各端 IP 规则集 | `surge/<id>.list` |
| `quantumult-x` | Quantumult X（全量 `opt-parser=false`） | `quantumult-x/<id>.list` |
| `egern` | Egern | `egern/<id>.yaml` |

---

## 仓库结构

```text
clients/   # 9 款客户端的配置文件、覆写脚本与使用说明
rules/     # 上游规则清单与自定义增删补丁
scripts/   # 零外部依赖的规则构建脚本、离线校验与外链巡检
docs/      # 头图资源、工作原理与各客户端支持说明
```

进一步了解：[工作原理](./docs/architecture.md) · [客户端支持说明](./docs/client-capability-matrix.md) · [规则集目录](./rules/README.md)

---

## 常见问题

<details>
<summary>首次启动较慢或提示 403 限流怎么办？</summary>
<br />

首次启用需要联网下载规则集和策略组图标，请在客户端日志里确认全部拉取成功。若遇到 `cdn.jsdmirror.com` 瞬时 `403` 限流，等待片刻重试即可；也可修改 Clash / Concord 脚本顶部的 `CDN_PREFIX`，或在静态配置中将镜像域名替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/...`。

</details>

<details>
<summary>为什么某些地区策略组没有显示或为空？</summary>
<br />

策略组按节点名称自动匹配地区，同时会自动过滤“剩余流量 / 到期时间 / 官网”等提示条目。请确认订阅中确实包含对应地区的有效节点；Clash 与 Concord 默认某地区达到 2 个及以上有效节点时才会建组。

</details>

<details>
<summary>如何在本地检查配置或试跑规则构建？</summary>
<br />

本仓库脚本全部基于 Node.js 内置模块编写，无需安装依赖，在仓库根目录直接运行即可：

```bash
node scripts/verify.mjs
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
node scripts/check-urls.mjs
```

</details>

---

<div align="center">
  <sub>以 <a href="./LICENSE">MIT License</a> 开源 · 上游规则与图标版权归原作者所有 · 不提供任何节点 · 请遵守当地法律法规</sub>
</div>
