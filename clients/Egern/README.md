[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Egern

适用于 Egern 客户端（最低 `2.20.0+` 以支持 `smart` 智能策略组、`hidden` / `flatten` 载体组与 `proxy_nameservers`；系统需 iOS / iPadOS 16+、macOS 13+ Apple Silicon 或 visionOS 1.0+）。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Egern/Egern.yaml
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
```

## 使用步骤

1. 打开 [Egern.yaml](./Egern.yaml)，将隐藏载体组 `订阅节点` 中 `urls` 下的 `订阅链接填写处` 改为你的订阅地址（`静态` 与五个地区组通过 `flatten` 复用该载体组，业务组通过 YAML 锚点复用）：
   ```yaml
   - select:
       name: 订阅节点
       urls: &sub_urls
         - "你的真实订阅链接"
   ```
2. 将修改后的配置导入 Egern 并启用。
3. 等待规则与订阅拉取完成即可使用。

## 主要特点

- **原生 YAML 规则集**：全部 23 条分流规则（含私有域 `private.yaml`）与 DNS 转发规则均引用本仓每日生成的 Egern 原生 YAML，覆盖去广告、群晖、游戏下载及 Apple / Microsoft 中国大陆直连、AI、流媒体 `TV` 与国内规则。
- **DNS 与规则双层去广告**：国内域名（含群晖与国内分发集）走加密 DoH3 / DoH 并发解析，海外域名经代理走独立 DoH，广告域名在 DNS 层拒绝；`bootstrap` 同时配置系统与国内公共 DNS 保障 NTP 对时。
- **Smart 智能选优与默认直连**：香港 / 日本 / 新加坡 / 台湾 / 美国地区组采用 `smart` 策略自动择优，`Apple` 与 `Microsoft` 默认直连，策略切换自动断连。
- **局域网与推送兼容**：配置 `bypass_tunnel_proxy`、`vif_excluded_routes` 与 `real_ip_domains`，兼容局域网、认证门户、NTP、Apple 推送、VoWiFi、STUN 与运营商一键登录。

## 注意事项

- **AI 地区切换**：`AI` 组默认指向 `代理`（首选 `香港`），首次使用请将 `AI` 切至非香港地区（如 `日本`、`新加坡`、`台湾` 或 `美国`）。
- **在图形界面修改配置后**：`静态` 与地区组通过隐藏载体组 `订阅节点` 复用；若在图形界面保存配置导致业务组的 YAML 锚点被展开，后续更换订阅请同步更新各业务组的 `urls`，或直接编辑文本重新导入。
- **QUIC 行为控制**：Egern 支持在全局、策略组或节点三层独立配置 `block_quic`，未显式设置时按协议默认策略处理，可按需在 `YouTube` 等分组单独开关。

<details>
<summary>进阶配置与排障说明</summary>

- **节点选优加权**：可在 `smart` 地区组中配置 `priorities` 调整节点权重（按关键词对专线提权或对高倍率节点降权）。
- **国内 IP 解析权衡**：`cn-ip.yaml` 默认启用域名解析，使未收录的国内域名按国内 IP 直连；如需优化 CDN 就近调度，可按需配置 `dns.public_ip_lookup_url`。
- **场景切组与推送**：可按官方文档扩展 `conditional` 策略组（按 Wi-Fi 自动切直连），或按需评估开启 `include_all_networks` 与 `include_apns`。
- **规则拉取偶发 403**：若首次全量刷新触发 CDN 镜像限流，稍后重试或将规则链接前缀改为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/`。

</details>
