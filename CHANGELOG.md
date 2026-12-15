[← 返回主页](./README.md) · [系统架构](./docs/architecture.md) · [V2 迁移指南](./docs/migration-v2.md)

# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范记录重要变更。

## [2.0.0] - 2026-12-15

### Breaking Changes

- **目录结构标准化**：将 9 个客户端目录从仓库根路径统一迁入 `clients/<client>/`（`clash/clash.js`、`concord/concord.js`、`egern/egern.yaml`、`loon/loon.conf`、`quantumult-x/quantumult-x.conf`、`shadowrocket/shadowrocket.conf`、`stash/stash.yaml`、`surfboard/surfboard.conf`、`surge/surge.conf`），详见 [V2 迁移指南](./docs/migration-v2.md)。
- **全端切换至自托管 `rules` 分支**：所有 9 端客户端配置与脚本统一指向本仓独立 `rules` 分支，移除全部第三方转译规则源依赖。
- **Stash 规则提供者更名**：`lan-cidr` 统一更名为 `private-ip`；Clash / Concord / Stash 原 5 个流媒体规则提供者合并为聚合规则集 `tv-domain`。

### Added

- **单源多格式规则构建引擎（`rules/` & `scripts/rules/`）**：
  - 新增声明式清单 `rules/manifest.json`，以 `MetaCubeX/meta-rules-dat@meta` 与 `TG-Twilight/AWAvenue-Ads-Rule@main` 为双上游，结合 `rules/custom/{extra,exclude}/` 本仓补丁，构建 26 个规则集（22 个原子域名 + 1 个聚合 `tv` + 3 个原子 IP）。
  - 支持统一 IR 解析、去重排序、父后缀覆盖剪枝与 6 种格式编译：`mrs/{domain,ip}`、`domain-set`、`surge`（含 `cn-ip-no-resolve.list`）、`quantumult-x`、`egern`、`sing-box/{domain,ip}`。
  - 新增编译校验与骤降超 50% 安全熔断机制（`scripts/rules/validate.mjs`）及每日自动发布工作流 `.github/workflows/sync-rules.yml`（单提交孤儿推送至 `rules` 分支）。
- **规则管线离线单元测试**：新增 `scripts/verify/rules-pipeline.mjs` 并接入 `scripts/verify.mjs`，零外部依赖覆盖清单、解析、编译、QX 防回环与熔断校验。
- **视觉与文档体系升级**：
  - 新增明暗主题自适应矢量横幅 `docs/assets/banner-light.svg` 与 `docs/assets/banner-dark.svg`。
  - 新增 [系统架构说明](./docs/architecture.md)、[V2 迁移指南](./docs/migration-v2.md)、[规则集目录](./rules/README.md)、[自定义补丁说明](./rules/custom/README.md) 与本更新日志。
  - 新增 `.editorconfig` 与 GitHub Issue 表单模板（`.github/ISSUE_TEMPLATE/{config,rule-feedback,client-issue}.yml`）。

### Changed

- **全 9 端规则能力全面对齐**：
  - 全端接入完整 `cn` 域名集与本仓 `cn-ip` 规则集；Loon 彻底取消 `geoip-url` 与外部 MMDB 依赖。
  - 流媒体分流统一合并为单条聚合规则集 `tv`，原手写内联 Synology 与 Apple TV+ 规则全部收编至托管规则集。
  - Surge、Surfboard、Shadowrocket 全部 17 个域名规则集升级为原生 `DOMAIN-SET`；Surfboard 大陆 IP 切换为带 `no-resolve` 的 `surge/cn-ip-no-resolve.list`。
  - Quantumult X 全部 19 条远程规则集升级为原生 `HOST*` / `IP-CIDR*` 格式并统一设置 `opt-parser=false`。
  - Clash 与 Concord 脚本新增可调参数 `ADS_INTERVAL = 86400`，三端 MRS 配置广告更新周期统一为 24 小时。
- **重构首页与能力矩阵**：重写 `README.md`（自适应明暗横幅、`flat-square` 动态徽章、紧凑导入矩阵、两张 Mermaid 架构/分流流程图与规则集订阅入口）并全面同步 `docs/client-capability-matrix.md`。
- **升级校验与外链巡检**：升级 `scripts/verify/` 全套离线检查与 `scripts/check-urls.mjs`（支持 `--skip-self-rules` 与清单上游源检查）。

### Removed

- 移除仓库顶层旧版客户端目录与分散的手写内联 Synology / Apple TV+ 规则片段。
- 移除 Loon 外部 GeoIP MMDB 配置与 Quantumult X 内置 `FILTER_REGION` 依赖。

---

## [1.0.0] - 2026-12-10

### Added

- 建立覆盖 9 个现代代理客户端（Clash、Concord、Egern、Loon、Quantumult X、Shadowrocket、Stash、Surfboard、Surge）的统一分流配置与策略组体系。
- 实现全端加密 DNS（DoH3 / DoH）、Real-IP 白名单、Portal / LANCache 系统 DNS 定向、防代理回环与按端适配的 QUIC 治理。
- 建立零外部依赖的模块化离线回归校验套件（`scripts/verify.mjs`）与外链巡检脚本（`scripts/check-urls.mjs`），配套 `verify.yml`、`check-urls.yml` 与 `dependabot.yml`。
- 编写 [客户端能力矩阵](./docs/client-capability-matrix.md) 作为 9 端版本门槛与技术语义单一事实来源。
