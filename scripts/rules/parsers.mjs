/**
 * 规则源解析与统一中间表示（IR）归一化模块。
 * 负责按上游格式解析域名与 IP 规则、去重排序、父后缀剪枝、CIDR 区间合并/差集拆分及回环交集检测。
 */

import net from "node:net";

const DOMAIN_LABEL_RE = /^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/;
const ALL_NUMERIC_LABEL_RE = /^\d+$/;

function asciiCompare(a, b) {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
}

function emitWarning(options, message) {
    if (Array.isArray(options?.warnings)) {
        options.warnings.push(message);
    }
    if (typeof options?.onWarning === "function") {
        options.onWarning(message);
    }
}

export function createEmptyIR() {
    return {
        domains: [],
        domainSuffixes: [],
        ipv4: [],
        ipv6: []
    };
}

export function countIR(ir) {
    if (!ir || typeof ir !== "object") return 0;
    return (
        (ir.domains?.length || 0) +
        (ir.domainSuffixes?.length || 0) +
        (ir.ipv4?.length || 0) +
        (ir.ipv6?.length || 0)
    );
}

/**
 * 校验并规范化域名（允许单标签 TLD/局域网后缀如 `cn`、`lan`、`xn--...`，拒绝全数字末级标签如 `127.0.0.1`）。
 */
export function normalizeDomain(raw) {
    if (typeof raw !== "string") return null;
    let value = raw.trim().toLowerCase();
    if (value.endsWith(".")) {
        value = value.slice(0, -1);
    }
    if (!value || value.length > 253) return null;
    const labels = value.split(".");
    for (const label of labels) {
        if (!label || label.length > 63 || !DOMAIN_LABEL_RE.test(label)) {
            return null;
        }
    }
    if (ALL_NUMERIC_LABEL_RE.test(labels[labels.length - 1])) {
        return null;
    }
    return value;
}

function ipv4ToUint32(addr) {
    const parts = addr.split(".");
    return (
        ((Number(parts[0]) << 24) >>> 0) +
        (Number(parts[1]) << 16) +
        (Number(parts[2]) << 8) +
        Number(parts[3])
    );
}

function uint32ToIpv4(num) {
    return [
        (num >>> 24) & 0xff,
        (num >>> 16) & 0xff,
        (num >>> 8) & 0xff,
        num & 0xff
    ].join(".");
}

function ipv6ToBigInt(addr) {
    let normalized = addr.toLowerCase();
    // 处理 IPv4 映射地址（如 ::ffff:192.0.2.1）
    const lastColon = normalized.lastIndexOf(":");
    if (lastColon !== -1 && normalized.slice(lastColon + 1).includes(".")) {
        const v4 = ipv4ToUint32(normalized.slice(lastColon + 1));
        const hi = ((v4 >>> 16) & 0xffff).toString(16);
        const lo = (v4 & 0xffff).toString(16);
        normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
    }

    const [leftRaw, rightRaw] = normalized.split("::");
    const left = leftRaw ? leftRaw.split(":").filter(Boolean) : [];
    const right = rightRaw !== undefined ? rightRaw.split(":").filter(Boolean) : [];
    const missing = rightRaw !== undefined ? 8 - (left.length + right.length) : 0;
    const groups = [
        ...left,
        ...Array(Math.max(0, missing)).fill("0"),
        ...right
    ];

    let result = 0n;
    for (const group of groups) {
        result = (result << 16n) | BigInt(parseInt(group, 16));
    }
    return result;
}

function bigIntToIpv6(value) {
    const groups = new Array(8);
    for (let i = 0; i < 8; i++) {
        groups[i] = Number((value >> BigInt((7 - i) * 16)) & 0xffffn);
    }

    let bestStart = -1;
    let bestLen = 0;
    let curStart = -1;
    let curLen = 0;
    for (let i = 0; i < 8; i++) {
        if (groups[i] === 0) {
            if (curStart === -1) curStart = i;
            curLen++;
            if (curLen > bestLen) {
                bestStart = curStart;
                bestLen = curLen;
            }
        } else {
            curStart = -1;
            curLen = 0;
        }
    }

    if (bestLen < 2) {
        return groups.map(g => g.toString(16)).join(":");
    }
    const left = groups.slice(0, bestStart).map(g => g.toString(16)).join(":");
    const right = groups.slice(bestStart + bestLen).map(g => g.toString(16)).join(":");
    return `${left}::${right}`;
}

/**
 * 校验并规范化 IPv4 / IPv6 CIDR（主机位归零，IPv6 按 RFC 5952 压缩格式输出）。
 */
export function parseCidr(raw) {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    const slashIdx = trimmed.indexOf("/");
    if (slashIdx === -1 || trimmed.indexOf("/", slashIdx + 1) !== -1) {
        return null;
    }
    const addr = trimmed.slice(0, slashIdx).trim();
    const prefixStr = trimmed.slice(slashIdx + 1).trim();
    if (!/^\d+$/.test(prefixStr)) return null;
    const prefix = Number(prefixStr);

    if (net.isIPv4(addr) && prefix >= 0 && prefix <= 32) {
        const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
        const masked = (ipv4ToUint32(addr) & mask) >>> 0;
        return { version: 4, cidr: `${uint32ToIpv4(masked)}/${prefix}` };
    }
    if (net.isIPv6(addr) && prefix >= 0 && prefix <= 128) {
        const hostBits = BigInt(128 - prefix);
        const mask = prefix === 0 ? 0n : (((1n << 128n) - 1n) ^ ((1n << hostBits) - 1n));
        const masked = ipv6ToBigInt(addr) & mask;
        return { version: 6, cidr: `${bigIntToIpv6(masked)}/${prefix}` };
    }
    return null;
}

/**
 * 将合法 CIDR 解析为闭区间 `[start, end]`（BigInt 表示）。
 */
export function cidrToRange(raw) {
    const parsed = parseCidr(raw);
    if (!parsed) return null;
    const [addr, prefixStr] = parsed.cidr.split("/");
    const prefix = Number(prefixStr);
    const bits = parsed.version === 4 ? 32 : 128;
    const start = parsed.version === 4 ? BigInt(ipv4ToUint32(addr)) : ipv6ToBigInt(addr);
    const size = 1n << BigInt(bits - prefix);
    return {
        version: parsed.version,
        prefix,
        cidr: parsed.cidr,
        start,
        end: start + size - 1n
    };
}

function mergeRanges(ranges) {
    if (ranges.length === 0) return [];
    const sorted = ranges
        .slice()
        .sort((a, b) => {
            if (a.start !== b.start) return a.start < b.start ? -1 : 1;
            if (a.end !== b.end) return a.end < b.end ? -1 : 1;
            return 0;
        });

    const merged = [{ start: sorted[0].start, end: sorted[0].end }];
    for (let i = 1; i < sorted.length; i++) {
        const next = sorted[i];
        const prev = merged[merged.length - 1];
        if (next.start <= prev.end + 1n) {
            if (next.end > prev.end) {
                prev.end = next.end;
            }
        } else {
            merged.push({ start: next.start, end: next.end });
        }
    }
    return merged;
}

function rangeToCidrs(start, end, version) {
    const bits = version === 4 ? 32 : 128;
    const result = [];
    let cur = start;
    while (cur <= end) {
        let hostBits = 0;
        while (hostBits < bits) {
            const nextHostBits = hostBits + 1;
            const blockSize = 1n << BigInt(nextHostBits);
            if ((cur & (blockSize - 1n)) !== 0n) break;
            if (cur + blockSize - 1n > end) break;
            hostBits = nextHostBits;
        }
        const prefix = bits - hostBits;
        const addr = version === 4 ? uint32ToIpv4(Number(cur)) : bigIntToIpv6(cur);
        result.push(`${addr}/${prefix}`);
        cur += 1n << BigInt(hostBits);
    }
    return result;
}

function subtractRangeLists(baseRanges, excludeRanges) {
    if (baseRanges.length === 0) return [];
    if (excludeRanges.length === 0) return baseRanges;

    const result = [];
    let j = 0;
    for (const base of baseRanges) {
        let curStart = base.start;
        const curEnd = base.end;

        while (j < excludeRanges.length && excludeRanges[j].end < curStart) {
            j += 1;
        }

        while (j < excludeRanges.length && excludeRanges[j].start <= curEnd) {
            const ex = excludeRanges[j];
            if (ex.start > curStart) {
                result.push({ start: curStart, end: ex.start - 1n });
            }
            if (ex.end >= curEnd) {
                curStart = curEnd + 1n;
                break;
            }
            curStart = ex.end + 1n;
            j += 1;
        }

        if (curStart <= curEnd) {
            result.push({ start: curStart, end: curEnd });
        }
    }
    return result;
}

function collectRangesByVersion(cidrs, version) {
    const ranges = [];
    for (const item of cidrs || []) {
        const range = cidrToRange(item);
        if (range && range.version === version) {
            ranges.push(range);
        }
    }
    return ranges;
}

/**
 * 合并重叠或相邻的 IPv4 / IPv6 CIDR，返回最小规范 CIDR 列表。
 */
export function mergeCidrs(cidrs, version) {
    if (version === 4 || version === 6) {
        const merged = mergeRanges(collectRangesByVersion(cidrs, version));
        return merged.flatMap(r => rangeToCidrs(r.start, r.end, version));
    }
    return [
        ...mergeCidrs(cidrs, 4),
        ...mergeCidrs(cidrs, 6)
    ];
}

/**
 * 计算 CIDR 集合差集（`baseCidrs \ excludeCidrs`），支持超网覆盖删除与子网精确拆分。
 */
export function subtractCidrs(baseCidrs, excludeCidrs, version) {
    if (version === 4 || version === 6) {
        const baseMerged = mergeRanges(collectRangesByVersion(baseCidrs, version));
        const exMerged = mergeRanges(collectRangesByVersion(excludeCidrs, version));
        const remaining = subtractRangeLists(baseMerged, exMerged);
        return remaining.flatMap(r => rangeToCidrs(r.start, r.end, version));
    }
    return [
        ...subtractCidrs(baseCidrs, excludeCidrs, 4),
        ...subtractCidrs(baseCidrs, excludeCidrs, 6)
    ];
}

/**
 * Quantumult X 等场景严禁引入的回环与未指定网段定义。
 */
export const LOOPBACK_AND_UNSPECIFIED_CIDRS = Object.freeze({
    ipv4: Object.freeze(["0.0.0.0/8", "127.0.0.0/8"]),
    ipv6: Object.freeze(["::/128", "::1/128", "::ffff:127.0.0.0/104"])
});

const LOOPBACK_RANGES_V4 = LOOPBACK_AND_UNSPECIFIED_CIDRS.ipv4.map(c => cidrToRange(c));
const LOOPBACK_RANGES_V6 = LOOPBACK_AND_UNSPECIFIED_CIDRS.ipv6.map(c => cidrToRange(c));

/**
 * 检测 CIDR 是否与任意回环/未指定网段（含超网如 `::/127`、`0.0.0.0/16`、`126.0.0.0/7`）存在区间交集。
 * 若存在交集，返回命中的禁止网段规范 CIDR；否则返回 `null`。
 */
export function findLoopbackOverlap(rawCidr) {
    const range = cidrToRange(rawCidr);
    if (!range) return null;
    const forbidden = range.version === 4 ? LOOPBACK_RANGES_V4 : LOOPBACK_RANGES_V6;
    for (const target of forbidden) {
        if (range.start <= target.end && target.start <= range.end) {
            return target.cidr;
        }
    }
    return null;
}

/**
 * 判断 CIDR 是否与回环或未指定网段相交。
 */
export function intersectsLoopbackOrUnspecified(rawCidr) {
    return findLoopbackOverlap(rawCidr) !== null;
}

function stripLineComment(rawLine) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith(";") || line.startsWith("//")) {
        return "";
    }
    // 剔除行尾注释（要求注释符前有空白，支持 #、; 与 //）
    const commentIdx = line.search(/\s+(?:#|;|\/\/)/);
    if (commentIdx !== -1) {
        line = line.slice(0, commentIdx).trim();
    }
    return line;
}

function splitLines(text) {
    if (typeof text !== "string") return [];
    const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    return cleaned.split(/\r?\n/);
}

/**
 * 返回 `suffixSet` 中覆盖 `domain` 的父后缀（未命中返回 `null`）。
 * - `includeSelf = true`：检查自身及全部父后缀
 * - `includeSelf = false`：仅检查严格父后缀
 */
function findCoveringSuffix(domain, suffixSet, includeSelf) {
    if (includeSelf && suffixSet.has(domain)) {
        return domain;
    }
    let dotIdx = domain.indexOf(".");
    while (dotIdx !== -1) {
        const parent = domain.slice(dotIdx + 1);
        if (suffixSet.has(parent)) {
            return parent;
        }
        dotIdx = domain.indexOf(".", dotIdx + 1);
    }
    return null;
}

function hasCoveringSuffix(domain, suffixSet, includeSelf) {
    return findCoveringSuffix(domain, suffixSet, includeSelf) !== null;
}

/**
 * 归一化 IR：
 * 1. 统一小写、校验合法性并去重；
 * 2. 父后缀覆盖剪枝：若存在父后缀 `example.com`，剪除子后缀 `sub.example.com` 及已被覆盖的精确域名；
 * 3. IPv4 / IPv6 执行区间合并，输出最小规范 CIDR 集合；
 * 4. 确定性排序（域名按 ASCII 码点，CIDR 按 IP 数值与前缀长度）。
 */
export function normalizeIR(ir, options = {}) {
    const rawSuffixes = new Set();
    const rawDomains = new Set();
    const rawIpv4 = new Set();
    const rawIpv6 = new Set();

    for (const item of ir?.domainSuffixes || []) {
        const norm = normalizeDomain(item);
        if (norm) rawSuffixes.add(norm);
    }
    for (const item of ir?.domains || []) {
        const norm = normalizeDomain(item);
        if (norm) rawDomains.add(norm);
    }
    for (const item of ir?.ipv4 || []) {
        const parsed = parseCidr(item);
        if (parsed && parsed.version === 4) rawIpv4.add(parsed.cidr);
    }
    for (const item of ir?.ipv6 || []) {
        const parsed = parseCidr(item);
        if (parsed && parsed.version === 6) rawIpv6.add(parsed.cidr);
    }

    const prunedSuffixes = new Set();
    let prunedSubSuffixCount = 0;
    for (const suffix of rawSuffixes) {
        if (!hasCoveringSuffix(suffix, rawSuffixes, false)) {
            prunedSuffixes.add(suffix);
        } else {
            prunedSubSuffixCount += 1;
        }
    }

    const prunedDomains = [];
    let prunedDomainCount = 0;
    for (const domain of rawDomains) {
        if (!hasCoveringSuffix(domain, prunedSuffixes, true)) {
            prunedDomains.push(domain);
        } else {
            prunedDomainCount += 1;
        }
    }

    const mergedIpv4 = mergeCidrs(rawIpv4, 4);
    const mergedIpv6 = mergeCidrs(rawIpv6, 6);

    if (options?.stats && typeof options.stats === "object") {
        options.stats.prunedSubSuffixes = (options.stats.prunedSubSuffixes || 0) + prunedSubSuffixCount;
        options.stats.prunedDomains = (options.stats.prunedDomains || 0) + prunedDomainCount;
        options.stats.mergedIpv4 =
            (options.stats.mergedIpv4 || 0) + Math.max(0, rawIpv4.size - mergedIpv4.length);
        options.stats.mergedIpv6 =
            (options.stats.mergedIpv6 || 0) + Math.max(0, rawIpv6.size - mergedIpv6.length);
    }

    return {
        domains: prunedDomains.sort(asciiCompare),
        domainSuffixes: [...prunedSuffixes].sort(asciiCompare),
        ipv4: mergedIpv4,
        ipv6: mergedIpv6
    };
}

/**
 * 解析单行域名规则，按 `options.format` 区分解析语义：
 * - `metacubex-list`：`+.domain` 为后缀、裸域名为精确匹配；纯子域 `.domain` 与 `*` 通配符记录告警并跳过，避免扩大或损坏跨端语义。
 * - `awavenue-surge-domain-set`：`.domain` 为后缀、裸域名为精确匹配，拒绝 `+.` 与 RULE-SET 前缀。
 * - 默认（自定义补丁/通用）：兼容 `+.domain`、`.domain`、裸域名及 `DOMAIN`/`DOMAIN-SUFFIX`/`HOST`/`HOST-SUFFIX`（严禁尾随多余字段）。
 */
function parseDomainEntry(line, lineNo, sourceName, options = {}) {
    const format = options.format || "generic";

    if (format === "metacubex-list") {
        if (line.includes("*")) {
            emitWarning(
                options,
                `[${sourceName}:${lineNo}] 跳过 MetaCubeX 通配符域名条目: ${line}`
            );
            return null;
        }
        if (line.startsWith("+.")) {
            const domain = normalizeDomain(line.slice(2));
            if (!domain) {
                throw new Error(`[${sourceName}:${lineNo}] 非法 MetaCubeX 后缀域名: ${line}`);
            }
            return { kind: "suffix", value: domain };
        }
        if (line.startsWith(".")) {
            const domain = normalizeDomain(line.slice(1));
            if (!domain) {
                throw new Error(`[${sourceName}:${lineNo}] 非法 MetaCubeX 纯子域条目: ${line}`);
            }
            emitWarning(
                options,
                `[${sourceName}:${lineNo}] 跳过 MetaCubeX 纯子域条目（不匹配根域名）: ${line}`
            );
            return null;
        }
        const domain = normalizeDomain(line);
        if (!domain) {
            throw new Error(`[${sourceName}:${lineNo}] 无法识别的 MetaCubeX 域名条目: ${line}`);
        }
        return { kind: "domain", value: domain };
    }

    if (format === "awavenue-surge-domain-set") {
        if (line.startsWith(".")) {
            const domain = normalizeDomain(line.slice(1));
            if (!domain) {
                throw new Error(`[${sourceName}:${lineNo}] 非法 DOMAIN-SET 后缀域名: ${line}`);
            }
            return { kind: "suffix", value: domain };
        }
        const domain = normalizeDomain(line);
        if (!domain) {
            throw new Error(`[${sourceName}:${lineNo}] 无法识别的 DOMAIN-SET 域名条目: ${line}`);
        }
        return { kind: "domain", value: domain };
    }

    const kwMatch = /^(DOMAIN-SUFFIX|HOST-SUFFIX|DOMAIN|HOST)\s*,\s*([^,\s]+)$/i.exec(line);
    if (kwMatch) {
        const kw = kwMatch[1].toUpperCase();
        const domain = normalizeDomain(kwMatch[2]);
        if (!domain) {
            throw new Error(`[${sourceName}:${lineNo}] 非法域名条目: ${line}`);
        }
        return kw.endsWith("-SUFFIX")
            ? { kind: "suffix", value: domain }
            : { kind: "domain", value: domain };
    }
    if (/^(?:DOMAIN-SUFFIX|HOST-SUFFIX|DOMAIN|HOST)\s*,/i.test(line)) {
        throw new Error(`[${sourceName}:${lineNo}] 域名规则包含非法尾随内容: ${line}`);
    }

    if (line.startsWith("+.")) {
        const domain = normalizeDomain(line.slice(2));
        if (!domain) {
            throw new Error(`[${sourceName}:${lineNo}] 非法后缀域名: ${line}`);
        }
        return { kind: "suffix", value: domain };
    }

    if (line.startsWith(".")) {
        const domain = normalizeDomain(line.slice(1));
        if (!domain) {
            throw new Error(`[${sourceName}:${lineNo}] 非法后缀域名: ${line}`);
        }
        return { kind: "suffix", value: domain };
    }

    const domain = normalizeDomain(line);
    if (!domain) {
        throw new Error(`[${sourceName}:${lineNo}] 无法识别的域名条目: ${line}`);
    }
    return { kind: "domain", value: domain };
}

/**
 * 解析单行 IP CIDR 规则（兼容纯 CIDR 及 Surge/QX 的 `IP-CIDR`/`IP-CIDR6`/`IP6-CIDR` 前缀，校验地址族一致性与行尾）。
 */
function parseIpEntry(line, lineNo, sourceName) {
    const kwMatch = /^(IP-CIDR|IP-CIDR6|IP6-CIDR)\s*,\s*([^,\s]+)(?:\s*,\s*(no-resolve))?$/i.exec(line);
    if (kwMatch) {
        const kw = kwMatch[1].toUpperCase();
        const parsed = parseCidr(kwMatch[2]);
        if (!parsed) {
            throw new Error(`[${sourceName}:${lineNo}] 非法 IP CIDR 条目: ${line}`);
        }
        if (kw === "IP-CIDR" && parsed.version !== 4) {
            throw new Error(`[${sourceName}:${lineNo}] IP-CIDR 指令仅允许 IPv4 CIDR: ${line}`);
        }
        if ((kw === "IP-CIDR6" || kw === "IP6-CIDR") && parsed.version !== 6) {
            throw new Error(`[${sourceName}:${lineNo}] ${kw} 指令仅允许 IPv6 CIDR: ${line}`);
        }
        return parsed;
    }
    if (/^(?:IP-CIDR6?|IP6-CIDR)\s*,/i.test(line)) {
        throw new Error(`[${sourceName}:${lineNo}] IP CIDR 规则包含非法尾随内容: ${line}`);
    }
    const parsed = parseCidr(line);
    if (!parsed) {
        throw new Error(`[${sourceName}:${lineNo}] 非法 IP CIDR 条目: ${line}`);
    }
    return parsed;
}

/**
 * 解析域名列表文本（按 `options.format` 区分 MetaCubeX、AWAvenue DOMAIN-SET 或通用格式）为归一化 IR。
 */
export function parseDomainText(text, sourceName = "domain-list", options = {}) {
    const ir = createEmptyIR();
    const lines = splitLines(text);

    for (let i = 0; i < lines.length; i++) {
        const line = stripLineComment(lines[i]);
        if (!line) continue;
        const entry = parseDomainEntry(line, i + 1, sourceName, options);
        if (!entry) continue;
        if (entry.kind === "suffix") {
            ir.domainSuffixes.push(entry.value);
        } else {
            ir.domains.push(entry.value);
        }
    }

    return normalizeIR(ir, options);
}

/**
 * 解析 MetaCubeX `geosite/*.list`（`+.domain` 与裸域名）。
 */
export function parseMetaCubeXDomainList(text, sourceName = "metacubex-domain", options = {}) {
    return parseDomainText(text, sourceName, { ...options, format: "metacubex-list" });
}

/**
 * 解析 AWAvenue Surge `DOMAIN-SET`（`.domain` 与裸域名）。
 */
export function parseAWAvenueDomainList(text, sourceName = "awavenue-domain", options = {}) {
    return parseDomainText(text, sourceName, { ...options, format: "awavenue-surge-domain-set" });
}

/**
 * 解析 IP CIDR 列表文本（MetaCubeX `geoip/*.list` 或 RULE-SET IP 列表）为归一化 IR。
 */
export function parseIpText(text, sourceName = "ip-list", options = {}) {
    const ir = createEmptyIR();
    const lines = splitLines(text);

    for (let i = 0; i < lines.length; i++) {
        const line = stripLineComment(lines[i]);
        if (!line) continue;
        const parsed = parseIpEntry(line, i + 1, sourceName);
        if (parsed.version === 4) {
            ir.ipv4.push(parsed.cidr);
        } else {
            ir.ipv6.push(parsed.cidr);
        }
    }

    return normalizeIR(ir, options);
}

/**
 * 解析本仓 `rules/custom/` 补丁文本为 IR。
 * - `type = "domain"`：仅解析域名条目
 * - `type = "ip"`：仅解析 CIDR 条目
 * - `type = "auto"`：自动识别 CIDR 与域名条目
 */
export function parseCustomPatch(text, type = "auto", sourceName = "custom-patch") {
    const ir = createEmptyIR();
    const lines = splitLines(text);

    for (let i = 0; i < lines.length; i++) {
        const line = stripLineComment(lines[i]);
        if (!line) continue;

        if (type === "domain") {
            const entry = parseDomainEntry(line, i + 1, sourceName);
            if (entry.kind === "suffix") ir.domainSuffixes.push(entry.value);
            else ir.domains.push(entry.value);
            continue;
        }

        if (type === "ip") {
            const parsed = parseIpEntry(line, i + 1, sourceName);
            if (parsed.version === 4) ir.ipv4.push(parsed.cidr);
            else ir.ipv6.push(parsed.cidr);
            continue;
        }

        if (/^(?:IP-CIDR6?|IP6-CIDR)\s*,/i.test(line) || line.includes("/")) {
            const parsed = parseIpEntry(line, i + 1, sourceName);
            if (parsed.version === 4) ir.ipv4.push(parsed.cidr);
            else ir.ipv6.push(parsed.cidr);
        } else {
            const entry = parseDomainEntry(line, i + 1, sourceName);
            if (entry.kind === "suffix") ir.domainSuffixes.push(entry.value);
            else ir.domains.push(entry.value);
        }
    }

    return normalizeIR(ir);
}

/**
 * 根据规则集类型与上游格式解析上游文本。
 */
export function parseRulesetText(text, type, sourceName = "ruleset", options = {}) {
    if (type === "domain") {
        return parseDomainText(text, sourceName, options);
    }
    if (type === "ip") {
        return parseIpText(text, sourceName, options);
    }
    throw new Error(`不支持的规则集类型: ${type}`);
}

/**
 * 合并多个 IR 并执行归一化（去重、排序、父后缀覆盖剪枝与 CIDR 区间合并）。
 */
export function mergeIR(...irs) {
    const merged = createEmptyIR();
    for (const ir of irs) {
        if (!ir || typeof ir !== "object") continue;
        if (Array.isArray(ir.domains)) merged.domains.push(...ir.domains);
        if (Array.isArray(ir.domainSuffixes)) merged.domainSuffixes.push(...ir.domainSuffixes);
        if (Array.isArray(ir.ipv4)) merged.ipv4.push(...ir.ipv4);
        if (Array.isArray(ir.ipv6)) merged.ipv6.push(...ir.ipv6);
    }
    return normalizeIR(merged);
}

/**
 * 从 IR 中剔除白名单补丁（可传入 IR 对象或原始补丁文本）。
 * - 补丁中的后缀（`domainSuffixes`）会剔除目标中的同名及所有子域、子后缀；
 * - 补丁中的精确域名（`domains`）会精确剔除目标中的同名精确域名与同名后缀条目；
 * - 若子域或子后缀排除被目标中保留的上游父后缀遮蔽，则通过 `options.warnings` / `options.onWarning` 收集告警；
 * - 补丁中的 CIDR 通过区间差集执行超网覆盖删除与子网精确拆分；
 * - 当调用方已确保 `ir` 与对象形式的 `excludePatch` 均为归一化 IR 时，可传入 `options.preNormalized = true` 跳过入口归一化。
 */
export function applyExcludePatch(ir, excludePatch, options = {}) {
    const preNormalized = Boolean(options.preNormalized);
    const base = preNormalized ? ir : normalizeIR(ir);
    const cloneBase = () => ({
        domains: base.domains.slice(),
        domainSuffixes: base.domainSuffixes.slice(),
        ipv4: base.ipv4.slice(),
        ipv6: base.ipv6.slice()
    });
    if (!excludePatch) return preNormalized ? cloneBase() : base;

    const sourceName = options.sourceName || "exclude-patch";
    const excludeIR =
        typeof excludePatch === "string"
            ? parseCustomPatch(excludePatch, "auto", sourceName)
            : preNormalized
              ? excludePatch
              : normalizeIR(excludePatch);

    if (countIR(excludeIR) === 0) return preNormalized ? cloneBase() : base;

    const exDomainSet = new Set(excludeIR.domains);
    const exSuffixSet = new Set(excludeIR.domainSuffixes);

    const nextDomains = base.domains.filter(
        d => !exDomainSet.has(d) && !hasCoveringSuffix(d, exSuffixSet, true)
    );
    const nextSuffixes = base.domainSuffixes.filter(
        s => !exDomainSet.has(s) && !hasCoveringSuffix(s, exSuffixSet, true)
    );

    const remainingSuffixSet = new Set(nextSuffixes);
    for (const d of excludeIR.domains) {
        const parent = findCoveringSuffix(d, remainingSuffixSet, false);
        if (parent) {
            emitWarning(
                options,
                `[${sourceName}] 精确域名排除 ${d} 被上游父后缀 +.${parent} 遮蔽，实际仍会命中规则集`
            );
        }
    }
    for (const s of excludeIR.domainSuffixes) {
        const parent = findCoveringSuffix(s, remainingSuffixSet, false);
        if (parent) {
            emitWarning(
                options,
                `[${sourceName}] 后缀排除 +.${s} 被上游父后缀 +.${parent} 遮蔽，实际仍会命中规则集`
            );
        }
    }

    const nextIpv4 = excludeIR.ipv4.length > 0 ? subtractCidrs(base.ipv4, excludeIR.ipv4, 4) : base.ipv4.slice();
    const nextIpv6 = excludeIR.ipv6.length > 0 ? subtractCidrs(base.ipv6, excludeIR.ipv6, 6) : base.ipv6.slice();

    return {
        domains: nextDomains,
        domainSuffixes: nextSuffixes,
        ipv4: nextIpv4,
        ipv6: nextIpv6
    };
}
