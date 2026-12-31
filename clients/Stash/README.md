[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Stash

适用于 Stash 客户端，最低支持 `iOS 3.6+`、`iPadOS 3.6+`、`macOS 4.3+`、`tvOS 3.6+`（`5.0+` 支持覆写参数与 `pre-matching`，`5.1+` 支持 `smart` 智能组与 `REJECT` 重试风暴自动升级）。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Stash/Stash.yaml
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
```

## 使用步骤

1. 下载或打开 [Stash.yaml](./Stash.yaml)，将顶部的 `订阅链接填写处` 替换为你的节点订阅地址。
2. 将修改后的配置文件导入 Stash 并选中启用。
3. 首次启动等待规则集与节点订阅拉取完成即可使用。

## 主要特点

- **5 大地区测速与低功耗**：内置香港 / 日本 / 新加坡 / 台湾 / 美国五个地区测速组与 13 个业务组，`Apple` 与 `Microsoft` 默认直连，全部策略组开启 `lazy: true` 减少后台测速开销。
- **自托管规则集**：全部 `.mrs` 二进制规则集由本仓每日编译更新，流媒体使用聚合规则集 `tv-domain`，游戏平台与 Apple / Microsoft 中国大陆分发直连，广告规则每日更新，其余规则每周更新。
- **双路加密 DNS 与去广告**：采用 2 路跨厂商加密 DNS 并发（支持 HTTP/3 自动回退），广告域名在 DNS 层拒答并在规则层兜底拦截；局域网与认证门户走系统 DNS，NTP 对时域名走明文国内 DNS。
- **代理 QUIC 拦截与内置嗅探**：依赖 Stash 原生域名嗅探，默认仅拦截经代理转发的 QUIC 流量，国内直连 QUIC 保持放行。

## 注意事项

- **AI 地区切换**：`AI` 组默认指向 `代理`（首选 `香港`），首次使用请将 `AI` 切至非香港地区（如 `日本`、`新加坡`、`台湾` 或 `美国`）。
- **空地区组静默降级**：Stash 中空地区组会静默降级为 `DIRECT`；若订阅不含香港节点，须切换 `代理` 首选或删减空地区组。
- **`cn-ip` 带 `no-resolve` 行为**：为避免移动端同步 DNS 解析阻塞，`cn-ip` 显式保留 `no-resolve`，仅匹配纯 IP 访问的大陆流量；未被 `cn-domain` 收录的国内新域名将直接进入 `兜底` 分流。
- **DNS 层广告拒答优先**：DNS 层拒答先于常规规则生效，在 `rules` 前面加普通 `DIRECT` 规则无法放行被 `ads-domain` 命中的域名；如需单独放行，请在 `nameserver-policy` 中为该域名配置更精确的覆盖规则。
- **IPv6 TUN 开关**：若需通过 TUN 接管纯 IPv6 流量，请在 Stash 客户端设置中手动打开「Tunnel IPv6」开关。

<details>
<summary>进阶配置与常见问题</summary>

- **填入订阅位置**：修改 [Stash.yaml](./Stash.yaml) 顶部的 `proxy-providers.All.url`：
  ```yaml
  proxy-providers:
    All:
      url: "你的真实订阅链接"
  ```
- **切换为 `smart` 智能组（5.1+）**：`iOS / tvOS / macOS 5.1+` 可将五个地区组的 `type: url-test` 改为 `type: smart`，并同步移除 `interval`、`tolerance`、`lazy`。
- **提前拦截广告（5.0+）**：规则层默认使用 `RULE-SET,ads-domain,REJECT,no-track`（立即拒绝，`5.1+` 内置高频重试自动升级静默丢弃），`5.0+` 可在末尾按需追加 `,pre-matching`；也可配合 [带参数覆写（`.stoverride`）](https://stash.wiki/configuration/override) 在线跟随配置更新。
- **单节点放行代理 QUIC**：默认会拦截代理 QUIC，如需针对特定节点放行可设置 `block-quic: off`（详见 [Stash 协议说明](https://stash.wiki/proxy-protocols/proxy-types)）。
- **海外 App 推送与镜像排障**：海外推送异常可参考 [Stash 推送指引](https://stash.wiki/faq/ios-push-notifications)；首次拉取若个别文件出现 `403`，多为 `cdn.jsdmirror.com` 瞬时限流，稍后重试或改用 GitHub 原链。

</details>
