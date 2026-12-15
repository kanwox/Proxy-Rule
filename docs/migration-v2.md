[← 返回主页](../README.md) · [系统架构](./architecture.md) · [客户端能力矩阵](./client-capability-matrix.md) · [更新日志](../CHANGELOG.md)

# V2 迁移指南

Proxy-Rule V2 完成了仓库目录标准化、单源自托管规则体系建设以及全 9 端规则与能力对齐。如果你正在使用 V1 版本的配置或覆写脚本，请按本指南更新导入链接并检查本地微调项。

> [!IMPORTANT]
> V2 移除了仓库根目录下的旧客户端目录（如 `Clash/`、`Surge/`、`QuantumultX/` 等），统一迁入 `clients/<client>/`。使用旧链接的用户需手动更新导入 URL。

## 1. V2 核心变化速览

- **目录与文件命名标准化**：全部 9 个客户端统一迁至全小写 `clients/<client>/<client>.<ext>` 路径。
- **独立 `rules` 分支自托管规则**：全 9 端彻底告别多方第三方规则仓库，统一订阅本仓每日自动构建的 `kanwox/Proxy-Rule@rules`（双上游 `MetaCubeX/meta-rules-dat` + `TG-Twilight/AWAvenue-Ads-Rule` + 本仓 `rules/custom/` 补丁）。
- **全端统一完整 `cn` 与本仓 `cn-ip`**：所有 9 个客户端均接入完整的大陆域名规则集 `cn` 与本仓编译的大陆 IP 规则集 `cn-ip`；**Loon 彻底取消外部 MMDB 数据库依赖**。
- **流媒体规则集聚合为 `tv`**：原 5 条独立流媒体规则集在客户端配置中合并为单条 `tv` 规则集（同时在 `rules` 分支继续保留 `netflix`、`disney`、`primevideo`、`apple-tvplus`、`hbo` 5 个原子集供独立订阅）；原手写内联 Synology 与 Apple TV+ 规则全部收编至远程规则集。
- **客户端原生性能优化**：
  - **Surge / Surfboard / Shadowrocket**：全部 17 个域名规则集升级为原生纯域名 `DOMAIN-SET`。
  - **Quantumult X**：全部 19 条远程规则集升级为原生 `HOST*` / `IP-CIDR*` 格式并统一设置 `opt-parser=false`，免去资源解析器转换开销。
  - **Stash**：原 `lan-cidr` 规则提供者统一更名为 `private-ip`，与 Clash / Concord 保持一致。

## 2. 导入链接映射表（V1 → V2）

请将客户端中的旧配置 URL 替换为对应的 V2 路径（下表以 jsdMirror 镜像链接为例；如需 GitHub Raw 直链，将 `https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@main/` 替换为 `https://raw.githubusercontent.com/kanwox/Proxy-Rule/main/`）：

| 客户端 | V1 旧路径（已废弃） | V2 新路径（推荐） |
| :--- | :--- | :--- |
| **Clash** | `Clash/Clash_rule.js` | `clients/clash/clash.js` |
| **Concord** | `Concord/Concord_rule.js` | `clients/concord/concord.js` |
| **Egern** | `Egern/Egern.yaml` | `clients/egern/egern.yaml` |
| **Loon** | `Loon/Loon.conf` | `clients/loon/loon.conf` |
| **Quantumult X** | `QuantumultX/QuantumultX.conf` | `clients/quantumult-x/quantumult-x.conf` |
| **Shadowrocket** | `Shadowrocket/Shadowrocket.conf` | `clients/shadowrocket/shadowrocket.conf` |
| **Stash** | `Stash/Stash.yaml` | `clients/stash/stash.yaml` |
| **Surfboard** | `Surfboard/Surfboard.conf` | `clients/surfboard/surfboard.conf` |
| **Surge** | `Surge/Surge.conf` | `clients/surge/surge.conf` |

## 3. 各客户端迁移注意事项

### Clash & Concord（脚本覆写）
- 将客户端覆写脚本地址更新为 `clients/clash/clash.js` 或 `clients/concord/concord.js`。
- V2 新增可调常量 `ADS_INTERVAL = 86400`（广告规则每日更新），其余常驻参数（`CDN_PREFIX`、`DEFAULT_IP_VERSION`、`REGION_MIN_NODES`、`RS_INTERVAL`、`PREFER_H3`、`BLOCK_QUIC`、`INHERIT_SUB_DNS` 及 Concord 的 `SMART_POLICY_PRIORITY`）名称与语义均保持向后兼容。
- 原 5 个流媒体规则提供者已合并为 `tv-domain`，若有二次覆写脚本引用旧提供者名请同步更新。

### Stash
- 更新配置地址至 `clients/stash/stash.yaml`，并按 [Stash 文档](../clients/stash/README.md) 重新填入个人节点订阅。
- 若存在个人覆写（Override）引用了旧的 `lan-cidr` 或独立流媒体规则集名，请分别替换为 `private-ip` 与 `tv-domain`。

### Loon
- 更新配置地址至 `clients/loon/loon.conf`，重新填写 `[Remote Proxy]` 订阅。
- **零 MMDB 清理**：V2 已移除 `[General]` 中的 `geoip-url`，不再需要下载或更新任何外部 GeoIP MMDB 文件，客户端内原有的旧 MMDB 缓存可直接清理。

### Surge & Shadowrocket
- 更新配置地址至 `clients/surge/surge.conf` 或 `clients/shadowrocket/shadowrocket.conf`。
- 17 个域名规则集已切换为 `DOMAIN-SET`（指向 `rules` 分支 `domain-set/*.list`），2 个 IP 集使用 `RULE-SET`（指向 `surge/*.list`）。若使用 Surge 个人模块覆写规则顺序，请注意原 `RULE-SET` 域名规则已变为 `DOMAIN-SET`。

### Surfboard
- 更新配置地址至 `clients/surfboard/surfboard.conf`；若通过 `#!include` 引用本仓配置，请同步修改 `#!include` 后的远程路径为 `clients/surfboard/surfboard.conf`。
- 原生 `GEOIP,CN,DIRECT,no-resolve` 已替换为本仓专用 `surge/cn-ip-no-resolve.list`，保持防解析阻塞语义不变。

### Quantumult X
- 更新配置地址至 `clients/quantumult-x/quantumult-x.conf`，检查 `[server_remote]` 订阅标签（默认 `tag=All`）。
- 全部 19 条 `[filter_remote]` 均已设为 `opt-parser=false`（包括广告规则 `ads.list`）并移除内置 `FILTER_REGION`，请勿手动改回 `opt-parser=true`。

### Egern
- 更新配置地址至 `clients/egern/egern.yaml`，将 `静态` 策略组 `urls`（`&sub_urls`）中的占位符替换为个人节点订阅地址。
- `dns.forward` 与 `rules` 均已全面切换为本仓 `egern/*.yaml`，不再依赖内置 `geoip: CN`。

## 4. 独立规则集用户迁移

如果此前仅引用了旧配置中的第三方规则链接，可直接切换至本仓 `rules` 分支：

- **统一路径模板**：`https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules/<format>/<id>.<ext>`
- **完整规则集索引**：见 [规则集目录](../rules/README.md)（支持 `mrs/{domain,ip}`、`domain-set`、`surge`、`quantumult-x`、`egern`、`sing-box/{domain,ip}` 6 种格式）。
- **流媒体规则选择**：追求简洁与统一策略组建议直接订阅聚合规则集 `tv`；若需将 Netflix、Disney+、Prime Video、Apple TV+、HBO 分别指向不同地区节点，可继续单独订阅对应的 5 个原子规则集。

## 5. 迁移后验收自查

1. 在客户端日志中确认远程规则集全部下载成功（无 `404` 或语法错误）。
2. 检查策略组中 `主代理`、地区测速组与 13 个业务组节点均正常载入。
3. 验证基础连通性：访问国内站点（应直连 `cn` / `cn-ip`）、海外站点（应走对应业务组或 `proxy`）、局域网地址（`.lan` / `.home` / 内网 IP 应直连且返回真实 IP）。
4. 若升级后仍遇到问题，请携带客户端版本与脱敏日志前往 [Issue 模板](../.github/ISSUE_TEMPLATE/client-issue.yml) 反馈。
