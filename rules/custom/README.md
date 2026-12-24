[← 返回首页](../../README.md) · [规则集目录](../README.md) · [工作原理](../../docs/architecture.md)

# 自定义规则补丁

如需在不修改上游仓库的前提下给某个规则集补充域名或放行误杀网址，可在 `rules/custom/` 下维护补丁文件。补丁会在编译前统一生效，一次修改自动同步至全部 6 种客户端格式。

## 目录约定

| 路径 | 作用 | 示例 |
| --- | --- | --- |
| `rules/custom/extra/<id>.txt` | 向对应规则集追加条目 | [extra/custom.txt](extra/custom.txt) |
| `rules/custom/exclude/<id>.txt` | 从对应规则集放行误杀条目 | [exclude/ads.txt](exclude/ads.txt) |

## 使用步骤

1. 在 [rules/manifest.json](../manifest.json) 中找到目标规则集 `id`（例如 `ads`、`ai`、`proxy`、`tv`、`telegram-ip`）。
2. 在 `extra/` 或 `exclude/` 下新建或编辑对应的 `<id>.txt` 文件，按行填写域名或 IP 网段。
3. 运行下方本地验证命令确认无语法错误，提交推送到主分支后将在下次同步时自动生效。

> [!NOTE]
> 聚合规则集 `tv` 会先合并 5 个流媒体子集，再应用 `extra/tv.txt` 与 `exclude/tv.txt`。重复条目与已被上级后缀覆盖的子域名会在构建时自动去重精简。

## 支持写法

每行一条规则，`#` 开头为注释：

```text
# 域名后缀（匹配根域名及全部子域名，+. 与 . 效果一致）
+.example.com
.example.org

# 精确域名（仅匹配该主机名）
api.example.net

# 也兼容常见规则前缀
DOMAIN-SUFFIX,suffix.example.com
DOMAIN,exact.example.com

# IP 网段（仅对 IP 类规则集生效）
198.51.100.0/24
2001:db8::/32
```

在 `exclude/<id>.txt` 中写入后缀（`.example.com` 或 `+.example.com`）会连同其全部子域名一起放行；写入精确域名（`api.example.net`）会精确移除该域名及其同名后缀条目。若上游规则集包含更宽泛的父后缀（如 `+.example.net`），仅排除子域无法拆开父后缀，构建时会输出遮蔽告警；IP 类补丁通过 CIDR 差集支持超网剔除与子网拆分。

## 本地验证

```bash
node scripts/verify.mjs
```

```bash
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
```
