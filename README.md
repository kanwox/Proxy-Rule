<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/banner-light.png" />
  <img alt="Proxy Rule" src="./docs/assets/banner-light.png" width="840" />
</picture>

<p>多平台代理分流配置与自托管规则仓库。<br />规则每日自动同步编译为各端原生格式，9 款客户端共享同一套分流体验。</p>

<p>
  <a href="#设计思路">设计思路</a> ·
  <a href="#客户端配置">客户端配置</a> ·
  <a href="#独立规则">独立规则</a> ·
  <a href="#常见问题">常见问题</a>
</p>

</div>

---

## 设计思路

全部规则由本仓每日从固定上游自动同步编译，客户端直接读取原生格式，不再依赖分散的第三方规则链接。跨设备、换软件时，策略分组与分流逻辑始终保持一致。

**分流顺序**

`防回环与局域网直连` → `广告拦截` → `13 个独立业务组` → `中国大陆直连` → `主代理兜底`

**策略分组**

- **基础入口**：`主代理`、`静态`（已自动过滤流量、到期等非节点条目）、`DIRECT`。
- **地区优选**：内置 `HK` · `JP` · `SG` · `TW` · `US` 自动测速；`Clash` 与 `Concord` 按订阅动态建组，至多 23 个地区。
- **业务分组**：
  - **AI**：ChatGPT、Claude、Gemini、Copilot、Cursor、Perplexity、Grok 等
  - **TV**：Netflix、Disney+、HBO Max、Prime Video、Apple TV+
  - **常用服务**：Google、YouTube、Apple、Microsoft、GitHub、Telegram、X、TikTok、Spotify、Steam、PayPal

**底层保障**

- **单源自托管**：锁定 `MetaCubeX` 与 `AWAvenue` 两处上游并叠加本地补丁，每日编译体检后发布至 `rules` 分支；任一规则集条目骤降超 50% 自动中止。
- **原生免转换**：按客户端直出原生格式，不依赖第三方 GeoIP / MMDB 数据库，也无需外置规则解析器。
- **双层去广告**：支持 DNS 拒答的客户端在解析层直接拦截，规则层兜底；广告规则每日更新，其余按周更新。
- **默认安全兼容**：启用加密 DNS 与真实 IP 白名单，默认开启 IPv6，兼容局域网、公共 Wi-Fi 登录与系统对时。

---

## 客户端配置

分为 **覆写脚本** 与 **完整配置** 两类。下方均提供 GitHub 原链，点击代码块右上角即可一键复制；如网络直连受限，可点入对应说明页获取镜像地址。

### 覆写脚本

直接粘贴为客户端的远程覆写或扩展脚本并绑定节点订阅即可生效。

#### Clash

适用于 Clash Verge Rev、Clash Party、FlClash 等 mihomo 内核客户端。脚本自动按节点名称动态生成地区测速组（最高 23 个地区），搭配 Fake-IP 与 `.mrs` 二进制规则实现低占用分流。 → [查看使用说明](./clients/Clash/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
```

#### Concord

专为上游 [concord-net/concord](https://github.com/concord-net/concord) 定制的覆写脚本。保留 23 地区动态建组的同时，默认启用 `smart` 智能选点并自动清理不兼容字段。 → [查看使用说明](./clients/Concord/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
```

### 完整配置

> [!NOTE]
> 以下配置导入前，请先查阅对应使用说明并将订阅占位符替换为你的真实节点订阅。

#### Surge

内置五地区 `smart` 智能选点与策略组分类展示，17 组域名全量采用原生 `DOMAIN-SET` 加速匹配，并通过条件指令在 Surge 5 与 Surge 6 间自动适配 QUIC 策略。 → [查看使用说明](./clients/Surge/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
```

#### Stash

全量接入 `.mrs` 二进制规则集，兼顾加载速度与内存占用；支持在 DNS 解析层直接拒答广告域名，并为手动选择组启用按需测速。 → [查看使用说明](./clients/Stash/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
```

#### Loon

彻底移除外部 GeoIP / MMDB 数据库依赖，中国大陆 IP 与全部业务规则均由本仓统一托管，减少外部单点故障，配置结构清爽稳定。 → [查看使用说明](./clients/Loon/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
```

#### Shadowrocket

针对移动网络环境做了专门调优，域名规则采用原生 `DOMAIN-SET`，配合异构加密 DNS 回退机制，在弱网与切换网络场景下保持稳定响应。 → [查看使用说明](./clients/Shadowrocket/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
```

#### Quantumult X

19 组远程规则全部采用原生格式并关闭规则解析器（`opt-parser=false`），省去外部转换开销，仅在拉取节点订阅时按需调用解析器。 → [查看使用说明](./clients/QuantumultX/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
```

#### Egern

采用 YAML 1.2 锚点精简结构，直接对接本仓原生 YAML 规则集，国内外 DNS 独立分流并隔离本地回环，整体配置易读、易维护。 → [查看使用说明](./clients/Egern/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
```

#### Surfboard

面向 Android 的轻量高速配置，17 组域名均采用纯域名 `DOMAIN-SET`，并单独匹配无解析大陆 IP 规则，在完整分流的同时兼顾流畅度与续航。 → [查看使用说明](./clients/Surfboard/README.md)

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

---

## 独立规则

如果你已有自己的代理配置，也可以直接订阅 `rules` 分支每日发布的 **26 个规则集 × 6 种原生格式**。将下方基础前缀与对应格式路径拼接即可引用：

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules
```

- `mrs` — `mrs/{domain,ip}/<id>.mrs`（Clash / Concord / Stash）
- `sing-box` — `sing-box/{domain,ip}/<id>.srs`（sing-box 1.8+）
- `domain-set` — `domain-set/<id>.list`（Surge / Surfboard / Shadowrocket 纯域名）
- `surge` — `surge/<id>.list`（Loon 与各端 IP 规则，含 `cn-ip-no-resolve.list`）
- `quantumult-x` — `quantumult-x/<id>.list`（Quantumult X 原生格式）
- `egern` — `egern/<id>.yaml`（Egern 原生 YAML）

延伸阅读：[规则集目录](./rules/README.md) · [自定义补丁](./rules/custom/README.md) · [工作原理](./docs/architecture.md) · [客户端支持说明](./docs/client-capability-matrix.md)

---

## 常见问题

<details>
<summary>首次启动较慢或规则拉取失败怎么办？</summary>
<br />

首次启用需要联网下载规则集与策略组图标，请在客户端日志中确认全部拉取完成。若所在网络直连 GitHub 或默认源不稳定，可在对应客户端说明页切换备用镜像，或修改 Clash / Concord 脚本顶部的 `CDN_PREFIX`。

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
