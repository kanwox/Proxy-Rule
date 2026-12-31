#!/usr/bin/env node
/**
 * 根据 ClashRule.js / ConcordRule.js 同步并校验 ClashRule.yaml 与 ConcordRule.yaml。
 *
 * 用法：
 *   node scripts/build-yaml.mjs          # 同步写入 ClashRule.yaml 与 ConcordRule.yaml
 *   node scripts/build-yaml.mjs --check  # 校验 YAML 配置与脚本一致
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const CORE_REGIONS = ["香港", "日本", "新加坡", "台湾", "美国"];
const CORE_REGION_SET = new Set(CORE_REGIONS);
export const PLACEHOLDER_SUB_URL = "订阅链接填写处";

export const YAML_TARGETS = [
    {
        id: "clash",
        label: "Clash",
        sourceRel: "clients/Clash/ClashRule.js",
        outputRel: "clients/Clash/ClashRule.yaml",
        expectedRegionType: "url-test"
    },
    {
        id: "concord",
        label: "Concord",
        sourceRel: "clients/Concord/ConcordRule.js",
        outputRel: "clients/Concord/ConcordRule.yaml",
        expectedRegionType: "smart"
    }
];

const SYNTHETIC_FIXTURE_NODES = [
    { name: "HK 01", type: "ss", server: "198.51.100.1", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "HK 02", type: "ss", server: "198.51.100.2", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "JP 01", type: "ss", server: "198.51.100.3", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "JP 02", type: "ss", server: "198.51.100.4", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "SG 01", type: "ss", server: "198.51.100.5", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "SG 02", type: "ss", server: "198.51.100.6", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "TW 01", type: "ss", server: "198.51.100.7", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "TW 02", type: "ss", server: "198.51.100.8", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "US 01", type: "ss", server: "198.51.100.9", port: 443, cipher: "aes-128-gcm", password: "p" },
    { name: "US 02", type: "ss", server: "198.51.100.10", port: 443, cipher: "aes-128-gcm", password: "p" }
];
const SYNTHETIC_NODE_NAMES = new Set(SYNTHETIC_FIXTURE_NODES.map(n => n.name));

function runRuleScript(sourceCode, filename) {
    const mod = { exports: {} };
    const ctx = {
        module: mod,
        exports: mod.exports,
        console: {
            log() {},
            warn() {},
            error() {}
        }
    };
    vm.runInNewContext(sourceCode, ctx, { filename });
    const main = mod.exports.main || mod.exports;
    if (typeof main !== "function") {
        throw new Error(`${filename} 未导出 main 函数`);
    }
    return main({
        proxies: SYNTHETIC_FIXTURE_NODES.map(n => ({ ...n }))
    });
}

function extractStringConst(sourceCode, constName, filename) {
    const re = new RegExp(`const\\s+${constName}\\s*=\\s*("(?:[^"\\\\]|\\\\.)*")`, "m");
    const m = re.exec(sourceCode);
    if (!m) {
        throw new Error(`无法从 ${filename} 提取常量 ${constName}`);
    }
    return JSON.parse(m[1]);
}

function extractCoreRegionRegexes(sourceCode, filename) {
    const map = new Map();
    for (const region of CORE_REGIONS) {
        const re = new RegExp(
            `\\{\\s*name:\\s*"${region}"\\s*,\\s*regex:\\s*("(?:[^"\\\\]|\\\\.)*")`,
            "m"
        );
        const m = re.exec(sourceCode);
        if (!m) {
            throw new Error(`无法从 ${filename} 提取核心地区 ${region} 的正则定义`);
        }
        map.set(region, JSON.parse(m[1]));
    }
    return map;
}

const YAML_RESERVED_RE =
    /^(?:y|yes|n|no|true|false|on|off|null|~|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|0x[0-9a-f]+|0o[0-7]+)$/i;
const YAML_UNSAFE_PLAIN_RE =
    /^[\s\-?:,\[\]{}#&*!|>'"%@`+.]|\s$|:\s|:$|[\r\n\t#{}\[\],&*?|<>=!%@`'"\\]/;
const YAML_SIMPLE_KEY_RE = /^[A-Za-z0-9_-]+$/;

function formatYamlKey(key) {
    if (YAML_SIMPLE_KEY_RE.test(key) && !YAML_RESERVED_RE.test(key)) {
        return key;
    }
    return `'${key.replace(/'/g, "''")}'`;
}

function formatYamlString(value, { forceDoubleQuote = false } = {}) {
    if (forceDoubleQuote || /[\r\n\t\x00-\x1f\x7f]/.test(value)) {
        return JSON.stringify(value);
    }
    if (value === "" || YAML_RESERVED_RE.test(value) || YAML_UNSAFE_PLAIN_RE.test(value)) {
        return `'${value.replace(/'/g, "''")}'`;
    }
    return value;
}

function formatYamlScalar(value, options) {
    if (typeof value === "boolean" || typeof value === "number") {
        return String(value);
    }
    if (value === null) {
        return "null";
    }
    if (typeof value === "string") {
        return formatYamlString(value, options);
    }
    throw new Error(`不支持的 YAML 标量类型: ${typeof value}`);
}

function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function formatInlineStringArray(arr) {
    return `[${arr.map(item => formatYamlScalar(item)).join(", ")}]`;
}

function serializeYamlValue(
    value,
    indent,
    lines,
    { inlineArraysForKeys = new Set(), anchorState = null } = {}
) {
    const pad = " ".repeat(indent);

    if (Array.isArray(value)) {
        if (value.length === 0) {
            lines.push(`${pad}[]`);
            return;
        }
        for (const item of value) {
            if (isPlainObject(item)) {
                const keys = Object.keys(item).filter(k => item[k] !== undefined);
                if (keys.length === 0) {
                    lines.push(`${pad}- {}`);
                    continue;
                }
                const firstKey = keys[0];
                const firstVal = item[firstKey];
                const firstFormattedKey = formatYamlKey(firstKey);
                if (Array.isArray(firstVal)) {
                    if (firstVal.length === 0) {
                        lines.push(`${pad}- ${firstFormattedKey}: []`);
                    } else if (
                        inlineArraysForKeys.has(firstKey) &&
                        firstVal.every(
                            el => typeof el === "string" || typeof el === "number" || typeof el === "boolean"
                        )
                    ) {
                        lines.push(`${pad}- ${firstFormattedKey}: ${formatInlineStringArray(firstVal)}`);
                    } else {
                        lines.push(`${pad}- ${firstFormattedKey}:`);
                        serializeYamlValue(firstVal, indent + 4, lines, {
                            inlineArraysForKeys,
                            anchorState
                        });
                    }
                } else if (isPlainObject(firstVal)) {
                    const subKeys = Object.keys(firstVal).filter(k => firstVal[k] !== undefined);
                    if (subKeys.length === 0) {
                        lines.push(`${pad}- ${firstFormattedKey}: {}`);
                    } else {
                        lines.push(`${pad}- ${firstFormattedKey}:`);
                        serializeYamlValue(firstVal, indent + 4, lines, {
                            inlineArraysForKeys,
                            anchorState
                        });
                    }
                } else {
                    lines.push(`${pad}- ${firstFormattedKey}: ${formatYamlScalar(firstVal)}`);
                }
                for (let i = 1; i < keys.length; i++) {
                    const k = keys[i];
                    const v = item[k];
                    writeKeyValue(k, v, indent + 2, lines, { inlineArraysForKeys, anchorState });
                }
            } else if (Array.isArray(item)) {
                if (item.length === 0) {
                    lines.push(`${pad}- []`);
                } else {
                    lines.push(`${pad}-`);
                    serializeYamlValue(item, indent + 2, lines, { inlineArraysForKeys, anchorState });
                }
            } else {
                lines.push(`${pad}- ${formatYamlScalar(item)}`);
            }
        }
        return;
    }

    if (isPlainObject(value)) {
        const keys = Object.keys(value).filter(k => value[k] !== undefined);
        if (keys.length === 0) {
            lines.push(`${pad}{}`);
            return;
        }
        for (const k of keys) {
            writeKeyValue(k, value[k], indent, lines, { inlineArraysForKeys, anchorState });
        }
        return;
    }

    lines.push(`${pad}${formatYamlScalar(value)}`);
}

const CORE_REGION_EXCLUDE_ANCHOR = "core_region_exclude";

function writeKeyValue(key, value, indent, lines, { inlineArraysForKeys, anchorState }) {
    const pad = " ".repeat(indent);
    const formattedKey = formatYamlKey(key);

    if (Array.isArray(value)) {
        if (value.length === 0) {
            lines.push(`${pad}${formattedKey}: []`);
            return;
        }
        if (
            inlineArraysForKeys.has(key) &&
            value.every(item => typeof item === "string" || typeof item === "number" || typeof item === "boolean")
        ) {
            lines.push(`${pad}${formattedKey}: ${formatInlineStringArray(value)}`);
            return;
        }
        lines.push(`${pad}${formattedKey}:`);
        serializeYamlValue(value, indent + 2, lines, { inlineArraysForKeys, anchorState });
        return;
    }

    if (isPlainObject(value)) {
        const subKeys = Object.keys(value).filter(k => value[k] !== undefined);
        if (subKeys.length === 0) {
            lines.push(`${pad}${formattedKey}: {}`);
            return;
        }
        lines.push(`${pad}${formattedKey}:`);
        serializeYamlValue(value, indent + 2, lines, { inlineArraysForKeys, anchorState });
        return;
    }

    if (
        anchorState &&
        key === "exclude-filter" &&
        typeof value === "string" &&
        value === anchorState.coreRegionsExcludeFilter
    ) {
        if (!anchorState.emitted) {
            anchorState.emitted = true;
            lines.push(`${pad}${formattedKey}: &${CORE_REGION_EXCLUDE_ANCHOR} ${formatYamlScalar(value)}`);
        } else {
            lines.push(`${pad}${formattedKey}: *${CORE_REGION_EXCLUDE_ANCHOR}`);
        }
        return;
    }

    const forceDoubleQuote = key === "url" && value === PLACEHOLDER_SUB_URL;
    lines.push(`${pad}${formattedKey}: ${formatYamlScalar(value, { forceDoubleQuote })}`);
}

export function buildClashOverrideExpr(defaultIpVersion) {
    return [
        `(select((.ip-version == null or .ip-version == "") and ((.type // "") | downcase | test("^(direct|reject|dns|rematch)$") | not)) | .ip-version) = ${JSON.stringify(defaultIpVersion)}`,
        '(select((.client-fingerprint == null or .client-fingerprint == "") and (((.type // "") | downcase | test("^(trojan|anytls|trusttunnel)$")) or (((.type // "") | downcase | test("^(vless|vmess)$")) and (.tls == true or (.reality-opts.public-key != null and .reality-opts.public-key != ""))) or (((.type // "") | downcase) == "gost-relay" and .tls == true) or (((.type // "") | downcase) == "ss" and ((.plugin // "") | downcase | test("^(shadow-tls|restls|jls)$"))) or (((.type // "") | downcase) == "snell" and ((.obfs-opts.mode // "") | downcase | test("^(shadow-tls|restls|jls)$"))))) | .client-fingerprint) = "chrome"',
        '(select(((.type // "") | downcase | test("^(vless|vmess|trojan)$")) and (.client-fingerprint == null or .client-fingerprint == "") and (.xhttp-opts.download-settings.client-fingerprint == null or .xhttp-opts.download-settings.client-fingerprint == "") and (.xhttp-opts.download-settings.tls == true or (.xhttp-opts.download-settings.reality-opts.public-key != null and .xhttp-opts.download-settings.reality-opts.public-key != ""))) | .xhttp-opts.download-settings.client-fingerprint) = "chrome"'
    ];
}

export function buildStaticConfigObject(target) {
    const sourcePath = path.join(ROOT, target.sourceRel);
    const sourceCode = fs.readFileSync(sourcePath, "utf8");
    const out = runRuleScript(sourceCode, target.sourceRel);

    const excludeFilter = extractStringConst(sourceCode, "excludeFilter", target.sourceRel);
    const defaultIpVersion = extractStringConst(sourceCode, "DEFAULT_IP_VERSION", target.sourceRel);
    const testUrlProxy = extractStringConst(sourceCode, "TEST_URL_PROXY", target.sourceRel);
    const regionRegexes = extractCoreRegionRegexes(sourceCode, target.sourceRel);
    const coreRegionsExcludeFilter = `(?i)(${CORE_REGIONS.map(r => {
        const pattern = regionRegexes.get(r);
        if (!pattern.startsWith("(?i)")) {
            throw new Error(`${target.sourceRel} 核心地区 ${r} 的正则缺少 (?i) 前缀: ${pattern}`);
        }
        return pattern.slice(4);
    }).join("|")})`;

    const proxyGroups = out["proxy-groups"].map(group => {
        if (group.name === "直连") {
            return {
                name: group.name,
                type: group.type,
                hidden: group.hidden,
                icon: group.icon,
                proxies: [...group.proxies]
            };
        }

        if (group.name === "代理") {
            return {
                name: group.name,
                type: group.type,
                icon: group.icon,
                proxies: [...group.proxies],
                "empty-fallback": group["empty-fallback"]
            };
        }

        if (group.name === "静态") {
            return {
                name: group.name,
                type: group.type,
                icon: group.icon,
                "include-all": true,
                "empty-fallback": group["empty-fallback"]
            };
        }

        if (CORE_REGION_SET.has(group.name)) {
            const next = {
                name: group.name,
                type: group.type,
                icon: group.icon,
                "include-all": true,
                filter: regionRegexes.get(group.name),
                "empty-fallback": group["empty-fallback"],
                url: group.url,
                interval: group.interval,
                tolerance: group.tolerance,
                lazy: group.lazy,
                timeout: group.timeout,
                "max-failed-times": group["max-failed-times"],
                "expected-status": group["expected-status"]
            };
            if (group["policy-priority"]) {
                next["policy-priority"] = group["policy-priority"];
            }
            return next;
        }

        const staticProxies = (group.proxies || []).filter(name => !SYNTHETIC_NODE_NAMES.has(name));
        const next = {
            name: group.name,
            type: group.type
        };
        if (group["default-selected"]) {
            next["default-selected"] = group["default-selected"];
        }
        next.icon = group.icon;
        next.proxies = staticProxies;
        next["include-all"] = true;
        next["exclude-filter"] = coreRegionsExcludeFilter;
        if (group["empty-fallback"]) {
            next["empty-fallback"] = group["empty-fallback"];
        }
        return next;
    });

    const providerAll = {
        type: "http",
        url: PLACEHOLDER_SUB_URL,
        path: "./proxies/all.yaml",
        interval: 86400,
        "exclude-filter": excludeFilter,
        ...(target.id === "clash"
            ? {
                  override: {
                      "override-expr": buildClashOverrideExpr(defaultIpVersion)
                  }
              }
            : {}),
        "health-check": {
            enable: true,
            url: testUrlProxy,
            interval: 300,
            timeout: 5000,
            lazy: true,
            "expected-status": 204
        }
    };

    return {
        "mixed-port": 7890,
        "allow-lan": false,
        mode: "rule",
        "log-level": "info",
        ipv6: out.ipv6,
        "unified-delay": out["unified-delay"],
        "tcp-concurrent": out["tcp-concurrent"],
        "find-process-mode": out["find-process-mode"],
        "geo-auto-update": out["geo-auto-update"],
        "keep-alive-idle": out["keep-alive-idle"],
        "keep-alive-interval": out["keep-alive-interval"],
        profile: out.profile,
        sniffer: out.sniffer,
        dns: out.dns,
        "proxy-providers": {
            All: providerAll
        },
        "proxy-groups": proxyGroups,
        "rule-providers": out["rule-providers"],
        rules: out.rules
    };
}

export function renderStaticYaml(target, config = buildStaticConfigObject(target)) {
    const lines = [
        `# 使用说明：将 proxy-providers.All.url 中的「${PLACEHOLDER_SUB_URL}」替换为真实订阅链接。`
    ];

    const inlineArraysForKeys = new Set(["proxies", "ports"]);
    const firstAppGroup = config["proxy-groups"].find(g => g["exclude-filter"]);
    const anchorState = {
        coreRegionsExcludeFilter: firstAppGroup ? firstAppGroup["exclude-filter"] : "",
        emitted: false
    };
    const sectionOrder = [
        ["mixed-port", "allow-lan", "mode", "log-level", "ipv6", "unified-delay", "tcp-concurrent", "find-process-mode", "geo-auto-update", "keep-alive-idle", "keep-alive-interval"],
        ["profile"],
        ["sniffer"],
        ["dns"],
        ["proxy-providers"],
        ["proxy-groups"],
        ["rule-providers"],
        ["rules"]
    ];

    for (let s = 0; s < sectionOrder.length; s++) {
        if (s > 0) lines.push("");
        for (const key of sectionOrder[s]) {
            if (config[key] === undefined) continue;
            writeKeyValue(key, config[key], 0, lines, { inlineArraysForKeys, anchorState });
        }
    }

    return `${lines.join("\n")}\n`;
}

function main() {
    const checkOnly = process.argv.includes("--check");
    let drifted = false;

    for (const target of YAML_TARGETS) {
        const rendered = renderStaticYaml(target);
        const outPath = path.join(ROOT, target.outputRel);

        if (checkOnly) {
            if (!fs.existsSync(outPath)) {
                console.error(`[build-yaml] 缺失产物文件：${target.outputRel}`);
                drifted = true;
                continue;
            }
            const current = fs.readFileSync(outPath, "utf8");
            if (current !== rendered) {
                console.error(`[build-yaml] 检测到产物漂移：${target.outputRel} 与 ${target.sourceRel} 不一致，请运行 node scripts/build-yaml.mjs 重新生成。`);
                drifted = true;
            } else {
                console.log(`[build-yaml] OK: ${target.outputRel} 与 ${target.sourceRel} 完全一致`);
            }
        } else {
            fs.mkdirSync(path.dirname(outPath), { recursive: true });
            fs.writeFileSync(outPath, rendered, "utf8");
            console.log(`[build-yaml] 已生成 ${target.outputRel} (${rendered.split("\n").length - 1} 行)`);
        }
    }

    if (drifted) {
        process.exit(1);
    }
}

const isDirectRun =
    process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
    main();
}
