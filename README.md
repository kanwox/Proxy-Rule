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
  <a href="#选择客户端">选择客户端</a> ·
  <a href="#独立规则订阅">独立规则订阅</a> ·
  <a href="#仓库说明">仓库说明</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 为什么用这套配置

- **规则全自托管**：只取材 MetaCubeX 与秋风广告规则两个上游，每天自动清理、校验并发布到独立 `rules` 分支，不再受第三方规则失效或内容漂移影响。
- **原生格式不折腾**：同一份规则直接输出 6 种客户端原生格式——二进制 `.mrs` / `.srs`、纯域名 `DOMAIN-SET`、Quantumult X 免解析器直读、Loon 免外部 GeoIP 数据库。
- **全端分流习惯一致**：9 款客户端使用统一的地区测速组、13 个常用业务分组与相同的分流顺序，在手机与电脑之间切换无需重新适应。

---

## 选择客户端

### 覆写脚本

导入脚本后自动识别节点订阅，按地区动态生成测速组与完整分流规则。

- **Clash**（mihomo 内核，适合 Clash Verge Rev / Clash Party / FlClash）— [获取脚本](./clients/Clash/ClashRule.js) · [使用说明](./clients/Clash/README.md)
- **Concord**（上游 [`concord-net/concord`](https://github.com/concord-net/concord)）— [获取脚本](./clients/Concord/ConcordRule.js) · [使用说明](./clients/Concord/README.md)

### 完整配置

开箱即用，标配 HK / JP / SG / TW / US 地区组与 13 个业务组，导入后填入节点订阅即可。

- **Surge**（iOS / Mac）— [配置文件](./clients/Surge/Surge.conf) · [使用说明](./clients/Surge/README.md)
- **Stash**（iOS / macOS / tvOS）— [配置文件](./clients/Stash/Stash.yaml) · [使用说明](./clients/Stash/README.md)
- **Loon**（iOS / macOS / tvOS，免外部数据库）— [配置文件](./clients/Loon/Loon.conf) · [使用说明](./clients/Loon/README.md)
- **Shadowrocket**（iOS / macOS / tvOS）— [配置文件](./clients/Shadowrocket/Shadowrocket.conf) · [使用说明](./clients/Shadowrocket/README.md)
- **Quantumult X**（iOS / macOS / tvOS）— [配置文件](./clients/QuantumultX/QuantumultX.conf) · [使用说明](./clients/QuantumultX/README.md)
- **Egern**（iOS / macOS / tvOS）— [配置文件](./clients/Egern/Egern.yaml) · [使用说明](./clients/Egern/README.md)
- **Surfboard**（Android）— [配置文件](./clients/Surfboard/Surfboard.conf) · [使用说明](./clients/Surfboard/README.md)

<details>
<summary>展开复制所有直链（CDN 镜像 / GitHub 原链）</summary>

```text
# jsdMirror CDN（国内网络推荐）
Clash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js
Concord       https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js
Surge         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surge/Surge.conf
Stash         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml
Loon          https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Loon/Loon.conf
Shadowrocket  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Shadowrocket/Shadowrocket.conf
Quantumult X  https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/QuantumultX/QuantumultX.conf
Egern         https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Egern/Egern.yaml
Surfboard     https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf

# GitHub 原链
Clash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
Concord       https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
Surge         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
Stash         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
Loon          https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
Shadowrocket  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
Quantumult X  https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
Egern         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
Surfboard     https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

</details>

---

## 独立规则订阅

编译产物每天自动更新至 `rules` 分支，共包含 26 个规则集与 6 种格式。即使不使用本仓库的完整配置，也可以按下面路径单独引用，完整列表见 [规则集目录](./rules/README.md) 与 [自定义补丁](./rules/custom/README.md)。

```text
BASE = https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules
# 亦可替换为 GitHub 原链：https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules

$BASE/mrs/{domain|ip}/<id>.mrs        # Clash（mihomo 内核）/ Concord / Stash
$BASE/sing-box/{domain|ip}/<id>.srs   # sing-box 1.8+
$BASE/domain-set/<id>.list            # Surge / Surfboard / Shadowrocket 纯域名集
$BASE/surge/<id>.list                 # Loon 与各端 IP 规则（含 cn-ip-no-resolve.list）
$BASE/quantumult-x/<id>.list          # Quantumult X（全量 opt-parser=false）
$BASE/egern/<id>.yaml                 # Egern 原生 YAML 规则集
```

---

## 仓库说明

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
node scripts/verify.mjs                                             # 全量离线检查
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary    # 试跑规则构建（仅文本格式）
node scripts/check-urls.mjs                                         # 巡检外链与 Surge 在线校验
```

</details>

---

<div align="center">
  <sub>以 <a href="./LICENSE">MIT License</a> 开源 · 上游规则与图标版权归原作者所有 · 不提供任何节点 · 请遵守当地法律法规</sub>
</div>
