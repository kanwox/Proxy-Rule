# Proxy Rule

> 多客户端同源代理分流配置与自托管规则仓库。每日从固定上游编译六种原生格式，覆盖九款客户端。

---

## 支持客户端

点击名称查看说明与导入链接。Clash 与 Concord 同时提供覆写脚本（`.js`）与完整配置（`.yaml`）两种格式；其余客户端提供完整配置（Shadowrocket 可直接远程导入，其余按说明替换订阅链接）。

- [Clash](./clients/Clash/README.md) — 适用 Clash Verge Rev、Clash Party 等 mihomo 内核，提供覆写脚本（`.js`）与完整配置（`.yaml`）
- [Concord](./clients/Concord/README.md) — 适用 FlClash 等 Concord 内核，提供覆写脚本（`.js`）与完整配置（`.yaml`），默认采用 `smart` 策略
- [Shadowrocket](./clients/Shadowrocket/README.md) — 免改配置直接导入，使用 `DOMAIN-SET` 与多路加密 DNS
- [Surge](./clients/Surge/README.md) — 内置五区 `smart` 优选与策略分组分类，兼容 Surge 5 / Surge 6
- [Stash](./clients/Stash/README.md) — 使用 `.mrs` 二进制规则集，支持 DNS 层拦截广告
- [Loon](./clients/Loon/README.md) — 国内外域名与 IP 分流全部使用本仓原生规则
- [Quantumult X](./clients/QuantumultX/README.md) — 远程规则均为原生格式直读（`opt-parser=false`）
- [Egern](./clients/Egern/README.md) — 原生 YAML 配置与专属规则集，国内外 DNS 独立分流
- [Surfboard](./clients/Surfboard/README.md) — 适用 Android，使用 `DOMAIN-SET` 规则集与加密 DNS

<details>
<summary>展开复制全部客户端 GitHub Raw 链接</summary>
<br />

```text
Clash (脚本)   https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
Clash (配置)   https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.yaml
Concord (脚本) https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
Concord (配置) https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.yaml
Shadowrocket   https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
Surge          https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
Stash          https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
Loon           https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
Quantumult X   https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
Egern          https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
Surfboard      https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

</details>

---

## 分流设计

全部客户端共享同一套五层路由优先级：

```text
DNS 解析（加密 DNS + 真实 IP 白名单，支持端在解析层拦截广告）
  ├─ 1. 防回环、局域网与系统对时 ──→ DIRECT
  ├─ 2. 广告拦截（每日同步上游与补丁）──→ REJECT
  ├─ 3. 13 个业务分组 ──→ AI / 流媒体 / 常用海外服务
  ├─ 4. 中国大陆域名与 IP（默认开启 IPv6）──→ DIRECT
  └─ 5. 其余境外流量 ──→ 代理（地区优选或经静态组直选节点）
```

- **策略分组**：内置 `代理`（汇集地区优选组、`静态` 与直连）与 `静态`（已过滤流量/到期提示，包含全部有效节点）；完整配置内置香港 / 日本 / 新加坡 / 台湾 / 美国五区自动优选，覆写脚本按订阅动态建组（至多 23 个地区）；13 个业务分组与 `兜底` 仅平铺未被地区组收录的剩余节点。
- **自托管规则**：锁定 MetaCubeX 与 AWAvenue 上游并叠加本地补丁，每日编译后发布至 `rules` 分支；任一规则集条目骤降超 50% 自动中止发布。
- **默认兼容**：全端默认启用加密 DNS、真实 IP 白名单与 IPv6，兼容局域网访问、公共 Wi-Fi 登录门户与系统对时。

了解仓库结构与各端能力差异，见 [工作原理](./docs/architecture.md) 与 [客户端支持说明](./docs/client-capability-matrix.md)。

---

## 独立规则集

如需自建配置或用于 sing-box 等客户端，可直接从 `rules` 分支按需订阅单条规则。仓库每日输出 **26 组规则（23 域名 + 3 IP）**，涵盖 `mrs`、`sing-box`、`domain-set`、`surge`、`quantumult-x`、`egern` 六种原生格式（其中 `mrs` 与 `sing-box` 按 `domain` / `ip` 分目录，其余格式位于各自目录下）：

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/mrs/domain/ai.mrs
https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules/surge/ai.list
```

完整规则 ID 与路径说明见 [规则集目录](./rules/README.md)，通过补丁增删规则见 [自定义补丁](./rules/custom/README.md)。

---

## 常见问题

<details>
<summary>首次启动拉取较慢或部分地区组为空怎么办？</summary>
<br />

1. **拉取超时**：各客户端说明页均附有镜像与 GitHub 链接；覆写脚本可修改顶部的 `CDN_PREFIX`，完整配置可批量替换规则与图标链接前缀。
2. **地区组为空**：配置与脚本会自动剔除“剩余流量 / 到期”等提示项；覆写脚本默认同地区存在 2 个及以上有效节点才建组，完整配置若订阅不含对应地区节点，可按客户端说明切换出口或调整地区组。

</details>

<details>
<summary>本地校验与规则试跑命令</summary>
<br />

仓库脚本仅依赖 Node.js 内置模块，无需安装第三方 npm 依赖：

```bash
node scripts/verify.mjs
node scripts/build-yaml.mjs --check
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
node scripts/check-urls.mjs
```

</details>

---

以 [MIT License](./LICENSE) 开源 · 上游规则与图标版权归原作者所有 · 仅供网络路由测试与技术交流，不提供任何节点，请遵守当地法律法规。
