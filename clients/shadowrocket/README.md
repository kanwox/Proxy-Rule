[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

# Shadowrocket

适用于 Shadowrocket 客户端（最低 iOS 2.2.66 (2649)+，推荐 `2.2.83+` 以获稳定 QUIC 阻断 / macOS / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/shadowrocket/shadowrocket.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/shadowrocket/shadowrocket.conf` |

</div>

---

## 📖 使用方法

1. 在 Shadowrocket 首页添加节点订阅。
2. 复制上方配置链接，在客户端「配置」中添加远程配置并下载使用（或导入本地 [shadowrocket.conf](./shadowrocket.conf)）。
3. 策略组会自动筛选全部订阅节点，无需在配置文件中手动填写订阅地址。

> [!TIP]
> Shadowrocket 直接复用客户端全局节点池，业务 `select` 组与 `兜底` 已内置 `policy-select-name=主代理`，导入后即可开箱即用。

---

## ✨ 核心特性

- **原生策略组与免改配置**：通过 `policy-regex-filter` 自动按地区正则归类节点，五大地区组使用 `url-test` 并默认隐藏（`hidden=1`）；业务 `select` 组与 `兜底` 保留组内 `policy-regex-filter` 平铺全部有效节点并显式锁定 `policy-select-name=主代理`。
- **安全与解析优化**：主 `dns-server` 采用 `h3://223.5.5.5/dns-query` + `https://223.5.5.5/dns-query#no-h3` + `https://1.12.12.12/dns-query` 实现 H3 / H2 并发与回退，明文 DNS 放在 `fallback-dns-server` 作为兜底；配合 `hijack-dns = *:53`、`[Host]` 局域网与 Captive Portal / LANCache 系统 DNS 定向解析、双栈 `skip-proxy`（含 IPv6 私网段）、`private-ip-answer`、`block-quic = all-proxy` 与 Real-IP 白名单。
- **全自托管规则集与全域名 `DOMAIN-SET`**：全部 19 条远程规则集均托管于本仓库 `rules` 分支（基于 `MetaCubeX/meta-rules-dat` 与 `AWAvenue-Ads-Rule` 每日构建校验）：
  - **17 个域名规则集全部采用原生 `DOMAIN-SET`**（`domain-set/*.list`），纯域名格式解析更快、内存占用更低，覆盖 `ads`、`synology`、位于 `github` 之前的 `ai`、聚合 Netflix / Disney+ / Prime Video / Apple TV+ / HBO 的 `tv`、海外 `proxy` 与完整 `cn` 域名集。
  - **2 个 IP 规则集采用 `RULE-SET`**（`surge/telegram-ip.list` 与 `surge/cn-ip.list`），以本仓库统一的 `cn-ip` 取代客户端内置 `GEOIP,CN`，确保与其余客户端保持一致的大陆 IP 覆盖口径；同时保留防回环、内联局域网/私网与 `DST-PORT,123` NTP 直连规则。

---

## ⚠️ 注意事项

> [!NOTE]
> - **WebRTC 隐私可选项**：`[General]` 附有 `# stun-response-ip = 1.1.1.1` / `# stun-response-ipv6 = ::1` 注释可选项（需 `2.2.63+`），取消注释可伪造 STUN 响应防止 WebRTC 真实 IP 泄漏（注意可能影响 P2P 直连）。
> - **CDN 限流排障**：首次更新规则集并发拉取时，`cdn.jsdmirror.com` 偶发短时 `403` 限流；遇下载失败可稍后分批重试，或将规则链接的镜像前缀替换为 `https://raw.githubusercontent.com/...` 直链。
