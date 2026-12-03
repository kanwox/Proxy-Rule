# Surfboard

适用于 Surfboard 客户端（Android，需 `mobile-2.36.0+` 以支持 `encrypted-dns-server`（DoH3 / DoQ / DoT）、`update-interval` 自动更新及 VLESS / REALITY / XHTTP）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Surfboard/Surfboard.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surfboard/Surfboard.conf` |

</div>

---

## 📖 使用方法

1. 打开 [Surfboard.conf](./Surfboard.conf)。
2. 找到 `[Proxy Group]` 下的 `静态` 策略组，将 `policy-path="订阅链接填写处"` 替换为真实订阅：
   ```ini
   静态 = select, policy-path="你的真实订阅链接", update-interval=86400, ...
   ```
3. 导入 Surfboard 客户端并启用。

---

## ✨ 核心特性

- **地区测速**：内置 5 大地区测速组（HK / JP / SG / TW / US），通过正则自动匹配节点并使用 HTTP 204 测速。
- **业务分流与去广告**：对齐 13 大独立业务组；去广告迁移至轻量活跃的 `AWAvenue-Ads-Rule`；国内 IP 使用原生 `GEOIP,CN,DIRECT,no-resolve` 替代超长外部 IP 列表（规避 Surfboard `FINAL` 不支持 `dns-failed` 导致的解析中断与 DNS 泄漏，同时显著降低内存占用）；内联局域网/私网与组播/广播直连规则（IP 规则带 `no-resolve`，与 `[General]` `skip-proxy` 双重保障内网直连）以及 Synology 与 Apple TV+ 规则。
- **现代加密 DNS 与 QUIC 治理**：采用 IP 直连 DoH3（`h3://223.5.5.5/dns-query`）+ IP 直连 DoH（`https://223.5.5.5/dns-query`、`https://1.12.12.12/dns-query`）并行兜底，配合 `[Host]` 局域网系统解析与运营商一键登录 / 常用服务 `always-real-ip` 白名单；通过 `PROTOCOL,QUIC` 阻断 YouTube（`googlevideo.com`）及代理兜底 QUIC 流量，不误伤国内直连 QUIC。
- **规则集兼容性说明**：部分业务分流规则集复用自 `Repcz/Tool@X` 的 Surge 规则集，其中包含的 `IP-ASN`（如 Telegram / TikTok）、`URL-REGEX`（如 AI）及 macOS / Windows 桌面端 `PROCESS-NAME` 规则在 Surfboard（Android）中会被静默忽略，不影响配置加载与常规域名分流。
