[← 返回首页](../README.md) · [工作原理](../docs/architecture.md) · [客户端支持说明](../docs/client-capability-matrix.md) · [自定义补丁](custom/README.md)

# 规则集目录

本仓库的全部规则由两个上游叠加 [自定义补丁](custom/README.md) 每日自动编译、校验并发布到独立的 `rules` 分支，供各类代理客户端订阅。

## 上游来源

| 上游 | 仓库与分支 | 用途 |
| --- | --- | --- |
| MetaCubeX | [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat)（`meta`） | 24 个基础域名集与 3 个 IP 段规则集 |
| 秋风广告规则 | [TG-Twilight/AWAvenue-Ads-Rule](https://github.com/TG-Twilight/AWAvenue-Ads-Rule)（`main`） | `ads` 广告拦截规则集 |

## 订阅地址

将下方任一基础前缀与路径模板拼接即可订阅所需规则集。

**CDN 镜像前缀（国内推荐）**

```text
https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules
```

**GitHub 原链前缀**

```text
https://raw.githubusercontent.com/kanwox/Proxy-Rule/rules
```

| 格式 | 适用客户端 | 路径模板 |
| --- | --- | --- |
| `mrs` | Clash（mihomo 内核）、Concord、Stash | `mrs/{domain,ip}/<id>.mrs` |
| `sing-box` | sing-box | `sing-box/{domain,ip}/<id>.srs` |
| `domain-set` | Surge、Surfboard、Shadowrocket（纯域名） | `domain-set/<id>.list` |
| `surge` | Surge、Loon、Shadowrocket、Surfboard | `surge/<id>.list` |
| `quantumult-x` | Quantumult X（原生 `opt-parser=false`） | `quantumult-x/<id>.list` |
| `egern` | Egern | `egern/<id>.yaml` |

## 规则集分类

共包含 29 个规则集（完整配置与条目下限见 [rules/manifest.json](manifest.json)）：

| 分类 | 规则集 ID | 说明 |
| --- | --- | --- |
| 广告与直连服务（6） | `ads`、`private`、`synology`、`games-download-cn`、`apple-cn`、`microsoft-cn` | 广告拦截（支持白名单）、局域网域名、群晖服务及游戏下载/苹果/微软中国大陆分发 |
| 常用平台（12） | `youtube`、`twitter`、`tiktok`、`telegram`、`spotify`、`ai`、`github`、`steam`、`paypal`、`google`、`apple`、`microsoft` | 常见国际服务与境外 AI 平台 |
| 国际流媒体（6） | `tv`、`netflix`、`disney`、`primevideo`、`apple-tvplus`、`hbo` | `tv` 合并其余 5 项，便于统一分流 |
| 基础分流（2） | `proxy`、`cn` | 境外代理域名与中国大陆域名 |
| IP 段规则（3） | `private-ip`、`telegram-ip`、`cn-ip` | `quantumult-x/private-ip.list` 自动通过 CIDR 差集剔除回环与未指定网段；`cn-ip` 另含 `surge/cn-ip-no-resolve.list` 供 Surfboard |

## 自动校验机制

每次同步推送到 `rules` 分支前，脚本执行四项检查，任一不通过即中止发布：

- **条目下限检查**：每个规则集均设有最低条目门槛，防止上游拉取异常或返回空文件。
- **格式与防错校验**：核验各格式语法与 `.mrs` / `.srs` 文件头，确保 `domain-set` 无非法前缀、Quantumult X 不含 `no-resolve` 与本地回环/未指定网段。
- **变更熔断保护**：与上次发布的统计结果对比，任意规则集意外消失、条目骤降超过 50% 或高基数（>= 50）异常暴增超过 3 倍时立即停止更新。
- **无变动不提交**：仅当规则内容实际发生变化时更新 `rules` 分支。

<details>
<summary>本地演练构建命令（无需安装 mihomo 或 sing-box）</summary>

```bash
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
```

</details>
