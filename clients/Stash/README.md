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

- **5 大地区测速与低功耗**：内置 香港 / 日本 / 新加坡 / 台湾 / 美国 五个地区测速组与 13 个常用业务组，全部策略组开启 `lazy: true` 减少后台无谓测速。
- **规则全自托管**：全部 `.mrs` 二进制规则集由本仓每日自动同步编译，流媒体已整合为 `tv-domain`，广告规则每日更新，其余规则每周更新。
- **双路加密 DNS 与去广告**：采用 2 路跨厂商加密 DNS 并发（支持 HTTP/3 自动回退），广告域名在 DNS 层直接拒答并在规则层兜底拦截。
- **默认优化 QUIC 与内置嗅探**：依赖 Stash 原生域名嗅探，默认仅拦截经代理转发的 QUIC 流量以提升稳定性，国内直连 QUIC 保持放行。

## 注意事项

- DNS 层拒答先于常规规则生效，在 `rules` 前面加普通 `DIRECT` 规则无法放行被 `ads-domain` 命中的域名；如需单独放行，请在 `nameserver-policy` 中为该域名配置更精确的覆盖规则。
- 若需通过 TUN 接管纯 IPv6 流量，请在 Stash 客户端设置中手动打开「Tunnel IPv6」开关。

<details>
<summary>进阶配置与常见问题</summary>

- **填入订阅位置**：修改 [Stash.yaml](./Stash.yaml) 顶部的 `proxy-providers.All.url`：
  ```yaml
  proxy-providers:
    All:
      url: "你的真实订阅链接"
  ```
- **切换为 `smart` 智能组（5.1+）**：`iOS / tvOS / macOS 5.1+` 可参考配置文件中地区组旁的注释示例，将 `type: url-test` 改为 `type: smart`。
- **提前拦截广告（5.0+）**：规则层默认使用 `RULE-SET,ads-domain,REJECT,no-track`（立即拒绝避免首次 TCP 超时，并内置高频重试自动升级静默丢弃），`5.0+` 可在末尾按需追加 `,pre-matching`；也可配合 [带参数覆写（`.stoverride`）](https://stash.wiki/configuration/override) 在线跟随配置更新。
- **单节点放行代理 QUIC**：默认会拦截代理 QUIC，如需针对特定节点放行可设置 `block-quic: off`（详见 [Stash 协议说明](https://stash.wiki/proxy-protocols/proxy-types)）。
- **海外 App 推送与镜像排障**：海外推送异常可参考 [Stash 推送指引](https://stash.wiki/faq/ios-push-notifications)；首次拉取若个别文件出现 `403`，多为 `cdn.jsdmirror.com` 瞬时限流，稍后重试或改用 GitHub 原链即可。

</details>
