[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Quantumult X

适用于 iOS / iPadOS / macOS (Apple Silicon) / tvOS 端 Quantumult X（最低 `1.5.2+`，推荐 `1.5.6 (925)+` 以支持 ICMP 快速回退 TCP；`1.8.0+` 起要求 iOS 15+）。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/QuantumultX/QuantumultX.conf
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
```

## 使用步骤

1. 打开 [QuantumultX.conf](./QuantumultX.conf)，将 `[server_remote]` 中的 `订阅链接填写处` 改为你的订阅地址：
   ```ini
   你的真实订阅链接, tag=All, update-interval=86400, opt-parser=true, enabled=true
   ```
2. 导入 Quantumult X 并启用该配置。
3. 更新远程资源，确认节点与规则拉取成功即可使用。

## 主要特点

- **原生规则直读**：全部 23 条远程规则集均编译为 Quantumult X 原生格式并设为 `opt-parser=false`（含去广告与无回环私网 IP 规则），直接读取，不经外部脚本转译。
- **防 DNS 泄漏排序**：`[filter_local]` 仅保留本地域名、认证门户与 NTP 规则；全部 IP 规则集（`private-ip.list`、`telegram-ip.list`、`cn-ip.list`）均置于 `[filter_remote]` 的 `cn.list` 之后，避免域名分流前触发本地 DNS 解析。
- **兼容常见订阅**：锁定 Commit SHA 配置 `resource_parser_url`，支持常见订阅格式；预置地区测速组与 13 个业务组，`Apple` 与 `Microsoft` 默认直连。
- **加密 DNS 与双栈支持**：默认开启 IPv6、`prefer-doh3` 与污染响应过滤；局域网、认证门户与运营商一键登录走系统 DNS 或真实 IP，NTP 对时域名走系统或明文国内 DNS。

## 注意事项

- **AI 地区切换**：`AI` 组默认指向 `代理`（首选 `香港`），首次使用请将 `AI` 切至非香港地区（如 `日本`、`新加坡`、`台湾` 或 `美国`）。
- **开启分流匹配优化**：建议在客户端设置中开启「分流匹配优化」，减少未收录域名命中尾部 IP 规则时的解析开销。
- **全局阻断 QUIC**：默认配置 `udp_drop_list = QUIC` 会阻断整条隧道的 QUIC（含国内直连）并回退 TCP；如节点对 UDP 支持良好或希望保留国内 QUIC，可注释该行。
- **多订阅标签筛选**：策略组默认只匹配 `tag=All` 的订阅；若新增其他标签订阅，请按下方说明调整筛选规则。

<details>
<summary>进阶配置与排障说明</summary>

- **接入多个订阅**：在 `[policy]` 中将 `resource-tag-regex=^All$` 改为 `resource-tag-regex=.*`（匹配全部订阅）或 `resource-tag-regex=^(All|Sub2)$`（按需指定标签）。
- **原生 QX 订阅**：若机场直接提供 Quantumult X 格式订阅，可将 `[server_remote]` 中的 `opt-parser=true` 改为 `false`。
- **规则拉取偶发 403**：首次并发刷新触发 CDN 镜像限流时，稍后分批刷新或将规则前缀换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/`。

</details>
