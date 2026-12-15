[← 返回主页](../README.md) · [规则架构](../docs/architecture.md) · [客户端能力矩阵](../docs/client-capability-matrix.md) · [自定义补丁](custom/README.md)

# 规则集构建与订阅目录

本仓库采用**「单一上游 → 统一 IR → 多格式编译 + 熔断校验 → 独立 `rules` 分支」**架构。每日由 GitHub Actions 自动拉取上游规则、应用本仓 [rules/custom/](custom/README.md) 补丁、编译为 6 种客户端原生格式并通过安全熔断校验后，以单提交孤儿分支形式发布至 `rules` 分支。

> [!IMPORTANT]
> **主分支与产物分支解耦**：`main` 分支仅存放客户端模板、构建清单（[manifest.json](manifest.json)）、编译器与少量自定义补丁，保持仓库体积精简；所有编译后的 `.mrs`、`.srs`、`.list`、`.yaml` 规则集产物统一发布在 `rules` 分支。

## 上游数据源

| 上游标识 | 来源仓库 | 分支 | 用途 | 许可 |
| --- | --- | --- | --- | --- |
| `metacubex` | [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) | `meta` | 21 个原子域名集 + 3 个原子 IP 集 | GPL-3.0 |
| `awavenue` | [TG-Twilight/AWAvenue-Ads-Rule](https://github.com/TG-Twilight/AWAvenue-Ads-Rule) | `main` | `ads` 广告拦截域名集（低误杀，兼顾国内外 SDK） | GPL-3.0 |

## 输出格式与订阅前缀

统一 CDN 前缀：`https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules`

| 格式目录 | 文件路径模式 | 适用客户端 | 说明 |
| --- | --- | --- | --- |
| `mrs/` | `mrs/domain/<id>.mrs`、`mrs/ip/<id>.mrs` | Clash（mihomo 内核）、Concord、Stash | 官方 `mihomo convert-ruleset` 编译的 Zstd 二进制规则集 |
| `surge/` | `surge/<id>.list`（另含 `surge/cn-ip-no-resolve.list`） | Surge、Surfboard、Loon、Shadowrocket | 标准 `DOMAIN` / `DOMAIN-SUFFIX` / `IP-CIDR` / `IP-CIDR6` 规则集 |
| `domain-set/` | `domain-set/<id>.list` | Surge、Surfboard、Shadowrocket | 原生 `DOMAIN-SET` 域名集（`.domain` 与裸域名，仅域名类规则集） |
| `quantumult-x/` | `quantumult-x/<id>.list` | Quantumult X | 原生 `HOST` / `HOST-SUFFIX` / `IP-CIDR` / `IP6-CIDR`，零解析器（`opt-parser=false`）、无 `no-resolve`、严禁回环段 |
| `egern/` | `egern/<id>.yaml` | Egern | 标准 `domain_set` / `domain_suffix_set` / `ip_cidr_set` / `ip_cidr6_set` YAML，按需带 `no_resolve: true` |
| `sing-box/` | `sing-box/domain/<id>.srs`、`sing-box/ip/<id>.srs` | sing-box | 官方 `sing-box rule-set compile` 编译的 `version: 2` 二进制规则集 |

## 26 个规则集清单

### 域名规则集（22 原子 + 1 聚合）

| ID | 说明 | 上游 / 聚合源 | 输出格式 |
| --- | --- | --- | --- |
| `private` | 局域网与私网域名 | `metacubex` (`geosite/private`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `ads` | 秋风广告拦截 | `awavenue`（叠加 `exclude/ads.txt`） | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `synology` | 群晖官方服务与 DDNS | `metacubex` (`geosite/synology`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `youtube` | YouTube | `metacubex` (`geosite/youtube`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `twitter` | X / Twitter | `metacubex` (`geosite/twitter`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `tiktok` | TikTok | `metacubex` (`geosite/tiktok`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `telegram` | Telegram 域名 | `metacubex` (`geosite/telegram`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `spotify` | Spotify | `metacubex` (`geosite/spotify`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `ai` | AI 服务（非中国大陆） | `metacubex` (`geosite/category-ai-!cn`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `github` | GitHub | `metacubex` (`geosite/github`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `steam` | Steam | `metacubex` (`geosite/steam`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `paypal` | PayPal | `metacubex` (`geosite/paypal`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `netflix` | Netflix | `metacubex` (`geosite/netflix`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `disney` | Disney+ | `metacubex` (`geosite/disney`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `primevideo` | Amazon Prime Video | `metacubex` (`geosite/primevideo`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `apple-tvplus` | Apple TV+ | `metacubex` (`geosite/apple-tvplus`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `hbo` | HBO / Max | `metacubex` (`geosite/hbo`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `tv` | 国际流媒体聚合 | 聚合 `netflix` + `disney` + `primevideo` + `apple-tvplus` + `hbo` | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `google` | Google | `metacubex` (`geosite/google`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `apple` | Apple | `metacubex` (`geosite/apple`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `microsoft` | Microsoft | `metacubex` (`geosite/microsoft`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `proxy` | 海外代理域名 | `metacubex` (`geosite/geolocation-!cn`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `cn` | 中国大陆域名 | `metacubex` (`geosite/cn`) | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |

### IP 规则集（3 原子）

| ID | 说明 | 上游 | `no-resolve` 语义 | 输出格式 |
| --- | --- | --- | --- | --- |
| `private-ip` | 局域网与保留地址 IP 段 | `metacubex` (`geoip/private`) | 开启（`true`） | `mrs`, `surge`, `egern`, `sing-box`（**刻意排除 `quantumult-x`**，避免引入回环段） |
| `telegram-ip` | Telegram IP 段 | `metacubex` (`geoip/telegram`) | 开启（`true`，QX 除外） | `mrs`, `surge`, `quantumult-x`, `egern`, `sing-box` |
| `cn-ip` | 中国大陆 IP 段 | `metacubex` (`geoip/cn`) | 默认关闭；另产出 `surge/cn-ip-no-resolve.list` 供 Surfboard | `mrs`, `surge`, `quantumult-x`, `egern`, `sing-box` |

## 校验与熔断机制

构建脚本在推送 `rules` 分支前执行四层校验，任意一项不通过即中止发布并保持线上规则不受影响：

1. **最小条目门槛（`minCount`）**：防止上游返回空文件或截断内容。
2. **格式与客户端安全校验**：
   - `quantumult-x` 严禁出现 `no-resolve` 与任何回环/未指定网段（`127.0.0.0/8`、`0.0.0.0/8`、`0.0.0.0/32`、`::1/128`、`::/128`）；
   - `domain-set` 严禁出现 `+.` 或 `DOMAIN,` 前缀；
   - `egern` 校验标准 `*_set` 键名与 2 空格无 Tab 缩进；
   - `sing-box` 校验 `version: 2` 且不含空数组；
   - 二进制魔数校验：`.mrs` 必须以 Zstd 魔数 `28 b5 2f fd` 开头，`.srs` 必须以 `53 52 53`（`SRS`）开头。
3. **骤降熔断（Safety Gate）**：与上次 `rules` 分支 `metadata.json` 对比，任意规则集条目数骤降超过 **50%** 时立即熔断报错。
4. **内容哈希去重**：所有规则文件计算确定性 SHA-256 摘要，上游无实质变更时不产生无意义提交。

> [!TIP]
> 本地无需安装 `mihomo` 与 `sing-box` 即可完成全量文本格式编译与校验演练：
> ```bash
> node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
> ```
