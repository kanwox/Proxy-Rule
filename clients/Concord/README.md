# Concord

[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

适用于支持 JavaScript 扩展脚本的 [Concord](https://github.com/concord-net/concord) 内核客户端（如 FlClash），仅支持节点平铺订阅。Concord 是 Rust 实现的独立代理内核，配置采用 Clash 格式；本脚本与 Clash 版保持统一的分流策略，并针对 Concord 的字段支持范围做了净化适配。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Concord/ConcordRule.js` |

</div>

---

## 📖 使用方法

1. 打开客户端，进入订阅设置。
2. 选择订阅并编辑其扩展脚本 / 预处理脚本。
3. 填入上方远程导入链接，或复制并贴入 [ConcordRule.js](./ConcordRule.js) 全部内容（便于直接修改顶部可调参数）。
4. 保存并刷新订阅，首次启动时在日志确认规则集下载成功即可。

---

## ✨ 核心特性

- **统一自托管 `.mrs` 规则集**：全部 21 个 `.mrs` 二进制规则集（18 个域名集 + 3 个 IP 集）统一指向本仓 `rules` 分支每日同步编译产物（上游源自 MetaCubeX 与 `AWAvenue-Ads-Rule`，结合本仓自定义补丁构建）；原 5 个流媒体规则集已聚合为 `tv-domain`（`mrs/domain/tv.mrs`），常规规则集每周更新（`RS_INTERVAL = 604800`），广告规则集每日更新（`ADS_INTERVAL = 86400`）。
- **自动分组**：覆盖 23 个国家/地区，同地区节点 ≥2 个自动创建 **Concord 原生 `smart` 智能组**（支持连接失败自动换节点重拨与 1 小时域名粘性，可通过 `REGION_GROUP_TYPE` 切回 `url-test`，或经 `SMART_POLICY_PRIORITY` 自定义节点权重）。
- **连接嗅探**：启用 HTTP/TLS/QUIC 嗅探与 `parse-pure-ip`，还原真实域名分流；`skip-domain` 精简为米家与 Apple Push（`+.push.apple.com`）。
- **DNS 优化**：Fake-IP (ARC) + **`fake-ip-filter-mode: rule`**。`ads-domain`、局域网（含 `.home`）、Captive Portal/NCSI、NTP、运营商认证与 LANCache 等内联 `real-ip` 条目置顶，Apple / Google / Microsoft / AI 随后强制 `fake-ip` 防止国内 CDN 绕过分流。`nameserver-policy` 为 NTP 指定国内明文 IP、为 `.home` / Portal / LANCache 指定 `system://`；默认锁定内置海外代理 DoH 防泄漏（按需可开启 `INHERIT_SUB_DNS`），国内使用 IP-DoH（`223.5.5.5` / `1.12.12.12`），广告域名采用本仓同步编译的 **AWAvenue-Ads-Rule** 并在 DNS 层直接拒答。
- **节点净化**：自动过滤流量/到期等提示节点与 `direct`/`reject`/`dns`/`rematch` 虚拟出站，重名自动编号并同步重写 `dialer-proxy` 引用，为 TLS 节点（`vless`/`vmess`/`trojan`/`anytls`、带 `shadow-tls`/`jls` 的 `ss` 与 `snell`——均按内核要求写入顶层 `client-fingerprint`——以及 XHTTP `download-settings`）补全 Chrome uTLS 指纹（保留 `chrome120`）；同步将 `wireguard`/`masque`/`openvpn` 的 `ip-stack.congestion-controller: bbr3` 回退 `cubic`，严格按 IP 字面量与小写 `udp://`/`tcp://` 过滤 `remote-dns-resolve` DNS 条目，并剔除仅 QUIC v2 的 `shadowquic` 节点及静默移除 `zero-rtt`。
- **字段净化**：静默剔除 Concord 不支持的顶层/分段死键与节点类型/传输/加密/DNS 协议（`type: tailscale` 节点级配置由顶层 `mesh.tailscale` 托管，仅在 `mesh.tailscale.enable: true` 时放行内建 `TAILSCALE` 出站引用；同步清洗 `mesh.tailscale.dialer-proxy`、`ntp.dialer-proxy` 与无效 `GLOBAL` 引用；保留 `tuic-server` 与 DNS `#网卡名` 绑定，剔除不支持的 `ts://`/`tailscale://`/`et://` 等协议），规范化大小写与下划线键名，将 `tun.congestion-controller: bbr3` 回退为 `cubic` 并清除 `tun.gso: false`，过滤非法 `DomainTrie` 模式、异常 hosts 与悬空/自环引用，关闭冗余 `geo-auto-update`。
- **继承与覆写边界清晰**：
  - **原样继承**：客户端/订阅自管设置如 `tun`（仅剔除死键并规范化 `bbr3`/`gso: false`）、`mixed-port`、`allow-lan`、`lan-allowed-ips`、`lan-disallowed-ips`、`listeners` / `tunnels` / `ss-config` / `vmess-config`（并自动清洗悬空的 `rule` 与 `proxy` 引用）、`mode`、`log-level`、`external-controller`、`ntp`、`mitm`、`mesh` 及新版 `memory-watchdog` 等可选键原样透传；`ipv6` 默认开启，若订阅显式设为 `false` 则同步关闭 `dns.ipv6` 且省略 `fake-ip-range6`。
  - **脚本覆写**：统一设置 `basicOptions`（`unified-delay`、`tcp-concurrent`、`find-process-mode: off`、`geo-auto-update: false`、TCP 保活）、`sniffer`、DNS 分流（固定 `dns.listen: 127.0.0.1:1053`，避免 53 端口权限/占用错误）与 `fake-ip-filter-mode: rule`、`rule-providers`、`proxy-groups` 与 `rules`。

---

## ⚠️ 注意事项与排障

> [!WARNING]
> - 规则内置 `IN-TYPE,TUN` + `DST-PORT,853` 阻断以防 DoT 绕过分流；Android 如开启系统「私人 DNS」并设为严格指定主机名可能断网，请改为「自动」或关闭。
> - Concord 不支持在 `proxies` 中使用 `type: tailscale`（脚本会自动剔除），如需加入 tailnet 请使用顶层 `mesh.tailscale` 并设置 `enable: true`；移动端/低内存场景可按需启用 `memory-watchdog` 等可选键（脚本原样透传）。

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

如需调整行为，可修改 [ConcordRule.js](./ConcordRule.js) 头部常量：

<div align="center">

| 参数 | 默认值 | 说明 |
| :---: | :---: | :--- |
| `CDN_PREFIX` | `"https://cdn.jsdmirror.com/gh"` | 规则集与图标的 GitHub 加速镜像前缀（遇并发 403 限流可统一替换） |
| `DEFAULT_IP_VERSION` | `"dual"` | 双栈策略：`dual` / `ipv6-prefer` / `ipv4-prefer` |
| `REGION_GROUP_TYPE` | `"smart"` | 地区组策略类型：`smart`（Concord 原生智能组）或 `url-test` |
| `SMART_POLICY_PRIORITY` | `""` | 可选 `smart` 组节点权重（如 `"IPLC\|IEPL:1.5;x3\|3x:0.5"`；Concord 因子 `>1` 表示优先，与 Surge 相反；留空不输出） |
| `REGION_MIN_NODES` | `2` | 创建地区组的最低节点数量 |
| `RS_INTERVAL` | `604800` | 常规规则集更新周期（秒，默认 7 天） |
| `ADS_INTERVAL` | `86400` | 广告规则集（`ads-domain`）更新周期（秒，默认 1 天） |
| `CN_DNS_DOH` | `["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]` | 国内域名与节点解析默认使用的 IP-DoH 上游 |
| `CN_DNS_PLAIN` | `["223.5.5.5", "119.29.29.29"]` | 引导 DNS（`default-nameserver`）与直连兜底 DNS（`direct-nameserver`） |
| `TEST_URL_PROXY` | `"https://www.gstatic.com/generate_204"` | 地区组延迟探测 URL |
| `PREFER_H3` | `false` | DoH 并发尝试 HTTP/3（UDP 受限环境下建议保持关闭） |
| `BLOCK_QUIC` | `false` | 以 `REJECT-DROP` 阻断非国内流量 UDP 443 迫使回退 TCP（不影响 `cn-domain` 国内直连 QUIC） |
| `INHERIT_SUB_DNS` | `false` | 是否继承无 `fallback` 订阅的 `nameserver`（默认 `false` 锁定海外代理 DoH 防泄漏；企业内网等需使用订阅全局 DNS 时可设为 `true`） |

</div>
