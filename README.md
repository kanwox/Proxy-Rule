<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.png" />
  <img alt="Proxy Rule" src="./docs/assets/banner-light.png" width="840" />
</picture>

<p>多平台代理分流配置与自托管规则仓库。<br />规则每日自动同步编译为各端原生格式，9 款客户端共享同一套分流体验。</p>

<p>
  <a href="#设计思路">设计思路</a> ·
  <a href="#覆写脚本">覆写脚本</a> ·
  <a href="#完整配置">完整配置</a> ·
  <a href="#独立规则集">独立规则集</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 设计思路

全部规则由本仓每日从固定上游自动同步编译，客户端直接读取原生格式，不再依赖分散的第三方规则链接。跨设备、换软件时，策略分组与分流逻辑始终保持一致。

### 分流顺序

`防回环与局域网直连` → `广告拦截` → `13 个独立业务组` → `中国大陆直连` → `主代理兜底`

### 策略分组

- **基础入口**：`主代理`、`静态`（已自动过滤流量、到期等非节点条目）、`DIRECT`。
- **地区优选**：内置 `HK` · `JP` · `SG` · `TW` · `US` 自动测速；`Clash` 与 `Concord` 按订阅动态建组，至多 23 个地区。
- **业务分组**：
  - **AI**：ChatGPT、Claude、Gemini、Copilot、Cursor、Perplexity、Grok 等
  - **TV**：Netflix、Disney+、HBO Max、Prime Video、Apple TV+
  - **常用服务**：Google、YouTube、Apple、Microsoft、GitHub、Telegram、X、TikTok、Spotify、Steam、PayPal

### 核心特性

- **单源自托管**：锁定 `MetaCubeX` 与 `AWAvenue` 两处上游并叠加本地补丁，每日编译体检后发布至 `rules` 分支；任一规则集条目骤降超 50% 自动中止。
- **原生格式直出**：按客户端直接编译原生规则格式，无需额外数据库或外置规则解析器。
- **双层去广告**：支持 DNS 拒答的客户端在解析层直接拦截，规则层全程兜底；广告规则每日更新，其余按周更新。
- **默认安全兼容**：启用加密 DNS 与真实 IP 白名单，默认开启 IPv6，兼容局域网、公共 Wi-Fi 登录与系统对时。

---

## 覆写脚本

直接填入客户端的远程覆写或扩展脚本并绑定订阅即可生效，点击客户端名称可查看详细说明与进阶参数。

### [Clash](./clients/Clash/README.md)

适用于 Clash Verge Rev、Clash Party 等 mihomo 内核客户端。脚本按节点名称自动生成各地区测速组，配合原生 `.mrs` 二进制规则集与加密 DNS，绑定订阅即可完成全套分流。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
```

### [Concord](./clients/Concord/README.md)

适用于 FlClash 等 [Concord](https://github.com/concord-net/concord) 内核客户端。自动识别订阅节点并按地区动态建组，默认以 `smart` 策略智能选点，带来平滑稳定的日常分流体验。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
```

---

## 完整配置

> [!NOTE]
> 以下配置中，Shadowrocket 可直接远程导入使用；其余 6 款需先点击对应客户端名称查看说明，并将占位符替换为你的节点订阅链接。

### [Surge](./clients/Surge/README.md)

面向 Surge 的完整分流配置。内置五个常用地区的 `smart` 自动优选与策略组分类展示，域名规则采用原生 `DOMAIN-SET`，在 Surge 5 与 Surge 6 上均可稳定运行。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
```

### [Stash](./clients/Stash/README.md)

面向 Stash 的完整配置。全量使用 `.mrs` 二进制规则集，加载快、占用低，并支持在 DNS 阶段直接拦截广告。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
```

### [Loon](./clients/Loon/README.md)

面向 Loon 的完整配置。国内外域名与 IP 分流均由本仓规则集直接完成，导入即用，无需配置外部 GeoIP 库。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
```

### [Shadowrocket](./clients/Shadowrocket/README.md)

面向 Shadowrocket 的完整配置。采用轻量高效的 `DOMAIN-SET` 域名规则与多路加密 DNS，兼顾日常浏览速度与移动网络切换时的连接稳定性。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
```

### [Quantumult X](./clients/QuantumultX/README.md)

面向 Quantumult X 的完整配置。全部远程规则均为 Quantumult X 原生格式，直接原生加载生效，策略分组清晰，填入订阅后即可使用。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
```

### [Egern](./clients/Egern/README.md)

面向 Egern 的原生 YAML 配置。直接对接本仓专属 YAML 规则集，国内外 DNS 独立分流，结构规整清晰，便于日常使用与按需微调。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
```

### [Surfboard](./clients/Surfboard/README.md)

面向 Android 端 Surfboard 的完整配置。采用纯域名 `DOMAIN-SET` 与独立大陆 IP 规则，分流准确、占用轻量，适合长期后台稳定运行。

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

---

## 独立规则集

如果你自己维护代理配置（或使用 `sing-box` 等其他客户端），可以不必导入上面的完整配置，直接从本仓 `rules` 分支按需订阅单条规则集（涵盖广告拦截、AI、流媒体、常见海外服务及中国大陆分流，共 26 组、每日自动更新）。

例如在 Clash 中单独引用本仓的 AI 分流规则，或在其他客户端按相同结构替换格式与规则名：

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/mrs/domain/ai.mrs
```

全部 26 组规则 ID、6 种原生格式路径及自定义补丁方式，见 [规则集目录](./rules/README.md) 与 [自定义补丁](./rules/custom/README.md)；如需了解仓库架构与各端细节差异，可参阅 [工作原理](./docs/architecture.md) 与 [客户端支持说明](./docs/client-capability-matrix.md)。

---

## 常见问题

<details>
<summary>首次启动较慢或规则拉取失败怎么办？</summary>
<br />

首次启用需要联网下载规则集与策略组图标，请在客户端日志中确认全部拉取完成。若所在网络直连 GitHub 不稳定，可在各客户端说明页获取备用镜像链接，或调整 Clash / Concord 脚本顶部的 `CDN_PREFIX`。

</details>

<details>
<summary>为什么某些地区策略组没有显示或显示为空？</summary>
<br />

策略组按节点名称自动匹配地区，同时会自动排除“剩余流量 / 到期时间 / 官网”等提示条目。请确认订阅中确实包含该地区的有效节点；Clash 与 Concord 默认某地区存在 2 个及以上有效节点时才会自动建组。

</details>

<details>
<summary>如何在本地检查配置或试跑规则构建？</summary>
<br />

仓库内全部脚本仅使用 Node.js 内置模块，无需安装任何 npm 依赖，在仓库根目录直接执行即可：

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
