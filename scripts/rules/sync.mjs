#!/usr/bin/env node
/**
 * Proxy-Rule 单一上游多格式规则构建与校验引擎（零外部依赖）。
 *
 * 用法：
 *   node scripts/rules/sync.mjs --out <dir> [--mihomo <path>] [--sing-box <path>] [--skip-binary] [--prev-metadata <path>] [--manifest <path>]
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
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
                "用法: node scripts/rules/sync.mjs --out <dir> [--mihomo <path>] [--sing-box <path>] [--skip-binary] [--prev-metadata <path>]"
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
    const dangerousOutPaths = new Set([
        path.parse(args.out).root,
        ROOT,
        process.cwd(),
        os.homedir()
    ]);
    if (dangerousOutPaths.has(args.out)) {
        throw new Error(`拒绝使用危险输出目录（将被清空）：${args.out}`);
    }
    args.manifest = path.resolve(process.cwd(), args.manifest);
    if (args.prevMetadata) {
        args.prevMetadata = path.resolve(process.cwd(), args.prevMetadata);
    }
    return args;
}

async function fetchTextWithRetry(url, { retries = 3, timeoutMs = 30000 } = {}) {
    let lastError = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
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
        } catch (err) {
            lastError = err;
        }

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
    const ir = parseCustomPatch(text, type, path.relative(ROOT, patchPath));
    return countIR(ir) > 0 ? ir : null;
}

function loadPreviousMetadata(prevPath) {
    if (!prevPath || !fs.existsSync(prevPath)) return null;
    const raw = fs.readFileSync(prevPath, "utf8");
    return JSON.parse(raw);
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
        "| `sing-box/{domain,ip}/<id>.srs` | sing-box SRS 二进制（`version: 2`） | sing-box |",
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
            `| \`${rs.id}\` | \`${rs.type}\` | ${info.count} | ${detail} | ${rs.formats.map(f => `\`${f}\``).join(", ")} |`
        );
    }

    lines.push("");
    return `${lines.join("\n")}`;
}

function writeGithubStepSummary(manifest, metadata, safetyResult) {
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
        "",
        "| ID | 类型 | 条目数 | 较上次变化 | 格式数 |",
        "| --- | --- | ---: | ---: | ---: |"
    ];

    for (const rs of manifest.rulesets) {
        const info = metadata.rulesets[rs.id];
        const deltaStr =
            info.delta === null
                ? "首次"
                : info.delta > 0
                  ? `+${info.delta}`
                  : `${info.delta}`;
        lines.push(
            `| \`${rs.id}\` | \`${rs.type}\` | ${info.count} | ${deltaStr} | ${rs.formats.length} |`
        );
    }

    lines.push("");
    fs.appendFileSync(summaryFile, `${lines.join("\n")}\n`, "utf8");
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const manifest = JSON.parse(fs.readFileSync(args.manifest, "utf8"));
    const customDir = path.resolve(ROOT, manifest.customDir || "rules/custom");
    const prevMetadata = loadPreviousMetadata(args.prevMetadata);

    if (!Array.isArray(manifest.rulesets) || manifest.rulesets.length === 0) {
        throw new Error("manifest.json 中缺少有效的 rulesets 列表");
    }

    // 1. 收集并并发拉取所有原子上游 URL
    const atomicRulesets = manifest.rulesets.filter(rs => !Array.isArray(rs.compose));
    const composedRulesets = manifest.rulesets.filter(rs => Array.isArray(rs.compose));

    const urlSet = new Set();
    const rulesetUrlMap = new Map();
    for (const rs of atomicRulesets) {
        const url = resolveUpstreamUrl(manifest, rs);
        urlSet.add(url);
        rulesetUrlMap.set(rs.id, url);
    }

    console.log(`[sync] 准备拉取 ${urlSet.size} 个上游规则文件（共 ${manifest.rulesets.length} 个规则集）...`);
    const fetchedTexts = new Map();
    await Promise.all(
        [...urlSet].map(async url => {
            const text = await fetchTextWithRetry(url);
            fetchedTexts.set(url, text);
        })
    );
    console.log(`[sync] 上游拉取完成。`);

    // 2. 构建所有原子规则集 IR（叠加 extra 与 exclude 补丁）
    const irMap = new Map();
    for (const rs of atomicRulesets) {
        const url = rulesetUrlMap.get(rs.id);
        let ir = parseRulesetText(fetchedTexts.get(url), rs.type, rs.id);

        const extraIR = readOptionalPatch(customDir, "extra", rs.id, rs.type);
        if (extraIR) {
            ir = mergeIR(ir, extraIR);
        }
        const excludeIR = readOptionalPatch(customDir, "exclude", rs.id, rs.type);
        if (excludeIR) {
            ir = applyExcludePatch(ir, excludeIR);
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

        const extraIR = readOptionalPatch(customDir, "extra", rs.id, rs.type);
        if (extraIR) {
            ir = mergeIR(ir, extraIR);
        }
        const excludeIR = readOptionalPatch(customDir, "exclude", rs.id, rs.type);
        if (excludeIR) {
            ir = applyExcludePatch(ir, excludeIR);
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

    const maxDropRatio = manifest.safetyGate?.maxDropRatio ?? 0.5;
    const safetyResult = checkSafetyGate(currentCounts, prevMetadata, { maxDropRatio });
    console.log(`[sync] 熔断校验通过（历史对比项: ${safetyResult.checked}）。`);

    // 5. 清空并重建输出目录
    fs.rmSync(args.out, { recursive: true, force: true });
    fs.mkdirSync(args.out, { recursive: true });

    const tmpCompileDir = fs.mkdtempSync(path.join(os.tmpdir(), "proxy-rule-compile-"));
    const fileDigests = new Map();
    const rulesetsMetadata = {};

    try {
        for (const rs of manifest.rulesets) {
            const ir = irMap.get(rs.id);
            const totalCount = countIR(ir);
            const noResolve = Boolean(rs.noResolve);
            const formats = new Set(rs.formats || []);
            const generatedFiles = [];

            const recordFile = (relPath, data) => {
                const fullPath = path.join(args.out, relPath);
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
                    const fullOut = path.join(args.out, relOut);
                    fs.writeFileSync(tmpSrc, mrsSource, "utf8");
                    fs.mkdirSync(path.dirname(fullOut), { recursive: true });
                    const behavior = rs.type === "domain" ? "domain" : "ipcidr";
                    execFileSync(args.mihomo, ["convert-ruleset", behavior, "text", tmpSrc, fullOut], {
                        stdio: ["ignore", "pipe", "pipe"]
                    });
                    const buf = fs.readFileSync(fullOut);
                    validateCompiledOutput({
                        format: "mrs",
                        content: buf,
                        type: rs.type,
                        id: rs.id,
                        minCount: rs.minCount
                    });
                    const posixRel = relOut.split(path.sep).join("/");
                    fileDigests.set(posixRel, sha256(buf));
                    generatedFiles.push(posixRel);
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
                    const fullOut = path.join(args.out, relOut);
                    fs.writeFileSync(tmpSrc, sbJson, "utf8");
                    fs.mkdirSync(path.dirname(fullOut), { recursive: true });
                    execFileSync(args.singBox, ["rule-set", "compile", "--output", fullOut, tmpSrc], {
                        stdio: ["ignore", "pipe", "pipe"]
                    });
                    const buf = fs.readFileSync(fullOut);
                    validateCompiledOutput({
                        format: "srs",
                        content: buf,
                        type: rs.type,
                        id: rs.id,
                        minCount: rs.minCount
                    });
                    const posixRel = relOut.split(path.sep).join("/");
                    fileDigests.set(posixRel, sha256(buf));
                    generatedFiles.push(posixRel);
                }
            }

            const change = safetyResult.changes[rs.id];
            const perRulesetHash = sha256(
                generatedFiles
                    .slice()
                    .sort()
                    .map(f => `${f}:${fileDigests.get(f)}`)
                    .join("\n")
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
                formats: [...rs.formats],
                files: generatedFiles.sort(),
                sha256: perRulesetHash
            };
        }
    } finally {
        fs.rmSync(tmpCompileDir, { recursive: true, force: true });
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
        contentHash,
        summary: {
            totalRulesets: manifest.rulesets.length,
            domainRulesets,
            ipRulesets,
            totalRules,
            totalFiles: fileDigests.size
        },
        upstreams: manifest.upstreams,
        rulesets: rulesetsMetadata
    };

    writeFileEnsureDir(path.join(args.out, "metadata.json"), `${JSON.stringify(metadata, null, 2)}\n`);
    writeFileEnsureDir(path.join(args.out, "README.md"), buildRulesBranchReadme(manifest, metadata));

    writeGithubStepSummary(manifest, metadata, safetyResult);

    console.log(
        `[sync] 完成：${metadata.summary.totalRulesets} 个规则集，` +
            `生成 ${metadata.summary.totalFiles} 个规则文件，contentHash=${contentHash.slice(0, 12)}`
    );
}

main().catch(err => {
    console.error(`[sync] 构建失败：${err instanceof Error ? err.stack || err.message : String(err)}`);
    process.exit(1);
});
