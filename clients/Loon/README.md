[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Loon

适用于 Loon 客户端（最低 iOS 3.2.5 (789)+ / macOS / tvOS）。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Loon/Loon.conf
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
```

## 使用步骤

1. 下载并打开 [Loon.conf](./Loon.conf)。
2. 在 `[Remote Proxy]` 下找到 `机场订阅`，将 `订阅链接填写处` 替换为真实订阅链接。
3. 导入 Loon 客户端并启用配置。

## 主要特点

- **纯规则分流**：国内外域名与 IP 分流全部使用本仓规则集，无需配置 GeoIP / ASN 数据库；`Apple` 与 `Microsoft` 默认直连。
- **自动筛点与测速**：自动剔除流量、到期等提示节点，五个地区组使用 `url-test` 自动择优，默认阻断代理 QUIC。
- **加密 DNS 与内网兼容**：优先使用 DoH3 / DoH 解析并保留系统 DNS 兜底；局域网与认证页走系统 DNS，NTP 对时域名走明文国内 DNS。
- **自托管规则**：22 组远程规则全部由本仓库每日更新，涵盖广告拦截、AI、聚合流媒体、国内域名与大陆 IP。

## 注意事项

- **AI 地区切换**：`AI` 组默认指向 `代理`（首选 `香港`），首次使用请将 `AI` 切至非香港地区（如 `日本`、`新加坡`、`台湾` 或 `美国`）。
- **Clash 格式订阅**：默认不加载外部解析脚本；如果机场仅提供 Clash YAML 订阅，请先在 `[General]` 配置 `resource-parser`，再将订阅行的 `parser-enabled=false` 改为 `true`（Loon `3.5.0 (969)+` 亦支持在 `[Remote Proxy]` 通过 `parser-plugin` 指定解析插件）。

<details>
<summary>进阶配置与可调参数</summary>

- **单独指定订阅解析 DNS**：Loon `3.5.2 (996)+` 可在 `[Remote Proxy]` 订阅行追加 `server-dns="..."`，为节点域名指定独立解析服务器。
- **减少 WebRTC IP 泄漏**：取消 `[General]` 中 `# disable-stun = true` 的注释可拦截 STUN 探测（注意可能影响 FaceTime、P2P 联机或视频会议打洞）。
- **替换为系统图标**：若不加载外部图标，可将策略组中的 `img-url` 替换为 Loon 内置 SF Symbols（例如 `img-url=network.system`）。
- **拉取限流排障**：首次同时更新多条规则时若遇镜像站偶发 `403`，稍后分批刷新，或将规则链接前缀 `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/` 替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/`。

</details>
