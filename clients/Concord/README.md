[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Concord

适用于支持 JavaScript 覆写脚本的 [Concord](https://github.com/concord-net/concord) 内核客户端（如 FlClash 等），需节点平铺订阅；与 Clash 版保持一致的分流习惯，并针对 Concord 内核做了兼容清理。

## 导入链接

```text
# CDN 镜像（国内推荐）
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js

# GitHub 直链
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
```

## 使用步骤

1. 在客户端的订阅设置中打开扩展脚本或覆写脚本配置。
2. 填入上方远程导入链接，或复制 [ConcordRule.js](./ConcordRule.js) 全部内容到本地脚本。
3. 保存并刷新订阅，首次启动后在日志确认规则集下载完成即可。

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

- `CDN_PREFIX`（默认 `"https://cdn.jsdmirror.com/gh"`）：规则集与图标镜像前缀，遇到 `cdn.jsdmirror.com` 临时 `403` 限流时可整体替换。
- `DEFAULT_IP_VERSION`（默认 `"dual"`）：双栈偏好，可选 `dual`、`ipv6-prefer`、`ipv4-prefer`。
- `REGION_GROUP_TYPE`（默认 `"smart"`）：地区组类型，可选 `smart` 或 `url-test`。
- `SMART_POLICY_PRIORITY`（默认 `""`）：`smart` 组节点权重，如 `"IPLC|IEPL:1.5;x3|3x:0.5"`（Concord 中大于 1 表示优先，留空不输出）。
- `REGION_MIN_NODES`（默认 `2`）：自动创建地区组所需的最低节点数。
- `RS_INTERVAL`（默认 `604800`）：常规规则集更新间隔（秒，默认 7 天）。
- `ADS_INTERVAL`（默认 `86400`）：广告规则集 `ads-domain` 更新间隔（秒，默认 1 天）。
- `CN_DNS_DOH` / `CN_DNS_PLAIN`：国内加密 DNS 与引导/直连明文 DNS 列表。
- `TEST_URL_PROXY`（默认 `"https://www.gstatic.com/generate_204"`）：地区组延迟探测地址。
- `PREFER_H3`（默认 `false`）：是否为 DoH 尝试 HTTP/3，UDP 受限网络建议关闭。
- `BLOCK_QUIC`（默认 `false`）：是否阻断境外 UDP 443 迫使回退 TCP（不影响国内直连）。
- `INHERIT_SUB_DNS`（默认 `false`）：是否继承无 `fallback` 订阅的全局 `nameserver`，默认锁定海外代理 DoH 防止泄漏。

**自定义国内直连域名解析**：少数冷门国内站点若未被 `cn-domain` 收录而分配到海外 CDN，可在 `params.dns["nameserver-policy"]` 中补充：

```js
"+.example-cn-site.com": [...CN_DNS_DOH],
```

</details>
