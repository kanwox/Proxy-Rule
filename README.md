# Proxy-Rule 规则集产物分支（`rules`）

本分支由 GitHub Actions 自动构建并单提交发布，请勿手动修改。
构建源码、清单配置与自定义补丁位于主分支（[`main`](https://github.com/kanwox/Proxy-Rule)）。

## 构建概览

- 构建时间（UTC）：`2026-12-19T07:17:10.972Z`
- 规则集总数：**26**（域名 23 / IP 3）
- 二进制产物（`.mrs` / `.srs`）：`已编译`
- 内容摘要（SHA-256）：`7a803c98a8dc8e992e7a394e201a51cbd8650e520e4a87c8dbb0a9d3e087affa`
- 统一 CDN 前缀：`https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules`

## 目录结构

| 目录 | 格式 | 适用客户端 |
| --- | --- | --- |
| `mrs/{domain,ip}/<id>.mrs` | mihomo MRS 二进制 | Clash（mihomo 内核）、Concord、Stash |
| `surge/<id>.list` | Surge RULE-SET（另含 `cn-ip-no-resolve.list`） | Surge、Surfboard、Loon、Shadowrocket |
| `domain-set/<id>.list` | 原生 DOMAIN-SET | Surge、Surfboard、Shadowrocket |
| `quantumult-x/<id>.list` | Quantumult X 原生列表（`opt-parser=false`） | Quantumult X |
| `egern/<id>.yaml` | Egern 标准 YAML 规则集 | Egern |
| `sing-box/{domain,ip}/<id>.srs` | sing-box SRS 二进制（`version: 2`） | sing-box |

## 规则集清单

| ID | 类型 | 条目数 | 细分统计 | 输出格式 |
| --- | --- | ---: | --- | --- |
| `private` | `domain` | 132 | suffix=118, exact=14 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `ads` | `domain` | 917 | suffix=917, exact=0 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `synology` | `domain` | 20 | suffix=20, exact=0 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `youtube` | `domain` | 178 | suffix=177, exact=1 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `twitter` | `domain` | 24 | suffix=24, exact=0 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `tiktok` | `domain` | 39 | suffix=33, exact=6 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `telegram` | `domain` | 21 | suffix=21, exact=0 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `spotify` | `domain` | 25 | suffix=18, exact=7 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `ai` | `domain` | 241 | suffix=196, exact=45 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `github` | `domain` | 60 | suffix=31, exact=29 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `steam` | `domain` | 60 | suffix=42, exact=18 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `paypal` | `domain` | 245 | suffix=244, exact=1 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `netflix` | `domain` | 24 | suffix=24, exact=0 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `disney` | `domain` | 222 | suffix=218, exact=4 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `primevideo` | `domain` | 24 | suffix=14, exact=10 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `apple-tvplus` | `domain` | 8 | suffix=1, exact=7 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `hbo` | `domain` | 65 | suffix=65, exact=0 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `google` | `domain` | 851 | suffix=832, exact=19 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `apple` | `domain` | 1426 | suffix=1415, exact=11 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `microsoft` | `domain` | 638 | suffix=621, exact=17 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `proxy` | `domain` | 26659 | suffix=26557, exact=102 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `cn` | `domain` | 110177 | suffix=110177, exact=0 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `tv` | `domain` | 343 | suffix=322, exact=21 | `mrs`, `surge`, `domain-set`, `quantumult-x`, `egern`, `sing-box` |
| `private-ip` | `ip` | 28 | ipv4=16, ipv6=12 | `mrs`, `surge`, `egern`, `sing-box` |
| `telegram-ip` | `ip` | 12 | ipv4=8, ipv6=4 | `mrs`, `surge`, `quantumult-x`, `egern`, `sing-box` |
| `cn-ip` | `ip` | 5427 | ipv4=4134, ipv6=1293 | `mrs`, `surge`, `quantumult-x`, `egern`, `sing-box` |
