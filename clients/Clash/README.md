[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Clash

适用于 mihomo 内核客户端（如 Clash Verge Rev、Clash Party 等）及命令行运行；覆写脚本最低 `1.19.28`，完整配置最低 `1.19.29`，均推荐 `1.19.35` 及以上。同时提供覆写脚本（`ClashRule.js`）与完整配置（`ClashRule.yaml`）两种格式。

## 覆写脚本（ClashRule.js）

适用于支持 JavaScript 覆写且使用节点平铺订阅的客户端。

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
```

**使用步骤**

1. 在客户端的「扩展脚本」或「覆写」页面新建远程脚本，粘贴上方任一链接（或复制 [ClashRule.js](./ClashRule.js) 内容到本地脚本）。
2. 将该脚本绑定到节点订阅并保存。
3. 刷新订阅，等待规则集下载完成即可使用。

## 完整配置（ClashRule.yaml）

适用于直接导入完整配置或命令行启动（`mihomo -f ClashRule.yaml`），通过 `proxy-providers` 接入订阅。

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.yaml
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.yaml
```

**使用步骤**

1. 下载并打开 [ClashRule.yaml](./ClashRule.yaml)。
2. 将 `proxy-providers.All.url` 中的 `订阅链接填写处` 替换为真实订阅链接。
3. 导入客户端启用，或使用 `mihomo -f ClashRule.yaml` 启动（命令行运行如需通过面板手动切换策略组，请自行在顶层补充 `external-controller: 127.0.0.1:9090` 与 `secret`）。

## 主要特点

- **按地区自动测速**：自动过滤流量、到期等提示节点；覆写脚本识别 23 个常见国家/地区（同地区达 2 个节点时自动创建 `url-test` 组），完整配置内置香港 / 日本 / 新加坡 / 台湾 / 美国五区 `url-test` 组。
- **自托管规则集**：全部 `.mrs` 二进制规则集由本仓每日编译更新，流媒体使用聚合规则集 `tv-domain`，游戏平台与 Apple / Microsoft 中国大陆分发直连，广告规则每日更新，其余规则每周更新。
- **防泄漏 DNS 与去广告**：采用 Fake-IP 模式，国内外 DNS 分流，广告域名在 DNS 层拒答，局域网、Captive Portal / LANCache 与系统对时域名直连；覆写脚本自动提取订阅中的私有 DNS 定向解析节点域名。
- **指纹与节点处理**：默认开启 IPv6；完整配置通过 `proxy-providers.All.override.override-expr` 为未设 `ip-version` 的节点条件注入 `dual`、为未设 `client-fingerprint` 的 TLS / REALITY 节点条件注入 `chrome`；覆写脚本同时支持重名节点处理、失效引用与成环清理及逐节点补全指纹。

## 注意事项

- 内置拦截 TUN 下 853 端口（DoT）的规则以防止绕过分流；Android 用户若开启系统「私人 DNS」并指定固定主机名，建议改为「自动」或关闭。
- 使用完整配置（`ClashRule.yaml`）且订阅不含香港或美国节点时，请在面板中按需手动切换 `代理` 或 `AI` 出口（`代理` 首位为 `香港`，空组会触发 `REJECT` 并影响 `#代理` 境外 DNS 解析）。
- 首次启动并发拉取规则集与国旗图标时，如遇 `cdn.jsdmirror.com` 返回 `403`，稍后重试；覆写脚本可修改顶部 `CDN_PREFIX`，完整配置可批量替换规则与图标链接前缀。

<details>
<summary>覆写脚本可调参数</summary>

如需微调覆写脚本行为，可改用本地脚本并修改 [ClashRule.js](./ClashRule.js) 顶部常量：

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
| `TCP_CONCURRENT` | `true` | 多 IP 并发建连竞速，共享入口专线或弱路由环境可关闭 |
| `INHERIT_SUB_DNS` | `false` | 是否继承无 `fallback` 订阅的全局 DNS（默认关闭防泄漏） |
| `DNS_LISTEN` | `"127.0.0.1:1053"` | 本地 DNS 监听地址 |

**自定义国内直连域名**：少数国内站点若未被 `cn-domain` 收录，需同时在 `fake-ip-filter`、`nameserver-policy` 与 `rules` 中补充，避免仍命中 `MATCH,fake-ip` 或落入 `兜底` 代理组：

```js
// 1. params.dns["fake-ip-filter"]（置于 RULE-SET,apple-domain,fake-ip 之前）
"DOMAIN-SUFFIX,example-cn-site.com,real-ip",

// 2. params.dns["nameserver-policy"]（置于 mergeOrderedPolicy 尾段）
"+.example-cn-site.com": [...CN_DNS_DOH],

// 3. params.rules（置于 RULE-SET,cn-domain,DIRECT 附近）
"DOMAIN-SUFFIX,example-cn-site.com,DIRECT",
```

</details>
