# Surfboard

适用于 Surfboard 客户端（Android，需 `mobile-2.36.0+` 以支持 `encrypted-dns-server`（DoH3 / DoQ / DoT）及 VLESS / REALITY / XHTTP；`update-interval` 外部资源自动更新自 `mobile-2.35.0` 起支持；远程配置组合 `#!include` 需 `mobile-2.37.0+`）。

---

## 📥 导入链接

<div align="center">

| 类型 | 链接 |
| :---: | :---: |
| **直达链接** | `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/Surfboard/Surfboard.conf` |
| **镜像链接** | `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surfboard/Surfboard.conf` |

</div>

---

## 📖 使用方法

### 方式一：直接修改导入（`mobile-2.36.0+`）

1. 打开 [Surfboard.conf](./Surfboard.conf)。
2. 找到 `[Proxy Group]` 下的 `静态` 策略组，将 `policy-path="订阅链接填写处"` 替换为真实订阅：
   ```ini
   静态 = select, policy-path="你的真实订阅链接", update-interval=86400, ...
   ```
3. 导入 Surfboard 客户端并启用。

### 方式二：远程组合 `#!include` 免手动同步更新（推荐，`mobile-2.37.0+`）

本地仅维护一份极简配置存放自己的订阅组，其余 `[General]`、`[Host]`、`[Rule]` 经 `#!include` 自动跟随本仓库更新（支持离线缓存回退）：

```ini
[General]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surfboard/Surfboard.conf

[Host]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surfboard/Surfboard.conf

[Proxy Group]
# 仅复制原 [Proxy Group] 并将「静态」的 policy-path 替换为你的真实订阅链接

[Rule]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/Surfboard/Surfboard.conf
```

---

## ✨ 核心特性

- **地区测速**：内置 5 大地区测速组（HK / JP / SG / TW / US），通过正则自动匹配节点、使用 HTTP 204 测速并开启 `no-alert=true` 消除切换弹窗干扰。
- **高性能 `DOMAIN-SET` 与纯净分流**：对齐 13 大独立业务组；将体量最大的三类规则全部升级为原生 `DOMAIN-SET`（`AWAvenue-Ads-Rule-Surge.list` `update-interval=86400`、`Loyalsoldier/surge-rules` `proxy.txt` 与 `direct.txt`），显著提升 Surfboard 匹配效率并彻底消除原外部 `RULE-SET` 中混杂的 Android `PROCESS-NAME` 泄漏与跨组劫持；`AI` 采用 `KuGouGo/Rules`（置于 `GitHub` 之前），`TikTok` 采用纯净 `Centralmatrix3/Matrix-io` 规则集；国内 IP 使用原生 `GEOIP,CN,DIRECT,no-resolve` 替代超长外部 IP 列表，并内联局域网/私网与组播/广播直连规则及 Synology / Apple TV+ 规则。
- **现代加密 DNS 与 Portal 兼容**：采用 IP 直连 DoH3（`h3://223.5.5.5/dns-query`）+ IP 直连 DoH（`https://223.5.5.5/dns-query`、`https://1.12.12.12/dns-query`）并行兜底，配合 `[Host]` 局域网与 Captive Portal / LANCache 系统 DNS 解析（`server:system`）以及运营商一键登录 / 常用服务 `always-real-ip` 白名单。
- **QUIC 治理边界说明**：① 在 `YouTube.list` 前以 `AND,((PROTOCOL,QUIC),(DOMAIN-SUFFIX,googlevideo.com)),REJECT` 阻断 YouTube 视频流 QUIC；② 其余 13 个业务组位于兜底规则前，QUIC 行为遵循节点默认 `block-quic=auto`（节点开启 UDP 转发时放行）；③ `GEOIP,CN,DIRECT,no-resolve` 之后、`FINAL,兜底` 之前的 `PROTOCOL,QUIC,REJECT` 负责阻断未命中直连规则的代理兜底 QUIC（注：未被 `direct.txt` 收录的国内新域名或手动将 `兜底` 切换为 `DIRECT` 时，其 UDP/443 流量亦会命中该条并自动回落 TCP）。

---

## ⚠️ 注意事项

- **规则集兼容性说明**：其余业务分流 `RULE-SET` 复用自 `Repcz/Tool@X`、`KuGouGo/Rules` 与 `Centralmatrix3/Matrix-io`。其中 `Telegram.list` 的 `IP-ASN` 规则会被 Surfboard 忽略（该列表已自带完整 Telegram 官方 DC `IP-CIDR`/`IP-CIDR6` 段，不影响分流）；桌面端 `PROCESS-NAME` 不会匹配 Android 包名；`USER-AGENT` 规则仅在 Android 10+ 且开启 VPN HTTP Proxy 时对明文 HTTP 生效。
- **空地区组避坑（[surfboard#265](https://github.com/getsurfboard/surfboard/issues/265)）**：若你的订阅中完全缺少某个固定地区节点（例如无 `TW` 或 `SG` 节点），建议在 `[Proxy Group]` 中删除该空地区组并从其余策略组成员列表移除其名称，避免导入或重载配置时出现选中异常。
- **CDN 限流排障**：外部规则默认经 `cdn.jsdmirror.com` 拉取；若短时集中刷新触发该镜像瞬时 `403` 限流，等待片刻重试或替换为 `raw.githubusercontent.com` 即可。
