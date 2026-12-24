#!/usr/bin/env node
/**
 * Proxy-Rule 多格式规则构建与校验脚本。
 *
 * 用法：
 *   node scripts/rules/sync.mjs --out <dir> [--mihomo <path>] [--sing-box <path>] [--skip-binary] [--prev-metadata <path>] [--manifest <path>]
 */

import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    SINGBOX_RULE_SET_VERSION,
    compileDomainSet,
    compileEgernYaml,
    compileMrsSourceText,
    compileQuantumultXList,
    compileSingBoxJson,
    compileSurgeList
} from "./compilers.mjs";
import {
    applyExcludePatch,
    countIR,
    mergeIR,
    normalizeIR,
    parseCustomPatch,
    parseRulesetText
} from "./parsers.mjs";
import { checkSafetyGate, validateCompiledOutput } from "./validate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const USER_AGENT = "Proxy-Rule-Builder (+https://github.com/kanwox/Proxy-Rule)";
const HTML_BODY_RE = /^\s*(?:<!doctype\s+html\b|<html\b|<head\b|<title\b)/i;
const FETCH_CONCURRENCY = 6;
const BINARY_COMPILE_CONCURRENCY = 4;

function execFileAsync(file, args, options = {}) {
    return new Promise((resolve, reject) => {
        execFile(file, args, { maxBuffer: 16 * 1024 * 1024, ...options }, (err, stdout, stderr) => {
            if (err) {
                const detail = [stderr, stdout].map(s => String(s || "").trim()).filter(Boolean).join("\n");
                const wrapped = new Error(
                    `${path.basename(file)} ${args.join(" ")} 执行失败（exit=${err.code ?? "unknown"}）` +
                        (detail ? `:\n${detail}` : `: ${err.message}`)
                );
                wrapped.cause = err;
                wrapped.stderr = stderr;
                wrapped.stdout = stdout;
                reject(wrapped);
                return;
            }
            resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
        });
    });
}

async function runWithConcurrency(items, concurrency, worker) {
    const results = new Array(items.length);
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (nextIndex < items.length) {
            const current = nextIndex++;
            results[current] = await worker(items[current], current);
        }
    });
    await Promise.all(workers);
    return results;
}

function isDangerousOutPath(targetPath) {
    const resolved = path.resolve(targetPath);
    const parsed = path.parse(resolved);
    const dangerous = new Set([
        parsed.root,
        ROOT,
        process.cwd(),
        os.homedir(),
        path.resolve(os.tmpdir()),
        "/tmp",
        "/var",
        "/etc",
        "/usr"
    ]);
    return dangerous.has(resolved);
}

function parseArgs(argv) {
    const args = {
        out: "",
        mihomo: "mihomo",
        singBox: "sing-box",
        skipBinary: false,
        prevMetadata: "",
        manifest: path.join(ROOT, "rules/manifest.json")
    };

    for (let i = 0; i < argv.length; i++) {
        const flag = argv[i];
        if (flag === "--out") {
            args.out = argv[++i] || "";
        } else if (flag === "--mihomo") {
            args.mihomo = argv[++i] || "mihomo";
        } else if (flag === "--sing-box") {
            args.singBox = argv[++i] || "sing-box";
        } else if (flag === "--skip-binary") {
            args.skipBinary = true;
        } else if (flag === "--prev-metadata") {
            args.prevMetadata = argv[++i] || "";
        } else if (flag === "--manifest") {
            args.manifest = argv[++i] || args.manifest;
        } else if (flag === "--help" || flag === "-h") {
            console.log(
                "用法: node scripts/rules/sync.mjs --out <dir> [--mihomo <path>] [--sing-box <path>] [--skip-binary] [--prev-metadata <path>] [--manifest <path>]"
            );
            process.exit(0);
        } else {
            throw new Error(`未知命令行参数: ${flag}`);
        }
    }

    if (!args.out) {
        throw new Error("必须指定输出目录参数：--out <dir>");
    }

    args.out = path.resolve(process.cwd(), args.out);
    if (isDangerousOutPath(args.out)) {
        throw new Error(`拒绝使用危险输出目录（将被替换清空）：${args.out}`);
    }
    args.manifest = path.resolve(process.cwd(), args.manifest);
    if (args.prevMetadata) {
        args.prevMetadata = path.resolve(process.cwd(), args.prevMetadata);
    }
    return args;
}

async function fetchTextWithRetry(url, { retries = 3, timeoutMs = 30000 } = {}) {
    if (url.startsWith("file://")) {
        const text = fs.readFileSync(fileURLToPath(url), "utf8");
        if (!text.trim()) {
            throw new Error(`本地规则源为空 (${url})`);
        }
        if (HTML_BODY_RE.test(text)) {
            throw new Error(`本地规则源为 HTML 页面而非规则文本 (${url})`);
        }
        return text;
    }

    let lastError = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
        let shouldBreak = false;
        try {
            const res = await fetch(url, {
                method: "GET",
                headers: { "User-Agent": USER_AGENT },
                redirect: "follow",
                signal: AbortSignal.timeout(timeoutMs)
            });
            if (!res.ok) {
                await res.body?.cancel?.();
                lastError = new Error(`HTTP ${res.status}`);
                if (res.status === 404 || res.status === 410) {
                    shouldBreak = true;
                }
            } else {
                const contentType = (res.headers.get("content-type") || "").toLowerCase();
                if (contentType.includes("text/html") || contentType.includes("application/xhtml+xml")) {
                    await res.body?.cancel?.();
                    lastError = new Error(`上游返回非规则 Content-Type (${contentType})`);
                } else {
                    const text = await res.text();
                    if (!text.trim()) {
                        lastError = new Error("上游响应为空");
                    } else if (HTML_BODY_RE.test(text)) {
                        lastError = new Error("上游返回 HTML 页面而非规则文本");
                    } else {
                        return text;
                    }
                }
            }
        } catch (err) {
            lastError = err;
        }

        if (shouldBreak) break;
        if (attempt < retries) {
            const delayMs = attempt * 1500;
            await new Promise(resolve => setTimeout(resolve, delayMs));
        }
    }
    throw new Error(`拉取上游失败 (${url}): ${lastError instanceof Error ? lastError.message : String(lastError)}`);
}

function resolveUpstreamUrl(manifest, ruleset) {
    const upstream = manifest.upstreams?.[ruleset.upstream];
    if (!upstream) {
        throw new Error(`规则集 ${ruleset.id} 引用了未定义的上游: ${ruleset.upstream}`);
    }
    if (upstream.url) {
        return upstream.url;
    }
    if (upstream.baseUrl && ruleset.sourcePath) {
        return `${upstream.baseUrl.replace(/\/+$/, "")}/${ruleset.sourcePath.replace(/^\/+/, "")}`;
    }
    throw new Error(`规则集 ${ruleset.id} 无法解析上游 URL`);
}

function resolveUpstreamFormat(manifest, ruleset) {
    const upstream = manifest.upstreams?.[ruleset.upstream];
    return upstream?.format || "generic";
}

function sha256(data) {
    return crypto.createHash("sha256").update(data).digest("hex");
}

function writeFileEnsureDir(filePath, content) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
}

function readOptionalPatch(customDir, subDir, id, type) {
    const patchPath = path.join(customDir, subDir, `${id}.txt`);
    if (!fs.existsSync(patchPath)) return null;
    const text = fs.readFileSync(patchPath, "utf8");
    const relLabel = path.relative(ROOT, patchPath) || patchPath;
    const ir = parseCustomPatch(text, type, relLabel);
    const total = countIR(ir);
    return total > 0 ? { ir, count: total, sourceName: relLabel } : null;
}

function loadPreviousMetadata(prevPath) {
    if (!prevPath || !fs.existsSync(prevPath)) return null;
    const raw = fs.readFileSync(prevPath, "utf8");
    return JSON.parse(raw);
}

async function detectToolVersion(bin, versionArgs) {
    try {
        const { stdout, stderr } = await execFileAsync(bin, versionArgs);
        const firstLine = `${stdout}\n${stderr}`
            .split(/\r?\n/)
            .map(l => l.trim())
            .find(Boolean);
        return firstLine || "unknown";
    } catch {
        return "unknown";
    }
}

function replaceDirectoryAtomically(stagingDir, outDir) {
    const parentDir = path.dirname(outDir);
    fs.mkdirSync(parentDir, { recursive: true });

    const backupDir = path.join(
        parentDir,
        `.${path.basename(outDir)}.bak-${process.pid}-${Date.now()}`
    );
    const hadExisting = fs.existsSync(outDir);

    if (hadExisting) {
        fs.renameSync(outDir, backupDir);
    }
    try {
        fs.renameSync(stagingDir, outDir);
    } catch (err) {
        if (hadExisting && fs.existsSync(backupDir) && !fs.existsSync(outDir)) {
            fs.renameSync(backupDir, outDir);
        }
        throw err;
    }
    if (hadExisting) {
        fs.rmSync(backupDir, { recursive: true, force: true });
    }
}

function buildRulesBranchReadme(manifest, metadata) {
    const cdnBase = manifest.cdnBase || "https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules";
    const lines = [
        "# Proxy-Rule 规则集产物分支（`rules`）",
        "",
        "本分支由 GitHub Actions 自动构建并单提交发布，请勿手动修改。",
        "构建源码、清单配置与自定义补丁位于主分支（[`main`](https://github.com/kanwox/Proxy-Rule)）。",
        "",
        "## 构建概览",
        "",
        `- 构建时间（UTC）：\`${metadata.generatedAt}\``,
        `- 规则集总数：**${metadata.summary.totalRulesets}**（域名 ${metadata.summary.domainRulesets} / IP ${metadata.summary.ipRulesets}）`,
        `- 二进制产物（\`.mrs\` / \`.srs\`）：\`${metadata.binaryCompiled ? "已编译" : "已跳过（--skip-binary）"}\``,
        `- 内容摘要（SHA-256）：\`${metadata.contentHash}\``,
        `- 统一 CDN 前缀：\`${cdnBase}\``,
        "",
        "## 目录结构",
        "",
        "| 目录 | 格式 | 适用客户端 |",
        "| --- | --- | --- |",
        "| `mrs/{domain,ip}/<id>.mrs` | mihomo MRS 二进制 | Clash（mihomo 内核）、Concord、Stash |",
        "| `surge/<id>.list` | Surge RULE-SET（另含 `cn-ip-no-resolve.list`） | Surge、Surfboard、Loon、Shadowrocket |",
        "| `domain-set/<id>.list` | 原生 DOMAIN-SET | Surge、Surfboard、Shadowrocket |",
        "| `quantumult-x/<id>.list` | Quantumult X 原生列表（`opt-parser=false`） | Quantumult X |",
        "| `egern/<id>.yaml` | Egern 标准 YAML 规则集 | Egern |",
        `| \`sing-box/{domain,ip}/<id>.srs\` | sing-box SRS 二进制（\`version: ${SINGBOX_RULE_SET_VERSION}\`） | sing-box |`,
        "",
        "## 规则集清单",
        "",
        "| ID | 类型 | 条目数 | 细分统计 | 输出格式 |",
        "| --- | --- | ---: | --- | --- |"
    ];

    for (const rs of manifest.rulesets) {
        const info = metadata.rulesets[rs.id];
        const detail =
            rs.type === "domain"
                ? `suffix=${info.counts.domainSuffixes}, exact=${info.counts.domains}`
                : `ipv4=${info.counts.ipv4}, ipv6=${info.counts.ipv6}`;
        lines.push(
            `| \`${rs.id}\` | \`${rs.type}\` | ${info.count} | ${detail} | ${info.formats.map(f => `\`${f}\``).join(", ")} |`
        );
    }

    lines.push("");
    return `${lines.join("\n")}`;
}

function writeGithubStepSummary(manifest, metadata, safetyResult, diagnostics) {
    const summaryFile = process.env.GITHUB_STEP_SUMMARY;
    if (!summaryFile) return;

    const lines = [
        "## Proxy-Rule 规则集同步构建摘要",
        "",
        `- **构建时间（UTC）**：\`${metadata.generatedAt}\``,
        `- **规则集数量**：${metadata.summary.totalRulesets}（域名 ${metadata.summary.domainRulesets} / IP ${metadata.summary.ipRulesets}）`,
        `- **二进制编译**：${metadata.binaryCompiled ? "已完成（`.mrs` + `.srs`）" : "已跳过（`--skip-binary`）"}`,
        `- **内容哈希**：\`${metadata.contentHash}\``,
        `- **熔断校验**：通过（已对比 ${safetyResult.checked} 个历史规则集）`,
        `- **剪枝与合并**：剪除子后缀 ${diagnostics.pruneStats.prunedSubSuffixes}、剪除冗余精确域 ${diagnostics.pruneStats.prunedDomains}、合并 IPv4 ${diagnostics.pruneStats.mergedIpv4}、合并 IPv6 ${diagnostics.pruneStats.mergedIpv6}`,
        `- **自定义补丁**：追加 ${diagnostics.patchStats.extraFiles} 文件（${diagnostics.patchStats.extraEntries} 条）、排除 ${diagnostics.patchStats.excludeFiles} 文件（${diagnostics.patchStats.excludeEntries} 条）`
    ];

    if (metadata.tools) {
        lines.push(
            `- **编译工具**：\`mihomo=${metadata.tools.mihomo}\` · \`sing-box=${metadata.tools.singBox}\``
        );
    }

    lines.push(
        "",
        "| ID | 类型 | 条目数 | 较上次变化 | 格式数 |",
        "| --- | --- | ---: | ---: | ---: |"
    );

    for (const rs of manifest.rulesets) {
        const info = metadata.rulesets[rs.id];
        const deltaStr =
            info.delta === null
                ? "首次"
                : info.delta > 0
                  ? `+${info.delta}`
                  : `${info.delta}`;
        lines.push(
            `| \`${rs.id}\` | \`${rs.type}\` | ${info.count} | ${deltaStr} | ${info.formats.length} |`
        );
    }

    if (diagnostics.warnings.length > 0) {
        lines.push("", "### 解析与补丁告警", "");
        for (const warn of diagnostics.warnings) {
            lines.push(`- ${warn}`);
        }
    }

    lines.push("");
    fs.appendFileSync(summaryFile, `${lines.join("\n")}\n`, "utf8");
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const manifest = JSON.parse(fs.readFileSync(args.manifest, "utf8"));
    const manifestDir = path.dirname(args.manifest);
    const customDir = manifest.customDir
        ? path.resolve(path.isAbsolute(manifest.customDir) ? manifest.customDir : ROOT, manifest.customDir)
        : path.resolve(manifestDir, "custom");
    const prevMetadata = loadPreviousMetadata(args.prevMetadata);

    if (!Array.isArray(manifest.rulesets) || manifest.rulesets.length === 0) {
        throw new Error("manifest.json 中缺少有效的 rulesets 列表");
    }

    const warnings = [];
    const pruneStats = {
        prunedSubSuffixes: 0,
        prunedDomains: 0,
        mergedIpv4: 0,
        mergedIpv6: 0
    };
    const patchStats = {
        extraFiles: 0,
        extraEntries: 0,
        excludeFiles: 0,
        excludeEntries: 0
    };

    // 1. 收集并按受控并发池拉取所有原子上游 URL
    const atomicRulesets = manifest.rulesets.filter(rs => !Array.isArray(rs.compose));
    const composedRulesets = manifest.rulesets.filter(rs => Array.isArray(rs.compose));

    const urlSet = new Set();
    const rulesetUrlMap = new Map();
    for (const rs of atomicRulesets) {
        const url = resolveUpstreamUrl(manifest, rs);
        urlSet.add(url);
        rulesetUrlMap.set(rs.id, url);
    }

    console.log(
        `[sync] 准备拉取 ${urlSet.size} 个上游规则文件（共 ${manifest.rulesets.length} 个规则集，并发 ${FETCH_CONCURRENCY}）...`
    );
    const fetchedTexts = new Map();
    await runWithConcurrency([...urlSet], FETCH_CONCURRENCY, async url => {
        const text = await fetchTextWithRetry(url);
        fetchedTexts.set(url, text);
    });
    console.log(`[sync] 上游拉取完成。`);

    // 2. 构建所有原子规则集 IR（按 upstream.format 解析并叠加 extra/exclude 补丁）
    const irMap = new Map();
    for (const rs of atomicRulesets) {
        const url = rulesetUrlMap.get(rs.id);
        const format = resolveUpstreamFormat(manifest, rs);
        let ir = parseRulesetText(fetchedTexts.get(url), rs.type, rs.id, {
            format,
            warnings,
            stats: pruneStats
        });

        const extraPatch = readOptionalPatch(customDir, "extra", rs.id, rs.type);
        if (extraPatch) {
            patchStats.extraFiles += 1;
            patchStats.extraEntries += extraPatch.count;
            ir = mergeIR(ir, extraPatch.ir);
        }
        const excludePatch = readOptionalPatch(customDir, "exclude", rs.id, rs.type);
        if (excludePatch) {
            patchStats.excludeFiles += 1;
            patchStats.excludeEntries += excludePatch.count;
            ir = applyExcludePatch(ir, excludePatch.ir, {
                sourceName: excludePatch.sourceName,
                warnings
            });
        }
        ir = normalizeIR(ir);
        irMap.set(rs.id, ir);
    }

    // 3. 构建聚合规则集 IR（如 tv）
    for (const rs of composedRulesets) {
        const parts = rs.compose.map(depId => {
            const depIr = irMap.get(depId);
            if (!depIr) {
                throw new Error(`聚合规则集 ${rs.id} 引用了不存在的原子规则集: ${depId}`);
            }
            return depIr;
        });
        let ir = mergeIR(...parts);

        const extraPatch = readOptionalPatch(customDir, "extra", rs.id, rs.type);
        if (extraPatch) {
            patchStats.extraFiles += 1;
            patchStats.extraEntries += extraPatch.count;
            ir = mergeIR(ir, extraPatch.ir);
        }
        const excludePatch = readOptionalPatch(customDir, "exclude", rs.id, rs.type);
        if (excludePatch) {
            patchStats.excludeFiles += 1;
            patchStats.excludeEntries += excludePatch.count;
            ir = applyExcludePatch(ir, excludePatch.ir, {
                sourceName: excludePatch.sourceName,
                warnings
            });
        }
        ir = normalizeIR(ir);
        irMap.set(rs.id, ir);
    }

    // 4. 熔断校验（Safety Gate）
    const currentCounts = {};
    for (const rs of manifest.rulesets) {
        const ir = irMap.get(rs.id);
        const count = countIR(ir);
        if (typeof rs.minCount === "number" && count < rs.minCount) {
            throw new Error(`规则集 ${rs.id} 归一化后条目数 ${count} 低于最小门槛 ${rs.minCount}`);
        }
        currentCounts[rs.id] = count;
    }

    const safetyResult = checkSafetyGate(currentCounts, prevMetadata, {
        maxDropRatio: manifest.safetyGate?.maxDropRatio ?? 0.5,
        maxGrowthMultiplier: manifest.safetyGate?.maxGrowthMultiplier ?? 3,
        minGrowthBaseline: manifest.safetyGate?.minGrowthBaseline ?? 50
    });
    console.log(`[sync] 熔断校验通过（历史对比项: ${safetyResult.checked}）。`);

    // 5. 在同父目录的临时 staging 目录完成全部编译与校验，再原子替换 --out
    const outParent = path.dirname(args.out);
    fs.mkdirSync(outParent, { recursive: true });
    const stagingDir = fs.mkdtempSync(path.join(outParent, `.${path.basename(args.out)}.stage-`));
    const tmpCompileDir = fs.mkdtempSync(path.join(os.tmpdir(), "proxy-rule-compile-"));

    const fileDigests = new Map();
    const rulesetFileLists = new Map();
    const rulesetActualFormats = new Map();
    const binaryJobs = [];

    const tools = !args.skipBinary
        ? {
              mihomo: await detectToolVersion(args.mihomo, ["-v"]),
              singBox: await detectToolVersion(args.singBox, ["version"])
          }
        : null;

    let stagingCommitted = false;
    try {
        for (const rs of manifest.rulesets) {
            const ir = irMap.get(rs.id);
            const noResolve = Boolean(rs.noResolve);
            const formats = new Set(rs.formats || []);
            const generatedFiles = [];
            const actualFormats = [];
            rulesetFileLists.set(rs.id, generatedFiles);
            rulesetActualFormats.set(rs.id, actualFormats);

            const recordFile = (relPath, data) => {
                const fullPath = path.join(stagingDir, relPath);
                writeFileEnsureDir(fullPath, data);
                const posixRel = relPath.split(path.sep).join("/");
                fileDigests.set(posixRel, sha256(data));
                generatedFiles.push(posixRel);
            };

            if (formats.has("surge")) {
                const text = compileSurgeList(ir, { id: rs.id, name: rs.name, noResolve });
                validateCompiledOutput({
                    format: "surge",
                    content: text,
                    type: rs.type,
                    id: rs.id,
                    minCount: rs.minCount,
                    noResolve
                });
                recordFile(path.join("surge", `${rs.id}.list`), text);
                actualFormats.push("surge");

                if (rs.noResolveVariant === true) {
                    const variantId = `${rs.id}-no-resolve`;
                    const variantText = compileSurgeList(ir, {
                        id: variantId,
                        name: `${rs.name} (no-resolve)`,
                        noResolve: true
                    });
                    validateCompiledOutput({
                        format: "surge",
                        content: variantText,
                        type: rs.type,
                        id: variantId,
                        minCount: rs.minCount,
                        noResolve: true
                    });
                    recordFile(path.join("surge", `${variantId}.list`), variantText);
                }
            }

            if (formats.has("domain-set")) {
                const text = compileDomainSet(ir, { id: rs.id, name: rs.name });
                validateCompiledOutput({
                    format: "domain-set",
                    content: text,
                    type: rs.type,
                    id: rs.id,
                    minCount: rs.minCount
                });
                recordFile(path.join("domain-set", `${rs.id}.list`), text);
                actualFormats.push("domain-set");
            }

            if (formats.has("quantumult-x")) {
                const text = compileQuantumultXList(ir, { id: rs.id, name: rs.name });
                validateCompiledOutput({
                    format: "quantumult-x",
                    content: text,
                    type: rs.type,
                    id: rs.id,
                    minCount: rs.minCount
                });
                recordFile(path.join("quantumult-x", `${rs.id}.list`), text);
                actualFormats.push("quantumult-x");
            }

            if (formats.has("egern")) {
                const text = compileEgernYaml(ir, { id: rs.id, name: rs.name, noResolve });
                validateCompiledOutput({
                    format: "egern",
                    content: text,
                    type: rs.type,
                    id: rs.id,
                    minCount: rs.minCount,
                    noResolve
                });
                recordFile(path.join("egern", `${rs.id}.yaml`), text);
                actualFormats.push("egern");
            }

            if (formats.has("mrs")) {
                const mrsSource = compileMrsSourceText(ir, { type: rs.type });
                validateCompiledOutput({
                    format: "mrs-text",
                    content: mrsSource,
                    type: rs.type,
                    id: rs.id,
                    minCount: rs.minCount
                });

                if (!args.skipBinary) {
                    const tmpSrc = path.join(tmpCompileDir, `${rs.id}.mrs.txt`);
                    const relOut = path.join("mrs", rs.type, `${rs.id}.mrs`);
                    const fullOut = path.join(stagingDir, relOut);
                    fs.writeFileSync(tmpSrc, mrsSource, "utf8");
                    fs.mkdirSync(path.dirname(fullOut), { recursive: true });
                    const behavior = rs.type === "domain" ? "domain" : "ipcidr";
                    actualFormats.push("mrs");
                    binaryJobs.push({
                        ruleset: rs,
                        format: "mrs",
                        relOut,
                        fullOut,
                        bin: args.mihomo,
                        cmdArgs: ["convert-ruleset", behavior, "text", tmpSrc, fullOut]
                    });
                }
            }

            if (formats.has("sing-box")) {
                const sbJson = compileSingBoxJson(ir);
                validateCompiledOutput({
                    format: "sing-box",
                    content: sbJson,
                    type: rs.type,
                    id: rs.id,
                    minCount: rs.minCount
                });

                if (!args.skipBinary) {
                    const tmpSrc = path.join(tmpCompileDir, `${rs.id}.sing-box.json`);
                    const relOut = path.join("sing-box", rs.type, `${rs.id}.srs`);
                    const fullOut = path.join(stagingDir, relOut);
                    fs.writeFileSync(tmpSrc, sbJson, "utf8");
                    fs.mkdirSync(path.dirname(fullOut), { recursive: true });
                    actualFormats.push("sing-box");
                    binaryJobs.push({
                        ruleset: rs,
                        format: "srs",
                        relOut,
                        fullOut,
                        bin: args.singBox,
                        cmdArgs: ["rule-set", "compile", "--output", fullOut, tmpSrc]
                    });
                }
            }
        }

        if (binaryJobs.length > 0) {
            console.log(
                `[sync] 开始并发编译 ${binaryJobs.length} 个二进制规则集（并发 ${BINARY_COMPILE_CONCURRENCY}）...`
            );
            await runWithConcurrency(binaryJobs, BINARY_COMPILE_CONCURRENCY, async job => {
                await execFileAsync(job.bin, job.cmdArgs);
                const buf = fs.readFileSync(job.fullOut);
                validateCompiledOutput({
                    format: job.format,
                    content: buf,
                    type: job.ruleset.type,
                    id: job.ruleset.id,
                    minCount: job.ruleset.minCount
                });
                const posixRel = job.relOut.split(path.sep).join("/");
                fileDigests.set(posixRel, sha256(buf));
                rulesetFileLists.get(job.ruleset.id).push(posixRel);
            });
        }

        const rulesetsMetadata = {};
        for (const rs of manifest.rulesets) {
            const ir = irMap.get(rs.id);
            const totalCount = countIR(ir);
            const generatedFiles = rulesetFileLists.get(rs.id).slice().sort();
            const actualFormats = (rs.formats || []).filter(f => rulesetActualFormats.get(rs.id).includes(f));
            const change = safetyResult.changes[rs.id];
            const perRulesetHash = sha256(
                generatedFiles.map(f => `${f}:${fileDigests.get(f)}`).join("\n")
            );

            rulesetsMetadata[rs.id] = {
                id: rs.id,
                name: rs.name,
                type: rs.type,
                count: totalCount,
                counts: {
                    domains: ir.domains.length,
                    domainSuffixes: ir.domainSuffixes.length,
                    ipv4: ir.ipv4.length,
                    ipv6: ir.ipv6.length
                },
                delta: change ? change.delta : null,
                formats: actualFormats,
                files: generatedFiles,
                sha256: perRulesetHash
            };
        }

        // 6. 计算全局确定性内容哈希（不含 metadata.json 与 README.md 时间戳）
        const sortedDigestLines = [...fileDigests.entries()]
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([file, digest]) => `${file}:${digest}`);
        const contentHash = sha256(sortedDigestLines.join("\n"));

        const domainRulesets = manifest.rulesets.filter(rs => rs.type === "domain").length;
        const ipRulesets = manifest.rulesets.filter(rs => rs.type === "ip").length;
        const totalRules = Object.values(rulesetsMetadata).reduce((acc, item) => acc + item.count, 0);

        const metadata = {
            generatedAt: new Date().toISOString(),
            binaryCompiled: !args.skipBinary,
            singBoxRuleSetVersion: SINGBOX_RULE_SET_VERSION,
            contentHash,
            ...(tools ? { tools } : {}),
            summary: {
                totalRulesets: manifest.rulesets.length,
                domainRulesets,
                ipRulesets,
                totalRules,
                totalFiles: fileDigests.size
            },
            diagnostics: {
                pruneStats,
                patchStats,
                warningCount: warnings.length
            },
            upstreams: manifest.upstreams,
            rulesets: rulesetsMetadata
        };

        writeFileEnsureDir(path.join(stagingDir, "metadata.json"), `${JSON.stringify(metadata, null, 2)}\n`);
        writeFileEnsureDir(path.join(stagingDir, "README.md"), buildRulesBranchReadme(manifest, metadata));

        replaceDirectoryAtomically(stagingDir, args.out);
        stagingCommitted = true;

        const diagnostics = { pruneStats, patchStats, warnings };
        writeGithubStepSummary(manifest, metadata, safetyResult, diagnostics);

        console.log(
            `[sync] 剪枝/合并统计：subSuffix=${pruneStats.prunedSubSuffixes}, ` +
                `redundantDomain=${pruneStats.prunedDomains}, ` +
                `mergedIpv4=${pruneStats.mergedIpv4}, mergedIpv6=${pruneStats.mergedIpv6}`
        );
        console.log(
            `[sync] 自定义补丁统计：extra=${patchStats.extraFiles} 文件 (${patchStats.extraEntries} 条), ` +
                `exclude=${patchStats.excludeFiles} 文件 (${patchStats.excludeEntries} 条)`
        );
        if (tools) {
            console.log(`[sync] 编译工具版本：mihomo="${tools.mihomo}", sing-box="${tools.singBox}"`);
        }
        for (const warn of warnings) {
            console.warn(`[sync] 告警：${warn}`);
        }
        console.log(
            `[sync] 完成：${metadata.summary.totalRulesets} 个规则集，` +
                `生成 ${metadata.summary.totalFiles} 个规则文件，contentHash=${contentHash.slice(0, 12)}`
        );
    } finally {
        fs.rmSync(tmpCompileDir, { recursive: true, force: true });
        if (!stagingCommitted) {
            fs.rmSync(stagingDir, { recursive: true, force: true });
        }
    }
}

main().catch(err => {
    console.error(`[sync] 构建失败：${err instanceof Error ? err.stack || err.message : String(err)}`);
    process.exit(1);
});
