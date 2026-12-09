# Stash

适用于 Stash 客户端（iOS 3.6+ / iPadOS 3.6+ / macOS 4.3+ / tvOS 3.6+）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Stash/Stash.yaml` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Stash/Stash.yaml` |

</div>

---

## 📖 使用方法

1. 打开 [Stash.yaml](./Stash.yaml)。
2. 将顶部 `proxy-providers.All.url` 中的 `订阅链接填写处` 替换为真实订阅：
   ```yaml
   proxy-providers:
     All:
       url: "你的真实订阅链接"
   ```
3. 导入 Stash 客户端并启用。

---

## ✨ 核心特性

- **地区测速与低功耗**：内置 5 大常用地区测速组（HK / JP / SG / TW / US），正则自动归类节点；使用 HTTP `benchmark-url` 降低握手测速开销，全部 `select` 策略组与地区组均开启 `lazy: true`，避免未使用策略组每 600 秒触发全量节点后台测速。
- **规则集与去广告**：采用 MetaCubeX `.mrs` 二进制规则集；广告拦截采用轻量低误杀的 [AWAvenue-Ads-Rule](https://github.com/TG-Twilight/AWAvenue-Ads-Rule) `.mrs`（`interval: 86400` 每日配合 ETag 协商更新），已在 DNS 层通过 `nameserver-policy` 的 `rcode://name_error` 配合 `fake-ip-filter`（`'rule-set:ads-domain'`）直接拒答广告域名（兼容 iOS / tvOS 3.6+ / macOS 4.3+），规则层兜底 `REJECT-DROP,no-track`（iOS / tvOS / macOS 5.0+ 可按需追加 `,pre-matching` 提前至建连前拦截）。**注意**：DNS 层 `rcode://name_error` 与 `pre-matching` 均先于常规分流生效，在 `rules` 前方书写普通 `DIRECT` 白名单**无法**放行命中广告集的域名，如需白名单需在 `nameserver-policy` 中配置更精确域名覆盖或调整规则集。
- **Smart 组提示**：iOS / tvOS / macOS 5.1+ Beta 起已新增 `type: smart` 原生智能组支持，配置内已在地区组旁附注释切换模板，有需求的用户可按需将地区组由 `url-test` 切换为 `smart`。
- **DNS、QUIC 与内置嗅探**：国内 IP-DoH3（`223.5.5.5#h3=true`）与跨厂商 IP-DoH（`1.12.12.12`）2 路并发竞速（符合官方移动端 1–2 个 DNS 建议，UDP 443 受限时自动回退 DoH）；`nameserver-policy` 已将 `private-domain`、`+.home`、Captive Portal 连通检测域及 `lancache.steamcontent.com` 指向 `system` DNS，配合含运营商一键登录与局域网白名单的精细 Fake-IP 过滤名单；依赖 Stash 内核自动 SNI / HTTP / QUIC 域名嗅探（无需 `sniffer:` 配置块）。**QUIC 治理**：Stash 内核**默认拦截经代理转发的 QUIC 流量**（促使应用回退 TCP HTTP/2 / HTTP/1.1 提升稳定性）、**直连 QUIC 默认放行**；如需针对单节点放行代理 QUIC，可设 `block-quic: off`（详见 [协议类型](https://stash.wiki/proxy-protocols/proxy-types)）。
- **IPv6 说明**：省略 `ipv6` 选项时，Stash 根据当前网络自动决定是否解析 AAAA 记录；如需接管经 TUN 的纯 IPv6 流量，请在 Stash 客户端界面手动开启 Tunnel IPv6 开关。
- **进阶参考与排障**：
  - **免改源码覆写（5.0+）**：iOS / tvOS / macOS 5.0+ 支持[带参数覆写（`.stoverride` `arguments-version: 1`）](https://stash.wiki/configuration/override)，适合希望在线跟随配置更新而无需反复手填订阅链接的用户。
  - **Apple APNs 推送走代理**：大陆网络下若海外 App 无法收到推送，可参考官方 [应用推送通知指引](https://stash.wiki/faq/ios-push-notifications)（注意：开启系统级 APNs 代理后推送强依赖代理可用性，且可能影响个人热点、CarPlay 等系统功能）。
  - **镜像限流排障**：首次导入或全量刷新若个别规则集/图标出现 `403`，多为 `cdn.jsdmirror.com` 瞬时并发限流，稍后单独重试或改用 GitHub 直链即可。
