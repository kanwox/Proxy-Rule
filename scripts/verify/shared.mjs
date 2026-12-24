import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const SELF_RULES_BASE = "https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules";
const MRS_DOMAIN_BASE = `${SELF_RULES_BASE}/mrs/domain`;
const MRS_IP_BASE = `${SELF_RULES_BASE}/mrs/ip`;
const SURGE_RULES_BASE = `${SELF_RULES_BASE}/surge`;
const DOMAIN_SET_BASE = `${SELF_RULES_BASE}/domain-set`;
const QX_RULES_BASE = `${SELF_RULES_BASE}/quantumult-x`;
const EGERN_RULES_BASE = `${SELF_RULES_BASE}/egern`;
const ADS_MRS_URL = `${MRS_DOMAIN_BASE}/ads.mrs`;

const LEGACY_THIRD_PARTY_RULE_SOURCES = [
    "Repcz/Tool",
    "KuGouGo/Rules",
    "Centralmatrix3/Matrix-io",
    "Loyalsoldier/surge-rules",
    "Loyalsoldier/geoip",
    "TG-Twilight/AWAvenue-Ads-Rule",
    "MetaCubeX/meta-rules-dat",
    "Country-only-cn-private.mmdb"
];

const CLIENT_ORDERED_RULE_SETS = [
    { id: "ads", type: "domain", policy: "REJECT", qxPolicy: "reject" },
    { id: "synology", type: "domain", policy: "DIRECT", qxPolicy: "direct" },
    { id: "games-download-cn", type: "domain", policy: "DIRECT", qxPolicy: "direct" },
    { id: "apple-cn", type: "domain", policy: "DIRECT", qxPolicy: "direct" },
    { id: "microsoft-cn", type: "domain", policy: "DIRECT", qxPolicy: "direct" },
    { id: "youtube", type: "domain", policy: "YouTube", qxPolicy: "YouTube" },
    { id: "twitter", type: "domain", policy: "X", qxPolicy: "X" },
    { id: "tiktok", type: "domain", policy: "TikTok", qxPolicy: "TikTok" },
    { id: "telegram", type: "domain", policy: "Telegram", qxPolicy: "Telegram" },
    { id: "telegram-ip", type: "ip", policy: "Telegram", qxPolicy: "Telegram" },
    { id: "spotify", type: "domain", policy: "Spotify", qxPolicy: "Spotify" },
    { id: "ai", type: "domain", policy: "AI", qxPolicy: "AI" },
    { id: "github", type: "domain", policy: "GitHub", qxPolicy: "GitHub" },
    { id: "steam", type: "domain", policy: "Steam", qxPolicy: "Steam" },
    { id: "paypal", type: "domain", policy: "PayPal", qxPolicy: "PayPal" },
    { id: "tv", type: "domain", policy: "TV", qxPolicy: "TV" },
    { id: "google", type: "domain", policy: "Google", qxPolicy: "Google" },
    { id: "apple", type: "domain", policy: "Apple", qxPolicy: "Apple" },
    { id: "microsoft", type: "domain", policy: "Microsoft", qxPolicy: "Microsoft" },
    { id: "proxy", type: "domain", policy: "代理", qxPolicy: "代理" },
    { id: "cn", type: "domain", policy: "DIRECT", qxPolicy: "direct" },
    { id: "cn-ip", type: "ip", policy: "DIRECT", qxPolicy: "direct" }
];

const MRS_CORE_RULE_SETS = [
    "private-domain",
    "synology-domain",
    "games-download-cn-domain",
    "apple-cn-domain",
    "microsoft-cn-domain",
    "ads-domain",
    "youtube-domain",
    "twitter-domain",
    "tiktok-domain",
    "telegram-domain",
    "telegram-ip",
    "spotify-domain",
    "ai-domain",
    "github-domain",
    "steam-domain",
    "paypal-domain",
    "tv-domain",
    "google-domain",
    "apple-domain",
    "microsoft-domain",
    "proxy-domain",
    "cn-domain",
    "cn-ip",
    "private-ip"
];

const LEGACY_SPLIT_TV_PROVIDERS = [
    "netflix-domain",
    "disney-domain",
    "primevideo-domain",
    "appletv-domain",
    "hbo-domain"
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

async function checkAsync(name, fn) {
    try {
        await fn();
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

const surge = readUtf8("clients/Surge/Surge.conf");
const surfboard = readUtf8("clients/Surfboard/Surfboard.conf");
const loon = readUtf8("clients/Loon/Loon.conf");
const shadowrocket = readUtf8("clients/Shadowrocket/Shadowrocket.conf");
const qx = readUtf8("clients/QuantumultX/QuantumultX.conf");
const stash = readUtf8("clients/Stash/Stash.yaml");
const egern = readUtf8("clients/Egern/Egern.yaml");
const clashJs = readUtf8("clients/Clash/ClashRule.js");
const concordJs = readUtf8("clients/Concord/ConcordRule.js");

const FLAG_COMMIT_SHA = "645795fc97c0e90b57fd2796653b79428e2a5cec";
const FLAG_ICON_BASE =
    `https://cdn.jsdmirror.com/gh/open-assets-hub/country-flag-collection@${FLAG_COMMIT_SHA}/circle/128`;
const QURE_ICON_SHA = "4ec0bc969be9b0c12356f483a069cf02f9806c23";
const QURE_ICON_BASE =
    `https://cdn.jsdmirror.com/gh/Koolson/Qure@${QURE_ICON_SHA}/IconSet/Color`;
const QX_PARSER_SHA = "a1b1abb361b2f8b809cbba9da46e4cffccb0e27a";
const BUSINESS_GROUP_ORDER = [
    "AI", "Apple", "GitHub", "Google", "Microsoft", "PayPal",
    "Spotify", "Steam", "Telegram", "TikTok", "TV", "X", "YouTube"
];
const CORE_FLAG_CODES = ["hk", "jp", "sg", "tw", "us"];
const CORE_REGION_NAMES = { HK: "香港", JP: "日本", SG: "新加坡", TW: "台湾", US: "美国" };
const REGION_ORDER = [
    "香港", "日本", "新加坡", "台湾", "美国",
    "韩国", "英国", "德国", "荷兰", "法国", "加拿大", "澳大利亚",
    "马来西亚", "泰国", "越南", "菲律宾", "印度尼西亚", "印度",
    "土耳其", "阿联酋", "巴西", "阿根廷", "孟加拉"
];
const REGION_ICON_CODES = {
    香港: "hk", 日本: "jp", 新加坡: "sg", 台湾: "tw", 美国: "us",
    韩国: "kr", 英国: "gb", 德国: "de", 荷兰: "nl", 法国: "fr", 加拿大: "ca", 澳大利亚: "au",
    马来西亚: "my", 泰国: "th", 越南: "vn", 菲律宾: "ph", 印度尼西亚: "id", 印度: "in",
    土耳其: "tr", 阿联酋: "ae", 巴西: "br", 阿根廷: "ar", 孟加拉: "bd"
};

function assertCirclePngFlags(content, client) {
    assert.ok(
        !content.includes("country-flag-collection@main"),
        `${client} 国旗图标应锁定 SHA ${FLAG_COMMIT_SHA}，不应使用漂移的 @main`
    );
    assert.ok(
        !content.includes("Koolson/Qure@master"),
        `${client} Qure 图标应锁定 SHA ${QURE_ICON_SHA}，不应使用漂移的 @master`
    );
    for (const m of content.matchAll(/Koolson\/Qure@([^/\s"'`]+)/g)) {
        assert.equal(
            m[1],
            QURE_ICON_SHA,
            `${client} Qure 图标引用未锁定 SHA ${QURE_ICON_SHA}: Koolson/Qure@${m[1]}`
        );
    }
    for (const code of CORE_FLAG_CODES) {
        assert.ok(
            content.includes(`${FLAG_ICON_BASE}/${code}.png`),
            `${client} 缺少锁定 SHA 的 ${code}.png 地区图标`
        );
        assert.ok(
            !content.includes(`${QURE_ICON_BASE}/${code.toUpperCase()}.png`),
            `${client} 地区图标不应使用 Qure ${code.toUpperCase()}.png`
        );
    }
    assert.ok(!content.includes("circle-flags"), `${client} 不应引用 circle-flags`);
}

function assertNoLegacyThirdPartySources(content, client) {
    for (const needle of LEGACY_THIRD_PARTY_RULE_SOURCES) {
        assert.ok(
            !content.includes(needle),
            `${client} 禁止引用外部规则源或 MMDB: ${needle}`
        );
    }
}

function assertNoInlineSynologyOrAppleTV(ruleSection, client) {
    for (const domain of [
        "quickconnect.to",
        "synology.com",
        "diskstation.me",
        "tv.apple.com",
        "apple-tv-plus-press.apple.com",
        "tv.applemusic.com"
    ]) {
        assert.ok(
            !ruleSection.includes(domain),
            `${client} 不应内联 Synology / Apple TV+ 域名（应使用 synology / tv 规则集）: ${domain}`
        );
    }
}

function assertOrderedRuleNeedles(section, entries, client) {
    let prevIdx = -1;
    let prevLabel = "";
    for (const { label, needle } of entries) {
        const idx = section.indexOf(needle);
        assert.notEqual(idx, -1, `${client} 缺少规则条目 ${label}: ${needle}`);
        assert.ok(
            idx > prevIdx,
            `${client} 规则顺序错误: ${label} 应位于 ${prevLabel} 之后`
        );
        prevIdx = idx;
        prevLabel = label;
    }
}

function assertMrsRuleSets(providersSet, rulesList, client) {
    const referenced = new Set();
    for (const rule of rulesList) {
        for (const m of rule.matchAll(/\bRULE-SET,([^,)]+)/g)) {
            referenced.add(m[1].trim());
        }
    }
    for (const name of MRS_CORE_RULE_SETS) {
        assert.ok(providersSet.has(name), `${client} 缺少核心 rule-provider: ${name}`);
        assert.ok(referenced.has(name), `${client} rules 未引用核心规则集: ${name}`);
    }
    for (const unexpectedName of [...LEGACY_SPLIT_TV_PROVIDERS, "lan-cidr"]) {
        assert.ok(!providersSet.has(unexpectedName), `${client} 不应定义非预期 rule-provider: ${unexpectedName}`);
        assert.ok(!referenced.has(unexpectedName), `${client} rules 不应引用非预期规则集: ${unexpectedName}`);
    }
}

function assertAIBeforeGithub(rulesList, client) {
    const aiIdx = rulesList.findIndex(r => r.includes("RULE-SET,ai-domain,"));
    const ghIdx = rulesList.findIndex(r => r.includes("RULE-SET,github-domain,"));
    assert.notEqual(aiIdx, -1, `${client} 缺少 ai-domain 规则`);
    assert.notEqual(ghIdx, -1, `${client} 缺少 github-domain 规则`);
    assert.ok(aiIdx < ghIdx, `${client} ai-domain 应位于 github-domain 之前`);
}

const EXPECTED_SNIFFER_SKIP_DST_ADDRESS = [
    "127.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "224.0.0.0/4",
    "::1/128",
    "fe80::/10",
    "ff00::/8"
];

function assertSnifferSkipDstAddress(sniffer, label) {
    const skipDst = sniffer?.["skip-dst-address"];
    assert.ok(Array.isArray(skipDst), `${label} sniffer.skip-dst-address 应为数组`);
    assert.equal(
        skipDst.length,
        EXPECTED_SNIFFER_SKIP_DST_ADDRESS.length,
        `${label} sniffer.skip-dst-address 应包含 ${EXPECTED_SNIFFER_SKIP_DST_ADDRESS.length} 个回环/私网段（实际 ${skipDst.length}）`
    );
    const skipSet = new Set(skipDst);
    assert.equal(skipSet.size, skipDst.length, `${label} sniffer.skip-dst-address 不应包含重复项`);
    for (const cidr of EXPECTED_SNIFFER_SKIP_DST_ADDRESS) {
        assert.ok(skipSet.has(cidr), `${label} sniffer.skip-dst-address 缺少 ${cidr}`);
    }
    for (const forbidden of [
        "198.18.0.0/15",
        "198.18.0.1/16",
        "198.18.0.0/16",
        "fc00::/7",
        "fd00::/8",
        "fdfe:dcba:9876::/64"
    ]) {
        assert.ok(
            !skipSet.has(forbidden),
            `${label} sniffer.skip-dst-address 不应包含与 fake-ip 重叠的网段: ${forbidden}`
        );
    }
    assert.ok(
        !skipDst.some(entry => /^rule-set:/i.test(String(entry))),
        `${label} sniffer.skip-dst-address 不应引用包含 fake-ip 网段的 rule-set`
    );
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
    assertSnifferSkipDstAddress(out.sniffer, label);
    assertMrsRuleSets(providers, out.rules, label);
    assertAIBeforeGithub(out.rules, label);
    assert.ok(out.rules.includes("RULE-SET,tv-domain,TV"), `${label} 缺少 tv-domain 聚合规则`);
    assert.ok(out.rules.includes("AND,((DST-PORT,123),(NETWORK,udp)),DIRECT"), `${label} 缺少 NTP 直连规则`);

    for (const [cnRule, mainRule] of [
        ["RULE-SET,games-download-cn-domain,DIRECT", "RULE-SET,steam-domain,Steam"],
        ["RULE-SET,apple-cn-domain,DIRECT", "RULE-SET,apple-domain,Apple"],
        ["RULE-SET,microsoft-cn-domain,DIRECT", "RULE-SET,microsoft-domain,Microsoft"]
    ]) {
        const cnIdx = out.rules.indexOf(cnRule);
        const mainIdx = out.rules.indexOf(mainRule);
        assert.ok(cnIdx !== -1 && mainIdx !== -1 && cnIdx < mainIdx, `${label} ${cnRule} 须位于 ${mainRule} 之前`);
    }

    for (const name of MRS_CORE_RULE_SETS) {
        const provider = out["rule-providers"][name];
        const expectedDir = provider.behavior === "ipcidr" ? MRS_IP_BASE : MRS_DOMAIN_BASE;
        assert.ok(
            provider.url.startsWith(`${expectedDir}/`) && provider.url.endsWith(".mrs"),
            `${label} provider ${name} 应指向本仓 ${expectedDir}/*.mrs（实际 ${provider.url}）`
        );
    }
    assert.equal(out["rule-providers"]["ads-domain"].interval, 86400, `${label} ads-domain 更新间隔应为 86400`);

    const matches = out.rules.filter(r => r.startsWith("MATCH,"));
    assert.equal(matches.length, 1, `${label} MATCH 必须唯一`);
    assert.equal(out.rules[out.rules.length - 2], matches[0], `${label} MATCH 必须位于倒数第二位`);
    assert.equal(
        out.rules[out.rules.length - 1],
        "NETWORK,UDP,REJECT",
        `${label} MATCH 后必须紧跟 NETWORK,UDP,REJECT 封堵非 UDP 节点漏流`
    );

    for (const rule of out.rules) {
        for (const m of rule.matchAll(/\bRULE-SET,([^,)]+)/g)) {
            const rsName = m[1].trim();
            assert.ok(providers.has(rsName), `${label} rules 规则集缺失: ${rsName} (${rule})`);
        }
        const parts = rule.split(",");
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

    // 通用 DNS 不变量校验：防自指监听端口、防节点解析污染、保 nameserver-policy 5 段隔离序、禁非法 #target
    const listenText = String(out.dns.listen || "").trim();
    const listenPortMatch = /:(\d+)$/.exec(listenText);
    const listenPort = listenPortMatch ? Number(listenPortMatch[1]) : null;
    const isLoopbackSelfListen = entry => {
        if (!listenPort) return false;
        const base = String(entry).split("#")[0].trim();
        let rest = base;
        const idx = base.indexOf("://");
        if (idx !== -1) {
            const scheme = base.slice(0, idx).toLowerCase();
            if (scheme !== "udp" && scheme !== "tcp") return false;
            rest = base.slice(idx + 3);
        }
        rest = rest.replace(/\/+$/, "").trim();
        const m = /^(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0|\[::\]):(\d+)$/i.exec(rest);
        return Boolean(m && Number(m[2]) === listenPort);
    };

    const allDnsLists = [
        ["nameserver", out.dns.nameserver || []],
        ["proxy-server-nameserver", out.dns["proxy-server-nameserver"] || []],
        ["default-nameserver", out.dns["default-nameserver"] || []],
        ["direct-nameserver", out.dns["direct-nameserver"] || []]
    ];
    for (const field of ["nameserver-policy", "proxy-server-nameserver-policy"]) {
        const policy = out.dns[field];
        if (!policy) continue;
        for (const [k, servers] of Object.entries(policy)) {
            allDnsLists.push([`${field}[${k}]`, Array.isArray(servers) ? servers : [servers]]);
        }
    }
    for (const [where, servers] of allDnsLists) {
        for (const s of servers) {
            assert.ok(
                !isLoopbackSelfListen(s),
                `${label} ${where} 不得指向最终 dns.listen (${listenText}): ${s}`
            );
        }
    }

    const psn = out.dns["proxy-server-nameserver"];
    assert.ok(Array.isArray(psn) && psn.length > 0, `${label} proxy-server-nameserver 不可为空`);
    for (const s of psn) {
        const str = String(s).trim();
        assert.ok(!/^rcode:\/\//i.test(str), `${label} proxy-server-nameserver 不得包含 rcode://: ${str}`);
        const hash = str.indexOf("#");
        if (hash !== -1) {
            for (const seg of str.slice(hash + 1).split("&").map(p => p.trim()).filter(Boolean)) {
                const decoded = (() => {
                    try {
                        return decodeURIComponent(seg);
                    } catch {
                        return seg;
                    }
                })();
                if (decoded.includes("=")) continue;
                assert.ok(
                    !groups.has(decoded) &&
                        !proxies.has(decoded) &&
                        !builtins.has(decoded) &&
                        decoded.toLowerCase() !== "respect-rules" &&
                        decoded !== "RULES",
                    `${label} proxy-server-nameserver 不得包含代理/策略组/路由引用: ${str}`
                );
            }
        }
    }

    const forbiddenDnsTargets = new Set(["PASS", "PASS-RULE", ...(label === "Concord" ? ["GLOBAL"] : [])]);
    const checkDnsTargets = (where, servers) => {
        for (const s of servers) {
            const str = String(s).trim();
            const hash = str.indexOf("#");
            if (hash === -1) continue;
            for (const seg of str.slice(hash + 1).split("&").map(p => p.trim()).filter(Boolean)) {
                const decoded = (() => {
                    try {
                        return decodeURIComponent(seg);
                    } catch {
                        return seg;
                    }
                })();
                if (decoded.includes("=")) continue;
                assert.ok(
                    !forbiddenDnsTargets.has(decoded) && !decoded.startsWith("REJECT"),
                    `${label} ${where} 不得包含非法 DNS #target (${decoded}): ${str}`
                );
            }
        }
    };
    checkDnsTargets("nameserver", out.dns.nameserver || []);
    for (const [k, servers] of Object.entries(out.dns["nameserver-policy"] || {})) {
        checkDnsTargets(`nameserver-policy[${k}]`, Array.isArray(servers) ? servers : [servers]);
    }

    const nspKeys = Object.keys(out.dns["nameserver-policy"] || {});
    assert.equal(nspKeys[0], "rule-set:ads-domain", `${label} nameserver-policy 首位必须为 rule-set:ads-domain`);
    assert.equal(nspKeys[nspKeys.length - 1], "rule-set:cn-domain", `${label} nameserver-policy 末位必须为 rule-set:cn-domain`);
    const privIdx = nspKeys.indexOf("rule-set:private-domain");
    assert.ok(privIdx > 0, `${label} nameserver-policy 应包含 rule-set:private-domain 隔离段`);
    const builtinInvariantKeys = new Set([
        "+.home",
        "captive.apple.com",
        "+.msftconnecttest.com",
        "+.msftncsi.com",
        "lancache.steamcontent.com",
        "+.3gppnetwork.org",
        "+.ntp.org",
        "time.windows.com",
        "time.apple.com",
        "time.asia.apple.com",
        "time.android.com",
        "time.nist.gov",
        "ntp.aliyun.com",
        "ntp.tencent.com",
        "ntp.ntsc.ac.cn"
    ]);
    for (const key of builtinInvariantKeys) {
        const idx = nspKeys.indexOf(key);
        assert.ok(idx > 0 && idx < privIdx, `${label} nameserver-policy 内置强不变量键 ${key} 须位于 ads-domain 与 private-domain 之间`);
    }
    for (let i = 1; i < privIdx; i++) {
        assert.ok(
            builtinInvariantKeys.has(nspKeys[i]),
            `${label} nameserver-policy 订阅键 ${nspKeys[i]} 不得排在 rule-set:private-domain 之前`
        );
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

    assert.deepEqual(byRegion.get("泰国"), ["TH 01"], `${label}: HK 4th 不应误归 泰国`);
    assert.deepEqual(byRegion.get("德国"), ["DE 01"], `${label}: Rio de Janeiro 不应误归 德国`);
    assert.deepEqual(byRegion.get("巴西"), ["Rio de Janeiro"], `${label}: Rio de Janeiro 应归 巴西`);
    assert.deepEqual(byRegion.get("印度"), ["IN 01"], `${label}: Relay in/IN HK 不应误归 印度`);
    assert.deepEqual(byRegion.get("印度尼西亚"), ["ID 01"], `${label}: Node ID 01 不应误归 印度尼西亚`);
    assert.deepEqual(byRegion.get("马来西亚"), ["MY 01"], `${label}: My HK 不应误归 马来西亚`);
    assert.deepEqual(byRegion.get("加拿大"), ["CA 01"], `${label}: US-CA / 洛杉矶-CA-01 / 加州-CA-01 / SFO-CA-01 不应误归 加拿大`);
    assert.deepEqual(
        byRegion.get("土耳其"),
        ["TR 01 | 禁止PT", "TÜRKİYE 02", "İstanbul 03"],
        `${label}: HK-TR01 / HONG KONG TR01 / Switzerland TR01 不应误归 土耳其，土耳其带点 İ 与 禁止PT 应准确命中 土耳其`
    );
    assert.deepEqual(byRegion.get("阿联酋"), ["AE01"], `${label}: AE01 应归 阿联酋，AEAD 01 不应误归 阿联酋`);
    assert.deepEqual(
        byRegion.get("美国"),
        ["SFO-CA-01", "US-CA", "加州-CA-01", "洛杉矶-CA-01"],
        `${label}: 美国加州节点应全部归 美国`
    );
    assert.deepEqual(
        byRegion.get("香港"),
        ["HK 4th", "HK-TR01", "HONG KONG TR01", "My HK", "Relay IN HK", "Relay in HK"],
        `${label}: 香港 组应包含全部香港节点`
    );
}

export {
    SELF_RULES_BASE,
    MRS_DOMAIN_BASE,
    MRS_IP_BASE,
    SURGE_RULES_BASE,
    DOMAIN_SET_BASE,
    QX_RULES_BASE,
    EGERN_RULES_BASE,
    ADS_MRS_URL,
    LEGACY_THIRD_PARTY_RULE_SOURCES,
    CLIENT_ORDERED_RULE_SETS,
    MRS_CORE_RULE_SETS,
    LEGACY_SPLIT_TV_PROVIDERS,
    EXPECTED_SNIFFER_SKIP_DST_ADDRESS,
    FLAG_COMMIT_SHA,
    FLAG_ICON_BASE,
    QURE_ICON_SHA,
    QURE_ICON_BASE,
    QX_PARSER_SHA,
    BUSINESS_GROUP_ORDER,
    CORE_FLAG_CODES,
    CORE_REGION_NAMES,
    REGION_ORDER,
    REGION_ICON_CODES,
    check,
    checkAsync,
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
    assertNoLegacyThirdPartySources,
    assertNoInlineSynologyOrAppleTV,
    assertOrderedRuleNeedles,
    assertMrsRuleSets,
    assertAIBeforeGithub,
    assertSnifferSkipDstAddress,
    assertScriptCrossReferences,
    assertRegionFixtures
};
