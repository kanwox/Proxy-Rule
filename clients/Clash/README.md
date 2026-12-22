[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Clash

适用于支持 JavaScript 覆写脚本的 mihomo 内核客户端（如 Clash Verge Rev、Clash Party 等），需节点平铺订阅；内核最低 `1.19.27`，推荐 `1.19.35` 及以上。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
```

## 使用步骤

1. 在客户端的「扩展脚本」或「覆写」页面新建远程脚本，粘贴上方任一链接（或复制 [ClashRule.js](./ClashRule.js) 内容到本地脚本）。
2. 将该脚本绑定到你的节点订阅并保存。
3. 刷新订阅，首次启动后在日志中确认规则集下载完成即可。

## 静态 YAML 配置（可选）

如果客户端不支持 JS 覆写，或希望直接通过命令行 `mihomo -f ClashRule.yaml` 启动，可使用由脚本单一事实源自动生成的静态配置 [ClashRule.yaml](./ClashRule.yaml)（内置香港 / 日本 / 新加坡 / 台湾 / 美国五区 `url-test` 与信息节点过滤）：

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.yaml
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.yaml
```

下载后将 `proxy-providers.All.url` 中的 `订阅链接填写处` 替换为真实订阅链接即可使用。

## 主要特点

- **按地区自动测速**：识别 23 个常见国家/地区，同地区达到 2 个节点时自动生成原生 `url-test` 测速组，同时过滤流量、到期等提示节点。
- **规则全自托管**：全部 `.mrs` 二进制规则集由本仓每日自动同步编译，流媒体已整合为 `tv-domain`，广告规则每日更新，其余规则每周更新。
- **防泄漏 DNS 与去广告**：采用 Fake-IP 模式，国内外 DNS 自动分流，广告域名在 DNS 层直接拦截，局域网与系统对时域名直连不异常。
- **节点自动清理**：自动处理重名节点、清理失效引用与成环配置，并为常见 TLS 节点补全 Chrome 指纹，默认开启 IPv6（尊重订阅中的显式关闭）。

## 注意事项

- 脚本内置了拦截 TUN 下的 853 端口（DoT）规则以防止绕过分流；Android 用户若开启系统「私人 DNS」并指定了固定主机名，建议改为「自动」或关闭。
- 首次启动需要同时拉取规则集与国旗图标，如遇 `cdn.jsdmirror.com` 临时返回 `403`，稍等几分钟重试或修改脚本顶部的 `CDN_PREFIX` 换用其他镜像即可。

<details>
<summary>进阶配置与可调参数</summary>

如需微调行为，可改用本地脚本并修改 [ClashRule.js](./ClashRule.js) 顶部常量：

| 参数 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CDN_PREFIX` | `"https://cdn.jsdmirror.com/gh"` | 规则集与图标镜像前缀，限流时可整体替换 |
| `DEFAULT_IP_VERSION` | `"dual"` | 双栈策略：`dual` / `ipv6-prefer` / `ipv4-prefer` |
| `REGION_MIN_NODES` | `2` | 自动创建地区测速组的最低节点数 |
| `RS_INTERVAL` | `604800` | 常规规则集更新周期（秒，默认 7 天） |
| `ADS_INTERVAL` | `86400` | 广告规则集 `ads-domain` 更新周期（秒，默认 1 天） |
| `CN_DNS_DOH` | `223.5.5.5` / `1.12.12.12` DoH | 国内域名与默认节点解析使用的加密 DNS |
| `CN_DNS_PLAIN` | `223.5.5.5` / `119.29.29.29` | 引导 DNS 与直连兜底明文 DNS |
| `TEST_URL_PROXY` | `gstatic.com/generate_204` | 地区组延迟测速地址 |
| `PREFER_H3` | `false` | DoH 尝试 HTTP/3，UDP 受限网络建议关闭 |
| `BLOCK_QUIC` | `false` | 阻断境外 UDP 443 回退 TCP（不影响国内直连） |
| `INHERIT_SUB_DNS` | `false` | 是否继承无 `fallback` 订阅的全局 DNS（默认关闭防泄漏） |

**自定义国内直连域名解析**：少数冷门国内站点若未被 `cn-domain` 收录而分配到海外 CDN，可在 `params.dns["nameserver-policy"]` 中补充：

```js
"+.example-cn-site.com": [...CN_DNS_DOH],
```

</details>
