#!/usr/bin/env node
/**
 * 上游外链存活性、文件头魔数、目标端规则兼容性、CDN 镜像一致性与 Surge 官方校验巡检脚本（零外部依赖）。
 * 用法：node scripts/check-urls.mjs [--skip-surge-api] [--skip-self-rules]
 */

import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { findLoopbackOverlap, parseCidr } from "./rules/parsers.mjs";
import { SRS_MAGIC, SRS_VERSION, ZSTD_MAGIC } from "./rules/validate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_SURGE_API = process.argv.includes("--skip-surge-api");
const SKIP_SELF_RULES = process.argv.includes("--skip-self-rules");

function collectScanFiles() {
    const fixed = ["README.md"];
    const scanDirs = ["docs", "rules", "clients"];
    const exts = new Set([".md", ".js", ".yaml", ".yml", ".conf"]);
    const found = [];

    const walk = relDir => {
        const fullDir = path.join(ROOT, relDir);
        if (!fs.existsSync(fullDir)) return;
        for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
            const relPath = path.posix.join(relDir, entry.name);
            if (entry.isDirectory()) {
                if (relPath === "rules/custom/extra" || relPath === "rules/custom/exclude") continue;
                walk(relPath);
            } else if (entry.isFile() && exts.has(path.extname(entry.name).toLowerCase())) {
                found.push(relPath);
            }
        }
    };

    for (const dir of scanDirs) walk(dir);
    return [...fixed, ...found.sort()];
}

const FILES = collectScanFiles();

// 匹配 http(s)://、h3://、quic://；排除 INI 逗号分隔符与 Markdown 包裹符
const URL_RE = /(?:https?|h3|quic):\/\/[A-Za-z0-9\-._~:/?#@!$&*+;=%]+/gi;
const CDN_PREFIX = "https://cdn.jsdmirror.com/gh/";
const GH_MIRROR_RE = /^https:\/\/cdn\.jsdmirror\.com\/gh\/([^/]+)\/([^/@]+)@([^/]+)\/(.+)$/;
const SELF_RULES_RE = /(?:cdn\.jsdmirror\.com\/gh\/kanwox\/Proxy-Rule@rules\/|raw\.githubusercontent\.com\/kanwox\/Proxy-Rule\/rules\/)/i;
const ASSET_EXT_RE = /\.(?:list|ya?ml|mrs|srs|mmdb|js|conf|png|jpe?g|webp|ico|svg|txt|json)$/i;
const HTML_BODY_RE = /^\s*(?:<!doctype\s+html\b|<html\b|<head\b|<title\b)/i;
const WAF_BODY_RE = /(?:just a moment\.\.\.|attention required!\s*\|\s*cloudflare|access denied|cf-browser-verification|缺首页鸭)/i;
const DOH_QUERY = "AAABAAABAAAAAAAAA3d3dwdleGFtcGxlA2NvbQAAAQAB"; // RFC 8484: www.example.com A
const USER_AGENT = "Proxy-Rule-URL-Checker (+https://github.com/kanwox/Proxy-Rule)";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MMDB_METADATA_MARKER = Buffer.concat([
    Buffer.from([0xab, 0xcd, 0xef]),
    Buffer.from("MaxMind.com", "ascii")
]);

const cdnUrls = new Set();
const directUrls = new Set();
const h3Urls = new Set();
const quicUrls = new Set();
const skippedSelfRuleUrls = new Set();

// 记录按客户端消费场景分类的规则集 URL，用于格式与规则关键字兼容性抽检
const domainSetUrls = new Set();
const qxNoParserRuleUrls = new Set();
const qxAllRuleUrls = new Set();
const egernYamlRuleUrls = new Set();
const textRulesetUrls = new Set();

const fileCache = new Map();

function readUtf8(relPath) {
    if (!fileCache.has(relPath)) {
        fileCache.set(relPath, fs.readFileSync(path.join(ROOT, relPath), "utf8"));
    }
    return fileCache.get(relPath);
}

function normalizeUrl(raw) {
    if (!raw || raw.includes("${") || raw.includes("...") || raw.includes("<") || raw.includes(">")) return null;
    const cleaned = raw.replace(/#.*$/, "").replace(/[.;:,]+$/, "");
    if (!cleaned) return null;
    if (
        cleaned === "https://cdn.jsdmirror.com/gh" ||
        cleaned === "https://raw.githubusercontent.com" ||
        cleaned === "https://raw.githubusercontent.com/" ||
        (cleaned.startsWith(CDN_PREFIX) && cleaned.endsWith("/")) ||
        (cleaned.startsWith("https://raw.githubusercontent.com/") && cleaned.endsWith("/")) ||
        cleaned.endsWith("/Proxy-Rule/rules") ||
        cleaned.endsWith("/IconSet/Color") ||
        cleaned.endsWith("/circle/128") ||
        cleaned.endsWith("/geo") ||
        cleaned.endsWith("@rules") ||
        cleaned.endsWith("@rules/mrs") ||
        cleaned.endsWith("@rules/mrs/domain") ||
        cleaned.endsWith("@rules/mrs/ip") ||
        cleaned.endsWith("@rules/surge") ||
        cleaned.endsWith("@rules/domain-set") ||
        cleaned.endsWith("@rules/quantumult-x") ||
        cleaned.endsWith("@rules/egern") ||
        cleaned.endsWith("@rules/sing-box")
    ) {
        return null;
    }
    try {
        const parsed = new URL(cleaned);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return { scheme: parsed.protocol, href: parsed.href };
        }
        if (parsed.protocol === "h3:") {
            // 跳过文档中省略路径的简写（如 h3://223.5.5.5）
            if (!parsed.pathname || parsed.pathname === "/") return null;
            return { scheme: "h3:", href: parsed.href };
        }
        if (parsed.protocol === "quic:") {
            if (!parsed.hostname) return null;
            return { scheme: "quic:", href: parsed.href };
        }
        return null;
    } catch {
        return null;
    }
}

function recordUrl(raw) {
    const norm = normalizeUrl(raw);
    if (!norm) return null;
    if (SKIP_SELF_RULES && SELF_RULES_RE.test(norm.href)) {
        skippedSelfRuleUrls.add(norm.href);
        return norm.href;
    }
    if (norm.scheme === "h3:") {
        h3Urls.add(norm.href);
    } else if (norm.scheme === "quic:") {
        quicUrls.add(norm.href);
    } else if (norm.href.startsWith(CDN_PREFIX)) {
        cdnUrls.add(norm.href);
    } else {
        directUrls.add(norm.href);
    }
    return norm.href;
}

// 1. 扫描文档与静态配置文件中的外链，并收集客户端规则消费上下文
for (const file of FILES) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) continue;
    const text = readUtf8(file);
    for (const match of text.matchAll(URL_RE)) {
        recordUrl(match[0]);
    }
}

// 1b. 扫描 rules/manifest.json 中的上游规则源 URL 并展开全部 @rules 产物 URL
const manifestPath = path.join(ROOT, "rules/manifest.json");
if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const upstreams = manifest.upstreams || {};
    const cdnBase = (manifest.cdnBase || "https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules").replace(/\/+$/, "");

    for (const ruleSet of manifest.rulesets || []) {
        if (ruleSet.upstream) {
            const upstreamDef = upstreams[ruleSet.upstream];
            if (upstreamDef) {
                let url = null;
                if (upstreamDef.url && !ruleSet.sourcePath) {
                    url = upstreamDef.url;
                } else if (upstreamDef.baseUrl && ruleSet.sourcePath) {
                    const base = upstreamDef.baseUrl.replace(/\/+$/, "");
                    const src = ruleSet.sourcePath.replace(/^\/+/, "");
                    url = `${base}/${src}`;
                }
                if (url) {
                    const href = recordUrl(url);
                    if (href) textRulesetUrls.add(href);
                }
            }
        }

        const formats = Array.isArray(ruleSet.formats) ? ruleSet.formats : [];
        for (const fmt of formats) {
            if (fmt === "mrs") {
                recordUrl(`${cdnBase}/mrs/${ruleSet.type}/${ruleSet.id}.mrs`);
            } else if (fmt === "sing-box") {
                recordUrl(`${cdnBase}/sing-box/${ruleSet.type}/${ruleSet.id}.srs`);
            } else if (fmt === "surge") {
                const href = recordUrl(`${cdnBase}/surge/${ruleSet.id}.list`);
                if (href) textRulesetUrls.add(href);
                if (ruleSet.noResolveVariant === true) {
                    const variantHref = recordUrl(`${cdnBase}/surge/${ruleSet.id}-no-resolve.list`);
                    if (variantHref) textRulesetUrls.add(variantHref);
                }
            } else if (fmt === "domain-set") {
                const href = recordUrl(`${cdnBase}/domain-set/${ruleSet.id}.list`);
                if (href) {
                    domainSetUrls.add(href);
                    textRulesetUrls.add(href);
                }
            } else if (fmt === "quantumult-x") {
                const href = recordUrl(`${cdnBase}/quantumult-x/${ruleSet.id}.list`);
                if (href) {
                    qxAllRuleUrls.add(href);
                    qxNoParserRuleUrls.add(href);
                    textRulesetUrls.add(href);
                }
            } else if (fmt === "egern") {
                const href = recordUrl(`${cdnBase}/egern/${ruleSet.id}.yaml`);
                if (href) egernYamlRuleUrls.add(href);
            }
        }
    }
}

// Surge / Surfboard / Shadowrocket DOMAIN-SET 与 RULE-SET
for (const confFile of [
    "clients/Surge/Surge.conf",
    "clients/Surfboard/Surfboard.conf",
    "clients/Shadowrocket/Shadowrocket.conf"
]) {
    for (const rawLine of readUtf8(confFile).split("\n")) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const ds = /^DOMAIN-SET,(https?:\/\/[^,\s]+),/i.exec(line);
        if (ds) {
            const href = normalizeUrl(ds[1])?.href;
            if (href) {
                domainSetUrls.add(href);
                textRulesetUrls.add(href);
            }
            continue;
        }
        const rs = /^RULE-SET,(https?:\/\/[^,\s]+),/i.exec(line);
        if (rs) {
            const href = normalizeUrl(rs[1])?.href;
            if (href) textRulesetUrls.add(href);
        }
    }
}

// Loon [Remote Rule]
for (const rawLine of readUtf8("clients/Loon/Loon.conf").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(https?:\/\/[^,\s]+\.(?:list|txt))\b/i.exec(line);
    if (m) {
        const href = normalizeUrl(m[1])?.href;
        if (href) textRulesetUrls.add(href);
    }
}

// Quantumult X [filter_remote]
{
    const qx = readUtf8("clients/QuantumultX/QuantumultX.conf");
    const start = qx.indexOf("\n[filter_remote]\n");
    const end = qx.indexOf("\n[filter_local]\n", start);
    if (start !== -1 && end !== -1) {
        for (const rawLine of qx.slice(start, end).split("\n")) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#") || line.startsWith(";") || line.startsWith("[")) continue;
            const m = /^(https?:\/\/[^,\s]+),/.exec(line);
            if (!m) continue;
            const href = normalizeUrl(m[1])?.href;
            if (!href) continue;
            qxAllRuleUrls.add(href);
            textRulesetUrls.add(href);
            if (/\bopt-parser\s*=\s*false\b/i.test(line)) {
                qxNoParserRuleUrls.add(href);
            }
        }
    }
}

// Egern YAML 规则集与 .list 规则集（兼容单引号与双引号）
for (const m of readUtf8("clients/Egern/Egern.yaml").matchAll(/match:\s*(['"])(https?:\/\/[^'"]+)\1/g)) {
    const href = normalizeUrl(m[2])?.href;
    if (!href) continue;
    if (/\.ya?ml$/i.test(new URL(href).pathname)) {
        egernYamlRuleUrls.add(href);
    } else if (/\.(?:list|txt)$/i.test(new URL(href).pathname)) {
        textRulesetUrls.add(href);
    }
}

// 2. 执行 ClashRule.js 与 ConcordRule.js 以覆盖模板动态拼接的规则集与 23 地区图标 URL
const regionSeed = [
    "UAE", "AR", "AU", "BD", "BR", "CA", "DE", "FR", "GB", "HK", "ID", "IN",
    "JP", "KR", "MY", "NL", "PH", "SG", "TH", "TR", "TW", "US", "VN"
];
const sampleProxies = regionSeed.flatMap((code, idx) => [
    { name: `${code} 01`, type: "ss", server: `1.1.${idx + 1}.1`, port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: `${code} 02`, type: "ss", server: `1.1.${idx + 1}.2`, port: 443, cipher: "aes-128-gcm", password: "p" }
]);

function collectStrings(value) {
    if (typeof value === "string") {
        for (const match of value.matchAll(URL_RE)) {
            recordUrl(match[0]);
        }
        return;
    }
    if (Array.isArray(value)) {
        for (const item of value) collectStrings(item);
    } else if (value && typeof value === "object") {
        for (const item of Object.values(value)) collectStrings(item);
    }
}

for (const scriptPath of ["clients/Clash/ClashRule.js", "clients/Concord/ConcordRule.js"]) {
    const sandbox = { console: { warn: () => {}, log: () => {} } };
    vm.createContext(sandbox);
    vm.runInContext(readUtf8(scriptPath), sandbox);
    const out = sandbox.main({ proxies: structuredClone(sampleProxies) });
    collectStrings(out);
}

const sortedCdnUrls = [...cdnUrls].sort();
const sortedDirectUrls = [...directUrls].sort();
const sortedH3Urls = [...h3Urls].sort();
const sortedQuicUrls = [...quicUrls].sort();

console.log(
    `Discovered ${sortedCdnUrls.length} unique CDN URLs, ` +
        `${sortedDirectUrls.length} direct URLs, ` +
        `${sortedH3Urls.length} h3:// URLs, ` +
        `${sortedQuicUrls.length} quic:// URLs` +
        (SKIP_SELF_RULES ? ` (skipped ${skippedSelfRuleUrls.size} self @rules URLs via --skip-self-rules)` : "") +
        "."
);

function classifyUrl(url) {
    const u = new URL(url);
    if (/\/generate_204$/i.test(u.pathname)) return "probe204";
    if (/\/dns-query$/i.test(u.pathname)) return "doh";
    if (
        u.hostname === "cdn.jsdmirror.com" ||
        u.hostname === "raw.githubusercontent.com" ||
        u.hostname === "img.shields.io" ||
        ASSET_EXT_RE.test(u.pathname)
    ) {
        return "asset";
    }
    return "page";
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

function validateAssetPayload(canonicalUrl, buf) {
    const pathname = new URL(canonicalUrl).pathname.toLowerCase();

    if (pathname.endsWith(".png")) {
        if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
            return "Invalid PNG magic header";
        }
        return null;
    }

    if (pathname.endsWith(".mrs")) {
        if (buf.length < 16 || !buf.subarray(0, 4).equals(ZSTD_MAGIC)) {
            return "Invalid MRS payload (missing zstd frame magic)";
        }
        return null;
    }

    if (pathname.endsWith(".srs")) {
        if (buf.length < 8 || !buf.subarray(0, 3).equals(SRS_MAGIC)) {
            return "Invalid SRS payload (missing SRS magic header)";
        }
        const isSingleByteVersion = buf[3] === SRS_VERSION && buf[4] === 0x78;
        const isUint16BeVersion = buf.readUInt16BE(3) === SRS_VERSION;
        if (!isSingleByteVersion && !isUint16BeVersion) {
            return `Invalid SRS version header (expected ${SRS_VERSION}, got ${buf.subarray(3, 5).toString("hex")})`;
        }
        return null;
    }

    if (pathname.endsWith(".mmdb")) {
        if (buf.lastIndexOf(MMDB_METADATA_MARKER) === -1) {
            return "Invalid MMDB payload (missing MaxMind.com metadata marker)";
        }
        return null;
    }

    const isDomainSet = domainSetUrls.has(canonicalUrl);
    const isQxNoParser = qxNoParserRuleUrls.has(canonicalUrl);
    const isQxAny = qxAllRuleUrls.has(canonicalUrl);
    const isEgernYaml = egernYamlRuleUrls.has(canonicalUrl);
    const isTextRule = textRulesetUrls.has(canonicalUrl);

    if (!isDomainSet && !isQxNoParser && !isQxAny && !isEgernYaml && !isTextRule) {
        return null;
    }

    const text = buf.toString("utf8");
    const lines = text
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !l.startsWith("#") && !l.startsWith(";") && !l.startsWith("//"));

    if (lines.length === 0) {
        return "Empty ruleset (0 effective rules)";
    }

    if (isEgernYaml) {
        const hasEgernKey =
            /^(?:domain_set|domain_suffix_set|domain_keyword_set|domain_regex_set|ip_cidr_set|ip_cidr6_set|asn_set)\s*:/m.test(
                text
            );
        if (!hasEgernKey) {
            return "Egern YAML ruleset missing standard *_set key";
        }
        return null;
    }

    if (isDomainSet) {
        for (const line of lines) {
            if (/^(?:DOMAIN(?:-SUFFIX|-KEYWORD)?|PROCESS-NAME|IP-CIDR6?|IP-ASN|USER-AGENT|URL-REGEX),/i.test(line)) {
                return `DOMAIN-SET contains non-domain-set rule: ${line.slice(0, 60)}`;
            }
            if (line.startsWith("+.")) {
                return `DOMAIN-SET contains unsupported '+.' syntax: ${line.slice(0, 60)}`;
            }
        }
    }

    if (isQxAny) {
        for (const line of lines) {
            if (/,\s*no-resolve\b/i.test(line)) {
                return `QX ruleset contains forbidden no-resolve option: ${line.slice(0, 60)}`;
            }
            const ipMatch = /^(?:IP-CIDR6?|IP6-CIDR)\s*,\s*([^,\s]+)/i.exec(line);
            if (ipMatch) {
                const parsed = parseCidr(ipMatch[1]);
                if (!parsed) {
                    return `QX ruleset contains invalid IP CIDR: ${line.slice(0, 60)}`;
                }
                const overlap = findLoopbackOverlap(parsed.cidr);
                if (overlap) {
                    return `QX ruleset introduces forbidden loopback CIDR (${overlap}): ${line.slice(0, 60)}`;
                }
            }
        }
    }

    if (isQxNoParser) {
        let qxNativeCount = 0;
        let surgeDomainCount = 0;
        for (const line of lines) {
            const kw = line.split(",")[0].trim().toUpperCase();
            if (
                kw === "HOST" ||
                kw === "HOST-SUFFIX" ||
                kw === "HOST-KEYWORD" ||
                kw === "HOST-WILDCARD" ||
                kw === "IP-CIDR" ||
                kw === "IP6-CIDR" ||
                kw === "IP-ASN" ||
                kw === "USER-AGENT" ||
                kw === "GEOIP"
            ) {
                qxNativeCount += 1;
            } else if (kw === "DOMAIN" || kw === "DOMAIN-SUFFIX" || kw === "DOMAIN-KEYWORD") {
                surgeDomainCount += 1;
            }
        }
        if (qxNativeCount === 0 || surgeDomainCount > qxNativeCount) {
            return `QX opt-parser=false ruleset incompatible (qxNative=${qxNativeCount}, surgeDomain=${surgeDomainCount})`;
        }
    }

    return null;
}

async function checkResource(url, kind, { retries = 3, timeoutMs = 20000, canonicalUrl = url } = {}) {
    let lastError = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
        let retryAfterMs = null;
        let shouldBreak = false;
        try {
            const headers = { "User-Agent": USER_AGENT };
            let targetUrl = url;
            let method = "GET";

            if (kind === "doh") {
                targetUrl = `${url}?dns=${DOH_QUERY}`;
                headers.Accept = "application/dns-message";
            } else if (kind === "page") {
                method = "HEAD";
            }

            let res = await fetch(targetUrl, {
                method,
                headers,
                redirect: "follow",
                signal: AbortSignal.timeout(timeoutMs)
            });

            if (method === "HEAD" && (res.status === 405 || res.status === 501)) {
                await res.body?.cancel?.();
                res = await fetch(targetUrl, {
                    method: "GET",
                    headers,
                    redirect: "follow",
                    signal: AbortSignal.timeout(timeoutMs)
                });
            }

            if (res.status === 429 || res.status === 503) {
                retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
            }

            if (kind === "probe204") {
                await res.body?.cancel?.();
                if (res.status === 204 || res.ok) {
                    return { ok: true, status: res.status };
                }
                lastError = `HTTP ${res.status}`;
            } else if (kind === "page") {
                await res.body?.cancel?.();
                if (res.ok) {
                    return { ok: true, status: res.status };
                }
                lastError = `HTTP ${res.status}`;
            } else if (kind === "doh") {
                const contentType = (res.headers.get("content-type") || "").toLowerCase();
                const buf = Buffer.from(await res.arrayBuffer());
                if (res.ok && contentType.includes("application/dns-message") && buf.byteLength >= 12) {
                    return { ok: true, status: res.status, bytes: buf.byteLength };
                }
                lastError = !res.ok
                    ? `HTTP ${res.status}`
                    : `Invalid DoH response (${contentType || "no content-type"}, ${buf.byteLength} bytes)`;
            } else {
                if (!res.ok) {
                    await res.body?.cancel?.();
                    lastError = `HTTP ${res.status}`;
                } else if (res.status === 204) {
                    await res.body?.cancel?.();
                    lastError = "Unexpected HTTP 204 (empty asset)";
                } else {
                    const contentType = (res.headers.get("content-type") || "").toLowerCase();
                    const buf = Buffer.from(await res.arrayBuffer());
                    if (contentType.includes("text/html") || contentType.includes("application/xhtml+xml")) {
                        lastError = `Unexpected HTML/WAF content-type (${contentType})`;
                    } else if (buf.byteLength === 0) {
                        lastError = "Empty response body (0 bytes)";
                    } else {
                        const head = buf.subarray(0, 512).toString("utf8");
                        if (HTML_BODY_RE.test(head) || WAF_BODY_RE.test(head)) {
                            lastError = "HTML/WAF error page detected in body";
                        } else {
                            const payloadErr = validateAssetPayload(canonicalUrl, buf);
                            if (payloadErr) {
                                lastError = payloadErr;
                                // 内容语义/格式错误非网络瞬断，无需重试
                                shouldBreak = true;
                            } else {
                                const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
                                return { ok: true, status: res.status, bytes: buf.byteLength, sha256 };
                            }
                        }
                    }
                }
            }

            if (res.status === 404 || res.status === 410 || shouldBreak) break;
        } catch (err) {
            lastError = err instanceof Error ? err.message : String(err);
        }

        if (attempt < retries) {
            const isMirror = url.startsWith(CDN_PREFIX);
            const backoff = isMirror
                ? Math.min(2000 * 2 ** (attempt - 1), 12000)
                : Math.min(attempt * 2000, 10000);
            const waitMs = retryAfterMs ?? backoff;
            await new Promise(resolve => setTimeout(resolve, waitMs));
        }
    }
    return { ok: false, error: lastError };
}

const upstreamFailures = [];
const mirrorFailures = [];
const mirrorDriftWarnings = [];
const directFailures = [];
const protocolFailures = [];
let surgeApiResult = { skipped: SKIP_SURGE_API, ok: true, detail: "skipped (--skip-surge-api)" };

// cdn.jsdmirror.com 对高并发突发易返回瞬时 WAF 403，放低并发并保持最小派发间隔与克制退避
const CONCURRENCY_CDN = 3;
const CDN_DISPATCH_INTERVAL_MS = 300;
const CONCURRENCY_DIRECT = 6;

async function runWithConcurrency(items, concurrency, worker, minIntervalMs = 0) {
    let nextIndex = 0;
    let nextDispatchAt = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (nextIndex < items.length) {
            const current = nextIndex++;
            if (minIntervalMs > 0) {
                const now = Date.now();
                const scheduled = Math.max(now, nextDispatchAt);
                nextDispatchAt = scheduled + minIntervalMs;
                const waitMs = scheduled - now;
                if (waitMs > 0) {
                    await new Promise(resolve => setTimeout(resolve, waitMs));
                }
            }
            await worker(items[current], current);
        }
    });
    await Promise.all(workers);
}

async function checkOneCdn(cdnUrl) {
    const m = GH_MIRROR_RE.exec(cdnUrl);
    if (!m) {
        const err = "无法转换为 raw.githubusercontent.com URL";
        upstreamFailures.push({ url: cdnUrl, error: err });
        console.error(`::error::Invalid CDN mirror URL: ${cdnUrl} (${err})`);
        return;
    }
    const rawUrl = `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}`;
    const timeoutMs = /\.mmdb$/i.test(m[4]) ? 45000 : 20000;

    const [rawRes, cdnRes] = await Promise.all([
        checkResource(rawUrl, "asset", { retries: 3, timeoutMs, canonicalUrl: cdnUrl }),
        checkResource(cdnUrl, "asset", { retries: 4, timeoutMs, canonicalUrl: cdnUrl })
    ]);

    if (!rawRes.ok) {
        upstreamFailures.push({ url: rawUrl, error: rawRes.error });
        console.error(`::error::Upstream check failed: ${rawUrl} (${rawRes.error})`);
    } else {
        console.log(`PASS [upstream] ${rawUrl} (${rawRes.status}, ${rawRes.bytes}B)`);
    }

    if (!cdnRes.ok) {
        mirrorFailures.push({ url: cdnUrl, error: cdnRes.error });
        console.error(`::error::CDN mirror check failed: ${cdnUrl} (${cdnRes.error})`);
    } else {
        console.log(`PASS [mirror]   ${cdnUrl} (${cdnRes.status}, ${cdnRes.bytes}B)`);
        if (rawRes.ok && (rawRes.bytes !== cdnRes.bytes || rawRes.sha256 !== cdnRes.sha256)) {
            const detail =
                `raw ${rawRes.bytes}B (${rawRes.sha256.slice(0, 12)}) != ` +
                `mirror ${cdnRes.bytes}B (${cdnRes.sha256.slice(0, 12)})`;
            mirrorDriftWarnings.push({ url: cdnUrl, detail });
            console.warn(`::warning::CDN mirror drift detected: ${cdnUrl} (${detail})`);
        }
    }
}

async function checkOneDirect(url) {
    const kind = classifyUrl(url);
    const res = await checkResource(url, kind, { retries: 3, canonicalUrl: url });
    if (!res.ok) {
        directFailures.push({ url, kind, error: res.error });
        console.error(`::error::Direct URL check failed (${kind}): ${url} (${res.error})`);
    } else {
        const sizeInfo = typeof res.bytes === "number" ? `, ${res.bytes}B` : "";
        console.log(`PASS [${kind}] ${url} (${res.status}${sizeInfo})`);
    }
}

async function checkOneH3(h3Url) {
    const httpsEquivalent = `https://${h3Url.slice("h3://".length)}`;
    const kind = classifyUrl(httpsEquivalent);
    const res = await checkResource(httpsEquivalent, kind, { retries: 3, canonicalUrl: httpsEquivalent });
    if (!res.ok) {
        protocolFailures.push({ url: h3Url, kind: `h3->${kind}`, error: res.error });
        console.error(`::error::H3 URL check failed (${h3Url} -> ${httpsEquivalent}): ${res.error}`);
    } else {
        const sizeInfo = typeof res.bytes === "number" ? `, ${res.bytes}B` : "";
        console.log(`PASS [h3->${kind}] ${h3Url} (${res.status}${sizeInfo})`);
    }
}

async function checkOneQuic(quicUrl) {
    try {
        const u = new URL(quicUrl);
        const port = u.port ? Number(u.port) : 853;
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new Error(`Invalid port: ${u.port}`);
        }
        const resolved = await dns.lookup(u.hostname);
        console.log(`PASS [quic-dns] ${quicUrl} (${resolved.address})`);
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        protocolFailures.push({ url: quicUrl, kind: "quic-dns", error: msg });
        console.error(`::error::QUIC URL check failed: ${quicUrl} (${msg})`);
    }
}

async function checkSurgeOfficialApi() {
    if (SKIP_SURGE_API) {
        console.log("SKIP [surge-api] Surge official validator skipped via --skip-surge-api");
        return;
    }
    const apiUrl = "https://services.nssurge.com/v1/config/validate";
    const conf = readUtf8("clients/Surge/Surge.conf");
    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const res = await fetch(apiUrl, {
                method: "POST",
                headers: {
                    "Content-Type": "text/plain; charset=utf-8",
                    "User-Agent": USER_AGENT
                },
                body: conf,
                signal: AbortSignal.timeout(20000)
            });
            const bodyText = await res.text();
            if (!res.ok) {
                lastError = `HTTP ${res.status}: ${bodyText.slice(0, 200)}`;
            } else {
                let parsed;
                try {
                    parsed = JSON.parse(bodyText);
                } catch {
                    lastError = `Non-JSON response: ${bodyText.slice(0, 200)}`;
                    parsed = null;
                }
                if (parsed && parsed.valid === true) {
                    surgeApiResult = { skipped: false, ok: true, detail: "valid: true" };
                    console.log(`PASS [surge-api] ${apiUrl} (clients/Surge/Surge.conf valid: true)`);
                    return;
                }
                if (parsed) {
                    lastError = `Validation failed: ${bodyText.slice(0, 300)}`;
                    break;
                }
            }
        } catch (err) {
            lastError = err instanceof Error ? err.message : String(err);
        }
        if (attempt < 3) {
            await new Promise(resolve => setTimeout(resolve, attempt * 2000));
        }
    }
    surgeApiResult = { skipped: false, ok: false, detail: lastError || "Unknown error" };
    console.error(`::error::Surge official config validation failed: ${surgeApiResult.detail}`);
}

await runWithConcurrency(sortedCdnUrls, CONCURRENCY_CDN, checkOneCdn, CDN_DISPATCH_INTERVAL_MS);
await runWithConcurrency(sortedDirectUrls, CONCURRENCY_DIRECT, checkOneDirect);

await Promise.all([
    ...sortedH3Urls.map(checkOneH3),
    ...sortedQuicUrls.map(checkOneQuic),
    checkSurgeOfficialApi()
]);

const totalProtocol = sortedH3Urls.length + sortedQuicUrls.length;
const surgeFailures = surgeApiResult.ok ? 0 : 1;
const totalFailures =
    upstreamFailures.length +
    mirrorFailures.length +
    directFailures.length +
    protocolFailures.length +
    surgeFailures;

console.log(
    `\nSummary: upstream ${sortedCdnUrls.length - upstreamFailures.length}/${sortedCdnUrls.length}, ` +
        `mirror ${sortedCdnUrls.length - mirrorFailures.length}/${sortedCdnUrls.length} ` +
        `(drift warnings: ${mirrorDriftWarnings.length}), ` +
        `direct ${sortedDirectUrls.length - directFailures.length}/${sortedDirectUrls.length}, ` +
        `h3/quic ${totalProtocol - protocolFailures.length}/${totalProtocol}, ` +
        `surge-api ${surgeApiResult.skipped ? "skipped" : surgeApiResult.ok ? "pass" : "FAIL"}` +
        (SKIP_SELF_RULES ? `, self-rules skipped: ${skippedSelfRuleUrls.size}` : "") +
        ` (${totalFailures} failed)`
);

if (process.env.GITHUB_STEP_SUMMARY) {
    const esc = s => String(s).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
    const lines = [
        "## Upstream URL Check Summary",
        "",
        "| Category | Total | Passed | Failed |",
        "| --- | ---: | ---: | ---: |",
        `| Upstream (\`raw.githubusercontent.com\`) | ${sortedCdnUrls.length} | ${sortedCdnUrls.length - upstreamFailures.length} | ${upstreamFailures.length} |`,
        `| CDN Mirror (\`cdn.jsdmirror.com\`) | ${sortedCdnUrls.length} | ${sortedCdnUrls.length - mirrorFailures.length} | ${mirrorFailures.length} |`,
        `| Direct URLs (raw / manifest upstreams / DoH / 204 / links) | ${sortedDirectUrls.length} | ${sortedDirectUrls.length - directFailures.length} | ${directFailures.length} |`,
        `| Encrypted DNS Protocols (\`h3://\` / \`quic://\`) | ${totalProtocol} | ${totalProtocol - protocolFailures.length} | ${protocolFailures.length} |`,
        `| Surge Official Validator (\`clients/Surge/Surge.conf\`) | ${surgeApiResult.skipped ? 0 : 1} | ${!surgeApiResult.skipped && surgeApiResult.ok ? 1 : 0} | ${surgeFailures} |`,
        ""
    ];

    if (SKIP_SELF_RULES) {
        lines.push(`> Skipped ${skippedSelfRuleUrls.size} self-hosted \`@rules\` URLs via \`--skip-self-rules\`.`, "");
    }

    if (mirrorDriftWarnings.length > 0) {
        lines.push(
            "### CDN Mirror Drift Warnings",
            "",
            "| URL | Diff |",
            "| --- | --- |"
        );
        for (const w of mirrorDriftWarnings) {
            lines.push(`| \`${esc(w.url)}\` | ${esc(w.detail)} |`);
        }
        lines.push("");
    }

    if (totalFailures > 0) {
        lines.push(
            "### Failed Checks",
            "",
            "| Category | Target | Reason |",
            "| --- | --- | --- |"
        );
        for (const f of upstreamFailures) {
            lines.push(`| upstream | \`${esc(f.url)}\` | ${esc(f.error)} |`);
        }
        for (const f of mirrorFailures) {
            lines.push(`| mirror | \`${esc(f.url)}\` | ${esc(f.error)} |`);
        }
        for (const f of directFailures) {
            lines.push(`| direct (${esc(f.kind)}) | \`${esc(f.url)}\` | ${esc(f.error)} |`);
        }
        for (const f of protocolFailures) {
            lines.push(`| protocol (${esc(f.kind)}) | \`${esc(f.url)}\` | ${esc(f.error)} |`);
        }
        if (!surgeApiResult.ok) {
            lines.push(`| surge-api | \`clients/Surge/Surge.conf\` | ${esc(surgeApiResult.detail)} |`);
        }
        lines.push("");
    } else {
        lines.push("All upstream, CDN mirror, direct, protocol, and Surge API checks passed.", "");
    }

    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
}

if (totalFailures > 0) {
    process.exit(1);
}
