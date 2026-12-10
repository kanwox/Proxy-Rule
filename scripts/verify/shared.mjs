import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const TEXT_FILES = [
    "README.md",
    "docs/client-capability-matrix.md",
    "Clash/README.md",
    "Clash/Clash_rule.js",
    "Concord/README.md",
    "Concord/Concord_rule.js",
    "Surge/README.md",
    "Surge/Surge.conf",
    "Surfboard/README.md",
    "Surfboard/Surfboard.conf",
    "Loon/README.md",
    "Loon/Loon.conf",
    "Shadowrocket/README.md",
    "Shadowrocket/Shadowrocket.conf",
    "QuantumultX/README.md",
    "QuantumultX/QuantumultX.conf",
    "Stash/README.md",
    "Stash/Stash.yaml",
    "Egern/README.md",
    "Egern/Egern.yaml",
    "scripts/verify.mjs",
    "scripts/verify/shared.mjs",
    "scripts/verify/static-configs.mjs",
    "scripts/verify/docs-and-workflows.mjs",
    "scripts/verify/clash-runtime.mjs",
    "scripts/verify/concord-runtime.mjs",
    "scripts/check-urls.mjs",
    ".github/dependabot.yml",
    ".github/workflows/verify.yml",
    ".github/workflows/check-urls.yml",
    ".gitattributes",
    "LICENSE"
];

const SYNOLOGY_DOMAINS = [
    "gofile.me",
    "quickconnect.to",
    "quickconnect.cn",
    "synology.com",
    "synology.cn",
    "synology.me",
    "synologydownload.com",
    "synologyupdate.com",
    "diskstation.me",
    "dscloud.biz",
    "dscloud.me",
    "dscloud.mobi",
    "dsmynas.com",
    "dsmynas.net",
    "dsmynas.org",
    "familyds.com",
    "familyds.net",
    "familyds.org",
    "i234.me",
    "myds.me"
];

const APPLE_TV_EXACT_DOMAINS = [
    "apple-tv-plus-press.apple.com",
    "hls-amt.itunes.apple.com",
    "hls.itunes.apple.com",
    "np-edge.itunes.apple.com",
    "play-edge.itunes.apple.com",
    "tv.applemusic.com",
    "uts-api.itunes.apple.com"
];

const APPLE_TV_SUFFIX_DOMAIN = "tv.apple.com";

const AWA_ADS_MRS_URL =
    "https://cdn.jsdmirror.com/gh/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-Clash.mrs";
const AWA_ADS_SURGE_LIST_URL =
    "https://cdn.jsdmirror.com/gh/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-Surge-RULE-SET.list";
const AWA_ADS_SURGE_DOMAIN_SET_URL =
    "https://cdn.jsdmirror.com/gh/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-Surge.list";
const AWA_ADS_QX_LIST_URL =
    "https://cdn.jsdmirror.com/gh/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-QuantumultX.list";
const LOYALSOLDIER_PROXY_URL =
    "https://cdn.jsdmirror.com/gh/Loyalsoldier/surge-rules@release/proxy.txt";
const LOYALSOLDIER_DIRECT_URL =
    "https://cdn.jsdmirror.com/gh/Loyalsoldier/surge-rules@release/direct.txt";
const AI_SURGE_LIST_URL =
    "https://cdn.jsdmirror.com/gh/KuGouGo/Rules@surge/domain/ai.list";
const AI_QX_LIST_URL =
    "https://cdn.jsdmirror.com/gh/KuGouGo/Rules@quanx/domain/ai.list";
const AI_EGERN_YAML_URL =
    "https://cdn.jsdmirror.com/gh/KuGouGo/Rules@egern/domain/ai.yaml";
const TIKTOK_MATRIX_BASE =
    "https://cdn.jsdmirror.com/gh/Centralmatrix3/Matrix-io@master/Ruleset";

const REPCZ_CORE_RULE_SETS = [
    "YouTube",
    "Twitter",
    "Telegram",
    "Spotify",
    "Github",
    "Steam",
    "PayPal",
    "Netflix",
    "Disney",
    "PrimeVideo",
    "HBO",
    "Google",
    "Apple",
    "Microsoft",
    "Proxy",
    "ChinaDomain"
];

const METACUBEX_CORE_RULE_SETS = [
    "private-domain",
    "synology-domain",
    "ads-domain",
    "spotify-domain",
    "youtube-domain",
    "twitter-domain",
    "tiktok-domain",
    "telegram-domain",
    "telegram-ip",
    "github-domain",
    "steam-domain",
    "paypal-domain",
    "ai-domain",
    "netflix-domain",
    "disney-domain",
    "primevideo-domain",
    "appletv-domain",
    "hbo-domain",
    "google-domain",
    "apple-domain",
    "microsoft-domain",
    "proxy-domain",
    "cn-domain",
    "cn-ip"
];

let passed = 0;
let failed = 0;

function check(name, fn) {
    try {
        fn();
        passed += 1;
        console.log(`PASS  ${name}`);
    } catch (err) {
        failed += 1;
        console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.stack || err.message : String(err)}`);
    }
}

function readRaw(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath));
}

function readUtf8(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function toJsRegex(clashRegex) {
    const caseInsensitive = clashRegex.startsWith("(?i)");
    const body = caseInsensitive ? clashRegex.slice(4) : clashRegex;
    return new RegExp(body, caseInsensitive ? "i" : "");
}

function extractLineMatch(content, regex, label) {
    const m = content.match(regex);
    assert.ok(m && m[1], `未找到 ${label}`);
    return m[1];
}

function sliceSection(content, startMarker, endMarker, label) {
    const startIdx = content.indexOf(startMarker);
    assert.notEqual(startIdx, -1, `${label}: 未找到起始标记 ${JSON.stringify(startMarker)}`);
    if (endMarker === null || endMarker === undefined) {
        return content.slice(startIdx);
    }
    const endIdx = content.indexOf(endMarker, startIdx + startMarker.length);
    assert.notEqual(endIdx, -1, `${label}: 未找到结束标记 ${JSON.stringify(endMarker)}`);
    return content.slice(startIdx, endIdx);
}

function splitTopLevelCsv(str) {
    const tokens = [];
    let cur = "";
    let inQuotes = false;
    let parenDepth = 0;
    for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (ch === '"' && str[i - 1] !== "\\") {
            inQuotes = !inQuotes;
            cur += ch;
        } else if (!inQuotes && ch === "(") {
            parenDepth += 1;
            cur += ch;
        } else if (!inQuotes && ch === ")" && parenDepth > 0) {
            parenDepth -= 1;
            cur += ch;
        } else if (!inQuotes && parenDepth === 0 && ch === ",") {
            const trimmed = cur.trim();
            if (trimmed) tokens.push(trimmed);
            cur = "";
        } else {
            cur += ch;
        }
    }
    const last = cur.trim();
    if (last) tokens.push(last);
    return tokens;
}

function assertNoPolicyGroupCycle(edgesMap, client) {
    const state = new Map(); // 0=unvisited, 1=visiting, 2=visited
    const stack = [];
    function dfs(node) {
        state.set(node, 1);
        stack.push(node);
        for (const next of edgesMap.get(node) || []) {
            if (!edgesMap.has(next)) continue;
            const st = state.get(next) || 0;
            if (st === 1) {
                const cycle = stack.slice(stack.indexOf(next)).concat(next);
                assert.fail(`${client} 策略组存在环引用: ${cycle.join(" -> ")}`);
            }
            if (st === 0) dfs(next);
        }
        stack.pop();
        state.set(node, 2);
    }
    for (const node of edgesMap.keys()) {
        if ((state.get(node) || 0) === 0) dfs(node);
    }
}


export function getSummary() {
    return { passed, failed };
}

const surge = readUtf8("Surge/Surge.conf");
const surfboard = readUtf8("Surfboard/Surfboard.conf");
const loon = readUtf8("Loon/Loon.conf");
const shadowrocket = readUtf8("Shadowrocket/Shadowrocket.conf");
const qx = readUtf8("QuantumultX/QuantumultX.conf");
const stash = readUtf8("Stash/Stash.yaml");
const egern = readUtf8("Egern/Egern.yaml");
const clashJs = readUtf8("Clash/Clash_rule.js");
const concordJs = readUtf8("Concord/Concord_rule.js");

const FLAG_COMMIT_SHA = "645795fc97c0e90b57fd2796653b79428e2a5cec";
const FLAG_ICON_BASE =
    `https://cdn.jsdmirror.com/gh/open-assets-hub/country-flag-collection@${FLAG_COMMIT_SHA}/circle/128`;
const QX_PARSER_SHA = "b4f19868d2968dac0abff22bd383c7f0ac7e6c2d";
const CORE_FLAG_CODES = ["hk", "jp", "sg", "tw", "us"];

function assertCirclePngFlags(content, client) {
    assert.ok(
        !content.includes("country-flag-collection@main"),
        `${client} 国旗图标应锁定 SHA ${FLAG_COMMIT_SHA}，不应使用漂移的 @main`
    );
    for (const code of CORE_FLAG_CODES) {
        assert.ok(
            content.includes(`${FLAG_ICON_BASE}/${code}.png`),
            `${client} 缺少锁定 SHA 的 ${code}.png 地区图标`
        );
        assert.ok(
            !content.includes(`Koolson/Qure@master/IconSet/Color/${code.toUpperCase()}.png`),
            `${client} 仍残留旧 Qure ${code.toUpperCase()}.png 地区图标`
        );
    }
    assert.ok(!content.includes("circle-flags"), `${client} 仍残留 circle-flags`);
}

function assertInlineSynologyAndAppleTV(ruleSection, client, style = "surge") {
    assert.ok(!ruleSection.includes("Synology.list") && !ruleSection.includes("Synology.yaml"), `${client} 不应引用外部 Synology 规则集`);
    assert.ok(!ruleSection.includes("AppleMedia.list") && !ruleSection.includes("AppleMedia.yaml"), `${client} 不应引用外部 AppleMedia 规则集`);

    if (style === "surge") {
        for (const d of SYNOLOGY_DOMAINS) {
            assert.ok(ruleSection.includes(`DOMAIN-SUFFIX,${d},DIRECT`), `${client} 缺少内联 Synology 域名: ${d}`);
        }
        for (const d of APPLE_TV_EXACT_DOMAINS) {
            assert.ok(ruleSection.includes(`DOMAIN,${d},TV`), `${client} 缺少内联 Apple TV+ 域名: ${d}`);
        }
        assert.ok(ruleSection.includes(`DOMAIN-SUFFIX,${APPLE_TV_SUFFIX_DOMAIN},TV`), `${client} 缺少内联 Apple TV+ 后缀: ${APPLE_TV_SUFFIX_DOMAIN}`);
    } else if (style === "qx") {
        for (const d of SYNOLOGY_DOMAINS) {
            assert.ok(ruleSection.includes(`host-suffix, ${d}, direct`), `${client} 缺少内联 Synology 域名: ${d}`);
        }
        for (const d of APPLE_TV_EXACT_DOMAINS) {
            assert.ok(ruleSection.includes(`host, ${d}, TV`), `${client} 缺少内联 Apple TV+ 域名: ${d}`);
        }
        assert.ok(ruleSection.includes(`host-suffix, ${APPLE_TV_SUFFIX_DOMAIN}, TV`), `${client} 缺少内联 Apple TV+ 后缀: ${APPLE_TV_SUFFIX_DOMAIN}`);
    } else if (style === "egern") {
        for (const d of SYNOLOGY_DOMAINS) {
            assert.match(
                ruleSection,
                new RegExp(`- domain_suffix:\\n\\s+match: ${d.replace(/\./g, "\\.")}\\n\\s+policy: DIRECT`),
                `${client} 缺少内联 Synology 域名: ${d}`
            );
        }
        for (const d of APPLE_TV_EXACT_DOMAINS) {
            assert.match(
                ruleSection,
                new RegExp(`- domain:\\n\\s+match: ${d.replace(/\./g, "\\.")}\\n\\s+policy: TV`),
                `${client} 缺少内联 Apple TV+ 域名: ${d}`
            );
        }
        assert.match(
            ruleSection,
            new RegExp(`- domain_suffix:\\n\\s+match: ${APPLE_TV_SUFFIX_DOMAIN.replace(/\./g, "\\.")}\\n\\s+policy: TV`),
            `${client} 缺少内联 Apple TV+ 后缀: ${APPLE_TV_SUFFIX_DOMAIN}`
        );
    }
}

function assertAIBeforeGithubSection(section, aiUrl, client) {
    const aiIdx = section.indexOf(aiUrl);
    const ghIdx = section.indexOf("Github.");
    assert.notEqual(aiIdx, -1, `${client} 缺少纯净 AI 规则集: ${aiUrl}`);
    assert.notEqual(ghIdx, -1, `${client} 缺少 Github 规则集`);
    assert.ok(aiIdx < ghIdx, `${client} AI 规则集应位于 Github 规则集之前（全 9 端统一 AI -> GitHub）`);
    assert.ok(!/Repcz\/Tool@X\/[^,\s"]+\/AI\./.test(section), `${client} 不应残留旧 Repcz AI 规则集`);
    assert.ok(!/Repcz\/Tool@X\/[^,\s"]+\/TikTok\./.test(section), `${client} 不应残留旧 Repcz TikTok 规则集`);
}

function assertRequiredRepczRuleSets(section, ext, client, skip = []) {
    const skipSet = new Set(skip);
    for (const name of REPCZ_CORE_RULE_SETS) {
        if (skipSet.has(name)) continue;
        assert.ok(
            section.includes(`/${name}.${ext}`),
            `${client} 缺少核心业务规则集: ${name}.${ext}`
        );
    }
}

function assertMetaCubeXRuleSets(providersSet, rulesList, client, extraRequired = []) {
    const referenced = new Set();
    for (const rule of rulesList) {
        const m = /\bRULE-SET,([^,]+),/.exec(rule);
        if (m) referenced.add(m[1].trim());
    }
    for (const name of [...METACUBEX_CORE_RULE_SETS, ...extraRequired]) {
        assert.ok(providersSet.has(name), `${client} 缺少核心 rule-provider: ${name}`);
        assert.ok(referenced.has(name), `${client} rules 未引用核心规则集: ${name}`);
    }
}

function assertAIBeforeGithub(rulesList, client) {
    const aiIdx = rulesList.findIndex(r => r.includes("RULE-SET,ai-domain,"));
    const ghIdx = rulesList.findIndex(r => r.includes("RULE-SET,github-domain,"));
    assert.notEqual(aiIdx, -1, `${client} 缺少 ai-domain 规则`);
    assert.notEqual(ghIdx, -1, `${client} 缺少 github-domain 规则`);
    assert.ok(aiIdx < ghIdx, `${client} ai-domain 应保持位于 github-domain 之前`);
}


// 通用：校验脚本输出（Clash / Concord）全部规则、规则集、策略组、DNS 策略引用完整性
function assertScriptCrossReferences(out, label, extraBuiltins = []) {
    const providers = new Set(Object.keys(out["rule-providers"] || {}));
    const groups = new Set((out["proxy-groups"] || []).map(g => g.name));
    const proxies = new Set((out.proxies || []).map(p => p.name));
    const builtins = new Set([
        "DIRECT", "REJECT", "REJECT-DROP", "PASS", "PASS-RULE", "COMPATIBLE", "GLOBAL",
        ...extraBuiltins
    ]);

    const groupEdges = new Map([...groups].map(g => [g, []]));
    for (const g of out["proxy-groups"]) {
        assert.ok(Array.isArray(g.proxies) && g.proxies.length > 0, `${label} 组 ${g.name} 不应为空`);
        for (const member of g.proxies) {
            assert.ok(
                proxies.has(member) || groups.has(member) || builtins.has(member),
                `${label} 组 ${g.name} 引用了不存在成员: ${member}`
            );
            if (groups.has(member)) groupEdges.get(g.name).push(member);
        }
    }
    assertNoPolicyGroupCycle(groupEdges, label);
    assertMetaCubeXRuleSets(providers, out.rules, label, ["private-ip"]);
    assertAIBeforeGithub(out.rules, label);
    assert.ok(out.rules.includes("AND,((DST-PORT,123),(NETWORK,udp)),DIRECT"), `${label} 缺少 NTP 直连规则`);

    const matches = out.rules.filter(r => r.startsWith("MATCH,"));
    assert.equal(matches.length, 1, `${label} MATCH 必须唯一`);
    assert.equal(out.rules[out.rules.length - 1], matches[0], `${label} MATCH 必须在最后`);

    for (const rule of out.rules) {
        const parts = rule.split(",");
        const rsIdx = parts.indexOf("RULE-SET");
        if (rsIdx !== -1) {
            const rsName = parts[rsIdx + 1];
            assert.ok(providers.has(rsName), `${label} rules 规则集缺失: ${rsName}`);
        }
        const tail = parts.filter(part => part !== "no-resolve" && part !== "src");
        const target = tail[tail.length - 1];
        assert.ok(groups.has(target) || builtins.has(target), `${label} 规则目标缺失: ${target} (${rule})`);
    }

    for (const item of out.dns["fake-ip-filter"] || []) {
        const legacy = /^rule-set:(.+)$/i.exec(item);
        if (legacy) {
            assert.ok(providers.has(legacy[1].trim()), `${label} fake-ip-filter 规则集缺失: ${item}`);
        }
        const ruleMatch = /^RULE-SET,([^,]+),(real-ip|fake-ip)$/i.exec(item);
        if (ruleMatch) {
            assert.ok(providers.has(ruleMatch[1].trim()), `${label} fake-ip-filter 规则集缺失: ${item}`);
        }
    }

    for (const field of ["nameserver-policy", "proxy-server-nameserver-policy"]) {
        const policy = out.dns[field];
        if (!policy) continue;
        for (const key of Object.keys(policy)) {
            const m = /^rule-set:(.+)$/i.exec(key);
            if (m) {
                for (const rsName of m[1].split(",").map(s => s.trim()).filter(Boolean)) {
                    assert.ok(providers.has(rsName), `${label} ${field} 引用缺失规则集: ${rsName}`);
                }
            }
        }
    }
}

// 通用：23 地区边界与两轮互斥匹配正反回归用例
function assertRegionFixtures(runMainWithMinOne, label, expectedRegionType) {
    const out = runMainWithMinOne({
        proxies: [
            // 易误判反例
            { name: "HK 4th", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Rio de Janeiro", type: "ss", server: "1.1.1.2", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Relay in HK", type: "ss", server: "1.1.1.3", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Relay IN HK", type: "ss", server: "1.1.1.14", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Node ID 01", type: "ss", server: "1.1.1.4", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "My HK", type: "ss", server: "1.1.1.5", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "US-CA", type: "ss", server: "1.1.1.6", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "洛杉矶-CA-01", type: "ss", server: "1.1.1.15", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "加州-CA-01", type: "ss", server: "1.1.1.16", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "SFO-CA-01", type: "ss", server: "1.1.1.17", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "HK-TR01", type: "ss", server: "1.1.1.7", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "HONG KONG TR01", type: "ss", server: "1.1.1.18", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Switzerland TR01", type: "ss", server: "1.1.1.19", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "AEAD 01", type: "ss", server: "1.1.1.20", port: 443, cipher: "aes-128-gcm", password: "p" },
            // 对应正例
            { name: "TH 01", type: "ss", server: "1.1.2.1", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "DE 01", type: "ss", server: "1.1.2.2", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "IN 01", type: "ss", server: "1.1.2.3", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "ID 01", type: "ss", server: "1.1.2.4", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "MY 01", type: "ss", server: "1.1.2.5", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "CA 01", type: "ss", server: "1.1.2.6", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "TR 01 | 禁止PT", type: "ss", server: "1.1.2.7", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "TÜRKİYE 02", type: "ss", server: "1.1.2.8", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "İstanbul 03", type: "ss", server: "1.1.2.9", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "AE01", type: "ss", server: "1.1.2.10", port: 443, cipher: "aes-128-gcm", password: "p" }
        ]
    });

    const byRegion = new Map(
        out["proxy-groups"]
            .filter(g => g.type === expectedRegionType)
            .map(g => [g.name, g.proxies])
    );

    assert.deepEqual(byRegion.get("TH"), ["TH 01"], `${label}: HK 4th 不应误归 TH`);
    assert.deepEqual(byRegion.get("DE"), ["DE 01"], `${label}: Rio de Janeiro 不应误归 DE`);
    assert.deepEqual(byRegion.get("BR"), ["Rio de Janeiro"], `${label}: Rio de Janeiro 应归 BR`);
    assert.deepEqual(byRegion.get("IN"), ["IN 01"], `${label}: Relay in/IN HK 不应误归 IN`);
    assert.deepEqual(byRegion.get("ID"), ["ID 01"], `${label}: Node ID 01 不应误归 ID`);
    assert.deepEqual(byRegion.get("MY"), ["MY 01"], `${label}: My HK 不应误归 MY`);
    assert.deepEqual(byRegion.get("CA"), ["CA 01"], `${label}: US-CA / 洛杉矶-CA-01 / 加州-CA-01 / SFO-CA-01 不应误归 CA`);
    assert.deepEqual(
        byRegion.get("TR"),
        ["TR 01 | 禁止PT", "TÜRKİYE 02", "İstanbul 03"],
        `${label}: HK-TR01 / HONG KONG TR01 / Switzerland TR01 不应误归 TR，土耳其带点 İ 与 禁止PT 应准确命中 TR`
    );
    assert.deepEqual(byRegion.get("AE"), ["AE01"], `${label}: AE01 应归 AE，AEAD 01 不应误归 AE`);
    assert.deepEqual(
        byRegion.get("US"),
        ["SFO-CA-01", "US-CA", "加州-CA-01", "洛杉矶-CA-01"],
        `${label}: 美国加州节点应全部归 US`
    );
    assert.deepEqual(
        byRegion.get("HK"),
        ["HK 4th", "HK-TR01", "HONG KONG TR01", "My HK", "Relay IN HK", "Relay in HK"],
        `${label}: HK 组应包含全部 HK 节点`
    );
}


export {
    TEXT_FILES,
    SYNOLOGY_DOMAINS,
    APPLE_TV_EXACT_DOMAINS,
    APPLE_TV_SUFFIX_DOMAIN,
    AWA_ADS_MRS_URL,
    AWA_ADS_SURGE_LIST_URL,
    AWA_ADS_SURGE_DOMAIN_SET_URL,
    AWA_ADS_QX_LIST_URL,
    LOYALSOLDIER_PROXY_URL,
    LOYALSOLDIER_DIRECT_URL,
    AI_SURGE_LIST_URL,
    AI_QX_LIST_URL,
    AI_EGERN_YAML_URL,
    TIKTOK_MATRIX_BASE,
    REPCZ_CORE_RULE_SETS,
    METACUBEX_CORE_RULE_SETS,
    FLAG_COMMIT_SHA,
    FLAG_ICON_BASE,
    QX_PARSER_SHA,
    CORE_FLAG_CODES,
    check,
    readRaw,
    readUtf8,
    toJsRegex,
    extractLineMatch,
    sliceSection,
    splitTopLevelCsv,
    assertNoPolicyGroupCycle,
    surge,
    surfboard,
    loon,
    shadowrocket,
    qx,
    stash,
    egern,
    clashJs,
    concordJs,
    assertCirclePngFlags,
    assertInlineSynologyAndAppleTV,
    assertAIBeforeGithubSection,
    assertRequiredRepczRuleSets,
    assertMetaCubeXRuleSets,
    assertAIBeforeGithub,
    assertScriptCrossReferences,
    assertRegionFixtures
};
