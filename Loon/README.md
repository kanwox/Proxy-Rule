# Loon

适用于 Loon 客户端（iOS 3.2.5 (789)+ / macOS / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Loon/Loon.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Loon/Loon.conf` |

</div>

---

## 📖 使用方法

1. 打开 [Loon.conf](./Loon.conf)。
2. 将 `[Remote Proxy]` 下 `机场订阅` 中的 `订阅链接填写处` 替换为真实订阅：
   ```ini
   [Remote Proxy]
   机场订阅 = 你的真实订阅链接,parser-enabled=false,...
   ```
   > 若机场仅提供 Clash YAML 格式订阅，请在 `[General]` 中配置 `resource-parser`（如 Sub-Store 解析脚本），并将该订阅行的 `parser-enabled=false` 改为 `parser-enabled=true`。
3. 导入 Loon 客户端并启用。

---

## ✨ 核心特性

- **节点过滤与测速**：通过 `[Remote Filter]` 正则筛选节点，五大地区组使用 `url-test` 自动测速（Loon 不支持隐藏地区策略组，五大地区组将在客户端界面中显示）；`[Remote Proxy]` 默认开启 `block-quic=true` 避免弱 UDP 代理卡顿；国旗图标已锁定上游具体 commit SHA（如需消除外部图床并发，也可将策略组 `img-url` 替换为 Loon 原生 SF Symbols，例如 `img-url=network.system`）。
- **双栈与加密 DNS**：采用 `ip-mode = dual`、IP-DoH3 + IP-DoH 并保留 `dns-server = system` 作为加密 DNS 失败回落（Loon 官方机制优先使用加密 DNS，不会与普通 DNS 明文竞速，同时保障 Captive Portal 与受限内网可用），搭配 `hijack-dns = *:53`（需 Loon 3.2.5 (789)+）、`[Host]` 局域网与 Captive Portal / LANCache 系统 DNS 定向解析、SNI 嗅探、Fake-IP 白名单（覆盖局域网、NTP、连通性检测、本地回环登录、STUN / 游戏主机、Steam LANCache 与运营商一键登录）以及 DNS 层广告拒答。
- **极简规则与轻量化数据库**：去广告采用 `AWAvenue-Ads-Rule`，`AI` 与 `TikTok` 分别采用纯净纯域名源 `KuGouGo/Rules` 与 `Centralmatrix3/Matrix-io`（`AI` 置于 `GitHub` 之前）；局域网规则在 `[Rule]` 本地内联并带 `no-resolve` 避免 DNS 泄漏；`geoip-url` 切换为 `Country-only-cn-private.mmdb`（约 132 KiB），默认注释掉约 8.67 MiB 的 `ipasn-url`（`TikTok` 换源后不再含 `IP-ASN`，`Telegram.list` 已覆盖官方 DC CIDR，MMDB 下载体积缩减 99%+），并在 `[Remote Rule]` 末尾通过 `FILTER_REGION.list`（内置 `GEOIP,CN`）直连大陆 IP，不抢先于远程业务与去广告规则执行。
- **可选进阶与排障**：
  - 默认不加载外部资源解析脚本（`parser-enabled=false`），需要导入 Clash YAML 订阅时再按需启用 `resource-parser`；Loon `3.5.2 (996)+` 可在 `[Remote Proxy]` 订阅行追加 `server-dns="..."` 独立指定节点域名解析 DNS。
  - `[General]` 附有 `# disable-stun = true` 注释可选项，取消注释可进一步减少 WebRTC 真实 IP 泄漏（注意可能影响 FaceTime、P2P 游戏联机或视频会议打洞）。
  - **CDN 限流排障**：首次导入同时拉取多个远程规则与图标时，`cdn.jsdmirror.com` 偶发短时并发 403 限流；遇更新失败可稍后分批刷新，或将配置中规则与图标的镜像前缀替换为 `https://raw.githubusercontent.com/...` 直链。
