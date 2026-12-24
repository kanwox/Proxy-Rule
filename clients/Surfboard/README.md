[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Surfboard

适用于 Android 端 Surfboard（建议 `mobile-2.36.0+` 以支持加密 DNS 及新协议；自动更新需 `mobile-2.35.0+`，远程组合 `#!include` 需 `mobile-2.37.0+`）。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

## 使用步骤

1. 打开 [Surfboard.conf](./Surfboard.conf)，将 `[Proxy Group]` 下隐藏载体组 `订阅节点` 中的 `订阅链接填写处` 改为你的订阅地址：
   ```ini
   订阅节点 = select, policy-path="你的真实订阅链接", update-interval=86400, ..., hidden=true
   ```
2. 将修改后的配置导入 Surfboard（或使用下方 `#!include` 方式同步）。
3. 启用配置，首次启动自动拉取规则集并完成地区测速。

## 主要特点

- **原生 `DOMAIN-SET` 与双层去广告**：20 个域名规则集使用本仓托管的纯域名列表；广告规则同时在 `[Host]` 映射为 `0.0.0.0` 与 `::` 做双栈 DNS 层黑洞，并在 `[Rule]` 层拦截。
- **地区测速与完整分流**：内置香港 / 日本 / 新加坡 / 台湾 / 美国测速组（关闭切换弹窗）与 13 个独立业务组，`Apple` 与 `Microsoft` 默认直连，流媒体归入 `TV`，国内流量使用本仓 `cn` 与 `cn-ip-no-resolve` 规则集。
- **加密 DNS 与内网兼容**：默认配置 DoH3 与 DoH 并行解析，为局域网、Android / Apple / Windows 认证门户与运营商一键登录保留系统直连与真实 IP，NTP 对时域名走明文国内 DNS。
- **规则层 QUIC 阻断**：阻断 YouTube 与未命中直连规则的兜底 QUIC，回落 TCP 传输。

## 注意事项

- **AI 地区切换**：`AI` 组默认指向 `代理`（首选 `香港`），首次使用请将 `AI` 切至非香港地区（如 `日本`、`新加坡`、`台湾` 或 `美国`）。
- **缺少某个地区节点时**：若订阅里完全没有某个地区节点（如无台湾或新加坡），请删除该空地区组并从其余策略组中移除对应名称，避免选中异常（[surfboard#265](https://github.com/getsurfboard/surfboard/issues/265)）。
- **规则拉取偶发 403**：多为 CDN 镜像短时并发限流，稍后重试或将规则链接前缀改为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/`。

<details>
<summary>进阶配置：使用 #!include 自动同步更新（mobile-2.37.0+）</summary>

本地只需保留包含自己订阅链接的 `[Proxy Group]`，其余分组通过 `#!include` 自动跟随仓库更新：

```ini
[General]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf

[Host]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf

[Proxy Group]
# 复制原配置中的 [Proxy Group]，并将「订阅节点」里的 policy-path 替换为你的真实订阅链接

[Rule]
#!include https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Surfboard/Surfboard.conf
```

> 补充说明：若将 `兜底` 手动切为 `DIRECT`，或访问尚未被 `cn` 收录的国内新域名，其 UDP/443 流量会命中兜底前的 `PROTOCOL,QUIC,REJECT` 并回落 TCP，不影响正常访问。

</details>
