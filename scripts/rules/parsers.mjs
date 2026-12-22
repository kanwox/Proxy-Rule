/**
 * 规则源解析与统一中间表示（IR）归一化模块。
 * 负责解析上游与自定义补丁规则，去重排序并剪枝冗余子域名。
 */

import net from "node:net";

const DOMAIN_LABEL_RE = /^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/;

function asciiCompare(a, b) {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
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
 * 校验并规范化域名（允许单标签 TLD/局域网后缀如 `cn`、`lan`、`xn--...`）。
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
    return value;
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

function compareIpv4Cidr(a, b) {
    const [addrA, preA] = a.split("/");
    const [addrB, preB] = b.split("/");
    const numA = ipv4ToUint32(addrA);
    const numB = ipv4ToUint32(addrB);
    if (numA !== numB) return numA < numB ? -1 : 1;
    const pA = Number(preA);
    const pB = Number(preB);
    if (pA !== pB) return pA - pB;
    return asciiCompare(a, b);
}

function compareIpv6Cidr(a, b) {
    const [addrA, preA] = a.split("/");
    const [addrB, preB] = b.split("/");
    const numA = ipv6ToBigInt(addrA);
    const numB = ipv6ToBigInt(addrB);
    if (numA !== numB) return numA < numB ? -1 : 1;
    const pA = Number(preA);
    const pB = Number(preB);
    if (pA !== pB) return pA - pB;
    return asciiCompare(a, b);
}

function stripLineComment(rawLine) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith(";") || line.startsWith("//")) {
        return "";
    }
    // 剔除行尾注释（要求注释符前有空白，避免破坏合法内容）
    const hashIdx = line.search(/\s+#/);
    if (hashIdx !== -1) {
        line = line.slice(0, hashIdx).trim();
    }
    return line;
}

function splitLines(text) {
    if (typeof text !== "string") return [];
    const cleaned = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    return cleaned.split(/\r?\n/);
}

/**
 * 判断 `domain` 是否被 `suffixSet` 中的某个后缀覆盖。
 * - `includeSelf = true`：检查自身及全部父后缀（用于精确域名与白名单匹配）
 * - `includeSelf = false`：仅检查严格父后缀（用于后缀集合内部剪枝）
 */
function hasCoveringSuffix(domain, suffixSet, includeSelf) {
    if (includeSelf && suffixSet.has(domain)) {
        return true;
    }
    let dotIdx = domain.indexOf(".");
    while (dotIdx !== -1) {
        if (suffixSet.has(domain.slice(dotIdx + 1))) {
            return true;
        }
        dotIdx = domain.indexOf(".", dotIdx + 1);
    }
    return false;
}

/**
 * 归一化 IR：
 * 1. 统一小写、校验合法性并去重；
 * 2. 父后缀覆盖剪枝：若存在父后缀 `example.com`，剪除子后缀 `sub.example.com` 及已被覆盖的精确域名；
 * 3. 确定性排序（域名按 ASCII 码点，CIDR 按 IP 数值与前缀长度）。
 */
export function normalizeIR(ir) {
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

    // 父后缀覆盖剪枝：先精简后缀集合，再用精简后的后缀集合剪除被覆盖的精确域名
    const prunedSuffixes = new Set();
    for (const suffix of rawSuffixes) {
        if (!hasCoveringSuffix(suffix, rawSuffixes, false)) {
            prunedSuffixes.add(suffix);
        }
    }

    const prunedDomains = [];
    for (const domain of rawDomains) {
        if (!hasCoveringSuffix(domain, prunedSuffixes, true)) {
            prunedDomains.push(domain);
        }
    }

    return {
        domains: prunedDomains.sort(asciiCompare),
        domainSuffixes: [...prunedSuffixes].sort(asciiCompare),
        ipv4: [...rawIpv4].sort(compareIpv4Cidr),
        ipv6: [...rawIpv6].sort(compareIpv6Cidr)
    };
}

/**
 * 解析单行域名规则（兼容 MetaCubeX `+.domain`、AWAvenue `.domain`、裸域名以及常见 RULE-SET 前缀）。
 */
function parseDomainEntry(line, lineNo, sourceName) {
    // 兼容 DOMAIN-SUFFIX,xxx / HOST-SUFFIX,xxx / DOMAIN,xxx / HOST,xxx
    const kwMatch = /^(DOMAIN-SUFFIX|HOST-SUFFIX|DOMAIN|HOST)\s*,\s*([^,\s]+)/i.exec(line);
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
            throw new Error(`[${sourceName}:${lineNo}] 非法 DOMAIN-SET 后缀域名: ${line}`);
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
 * 解析单行 IP CIDR 规则（兼容纯 CIDR 及 Surge/QX 的 `IP-CIDR`/`IP-CIDR6`/`IP6-CIDR` 前缀）。
 */
function parseIpEntry(line, lineNo, sourceName) {
    let rawCidr = line;
    const kwMatch = /^(?:IP-CIDR6?|IP6-CIDR)\s*,\s*([^,\s]+)/i.exec(line);
    if (kwMatch) {
        rawCidr = kwMatch[1];
    }
    const parsed = parseCidr(rawCidr);
    if (!parsed) {
        throw new Error(`[${sourceName}:${lineNo}] 非法 IP CIDR 条目: ${line}`);
    }
    return parsed;
}

/**
 * 解析域名列表文本（MetaCubeX `geosite/*.list`、AWAvenue Surge DOMAIN-SET 或混合格式）为归一化 IR。
 */
export function parseDomainText(text, sourceName = "domain-list") {
    const ir = createEmptyIR();
    const lines = splitLines(text);

    for (let i = 0; i < lines.length; i++) {
        const line = stripLineComment(lines[i]);
        if (!line) continue;
        const entry = parseDomainEntry(line, i + 1, sourceName);
        if (entry.kind === "suffix") {
            ir.domainSuffixes.push(entry.value);
        } else {
            ir.domains.push(entry.value);
        }
    }

    return normalizeIR(ir);
}

/**
 * 解析 MetaCubeX `geosite/*.list`（`+.domain` 与裸域名）。
 */
export function parseMetaCubeXDomainList(text, sourceName = "metacubex-domain") {
    return parseDomainText(text, sourceName);
}

/**
 * 解析 AWAvenue Surge `DOMAIN-SET`（`.domain` 与裸域名）。
 */
export function parseAWAvenueDomainList(text, sourceName = "awavenue-domain") {
    return parseDomainText(text, sourceName);
}

/**
 * 解析 IP CIDR 列表文本（MetaCubeX `geoip/*.list` 或 RULE-SET IP 列表）为归一化 IR。
 */
export function parseIpText(text, sourceName = "ip-list") {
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

    return normalizeIR(ir);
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

        // auto 模式：先尝试 CIDR（含 IP-CIDR/IP-CIDR6/IP6-CIDR 前缀），否则按域名解析
        const ipKwMatch = /^(?:IP-CIDR6?|IP6-CIDR)\s*,\s*([^,\s]+)/i.exec(line);
        if (ipKwMatch || line.includes("/")) {
            const parsed = parseCidr(ipKwMatch ? ipKwMatch[1] : line);
            if (!parsed) {
                throw new Error(`[${sourceName}:${i + 1}] 非法 CIDR 补丁条目: ${line}`);
            }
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
 * 根据规则集类型解析上游文本。
 */
export function parseRulesetText(text, type, sourceName = "ruleset") {
    if (type === "domain") {
        return parseDomainText(text, sourceName);
    }
    if (type === "ip") {
        return parseIpText(text, sourceName);
    }
    throw new Error(`不支持的规则集类型: ${type}`);
}

/**
 * 合并多个 IR 并执行归一化（去重、排序、父后缀覆盖剪枝）。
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
 * - 补丁中的 CIDR 会精确剔除对应 IPv4 / IPv6 条目。
 */
export function applyExcludePatch(ir, excludePatch) {
    const base = normalizeIR(ir);
    if (!excludePatch) return base;

    const excludeIR =
        typeof excludePatch === "string"
            ? parseCustomPatch(excludePatch, "auto", "exclude-patch")
            : normalizeIR(excludePatch);

    if (countIR(excludeIR) === 0) return base;

    const exDomainSet = new Set(excludeIR.domains);
    const exSuffixSet = new Set(excludeIR.domainSuffixes);
    const exIpv4Set = new Set(excludeIR.ipv4);
    const exIpv6Set = new Set(excludeIR.ipv6);

    const nextDomains = base.domains.filter(
        d => !exDomainSet.has(d) && !hasCoveringSuffix(d, exSuffixSet, true)
    );
    const nextSuffixes = base.domainSuffixes.filter(
        s => !exDomainSet.has(s) && !hasCoveringSuffix(s, exSuffixSet, true)
    );
    const nextIpv4 = base.ipv4.filter(c => !exIpv4Set.has(c));
    const nextIpv6 = base.ipv6.filter(c => !exIpv6Set.has(c));

    return normalizeIR({
        domains: nextDomains,
        domainSuffixes: nextSuffixes,
        ipv4: nextIpv4,
        ipv6: nextIpv6
    });
}
