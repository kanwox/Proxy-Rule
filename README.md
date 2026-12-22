# Proxy Rule

> 多客户端同源代理分流配置与自托管规则仓库。每日从固定上游编译六种原生格式，让九款客户端共享一致的路由体验。

---

## 支持客户端

### 覆写脚本

填入客户端远程覆写并绑定订阅即可生效，自动清洗非节点条目并按地区动态测速建组。点击名称查看说明与链接。

- [Clash](./clients/Clash/README.md) — 适用 Clash Verge Rev、Clash Party 等 mihomo 内核，直连 .mrs 规则与加密 DNS
- [Concord](./clients/Concord/README.md) — 适用 FlClash 等 Concord 内核，默认采用 smart 策略智能选点

### 完整配置

提供开箱即用的完整分流配置。Shadowrocket 可直接远程导入，其余客户端需先按说明替换订阅链接。

- [Shadowrocket](./clients/Shadowrocket/README.md) — 免改配置直接导入，采用轻量 DOMAIN-SET 与多路加密 DNS
- [Surge](./clients/Surge/README.md) — 内置五区 smart 自动优选与策略分类展示，兼容 Surge 5 / Surge 6
- [Stash](./clients/Stash/README.md) — 全量使用 .mrs 二进制规则集，加载轻快并支持在 DNS 层拦截广告
- [Loon](./clients/Loon/README.md) — 国内外域名与 IP 分流全部直连本仓原生规则，不依赖第三方 GeoIP 库
- [Quantumult X](./clients/QuantumultX/README.md) — 远程规则全部为原生格式直读加载，无需开启外部解析器
- [Egern](./clients/Egern/README.md) — 原生 YAML 配置对接专属规则集，国内外 DNS 独立分流，便于微调
- [Surfboard](./clients/Surfboard/README.md) — 针对 Android 调优的轻量配置，兼顾分流精度与后台低功耗驻留

<details>
<summary>展开直接复制全部 9 端 GitHub Raw 链接</summary>
<br />

```text
Clash        https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Clash/ClashRule.js
Concord      https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Concord/ConcordRule.js
Shadowrocket https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Shadowrocket/Shadowrocket.conf
Surge        https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surge/Surge.conf
Stash        https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Stash/Stash.yaml
Loon         https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Loon/Loon.conf
Quantumult X https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/QuantumultX/QuantumultX.conf
Egern        https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Egern/Egern.yaml
Surfboard    https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/clients/Surfboard/Surfboard.conf
```

</details>

---

## 分流设计

全部客户端共享同一套五层路由优先级，跨设备切换软件时分流边界保持一致：

```text
DNS 解析（加密 DNS + 真实 IP 白名单，支持端直接在解析层拦截广告）
  ├─ 1. 防回环、局域网与系统对时 ──→ DIRECT
  ├─ 2. 广告拦截（每日同步上游与补丁）──→ REJECT
  ├─ 3. 13 个业务分组 ──→ AI / 流媒体 / 常用海外服务
  ├─ 4. 中国大陆域名与 IP（默认开启 IPv6）──→ DIRECT
  └─ 5. 其余境外流量 ──→ 主代理（地区优选或直选节点）
```

- **策略分组**：内置主代理（已过滤流量/到期提示，直接平铺有效节点）与 DIRECT；静态配置含 香港 / 日本 / 新加坡 / 台湾 / 美国 自动优选，Clash 与 Concord 按订阅动态建组至多 23 个地区；业务规则划分为 AI、流媒体与常用海外服务共 13 个独立分组。
- **单源自托管**：锁定 MetaCubeX 与 AWAvenue 上游并叠加本地补丁，每日编译后发布至 rules 分支；任一规则集条目骤降超 50% 自动中止发布。
- **默认兼容**：全端默认启用加密 DNS、真实 IP 白名单与 IPv6，兼容局域网访问、公共 Wi-Fi 登录门户与系统对时。

了解仓库流水线与各端细节差异，可参阅 [工作原理](./docs/architecture.md) 与 [客户端支持说明](./docs/client-capability-matrix.md)。

---

## 独立规则集

如果你自己维护配置或使用 sing-box 等客户端，可直接从 rules 分支按需订阅单条规则。仓库每日输出 **26 组规则（23 域名 + 3 IP）**，涵盖 mrs、sing-box、domain-set、surge、quantumult-x、egern 六种原生格式（其中 mrs 与 sing-box 按 domain / ip 分目录，其余格式直接位于各自目录下）：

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

1. **拉取超时**：各客户端说明页内均附有备用镜像加速链接；Clash / Concord 可直接修改脚本顶部的 `CDN_PREFIX`。
2. **地区组为空**：脚本会自动剔除“剩余流量 / 到期”等提示项；Clash / Concord 默认同地区存在 2 个及以上有效节点才建组。

</details>

<details>
<summary>如何在本地运行检查或试跑规则构建？</summary>
<br />

仓库脚本仅依赖 Node.js 内置模块，无需安装任何 npm 依赖：

```bash
node scripts/verify.mjs
node scripts/build-yaml.mjs --check
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
node scripts/check-urls.mjs
```

</details>

---

以 [MIT License](./LICENSE) 开源 · 上游规则与图标版权归原作者所有 · 仅供网络路由测试与技术交流，不提供任何节点，请遵守当地法律法规。
