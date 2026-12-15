# Stash

[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

适用于 Stash 客户端（iOS 3.6+ / iPadOS 3.6+ / macOS 4.3+ / tvOS 3.6+）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml` |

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
- **统一自托管 `.mrs` 规则集与去广告**：全部 21 个 `.mrs` 二进制规则集（18 个域名集 + 3 个 IP 集）统一指向本仓 `rules` 分支每日同步编译产物（上游源自 MetaCubeX 与 [AWAvenue-Ads-Rule](https://github.com/TG-Twilight/AWAvenue-Ads-Rule)）。原 5 个流媒体规则集已聚合为 `tv-domain`（`mrs/domain/tv.mrs`），局域网私网 IP 规则集统一命名为 `private-ip`（`mrs/ip/private-ip.mrs`），`cn-ip` 保持 `,no-resolve` 避免阻塞式同步 DNS 解析。广告集 `ads-domain` 配置 `interval: 86400` 每日更新，其余规则集为 `interval: 604800`；已在 DNS 层通过 `nameserver-policy` 的 `rcode://name_error` 配合 `fake-ip-filter`（`'rule-set:ads-domain'`）直接拒答广告域名（兼容 iOS / tvOS 3.6+ / macOS 4.3+），规则层兜底 `REJECT-DROP,no-track`（iOS / tvOS / macOS 5.0+ 可按需追加 `,pre-matching` 提前至建连前拦截）。
- **Smart 组说明**：iOS / tvOS / macOS 5.1+ 支持 `type: smart` 智能组，配置内地区组旁附有注释示例，可按需将地区组从 `url-test` 切换为 `smart`。
- **DNS、QUIC 与内置嗅探**：国内 IP-DoH3（`223.5.5.5#h3=true`）与跨厂商 IP-DoH（`1.12.12.12`）2 路并发竞速（符合官方移动端 1–2 个 DNS 建议，UDP 443 受限时自动回退 DoH）；`nameserver-policy` 已将 `private-domain`、`+.home`、Captive Portal 连通检测域及 `lancache.steamcontent.com` 指向 `system` DNS，配合含运营商一键登录与局域网白名单的精细 Fake-IP 过滤名单；依赖 Stash 内核自动 SNI / HTTP / QUIC 域名嗅探（无需 `sniffer:` 配置块）。**QUIC 治理**：Stash 内核**默认拦截经代理转发的 QUIC 流量**（促使应用回退 TCP HTTP/2 / HTTP/1.1 提升稳定性）、**直连 QUIC 默认放行**；如需针对单节点放行代理 QUIC，可设 `block-quic: off`（详见 [协议类型](https://stash.wiki/proxy-protocols/proxy-types)）。
- **IPv6 说明**：省略 `ipv6` 选项时，Stash 根据当前网络自动决定是否解析 AAAA 记录；如需接管经 TUN 的纯 IPv6 流量，请在 Stash 客户端界面手动开启 Tunnel IPv6 开关。

---

## ⚠️ 进阶参考与排障

> [!WARNING]
> DNS 层 `rcode://name_error` 与规则层 `pre-matching` 均先于常规分流生效，在 `rules` 前方书写普通 `DIRECT` 白名单**无法**放行命中 `ads-domain` 的域名；如需放行特定域名，请在 `nameserver-policy` 中配置更精确的域名覆盖，或通过本仓自定义白名单调整规则集。

### Apple APNs 推送走代理

> [!NOTE]
> 大陆网络下若海外 App 无法收到推送，可参考官方 [应用推送通知指引](https://stash.wiki/faq/ios-push-notifications)（开启系统级 APNs 代理后推送强依赖代理可用性，且可能影响个人热点、CarPlay 等系统功能）。

### 免改源码覆写与镜像限流排障

> [!TIP]
> - **免改源码覆写（5.0+）**：iOS / tvOS / macOS 5.0+ 支持[带参数覆写（`.stoverride` `arguments-version: 1`）](https://stash.wiki/configuration/override)，适合希望在线跟随配置更新而无需反复手填订阅链接的用户。
> - **镜像限流排障**：首次导入或全量刷新若个别规则集/图标出现 `403`，多为 `cdn.jsdmirror.com` 瞬时并发限流，稍后单独重试或改用 GitHub 直链即可。
