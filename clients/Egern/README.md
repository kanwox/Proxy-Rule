[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Egern

适用于 Egern 客户端（iOS / iPadOS / macOS / tvOS）。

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

1. 打开 [Egern.yaml](./Egern.yaml)，将 `主代理` 策略组中 `urls` 下的 `订阅链接填写处` 改为你的订阅地址（其余业务组与地区组会通过 YAML 锚点自动复用）：
   ```yaml
   - select:
       name: 主代理
       urls: &sub_urls
         - "你的真实订阅链接"
   ```
2. 将修改后的配置导入 Egern 并启用。
3. 等待规则与订阅拉取完成即可使用。

## 主要特点

- **全原生 YAML 规则集**：全部 19 条分流规则与 DNS 转发规则均直接引用本仓每日生成的 Egern 原生 YAML，覆盖去广告、群晖、AI、流媒体 `TV` 与完整国内规则。
- **DNS 与规则双层去广告**：国内域名走加密 DoH3 / DoH 并发解析，海外域名经代理走独立 DoH，广告域名在 DNS 层即直接拒绝。
- **Smart 智能选优**：香港 / 日本 / 新加坡 / 台湾 / 美国 地区组采用 `smart` 策略自动择优，策略切换自动断连，减少切点后旧连接残留。
- **局域网与推送兼容**：已为局域网、认证门户、Apple 推送、STUN 与运营商一键登录配置真实 IP 白名单和系统 DNS 解析。

## 注意事项

- **在图形界面修改配置后**：Egern 保存配置时可能会展开 YAML 锚点；若之后更换订阅，请检查所有业务组的 `urls`，或直接编辑文本重新导入。
- **QUIC 行为控制**：Egern 支持在全局、策略组或节点三层独立配置 `block_quic`，未显式设置时按协议默认策略处理，可按需在 `YouTube` 等分组单独开关。

<details>
<summary>进阶配置与排障说明</summary>

- **节点选优加权**：配置内已为 `smart` 地区组预留 `priorities` 注释模板，可按关键词对专线提权或对高倍率节点降权。
- **国内 IP 解析权衡**：`cn-ip.yaml` 默认启用域名解析，使未收录的国内新域名也能按国内 IP 直连；如需进一步优化 CDN 就近调度，可按需配置 `dns.public_ip_lookup_url`。
- **场景切组与推送**：可按官方文档扩展 `conditional` 策略组（按 Wi-Fi 自动切直连），或按需评估开启 `include_all_networks` 与 `include_apns`。
- **规则拉取偶发 403**：若首次全量刷新触发 CDN 镜像限流，稍后重试或将规则链接前缀改为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/` 即可。

</details>
