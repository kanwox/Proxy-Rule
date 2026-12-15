[← 返回主页](../../README.md) · [规则集目录](../README.md) · [规则架构](../../docs/architecture.md)

# 自定义规则补丁说明

`rules/custom/` 用于在不修改上游仓库的前提下，对本仓构建出的 26 个规则集进行**追加（extra）**与**剔除（exclude）**微调。所有补丁均在统一中间表示（IR）阶段生效，因此一次修改会自动同步到 `mrs`、`surge`、`domain-set`、`quantumult-x`、`egern`、`sing-box` 全部 6 种目标格式。

## 目录约定

| 路径 | 作用 | 生效规则 |
| --- | --- | --- |
| `rules/custom/extra/<id>.txt` | 向规则集 `<id>` 追加条目 | 文件存在即自动并入对应规则集（示例模板见 [extra/custom.txt](extra/custom.txt)） |
| `rules/custom/exclude/<id>.txt` | 从规则集 `<id>` 剔除误杀条目 | 文件存在即自动从对应规则集剔除（默认内置 [exclude/ads.txt](exclude/ads.txt)） |

> [!NOTE]
> `<id>` 必须与 [rules/manifest.json](../manifest.json) 中定义的规则集 `id` 完全一致（例如 `ads`、`ai`、`proxy`、`cn`、`tv`、`telegram-ip`）。聚合规则集 `tv` 会先合并 5 个流媒体子集，再应用 `extra/tv.txt` 与 `exclude/tv.txt`。

## 支持语法

每行一条规则，支持 `#`、`;`、`//` 注释与空行：

```text
# 域名后缀（匹配根域与所有子域，+. 与 . 等价）
+.example.com
.example.org

# 精确域名
api.example.net

# 也兼容 Surge / Quantumult X 常见前缀写法
DOMAIN,exact.example.com
DOMAIN-SUFFIX,suffix.example.com

# IP CIDR（仅对 type: "ip" 的规则集生效）
198.51.100.0/24
2001:db8::/32
```

## 归一化与剔除语义

- **自动归一化**：所有域名统一转为小写、去重、按字典序确定性排序，并执行**父后缀覆盖剪枝**（若已存在后缀 `example.com`，自动剪除冗余子后缀 `sub.example.com` 与已被覆盖的精确域名）。
- **剔除优先级**：执行顺序为 `上游数据 -> extra 追加 -> exclude 剔除 -> 归一化剪枝`。
  - 在 `exclude/<id>.txt` 中写入后缀（`.example.com` / `+.example.com`）时，会剔除 `example.com` 及其所有子域与子后缀；
  - 写入裸域名（`foo.example.com`）时，会精确剔除对应的精确域名及同名后缀条目。

## 本地验证

修改补丁后，可离线验证解析/编译逻辑，或本地模拟全量同步：

```bash
node scripts/verify.mjs
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
```
