[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Surge

适用于 Surge（最低 iOS 5.14.6+ / Mac 5.10.3+；Mac 图标展示需 6.5.0+，策略组分类需 iOS 5.23.0+ / Mac 6.10.0+，Surge 6 自动启用自适应 QUIC 阻断）。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surge/Surge.conf
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
```

## 使用步骤

1. 下载并打开 [Surge.conf](./Surge.conf)。
2. 在 `[Proxy Group]` 中找到隐藏载体组 `订阅节点`，将 `policy-path="订阅链接填写处"` 替换为你的真实订阅链接。
3. 导入 Surge 客户端并启用配置。

## 主要特点

- **智能选点与分组展示**：香港 / 日本 / 新加坡 / 台湾 / 美国 五个地区组采用 `smart` 策略自动优选节点，可见策略组按核心、常用服务、社媒影音分类呈现。
- **原生高速规则**：17 组域名规则全部使用本仓库每日更新的原生 `DOMAIN-SET`，匹配快、内存省；广告拦截按天更新，其余规则按周更新。
- **稳定 DNS 与内网兼容**：默认启用 DoH3 / DoH 加密解析，并保留局域网、认证页与常用服务直连白名单，不破坏内网访问和公共 Wi-Fi 登录。
- **版本自适应 QUIC 处理**：通过 `#!REQUIREMENT` 自动适配不同版本——Surge 5 代理流量统一阻断 QUIC，Surge 6 自动切换为自适应模式。

## 注意事项

- **Surge iOS 授权要求**：地区组使用的 `smart` 策略在 Mac 5+ 免费可用，但 Surge iOS 需要有效功能订阅；未订阅的买断用户请展开下方将地区组改为 `url-test`。
- **界面保存限制**：在 Surge 图形界面编辑并保存配置会移除 `#!REQUIREMENT` 条件行，若习惯在界面内改配置，按当前版本直接保留对应一行 `block-quic` 即可。

<details>
<summary>进阶配置与可调参数</summary>

- **Surge iOS 无订阅改用 `url-test`**：将 `香港` / `日本` / `新加坡` / `台湾` / `美国` 五行的 `smart` 替换为 `url-test`（其余地区照此修改，`proxy-test-url` 已在 `[General]` 统一设置）：
  ```ini
  香港 = url-test, include-other-group="订阅节点", policy-regex-filter=(?i)^.*(香港|九龙|九龍|🇭🇰|(^|[^A-Za-z])HKG?([^A-Za-z]|$)|Hong[ -]?Kong|Kowloon|Tsuen[ -]?Wan).*$, interval=300, tolerance=50, no-alert=true, category=地区, icon-url=https://cdn.jsdmirror.com/gh/open-assets-hub/country-flag-collection@645795fc97c0e90b57fd2796653b79428e2a5cec/circle/128/hk.png
  ```
- **HTTPS 测速地址**：为兼容旧版本，默认测速地址使用 `http://`；iOS 5.23.0+ / Mac 6.10.0+ 可改为 `https://www.gstatic.com/generate_204`。
- **拉取限流排障**：若集中刷新规则时遇到镜像站偶发 `403`，等待片刻重试，或将规则链接前缀 `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/` 替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/`。

</details>
