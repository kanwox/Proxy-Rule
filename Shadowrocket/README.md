# Shadowrocket

适用于 Shadowrocket 客户端（iOS 2.2.66 (2649)+ / macOS / tvOS）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Shadowrocket/Shadowrocket.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Shadowrocket/Shadowrocket.conf` |

</div>

---

## 📖 使用方法

1. 在 Shadowrocket 首页添加节点订阅。
2. 复制上方配置链接，在客户端「配置」中添加远程配置并下载使用（或导入本地 [Shadowrocket.conf](./Shadowrocket.conf)）。
3. 策略组会自动筛选全部订阅节点，无需在配置文件中手动填写订阅地址。

---

## ✨ 核心特性

- **原生策略组**：通过 `policy-regex-filter` 自动按地区正则归类节点，五大地区组使用 `url-test` 并默认隐藏（`hidden=1`）。
- **免改配置**：直接复用客户端全局节点池，开箱即用。
- **安全与解析优化**：主 `dns-server` 仅保留 IP-DoH3 + IP-DoH 加密上游，明文 DNS 下沉至 `fallback-dns-server` 仅作回退；配置 `hijack-dns = *:53`、`[Host]` 局域网系统 DNS 定向解析、`private-ip-answer`、`block-quic = all-proxy` 与 Real-IP 白名单（含运营商一键登录与国内常用域名）。
- **精简规则**：去广告采用 `AWAvenue-Ads-Rule`（移除混合规则集上不规范的 `pre-matching`），国内 IP 分流使用原生 `GEOIP,CN,DIRECT` 替代外部 `ChinaIP.list`。
