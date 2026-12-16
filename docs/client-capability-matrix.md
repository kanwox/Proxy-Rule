[← 返回首页](../README.md) · [工作原理](./architecture.md) · [规则集目录](../rules/README.md)

# 客户端支持说明

本页集中记录 9 款客户端的最低版本、规则格式、去广告与 DNS 策略以及 QUIC 行为差异，方便查阅和排障。所有远程规则均由本仓库每日自动更新的 `rules` 分支提供。

## 快速对照

| 客户端 | 最低版本 | 规则格式 | 去广告 | QUIC 策略 |
| :--- | :--- | :--- | :--- | :--- |
| **Clash** | mihomo 1.19.27+ | `.mrs` | DNS + 规则 | 默认放行（可开） |
| **Concord** | Concord 内核 | `.mrs` | DNS + 规则 | 默认放行（可开） |
| **Stash** | iOS 3.6+ / macOS 4.3+ | `.mrs` | DNS + 规则 | 仅拦截代理 |
| **Egern** | 全 Apple 平台 | Egern YAML | DNS + 规则 | TCP 拦 / UDP 放 |
| **Surge** | iOS 5.14.6+ | `DOMAIN-SET` | 预匹配拒答 | S5 拦截 / S6 自适应 |
| **Surfboard** | Android 2.36.0+ | `DOMAIN-SET` | DNS 黑洞 + 规则 | 规则层阻断 |
| **Loon** | iOS 3.2.5+ | Surge list | DNS + 规则 | 仅拦截代理 |
| **Shadowrocket** | iOS 2.2.73+ | `DOMAIN-SET` | 预匹配拒答 | 仅拦截代理 |
| **Quantumult X** | 1.5.2+（推 1.5.6+） | QX 原生 list | DNS + 规则 | 全局阻断（可关） |

## 各客户端支持详情

### Clash

- **最低版本**：mihomo ≥ 1.19.27（推荐 ≥ 1.19.34），适用 Clash Verge Rev、Clash Party 等内核客户端。
- **规则格式**：使用本仓 `mrs/{domain,ip}/*.mrs` 二进制规则（18 个域名集含 `synology` 与聚合 `tv-domain`，外加 3 个 IP 集），关闭 `geo-auto-update`。
- **去广告与 DNS**：在 DNS 层通过 `rcode://name_error` 拒答广告域，默认每 24 小时更新（`ADS_INTERVAL = 86400`）；默认使用国内 IP-DoH + 海外代理 DoH，支持 `#h3=true` 与 `quic://`，**不支持 `h3://` scheme**。
- **QUIC 与注意点**：默认放行 QUIC（可开启 `BLOCK_QUIC` 仅阻断境外 UDP/443）；仅支持节点平铺订阅（不支持 `proxy-providers`），按订阅动态建组（最高 23 地区）；Android 端建议关闭系统“严格私人 DNS”。

### Concord

- **最低版本**：Concord 内核客户端（上游 `concord-net/concord`，如 FlClash 等）。
- **规则格式**：同 Clash，使用本仓 `mrs/{domain,ip}/*.mrs` 二进制规则（含聚合 `tv-domain` 与 `private-ip`），关闭 `geo-auto-update`。
- **去广告与 DNS**：同 Clash，DNS 层拦截广告（`ADS_INTERVAL = 86400`），支持 `#h3=true` 与 `quic://`，**不支持 `h3://` scheme**；自动过滤内核不支持的特殊 DNS 协议前缀。
- **QUIC 与注意点**：默认放行 QUIC（可按需开启 `BLOCK_QUIC`）；动态地区组默认使用原生 `smart`（支持 `SMART_POLICY_PRIORITY`，也可切换为 `url-test`）；脚本会自动清理不兼容字段与异常 hosts 环路。

### Stash

- **最低版本**：iOS / iPadOS / tvOS 3.6+、macOS 4.3+（可选 `pre-matching` 需 5.0+，`smart` 组需 5.1+）。
- **规则格式**：使用本仓 `mrs/{domain,ip}/*.mrs` 二进制规则（含 `private-ip` 与 `tv-domain`）；`cn-ip` 显式保留 `no-resolve` 避免移动端同步解析卡顿。
- **去广告与 DNS**：DNS 层通过 `rcode://name_error` 拦截广告，规则层使用 `REJECT,no-track`（每 24 小时更新，立即拒绝避免首次 TCP 超时并内置高频重试静默升级）；采用 2 路加密 DNS 并发解析（含 DoH3），局域网与门户域名交给 `system`。
- **QUIC 与注意点**：默认拦截代理出站 QUIC、放行直连 QUIC；固定 5 大地区组且全部策略组开启 `lazy: true` 省电；Tunnel IPv6 需在客户端界面手动开启。

### Egern

- **最低版本**：iOS / iPadOS / macOS / tvOS。
- **规则格式**：全部 19 条规则统一采用本仓原生 `egern/*.yaml`（含 `synology`、聚合 `tv`、`cn` 与 `cn-ip`，不再依赖内置 `geoip: CN`）。
- **去广告与 DNS**：`dns.forward` 直接使用 `egern/ads.yaml` 拒绝广告（24 小时更新）、`egern/cn.yaml` 走国内加密 DNS（启用 `h3://` + DoH），海外查询仅用 DoH 经 `主代理`；`dns.block_ips` 仅拦截 `0.0.0.0` 防误伤本地登录域。
- **QUIC 与注意点**：遵循原生三层 `block_quic` 默认策略——TCP 代理默认拦截 QUIC，UDP 代理默认放行；固定 5 大地区组采用 `smart`。

### Surge

- **最低版本**：iOS 5.14.6+ / Mac 5.10.3+（Mac 图标需 6.5.0+，`category=` 需 iOS 5.23+ / Mac 6.10+；Surge 6 即 iOS 6.0+ / Mac 6.11+ 自动切换自适应 QUIC）。
- **规则格式**：17 个域名规则集全部使用原生 `DOMAIN-SET`（本仓 `domain-set/*.list`，开启 `extended-matching`），`telegram-ip` 与 `cn-ip` 使用 `RULE-SET`（本仓 `surge/*.list`）；局域网使用内置 `SYSTEM` / `LAN` 规则集。
- **去广告与 DNS**：广告规则采用 `DOMAIN-SET` 配合 `pre-matching` 预匹配拒答（24 小时更新）并关闭拒绝错误页；加密 DNS 启用 `h3://` 与 DoH 兜底，局域网与门户域名定向 `server:system`。
- **QUIC 与注意点**：通过 `#!REQUIREMENT CORE_VERSION>=6011000` 自动适配 Surge 5（`all-proxy`）与 Surge 6（`per-policy` 自适应）；Surge iOS 的 `smart` 组需要有效订阅授权，无授权请改为 `url-test`。

### Surfboard

- **最低版本**：Android 2.36.0+（`update-interval` 始于 2.35.0，`encrypted-dns-server` 始于 2.36.0，`#!include` 始于 2.37.0）。
- **规则格式**：17 个域名集全部使用原生 `DOMAIN-SET`（本仓 `domain-set/*.list`），IP 规则使用本仓 `surge/telegram-ip.list` 与带 `no-resolve` 的 `surge/cn-ip-no-resolve.list`（取代 `GEOIP,CN`）。
- **去广告与 DNS**：`[Host]` 使用 `DOMAIN-SET` 映射 `0.0.0.0` 做 DNS 层黑洞（无原生 `NXDOMAIN` 与 `pre-matching`），配合规则层纯域名 `DOMAIN-SET` 拦截（24 小时更新）；加密 DNS 启用 `h3://` 与 DoH，局域网与门户域名定向 `server:system`。
- **QUIC 与注意点**：规则层阻断 YouTube 与兜底流量的 QUIC 迫使回落 TCP；不支持图标、`extended-matching`、`pre-matching` 与 `FINAL dns-failed`。

### Loon

- **最低版本**：iOS 3.2.5 (789)+ / macOS / tvOS。
- **规则格式**：19 条远程规则统一使用本仓 `surge/*.list`，不依赖 `geoip-url` 或外部 MMDB 数据库，大陆直连由 `surge/cn.list` 与 `surge/cn-ip.list` 接管。
- **去广告与 DNS**：开启 `domain-reject-mode = DNS` 与 `dns-reject-mode = NXDOMAIN`，命中广告域名时在 DNS 层直接返回空记录；加密 DNS 启用 `doh3-server` 与 2 路 `doh-server`，`system` 仅作失败回落。
- **QUIC 与注意点**：在 `[Remote Proxy]` 订阅行启用 `block-quic=true`（仅拦截代理出站 QUIC）；本地 `[Rule]` 优先于 `[Remote Rule]`，不支持隐藏地区组。

### Shadowrocket

- **最低版本**：iOS 2.2.73+（支持 `DOMAIN-SET` `pre-matching`；推荐 2.2.83+ 获得稳定 QUIC 阻断）/ macOS / tvOS。
- **规则格式**：17 个域名集全部使用原生 `DOMAIN-SET`（本仓 `domain-set/*.list`），`telegram-ip` 与 `cn-ip` 使用 `RULE-SET`（本仓 `surge/*.list`，取代 `GEOIP,CN`）；远程规则不支持配置更新周期。
- **去广告与 DNS**：规则层通过纯域名 `DOMAIN-SET` 配合 `REJECT,pre-matching` 预匹配拦截广告；DNS 采用 `h3://` 与 `#no-h3` DoH 并发，明文 DNS 放在 `fallback-dns-server`，局域网与门户域名定向 `server:system`。
- **QUIC 与注意点**：`block-quic = all-proxy` 仅阻断代理出站 QUIC；配置按节点名正则自动筛选客户端节点池，无需手动在配置中填写订阅链接。

### Quantumult X

- **最低版本**：1.5.2+（推荐 1.5.6 (925)+ 实现快速 TCP 回退）；1.8.0+ 需 iOS 15+ / macOS (Apple Silicon) / tvOS。
- **规则格式**：19 条远程规则全部使用本仓原生 `quantumult-x/*.list`（`HOST` / `HOST-SUFFIX` / `IP-CIDR` / `IP6-CIDR`），**全部启用 `opt-parser=false`** 免解析器直读，构建阶段强制禁止输出 `no-resolve` 与回环网段。
- **去广告与 DNS**：开启 `dns_reject_domain_behavior = nxdomain` 在 DNS 层拦截广告（24 小时更新）；`doh-server` 配合 `prefer-doh3` 优先使用 DoH3，局域网与门户域名定向 `system`。
- **QUIC 与注意点**：`udp_drop_list = QUIC` 会在隧道内全局阻断 QUIC（含国内直连，可按需注释关闭）；策略组默认匹配标签 `^All$`，多订阅用户请同步调整；`resource_parser_url` 已锁定 Commit SHA。

## 通用约定

1. **防止本机流量回环**
   除 Quantumult X 外，其余 8 端均在规则顶部拦截 `127.0.0.0/8`、`0.0.0.0/32`、`::1/128`、`::/128` 并加上 `no-resolve`，防止本机流量误入代理死循环。Quantumult X 语法不支持 `no-resolve`，因此在规则中写入回环段会误伤本地登录域，改由 `excluded_routes`、`dns_exclusion_list` 与 `circumvent-*-answer` 隔离，且构建脚本也会禁止为 Quantumult X 输出 `private-ip`。
2. **大陆 IP 何时附加 `no-resolve`**
   Clash、Concord、Egern、Surge、Loon、Shadowrocket 与 Quantumult X 对大陆 IP 不加 `no-resolve`，方便未被域名表收录的国内网站按解析出的 IP 直连。Stash 与 Surfboard 显式保留 `no-resolve` 避免解析阻塞，其中 Surfboard 专用本仓生成的 `surge/cn-ip-no-resolve.list`。
3. **`real-ip` 白名单不等于直连**
   各端的 `fake-ip-filter` / `always-real-ip` / `real-ip` / `real_ip_domains` / `dns_exclusion_list` 只决定 DNS 阶段返回真实 IP 而不返回 Fake-IP，不改变最终分流策略（例如 `msftconnecttest.com` 会返回真实 IP，但流量仍按规则归入 `Microsoft` 组）。
