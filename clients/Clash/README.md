# Clash

[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

适用于支持 JavaScript 扩展脚本 / 覆写的 mihomo 内核客户端（内核最低需 ≥ 1.19.27，推荐 ≥ 1.19.34；仅支持节点平铺订阅），如 Clash Verge Rev、Clash Party、FlClash 等。推荐新版本包含 Snell v6 支持、TLS 安全修复（CVE-2026-97031）、重载保留 Fake-IP 池状态及 DoH 拨号并发上限等改进。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Clash/ClashRule.js` |

</div>

---

## 📖 使用方法

支持**远程链接导入**与**本地粘贴**两种方式（不同客户端入口名分别为「扩展脚本」或「覆写」）：

1. **远程导入（推荐）**：在客户端的脚本 / 覆写管理中新建远程脚本，填入上方直达或镜像链接并绑定到对应订阅。
2. **本地粘贴**：在订阅设置中新建或编辑扩展脚本 / 覆写，复制并贴入 [ClashRule.js](./ClashRule.js) 全部内容（便于直接修改顶部可调参数）。
3. 保存并刷新订阅，首次启动时在日志确认规则集下载成功即可。

---

## ✨ 核心特性

- **统一自托管 `.mrs` 规则集**：全部 21 个 `.mrs` 二进制规则集（18 个域名集 + 3 个 IP 集）统一指向本仓 `rules` 分支每日同步编译产物（上游源自 MetaCubeX 与 `AWAvenue-Ads-Rule`，结合本仓自定义补丁构建）；原 5 个流媒体规则集已聚合为 `tv-domain`（`mrs/domain/tv.mrs`），常规规则集每周更新（`RS_INTERVAL = 604800`），广告规则集每日更新（`ADS_INTERVAL = 86400`）。
- **自动分组**：覆盖 23 个国家/地区，同地区节点 ≥2 个自动创建测速组（仅使用官方 mihomo 原生 `url-test`，无需第三方 Smart 分支）。
- **连接嗅探**：启用 HTTP/TLS/QUIC 嗅探与 `parse-pure-ip`，仅跳过官方最小 `skip-domain`（`Mijia Cloud`、`+.push.apple.com`），确保纯 IP 连接正确还原域名。
- **DNS 优化**：Fake-IP (ARC) + `fake-ip-filter-mode: rule`。`ads-domain`、局域网（含 `.home`）、Captive Portal/NCSI、NTP、运营商认证与 LANCache 等内联 `real-ip` 条目置顶，确保广告域在 DNS 层直接拒答且局域网/对时不异常；Apple / Google / Microsoft / AI 随后强制 `fake-ip` 防止国内 CDN 绕过分流。`nameserver-policy` 为 NTP 指定国内明文 IP、为 `.home` / Portal / LANCache 指定 `system://`；默认锁定内置海外代理 DoH 防泄漏（需继承无 `fallback` 订阅 `nameserver` 时可开启 `INHERIT_SUB_DNS`），国内使用 IP-DoH（`223.5.5.5` / `1.12.12.12`）。
- **广告拦截**：广告规则集采用本仓同步编译的 `AWAvenue-Ads-Rule`（`.mrs` 格式，`interval: 86400`），兼顾国内外应用广告 SDK 与低误杀率，并在 DNS 层直接拒答。
- **节点净化**：自动过滤流量/到期等提示节点与 `direct`/`reject`/`dns`/`rematch` 虚拟出站，重名自动编号，为 VLESS / VMess / Trojan / AnyTLS、带 TLS 插件的 Shadowsocks（`shadow-tls` / `jls` / `restls`，按内核要求写入顶层 `client-fingerprint`）、带 TLS 混淆的 Snell 以及 XHTTP `download-settings` 补全 Chrome uTLS 指纹（并规范化废弃指纹名）；同步清理 `sub-rules` 及 `listeners` / `tunnels` / `ntp` / `rule-providers` 悬空引用、断开自动组间接 `dialer-proxy` 自环，并显式关闭冗余的 `geo-auto-update`。
- **IPv6 默认开启**：与其他端一致；订阅显式 `ipv6: false` 则同步关闭 `dns.ipv6` 并省略 `fake-ip-range6`，纯 IPv4 环境如遇异常可显式关闭。

---

## ⚠️ 注意事项与排障

> [!WARNING]
> 规则内置 `IN-TYPE,TUN` + `DST-PORT,853` 阻断以防 DoT 绕过分流；Android 如开启系统「私人 DNS」并设为严格指定主机名可能断网，请改为「自动」或关闭。

### GeoDNS 权衡与自定义国内分流

> [!NOTE]
> 为防 DNS 泄漏，未命中 `cn-domain` 的域名默认经海外代理 DoH 解析，再由无 `no-resolve` 的 `cn-ip` 判直连；少数未收录在 `cn-domain` 且按解析器地理位置分配 CDN 的冷门国内站点可能分到海外节点。如需直连就近解析，可在 `params.dns["nameserver-policy"]` 中补充（置于 `"rule-set:cn-domain"` 前或并列）：
>
> ```js
> "+.example-cn-site.com": [...CN_DNS_DOH],
> ```

### 镜像限流排障

> [!TIP]
> 首次启动同时拉取规则集与国旗图标时，`cdn.jsdmirror.com` 偶发短时并发 403 限流；等待数分钟重试，或在脚本顶部修改 `CDN_PREFIX` 切换其他 GitHub 加速镜像即可。

---

## ⚙️ 参数微调

如需调整行为，可在本地脚本中修改 [ClashRule.js](./ClashRule.js) 头部常量：

<div align="center">

| 参数 | 默认值 | 说明 |
| :---: | :---: | :--- |
| `CDN_PREFIX` | `"https://cdn.jsdmirror.com/gh"` | 规则集与图标的 GitHub 加速镜像前缀（遇并发 403 限流可统一替换） |
| `DEFAULT_IP_VERSION` | `"dual"` | 节点双栈策略：`dual` / `ipv6-prefer` / `ipv4-prefer` |
| `REGION_MIN_NODES` | `2` | 创建地区测速组的最低节点数量 |
| `RS_INTERVAL` | `604800` | 常规规则集更新周期（秒，默认 7 天） |
| `ADS_INTERVAL` | `86400` | 广告规则集（`ads-domain`）更新周期（秒，默认 1 天） |
| `CN_DNS_DOH` | `["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]` | 国内加密 DNS（IP-DoH，用于 `cn-domain` 与默认节点解析） |
| `CN_DNS_PLAIN` | `["223.5.5.5", "119.29.29.29"]` | 国内明文 IP DNS（用于 `default-nameserver` 与 `direct-nameserver`） |
| `TEST_URL_PROXY` | `"https://www.gstatic.com/generate_204"` | 地区 `url-test` 测速地址（期望状态码 204） |
| `PREFER_H3` | `false` | DoH 并发尝试 HTTP/3（UDP 受限网络建议保持 `false`） |
| `BLOCK_QUIC` | `false` | 以 `REJECT-DROP` 阻断非国内流量 UDP 443 迫使回退 TCP（不影响 `cn-domain` 国内直连 QUIC） |
| `INHERIT_SUB_DNS` | `false` | 是否继承无 `fallback` 订阅的 `nameserver`（默认 `false` 锁定海外代理 DoH 防泄漏；企业内网等需使用订阅全局 DNS 时可设为 `true`） |

</div>
