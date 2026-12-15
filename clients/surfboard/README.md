[← 返回主页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端能力矩阵](../../docs/client-capability-matrix.md)

# Surfboard

适用于 Surfboard 客户端（Android，需 `mobile-2.36.0+` 以支持 `encrypted-dns-server`（DoH3 / DoQ / DoT）及 VLESS / REALITY / XHTTP；`update-interval` 外部资源自动更新自 `mobile-2.35.0` 起支持；远程配置组合 `#!include` 需 `mobile-2.37.0+`）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/surfboard/surfboard.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/surfboard/surfboard.conf` |

</div>

---

## 📖 使用方法

### 方式一：直接修改导入（`mobile-2.36.0+`）

1. 打开 [surfboard.conf](./surfboard.conf)。
2. 找到 `[Proxy Group]` 下的 `静态` 策略组，将 `policy-path="订阅链接填写处"` 替换为真实订阅：
   ```ini
   静态 = select, policy-path="你的真实订阅链接", update-interval=86400, ...
   ```
3. 导入 Surfboard 客户端并启用。

### 方式二：远程组合 `#!include` 免手动同步更新（推荐，`mobile-2.37.0+`）

本地仅维护一份极简配置存放自己的订阅组，其余 `[General]`、`[Host]`、`[Rule]` 经 `#!include` 自动跟随本仓库更新（支持离线缓存回退）：

```ini
[General]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/surfboard/surfboard.conf

[Host]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/surfboard/surfboard.conf

[Proxy Group]
# 仅复制原 [Proxy Group] 并将「静态」的 policy-path 替换为你的真实订阅链接

[Rule]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/surfboard/surfboard.conf
```

---

## ✨ 核心特性

- **地区测速**：内置 5 大地区测速组（HK / JP / SG / TW / US），通过正则自动匹配节点、使用 HTTP 204 测速并开启 `no-alert=true` 消除切换弹窗干扰。
- **本仓自托管与全域名 `DOMAIN-SET`**：全部 19 条远程规则集均由本仓库 `rules` 分支每日自动构建并托管（统一经 `cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules` 分发，彻底移除零散第三方规则源）：
  - **17 个域名规则集全部采用原生 `DOMAIN-SET`**（指向 `domain-set/<name>.list`），包含 `ads`（每日 `update-interval=86400`）、`synology`、`tv`（聚合 Netflix / Disney+ / Prime Video / Apple TV+ / HBO Max）、`ai`（位于 `github` 之前）、完整 `cn` 与其余 12 个业务组（均为 `update-interval=604800`）；纯域名哈希匹配零冗余语法，内存占用更低。
  - **2 个 IP 规则集采用 `RULE-SET`**：`surge/telegram-ip.list`（Telegram DC IP 段）与 `surge/cn-ip-no-resolve.list`（完整大陆 IP 段且内置 `no-resolve`，取代内置地区库并维持防同步 DNS 解析阻塞语义）；并内联防回环、局域网/私网、组播/广播及 NTP 规则。
- **现代加密 DNS 与 Portal 兼容**：采用 IP 直连 DoH3（`h3://223.5.5.5/dns-query`）+ IP 直连 DoH（`https://223.5.5.5/dns-query`、`https://1.12.12.12/dns-query`）并行兜底，配合 `[Host]` 局域网与 Captive Portal / LANCache 系统 DNS 解析（`server:system`）以及运营商一键登录 / 常用服务 `always-real-ip` 白名单。
- **QUIC 治理边界说明**：① 在 `youtube.list` 前以 `AND,((PROTOCOL,QUIC),(DOMAIN-SUFFIX,googlevideo.com)),REJECT` 阻断 YouTube 视频流 QUIC；② 其余业务组位于兜底规则前，QUIC 行为遵循节点默认 `block-quic=auto`（节点开启 UDP 转发时放行）；③ `cn-ip-no-resolve.list` 之后、`FINAL,兜底` 之前的 `PROTOCOL,QUIC,REJECT` 负责阻断未命中直连规则的代理兜底 QUIC（未被 `cn.list` 收录的国内新域名或手动将 `兜底` 切换为 `DIRECT` 时，其 UDP/443 流量亦会命中该条并自动回落 TCP）。

---

## ⚠️ 注意事项

> [!NOTE]
> 本配置所有域名规则均使用本仓预编译的纯域名 `DOMAIN-SET`，不包含桌面端 `PROCESS-NAME`、`USER-AGENT` 或 Surfboard 不支持的 `IP-ASN` 指令；Telegram 与大陆 IP 均以标准 `IP-CIDR` / `IP-CIDR6` 形式独立托管在 `surge/telegram-ip.list` 与 `surge/cn-ip-no-resolve.list`，跨端分流口径完全一致。

> [!WARNING]
> **空地区组避坑（[surfboard#265](https://github.com/getsurfboard/surfboard/issues/265)）**：若你的订阅中完全缺少某个固定地区节点（例如无 `TW` 或 `SG` 节点），建议在 `[Proxy Group]` 中删除该空地区组并从其余策略组成员列表移除其名称，避免导入或重载配置时出现选中异常。

> [!TIP]
> **CDN 限流排障**：外部规则默认经 `cdn.jsdmirror.com` 拉取；若短时集中刷新触发该镜像瞬时 `403` 限流，等待片刻重试或替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/...` 直链即可。
