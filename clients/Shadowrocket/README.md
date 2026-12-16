[← 返回首页](../../README.md) · [规则集目录](../../rules/README.md) · [客户端支持说明](../../docs/client-capability-matrix.md)

# Shadowrocket

适用于 Shadowrocket 客户端（最低 iOS 2.2.73+ 支持 `DOMAIN-SET` `pre-matching` 预匹配，推荐 2.2.83+ 以获稳定 QUIC 阻断，同时支持 macOS / tvOS）。

## 导入链接

**CDN 镜像（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/clients/Shadowrocket/Shadowrocket.conf
```

**GitHub 原链**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
```

## 使用步骤

1. 先在 Shadowrocket 首页添加你的节点订阅。
2. 在「配置」中添加上方远程链接并下载使用（也可导入本地 [Shadowrocket.conf](./Shadowrocket.conf)）。
3. 策略组会自动从全局节点池筛选并归类节点，无需手动修改配置文件。

## 主要特点

- **开箱即用**：直接复用客户端已有订阅，自动过滤提示节点并按地区测速，地区组默认隐藏以保持界面整洁。
- **原生高速规则**：17 组域名规则全部采用本仓库每日更新的原生 `DOMAIN-SET`（广告规则开启 `pre-matching` 在建连前预匹配拦截），解析快、内存占用低；搭配统一的大陆 IP 规则，分流结果与其他端一致。
- **加密 DNS 与回退机制**：主 DNS 同时启用 DoH3 与 DoH 并在 UDP 受限时自动回退，系统与国内明文 DNS 作为兜底，兼顾内网与认证页访问。
- **代理 QUIC 治理**：默认阻断代理流量的 QUIC 连接，减少弱 UDP 线路下的视频加载卡顿与断流。

## 注意事项

- **节点列表为空**：如果导入后策略组看不到节点，请先确认首页已成功拉取节点订阅并刷新一次配置。
- **首次更新偶发失败**：并发下载多组规则时镜像站可能触发短时 `403` 限流，等待片刻重新更新配置即可。

<details>
<summary>进阶配置与可调参数</summary>

- **防止 WebRTC 真实 IP 泄漏**：取消 `[General]` 中 `# stun-response-ip = 1.1.1.1` 与 `# stun-response-ipv6 = ::1` 的注释可伪造 STUN 响应（需 `2.2.63+`，可能影响 P2P 直连）。
- **切换 GitHub 直链**：若所在网络访问 `cdn.jsdmirror.com` 不稳定，可将配置文件中规则链接前缀 `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/` 统一替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/`。

</details>
