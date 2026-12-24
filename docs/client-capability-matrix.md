[← 返回首页](../README.md) · [工作原理](./architecture.md) · [规则集目录](../rules/README.md)

# 客户端支持说明

本页记录 9 款客户端的最低版本、规则格式、去广告与 DNS 策略及 QUIC 行为差异。所有远程规则由本仓库每日更新的 `rules` 分支提供。

## 快速对照

| 客户端 | 最低版本 | 规则格式 | 去广告 | QUIC 策略 |
| :--- | :--- | :--- | :--- | :--- |
| **Clash** | mihomo 1.19.29+ | `.mrs` | DNS + 规则 | 默认放行（可开） |
| **Concord** | Concord 内核 | `.mrs` | DNS + 规则 | 默认放行（可开） |
| **Stash** | iOS 3.6+ / macOS 4.3+ | `.mrs` | DNS + 规则 | 仅拦截代理 |
| **Egern** | 2.20.0+（Apple 平台） | Egern YAML | DNS + 规则 | TCP 拦 / UDP 放 |
| **Surge** | iOS 5.14.6+ | `DOMAIN-SET` | 预匹配拒答 | S5 拦截 / S6 自适应 |
| **Surfboard** | Android 2.36.0+ | `DOMAIN-SET` | DNS 黑洞 + 规则 | 规则层阻断 |
| **Loon** | iOS 3.2.5+ | Surge list | DNS + 规则 | 仅拦截代理 |
| **Shadowrocket** | iOS 2.2.80+ | `DOMAIN-SET` | 预匹配拒答 | 仅拦截代理 |
| **Quantumult X** | 1.5.2+（推 1.5.6+） | QX 原生 list | DNS + 规则 | 全局阻断（可关） |

## 各客户端支持详情

### Clash

- **最低版本**：mihomo ≥ 1.19.29（完整配置使用 `override-expr` 需 1.19.29+，覆写脚本需 ≥ 1.19.28，推荐 ≥ 1.19.35），适用 Clash Verge Rev、Clash Party 等内核客户端及命令行运行。
- **使用格式**：
  - **覆写脚本（`ClashRule.js`）**：接入节点平铺订阅，按订阅动态建组（至多 23 个地区），支持脚本级节点清洗、指纹补全与顶部参数调整。
  - **完整配置（`ClashRule.yaml`）**：通过 `proxy-providers` 接入订阅，内置香港 / 日本 / 新加坡 / 台湾 / 美国五区 `url-test` 组；通过 `override-expr` 为未指定指纹的 TLS / REALITY 节点条件注入 `client-fingerprint: chrome`，并为未设 `ip-version` 的节点补全 `dual`。
- **规则格式**：使用本仓 `mrs/{domain,ip}/*.mrs` 二进制规则（21 个域名集含 `synology`、国内分发直连集 `games-download-cn` / `apple-cn` / `microsoft-cn` 与聚合 `tv-domain`，外加 3 个 IP 集），关闭 `geo-auto-update`。
- **去广告与 DNS**：在 DNS 层通过 `rcode://name_error` 拒答广告域，默认每 24 小时更新；默认使用国内 IP-DoH + 海外代理 DoH，NTP 域名定向明文国内 DNS，脚本版可自动识别订阅中的私有 DNS 并定向绑定节点域名解析；支持 `#h3=true` 与 `quic://`，**不支持 `h3://` scheme**。
- **QUIC 与注意点**：默认放行 QUIC（脚本版可开启 `BLOCK_QUIC` 仅阻断境外 UDP/443）；Android 端建议关闭系统“严格私人 DNS”。

### Concord

- **最低版本**：Concord 内核客户端（上游 `concord-net/concord`，如 FlClash 等）及命令行运行。
- **使用格式**：
  - **覆写脚本（`ConcordRule.js`）**：接入节点平铺订阅，按订阅动态建组（至多 23 个地区），默认原生 `smart`（支持 `SMART_POLICY_PRIORITY`，也可切为 `url-test`），并清理不兼容字段与异常 hosts 环路。
  - **完整配置（`ConcordRule.yaml`）**：通过 `proxy-providers` 接入订阅，内置香港 / 日本 / 新加坡 / 台湾 / 美国五区原生 `smart` 组；REALITY 节点需在订阅中自带 `client-fingerprint`。
- **规则格式**：同 Clash，使用本仓 `mrs/{domain,ip}/*.mrs` 二进制规则（21 个域名集与 3 个 IP 集），关闭 `geo-auto-update`。
- **去广告与 DNS**：同 Clash，DNS 层拦截广告（每 24 小时更新），支持 `#h3=true` 与 `quic://`，**不支持 `h3://` scheme**；脚本版过滤内核不支持的 DNS 协议前缀并自动提取订阅私有 DNS 解析节点域名。
- **QUIC 与注意点**：默认放行 QUIC（脚本版可开启 `BLOCK_QUIC`）；固定 `dns.listen` 为 `127.0.0.1:1053`。

### Stash

- **最低版本**：iOS / iPadOS / tvOS 3.6+、macOS 4.3+（`pre-matching` 需 5.0+，`smart` 组与 `REJECT` 重试风暴自动升级需 5.1+）。
- **规则格式**：使用本仓 `mrs/{domain,ip}/*.mrs` 二进制规则（21 个域名集含 `synology`、国内分发直连集 `games-download-cn` / `apple-cn` / `microsoft-cn` 与聚合 `tv-domain`，外加 3 个 IP 集）；`cn-ip` 显式保留 `no-resolve` 避免移动端同步解析阻塞。
- **去广告与 DNS**：DNS 层通过 `rcode://name_error` 拦截广告，规则层使用 `REJECT,no-track`（每 24 小时更新）；采用 2 路加密 DNS 并发解析（含 DoH3），局域网与门户域名交给 `system`，NTP 域名定向明文国内 DNS。
- **QUIC 与注意点**：默认拦截代理出站 QUIC、放行直连 QUIC；固定 5 大地区组且全部策略组开启 `lazy: true`；**空地区组会静默降级为 `DIRECT`**，订阅不含香港节点时须切换 `代理` 首选或删减空地区组；Tunnel IPv6 需在客户端界面手动开启。

### Egern

- **最低版本**：`2.20.0+`（需支持 `smart` 策略组、`hidden` / `flatten` 载体组与 `proxy_nameservers`；系统需 iOS / iPadOS 16+、macOS 13+ Apple Silicon 或 visionOS 1.0+）。
- **规则格式**：全部 22 条规则统一采用本仓原生 `egern/*.yaml`（含 `synology`、国内分发直连集 `games-download-cn` / `apple-cn` / `microsoft-cn`、聚合 `tv`、`cn` 与 `cn-ip`）。
- **去广告与 DNS**：`dns.forward` 使用 `egern/ads.yaml` 拒绝广告（24 小时更新），`egern/synology.yaml`、国内分发直连集与 `egern/cn.yaml` 走国内加密 DNS（启用 `h3://` + DoH），NTP 与局域网/门户域名走 `bootstrap`（含系统与国内公共 DNS）/ `system`，海外查询仅用 DoH 经 `代理`；`dns.block_ips` 仅拦截 `0.0.0.0`。
- **QUIC 与注意点**：遵循原生三层 `block_quic` 默认策略——TCP 代理默认拦截 QUIC，UDP 代理默认放行；隐藏载体组 `订阅节点`（`hidden: true`）通过 `flatten: true` 供 `静态` 与 5 大 `smart` 地区组复用；同时配置 `bypass_tunnel_proxy` 与 `vif_excluded_routes`。

### Surge

- **最低版本**：iOS 5.14.6+ / Mac 5.10.3+（Mac 图标需 6.5.0+，`category=` 需 iOS 5.23+ / Mac 6.10+；Surge Mac 6.11+ / iOS 6.0+ 自动切换自适应 QUIC）。
- **规则格式**：20 个域名规则集使用原生 `DOMAIN-SET`（本仓 `domain-set/*.list`，开启 `extended-matching`），`telegram-ip` 与 `cn-ip` 使用 `RULE-SET`（本仓 `surge/*.list`）；局域网使用内置 `SYSTEM` / `LAN` 规则集，关闭 `disable-geoip-db-auto-update`。
- **去广告与 DNS**：广告规则采用 `DOMAIN-SET` 配合 `pre-matching` 预匹配拒答（24 小时更新）并关闭拒绝错误页；加密 DNS 启用 `h3://` 与 DoH 兜底，局域网与门户域名定向 `server:system`，NTP 域名定向明文国内 DNS。
- **QUIC 与注意点**：通过 `#!REQUIREMENT CORE_VERSION>=6011000` 自动适配 Surge 5（`all-proxy`）与 Surge Mac 6.11+ / iOS 6.0+（`per-policy` 自适应）；Surge iOS 的 `smart` 组需要有效订阅授权，无授权请改为 `url-test`。

### Surfboard

- **最低版本**：Android 2.36.0+（`update-interval` 始于 2.35.0，`encrypted-dns-server` 始于 2.36.0，`#!include` 始于 2.37.0）。
- **规则格式**：20 个域名集使用原生 `DOMAIN-SET`（本仓 `domain-set/*.list`），IP 规则使用本仓 `surge/telegram-ip.list` 与带 `no-resolve` 的 `surge/cn-ip-no-resolve.list`；内置 Android Captive Portal 探测域直连。
- **去广告与 DNS**：`[Host]` 使用 `DOMAIN-SET` 映射 `0.0.0.0, ::` 做 IPv4 / IPv6 双栈 DNS 层黑洞（无原生 `NXDOMAIN` 与 `pre-matching`），配合规则层纯域名 `DOMAIN-SET` 拦截（24 小时更新）；加密 DNS 启用 `h3://` 与 DoH，局域网与门户域名定向 `server:system`，NTP 域名定向明文国内 DNS。
- **QUIC 与注意点**：规则层阻断 YouTube 与兜底流量的 QUIC 回落 TCP；不支持图标、`extended-matching`、`pre-matching` 与 `FINAL dns-failed`。

### Loon

- **最低版本**：iOS 3.2.5 (789)+ / macOS / tvOS。
- **规则格式**：22 条远程规则统一使用本仓 `surge/*.list`（大陆直连使用 `surge/cn.list` 与 `surge/cn-ip.list`）。
- **去广告与 DNS**：开启 `domain-reject-mode = DNS` 与 `dns-reject-mode = NXDOMAIN`，命中广告域名时在 DNS 层直接返回空记录；加密 DNS 启用 `doh3-server` 与 2 路 `doh-server`，`system` 作为失败回落，NTP 域名定向明文国内 DNS。
- **QUIC 与注意点**：在 `[Remote Proxy]` 订阅行启用 `block-quic=true`（仅拦截代理出站 QUIC）；本地 `[Rule]` 优先于 `[Remote Rule]`。

### Shadowrocket

- **最低版本**：iOS 2.2.80+（推荐 2.2.93+）/ macOS / tvOS。
- **规则格式**：20 个域名集使用原生 `DOMAIN-SET`（本仓 `domain-set/*.list`），`telegram-ip` 与 `cn-ip` 使用 `RULE-SET`（本仓 `surge/*.list`）；远程规则不支持配置更新周期。
- **去广告与 DNS**：规则层通过纯域名 `DOMAIN-SET` 配合 `REJECT,pre-matching` 预匹配拦截广告；DNS 采用 `h3://` 与 `#no-h3` DoH 并发，明文 DNS 放在 `fallback-dns-server`，局域网与门户域名定向 `server:system`，NTP 域名定向明文国内 DNS。
- **QUIC 与注意点**：`block-quic = all-proxy` 仅阻断代理出站 QUIC；配置按节点名正则自动筛选客户端节点池，无需在配置中填写订阅链接。

### Quantumult X

- **最低版本**：1.5.2+（推荐 1.5.6 (925)+ 实现快速 TCP 回退）；1.8.0+ 需 iOS 15+ / macOS (Apple Silicon) / tvOS。
- **规则格式**：23 条远程规则使用本仓原生 `quantumult-x/*.list`（`HOST` / `HOST-SUFFIX` / `IP-CIDR` / `IP6-CIDR`），**全部启用 `opt-parser=false`** 直读；局域网私网 IP 使用本仓自托管无回环 `quantumult-x/private-ip.list`，与 `telegram-ip.list`、`cn-ip.list` 一同置于 `[filter_remote]` 末尾（`cn.list` 之后），构建阶段禁止输出 `no-resolve` 与回环网段。
- **去广告与 DNS**：开启 `dns_reject_domain_behavior = nxdomain` 在 DNS 层拦截广告（24 小时更新）；`doh-server` 配合 `prefer-doh3` 优先使用 DoH3，局域网与门户域名定向 `system`，NTP 域名定向明文国内 DNS。
- **QUIC 与注意点**：`udp_drop_list = QUIC` 会在隧道内全局阻断 QUIC（含国内直连，可按需注释关闭）；策略组默认匹配标签 `^All$`，多订阅用户需同步调整；`resource_parser_url` 锁定 Commit SHA；建议在客户端设置中开启「分流匹配优化」。

## 通用约定

1. **防止本机流量回环**
   除 Quantumult X 外，其余 8 端均在规则顶部拦截 `127.0.0.0/8`、`0.0.0.0/32`、`::1/128`、`::/128` 并附加 `no-resolve`，防止本机流量进入代理死循环。Quantumult X 语法不支持 `no-resolve`，回环段由 `excluded_routes`、`dns_exclusion_list` 与 `circumvent-*-answer` 隔离；局域网私网 IP 通过自托管无回环 `quantumult-x/private-ip.list`（构建阶段以 CIDR 差集剔除全部回环与未指定网段）在 `cn.list` 之后匹配。
2. **大陆 IP 何时附加 `no-resolve`**
   Clash、Concord、Egern、Surge、Loon、Shadowrocket 与 Quantumult X 对大陆 IP 不加 `no-resolve`，使未被域名表收录的国内站点按解析出的 IP 直连。Stash 与 Surfboard 显式保留 `no-resolve` 避免解析阻塞，其中 Surfboard 使用本仓的 `surge/cn-ip-no-resolve.list`。
3. **`real-ip` 白名单不等于直连**
   各端的 `fake-ip-filter` / `always-real-ip` / `real-ip` / `real_ip_domains` / `dns_exclusion_list` 仅决定 DNS 阶段返回真实 IP 而不返回 Fake-IP，不改变最终分流策略（例如 `*.xboxlive.com` 返回真实 IP，流量仍按规则表归入对应业务或代理策略组，不会因此自动直连）。
4. **业务组默认出口**
   全端 `Apple` 与 `Microsoft` 组默认直连（`DIRECT` / `direct` / `直连`）；Clash 与 Concord 的 `AI` 组默认指向 `美国`，其余 7 端 `AI` 组默认指向 `代理`（首次使用建议切换至非香港地区）。
