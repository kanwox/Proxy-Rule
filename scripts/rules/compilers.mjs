/**
 * 多格式规则编译器。
 * 将统一 IR 确定性编译为 mrs、surge、domain-set、quantumult-x、egern、sing-box 六种格式（UTF-8 无 BOM、纯 LF）。
 */

import { countIR, LOOPBACK_AND_UNSPECIFIED_CIDRS, subtractCidrs } from "./parsers.mjs";

export const SINGBOX_RULE_SET_VERSION = 2;

const YAML_NEEDS_QUOTE_RE =
    /^(?:y|yes|n|no|true|false|on|off|null|~|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i;
const YAML_SPECIAL_CHAR_RE = /[:#{}[\],&*?|<>=!%@`'"\\\s]/;

function formatYamlScalar(value) {
    if (YAML_NEEDS_QUOTE_RE.test(value) || YAML_SPECIAL_CHAR_RE.test(value)) {
        return `'${value.replace(/'/g, "''")}'`;
    }
    return value;
}

function buildHeaderLines(options, totalCount) {
    if (!options?.id) return [];
    const lines = [`# Proxy-Rule: ${options.id}`];
    if (options.name) {
        lines.push(`# Description: ${options.name}`);
    }
    lines.push(`# Total: ${totalCount}`);
    return lines;
}

/**
 * 编译为 mihomo `convert-ruleset <domain|ipcidr> text` 输入文本。
 * 不含注释行，纯规则条目，每行一条。
 */
export function compileMrsSourceText(ir, options = {}) {
    const type = options.type || (
        (ir.domains?.length || 0) === 0 &&
        (ir.domainSuffixes?.length || 0) === 0 &&
        ((ir.ipv4?.length || 0) > 0 || (ir.ipv6?.length || 0) > 0)
            ? "ip"
            : "domain"
    );

    const lines = [];
    if (type === "domain") {
        for (const suffix of ir.domainSuffixes || []) {
            lines.push(`+.${suffix}`);
        }
        for (const domain of ir.domains || []) {
            lines.push(domain);
        }
    } else if (type === "ip") {
        for (const cidr of ir.ipv4 || []) {
            lines.push(cidr);
        }
        for (const cidr of ir.ipv6 || []) {
            lines.push(cidr);
        }
    } else {
        throw new Error(`compileMrsSourceText 不支持的类型: ${type}`);
    }

    return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

/**
 * 编译为 Surge / Loon / Shadowrocket / Surfboard 通用 RULE-SET（`surge/*.list`）。
 */
export function compileSurgeList(ir, options = {}) {
    const noResolve = Boolean(options.noResolve);
    const total = countIR(ir);
    const lines = buildHeaderLines(options, total);

    for (const suffix of ir.domainSuffixes || []) {
        lines.push(`DOMAIN-SUFFIX,${suffix}`);
    }
    for (const domain of ir.domains || []) {
        lines.push(`DOMAIN,${domain}`);
    }
    for (const cidr of ir.ipv4 || []) {
        lines.push(noResolve ? `IP-CIDR,${cidr},no-resolve` : `IP-CIDR,${cidr}`);
    }
    for (const cidr of ir.ipv6 || []) {
        lines.push(noResolve ? `IP-CIDR6,${cidr},no-resolve` : `IP-CIDR6,${cidr}`);
    }

    return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

/**
 * 编译为原生 DOMAIN-SET（`domain-set/*.list`，供 Surge / Surfboard / Shadowrocket）。
 * 仅允许域名类 IR，严禁混入 IP CIDR、`+.` 前缀或 `DOMAIN,` 关键字。
 */
export function compileDomainSet(ir, options = {}) {
    if ((ir.ipv4?.length || 0) > 0 || (ir.ipv6?.length || 0) > 0) {
        throw new Error("DOMAIN-SET 格式仅支持域名规则，不可包含 IP CIDR 条目");
    }

    const total = (ir.domainSuffixes?.length || 0) + (ir.domains?.length || 0);
    const lines = buildHeaderLines(options, total);

    for (const suffix of ir.domainSuffixes || []) {
        lines.push(`.${suffix}`);
    }
    for (const domain of ir.domains || []) {
        lines.push(domain);
    }

    return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

/**
 * 编译为 Quantumult X 原生 `[filter_remote]` 列表（`opt-parser=false`）。
 * 使用 `HOST` / `HOST-SUFFIX` / `IP-CIDR` / `IP6-CIDR` 三段式语法（由 `force-policy` 统一接管策略），
 * 严禁输出 `no-resolve`；默认通过 CIDR 差集剔除全部回环与未指定网段（含 `::/127` 等超网）。
 */
export function compileQuantumultXList(ir, options = {}) {
    const policy = String(options.policy || options.id || "proxy").trim();
    const stripLoopback = options.stripLoopback !== false;

    const ipv4 =
        stripLoopback && (ir.ipv4?.length || 0) > 0
            ? subtractCidrs(ir.ipv4, LOOPBACK_AND_UNSPECIFIED_CIDRS.ipv4, 4)
            : ir.ipv4 || [];
    const ipv6 =
        stripLoopback && (ir.ipv6?.length || 0) > 0
            ? subtractCidrs(ir.ipv6, LOOPBACK_AND_UNSPECIFIED_CIDRS.ipv6, 6)
            : ir.ipv6 || [];

    const total =
        (ir.domainSuffixes?.length || 0) +
        (ir.domains?.length || 0) +
        ipv4.length +
        ipv6.length;
    const lines = buildHeaderLines(options, total);

    for (const suffix of ir.domainSuffixes || []) {
        lines.push(`HOST-SUFFIX,${suffix},${policy}`);
    }
    for (const domain of ir.domains || []) {
        lines.push(`HOST,${domain},${policy}`);
    }
    for (const cidr of ipv4) {
        lines.push(`IP-CIDR,${cidr},${policy}`);
    }
    for (const cidr of ipv6) {
        lines.push(`IP6-CIDR,${cidr},${policy}`);
    }

    return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

/**
 * 编译为 Egern 标准规则集 YAML（`egern/*.yaml`）。
 * 仅输出非空 `*_set` 键，IP 规则集按需在顶部声明 `no_resolve: true`，严格 2 空格缩进无 Tab。
 */
export function compileEgernYaml(ir, options = {}) {
    const total = countIR(ir);
    const lines = buildHeaderLines(options, total);

    const hasIp = (ir.ipv4?.length || 0) > 0 || (ir.ipv6?.length || 0) > 0;
    if (options.noResolve === true && hasIp) {
        lines.push("no_resolve: true");
    }

    if ((ir.domains?.length || 0) > 0) {
        lines.push("domain_set:");
        for (const domain of ir.domains) {
            lines.push(`  - ${formatYamlScalar(domain)}`);
        }
    }

    if ((ir.domainSuffixes?.length || 0) > 0) {
        lines.push("domain_suffix_set:");
        for (const suffix of ir.domainSuffixes) {
            lines.push(`  - ${formatYamlScalar(suffix)}`);
        }
    }

    if ((ir.ipv4?.length || 0) > 0) {
        lines.push("ip_cidr_set:");
        for (const cidr of ir.ipv4) {
            lines.push(`  - ${formatYamlScalar(cidr)}`);
        }
    }

    if ((ir.ipv6?.length || 0) > 0) {
        lines.push("ip_cidr6_set:");
        for (const cidr of ir.ipv6) {
            lines.push(`  - ${formatYamlScalar(cidr)}`);
        }
    }

    return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

/**
 * 编译为 sing-box rule-set 源码 JSON（`version: 2`，无空数组）。
 * 返回格式化（2 空格缩进、末尾 LF）的 JSON 字符串，可直接交由 `sing-box rule-set compile` 编译 `.srs`。
 */
export function compileSingBoxJson(ir) {
    const rule = {};

    if ((ir.domains?.length || 0) > 0) {
        rule.domain = [...ir.domains];
    }
    if ((ir.domainSuffixes?.length || 0) > 0) {
        rule.domain_suffix = [...ir.domainSuffixes];
    }
    const ipCidrs = [...(ir.ipv4 || []), ...(ir.ipv6 || [])];
    if (ipCidrs.length > 0) {
        rule.ip_cidr = ipCidrs;
    }

    const payload = {
        version: SINGBOX_RULE_SET_VERSION,
        rules: Object.keys(rule).length > 0 ? [rule] : []
    };

    return `${JSON.stringify(payload, null, 2)}\n`;
}
