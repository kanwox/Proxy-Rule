[← 返回首页](../../README.md) · [规则集目录](../README.md) · [工作原理](../../docs/architecture.md)

# 自定义规则补丁

如果想在不动上游仓库的前提下，给某个规则集临时补充域名，或放行误杀的网址，可以直接在 `rules/custom/` 下维护补丁文件。补丁会在编译前统一生效，一次改动会自动同步到全部 6 种客户端格式。

## 使用方法（3 步）

1. **查看目标规则集 ID**：在 [rules/manifest.json](../manifest.json) 中找到想调整的规则集 `id`（例如 `ads`、`ai`、`proxy`、`tv`、`telegram-ip`）。
2. **按需新增或编辑补丁文件**：
   - **追加规则**：在 `rules/custom/extra/` 下新建 `<id>.txt`（例如 `extra/ai.txt`），可参考模板 [extra/custom.txt](extra/custom.txt)。
   - **剔除误杀**：在 `rules/custom/exclude/` 下新建或编辑 `<id>.txt`（仓库已预置广告白名单 [exclude/ads.txt](exclude/ads.txt)）。
3. **本地验证后提交**：运行下方命令确认格式无误，推送到主分支后会在下次自动同步时一并生效。

> [!NOTE]
> 聚合规则集 `tv` 会先合并 5 个流媒体子集，再应用 `extra/tv.txt` 与 `exclude/tv.txt`。若存在重复条目或已被上级后缀包含的子域名，脚本会在编译时自动去重精简。

## 支持写法

每行一条规则，`#` 开头为注释，支持域名后缀、精确域名与 IP 网段：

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

在 `exclude/<id>.txt` 中写入后缀（`.example.com` 或 `+.example.com`）会连同其全部子域名一起放行；写入精确域名（`api.example.net`）则只移除该条目本身。

## 本地验证

```bash
# 运行离线校验（检查语法、补丁解析与全仓规范）
node scripts/verify.mjs

# 实测拉取上游并叠加补丁编译（跳过二进制步骤）
node scripts/rules/sync.mjs --out .tmp/rules-smoke --skip-binary
```
