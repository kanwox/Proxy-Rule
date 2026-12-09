# Surge

适用于 Surge 客户端（iOS 5.14.6+ / Mac 5.10.3+；Mac 端图标展示需 6.5.0+；策略组分类 `category=` 需 iOS 5.23.0+ / Mac 6.10.0+；Surge 6（iOS 6.0.0+ / Mac 6.11.0+）自动启用自适应 QUIC 阻断）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Surge/Surge.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surge/Surge.conf` |

</div>

---

## 📖 使用方法

1. 打开 [Surge.conf](./Surge.conf)。
2. 将 `[Proxy Group]` 中 `静态` 策略组的 `policy-path="订阅链接填写处"` 替换为真实订阅：
   ```ini
   静态 = select, policy-path="你的真实订阅链接", update-interval=86400, ...
   ```
3. 导入 Surge 客户端并启用。
4. **Surge iOS 无订阅授权降级**：`HK` / `JP` / `SG` / `TW` / `US` 五个地区组使用 `smart` 策略；Surge Mac 5+ 免费可用，**Surge iOS 需有效功能订阅授权**。无有效订阅的买断用户可将这五个地区组的 `smart` 替换为 `url-test`（测速地址统一由 `[General]` 的 `proxy-test-url` 控制，无需填写已废弃的组级 `url=`，并建议加 `no-alert=true` 避免切点通知刷屏）：
   ```ini
   HK = url-test, include-other-group="静态", policy-regex-filter=(?i)^.*(香港|九龙|九龍|🇭🇰|(^|[^A-Za-z])HKG?([^A-Za-z]|$)|Hong[ -]?Kong|Kowloon|Tsuen[ -]?Wan).*$, interval=300, tolerance=50, hidden=true, no-alert=true, icon-url=https://cdn.jsdmirror.com/gh/open-assets-hub/country-flag-collection@645795fc97c0e90b57fd2796653b79428e2a5cec/circle/128/hk.png
   ```

---

## ✨ 核心特性

- **Smart 智能选点与分类展示**：五大地区组采用 `smart` 策略，结合连接延迟、丢包与站点记忆自动优选节点（iOS 需有效功能订阅授权，未订阅可按上方示例降级为 `url-test`）；16 个可见策略组按 `核心`、`常用服务`、`社媒影音` 配置 `category=`（iOS 5.23.0+ / Mac 6.10.0+ 生效，旧版本静默忽略）。
- **现代加密 DNS、内网直连与 Portal 兼容**：采用 IP 直连 DoH3（`h3://223.5.5.5/dns-query`）+ IP 直连 DoH（`https://223.5.5.5/dns-query`、`https://1.12.12.12/dns-query`）并行兜底，并补充 IPv6 引导 DNS、`<simple-hostname>`、运营商一键登录与常用服务 `always-real-ip` 白名单；配合 `hijack-dns = *:53`、`exclude-simple-hostnames = true`（让单标签主机名跳过 HTTP 代理交由 Surge VIF 或直连系统网络）、`[Rule]` `HOSTNAME-TYPE,SIMPLE,DIRECT`（确保 VIF 模式下不含点号的单标签内网主机名直连）以及 `[Host]` `server:system`（负责 `*.lan` / `*.home.arpa` / `*.home` 与 Captive Portal / LANCache 域名经本地系统 DNS 解析），避免引导依赖、硬编码 DNS 绕过与内网/认证网络异常。
- **深度匹配、纯净分流、去广告与版本自适应 QUIC 治理**：内置 `SYSTEM` / `LAN` 规则集；去广告采用轻量活跃的 `AWAvenue-Ads-Rule`（`REJECT` + `pre-matching` + `extended-matching`，`update-interval=86400`，配合 `show-error-page-for-reject = false` 秒拒无卡顿，并依赖 Surge 内置同域名 30 秒 50 次自动升级 `REJECT-DROP` 防重试风暴）；`AI` 采用与 MetaCubeX 同源的 `KuGouGo/Rules`（置于 `GitHub` 之前，无 `api.github.com` 误杀），`TikTok` 采用纯净 `Centralmatrix3/Matrix-io` 规则集（不误伤国内字节系）；通过 `#!REQUIREMENT CORE_VERSION>=6011000` 自动适配 QUIC 治理——Surge 5 维持 `block-quic = all-proxy`，Surge 6（iOS 6.0.0+ / Mac 6.11.0+）自动切换 `block-quic = per-policy` 以启用原生 `adaptive` 自适应阻断（既促使可回落应用切 TCP，又不破坏纯 QUIC 应用）；全部远程域名/业务规则集均开启 `extended-matching`。

---

## ⚠️ 注意事项

- **`#!REQUIREMENT` 与 GUI 保存**：Surge 在图形界面编辑并保存配置时会剥离 `#!REQUIREMENT` 条件指令。若你习惯在 Surge UI 中修改配置，可直接保留一行对应自己版本的设置（Surge 6 留 `block-quic = per-policy`，Surge 5 留 `block-quic = all-proxy`）。
- **测速 URL 与 `ChinaIP.list` 权衡**：为兼容 iOS 5.14.6+ / Mac 5.10.3+，默认测速地址保留 `http://`（iOS 5.23.0+ / Mac 6.10.0+ 可选改为 `https://www.gstatic.com/generate_204` 防明文劫持）。大陆 IP 默认使用 `ChinaIP.list`（Surge 自动编译为二进制 IP 库，对大陆 BGP 覆盖通常优于默认 MaxMind GeoLite2）；若希望减少外部依赖，可自行替换为内置 `GEOIP,CN,DIRECT`（配合 `geoip-maxmind-url`）。
- **CDN 限流排障**：规则集与图标默认经 `cdn.jsdmirror.com` 加速；若短时集中刷新触发该镜像瞬时 `403` 限流，等待片刻重试或将对应 URL 替换为 `raw.githubusercontent.com` 即可。
