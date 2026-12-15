[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

# Egern

适用于 Egern 客户端（iOS / iPadOS / macOS / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/egern/egern.yaml` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/egern/egern.yaml` |

</div>

---

## 📖 使用方法

1. 打开 [egern.yaml](./egern.yaml)。
2. 将 `静态` 策略组中 `urls` 下的 `订阅链接填写处` 替换为真实订阅链接（其余业务组与 `兜底` 通过 YAML 锚点自动复用）：
   ```yaml
   - select:
       name: 静态
       urls: &sub_urls
         - "你的真实订阅链接"
   ```
3. 导入 Egern 并启用配置。

> [!NOTE]
> 若在 Egern 图形界面直接编辑并保存配置，YAML 序列化器可能会展开 `&sub_urls` 与 `&exclude_filter` 锚点；后续更换订阅请检查全部业务组 `urls`，或直接修改文本文件后重新导入。

---

## ✨ 核心特性

- **原生 YAML 与策略体验**：基于 Egern 原生规范组织分流与策略，开启策略切换自动断连（`close_connections_on_policy_change`），代理与直连测速统一采用 HTTP 204 降低握手开销，并在全部业务组与 `兜底` 中通过 YAML 1.2 锚点复用订阅与过滤正则。
- **Smart 选优与 QUIC 治理**：各地区组通过 `flatten` 展开节点，采用 `smart` 策略自动择优（配置内附 `priorities` 权重系数可选注释模板）。Egern 原生支持 `proxy > policy_group > global` 三层 `block_quic`；未显式配置时按协议默认（Trojan / AnyTLS / VMess / VLESS / SSH 默认拦截 QUIC，Shadowsocks / Snell / Hysteria2 / TUIC / SOCKS5 / WireGuard 默认放行），可按需在全局或单个策略组（如 `YouTube`）显式开关。
- **DNS 层去广告与现代解析**：`dns.forward` 直接引用本仓 `rules` 分支预编译的原生 Egern YAML 规则集 `egern/ads.yaml`（`value: reject`，每日 `86400` 秒更新）与 `egern/cn.yaml`（`value: china`，每周 `604800` 秒更新），在 `dns.forward` 与 `rules` 实现双层广告拦截；国内上游启用 IP 形式 DoH3（`h3://223.5.5.5`）与 DoH 并发竞速，海外上游使用纯 2 路 IP-DoH（`1.1.1.1` / `8.8.8.8` 经 `主代理` 强制出站，避免主流 TCP 节点默认 `block_quic` 产生无效 QUIC 探测）；`dns.forward` 已将局域网后缀、Captive Portal 连通检测域与 `lancache.steamcontent.com` 指向 `system` DNS，配合 `hijack_dns`、`domain_suffix: cn` 兜底与仅拦截 `0.0.0.0` 的 `block_ips`（保留 `127.0.0.1` / `::1` 以兼容本地登录域）。
- **本仓自托管原生 YAML 规则集与内联分流**：全部 19 条远程规则集统一指向本仓库 `rules` 分支每日构建的原生 Egern YAML（`egern/<name>.yaml`，`ads.yaml` 每日 `86400` 秒更新，其余 18 条每周 `604800` 秒更新）；包含独立托管的 `synology.yaml`、`telegram-ip.yaml`、聚合五大流媒体（Netflix / Disney+ / Prime Video / Apple TV+ / HBO Max）的 `tv.yaml`、位于 `github.yaml` 之前的 `ai.yaml`，以及全端统一口径的完整 `cn.yaml` 与 `cn-ip.yaml`（取代客户端内置 GeoIP 数据库）；防回环、局域网/私网与组播（含 `0.0.0.0/8`、`224.0.0.0/4`、`ff00::/8` 与 `*.home`）、海外 DoH 出站与 NTP 采用内联规则，Real-IP 白名单覆盖运营商一键登录、Apple 推送、STUN 与系统连通检测。

---

## ⚠️ 注意事项与进阶参考

> [!NOTE]
> **不含 `no_resolve` 的 `cn-ip.yaml` 权衡**：非国内域名默认经代理走海外 DoH 不会向国内 DNS 泄露，且 `cn-ip.yaml` 不启用 `no_resolve` 使未收录的国内域名按解析出的 CN IP 直连；代价是未收录的新海外域名命中 `cn-ip.yaml` 前会多一次经代理的同步 DoH 解析，且未启用 ECS 时带海外 CDN 的未收录国内域名仍可能拿到海外 IP。追求极速可按需配置 `dns.public_ip_lookup_url` 启用 EDNS Client Subnet（存在公网 IP 段暴露权衡，且 `1.1.1.1` 不支持 ECS）。

> [!TIP]
> - **条件切组与 APNs 参考**：如需按家庭/公司 Wi-Fi 自动切直连，可按官方 [`conditional` 策略组](https://egernapp.com/docs/configuration/policy_groups#conditional-selection) 或 `dns.forward` 的 `ssid`/`bssid`/`cellular` 规则扩展；海外 App 推送异常时，可评估按需开启 `include_all_networks` + `include_apns`（注意：开启后推送强依赖代理可用性，且可能影响局域网/蜂窝系统服务）。
> - **镜像限流排障**：首次导入或全量刷新若个别规则集/图标出现 `403`，多为 `cdn.jsdmirror.com` 瞬时并发限流，稍后单独重试或改用 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/...` 直链即可。
