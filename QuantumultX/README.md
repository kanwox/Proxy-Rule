# Quantumult X

适用于 Quantumult X 客户端（iOS / iPadOS / macOS (Apple Silicon) / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/QuantumultX/QuantumultX.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/QuantumultX/QuantumultX.conf` |

</div>

---

## 📖 使用方法

1. 打开 [QuantumultX.conf](./QuantumultX.conf)。
2. 将 `[server_remote]` 中的 `订阅链接填写处` 替换为真实订阅：
   ```ini
   [server_remote]
   你的真实订阅链接, tag=All, update-interval=86400, opt-parser=true, enabled=true
   ```
   > `[general]` 已默认配置锁定具体 commit SHA 的 KOP-XIAO 资源解析器（`resource_parser_url`），配合 `opt-parser=true` 可直接导入 Clash / V2Ray / URI 等常见订阅格式；若机场已原生提供 QX 格式订阅，可按需将 `opt-parser` 改为 `false`。
   > **多订阅注意**：`[policy]` 中各策略组默认使用 `resource-tag-regex=^All$` 仅筛选 `tag=All` 的订阅。如果你在 `[server_remote]` 新增了其他标签的订阅（如 `tag=Sub2`），其节点不会出现在策略组中；可将策略组中的 `resource-tag-regex=^All$` 改为 `resource-tag-regex=.*`（匹配全部订阅）或 `resource-tag-regex=^(All|Sub2)$`（按需指定标签）。
3. 导入 Quantumult X 客户端并启用。

---

## ✨ 核心特性

- **开箱即用与供应链锁定**：`[general]` 默认启用固定 commit SHA 的 KOP-XIAO `resource_parser_url`，配合 `[server_remote]` 的 `opt-parser=true` 自动兼容常见订阅格式，避免上游可变分支带来风险。
- **延迟基准测试**：五大地区组使用 `url-latency-benchmark`，结合资源与节点双正则筛选（Quantumult X 不支持隐藏地区策略组，五大地区组将在客户端界面中显示）。
- **精简规则与内置 GeoIP**：去广告采用 `AWAvenue-Ads-Rule`；国内 IP 分流改用 `[filter_local]` 原生 `geoip, cn, direct` 替代 7,000+ 行外部 `ChinaIP.list`（Quantumult X 1.5+ 亦可按需在 `[filter_remote]` 选用内置 `FILTER_LAN` / `FILTER_REGION`）；同时移除无 `no-resolve` 的回环 `ip-cidr`/`ip6-cidr` 规则，避免误杀本地开发域名。
- **现代 DNS、QUIC 治理与双栈**：默认启用 IPv6 解析，开启 `prefer-doh3`（自动回退 HTTP/2）、`udp_drop_list = QUIC`、`icmp_auto_reply = true` 与 `circumvent-ipv4-answer = 0.0.0.0` / `circumvent-ipv6-answer = ::` 防空洞污染；配置完整的 `dns_exclusion_list`（含运营商一键登录与国内常用域名）与私有局域网域名的系统 DNS 转发。
