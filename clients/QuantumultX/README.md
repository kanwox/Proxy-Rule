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

- **全原生规则免转译**：全部 19 条远程规则集均直接编译为 Quantumult X 原生格式并设为 `opt-parser=false`（含去广告规则），无需脚本转译，更新更快更稳定。
- **开箱兼容主流订阅**：已锁定版本配置 `resource_parser_url`，可直接导入常见订阅格式；地区测速组与 13 个业务组均已预置完毕。
- **完整国内外分流**：内置群晖直连、聚合流媒体 `TV`、`AI`（位于 GitHub 之前）及本仓完整的国内域名与 IP 规则，本地规则剔除回环地址避免误判。
- **加密 DNS 与双栈支持**：默认开启 IPv6、`prefer-doh3` 与污染响应过滤，局域网、认证门户和运营商一键登录均已做直连兼容。

## 注意事项

- **全局阻断 QUIC**：默认配置 `udp_drop_list = QUIC` 会阻断整条隧道的 QUIC（含国内直连）并自动回退 TCP；如节点对 UDP 支持良好或希望保留国内 QUIC，可注释该行。
- **多订阅标签筛选**：策略组默认只匹配 `tag=All` 的订阅；若新增了其他标签订阅，请按下方折叠说明调整筛选规则。

<details>
<summary>进阶配置与排障说明</summary>

- **接入多个订阅**：在 `[policy]` 中将 `resource-tag-regex=^All$` 改为 `resource-tag-regex=.*`（匹配全部订阅）或 `resource-tag-regex=^(All|Sub2)$`（按需指定标签）。
- **原生 QX 订阅**：若机场直接提供 Quantumult X 格式订阅，可将 `[server_remote]` 中的 `opt-parser=true` 改为 `false`。
- **地区组显示说明**：Quantumult X 不支持隐藏策略组，HK / JP / SG / TW / US 五个测速组会直接显示在界面中。
- **规则拉取偶发 403**：首次并发刷新触发 CDN 镜像限流时，稍后分批刷新或将规则前缀换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/` 即可。

</details>
