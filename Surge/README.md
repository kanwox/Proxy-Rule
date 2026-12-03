# Surge

适用于 Surge 客户端（iOS 5.14.6+ / Mac 5.10.3+；Mac 端图标展示需 6.5.0+）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Surge/Surge.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surge/Surge.conf` |

</div>

---

## 📖 使用方法

1. 打开 [Surge.conf](./Surge.conf)。
2. 将 `[Proxy Group]` 中 `静态` 策略组的 `policy-path="订阅链接填写处"` 替换为真实订阅：
   ```ini
   静态 = select, policy-path="你的真实订阅链接", update-interval=86400, ...
   ```
3. 导入 Surge 客户端并启用。
4. **Surge iOS 无订阅授权降级**：`HK` / `JP` / `SG` / `TW` / `US` 五个地区组使用 `smart` 策略；Surge Mac 5+ 免费可用，**Surge iOS 需有效订阅授权**。无有效订阅的买断用户可将这五个地区组的 `smart` 替换为 `url-test`：
   ```ini
   HK = url-test, include-other-group="静态", policy-regex-filter=(?i)^.*(香港|九龙|九龍|🇭🇰|(^|[^A-Za-z0-9])HKG?([^A-Za-z]|$)|Hong[ -]?Kong|Kowloon|Tsuen[ -]?Wan).*$, url=http://www.gstatic.com/generate_204, interval=300, tolerance=50, hidden=true
   ```

---

## ✨ 核心特性

- **Smart 智能选点**：五大地区组采用 `smart` 策略，结合连接延迟与历史记忆自动优选节点（iOS 需有效订阅授权，未订阅可按上方示例降级为 `url-test`）。
- **现代加密 DNS 与内网直连**：采用 IP 直连 DoH3（`h3://223.5.5.5/dns-query`）+ IP 直连 DoH（`https://223.5.5.5/dns-query`、`https://1.12.12.12/dns-query`）并行兜底，并补充 IPv6 引导 DNS、运营商一键登录与常用服务 `always-real-ip` 白名单；配合 `hijack-dns = *:53`、`exclude-simple-hostnames = true`（让不含点号的单标签内网主机名绕过代理直连）及 `[Host]` `server:system`（负责 `*.lan` / `*.home.arpa` / `*.home` 局域网系统解析），避免引导依赖、硬编码 DNS 绕过与内网访问异常。
- **深度匹配、去广告与 QUIC 治理**：内置 `SYSTEM` / `LAN` 规则集；去广告采用轻量活跃的 `AWAvenue-Ads-Rule`（`REJECT` + `pre-matching` + `extended-matching`，配合 `show-error-page-for-reject = false` 实现秒拒且无超时卡顿，并依赖 Surge 内置同域名 30 秒 50 次自动升级 `REJECT-DROP` 防重试风暴）；通过 `block-quic = all-proxy`（iOS 5.14.6+ / Mac 5.10.3+）仅对代理流量阻断 QUIC/HTTP3 回落 TCP，不影响国内直连 QUIC；业务规则集均开启 `extended-matching` 扩展匹配。
