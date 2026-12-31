#!/usr/bin/env node
/**
 * 下载并校验 GitHub Release 二进制资产（零外部依赖）。
 *
 * 用法：
 *   node scripts/ci/fetch-release-bin.mjs --repo <owner/name> [--tag <tag>] --asset <regex> [--asset <regex> ...] --mode <gz|raw|tar-gz> --out <path> [--entry <filename>]
 *
 * 环境变量：
 *   GH_TOKEN  可选；仅在请求 api.github.com 查询 Release 元数据时附带 Authorization 头，不会随二进制下载或跨站重定向发送。
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const API_ORIGIN = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const USER_AGENT = "Proxy-Rule-CI (+https://github.com/kanwox/Proxy-Rule)";
const VALID_MODES = new Set(["gz", "raw", "tar-gz"]);
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SHA256_DIGEST_RE = /^sha256:([0-9a-f]{64})$/i;
const MAX_REDIRECTS = 5;
const USAGE =
    "用法: node scripts/ci/fetch-release-bin.mjs --repo <owner/name> [--tag <tag>] --asset <regex> [--asset <regex> ...] --mode <gz|raw|tar-gz> --out <path> [--entry <filename>]";

class NonRetryableError extends Error {}

function isRetryableHttpStatus(status) {
    return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function parseRetryAfterMs(headerValue) {
    if (!headerValue) return null;
    const trimmed = headerValue.trim();
    if (/^\d+$/.test(trimmed)) {
        return Math.min(Math.max(Number(trimmed) * 1000, 1000), 30000);
    }
    const dateMs = Date.parse(trimmed);
    if (!Number.isNaN(dateMs)) {
        return Math.min(Math.max(dateMs - Date.now(), 1000), 30000);
    }
    return null;
}

async function withRetry(fn, { maxAttempts = 3, baseDelayMs = 1000 } = {}) {
    let lastError;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            return await fn(attempt);
        } catch (err) {
            if (err instanceof NonRetryableError) {
                throw err;
            }
            lastError = err;
            if (attempt < maxAttempts) {
                const retryAfterMs = typeof err?.retryAfterMs === "number" ? err.retryAfterMs : null;
                const delayMs = retryAfterMs ?? baseDelayMs * 2 ** (attempt - 1);
                await new Promise(resolve => setTimeout(resolve, delayMs));
            }
        }
    }
    throw lastError;
}

function sanitizeSecret(message, token) {
    const text = String(message ?? "");
    return token ? text.replaceAll(token, "***") : text;
}

export function buildReleaseApiUrl(repo, tag = "") {
    if (tag) {
        return `${API_ORIGIN}/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`;
    }
    return `${API_ORIGIN}/repos/${repo}/releases/latest`;
}

export function parseArgs(argv) {
    const args = {
        repo: "",
        tag: "",
        assets: [],
        mode: "",
        out: "",
        entry: ""
    };

    for (let i = 0; i < argv.length; i++) {
        const flag = argv[i];
        if (flag === "--help" || flag === "-h") {
            console.log(USAGE);
            process.exit(0);
        } else if (flag === "--repo") {
            args.repo = argv[++i] || "";
        } else if (flag === "--tag") {
            args.tag = argv[++i] || "";
            if (!args.tag) throw new Error("--tag 需要提供非空标签名");
        } else if (flag === "--asset") {
            const pattern = argv[++i] || "";
            if (!pattern) throw new Error("--asset 需要提供非空正则表达式");
            args.assets.push(pattern);
        } else if (flag === "--mode") {
            args.mode = argv[++i] || "";
        } else if (flag === "--out") {
            args.out = argv[++i] || "";
        } else if (flag === "--entry") {
            args.entry = argv[++i] || "";
        } else {
            throw new Error(`未知参数: ${flag}`);
        }
    }

    if (!REPO_RE.test(args.repo)) {
        throw new Error(`无效的 --repo 参数: ${args.repo || "(空)"}`);
    }
    if (args.assets.length === 0) {
        throw new Error("至少需要指定一个 --asset 正则表达式");
    }
    if (!VALID_MODES.has(args.mode)) {
        throw new Error(`无效的 --mode 参数: ${args.mode || "(空)"}（允许值: gz, raw, tar-gz）`);
    }
    if (!args.out) {
        throw new Error("必须指定输出路径: --out <path>");
    }

    const assetRegexes = args.assets.map(pattern => {
        try {
            return new RegExp(pattern);
        } catch (err) {
            throw new Error(`无效的 --asset 正则 "${pattern}": ${err.message}`);
        }
    });

    const outPath = path.resolve(process.cwd(), args.out);
    const entryName = args.entry || path.basename(outPath);
    if (!entryName || entryName !== path.basename(entryName) || entryName === "." || entryName === "..") {
        throw new Error(`无效的 --entry 文件名: ${args.entry}`);
    }

    return {
        repo: args.repo,
        tag: args.tag,
        assetRegexes,
        mode: args.mode,
        outPath,
        entryName
    };
}

export async function fetchReleaseJson(repo, token, { tag = "", timeoutMs = 30000, maxAttempts = 3 } = {}) {
    const releaseLabel = tag ? `Release (${tag})` : "最新 Release";
    return await withRetry(async () => {
        let currentUrl = new URL(buildReleaseApiUrl(repo, tag));

        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (currentUrl.protocol !== "https:") {
                throw new NonRetryableError(`拒绝访问非 HTTPS API 地址: ${currentUrl.origin}`);
            }
            const headers = {
                Accept: "application/vnd.github+json",
                "User-Agent": USER_AGENT,
                "X-GitHub-Api-Version": GITHUB_API_VERSION
            };
            if (token && currentUrl.origin === API_ORIGIN) {
                headers.Authorization = `Bearer ${token}`;
            }

            const res = await fetch(currentUrl, {
                method: "GET",
                headers,
                redirect: "manual",
                signal: AbortSignal.timeout(timeoutMs)
            });

            if (res.status >= 300 && res.status < 400) {
                await res.body?.cancel?.();
                const location = res.headers.get("location");
                if (!location) {
                    throw new NonRetryableError(`GitHub API 重定向缺少 Location 头（HTTP ${res.status}）`);
                }
                currentUrl = new URL(location, currentUrl);
                continue;
            }

            if (!res.ok) {
                await res.body?.cancel?.();
                const msg = `查询 ${repo} ${releaseLabel} 失败（HTTP ${res.status}）`;
                if (isRetryableHttpStatus(res.status)) {
                    const err = new Error(msg);
                    err.retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
                    throw err;
                }
                throw new NonRetryableError(msg);
            }

            return await res.json();
        }

        throw new NonRetryableError(`查询 ${repo} ${releaseLabel} 重定向次数超过上限`);
    }, { maxAttempts });
}

export function selectAsset(repo, releaseData, assetRegexes) {
    const assets = Array.isArray(releaseData?.assets) ? releaseData.assets : [];
    let picked = null;
    for (const re of assetRegexes) {
        picked = assets.find(a => typeof a?.name === "string" && re.test(a.name));
        if (picked) break;
    }
    if (!picked) {
        const names = assets.map(a => a?.name).filter(Boolean).join(", ");
        throw new Error(`未在 ${repo} Release 中找到匹配资产（现有: ${names || "无"}）`);
    }

    const digestMatch = typeof picked.digest === "string" ? SHA256_DIGEST_RE.exec(picked.digest) : null;
    if (!digestMatch) {
        throw new Error(`${repo} 资产 ${picked.name} 缺少有效的 SHA-256 digest: ${String(picked.digest)}`);
    }

    if (typeof picked.browser_download_url !== "string") {
        throw new Error(`${repo} 资产 ${picked.name} 缺少有效的 browser_download_url`);
    }
    const downloadUrl = new URL(picked.browser_download_url);
    if (downloadUrl.protocol !== "https:") {
        throw new Error(`拒绝从非 HTTPS 地址下载资产 ${picked.name}: ${downloadUrl.origin}`);
    }

    return {
        name: picked.name,
        url: downloadUrl.href,
        expectedSha256: digestMatch[1].toLowerCase()
    };
}

export async function downloadVerifiedAsset(asset, { timeoutMs = 120000, maxAttempts = 3 } = {}) {
    return await withRetry(async () => {
        let currentUrl = new URL(asset.url);

        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (currentUrl.protocol !== "https:") {
                throw new NonRetryableError(`拒绝从非 HTTPS 地址下载资产 ${asset.name}: ${currentUrl.origin}`);
            }

            const res = await fetch(currentUrl, {
                method: "GET",
                headers: { "User-Agent": USER_AGENT },
                redirect: "manual",
                signal: AbortSignal.timeout(timeoutMs)
            });

            if (res.status >= 300 && res.status < 400) {
                await res.body?.cancel?.();
                const location = res.headers.get("location");
                if (!location) {
                    throw new NonRetryableError(`下载资产 ${asset.name} 重定向缺少 Location 头（HTTP ${res.status}）`);
                }
                currentUrl = new URL(location, currentUrl);
                continue;
            }

            if (!res.ok) {
                await res.body?.cancel?.();
                const msg = `下载资产 ${asset.name} 失败（HTTP ${res.status}）`;
                if (isRetryableHttpStatus(res.status)) {
                    const err = new Error(msg);
                    err.retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
                    throw err;
                }
                throw new NonRetryableError(msg);
            }

            const buf = Buffer.from(await res.arrayBuffer());
            const actualSha256 = crypto.createHash("sha256").update(buf).digest("hex");
            if (actualSha256 !== asset.expectedSha256) {
                throw new NonRetryableError(
                    `资产 ${asset.name} SHA-256 校验失败（期望 ${asset.expectedSha256}，实际 ${actualSha256}）`
                );
            }
            return buf;
        }

        throw new NonRetryableError(`下载资产 ${asset.name} 重定向次数超过上限`);
    }, { maxAttempts });
}

function findFileRecursive(dir, targetName) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            const found = findFileRecursive(fullPath, targetName);
            if (found) return found;
        } else if (entry.isFile() && entry.name === targetName) {
            return fullPath;
        }
    }
    return null;
}

function writeBinaryAtomically(outPath, payload) {
    const outDir = path.dirname(outPath);
    fs.mkdirSync(outDir, { recursive: true });
    const tmpPath = path.join(outDir, `.${path.basename(outPath)}.tmp-${process.pid}-${Date.now()}`);
    try {
        fs.writeFileSync(tmpPath, payload, { mode: 0o755 });
        fs.chmodSync(tmpPath, 0o755);
        fs.renameSync(tmpPath, outPath);
    } catch (err) {
        fs.rmSync(tmpPath, { force: true });
        throw err;
    }
}

function installAsset(buf, mode, outPath, entryName) {
    if (mode === "raw") {
        writeBinaryAtomically(outPath, buf);
        return;
    }
    if (mode === "gz") {
        writeBinaryAtomically(outPath, zlib.gunzipSync(buf));
        return;
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "proxy-rule-extract-"));
    try {
        const archivePath = path.join(tmpDir, "archive.tar.gz");
        const extractDir = path.join(tmpDir, "extracted");
        fs.mkdirSync(extractDir, { recursive: true });
        fs.writeFileSync(archivePath, buf);
        execFileSync("tar", ["-xzf", archivePath, "-C", extractDir], { stdio: "pipe" });
        const extractedBin = findFileRecursive(extractDir, entryName);
        if (!extractedBin) {
            throw new Error(`压缩包中未找到目标可执行文件: ${entryName}`);
        }
        writeBinaryAtomically(outPath, fs.readFileSync(extractedBin));
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
}

async function main() {
    const token = process.env.GH_TOKEN || "";
    try {
        const args = parseArgs(process.argv.slice(2));
        const releaseData = await fetchReleaseJson(args.repo, token, { tag: args.tag });
        const asset = selectAsset(args.repo, releaseData, args.assetRegexes);
        const buf = await downloadVerifiedAsset(asset);
        installAsset(buf, args.mode, args.outPath, args.entryName);
        console.log(
            `[fetch-release-bin] 已下载并校验 ${args.repo}/${asset.name} (${buf.byteLength}B, sha256=${asset.expectedSha256.slice(0, 12)}) -> ${args.outPath}`
        );
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[fetch-release-bin] ${sanitizeSecret(message, token)}`);
        process.exit(1);
    }
}

const isMain =
    process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
    main();
}
