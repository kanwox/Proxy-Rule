# Shadowrocket

适用于 Shadowrocket 客户端（最低 iOS 2.2.66 (2649)+，推荐 `2.2.83+` 以获稳定 QUIC 阻断 / macOS / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Shadowrocket/Shadowrocket.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Shadowrocket/Shadowrocket.conf` |

</div>

---

## 📖 使用方法

1. 在 Shadowrocket 首页添加节点订阅。
2. 复制上方配置链接，在客户端「配置」中添加远程配置并下载使用（或导入本地 [Shadowrocket.conf](./Shadowrocket.conf)）。
3. 策略组会自动筛选全部订阅节点，无需在配置文件中手动填写订阅地址。

---

## ✨ 核心特性

- **原生策略组**：通过 `policy-regex-filter` 自动按地区正则归类节点，五大地区组使用 `url-test` 并默认隐藏（`hidden=1`）；业务 `select` 组与 `兜底` 保留组内 `policy-regex-filter` 平铺全部有效节点并显式锁定 `policy-select-name=主代理`。
- **免改配置**：直接复用客户端全局节点池，开箱即用。
- **安全与解析优化**：主 `dns-server` 采用 `h3://223.5.5.5/dns-query` + `https://223.5.5.5/dns-query#no-h3` + `https://1.12.12.12/dns-query` 实现真正的 H3 / H2 异构并发与回退，明文 DNS 下沉至 `fallback-dns-server` 仅作回退；配置 `hijack-dns = *:53`、`[Host]` 局域网与 Captive Portal / LANCache 系统 DNS 定向解析、补全双栈 IPv6 私网段的 `skip-proxy`、`private-ip-answer`、`block-quic = all-proxy` 与 Real-IP 白名单（覆盖局域网、NTP、连通性检测、本地回环登录、STUN / 游戏主机、Steam LANCache 与运营商一键登录）。
- **精简规则**：去广告采用 `AWAvenue-Ads-Rule`（混合型 `RULE-SET` 不附加不规范的 `pre-matching`；若客户端为 `2.2.73+` 且希望启用 `pre-matching` 预匹配拒答，可按需改用纯域名 `DOMAIN-SET` 链接 `AWAvenue-Ads-Rule-Surge.list`）；`AI` 与 `TikTok` 切换为纯净纯域名源 `KuGouGo/Rules` 与 `Centralmatrix3/Matrix-io`（`AI` 置于 `GitHub` 之前）；国内 IP 分流使用原生 `GEOIP,CN,DIRECT` 替代外部 `ChinaIP.list`。
- **可选隐私与排障提示**：
  - `[General]` 附有 `# stun-response-ip = 1.1.1.1` / `# stun-response-ipv6 = ::1` 注释可选项（需 `2.2.63+`），取消注释可伪造 STUN 响应防止 WebRTC 真实 IP 泄漏（注意可能影响 P2P 直连）。
  - 首次更新规则集并发拉取时，`cdn.jsdmirror.com` 偶发短时 403 限流；遇下载失败可稍后分批重试，或将规则链接的镜像前缀替换为 `https://raw.githubusercontent.com/...` 直链。
