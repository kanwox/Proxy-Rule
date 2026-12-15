[← 返回首页](../README.md) · [工作原理](../docs/architecture.md) · [客户端支持说明](../docs/client-capability-matrix.md) · [自定义补丁](custom/README.md)

# 规则集目录

本仓库的全部规则仅来源于 [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) 与 [TG-Twilight/AWAvenue-Ads-Rule](https://github.com/TG-Twilight/AWAvenue-Ads-Rule)（秋风广告规则），叠加本仓自定义补丁后，由 GitHub Actions 每日自动编译、校验并发布到独立的 `rules` 分支，供所有客户端按需订阅。

## 订阅地址规律

所有规则集统一发布在 `rules` 分支，可直接通过 jsdMirror CDN 访问（若遇限流可替换为 GitHub Raw）：

```text
BASE = https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules

# 二进制格式
${BASE}/mrs/domain/<id>.mrs           # Clash（mihomo 内核）/ Concord / Stash（域名）
${BASE}/mrs/ip/<id>.mrs               # Clash（mihomo 内核）/ Concord / Stash（IP）
${BASE}/sing-box/domain/<id>.srs      # sing-box（域名）
${BASE}/sing-box/ip/<id>.srs          # sing-box（IP）

# 文本与 YAML 格式
${BASE}/domain-set/<id>.list          # Surge / Surfboard / Shadowrocket（纯域名集）
${BASE}/surge/<id>.list               # Surge / Loon / Shadowrocket / Surfboard（含 cn-ip-no-resolve.list）
${BASE}/quantumult-x/<id>.list        # Quantumult X（原生语法，opt-parser=false）
${BASE}/egern/<id>.yaml               # Egern（标准 YAML）
```

## 规则集分类速览（共 26 个）

- **广告与私网（3 个）**：`ads`（秋风广告规则，支持 `exclude/ads.txt` 白名单）、`private`（局域网与私网域名）、`synology`（群晖官方服务与 DDNS）
- **常用平台（12 个）**：`youtube`、`twitter`、`tiktok`、`telegram`、`spotify`、`ai`（境外 AI 服务）、`github`、`steam`、`paypal`、`google`、`apple`、`microsoft`
- **国际流媒体（6 个）**：`tv`（自动合并下方 5 项，便于统一分流）、`netflix`、`disney`、`primevideo`、`apple-tvplus`、`hbo`
- **基础分流（2 个）**：`proxy`（境外代理域名）、`cn`（中国大陆域名）
- **IP 段规则（3 个）**：
  - `private-ip`：私网与保留地址（默认带 `no-resolve`；刻意不生成 `quantumult-x` 版本，避免触发回环冲突）
  - `telegram-ip`：Telegram 服务器 IP 段（Surge / Egern 带 `no-resolve`，Quantumult X 按原生语法省略）
  - `cn-ip`：中国大陆 IP 段（默认不带 `no-resolve`；额外生成 `surge/cn-ip-no-resolve.list` 供 Surfboard 使用）

完整来源与阈值定义见 [rules/manifest.json](manifest.json)。

## 发布前的自动体检

每次同步推送到 `rules` 分支前，脚本都会完成四项自动检查，任意一项不通过即中止发布，确保线上规则稳定可用：

1. **条目下限检查**：每个规则集都设有最低条目数门槛，防止上游拉取异常或返回空白内容。
2. **格式与客户端防错**：自动检查各格式语法与二进制文件头（`.mrs` / `.srs`），确保 `domain-set` 无非法前缀、Quantumult X 不含 `no-resolve` 与本地回环网段。
3. **骤降超 50% 自动中止**：与上一次发布的统计结果对比，任意规则集条目数突然减少超过一半时立即停止推送，避免误伤正常流量。
4. **无变动不重复提交**：仅在规则内容实际发生变化时更新 `rules` 分支，减少无效记录。

<details>
<summary>本地演练构建命令（无需安装 mihomo 或 sing-box）</summary>

```bash
# 拉取上游并生成全部文本格式与校验报告到临时目录
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
```

</details>
