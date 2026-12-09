<div align="center">

<img src="https://cdn.jsdmirror.com/gh/Koolson/Qure@master/IconSet/Color/GitHub.png" width="72" alt="Logo" />

# Proxy Rule

**高效运行 · 稳定使用 · 智能分流**

一套面向现代代理客户端的高性能分流规则库

[![Clash](https://img.shields.io/badge/Clash-5B8DEF?logo=github&logoColor=white)](./Clash/)
[![Concord](https://img.shields.io/badge/Concord-CE422B?logo=github&logoColor=white)](./Concord/)
[![Egern](https://img.shields.io/badge/Egern-0EA5E9?logo=apple&logoColor=white)](./Egern/)
[![Loon](https://img.shields.io/badge/Loon-4B7BEC?logo=apple&logoColor=white)](./Loon/)
[![Quantumult X](https://img.shields.io/badge/Quantumult%20X-7C3AED?logo=apple&logoColor=white)](./QuantumultX/)
[![Shadowrocket](https://img.shields.io/badge/Shadowrocket-FF6B35?logo=apple&logoColor=white)](./Shadowrocket/)
[![Stash](https://img.shields.io/badge/Stash-10B981?logo=apple&logoColor=white)](./Stash/)
[![Surfboard](https://img.shields.io/badge/Surfboard-F59E0B?logo=android&logoColor=white)](./Surfboard/)
[![Surge](https://img.shields.io/badge/Surge-111827?logo=apple&logoColor=white)](./Surge/)
[![Ruleset](https://img.shields.io/badge/Ruleset-MRS%20%2F%20LIST-8B5CF6)](#-核心架构)

</div>

---

## 📥 导入链接

<div align="center">

| 客户端 | 直达链接 | 镜像链接 |
| :---: | :---: | :---: |
| **Clash / Mihomo** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Clash/Clash_rule.js) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Clash/Clash_rule.js` |
| **Concord** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Concord/Concord_rule.js) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Concord/Concord_rule.js` |
| **Egern** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Egern/Egern.yaml) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Egern/Egern.yaml` |
| **Loon** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Loon/Loon.conf) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Loon/Loon.conf` |
| **Quantumult X** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/QuantumultX/QuantumultX.conf) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/QuantumultX/QuantumultX.conf` |
| **Shadowrocket** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Shadowrocket/Shadowrocket.conf) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Shadowrocket/Shadowrocket.conf` |
| **Stash** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Stash/Stash.yaml) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Stash/Stash.yaml` |
| **Surfboard** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Surfboard/Surfboard.conf) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surfboard/Surfboard.conf` |
| **Surge** | [查看原件](https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Surge/Surge.conf) | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surge/Surge.conf` |

</div>

> 💡 提示：首次使用需联网拉取远程规则集；导入前请参阅对应客户端说明配置订阅。

---

## 🧩 核心架构

各端配置保持统一的分流策略与交互设计，静态配置标配 **HK / JP / SG / TW / US** 常用地区测速组，Clash / Concord 脚本支持按订阅节点动态建组（最高 23 个地区组）：

```text
主代理
├─ 地区测速组 (静态配置标配 HK / JP / SG / TW / US，Clash / Concord 按订阅动态建组，最高 23 个地区组；默认隐藏，Loon 与 Quantumult X 不支持隐藏)
├─ 静态 (有效节点平铺，便捷手动选点)
└─ DIRECT / 直连 (直连)

13 大独立业务组 (可任意指定主代理 / 地区组 / 直连 / 具体节点)
├─ 常用平台：Google · Apple · Microsoft · GitHub · Telegram · X · YouTube · TikTok · Spotify · Steam · PayPal
├─ 人工智能：AI (ChatGPT · Claude · Gemini · Copilot · Cursor · Perplexity · Grok 等，全 9 端统一)
└─ 流媒体聚合：TV (Netflix · Disney+ · HBO / Max · Prime Video · Apple TV+)

分流流水线
防止代理回环 ➜ 局域网/私网 ➜ 广告拦截 ➜ NAS/NTP对时直连 ➜ 核心应用分流（全端统一 AI ➜ GitHub） ➜ 海外常用服务 ➜ 大陆域名/IP直连 ➜ 兜底组 (主代理)
（注：Loon [Rule] 与 Quantumult X [filter_local] 本地规则均先于远程规则匹配：Loon [Rule] 含回环防护、内联局域网、NTP 对时、Synology 与 Apple TV+；Quantumult X [filter_local] 含内联局域网后缀、对时域名列表、Synology、Apple TV+ 与剔除回环段的私网 CIDR，[filter_remote] 去广告启用 opt-parser=true 且末尾使用内置 FILTER_REGION 直连大陆 IP，回环由 excluded_routes 与 circumvent-*-answer 隔离）
```

- **真实 IP 白名单与系统 DNS 定向**：全 9 端统一覆盖局域网（含 `.home`）、网络对时 (NTP)、STUN 探测、系统连通性测试（Captive Portal / NCSI）、Steam LANCache、运营商一键登录及游戏联机等域名，避免 Fake-IP 带来连通性异常；同时通过 `[Host]` / `nameserver-policy` / `dns.forward` / `[dns]` 将局域网与 Portal / LANCache 域名定向至系统 DNS。注意 `real-ip` 仅跳过 Fake-IP 返回真实 IP，不等同于直连策略——最终路由仍由规则决定（例如 `msftconnecttest.com` 按规则走 `Microsoft` 组）。
- **分层广告防护**：全 9 端广告规则已统一采用 [`AWAvenue-Ads-Rule`](https://github.com/TG-Twilight/AWAvenue-Ads-Rule)（支持更新周期的客户端统一缩短为 `86400` 秒每日更新）。Mihomo、Concord、Stash（自 iOS/tvOS 3.6+ / macOS 4.3+ 起通过 `rcode://name_error` 拒答）、Egern、Loon 与 Quantumult X（启用 `opt-parser=true` 兼容转换）支持 DNS 层拒绝；各端均保留规则层拦截，Surge 开启 `pre-matching` 预匹配，Surfboard 采用纯域名 `DOMAIN-SET`，Stash 默认 `REJECT-DROP,no-track`（可选 `pre-matching` 需 iOS/tvOS/macOS 5.0+）。
- **远程规则托管与纯净上游**：全 9 端业务分流顺序统一为 `AI -> GitHub`；6 端非 MRS 配置的 `AI`（[`KuGouGo/Rules`](https://github.com/KuGouGo/Rules)，对齐 `v2fly` `category-ai-!cn`）与 `TikTok`（[`Centralmatrix3/Matrix-io`](https://github.com/Centralmatrix3/Matrix-io)，避免国内字节系域名误杀）已切换为纯净上游；Surfboard 将广告、海外代理与大陆域名三大高频规则集升级为纯域名 `DOMAIN-SET`（`AWAvenue` + `Loyalsoldier/surge-rules`）；6 端静态配置内联精简的 Synology（20 域名）与 Apple TV+（8 域名）规则，与 Clash / Concord / Stash 的 MetaCubeX（v2fly）geosite 保持完全一致。
- **IPv6 默认开启**：各端默认启用 IPv6（Clash / Concord 尊重订阅显式 `ipv6: false`；Quantumult X 通过省略 `no-ipv6` 默认启用；Stash 自动按网络解析 AAAA，Tunnel IPv6 在客户端界面开关控制），纯 IPv4 环境如遇异常可按需关闭。
- **能力差异与本地校验**：9 客户端版本门槛、DNS 去广告、DoH3/DoQ、QUIC 治理、GeoIP/LAN、规则集限制与防回环/`no-resolve` 语义详见 [客户端能力矩阵](./docs/client-capability-matrix.md)；修改配置后可运行 `node scripts/verify.mjs` 执行零依赖本地回归校验，或运行 `node scripts/check-urls.mjs` 巡检远程规则集与镜像一致性。

---

## ❓ 常见问题

<details>
<summary><b>Q: 为什么首次启动较慢或部分海外网站打不开？</b></summary>
<br>

**A:** 首次加载需联网拉取远程规则集（`.mrs` / `.list` / `.yaml`）与图标，请在客户端日志中确认下载是否成功。若短时并发拉取遇到 `cdn.jsdmirror.com` 瞬时 `403` 限流，等待片刻分批重试即可，或按需在 Clash / Concord 脚本顶部修改 `CDN_PREFIX`（静态配置将镜像前缀替换为 `https://raw.githubusercontent.com/...` 直链）。
</details>

<details>
<summary><b>Q: 为什么个别地区策略组没有显示或不可用？</b></summary>
<br>

**A:** 策略组根据节点名称正则自动归类，请确认订阅中是否包含对应地区的有效节点。各端默认过滤了包含“流量/到期/官网”等非节点信息条目。
</details>

---

<div align="center">
<sub>本仓库配置与脚本以 MIT 许可证开源（见 LICENSE） · 引用的远程规则集与图标版权归各自上游项目所有 · 仅供网络路由测试与技术交流 · 不提供任何网络节点 · 请遵守当地法律法规</sub>
</div>
