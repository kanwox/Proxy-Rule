[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

# Surge

适用于 Surge 客户端（iOS 5.14.6+ / Mac 5.10.3+；Mac 端图标展示需 6.5.0+；策略组分类 `category=` 需 iOS 5.23.0+ / Mac 6.10.0+；Surge 6（iOS 6.0.0+ / Mac 6.11.0+）自动启用自适应 QUIC 阻断）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/surge/surge.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/surge/surge.conf` |

</div>

---

## 📖 使用方法

1. 打开 [surge.conf](./surge.conf)。
2. 将 `[Proxy Group]` 中 `静态` 策略组的 `policy-path="订阅链接填写处"` 替换为真实订阅：
   ```ini
   静态 = select, policy-path="你的真实订阅链接", update-interval=86400, ...
   ```
3. 导入 Surge 客户端并启用。

> [!TIP]
> **Surge iOS 无订阅授权降级**：`HK` / `JP` / `SG` / `TW` / `US` 五个地区组使用 `smart` 策略；Surge Mac 5+ 免费可用，**Surge iOS 需有效功能订阅授权**。无有效订阅的买断用户可将这五个地区组的 `smart` 替换为 `url-test`（测速地址统一由 `[General]` 的 `proxy-test-url` 控制，无需填写已废弃的组级 `url=`，并建议加 `no-alert=true` 避免切点通知刷屏）：
> ```ini
> HK = url-test, include-other-group="静态", policy-regex-filter=(?i)^.*(香港|九龙|九龍|🇭🇰|(^|[^A-Za-z])HKG?([^A-Za-z]|$)|Hong[ -]?Kong|Kowloon|Tsuen[ -]?Wan).*$, interval=300, tolerance=50, hidden=true, no-alert=true, icon-url=https://cdn.jsdmirror.com/gh/open-assets-hub/country-flag-collection@645795fc97c0e90b57fd2796653b79428e2a5cec/circle/128/hk.png
> ```

---

## ✨ 核心特性

- **Smart 智能选点与分类展示**：五大地区组采用 `smart` 策略，结合连接延迟、丢包与站点记忆自动优选节点；16 个可见策略组按 `核心`、`常用服务`、`社媒影音` 配置 `category=`（iOS 5.23.0+ / Mac 6.10.0+ 生效，旧版本静默忽略）。
- **现代加密 DNS、内网直连与 Portal 兼容**：采用 IP 直连 DoH3（`h3://223.5.5.5/dns-query`）与 IP 直连 DoH（`https://223.5.5.5/dns-query`、`https://1.12.12.12/dns-query`）并行兜底，配置 IPv6 引导 DNS、`<simple-hostname>`、运营商一键登录与常用服务 `always-real-ip` 白名单；配合 `hijack-dns = *:53`、`exclude-simple-hostnames = true`、`[Rule]` `HOSTNAME-TYPE,SIMPLE,DIRECT` 与 `[Host]` `server:system`（负责 `*.lan` / `*.home.arpa` / `*.home` 与 Captive Portal / LANCache 域名经本地系统 DNS 解析），保障内网与认证网络连通性。
- **全自托管规则集与原生 `DOMAIN-SET` 加速**：全部 19 条远程规则集均托管于本仓库 `rules` 分支（基于 `MetaCubeX/meta-rules-dat` 与 `AWAvenue-Ads-Rule` 每日自动编译与校验）：
  - **17 个域名规则集全部采用原生 `DOMAIN-SET`**（`domain-set/*.list`）并开启 `extended-matching`，匹配开销更低：`ads` 启用 `pre-matching` 与 `update-interval=86400`（配合 `show-error-page-for-reject = false` 秒拒无卡顿，并依赖 Surge 内置同域名 30 秒 50 次自动升级 `REJECT-DROP` 防重试风暴）；其余 16 个（含独立 `synology`、位于 `github` 之前的 `ai`、聚合 Netflix / Disney+ / Prime Video / Apple TV+ / HBO 的 `tv` 以及完整 `cn` 域名集）按 `update-interval=604800` 自动更新。
  - **2 个 IP 规则集采用 `RULE-SET`**（`surge/telegram-ip.list` 与 `surge/cn-ip.list`，`update-interval=604800`，不附加 `extended-matching`），由 Surge 自动编译为二进制 IP 树，并与其余客户端保持统一的大陆 IP 覆盖口径。
- **版本自适应 QUIC 治理**：通过 `#!REQUIREMENT CORE_VERSION>=6011000` 自动适配——Surge 5 维持 `block-quic = all-proxy`，Surge 6（iOS 6.0.0+ / Mac 6.11.0+）自动切换 `block-quic = per-policy` 以启用原生 `adaptive` 自适应阻断（既促使可回落应用切 TCP，又不破坏纯 QUIC 应用）。

---

## ⚠️ 注意事项

> [!WARNING]
> **`#!REQUIREMENT` 与 GUI 保存**：Surge 在图形界面编辑并保存配置时会剥离 `#!REQUIREMENT` 条件指令。若你习惯在 Surge UI 中修改配置，可直接保留一行对应自己版本的设置（Surge 6 留 `block-quic = per-policy`，Surge 5 留 `block-quic = all-proxy`）。

> [!NOTE]
> - **测速 URL 与 `cn-ip.list` 说明**：为兼容 iOS 5.14.6+ / Mac 5.10.3+，默认测速地址保留 `http://`（iOS 5.23.0+ / Mac 6.10.0+ 可选改为 `https://www.gstatic.com/generate_204` 防明文劫持）。大陆 IP 默认使用本仓库自托管 `cn-ip.list`（无需外部 MMDB，全端口径一致）；若希望改用内置数据库，可自行替换为 `GEOIP,CN,DIRECT`。
> - **CDN 限流排障**：规则集与图标默认经 `cdn.jsdmirror.com` 加速；若短时集中刷新触发该镜像瞬时 `403` 限流，等待片刻重试或将对应 URL 替换为 `raw.githubusercontent.com` 即可。
