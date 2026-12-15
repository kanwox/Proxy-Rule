[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

# Quantumult X

适用于 Quantumult X 客户端（最低 `1.5.2+` 以支持 `udp_drop_list = QUIC`，推荐 `1.5.6 (925)+` 支持 ICMP 快速回退 TCP；`1.8.0+` 起要求 iOS 15+ / iPadOS / macOS (Apple Silicon) / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/quantumult-x/quantumult-x.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/quantumult-x/quantumult-x.conf` |

</div>

---

## 📖 使用方法

1. 打开 [quantumult-x.conf](./quantumult-x.conf)。
2. 将 `[server_remote]` 中的 `订阅链接填写处` 替换为真实订阅：
   ```ini
   [server_remote]
   你的真实订阅链接, tag=All, update-interval=86400, opt-parser=true, enabled=true
   ```
3. 导入 Quantumult X 客户端并启用。

> [!NOTE]
> - `[general]` 已默认配置锁定具体 commit SHA 的 KOP-XIAO 资源解析器（`resource_parser_url`），配合 `[server_remote]` 的 `opt-parser=true` 可直接导入 Clash / V2Ray / URI 等常见订阅格式；若机场已原生提供 QX 格式订阅，可按需将 `[server_remote]` 的 `opt-parser` 改为 `false`。
> - **多订阅注意**：`[policy]` 中各策略组默认使用 `resource-tag-regex=^All$` 仅筛选 `tag=All` 的订阅。如果你在 `[server_remote]` 新增了其他标签的订阅（如 `tag=Sub2`），其节点不会出现在策略组中；可将策略组中的 `resource-tag-regex=^All$` 改为 `resource-tag-regex=.*`（匹配全部订阅）或 `resource-tag-regex=^(All|Sub2)$`（按需指定标签）。

---

## ✨ 核心特性

- **开箱即用与供应链锁定**：`[general]` 默认启用固定 commit SHA 的 KOP-XIAO `resource_parser_url`，配合 `[server_remote]` 的 `opt-parser=true` 自动兼容常见订阅格式（含 1.9.0+ Hysteria 2 / Mieru 节点），避免上游可变分支带来风险；地区国旗图标同步锁定具体 commit SHA。
- **延迟基准测试**：五大地区组使用 `url-latency-benchmark`，结合资源与节点双正则筛选（Quantumult X 不支持隐藏地区策略组，五大地区组将在客户端界面中显示）。
- **本仓自托管原生规则、全 `opt-parser=false` 与无回环直连**：
  - `[filter_remote]` 全部 19 条远程规则集均指向本仓库 `rules` 分支每日构建的原生 Quantumult X 规则（`quantumult-x/<name>.list`，纯原生 `host` / `host-suffix` / `ip-cidr` / `ip6-cidr`，无 `no-resolve` 参数且已剔除回环段），因此 **全部 19 条规则集均设为 `opt-parser=false`**（含 `ads.list`），无需解析器转译，显著加快规则更新速度并降低脚本依赖。
  - `ads.list` 每日更新（`update-interval=86400`），其余 18 条每周更新（`update-interval=604800`）；包含独立托管的 `synology.list`、聚合五大流媒体（Netflix / Disney+ / Prime Video / Apple TV+ / HBO Max）的 `tv.list`、`telegram-ip.list`、位于 `github.list` 之前的 `ai.list`，以及末尾全端统一口径的完整 `cn.list` 与 `cn-ip.list`（`tag=CN-IP`，取代内置地区库，确保不抢先遮蔽远程广告与业务规则）。
  - `[filter_local]` 仅保留局域网后缀、`localhost`、NTP 对时域名、不含回环段的私网/组播 CIDR 与 `final, 兜底`（避免触发本地解析误判或污染绕过）。
- **现代 DNS、QUIC 治理与双栈**：默认启用 IPv6 解析，开启 `prefer-doh3`（自动回退 HTTP/2）、`icmp_auto_reply = true` 与 `circumvent-ipv4-answer = 0.0.0.0` / `circumvent-ipv6-answer = ::` 防空洞污染；配置完整 `dns_exclusion_list`（覆盖局域网、`localhost`、NTP、连通性检测、本地回环登录、STUN / 游戏主机、Steam LANCache 与运营商一键登录）并在 `[dns]` 将局域网、`localhost` 与 Captive Portal / LANCache 域名定向至 `system` DNS。

---

## ⚠️ 注意事项

> [!WARNING]
> **QUIC 全局阻断副作用**：`udp_drop_list = QUIC` 作用于整个隧道（与分流策略无关，会**全局阻断含国内直连在内的 QUIC**，需 `1.5.2+`，`1.5.6 (925)+` 才回 ICMP 快速回退 TCP）；若希望保留国内直连 QUIC 或节点本身对 UDP / Hysteria 2 支持良好，可按需注释掉 `udp_drop_list = QUIC`。

> [!TIP]
> **CDN 限流排障**：首次导入并发更新多个远程规则与图标时，`cdn.jsdmirror.com` 偶发短时 `403` 限流；遇拉取失败可稍后分批刷新，或按需替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/...` 直链。
