# Egern

适用于 Egern 客户端（iOS / iPadOS / macOS / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Egern/Egern.yaml` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Egern/Egern.yaml` |

</div>

---

## 📖 使用方法

1. 打开 [Egern.yaml](./Egern.yaml)。
2. 将 `静态` 策略组中 `urls` 下的 `订阅链接填写处` 替换为真实订阅链接（其余业务组与 `兜底` 通过 YAML 锚点自动复用）：
   ```yaml
   - select:
       name: 静态
       urls: &sub_urls
         - "你的真实订阅链接"
   ```
3. 导入 Egern 并启用配置。

---

## ✨ 核心特性

- **原生 YAML 与锚点提示**：基于 Egern 原生规范组织分流与策略，开启策略切换自动断连（`close_connections_on_policy_change`），代理与直连测速统一采用 HTTP 204 降低握手开销，并在全部业务组与 `兜底` 中通过 YAML 1.2 锚点复用订阅与过滤正则。**注意**：若在 Egern 图形界面直接编辑并保存配置，YAML 序列化器可能会展开锚点，后续更换订阅请检查全部业务组 `urls` 或直接修改文本后重新导入。
- **Smart 选优与 QUIC 治理**：各地区组通过 `flatten` 展开节点，采用 `smart` 策略自动择优（配置内附 `priorities` 权重系数可选注释模板）。**QUIC 治理**：Egern 原生支持 `proxy > policy_group > global` 三层 `block_quic`；未显式配置时按协议默认（Trojan / AnyTLS / VMess / VLESS / SSH 默认拦截 QUIC，Shadowsocks / Snell / Hysteria2 / TUIC / SOCKS5 / WireGuard 默认放行），可按需在全局或单个策略组（如 `YouTube`）显式开关。
- **DNS 层去广告与现代解析**：去广告采用轻量低误杀的 [AWAvenue-Ads-Rule](https://github.com/TG-Twilight/AWAvenue-Ads-Rule)（Egern 原生支持的 Surge `RULE-SET` `.list`，每日 `86400` 秒更新），在 `dns.forward` 与 `rules` 实现 DNS 与规则双层拦截；国内上游启用 IP 形式 DoH3（`h3://223.5.5.5`）与 DoH 并发竞速，海外上游使用纯 2 路 IP-DoH（`1.1.1.1`/`8.8.8.8` 经 `主代理` 强制出站，避免主流 TCP 节点默认 `block_quic` 产生无效 QUIC 探测）；`dns.forward` 已将局域网后缀、Captive Portal 连通检测域与 `lancache.steamcontent.com` 指向 `system` DNS，配合 `hijack_dns`、`domain_suffix: cn` 兜底与仅拦截 `0.0.0.0` 的 `block_ips`（保留 `127.0.0.1` / `::1` 以兼容本地登录域）。
- **纯净规则集与内联精简**：`AI`（`KuGouGo/Rules`，对齐 `v2fly` `category-ai-!cn`）与 `TikTok`（`Centralmatrix3/Matrix-io`，避免国内字节系域名误杀）均已切换至纯净上游并统一为 `AI -> GitHub` 顺序；局域网与组播（含 `0.0.0.0/8`、`224.0.0.0/4`、`ff00::/8` 与 `*.home`）、群晖（Synology）与 Apple TV+ 采用内联规则精准分流，Real-IP 白名单涵盖运营商一键登录、Apple 推送、STUN 与系统连通检测。
- **国内 IP 策略权衡与进阶参考**：
  - **无 `no_resolve` 的 `geoip: CN` 权衡**：非国内域名默认经代理走海外 DoH 不会向国内 DNS 泄露，且允许未收录国内域名按 CN IP 直连；代价是未收录的新海外域名命中 `geoip: CN` 前会多一次经代理的同步 DoH 解析，且未启用 ECS 时带海外 CDN 的未收录国内域名仍可能拿到海外 IP。追求极速可为 `geoip: CN` 补 `no_resolve: true`，或按需配置 `dns.public_ip_lookup_url` 启用 EDNS Client Subnet（存在公网 IP 段暴露权衡，且 `1.1.1.1` 不支持 ECS）。
  - **条件切组与 APNs 参考**：如需按家庭/公司 Wi-Fi 自动切直连，可按官方 [`conditional` 策略组](https://egernapp.com/docs/configuration/policy_groups#conditional-selection) 或 `dns.forward` 的 `ssid`/`bssid`/`cellular` 规则扩展；海外 App 推送异常时，可评估按需开启 `include_all_networks` + `include_apns`（注意：开启后推送强依赖代理可用性，且可能影响局域网/蜂窝系统服务）。
  - **镜像限流排障**：首次导入或全量刷新若个别规则集/图标出现 `403`，多为 `cdn.jsdmirror.com` 瞬时并发限流，稍后单独重试或改用 GitHub 直链即可。
