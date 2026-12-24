/**
 * 规则产物校验与安全熔断模块。
 * 校验产物格式、条目下限、二进制魔数与版本头，规则集消失、骤降或异常暴增时中止发布。
 */

import { SINGBOX_RULE_SET_VERSION } from "./compilers.mjs";
import { findLoopbackOverlap, normalizeDomain, parseCidr } from "./parsers.mjs";

export const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
export const SRS_MAGIC = Buffer.from([0x53, 0x52, 0x53]);
export const SRS_VERSION = SINGBOX_RULE_SET_VERSION;

const EGERN_DOMAIN_KEYS = new Set(["domain_set", "domain_suffix_set"]);
const EGERN_IP_KEYS = new Set(["ip_cidr_set", "ip_cidr6_set"]);
const EGERN_ALL_KEYS = new Set([
    "domain_set",
    "domain_suffix_set",
    "domain_keyword_set",
    "domain_regex_set",
    "ip_cidr_set",
    "ip_cidr6_set",
    "asn_set"
]);

function assertPureUtf8Lf(text, label) {
    if (typeof text !== "string") {
        throw new Error(`${label}: 产物必须为字符串`);
    }
    if (text.charCodeAt(0) === 0xfeff) {
        throw new Error(`${label}: 严禁包含 UTF-8 BOM`);
    }
    if (text.includes("\r")) {
        throw new Error(`${label}: 严禁包含 CRLF/CR 换行符`);
    }
    if (text.length > 0 && !text.endsWith("\n")) {
        throw new Error(`${label}: 文本产物必须以 LF 换行符结尾`);
    }
}

function getEffectiveLines(text) {
    return text
        .split("\n")
        .map(line => line.trim())
        .filter(line => line && !line.startsWith("#") && !line.startsWith(";") && !line.startsWith("//"));
}

function assertMinCount(count, minCount, label) {
    if (typeof minCount === "number" && count < minCount) {
        throw new Error(`${label}: 有效规则数 ${count} 低于最小门槛 ${minCount}`);
    }
}

function unquoteYamlScalar(raw) {
    const trimmed = raw.trim();
    if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
        return trimmed.slice(1, -1).replace(/''/g, "'");
    }
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
        return trimmed.slice(1, -1);
    }
    return trimmed;
}

/**
 * 校验单个编译产物。
 *
 * @param {object} params
 * @param {string} params.format - 格式：`mrs` | `srs` | `mrs-text` | `surge` | `domain-set` | `quantumult-x` | `egern` | `sing-box`
 * @param {string|Buffer|Uint8Array} params.content - 编译后的文本或二进制内容
 * @param {string} [params.type] - 规则集类型：`domain` | `ip`
 * @param {string} [params.id] - 规则集 ID（用于报错定位）
 * @param {number} [params.minCount=1] - 最小有效条目数门槛
 * @param {boolean} [params.noResolve=false] - IP 规则集是否期望携带 `no-resolve` / `no_resolve: true`
 * @returns {{ valid: true, count: number }}
 */
export function validateCompiledOutput({
    format,
    content,
    type = "domain",
    id = "unknown",
    minCount = 1,
    noResolve = false
}) {
    const label = `[${id}/${format}]`;

    if (format === "mrs") {
        const buf = Buffer.isBuffer(content) ? content : content instanceof Uint8Array ? Buffer.from(content) : null;
        if (!buf) {
            throw new Error(`${label}: .mrs 产物必须为二进制 Buffer`);
        }
        if (buf.byteLength < 16 || !buf.subarray(0, 4).equals(ZSTD_MAGIC)) {
            throw new Error(`${label}: 无效的 .mrs 二进制文件（缺少 Zstd 魔数 28 b5 2f fd）`);
        }
        return { valid: true, count: buf.byteLength };
    }

    if (format === "srs" || format === "sing-box-srs") {
        const buf = Buffer.isBuffer(content) ? content : content instanceof Uint8Array ? Buffer.from(content) : null;
        if (!buf) {
            throw new Error(`${label}: .srs 产物必须为二进制 Buffer`);
        }
        if (buf.byteLength < 8 || !buf.subarray(0, 3).equals(SRS_MAGIC)) {
            throw new Error(`${label}: 无效的 .srs 二进制文件（缺少 SRS 魔数 53 52 53）`);
        }
        // sing-box SRS 头格式为 3 字节魔数 "SRS" + 1 字节版本（v1–v3，后接 0x78 zlib 头）；
        // 同时兼容 2 字节大端版本头（如 0x00 0x02）。
        const isSingleByteVersion = buf[3] === SRS_VERSION && buf[4] === 0x78;
        const isUint16BeVersion = buf.readUInt16BE(3) === SRS_VERSION;
        if (!isSingleByteVersion && !isUint16BeVersion) {
            throw new Error(
                `${label}: 无效的 .srs 版本头（期望版本 ${SRS_VERSION}，实际头字节 ${buf.subarray(3, 5).toString("hex")}）`
            );
        }
        return { valid: true, count: buf.byteLength };
    }

    assertPureUtf8Lf(content, label);

    if (format === "mrs-text") {
        const rawLines = content.split("\n");
        const lines = [];
        for (let i = 0; i < rawLines.length; i++) {
            const raw = rawLines[i];
            if (i === rawLines.length - 1 && raw === "") continue;
            const trimmed = raw.trim();
            if (!trimmed) {
                throw new Error(`${label}: mrs-text 不允许包含空行（第 ${i + 1} 行）`);
            }
            if (trimmed.startsWith("#") || trimmed.startsWith(";") || trimmed.startsWith("//")) {
                throw new Error(`${label}: mrs-text 严禁包含注释行: ${trimmed}`);
            }
            lines.push(trimmed);
        }
        assertMinCount(lines.length, minCount, label);
        for (const line of lines) {
            if (type === "domain") {
                const raw = line.startsWith("+.") ? line.slice(2) : line;
                if (!normalizeDomain(raw)) {
                    throw new Error(`${label}: 非法 mrs 域名源码条目: ${line}`);
                }
            } else if (type === "ip") {
                if (!parseCidr(line)) {
                    throw new Error(`${label}: 非法 mrs IP 源码条目: ${line}`);
                }
            }
        }
        return { valid: true, count: lines.length };
    }

    if (format === "surge") {
        const lines = getEffectiveLines(content);
        assertMinCount(lines.length, minCount, label);
        for (const line of lines) {
            if (type === "domain") {
                const m = /^(DOMAIN|DOMAIN-SUFFIX),([^,\s]+)$/.exec(line);
                if (!m || !normalizeDomain(m[2])) {
                    throw new Error(`${label}: 非法 Surge 域名规则行: ${line}`);
                }
            } else if (type === "ip") {
                const m = /^(IP-CIDR|IP-CIDR6),([^,\s]+)(,no-resolve)?$/.exec(line);
                if (!m) {
                    throw new Error(`${label}: 非法 Surge IP 规则行: ${line}`);
                }
                const parsed = parseCidr(m[2]);
                if (!parsed || (m[1] === "IP-CIDR" && parsed.version !== 4) || (m[1] === "IP-CIDR6" && parsed.version !== 6)) {
                    throw new Error(`${label}: Surge IP 规则与地址族不匹配: ${line}`);
                }
                const hasNoResolve = Boolean(m[3]);
                if (noResolve && !hasNoResolve) {
                    throw new Error(`${label}: 期望携带 no-resolve 标记: ${line}`);
                }
                if (!noResolve && hasNoResolve) {
                    throw new Error(`${label}: 不应携带 no-resolve 标记: ${line}`);
                }
            }
        }
        return { valid: true, count: lines.length };
    }

    if (format === "domain-set") {
        if (type !== "domain") {
            throw new Error(`${label}: DOMAIN-SET 仅适用于域名规则集`);
        }
        const lines = getEffectiveLines(content);
        assertMinCount(lines.length, minCount, label);
        for (const line of lines) {
            if (line.startsWith("+.") || /^(?:DOMAIN(?:-SUFFIX|-KEYWORD)?|HOST(?:-SUFFIX)?|IP-CIDR6?),/i.test(line)) {
                throw new Error(`${label}: DOMAIN-SET 包含不支持的语法: ${line}`);
            }
            const raw = line.startsWith(".") ? line.slice(1) : line;
            if (!normalizeDomain(raw)) {
                throw new Error(`${label}: 非法 DOMAIN-SET 域名条目: ${line}`);
            }
        }
        return { valid: true, count: lines.length };
    }

    if (format === "quantumult-x") {
        const lines = getEffectiveLines(content);
        assertMinCount(lines.length, minCount, label);
        for (const line of lines) {
            if (/\bno-resolve\b/i.test(line)) {
                throw new Error(`${label}: Quantumult X 规则严禁包含 no-resolve: ${line}`);
            }
            const m = /^(HOST|HOST-SUFFIX|IP-CIDR|IP6-CIDR),([^,\s]+),([^,\s]+)$/.exec(line);
            if (!m) {
                throw new Error(`${label}: 非法 Quantumult X 原生规则行: ${line}`);
            }
            const kw = m[1];
            const value = m[2];
            if (type === "domain") {
                if (kw !== "HOST" && kw !== "HOST-SUFFIX") {
                    throw new Error(`${label}: Quantumult X 域名规则集不应包含非域名指令: ${line}`);
                }
                if (!normalizeDomain(value)) {
                    throw new Error(`${label}: Quantumult X 非法域名条目: ${line}`);
                }
            } else if (type === "ip") {
                if (kw !== "IP-CIDR" && kw !== "IP6-CIDR") {
                    throw new Error(`${label}: Quantumult X IP 规则集不应包含非 IP 指令: ${line}`);
                }
                const parsed = parseCidr(value);
                if (!parsed || (kw === "IP-CIDR" && parsed.version !== 4) || (kw === "IP6-CIDR" && parsed.version !== 6)) {
                    throw new Error(`${label}: Quantumult X IP 规则与地址族不匹配: ${line}`);
                }
                const overlap = findLoopbackOverlap(parsed.cidr);
                if (overlap) {
                    throw new Error(
                        `${label}: Quantumult X 严禁引入回环/未指定网段（与 ${overlap} 相交）: ${line}`
                    );
                }
            }
        }
        return { valid: true, count: lines.length };
    }

    if (format === "egern") {
        if (content.includes("\t")) {
            throw new Error(`${label}: Egern YAML 严禁包含 Tab 缩进`);
        }
        const allowedKeys = type === "domain" ? EGERN_DOMAIN_KEYS : EGERN_IP_KEYS;
        const seenKeys = new Set();
        let hasNoResolve = false;
        let currentKey = null;
        let itemCount = 0;

        for (const rawLine of content.split("\n")) {
            const trimmed = rawLine.trim();
            if (!trimmed || trimmed.startsWith("#")) continue;

            if (/^no_resolve:\s*true$/.test(rawLine)) {
                if (type !== "ip") {
                    throw new Error(`${label}: Egern 域名规则集不应包含 no_resolve: true`);
                }
                hasNoResolve = true;
                currentKey = null;
                continue;
            }

            const keyMatch = /^([a-z0-9_]+):$/.exec(rawLine);
            if (keyMatch) {
                const key = keyMatch[1];
                if (!EGERN_ALL_KEYS.has(key)) {
                    throw new Error(`${label}: Egern YAML 包含未预期键: ${key}`);
                }
                if (!allowedKeys.has(key)) {
                    throw new Error(`${label}: Egern ${type} 规则集不应包含键 ${key}`);
                }
                seenKeys.add(key);
                currentKey = key;
                continue;
            }

            const itemMatch = /^  - (.+)$/.exec(rawLine);
            if (itemMatch && currentKey) {
                const value = unquoteYamlScalar(itemMatch[1]);
                if (currentKey === "domain_set" || currentKey === "domain_suffix_set") {
                    if (!normalizeDomain(value)) {
                        throw new Error(`${label}: Egern ${currentKey} 包含非法域名: ${rawLine}`);
                    }
                } else if (currentKey === "ip_cidr_set") {
                    const parsed = parseCidr(value);
                    if (!parsed || parsed.version !== 4) {
                        throw new Error(`${label}: Egern ip_cidr_set 包含非法 IPv4 CIDR: ${rawLine}`);
                    }
                } else if (currentKey === "ip_cidr6_set") {
                    const parsed = parseCidr(value);
                    if (!parsed || parsed.version !== 6) {
                        throw new Error(`${label}: Egern ip_cidr6_set 包含非法 IPv6 CIDR: ${rawLine}`);
                    }
                }
                itemCount += 1;
                continue;
            }

            throw new Error(`${label}: Egern YAML 存在非法行: ${rawLine}`);
        }

        if (seenKeys.size === 0) {
            throw new Error(`${label}: Egern YAML 缺少标准 *_set 键`);
        }
        if (type === "ip" && noResolve && !hasNoResolve) {
            throw new Error(`${label}: Egern IP 规则集缺少 no_resolve: true`);
        }
        if (type === "ip" && !noResolve && hasNoResolve) {
            throw new Error(`${label}: Egern IP 规则集不应包含 no_resolve: true`);
        }
        assertMinCount(itemCount, minCount, label);
        return { valid: true, count: itemCount };
    }

    if (format === "sing-box" || format === "sing-box-json") {
        let parsed;
        try {
            parsed = JSON.parse(content);
        } catch (err) {
            throw new Error(`${label}: sing-box JSON 解析失败: ${err.message}`);
        }
        if (!parsed || typeof parsed !== "object" || parsed.version !== SINGBOX_RULE_SET_VERSION) {
            throw new Error(`${label}: sing-box JSON 必须声明 version: ${SINGBOX_RULE_SET_VERSION}`);
        }
        if (!Array.isArray(parsed.rules) || parsed.rules.length === 0) {
            throw new Error(`${label}: sing-box JSON rules 数组不能为空`);
        }

        const allowedKeys = type === "domain" ? new Set(["domain", "domain_suffix"]) : new Set(["ip_cidr"]);
        let total = 0;
        for (const ruleObj of parsed.rules) {
            if (!ruleObj || typeof ruleObj !== "object" || Array.isArray(ruleObj)) {
                throw new Error(`${label}: sing-box rules 项必须为对象`);
            }
            const keys = Object.keys(ruleObj);
            if (keys.length === 0) {
                throw new Error(`${label}: sing-box rules 项不能为空对象`);
            }
            for (const key of keys) {
                if (!allowedKeys.has(key)) {
                    throw new Error(`${label}: sing-box ${type} 规则集包含未预期字段: ${key}`);
                }
                const arr = ruleObj[key];
                if (!Array.isArray(arr) || arr.length === 0) {
                    throw new Error(`${label}: sing-box 字段 ${key} 不得为空数组`);
                }
                for (const item of arr) {
                    if (typeof item !== "string") {
                        throw new Error(`${label}: sing-box 字段 ${key} 元素必须为字符串`);
                    }
                    if (key === "domain" || key === "domain_suffix") {
                        if (!normalizeDomain(item)) {
                            throw new Error(`${label}: sing-box 字段 ${key} 包含非法域名: ${item}`);
                        }
                    } else if (key === "ip_cidr") {
                        if (!parseCidr(item)) {
                            throw new Error(`${label}: sing-box 字段 ip_cidr 包含非法 CIDR: ${item}`);
                        }
                    }
                }
                total += arr.length;
            }
        }
        assertMinCount(total, minCount, label);
        return { valid: true, count: total };
    }

    throw new Error(`${label}: 未知校验格式 ${format}`);
}

function extractCountMap(input) {
    if (!input || typeof input !== "object") return {};
    if (input.rulesets && typeof input.rulesets === "object") {
        const map = {};
        if (Array.isArray(input.rulesets)) {
            for (const item of input.rulesets) {
                if (item && typeof item.id === "string" && typeof item.count === "number") {
                    map[item.id] = item.count;
                }
            }
        } else {
            for (const [id, info] of Object.entries(input.rulesets)) {
                if (info && typeof info.count === "number") {
                    map[id] = info.count;
                }
            }
        }
        return map;
    }
    const map = {};
    for (const [id, value] of Object.entries(input)) {
        if (typeof value === "number") {
            map[id] = value;
        } else if (value && typeof value.count === "number") {
            map[id] = value.count;
        }
    }
    return map;
}

/**
 * 规则数量安全熔断校验（Safety Gate）。
 *
 * - 任意规则集当前条目数 <= 0 立即熔断；
 * - 若提供上次统计 `previousCounts`：
 *   1. 上次存在但本次消失的规则集触发熔断（除非列入 `allowRemovedIds`）；
 *   2. 条目骤降超过 `maxDropRatio`（默认 0.5 即 50%）触发熔断；
 *   3. 当 `prev >= minGrowthBaseline`（默认 50）且 `curr > prev * maxGrowthMultiplier`（默认 3）时触发熔断，防止上游误合并或污染。
 */
export function checkSafetyGate(currentCounts, previousCounts, options = {}) {
    const maxDropRatio = typeof options.maxDropRatio === "number" ? options.maxDropRatio : 0.5;
    const maxGrowthMultiplier =
        typeof options.maxGrowthMultiplier === "number" ? options.maxGrowthMultiplier : 3;
    const minGrowthBaseline =
        typeof options.minGrowthBaseline === "number" ? options.minGrowthBaseline : 50;
    const allowRemovedIds = new Set(options.allowRemovedIds || []);

    const currMap = extractCountMap(currentCounts);
    const prevMap = extractCountMap(previousCounts);

    const violations = [];
    const warnings = [];
    const changes = {};
    let checked = 0;

    for (const [id, prev] of Object.entries(prevMap)) {
        if (typeof prev === "number" && prev > 0 && !Object.prototype.hasOwnProperty.call(currMap, id)) {
            if (!allowRemovedIds.has(id)) {
                violations.push(`${id}: 规则集意外消失（上次条目数为 ${prev}）`);
            }
        }
    }

    for (const [id, curr] of Object.entries(currMap)) {
        if (!Number.isFinite(curr) || curr <= 0) {
            violations.push(`${id}: 当前条目数为 ${curr}（不允许为空规则集）`);
            continue;
        }
        const prev = prevMap[id];
        if (typeof prev === "number" && prev > 0) {
            checked += 1;
            const delta = curr - prev;
            const dropRatio = (prev - curr) / prev;
            const growthRatio = curr / prev;
            changes[id] = { previous: prev, current: curr, delta, dropRatio, growthRatio };
            if (dropRatio > maxDropRatio) {
                const pct = (dropRatio * 100).toFixed(1);
                const limitPct = (maxDropRatio * 100).toFixed(0);
                violations.push(
                    `${id}: 条目数由 ${prev} 骤降至 ${curr}（下降 ${pct}%，超过熔断阈值 ${limitPct}%）`
                );
            } else if (
                maxGrowthMultiplier > 0 &&
                prev >= minGrowthBaseline &&
                curr > prev * maxGrowthMultiplier
            ) {
                violations.push(
                    `${id}: 条目数由 ${prev} 异常暴增至 ${curr}（${growthRatio.toFixed(2)}x，超过上限 ${maxGrowthMultiplier}x）`
                );
            }
        } else {
            changes[id] = { previous: null, current: curr, delta: null, dropRatio: 0, growthRatio: 1 };
        }
    }

    if (violations.length > 0) {
        throw new Error(`安全熔断触发（Safety Gate）：\n  - ${violations.join("\n  - ")}`);
    }

    return { ok: true, checked, changes, warnings };
}
