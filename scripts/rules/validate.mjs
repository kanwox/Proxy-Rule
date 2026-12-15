/**
 * 规则产物校验与安全熔断模块（零外部依赖）。
 *
 * 导出：
 *   - `validateCompiledOutput`：检查最小条目数（minCount）、各客户端语法兼容性、
 *     Quantumult X 严禁回环与 `no-resolve`、`.mrs` Zstd 魔数（28 b5 2f fd）、`.srs` 魔数（53 52 53）。
 *   - `checkSafetyGate`：对比上次构建条目数，任意规则集骤降 >50% 或归零立即熔断报错。
 */

import { normalizeDomain, parseCidr } from "./parsers.mjs";

export const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
export const SRS_MAGIC = Buffer.from([0x53, 0x52, 0x53]);

// Quantumult X 严禁包含的回环与未指定网段（避免造成本地解析或路由异常）
const QX_FORBIDDEN_LOOPBACK_RE =
    /^(?:127\.\d{1,3}\.\d{1,3}\.\d{1,3}\/\d+|0\.0\.0\.0\/(?:8|32)|::1\/\d+|::\/128|0:0:0:0:0:0:0:1\/\d+|0:0:0:0:0:0:0:0\/128)$/i;

const EGERN_SET_KEY_RE =
    /^(?:domain_set|domain_suffix_set|domain_keyword_set|domain_regex_set|ip_cidr_set|ip_cidr6_set|asn_set):$/m;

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
        return { valid: true, count: buf.byteLength };
    }

    assertPureUtf8Lf(content, label);

    if (format === "mrs-text") {
        const lines = getEffectiveLines(content);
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
                if (QX_FORBIDDEN_LOOPBACK_RE.test(value)) {
                    throw new Error(`${label}: Quantumult X 严禁引入回环/未指定网段: ${line}`);
                }
                const parsed = parseCidr(value);
                if (!parsed || (kw === "IP-CIDR" && parsed.version !== 4) || (kw === "IP6-CIDR" && parsed.version !== 6)) {
                    throw new Error(`${label}: Quantumult X IP 规则与地址族不匹配: ${line}`);
                }
            }
        }
        return { valid: true, count: lines.length };
    }

    if (format === "egern") {
        if (content.includes("\t")) {
            throw new Error(`${label}: Egern YAML 严禁包含 Tab 缩进`);
        }
        if (!EGERN_SET_KEY_RE.test(content)) {
            throw new Error(`${label}: Egern YAML 缺少标准 *_set 键`);
        }
        const hasNoResolve = /^no_resolve:\s*true$/m.test(content);
        if (type === "ip" && noResolve && !hasNoResolve) {
            throw new Error(`${label}: Egern IP 规则集缺少 no_resolve: true`);
        }
        if (type === "ip" && !noResolve && hasNoResolve) {
            throw new Error(`${label}: Egern IP 规则集不应包含 no_resolve: true`);
        }
        let itemCount = 0;
        for (const rawLine of content.split("\n")) {
            if (/^  - \S+/.test(rawLine)) {
                itemCount += 1;
            }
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
        if (!parsed || typeof parsed !== "object" || parsed.version !== 2) {
            throw new Error(`${label}: sing-box JSON 必须声明 version: 2`);
        }
        if (!Array.isArray(parsed.rules) || parsed.rules.length === 0) {
            throw new Error(`${label}: sing-box JSON rules 数组不能为空`);
        }

        const allowedKeys = new Set(["domain", "domain_suffix", "ip_cidr"]);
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
                    throw new Error(`${label}: sing-box rules 包含未预期字段: ${key}`);
                }
                const arr = ruleObj[key];
                if (!Array.isArray(arr) || arr.length === 0) {
                    throw new Error(`${label}: sing-box 字段 ${key} 不得为空数组`);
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
 * 规则数量骤降熔断校验（Safety Gate）。
 *
 * - 任意规则集当前条目数 <= 0 立即熔断；
 * - 若提供上次统计 `previousCounts`，任意规则集较上次骤降超过 `maxDropRatio`（默认 0.5 即 50%）立即熔断。
 *
 * @param {object} currentCounts - `{ [id]: number }` 或 metadata 对象
 * @param {object|null|undefined} previousCounts - 上次 `{ [id]: number }` 或 metadata 对象
 * @param {object} [options]
 * @param {number} [options.maxDropRatio=0.5] - 最大允许骤降比例（超过此比例触发熔断）
 */
export function checkSafetyGate(currentCounts, previousCounts, options = {}) {
    const maxDropRatio = typeof options.maxDropRatio === "number" ? options.maxDropRatio : 0.5;
    const currMap = extractCountMap(currentCounts);
    const prevMap = extractCountMap(previousCounts);

    const violations = [];
    const changes = {};
    let checked = 0;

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
            changes[id] = { previous: prev, current: curr, delta, dropRatio };
            if (dropRatio > maxDropRatio) {
                const pct = (dropRatio * 100).toFixed(1);
                const limitPct = (maxDropRatio * 100).toFixed(0);
                violations.push(
                    `${id}: 条目数由 ${prev} 骤降至 ${curr}（下降 ${pct}%，超过熔断阈值 ${limitPct}%）`
                );
            }
        } else {
            changes[id] = { previous: null, current: curr, delta: null, dropRatio: 0 };
        }
    }

    if (violations.length > 0) {
        throw new Error(`安全熔断触发（Safety Gate）：\n  - ${violations.join("\n  - ")}`);
    }

    return { ok: true, checked, changes };
}
