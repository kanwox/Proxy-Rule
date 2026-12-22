[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Concord

适用于支持 JavaScript 覆写脚本的 [Concord](https://github.com/concord-net/concord) 内核客户端（如 FlClash 等），需节点平铺订阅；与 Clash 版保持一致的分流习惯，并针对 Concord 内核做了兼容清理。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
```

## 使用步骤

1. 在客户端的订阅设置中打开扩展脚本或覆写脚本配置。
2. 粘贴上方远程导入链接，或复制 [ConcordRule.js](./ConcordRule.js) 全部内容到本地脚本。
3. 保存并刷新订阅，首次启动后在日志确认规则集下载完成即可。

## 静态 YAML 配置（可选）

如果客户端不支持 JS 覆写，或希望直接通过命令行 `concord -c ConcordRule.yaml` 启动，可使用由脚本单一事实源自动生成的静态配置 [ConcordRule.yaml](./ConcordRule.yaml)（内置香港 / 日本 / 新加坡 / 台湾 / 美国五区原生 `smart` 组与信息节点过滤）：

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.yaml
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.yaml
```

下载后将 `proxy-providers.All.url` 中的 `订阅链接填写处` 替换为真实订阅链接即可使用。

## 主要特点

- **原生 `smart` 智能地区组**：自动识别 23 个常见国家/地区并创建 Concord 原生 `smart` 组，支持失败自动换节点重拨与 1 小时域名粘性，也可随时切回 `url-test`。
- **规则全自托管**：全部 `.mrs` 二进制规则集由本仓每日自动同步编译，流媒体已整合为 `tv-domain`，广告规则每日更新，其余规则每周更新。
- **防泄漏 DNS 与去广告**：采用 Fake-IP 模式，国内外 DNS 自动分流，广告域名在 DNS 层直接拦截，并固定 `dns.listen` 为 `127.0.0.1:1053` 避免 53 端口权限冲突。
- **针对 Concord 自动净化**：静默剔除内核不支持的字段与节点类型，自动规范化配置键名并保留端口、TUN、入站监听等客户端自管设置，减少启动报错与告警。

## 注意事项

- 脚本内置了拦截 TUN 下的 853 端口（DoT）规则以防止绕过分流；Android 用户若开启系统「私人 DNS」并指定了固定主机名，建议改为「自动」或关闭。
- Concord 不支持在 `proxies` 中写入 `type: tailscale`（脚本会自动剔除），如需加入 Tailnet 请改用顶层 `mesh.tailscale` 并启用。

<details>
<summary>进阶配置与可调参数</summary>

如需微调行为，可改用本地脚本并修改 [ConcordRule.js](./ConcordRule.js) 顶部常量：

| 参数 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `CDN_PREFIX` | `"https://cdn.jsdmirror.com/gh"` | 规则集与图标镜像前缀，遇到 `403` 限流可整体替换 |
| `DEFAULT_IP_VERSION` | `"dual"` | 双栈策略：`dual` / `ipv6-prefer` / `ipv4-prefer` |
| `REGION_GROUP_TYPE` | `"smart"` | 地区组策略类型：`smart` 或 `url-test` |
| `SMART_POLICY_PRIORITY` | `""` | `smart` 组节点权重，如 `"IPLC\|IEPL:1.5;x3\|3x:0.5"`（大于 1 优先） |
| `REGION_MIN_NODES` | `2` | 自动创建地区组的最低节点数 |
| `RS_INTERVAL` | `604800` | 常规规则集更新周期（秒，默认 7 天） |
| `ADS_INTERVAL` | `86400` | 广告规则集 `ads-domain` 更新周期（秒，默认 1 天） |
| `CN_DNS_DOH` | `223.5.5.5` / `1.12.12.12` DoH | 国内域名与默认节点解析使用的加密 DNS |
| `CN_DNS_PLAIN` | `223.5.5.5` / `119.29.29.29` | 引导 DNS 与直连兜底明文 DNS |
| `TEST_URL_PROXY` | `gstatic.com/generate_204` | 地区组延迟探测地址 |
| `PREFER_H3` | `false` | DoH 尝试 HTTP/3，UDP 受限环境建议关闭 |
| `BLOCK_QUIC` | `false` | 阻断境外 UDP 443 回退 TCP（不影响国内直连） |
| `INHERIT_SUB_DNS` | `false` | 是否继承无 `fallback` 订阅的全局 DNS（默认关闭防泄漏） |

**自定义国内直连域名解析**：少数冷门国内站点若未被 `cn-domain` 收录而分配到海外 CDN，可在 `params.dns["nameserver-policy"]` 中补充：

```js
"+.example-cn-site.com": [...CN_DNS_DOH],
```

</details>
