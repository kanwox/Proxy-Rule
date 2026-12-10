#!/usr/bin/env node
/**
 * 仓库配置静态检查与 Clash / Concord 脚本运行时回归验证脚本（零外部依赖）。
 * 用法：node scripts/verify.mjs
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");

const TEXT_FILES = [
    "README.md",
    "AGENTS.md",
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

// 1. 编码、换行符与末尾换行检查（严格 UTF-8 解码 + 无 BOM + LF + EOF LF）
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

check("encoding-and-lf: 全部文件为严格 UTF-8 无 BOM、LF 换行且末尾含换行符", () => {
    const textFileSet = new Set(TEXT_FILES);
    if (fs.existsSync(path.join(ROOT, ".git"))) {
        try {
            const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
                .split(/\r?\n/)
                .map(s => s.trim())
                .filter(Boolean);
            for (const f of tracked) {
                assert.ok(textFileSet.has(f), `git 跟踪文件未纳入 TEXT_FILES 校验清单: ${f}`);
            }
        } catch {
            // 非 git 归档目录或无 git 命令时回退到静态 TEXT_FILES 清单
        }
    }
    for (const rel of TEXT_FILES) {
        const buf = readRaw(rel);
        assert.ok(
            !(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf),
            `${rel} 包含 UTF-8 BOM`
        );
        try {
            utf8Decoder.decode(buf);
        } catch (err) {
            assert.fail(`${rel} 包含非法 UTF-8 字节序列: ${err instanceof Error ? err.message : String(err)}`);
        }
        const crlfIdx = buf.indexOf(Buffer.from("\r\n"));
        assert.equal(crlfIdx, -1, `${rel} 包含 CRLF（首个偏移 ${crlfIdx}）`);
        assert.ok(buf.length > 0 && buf[buf.length - 1] === 0x0a, `${rel} 缺少末尾 LF 换行符`);
    }
});

// 2. 各端配置文件关键语法与回归检查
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

check("surge: DoH3+DoH、Surge 6 #!REQUIREMENT QUIC、category、单标签主机名、Portal [Host]、纯净 AI/TikTok 与图标", () => {
    assert.match(surge, /^FINAL,兜底,dns-failed$/m);
    assert.match(surge, /^proxy-test-url = http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(
        surge,
        /^encrypted-dns-server = h3:\/\/223\.5\.5\.5\/dns-query, https:\/\/223\.5\.5\.5\/dns-query, https:\/\/1\.12\.12\.12\/dns-query$/m
    );
    assert.match(surge, /^ipv6 = true$/m);
    assert.match(surge, /^ipv6-vif = auto$/m);
    assert.match(surge, /^show-error-page-for-reject = false$/m);
    assert.match(surge, /^block-quic = all-proxy \/\/!REQUIREMENT CORE_VERSION<6011000$/m);
    assert.match(surge, /^#!REQUIREMENT CORE_VERSION>=6011000 block-quic = per-policy$/m);
    assert.ok(!/^loglevel\s*=/m.test(surge), "Surge 不应保留已移除的 loglevel");
    assert.match(surge, /^hijack-dns = \*:53$/m);
    assert.match(surge, /^exclude-simple-hostnames = true$/m);
    assert.match(surge, /^skip-proxy = .*127\.0\.0\.1, ::1/m);
    assert.match(surge, /^always-real-ip = <simple-hostname>,/m, "Surge always-real-ip 应包含 <simple-hostname>");

    const hostSection = sliceSection(surge, "\n[Host]\n", "\n[Proxy Group]\n", "Surge [Host]");
    for (const pat of ["*.lan", "*.home.arpa", "*.home", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Surge [Host] 缺少 ${pat} = server:system`);
    }

    const groupSection = sliceSection(surge, "\n[Proxy Group]\n", "\n[Rule]\n", "Surge [Proxy Group]");
    assert.ok(!surge.includes('policy-regex-filter="'), "Surge policy-regex-filter 不应带双引号");
    const unquotedFilters = surge.match(/policy-regex-filter=\(\?i\)/g) || [];
    assert.equal(unquotedFilters.length, 6, "Surge 应有 6 个未加引号的 policy-regex-filter");
    const categoryTags = groupSection.match(/, category=(?:核心|常用服务|社媒影音),/g) || [];
    assert.equal(categoryTags.length, 16, "Surge 16 个可见策略组应全部配置 category=");

    const ruleSection = sliceSection(surge, "\n[Rule]\n", null, "Surge [Rule]");
    assert.match(ruleSection, /^RULE-SET,SYSTEM,DIRECT$/m);
    assert.match(ruleSection, /^RULE-SET,LAN,DIRECT,no-resolve$/m);
    assert.match(ruleSection, /^HOSTNAME-TYPE,SIMPLE,DIRECT$/m, "Surge 应配置 HOSTNAME-TYPE,SIMPLE,DIRECT");
    assert.ok(!ruleSection.includes("Lan.list"), "Surge 不应再引用远程 Lan.list");
    assert.ok(
        ruleSection.includes(`RULE-SET,${AWA_ADS_SURGE_LIST_URL},REJECT,pre-matching,extended-matching,update-interval=86400`),
        "Surge 去广告应使用 AWAvenue-Ads-Rule-Surge-RULE-SET.list + update-interval=86400"
    );
    assert.ok(
        ruleSection.includes(`RULE-SET,${TIKTOK_MATRIX_BASE}/Surge/TikTok.list,TikTok,extended-matching,update-interval=604800`),
        "Surge TikTok 应使用 Centralmatrix3/Matrix-io 纯净源"
    );
    assert.ok(
        ruleSection.includes(`RULE-SET,${AI_SURGE_LIST_URL},AI,extended-matching,update-interval=604800`),
        "Surge AI 应使用 KuGouGo/Rules 纯净源"
    );
    assert.ok(ruleSection.includes("AND,((DEST-PORT,123),(PROTOCOL,UDP)),DIRECT"), "Surge 缺少 NTP 直连规则");
    assert.match(ruleSection, /ChinaIP\.list,DIRECT,update-interval=604800$/m);
    assert.ok(!/ChinaIP\.list,.*extended-matching/m.test(ruleSection), "Surge ChinaIP.list 不应添加 extended-matching");
    const extMatches = ruleSection.match(/,extended-matching,/g) || [];
    assert.equal(extMatches.length, 19, "Surge 19 条远程域名/服务规则集应开启 extended-matching");
    assertRequiredRepczRuleSets(ruleSection, "list", "Surge");
    assertAIBeforeGithubSection(ruleSection, AI_SURGE_LIST_URL, "Surge");
    assertInlineSynologyAndAppleTV(ruleSection, "Surge", "surge");
    assertCirclePngFlags(surge, "Surge");
});

check("surfboard: DoH3+DoH、3 处 DOMAIN-SET、no-alert=true、纯净 AI/TikTok、Portal [Host]、GEOIP CN 与 QUIC", () => {
    assert.match(surfboard, /^FINAL,兜底$/m);
    assert.ok(!surfboard.includes("dns-failed"), "Surfboard 不应包含 dns-failed");
    assert.ok(!surfboard.includes("icon-url"), "Surfboard 不应包含无效的 icon-url");
    assert.match(
        surfboard,
        /^encrypted-dns-server = h3:\/\/223\.5\.5\.5\/dns-query, https:\/\/223\.5\.5\.5\/dns-query, https:\/\/1\.12\.12\.12\/dns-query$/m
    );
    assert.match(surfboard, /^ipv6 = true$/m);
    assert.match(surfboard, /^skip-proxy = .*192\.168\.0\.0\/16.*fe80::\/10.*\*\.local.*\*\.lan.*\*\.home\.arpa.*\*\.home/m);
    assert.match(surfboard, /^proxy-test-url = http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(surfboard, /^test-timeout = 5$/m);

    const hostSection = sliceSection(surfboard, "\n[Host]\n", "\n[Proxy Group]\n", "Surfboard [Host]");
    for (const pat of ["*.lan", "*.local", "*.home.arpa", "*.home", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Surfboard [Host] 缺少 ${pat}`);
    }

    const groupSection = sliceSection(surfboard, "\n[Proxy Group]\n", "\n[Rule]\n", "Surfboard [Proxy Group]");
    const httpUrlTests = groupSection.match(/url=http:\/\/www\.gstatic\.com\/generate_204/g) || [];
    assert.equal(httpUrlTests.length, 5, "Surfboard 5 个地区 url-test 组均应使用 http:// 测速地址");
    const noAlerts = groupSection.match(/,\s*no-alert=true$/gm) || [];
    assert.equal(noAlerts.length, 5, "Surfboard 5 个地区 url-test 组均应开启 no-alert=true");

    const ruleSection = sliceSection(surfboard, "\n[Rule]\n", null, "Surfboard [Rule]");
    assert.ok(!ruleSection.includes("Lan.list"), "Surfboard 不应再引用远程 Lan.list");
    assert.ok(!ruleSection.includes("ChinaIP.list"), "Surfboard 应使用原生 GEOIP,CN,DIRECT,no-resolve，不应再引用 ChinaIP.list");
    assert.ok(!ruleSection.includes("/Proxy.list") && !ruleSection.includes("/ChinaDomain.list"), "Surfboard 应已将 Proxy 与 ChinaDomain 切换为 Loyalsoldier DOMAIN-SET");
    for (const lanRule of [
        "DOMAIN-SUFFIX,local,DIRECT",
        "DOMAIN-SUFFIX,lan,DIRECT",
        "DOMAIN-SUFFIX,home,DIRECT",
        "DOMAIN-SUFFIX,home.arpa,DIRECT",
        "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
        "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
        "IP-CIDR,169.254.0.0/16,DIRECT,no-resolve",
        "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
        "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
        "IP-CIDR,224.0.0.0/4,DIRECT,no-resolve",
        "IP-CIDR,255.255.255.255/32,DIRECT,no-resolve",
        "IP-CIDR6,fc00::/7,DIRECT,no-resolve",
        "IP-CIDR6,fe80::/10,DIRECT,no-resolve"
    ]) {
        assert.ok(ruleSection.includes(lanRule), `Surfboard [Rule] 缺少内联 LAN/组播规则: ${lanRule}`);
    }
    assert.ok(
        ruleSection.includes(`DOMAIN-SET,${AWA_ADS_SURGE_DOMAIN_SET_URL},REJECT,update-interval=86400`),
        "Surfboard 去广告应使用纯域名 DOMAIN-SET (AWAvenue-Ads-Rule-Surge.list, 86400s)"
    );
    assert.ok(
        ruleSection.includes(`DOMAIN-SET,${LOYALSOLDIER_PROXY_URL},主代理,update-interval=604800`),
        "Surfboard 海外代理应使用 Loyalsoldier proxy.txt DOMAIN-SET"
    );
    assert.ok(
        ruleSection.includes(`DOMAIN-SET,${LOYALSOLDIER_DIRECT_URL},DIRECT,update-interval=604800`),
        "Surfboard 大陆域名应使用 Loyalsoldier direct.txt DOMAIN-SET"
    );
    assert.ok(
        ruleSection.includes(`RULE-SET,${TIKTOK_MATRIX_BASE}/Surge/TikTok.list,TikTok,update-interval=604800`),
        "Surfboard TikTok 应使用 Centralmatrix3/Matrix-io 纯净源"
    );
    assert.ok(
        ruleSection.includes(`RULE-SET,${AI_SURGE_LIST_URL},AI,update-interval=604800`),
        "Surfboard AI 应使用 KuGouGo/Rules 纯净源"
    );
    assert.ok(ruleSection.includes("AND,((DEST-PORT,123),(PROTOCOL,UDP)),DIRECT"), "Surfboard 缺少 NTP 直连规则");
    assert.match(ruleSection, /^GEOIP,CN,DIRECT,no-resolve$/m, "Surfboard 应使用 GEOIP,CN,DIRECT,no-resolve");

    const ytQuicIdx = ruleSection.indexOf("AND,((PROTOCOL,QUIC),(DOMAIN-SUFFIX,googlevideo.com)),REJECT");
    const ytListIdx = ruleSection.indexOf("YouTube.list");
    assert.notEqual(ytQuicIdx, -1, "Surfboard 缺少 YouTube QUIC 阻断规则");
    assert.ok(ytQuicIdx < ytListIdx, "Surfboard YouTube QUIC 阻断规则须位于 YouTube.list 之前");

    const geoipCnIdx = ruleSection.indexOf("GEOIP,CN,DIRECT,no-resolve");
    const fallbackQuicIdx = ruleSection.indexOf("\nPROTOCOL,QUIC,REJECT\n");
    const finalIdx = ruleSection.indexOf("\nFINAL,兜底");
    assert.notEqual(fallbackQuicIdx, -1, "Surfboard 缺少代理兜底 PROTOCOL,QUIC,REJECT 规则");
    assert.ok(geoipCnIdx < fallbackQuicIdx && fallbackQuicIdx < finalIdx, "Surfboard PROTOCOL,QUIC,REJECT 须位于 GEOIP,CN 之后且 FINAL 之前");

    assertRequiredRepczRuleSets(ruleSection, "list", "Surfboard", ["Proxy", "ChinaDomain"]);
    assertAIBeforeGithubSection(ruleSection, AI_SURGE_LIST_URL, "Surfboard");
    assertInlineSynologyAndAppleTV(ruleSection, "Surfboard", "surge");
});

check("loon: 轻量 MMDB、dns-server=system 回落、Portal [Host]、纯净 AI/TikTok、无无效 update-interval 与锁 SHA 图标", () => {
    assert.match(loon, /^FINAL,兜底$/m);
    assert.ok(!loon.includes("dns-failed"), "Loon 不应包含 dns-failed");
    assert.ok(!loon.includes("hidden=true"), "Loon 不支持隐藏策略组，不应包含 hidden=true");
    assert.match(loon, /^skip-proxy = 127\.0\.0\.0\/8, ::1\/128,/m, "Loon skip-proxy 应精简冗余回环地址");
    assert.ok(!/^skip-proxy = .*127\.0\.0\.1\b/m.test(loon), "Loon skip-proxy 不应保留被 127.0.0.0/8 覆盖的 127.0.0.1");
    assert.match(loon, /^bypass-tun = .*255\.255\.255\.255\/32/m, "Loon bypass-tun 应补齐 255.255.255.255/32");
    assert.ok(!/^bypass-tun = .*239\.255\.255\.250\/32/m.test(loon), "Loon bypass-tun 不应保留冗余的 239.255.255.250/32");
    assert.match(loon, /^dns-server = system$/m, "Loon 应保留 dns-server = system 作为加密 DNS 失败回落");
    assert.match(loon, /^doh-server = https:\/\/223\.5\.5\.5\/dns-query, https:\/\/1\.12\.12\.12\/dns-query$/m);
    assert.match(loon, /^doh3-server = h3:\/\/223\.5\.5\.5\/dns-query$/m);
    assert.match(loon, /^ip-mode = dual$/m);
    assert.match(loon, /^ipv6-vif = auto$/m);
    assert.match(loon, /^sni-sniffing = true$/m);
    assert.match(loon, /^hijack-dns = \*:53$/m);
    assert.match(loon, /^disconnect-on-policy-change = true$/m);
    assert.match(loon, /^proxy-test-url = http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(loon, /^geoip-url = https:\/\/cdn\.jsdmirror\.com\/gh\/Loyalsoldier\/geoip@release\/Country-only-cn-private\.mmdb$/m);
    assert.ok(!/^ipasn-url\s*=/m.test(loon), "Loon ipasn-url 默认应注释掉以削减 8.67 MiB 体积");

    const hostSection = sliceSection(loon, "\n[Host]\n", "\n[Remote Proxy]\n", "Loon [Host]");
    for (const pat of ["*.lan", "*.local", "*.home.arpa", "*.home", "*.localhost", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Loon [Host] 缺少 ${pat}`);
    }

    const remoteProxySection = sliceSection(loon, "\n[Remote Proxy]\n", "\n[Remote Filter]\n", "Loon [Remote Proxy]");
    assert.ok(remoteProxySection.includes("block-quic=true"), "Loon [Remote Proxy] 应启用 block-quic=true");

    const groupSection = sliceSection(loon, "\n[Proxy Group]\n", "\n[Rule]\n", "Loon [Proxy Group]");
    const httpUrlTests = groupSection.match(/url=http:\/\/www\.gstatic\.com\/generate_204/g) || [];
    assert.equal(httpUrlTests.length, 5, "Loon 5 个地区 url-test 组均应使用 http:// 测速地址");

    const localRuleSection = sliceSection(loon, "\n[Rule]\n", "\n[Remote Rule]\n", "Loon [Rule]");
    assert.ok(localRuleSection.includes("DOMAIN-SUFFIX,local,DIRECT"), "Loon [Rule] 缺少内联 local 规则");
    assert.ok(localRuleSection.includes("DOMAIN-SUFFIX,lan,DIRECT"), "Loon [Rule] 缺少内联 lan 规则");
    assert.ok(localRuleSection.includes("DOMAIN-SUFFIX,home,DIRECT"), "Loon [Rule] 缺少内联 home 规则");
    assert.ok(localRuleSection.includes("DOMAIN-SUFFIX,home.arpa,DIRECT"), "Loon [Rule] 缺少内联 home.arpa 规则");
    assert.ok(localRuleSection.includes("IP-CIDR,192.168.0.0/16,DIRECT,no-resolve"), "Loon [Rule] 缺少带 no-resolve 的私网 IPv4 规则");
    assert.ok(localRuleSection.includes("IP-CIDR6,fe80::/10,DIRECT,no-resolve"), "Loon [Rule] 缺少带 no-resolve 的私网 IPv6 规则");
    assert.ok(localRuleSection.includes("AND,((DEST-PORT,123),(PROTOCOL,UDP)),DIRECT"), "Loon 缺少 NTP 直连规则");
    assert.ok(
        !/^\s*GEOIP,CN\b/m.test(localRuleSection),
        "Loon [Rule] 严禁放置 GEOIP,CN（本地规则先于 [Remote Rule] 执行，会提前触发 DNS 解析并绕过去广告与业务规则）"
    );
    assertInlineSynologyAndAppleTV(localRuleSection, "Loon", "surge");
    assert.ok(
        localRuleSection.indexOf("DOMAIN-SUFFIX,tv.apple.com,TV") < localRuleSection.indexOf("FINAL,兜底"),
        "Loon 内联规则须位于 FINAL,兜底 之前"
    );

    const remoteRuleSection = sliceSection(loon, "\n[Remote Rule]\n", null, "Loon [Remote Rule]");
    const remoteLines = remoteRuleSection
        .split("\n")
        .map(l => l.trim())
        .filter(l => l && !l.startsWith("#") && !l.startsWith("["));
    assert.ok(remoteLines.length >= 20, `Loon [Remote Rule] 条目数量异常: ${remoteLines.length}`);
    for (const line of remoteLines) {
        assert.match(line, /,tag=[^,]+(?:,|$)/, `Loon [Remote Rule] 缺少 tag=: ${line}`);
        assert.ok(!/update-interval=/i.test(line), `Loon [Remote Rule] 不支持 update-interval=: ${line}`);
    }
    assert.match(
        remoteLines[remoteLines.length - 1],
        /\/Loon\/Rules\/FILTER_REGION\.list,policy=DIRECT,tag=CN,enabled=true$/,
        "Loon [Remote Rule] 末条须为 FILTER_REGION.list（GEOIP,CN -> DIRECT）"
    );
    assert.ok(!remoteRuleSection.includes("Lan.list"), "Loon [Remote Rule] 不应再引用远程 Lan.list");
    assert.ok(!remoteRuleSection.includes("ChinaIP.list"), "Loon [Remote Rule] 不应再引用远程 ChinaIP.list");
    assert.ok(!remoteRuleSection.includes("Synology.list"), "Loon [Remote Rule] 不应残留 Synology.list");
    assert.ok(!remoteRuleSection.includes("AppleMedia.list"), "Loon [Remote Rule] 不应残留 AppleMedia.list");
    assert.ok(remoteRuleSection.includes(AWA_ADS_SURGE_LIST_URL), "Loon 去广告应使用 AWAvenue-Ads-Rule-Surge-RULE-SET.list");
    assert.ok(remoteRuleSection.includes(`${TIKTOK_MATRIX_BASE}/Loon/TikTok.list,policy=TikTok`), "Loon TikTok 应使用 Centralmatrix3/Matrix-io 纯净源");
    assert.ok(remoteRuleSection.includes(`${AI_SURGE_LIST_URL},policy=AI`), "Loon AI 应使用 KuGouGo/Rules 纯净源");
    assertRequiredRepczRuleSets(remoteRuleSection, "list", "Loon");
    assertAIBeforeGithubSection(remoteRuleSection, AI_SURGE_LIST_URL, "Loon");
    assertCirclePngFlags(loon, "Loon");
});

check("shadowrocket: #no-h3 异构回退、双栈 skip-proxy、policy-select-name、Portal [Host]、纯净 AI/TikTok 与无 update-interval", () => {
    assert.match(shadowrocket, /^FINAL,兜底$/m);
    assert.ok(!shadowrocket.includes("dns-failed"), "Shadowrocket 不应包含 dns-failed");
    assert.match(shadowrocket, /^private-ip-answer = true$/m);
    assert.match(shadowrocket, /^ipv6 = true$/m);
    assert.match(shadowrocket, /^block-quic = all-proxy$/m);
    assert.match(shadowrocket, /^icmp-auto-reply = true$/m);
    assert.match(shadowrocket, /^hijack-dns = \*:53$/m);
    assert.match(
        shadowrocket,
        /^dns-server = h3:\/\/223\.5\.5\.5\/dns-query, https:\/\/223\.5\.5\.5\/dns-query#no-h3, https:\/\/1\.12\.12\.12\/dns-query$/m
    );
    assert.match(shadowrocket, /^fallback-dns-server = 223\.5\.5\.5, 119\.29\.29\.29, system$/m);
    assert.match(shadowrocket, /^skip-proxy = .*fe80::\/10, fc00::\/7/m, "Shadowrocket skip-proxy 应包含 IPv6 私网段");
    assert.match(shadowrocket, /^tun-excluded-routes = .*255\.255\.255\.255\/32/m, "Shadowrocket tun-excluded-routes 应补齐 255.255.255.255/32");
    assert.ok(!/^tun-excluded-routes = .*239\.255\.255\.250\/32/m.test(shadowrocket), "Shadowrocket tun-excluded-routes 不应保留冗余 239.255.255.250/32");

    const hostSection = sliceSection(shadowrocket, "\n[Host]\n", "\n[Proxy Group]\n", "Shadowrocket [Host]");
    for (const pat of ["*.lan", "*.local", "*.home.arpa", "*.home", "*.localhost", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Shadowrocket [Host] 缺少 ${pat}`);
    }

    assert.ok(
        !shadowrocket.includes('policy-regex-filter="'),
        "Shadowrocket policy-regex-filter 不应带双引号"
    );
    const filterMatches = shadowrocket.match(/policy-regex-filter=\(\?i\)/g) || [];
    assert.equal(filterMatches.length, 20, "Shadowrocket 应有 20 个未加引号的 policy-regex-filter（保留业务组内联平铺节点）");
    const selectNames = shadowrocket.match(/,policy-select-name=主代理,/g) || [];
    assert.equal(selectNames.length, 14, "Shadowrocket 13 个业务组与兜底组均应设置 policy-select-name=主代理");
    const httpUrlTests = shadowrocket.match(/url=http:\/\/www\.gstatic\.com\/generate_204/g) || [];
    assert.equal(httpUrlTests.length, 5, "Shadowrocket 5 个地区 url-test 组均应使用 http:// 测速地址");

    const ruleSection = sliceSection(shadowrocket, "\n[Rule]\n", null, "Shadowrocket [Rule]");
    assert.ok(!ruleSection.includes("pre-matching"), "Shadowrocket 混合型 RULE-SET 不应带 pre-matching");
    assert.ok(!ruleSection.includes("update-interval="), "Shadowrocket RULE-SET 不支持 update-interval=");
    assert.ok(
        ruleSection.includes(`RULE-SET,${AWA_ADS_SURGE_LIST_URL},REJECT`),
        "Shadowrocket 去广告应使用 AWAvenue-Ads-Rule-Surge-RULE-SET.list"
    );
    assert.ok(
        ruleSection.includes(`RULE-SET,${TIKTOK_MATRIX_BASE}/Shadowrocket/TikTok.list,TikTok`),
        "Shadowrocket TikTok 应使用 Centralmatrix3/Matrix-io 纯净源"
    );
    assert.ok(
        ruleSection.includes(`RULE-SET,${AI_SURGE_LIST_URL},AI`),
        "Shadowrocket AI 应使用 KuGouGo/Rules 纯净源"
    );
    assert.ok(ruleSection.includes("AND,((DST-PORT,123),(PROTOCOL,UDP)),DIRECT"));
    assert.ok(!ruleSection.includes("DEST-PORT"), "Shadowrocket 不应残留 DEST-PORT");
    assert.ok(!ruleSection.includes("Lan.list"), "Shadowrocket 不应再引用远程 Lan.list");
    assert.ok(!ruleSection.includes("ChinaIP.list"), "Shadowrocket 不应再引用远程 ChinaIP.list");
    assert.ok(ruleSection.includes("DOMAIN-SUFFIX,local,DIRECT"));
    assert.ok(ruleSection.includes("IP-CIDR,192.168.0.0/16,DIRECT,no-resolve"));
    assert.match(ruleSection, /^GEOIP,CN,DIRECT$/m, "Shadowrocket 应使用无 no-resolve 的 GEOIP,CN,DIRECT");
    assert.ok(!/^GEOIP,CN,DIRECT,no-resolve$/m.test(ruleSection), "Shadowrocket GEOIP,CN,DIRECT 不应带 no-resolve");
    assertRequiredRepczRuleSets(ruleSection, "list", "Shadowrocket");
    assertAIBeforeGithubSection(ruleSection, AI_SURGE_LIST_URL, "Shadowrocket");
    assertInlineSynologyAndAppleTV(ruleSection, "Shadowrocket", "surge");
});

check("quantumultx: SHA 钉死解析器、FILTER_REGION 无 inserted-resource、AWAvenue opt-parser=true、内联无回环私网与纯净 AI/TikTok", () => {
    const generalSection = sliceSection(qx, "\n[general]\n", "\n[dns]\n", "QX [general]");
    assert.match(
        generalSection,
        new RegExp(`^resource_parser_url = https://cdn\\.jsdmirror\\.com/gh/KOP-XIAO/QuantumultX@${QX_PARSER_SHA}/Scripts/resource-parser\\.js$`, "m"),
        `QX resource_parser_url 应锁定 SHA ${QX_PARSER_SHA}`
    );
    assert.ok(!generalSection.includes("QuantumultX@master/"), "QX resource_parser_url 不应使用漂移的 @master");
    assert.match(generalSection, /^udp_drop_list = QUIC$/m);
    assert.match(generalSection, /^icmp_auto_reply = true$/m);
    assert.match(generalSection, /^excluded_routes = .*127\.0\.0\.0\/8.*224\.0\.0\.0\/4/m, "QX excluded_routes 应含回环与 224.0.0.0/4");
    assert.match(generalSection, /^dns_exclusion_list = localhost,.*\*\.cmpassport\.com/m, "QX dns_exclusion_list 应含 localhost 与运营商域名");

    const dnsSection = sliceSection(qx, "\n[dns]\n", "\n[server_remote]\n", "QX [dns]");
    assert.ok(!/^\s*no-ipv6\b/m.test(dnsSection), "QX [dns] 不应禁用 IPv6（no-ipv6）");
    assert.match(dnsSection, /^prefer-doh3$/m, "QX [dns] 应启用 prefer-doh3");
    assert.match(dnsSection, /^circumvent-ipv4-answer = 0\.0\.0\.0$/m);
    assert.ok(!/^circumvent-ipv4-answer\s*=.*127\.0\.0\.1/m.test(dnsSection), "QX circumvent-ipv4-answer 不应包含 127.0.0.1");
    assert.match(dnsSection, /^circumvent-ipv6-answer = ::$/m);
    assert.match(
        dnsSection,
        /^doh-server = https:\/\/223\.5\.5\.5\/dns-query, https:\/\/1\.12\.12\.12\/dns-query$/m
    );
    for (const pat of ["localhost", "*.lan", "*.local", "*.home.arpa", "*.home", "*.localhost", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(dnsSection.includes(`server = /${pat}/system`), `QX [dns] 缺少系统解析: ${pat}`);
    }
    const serverLines = dnsSection.split("\n").map(l => l.trim()).filter(l => /^server\s*=/.test(l));
    for (const line of serverLines) {
        assert.match(line, /^server = \/[^/]+\/system$/, `QX [dns] 不应保留会被 doh-server 覆盖的全局 server=: ${line}`);
    }

    assert.ok(!qx.includes("hidden=1"), "QX 不支持隐藏策略组，不应包含 hidden=1");
    assertCirclePngFlags(qx, "QX");

    const filterRemote = sliceSection(qx, "\n[filter_remote]\n", "\n[filter_local]\n", "QX [filter_remote]");
    assert.ok(
        filterRemote.includes(`${AWA_ADS_QX_LIST_URL}, tag=Reject, force-policy=reject, update-interval=86400, opt-parser=true, enabled=true`),
        "QX 去广告应使用 AWAvenue-Ads-Rule-QuantumultX.list 且开启 opt-parser=true 与 update-interval=86400"
    );
    assert.ok(
        filterRemote.includes(`${TIKTOK_MATRIX_BASE}/QuantumultX/TikTok.list, tag=TikTok, force-policy=TikTok, update-interval=604800, opt-parser=false, enabled=true`),
        "QX TikTok 应使用 Centralmatrix3/Matrix-io 原生 HOST* 源（opt-parser=false）"
    );
    assert.ok(
        filterRemote.includes(`${AI_QX_LIST_URL}, tag=AI, force-policy=AI, update-interval=604800, opt-parser=false, enabled=true`),
        "QX AI 应使用 KuGouGo/Rules 原生 HOST* 源（opt-parser=false）"
    );
    assert.ok(!filterRemote.includes("Lan.list"), "QX [filter_remote] 不应再引用含回环段的远程 Lan.list");
    assert.ok(!filterRemote.includes("ChinaIP.list"), "QX [filter_remote] 不应再引用远程 ChinaIP.list");
    assert.ok(!filterRemote.includes("Synology.list"), "QX [filter_remote] 不应残留 Synology.list");
    assert.ok(!filterRemote.includes("AppleMedia.list"), "QX [filter_remote] 不应残留 AppleMedia.list");
    const remoteLines = filterRemote.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#") && !l.startsWith(";") && !l.startsWith("["));
    assert.equal(
        remoteLines[remoteLines.length - 1],
        "FILTER_REGION, tag=CN, force-policy=direct, enabled=true",
        "QX [filter_remote] 末条须为内置 FILTER_REGION（且禁止 inserted-resource=true）"
    );
    assert.ok(!filterRemote.includes("inserted-resource=true"), "QX FILTER_REGION 严禁附加 inserted-resource=true");
    assertRequiredRepczRuleSets(filterRemote, "list", "QX");
    assertAIBeforeGithubSection(filterRemote, AI_QX_LIST_URL, "QX");

    const filterLocal = sliceSection(qx, "\n[filter_local]\n", null, "QX [filter_local]");
    assert.ok(!/,\s*no-resolve\b/i.test(filterLocal), "QX [filter_local] 不应包含无效的 no-resolve 参数");
    assert.ok(!/^\s*geoip\s*,/im.test(filterLocal), "QX [filter_local] 不应保留抢先于远程规则的 geoip, cn, direct");
    assert.ok(
        !/^\s*ip6?-cidr,\s*(127\.0\.0\.0\/8|0\.0\.0\.0\/8|0\.0\.0\.0\/32|::1\/128|::\/128)\b/im.test(filterLocal),
        "QX [filter_local] 不应包含会触发解析的回环 ip-cidr/ip6-cidr 规则"
    );
    for (const inlineRule of [
        "host-suffix, local, direct",
        "host-suffix, lan, direct",
        "host-suffix, home, direct",
        "host-suffix, home.arpa, direct",
        "host, localhost, direct",
        "ip-cidr, 10.0.0.0/8, direct",
        "ip-cidr, 100.64.0.0/10, direct",
        "ip-cidr, 169.254.0.0/16, direct",
        "ip-cidr, 172.16.0.0/12, direct",
        "ip-cidr, 192.168.0.0/16, direct",
        "ip-cidr, 224.0.0.0/4, direct",
        "ip6-cidr, fc00::/7, direct",
        "ip6-cidr, fe80::/10, direct"
    ]) {
        assert.ok(filterLocal.includes(inlineRule), `QX [filter_local] 缺少内联局域网/私网规则: ${inlineRule}`);
    }
    assert.match(filterLocal, /^host, time\.apple\.com, direct$/m, "QX 应有对时域名本地直连规则");
    assert.match(filterLocal, /^host-suffix, ntp\.org, direct$/m);
    assertInlineSynologyAndAppleTV(filterLocal, "QX", "qx");
    assert.ok(
        filterLocal.indexOf("host, time.apple.com, direct") < filterLocal.indexOf("final, 兜底"),
        "对时直连规则须位于 final 之前"
    );
    assert.ok(
        filterLocal.indexOf("host-suffix, tv.apple.com, TV") < filterLocal.indexOf("final, 兜底"),
        "内联 Apple TV+ 规则须位于 final 之前"
    );
});

check("stash: 2 路加密 DNS、select 组 lazy:true、.home/Portal 闭环、ads 86400s、DNS rcode 拒答与锁 SHA 图标", () => {
    assert.ok(!/^ipv6:\s*false\b/m.test(stash), "Stash 不应显式关闭 ipv6");
    assert.match(stash, /^\s{4}benchmark-url:\s*http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(stash, /^\s{4}benchmark-timeout:\s*5$/m);
    assert.ok(!/^sniffer:/m.test(stash), "Stash 不应包含 mihomo 专用的 sniffer: 块");

    const dnsBlock = sliceSection(stash, "\ndns:\n", "\nproxy-groups:\n", "Stash dns:");
    assert.ok(!/^\s+enable:/m.test(dnsBlock), "Stash dns 不应包含 enable");
    assert.ok(!/^\s+enhanced-mode:/m.test(dnsBlock), "Stash dns 不应包含 enhanced-mode");
    assert.ok(!/^\s+ipv6:/m.test(dnsBlock), "Stash dns 不应包含 ipv6");
    const nsBlock = sliceSection(dnsBlock, "\n  nameserver:\n", "\n  # iOS", "Stash dns.nameserver:");
    const nsItems = [...nsBlock.matchAll(/^\s{4}-\s+(.+)$/gm)].map(m => m[1].trim());
    assert.deepEqual(
        nsItems,
        ["'https://223.5.5.5/dns-query#h3=true'", "https://1.12.12.12/dns-query"],
        "Stash dns.nameserver 应精简为 2 路跨厂商加密 DNS（#h3=true + DoH）"
    );
    const nspBlock = sliceSection(dnsBlock, "\n  nameserver-policy:\n", "\n  proxy-server-nameserver:\n", "Stash nameserver-policy:");
    for (const key of ["'rule-set:private-domain'", "'+.home'", "'captive.apple.com'", "'+.msftconnecttest.com'", "'+.msftncsi.com'", "'lancache.steamcontent.com'"]) {
        assert.ok(nspBlock.includes(`${key}:\n      - system`), `Stash nameserver-policy 缺少 ${key} -> system`);
    }
    assert.ok(
        nspBlock.includes("'rule-set:ads-domain': ['rcode://name_error']"),
        "Stash nameserver-policy 应包含 'rule-set:ads-domain': ['rcode://name_error']"
    );
    const fifBlock = sliceSection(dnsBlock, "\n  fake-ip-filter:\n", null, "Stash fake-ip-filter:");
    assert.ok(
        fifBlock.includes("- 'rule-set:ads-domain'"),
        "Stash fake-ip-filter 应包含 'rule-set:ads-domain'"
    );

    const groupsBlock = sliceSection(stash, "\nproxy-groups:\n", "\nrule-providers:\n", "Stash proxy-groups:");
    assert.ok(!/^\s+url:/m.test(groupsBlock), "Stash url-test 组应由 provider benchmark-url 统一测速，不应冗余配置 url:");
    const selectBlocks = groupsBlock.match(/^  - name: .+\n    type: select\n    lazy: true$/gm) || [];
    assert.equal(selectBlocks.length, 16, "Stash 全部 16 个 select 组均应开启 lazy: true 避免后台全量测速");

    const providersBlock = sliceSection(stash, "\nrule-providers:\n", "\nrules:\n", "Stash rule-providers:");
    assert.match(
        providersBlock,
        new RegExp(`ads-domain:[\\s\\S]*?url: "${AWA_ADS_MRS_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\n    interval: 86400`),
        "Stash ads-domain 应使用 AWAvenue-Ads-Rule-Clash.mrs 且 interval: 86400"
    );
    const providerSet = new Set([...providersBlock.matchAll(/^  ([A-Za-z0-9_-]+):$/gm)].map(m => m[1]));

    const rulesBlock = sliceSection(stash, "\nrules:\n", null, "Stash rules:");
    const ruleItems = [...rulesBlock.matchAll(/^\s+-\s+(.+)$/gm)].map(m => m[1].trim());
    for (const rule of ruleItems) {
        const parts = splitTopLevelCsv(rule);
        if (parts.includes("pre-matching")) {
            const tail = parts.filter(p => !["no-resolve", "no-track", "pre-matching"].includes(p));
            assert.match(tail[tail.length - 1], /^REJECT/, `Stash pre-matching 仅允许用于 REJECT* 规则: ${rule}`);
        }
    }
    assert.ok(ruleItems.includes("DOMAIN-SUFFIX,home,DIRECT"), "Stash rules 应包含 DOMAIN-SUFFIX,home,DIRECT");
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,ads-domain,REJECT-DROP,no-track(?:,pre-matching)?$/m);
    assert.ok(ruleItems.includes("AND,((DST-PORT,123),(NETWORK,udp)),DIRECT"), "Stash 缺少 NTP 直连规则");
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,telegram-ip,Telegram,no-resolve$/m);
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,cn-ip,DIRECT,no-resolve$/m);
    assertMetaCubeXRuleSets(providerSet, ruleItems, "Stash", ["lan-cidr"]);
    assertAIBeforeGithub(ruleItems, "Stash");
    assertCirclePngFlags(stash, "Stash");
});

check("egern: YAML 1.2 锚点、HTTP 测速、ff00::/8、纯净 AI/TikTok、ads 86400s、geoip: CN 与锁 SHA 图标", () => {
    assert.match(egern, /^ipv6:\s*true$/m);
    assert.match(egern, /^close_connections_on_policy_change:\s*true$/m);
    assert.match(egern, /^proxy_latency_test_url:\s*http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(egern, /^hijack_dns:\n\s+-\s+"?\*"?$/m, "Egern 应配置 hijack_dns");

    const bypassBlock = sliceSection(egern, "\nbypass_tunnel_proxy:\n", "\nreal_ip_domains:\n", "Egern bypass_tunnel_proxy:");
    assert.ok(bypassBlock.includes('"224.0.0.0/4"'), "Egern bypass_tunnel_proxy 应包含 224.0.0.0/4");
    assert.ok(bypassBlock.includes('"ff00::/8"'), "Egern bypass_tunnel_proxy 应包含 ff00::/8");

    const realIpBlock = sliceSection(egern, "\nreal_ip_domains:\n", "\ndns:\n", "Egern real_ip_domains:");
    assert.ok(realIpBlock.includes('"*.push.apple.com"'), "Egern real_ip_domains 应包含 *.push.apple.com");
    assert.ok(realIpBlock.includes('"stun.*"'), "Egern real_ip_domains 应包含 stun.*");
    assert.ok(realIpBlock.includes('"*.stun.*"'), "Egern real_ip_domains 应保留 *.stun.*");

    const groupsBlock = sliceSection(egern, "\npolicy_groups:\n", "\nrules:\n", "Egern policy_groups:");
    const businessGroups = groupsBlock.match(
        /policies:\s*\[主代理, DIRECT, HK, JP, SG, TW, US\]\n\s+urls:\s*\*sub_urls\n\s+filter:\s*\*exclude_filter/g
    ) || [];
    assert.equal(businessGroups.length, 14, "Egern 13 业务组 + 兜底组应全部使用 policies + *sub_urls + *exclude_filter");
    assert.ok(groupsBlock.includes("urls: &sub_urls"), "Egern 应定义 &sub_urls 锚点");
    assert.ok(groupsBlock.includes("filter: &exclude_filter "), "Egern 应定义 &exclude_filter 锚点");
    assertCirclePngFlags(egern, "Egern");

    const rulesBlock = sliceSection(egern, "\nrules:\n", null, "Egern rules:");
    assert.ok(!rulesBlock.includes("Lan.yaml"), "Egern 不应再引用远程 Lan.yaml");
    assert.ok(!rulesBlock.includes("ChinaIP.yaml"), "Egern 应使用原生 geoip: CN，不应再引用 ChinaIP.yaml");
    assert.match(
        rulesBlock,
        /- ip_cidr6:\n\s+match: "ff00::\/8"\n\s+policy: DIRECT\n\s+no_resolve: true/,
        "Egern rules 应内联 IPv6 组播 ff00::/8 直连"
    );
    assert.match(
        rulesBlock,
        new RegExp(`- rule_set:\\n\\s+match: "${AWA_ADS_SURGE_LIST_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\n\\s+policy: REJECT\\n\\s+update_interval: 86400`),
        "Egern rules 应使用 AWAvenue-Ads-Rule-Surge-RULE-SET.list 且 update_interval: 86400"
    );
    assert.match(
        rulesBlock,
        new RegExp(`- rule_set:\\n\\s+match: "${(TIKTOK_MATRIX_BASE + "/Egern/TikTok.yaml").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\n\\s+policy: TikTok`),
        "Egern TikTok 应使用 Centralmatrix3/Matrix-io 纯净 YAML 源"
    );
    assert.match(
        rulesBlock,
        new RegExp(`- rule_set:\\n\\s+match: "${AI_EGERN_YAML_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\n\\s+policy: AI`),
        "Egern AI 应使用 KuGouGo/Rules 纯净 YAML 源"
    );
    assert.match(
        rulesBlock,
        /- and:\n\s+match:\n\s+- dest_port:\n\s+match: "123"\n\s+- protocol:\n\s+match: udp\n\s+policy: DIRECT/,
        "Egern 缺少 NTP 直连规则"
    );
    assert.match(rulesBlock, /- ip_cidr:\n\s+match: 1\.1\.1\.1\/32\n\s+policy: 主代理\n\s+no_resolve: true/);
    assert.match(rulesBlock, /- ip_cidr:\n\s+match: 8\.8\.8\.8\/32\n\s+policy: 主代理\n\s+no_resolve: true/);
    assert.match(rulesBlock, /- geoip:\n\s+match: CN\n\s+policy: DIRECT(?!\n\s+no_resolve)/);
    assertRequiredRepczRuleSets(rulesBlock, "yaml", "Egern");
    assertAIBeforeGithubSection(rulesBlock, AI_EGERN_YAML_URL, "Egern");
    assertInlineSynologyAndAppleTV(rulesBlock, "Egern", "egern");
});

check("egern: DNS 国内外拆分——AWAvenue 86400s、Portal/LANCache system、foreign 无 h3、block_ips 无回环与节点直连", () => {
    const dnsBlock = sliceSection(egern, "\ndns:\n", "\nproxies: []\n", "Egern dns:");
    const blockIpsSection = sliceSection(dnsBlock, "\n  block_ips:\n", "\n  upstreams:\n", "Egern dns.block_ips:");
    assert.ok(blockIpsSection.includes('"0.0.0.0"'), "Egern dns.block_ips 应保留 0.0.0.0");
    assert.ok(!/^\s+-\s+"?127\.0\.0\.1"?/m.test(blockIpsSection), "Egern dns.block_ips 不应包含 127.0.0.1");
    assert.ok(!/^\s+-\s+"?::1"?/m.test(blockIpsSection), "Egern dns.block_ips 不应包含 ::1");

    const foreignBlock = sliceSection(dnsBlock, "\n    foreign:\n", "\n  # 节点解析", "Egern dns.upstreams.foreign:");
    assert.ok(!foreignBlock.includes("h3://"), "Egern 海外上游不应启用 h3://（避免主流 TCP 节点默认 block_quic 触发无效探测）");
    assert.ok(foreignBlock.includes("https://1.1.1.1/dns-query") && foreignBlock.includes("https://8.8.8.8/dns-query"), "Egern 海外上游应保留 2 路 DoH");

    assert.ok(dnsBlock.includes("proxy_nameservers:"), "应配置 proxy_nameservers 固定节点解析，避免循环依赖");
    assert.ok(dnsBlock.includes("h3://223.5.5.5/dns-query"), "应配置国内 DoH3 上游");
    assert.match(
        dnsBlock,
        new RegExp(`proxy_rule_set:\\n\\s+match: "${AWA_ADS_SURGE_LIST_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\n\\s+value: reject\\n\\s+update_interval: 86400`),
        "Egern dns.forward 应通过 AWAvenue-Ads-Rule-Surge-RULE-SET.list 在 DNS 层拦截广告（86400s）"
    );
    for (const [kind, dom] of [
        ["domain", "captive.apple.com"],
        ["domain_suffix", "msftconnecttest.com"],
        ["domain_suffix", "msftncsi.com"],
        ["domain", "lancache.steamcontent.com"],
        ["domain_suffix", "home"]
    ]) {
        assert.match(
            dnsBlock,
            new RegExp(`${kind}:\\n\\s+match: ${dom.replace(/\./g, "\\.")}\\n\\s+value: system`),
            `Egern dns.forward 应将 ${dom} 指向 system`
        );
    }
    assert.match(
        dnsBlock,
        /domain_suffix:\n\s+match: cn\n\s+value: china/,
        "Egern dns.forward 应包含 domain_suffix: cn -> china"
    );
    assert.match(
        dnsBlock,
        /proxy_rule_set:\n\s+match: "https:\/\/cdn\.jsdmirror\.com\/gh\/Repcz\/Tool@X\/Egern\/Rules\/ChinaDomain\.yaml"\n\s+value: china/,
        "国内域名应按规则集拆分到国内上游"
    );
    assert.match(dnsBlock, /match: "\*"\n\s+value: foreign/, "兜底转发应指向海外上游组");
    assert.ok(!/match: "\*"\n\s+value: china/.test(dnsBlock), "不应把全部域名转发到国内上游");
});

// 2b. YAML 基础结构校验（Stash.yaml / Egern.yaml / dependabot.yml / workflows）
check("yaml-structure: YAML 无制表符、缩进与列表合法、无未闭合引号、无作用域重复键且锚点/别名有效", () => {
    const yamlTargets = [
        ["Stash/Stash.yaml", stash],
        ["Egern/Egern.yaml", egern],
        [".github/dependabot.yml", readUtf8(".github/dependabot.yml")],
        [".github/workflows/verify.yml", readUtf8(".github/workflows/verify.yml")],
        [".github/workflows/check-urls.yml", readUtf8(".github/workflows/check-urls.yml")]
    ];

    function stripYamlCommentAndCheckQuotes(line, label) {
        let quote = null;
        for (let j = 0; j < line.length; j++) {
            const ch = line[j];
            if (quote === '"') {
                if (ch === "\\") {
                    j += 1;
                } else if (ch === '"') {
                    quote = null;
                }
            } else if (quote === "'") {
                if (ch === "'") {
                    if (line[j + 1] === "'") j += 1;
                    else quote = null;
                }
            } else {
                if (ch === "#" && (j === 0 || /\s/.test(line[j - 1]))) {
                    return line.slice(0, j).trimEnd();
                }
                if (ch === '"' || ch === "'") quote = ch;
            }
        }
        assert.equal(quote, null, `${label} 存在未闭合引号`);
        return line.trimEnd();
    }

    function extractYamlKey(segment) {
        const m = /^(?:'([^']*)'|"([^"]*)"|([^:\s][^:]*?))\s*:(?:\s|$)/.exec(segment);
        if (!m) return null;
        return m[1] ?? m[2] ?? m[3].trim();
    }

    for (const [name, content] of yamlTargets) {
        assert.ok(!content.includes("\t"), `${name} 不应包含 Tab 制表符`);

        const anchors = new Set();
        const aliasCounts = new Map();
        const scopeStack = []; // { indent, keys: Set }
        let blockScalarIndent = null;

        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();
            if (!trimmed) continue;

            const indent = line.match(/^ */)[0].length;
            if (blockScalarIndent !== null) {
                if (indent > blockScalarIndent) continue;
                blockScalarIndent = null;
            }

            if (trimmed.startsWith("#")) continue;

            assert.equal(indent % 2, 0, `${name}:${i + 1} 缩进应为 2 空格倍数（实际 ${indent}）`);
            if (trimmed.startsWith("-")) {
                assert.ok(trimmed === "-" || trimmed.startsWith("- "), `${name}:${i + 1} 列表项 '-' 后缺少空格: ${trimmed}`);
            }

            const codePart = stripYamlCommentAndCheckQuotes(line, `${name}:${i + 1}`);
            const codeTrimmed = codePart.trimStart();

            // 作用域重复键检查
            if (codeTrimmed === "-" || codeTrimmed.startsWith("- ")) {
                while (scopeStack.length > 0 && scopeStack[scopeStack.length - 1].indent >= indent) {
                    scopeStack.pop();
                }
                const afterDash = codeTrimmed.slice(2).trimStart();
                if (afterDash) {
                    const key = extractYamlKey(afterDash);
                    if (key !== null) {
                        scopeStack.push({ indent: indent + 2, keys: new Set([key]) });
                    }
                }
            } else {
                while (scopeStack.length > 0 && scopeStack[scopeStack.length - 1].indent > indent) {
                    scopeStack.pop();
                }
                const key = extractYamlKey(codeTrimmed);
                if (key !== null) {
                    let scope = scopeStack[scopeStack.length - 1];
                    if (!scope || scope.indent !== indent) {
                        scope = { indent, keys: new Set() };
                        scopeStack.push(scope);
                    }
                    assert.ok(!scope.keys.has(key), `${name}:${i + 1} 同一作用域存在重复键: ${key}`);
                    scope.keys.add(key);
                }
            }

            // 解析锚点定义 (&name) 与别名引用 (*name)，支持尾随注释（已由 codePart 剥离）
            const anchorMatch = /:\s+&([A-Za-z0-9_-]+)(?:\s|$)/.exec(codePart);
            if (anchorMatch) {
                assert.ok(!anchors.has(anchorMatch[1]), `${name}:${i + 1} 重复定义锚点: &${anchorMatch[1]}`);
                anchors.add(anchorMatch[1]);
            }
            const aliasMatch = /:\s+\*([A-Za-z0-9_-]+)\s*$/.exec(codePart);
            if (aliasMatch) {
                const alias = aliasMatch[1];
                assert.ok(anchors.has(alias), `${name}:${i + 1} 引用了未定义或尚未声明的锚点: *${alias}`);
                aliasCounts.set(alias, (aliasCounts.get(alias) || 0) + 1);
            }

            if (/(?::|-)\s*[|>][+-]?\d*$/.test(codePart)) {
                blockScalarIndent = indent;
            }
        }

        if (name === "Egern/Egern.yaml") {
            assert.equal(aliasCounts.get("sub_urls"), 14, "Egern.yaml 应有 14 处 *sub_urls 引用");
            assert.equal(aliasCounts.get("exclude_filter"), 14, "Egern.yaml 应有 14 处 *exclude_filter 引用");
        }
    }
});

// 2c. 7 端静态配置策略组/规则集交叉引用完整性、规则选项/关键字白名单、无重名组与 DAG 无环检查
check("static-cross-references: 7 端静态配置策略组无重名/无环、规则关键字/选项合规与交叉引用完整", () => {
    const surgeBuiltins = new Set(["DIRECT", "REJECT", "REJECT-DROP", "REJECT-TINYGIF", "REJECT-NO-DROP"]);
    const iniClientSpecs = {
        Surge: {
            ruleOptions: new Set(["no-resolve", "pre-matching", "extended-matching", "dns-failed", "force-remote-dns"]),
            allowUpdateInterval: true,
            ruleKeywords: new Set([
                "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-SET",
                "IP-CIDR", "IP-CIDR6", "GEOIP", "RULE-SET", "HOSTNAME-TYPE",
                "AND", "OR", "NOT", "FINAL", "DEST-PORT", "PROTOCOL", "PROCESS-NAME", "USER-AGENT"
            ])
        },
        Surfboard: {
            ruleOptions: new Set(["no-resolve"]),
            allowUpdateInterval: true,
            ruleKeywords: new Set([
                "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-SET",
                "IP-CIDR", "IP-CIDR6", "GEOIP", "RULE-SET",
                "AND", "OR", "NOT", "FINAL", "DEST-PORT", "PROTOCOL", "PROCESS-NAME", "USER-AGENT"
            ])
        },
        Shadowrocket: {
            ruleOptions: new Set(["no-resolve"]),
            allowUpdateInterval: false,
            ruleKeywords: new Set([
                "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-SET",
                "IP-CIDR", "IP-CIDR6", "GEOIP", "RULE-SET",
                "AND", "OR", "NOT", "FINAL", "DST-PORT", "PROTOCOL", "USER-AGENT"
            ])
        }
    };

    function checkIniStyleClient(content, client) {
        const spec = iniClientSpecs[client];
        const groupSec = sliceSection(content, "\n[Proxy Group]\n", "\n[Rule]\n", `${client} [Proxy Group]`);
        const definedGroups = new Set();
        const groupLines = [];
        for (const rawLine of groupSec.split("\n")) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#") || line.startsWith("[")) continue;
            const eq = line.indexOf("=");
            assert.notEqual(eq, -1, `${client} [Proxy Group] 行缺少 '=': ${line}`);
            const name = line.slice(0, eq).trim();
            assert.ok(!definedGroups.has(name), `${client} [Proxy Group] 存在重复策略组名: ${name}`);
            definedGroups.add(name);
            groupLines.push([name, line.slice(eq + 1).trim(), line]);
        }
        assert.ok(definedGroups.has("主代理") && definedGroups.has("静态") && definedGroups.has("兜底"), `${client} 缺少核心策略组`);

        // 校验 [Proxy Group] 成员引用与 include-other-group，同时构建 DAG 依赖图
        const groupEdges = new Map([...definedGroups].map(g => [g, []]));
        for (const [groupName, rhs, fullLine] of groupLines) {
            const tokens = splitTopLevelCsv(rhs);
            for (const tok of tokens.slice(1)) {
                const incMatch = /^include-other-group\s*=\s*"?([^"]+)"?$/i.exec(tok);
                if (incMatch) {
                    for (const ref of incMatch[1].split(",").map(s => s.trim()).filter(Boolean)) {
                        assert.ok(definedGroups.has(ref), `${client} include-other-group 引用了不存在的组: ${ref}`);
                        groupEdges.get(groupName).push(ref);
                    }
                    continue;
                }
                if (tok.includes("=")) continue;
                assert.ok(
                    definedGroups.has(tok) || surgeBuiltins.has(tok),
                    `${client} [Proxy Group] 组 ${groupName} 引用了不存在的成员: ${tok} (${fullLine})`
                );
                if (definedGroups.has(tok)) groupEdges.get(groupName).push(tok);
            }
        }
        assertNoPolicyGroupCycle(groupEdges, client);

        const ruleSec = sliceSection(content, "\n[Rule]\n", null, `${client} [Rule]`);
        const ruleLines = ruleSec.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#") && !l.startsWith("["));
        assert.ok(ruleLines[ruleLines.length - 1].startsWith("FINAL,"), `${client} 最后一条规则须为 FINAL`);

        for (const line of ruleLines) {
            const parts = splitTopLevelCsv(line);
            const kw = parts[0];
            assert.ok(spec.ruleKeywords.has(kw), `${client} 规则使用了不支持/未登记关键字: ${kw} (${line})`);
            const targetIdx = kw === "FINAL" ? 1 : 2;
            const target = parts[targetIdx];
            assert.ok(
                definedGroups.has(target) || surgeBuiltins.has(target),
                `${client} 规则目标不存在: ${target} (${line})`
            );
            for (const opt of parts.slice(targetIdx + 1)) {
                if (/^update-interval=\d+$/i.test(opt)) {
                    assert.ok(spec.allowUpdateInterval, `${client} 规则不支持 update-interval: ${line}`);
                } else {
                    assert.ok(spec.ruleOptions.has(opt), `${client} 规则包含不支持的选项 '${opt}': ${line}`);
                }
            }
        }
    }

    checkIniStyleClient(surge, "Surge");
    checkIniStyleClient(surfboard, "Surfboard");
    checkIniStyleClient(shadowrocket, "Shadowrocket");

    // Loon
    {
        const loonRuleKeywords = new Set([
            "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "IP-CIDR", "IP-CIDR6",
            "AND", "OR", "NOT", "FINAL", "DEST-PORT", "PROTOCOL"
        ]);
        const filterSec = sliceSection(loon, "\n[Remote Filter]\n", "\n[Proxy Group]\n", "Loon [Remote Filter]");
        const definedFilters = new Set();
        for (const rawLine of filterSec.split("\n")) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#") || line.startsWith("[")) continue;
            const name = line.slice(0, line.indexOf("=")).trim();
            assert.ok(!definedFilters.has(name), `Loon [Remote Filter] 存在重复名称: ${name}`);
            definedFilters.add(name);
        }

        const groupSec = sliceSection(loon, "\n[Proxy Group]\n", "\n[Rule]\n", "Loon [Proxy Group]");
        const definedGroups = new Set();
        const groupLines = [];
        for (const rawLine of groupSec.split("\n")) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#") || line.startsWith("[")) continue;
            const eq = line.indexOf("=");
            const name = line.slice(0, eq).trim();
            assert.ok(!definedGroups.has(name), `Loon [Proxy Group] 存在重复策略组名: ${name}`);
            definedGroups.add(name);
            groupLines.push([name, line.slice(eq + 1).trim(), line]);
        }
        const groupEdges = new Map([...definedGroups].map(g => [g, []]));
        for (const [groupName, rhs, line] of groupLines) {
            const tokens = splitTopLevelCsv(rhs);
            for (const tok of tokens.slice(1)) {
                if (tok.includes("=")) continue;
                assert.ok(
                    definedGroups.has(tok) || definedFilters.has(tok) || surgeBuiltins.has(tok),
                    `Loon [Proxy Group] 引用了不存在的策略/过滤器: ${tok} (${line})`
                );
                if (definedGroups.has(tok)) groupEdges.get(groupName).push(tok);
            }
        }
        assertNoPolicyGroupCycle(groupEdges, "Loon");

        const localRuleSec = sliceSection(loon, "\n[Rule]\n", "\n[Remote Rule]\n", "Loon [Rule]");
        const localLines = localRuleSec.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#") && !l.startsWith("["));
        assert.equal(localLines[localLines.length - 1], "FINAL,兜底", "Loon [Rule] 末行应为 FINAL,兜底");
        for (const line of localLines) {
            const parts = splitTopLevelCsv(line);
            const kw = parts[0];
            assert.ok(loonRuleKeywords.has(kw), `Loon [Rule] 使用了不支持关键字: ${kw} (${line})`);
            const targetIdx = kw === "FINAL" ? 1 : 2;
            const target = parts[targetIdx];
            assert.ok(definedGroups.has(target) || surgeBuiltins.has(target), `Loon [Rule] 目标不存在: ${target} (${line})`);
            for (const opt of parts.slice(targetIdx + 1)) {
                assert.equal(opt, "no-resolve", `Loon [Rule] 仅允许 no-resolve 选项: ${opt} (${line})`);
            }
        }

        const remoteRuleSec = sliceSection(loon, "\n[Remote Rule]\n", null, "Loon [Remote Rule]");
        for (const rawLine of remoteRuleSec.split("\n")) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#") || line.startsWith("[")) continue;
            const m = /,policy=([^,]+)(?:,|$)/.exec(line);
            assert.ok(m, `Loon [Remote Rule] 缺少 policy=: ${line}`);
            assert.ok(definedGroups.has(m[1]) || surgeBuiltins.has(m[1]), `Loon [Remote Rule] policy 不存在: ${m[1]}`);
        }
    }

    // Quantumult X
    {
        const qxBuiltins = new Set(["direct", "reject", "proxy"]);
        const qxLocalKeywords = new Set([
            "host", "host-suffix", "host-keyword", "host-wildcard",
            "ip-cidr", "ip6-cidr", "ip-asn", "user-agent", "final"
        ]);
        const policySec = sliceSection(qx, "\n[policy]\n", "\n[filter_remote]\n", "QX [policy]");
        const definedPolicies = new Set();
        const policyLines = [];
        for (const rawLine of policySec.split("\n")) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#") || line.startsWith(";") || line.startsWith("[")) continue;
            const m = /^(?:static|url-latency-benchmark)\s*=\s*(.+)$/.exec(line);
            assert.ok(m, `QX [policy] 行格式异常: ${line}`);
            const tokens = splitTopLevelCsv(m[1]);
            assert.ok(tokens.length > 0, `QX [policy] 缺少策略名: ${line}`);
            assert.ok(!definedPolicies.has(tokens[0]), `QX [policy] 存在重复策略组名: ${tokens[0]}`);
            definedPolicies.add(tokens[0]);
            policyLines.push([tokens[0], tokens.slice(1), line]);
        }

        const policyEdges = new Map([...definedPolicies].map(p => [p, []]));
        for (const [policyName, members, line] of policyLines) {
            for (const tok of members) {
                if (tok.includes("=")) continue;
                assert.ok(
                    definedPolicies.has(tok) || qxBuiltins.has(tok),
                    `QX [policy] 策略组 ${policyName} 引用了不存在的成员: ${tok} (${line})`
                );
                if (definedPolicies.has(tok)) policyEdges.get(policyName).push(tok);
            }
        }
        assertNoPolicyGroupCycle(policyEdges, "QuantumultX");

        const remoteSec = sliceSection(qx, "\n[filter_remote]\n", "\n[filter_local]\n", "QX [filter_remote]");
        for (const rawLine of remoteSec.split("\n")) {
            const line = rawLine.trim();
            if (!line || line.startsWith("#") || line.startsWith(";") || line.startsWith("[")) continue;
            const m = /force-policy=([^,\s]+)/.exec(line);
            assert.ok(m, `QX [filter_remote] 缺少 force-policy=: ${line}`);
            assert.ok(definedPolicies.has(m[1]) || qxBuiltins.has(m[1]), `QX [filter_remote] 目标不存在: ${m[1]}`);
        }

        const localSec = sliceSection(qx, "\n[filter_local]\n", null, "QX [filter_local]");
        const localLines = localSec.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#") && !l.startsWith(";") && !l.startsWith("["));
        assert.equal(localLines[localLines.length - 1], "final, 兜底", "QX [filter_local] 末行应为 final, 兜底");
        for (const line of localLines) {
            const parts = splitTopLevelCsv(line);
            const kw = parts[0].toLowerCase();
            assert.ok(qxLocalKeywords.has(kw), `QX [filter_local] 使用了非法/禁止关键字: ${kw} (${line})`);
            const target = parts[parts.length - 1];
            assert.ok(definedPolicies.has(target) || qxBuiltins.has(target), `QX [filter_local] 目标不存在: ${target} (${line})`);
        }
    }

    // Stash
    {
        const stashBuiltins = new Set(["DIRECT", "REJECT", "REJECT-DROP"]);
        const stashRuleOpts = new Set(["no-resolve", "no-track", "pre-matching"]);
        const stashRuleKeywords = new Set([
            "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "IP-CIDR", "IP-CIDR6",
            "RULE-SET", "AND", "OR", "NOT", "MATCH", "GEOIP"
        ]);

        const ppSec = sliceSection(stash, "\nproxy-providers:\n", "\ndns:\n", "Stash proxy-providers:");
        const proxyProviders = new Set([...ppSec.matchAll(/^  ([A-Za-z0-9_-]+):$/gm)].map(m => m[1]));

        const groupsSec = sliceSection(stash, "\nproxy-groups:\n", "\nrule-providers:\n", "Stash proxy-groups:");
        const definedGroups = new Set();
        for (const m of groupsSec.matchAll(/^  - name:\s*(.+)$/gm)) {
            const name = m[1].trim();
            assert.ok(!definedGroups.has(name), `Stash proxy-groups 存在重复策略组名: ${name}`);
            definedGroups.add(name);
        }
        const groupEdges = new Map([...definedGroups].map(g => [g, []]));
        let curGroup = null;
        for (const rawLine of groupsSec.split("\n")) {
            const nameMatch = /^  - name:\s*(.+)$/.exec(rawLine);
            if (nameMatch) {
                curGroup = nameMatch[1].trim();
                continue;
            }
            const useMatch = /^\s+use:\s*\[([^\]]+)\]/.exec(rawLine);
            if (useMatch) {
                for (const p of useMatch[1].split(",").map(s => s.trim())) {
                    assert.ok(proxyProviders.has(p), `Stash proxy-groups 引用了不存在的 proxy-provider: ${p}`);
                }
            }
            const proxiesMatch = /^\s+proxies:\s*\[([^\]]+)\]/.exec(rawLine);
            if (proxiesMatch) {
                for (const p of proxiesMatch[1].split(",").map(s => s.trim())) {
                    assert.ok(definedGroups.has(p) || stashBuiltins.has(p), `Stash proxy-groups 引用了不存在的成员: ${p}`);
                    if (curGroup && definedGroups.has(p)) groupEdges.get(curGroup).push(p);
                }
            }
        }
        assertNoPolicyGroupCycle(groupEdges, "Stash");

        const rpSec = sliceSection(stash, "\nrule-providers:\n", "\nrules:\n", "Stash rule-providers:");
        const ruleProviders = new Set([...rpSec.matchAll(/^  ([A-Za-z0-9_-]+):$/gm)].map(m => m[1]));
        const referencedProviders = new Set();

        const dnsSec = sliceSection(stash, "\ndns:\n", "\nproxy-groups:\n", "Stash dns:");
        for (const m of dnsSec.matchAll(/rule-set:([A-Za-z0-9_-]+)/g)) {
            assert.ok(ruleProviders.has(m[1]), `Stash dns 引用了不存在的 rule-provider: ${m[1]}`);
            referencedProviders.add(m[1]);
        }

        const rulesSec = sliceSection(stash, "\nrules:\n", null, "Stash rules:");
        const ruleLines = [...rulesSec.matchAll(/^\s+-\s+(.+)$/gm)].map(m => m[1].trim());
        assert.equal(ruleLines[ruleLines.length - 1], "MATCH,兜底", "Stash 末条规则应为 MATCH,兜底");
        for (const rule of ruleLines) {
            const parts = splitTopLevelCsv(rule);
            const kw = parts[0];
            assert.ok(stashRuleKeywords.has(kw), `Stash rules 使用了不支持关键字: ${kw} (${rule})`);
            if (kw === "RULE-SET") {
                assert.ok(ruleProviders.has(parts[1]), `Stash rules 引用了不存在的 rule-provider: ${parts[1]}`);
                referencedProviders.add(parts[1]);
            }
            const targetIdx = kw === "MATCH" ? 1 : 2;
            const target = parts[targetIdx];
            assert.ok(definedGroups.has(target) || stashBuiltins.has(target), `Stash rule 目标不存在: ${target} (${rule})`);
            for (const opt of parts.slice(targetIdx + 1)) {
                assert.ok(stashRuleOpts.has(opt), `Stash rule 包含不支持选项 '${opt}': ${rule}`);
            }
        }
        for (const provider of ruleProviders) {
            assert.ok(referencedProviders.has(provider), `Stash 存在未被引用的冗余 rule-provider: ${provider}`);
        }
    }

    // Egern
    {
        const egernBuiltins = new Set(["DIRECT", "REJECT", "REJECT_DROP"]);
        const groupsSec = sliceSection(egern, "\npolicy_groups:\n", "\nrules:\n", "Egern policy_groups:");
        const definedGroups = new Set();
        for (const m of groupsSec.matchAll(/^\s+name:\s*(.+)$/gm)) {
            const name = m[1].trim();
            assert.ok(!definedGroups.has(name), `Egern policy_groups 存在重复策略组名: ${name}`);
            definedGroups.add(name);
        }
        const groupEdges = new Map([...definedGroups].map(g => [g, []]));
        let curGroup = null;
        for (const rawLine of groupsSec.split("\n")) {
            const nameMatch = /^\s+name:\s*(.+)$/.exec(rawLine);
            if (nameMatch) {
                curGroup = nameMatch[1].trim();
                continue;
            }
            const polMatch = /^\s+policies:\s*\[([^\]]+)\]/.exec(rawLine);
            if (polMatch) {
                for (const p of polMatch[1].split(",").map(s => s.trim())) {
                    assert.ok(definedGroups.has(p) || egernBuiltins.has(p), `Egern policy_groups 引用了不存在的策略: ${p}`);
                    if (curGroup && definedGroups.has(p)) groupEdges.get(curGroup).push(p);
                }
            }
        }
        assertNoPolicyGroupCycle(groupEdges, "Egern");

        const rulesSec = sliceSection(egern, "\nrules:\n", null, "Egern rules:");
        const targets = [...rulesSec.matchAll(/^\s+policy:\s*(.+)$/gm)].map(m => m[1].trim());
        assert.ok(targets.length > 30, "Egern rules 数量异常");
        for (const target of targets) {
            assert.ok(definedGroups.has(target) || egernBuiltins.has(target), `Egern rules 目标不存在: ${target}`);
        }
        assert.match(rulesSec.trimEnd(), /- default:\n\s+policy: 兜底$/, "Egern 末条规则应为 default -> 兜底");
    }
});

// 2d. 全 9 端核心 real-ip / Portal 系统 DNS / .home 直连 / 私网旁路横向一致性校验
check("cross-client-parity: 全 9 端核心 real-ip、Portal/LANCache 系统解析、.home 直连与私网旁路一致", () => {
    const coreRealIpNeedles = [
        "home",
        "ntp.org",
        "time.apple.com",
        "time.windows.com",
        "captive.apple.com",
        "msftconnecttest.com",
        "msftncsi.com",
        "steamcontent.com",
        "cmpassport.com",
        "id6.me",
        "10099.com.cn",
        "localhost.ptlogin2.qq.com",
        "stun.",
        "xboxlive.com",
        "playstation.net",
        "srv.nintendo.net"
    ];
    const portalSystemNeedles = [
        "captive.apple.com",
        "msftconnecttest.com",
        "msftncsi.com",
        "lancache.steamcontent.com"
    ];

    const staticRealIpBlocks = [
        ["Surge", extractLineMatch(surge, /^(always-real-ip = .+)$/m, "Surge always-real-ip")],
        ["Surfboard", extractLineMatch(surfboard, /^(always-real-ip = .+)$/m, "Surfboard always-real-ip")],
        ["Loon", extractLineMatch(loon, /^(real-ip = .+)$/m, "Loon real-ip")],
        ["Shadowrocket", extractLineMatch(shadowrocket, /^(always-real-ip = .+)$/m, "Shadowrocket always-real-ip")],
        ["QuantumultX", extractLineMatch(qx, /^(dns_exclusion_list = .+)$/m, "QX dns_exclusion_list")],
        ["Stash", sliceSection(stash, "\n  fake-ip-filter:\n", "\nproxy-groups:\n", "Stash fake-ip-filter")],
        ["Egern", sliceSection(egern, "\nreal_ip_domains:\n", "\ndns:\n", "Egern real_ip_domains")],
        ["Clash", sliceSection(clashJs, '"fake-ip-filter": [', '"default-nameserver":', "Clash fake-ip-filter")],
        ["Concord", sliceSection(concordJs, '"fake-ip-filter": [', '"default-nameserver":', "Concord fake-ip-filter")]
    ];
    for (const [client, block] of staticRealIpBlocks) {
        for (const needle of coreRealIpNeedles) {
            assert.ok(block.includes(needle), `${client} real-ip 白名单缺少核心域名: ${needle}`);
        }
        assert.ok(
            block.includes("home.arpa") || block.includes("rule-set:private-domain"),
            `${client} real-ip 白名单缺少 home.arpa（或 rule-set:private-domain）`
        );
    }

    const systemDnsBlocks = [
        ["Surge", sliceSection(surge, "\n[Host]\n", "\n[Proxy Group]\n", "Surge [Host]")],
        ["Surfboard", sliceSection(surfboard, "\n[Host]\n", "\n[Proxy Group]\n", "Surfboard [Host]")],
        ["Loon", sliceSection(loon, "\n[Host]\n", "\n[Remote Proxy]\n", "Loon [Host]")],
        ["Shadowrocket", sliceSection(shadowrocket, "\n[Host]\n", "\n[Proxy Group]\n", "SR [Host]")],
        ["QuantumultX", sliceSection(qx, "\n[dns]\n", "\n[server_remote]\n", "QX [dns]")],
        ["Stash", sliceSection(stash, "\n  nameserver-policy:\n", "\n  proxy-server-nameserver:\n", "Stash nameserver-policy")],
        ["Egern", sliceSection(egern, "\n  forward:\n", "\nproxies: []\n", "Egern dns.forward")],
        ["Clash", sliceSection(clashJs, '"nameserver-policy":', '"rule-set:cn-domain":', "Clash nameserver-policy")],
        ["Concord", sliceSection(concordJs, '"nameserver-policy":', '"rule-set:cn-domain":', "Concord nameserver-policy")]
    ];
    for (const [client, block] of systemDnsBlocks) {
        for (const needle of [...portalSystemNeedles, "home"]) {
            assert.ok(block.includes(needle) && block.includes("system"), `${client} 系统 DNS 映射缺少 ${needle} -> system`);
        }
    }

    // 全 9 端 .home 直连规则
    assert.ok(surge.includes("DOMAIN-SUFFIX,home,DIRECT"), "Surge 缺少 .home 直连规则");
    assert.ok(surfboard.includes("DOMAIN-SUFFIX,home,DIRECT"), "Surfboard 缺少 .home 直连规则");
    assert.ok(loon.includes("DOMAIN-SUFFIX,home,DIRECT"), "Loon 缺少 .home 直连规则");
    assert.ok(shadowrocket.includes("DOMAIN-SUFFIX,home,DIRECT"), "Shadowrocket 缺少 .home 直连规则");
    assert.ok(qx.includes("host-suffix, home, direct"), "QX 缺少 .home 直连规则");
    assert.ok(stash.includes("DOMAIN-SUFFIX,home,DIRECT"), "Stash 缺少 .home 直连规则");
    assert.match(egern, /- domain_suffix:\n\s+match: home\n\s+policy: DIRECT/, "Egern 缺少 .home 直连规则");
    assert.ok(clashJs.includes('"DOMAIN-SUFFIX,home,DIRECT"'), "Clash 缺少 .home 直连规则");
    assert.ok(concordJs.includes('"DOMAIN-SUFFIX,home,DIRECT"'), "Concord 缺少 .home 直连规则");

    // 具备 skip-proxy / bypass_tunnel_proxy / excluded_routes 的 6 端私网覆盖
    for (const [client, block] of [
        ["Surge", extractLineMatch(surge, /^(skip-proxy = .+)$/m, "Surge skip-proxy")],
        ["Surfboard", extractLineMatch(surfboard, /^(skip-proxy = .+)$/m, "Surfboard skip-proxy")],
        ["Loon", extractLineMatch(loon, /^(skip-proxy = .+)$/m, "Loon skip-proxy")],
        ["Shadowrocket", extractLineMatch(shadowrocket, /^(skip-proxy = .+)$/m, "SR skip-proxy")],
        ["Egern", sliceSection(egern, "\nbypass_tunnel_proxy:\n", "\nreal_ip_domains:\n", "Egern bypass_tunnel_proxy")]
    ]) {
        for (const cidr of ["192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12", "100.64.0.0/10", "fe80::/10", "fc00::/7", "*.home"]) {
            assert.ok(block.includes(cidr), `${client} 私网旁路缺少 ${cidr}`);
        }
    }
});

// 3. README、能力矩阵与 GitHub Actions 工作流一致性检查
check("readmes: 根目录、能力矩阵与各端 README 版本及特性描述准确", () => {
    const matrixDoc = readUtf8("docs/client-capability-matrix.md").trim();
    assert.ok(matrixDoc.length > 0, "docs/client-capability-matrix.md 应存在且非空");
    for (const clientName of ["Clash", "Concord", "Stash", "Egern", "Surge", "Surfboard", "Loon", "Shadowrocket", "Quantumult X"]) {
        assert.ok(matrixDoc.includes(clientName), `能力矩阵缺少客户端条目: ${clientName}`);
    }
    assert.ok(!/(?:^|[^不])支持 `h3:\/\/`/.test(matrixDoc), "能力矩阵不应误称 Clash / Concord 支持 h3:// scheme");
    assert.ok(matrixDoc.includes("不支持 `h3://` scheme"), "能力矩阵应明确标注 Clash / Concord 不支持 h3:// scheme");
    assert.ok(matrixDoc.includes("DOMAIN-SET") && matrixDoc.includes("FILTER_REGION"), "能力矩阵应记录 Surfboard DOMAIN-SET 与 QX FILTER_REGION");
    assert.ok(matrixDoc.includes("Country-only-cn-private.mmdb"), "能力矩阵应记录 Loon 轻量化 MMDB");
    assert.ok(!matrixDoc.includes("Country-without-asn.mmdb"), "能力矩阵不应残留旧 Loon MMDB 描述");

    const rootReadme = readUtf8("README.md");
    assert.ok(!rootReadme.includes("Clash / Stash 仅分流 Apple TV+"), "根 README 不应残留旧 Apple TV+ 差异说明");
    assert.ok(!rootReadme.includes("Apple 媒体服务"), "根 README TV 说明应统一为 Apple TV+");
    assert.ok(rootReadme.includes("Apple TV+") && rootReadme.includes("HBO / Max"), "根 README 应注明 Apple TV+ 与 HBO / Max");
    assert.ok(rootReadme.includes("Copilot") && rootReadme.includes("Cursor") && rootReadme.includes("Grok"), "根 README AI 描述应覆盖 2025-2026 生态");
    assert.ok(
        rootReadme.indexOf("地区测速组") < rootReadme.indexOf("├─ 静态"),
        "根 README 主代理层级应先展示地区测速组再展示静态"
    );
    assert.ok(rootReadme.includes("Loon 与 Quantumult X 不支持隐藏"), "根 README 应注明 Loon/QX 不支持隐藏地区组");
    assert.ok(rootReadme.includes("[filter_local]") && rootReadme.includes("FILTER_REGION") && rootReadme.includes("opt-parser=true"), "根 README 应准确更新 QX 分流说明");
    assert.ok(rootReadme.includes("AWAvenue-Ads-Rule") && rootReadme.includes("DOMAIN-SET"), "根 README 应注明 AWAvenue-Ads-Rule 与 Surfboard DOMAIN-SET");
    assert.ok(rootReadme.includes("Egern") && rootReadme.includes("DNS 层拒绝"), "根 README 应将 Egern 列入 DNS 层广告拦截");
    assert.ok(rootReadme.includes("Synology（20 域名）") && rootReadme.includes("Apple TV+（8 域名）"), "根 README 应说明内联规则");
    assert.ok(rootReadme.includes("no-ipv6") && rootReadme.includes("Tunnel IPv6"), "根 README 应准确说明 QX 与 Stash IPv6 机制");
    assert.ok(rootReadme.includes("docs/client-capability-matrix.md"), "根 README 应提供能力矩阵入口");
    assert.ok(rootReadme.includes("node scripts/verify.mjs") && rootReadme.includes("node scripts/check-urls.mjs"), "根 README 应注明本地校验与外链巡检命令");
    assert.ok(rootReadme.includes("cdn.jsdmirror.com") && rootReadme.includes("403"), "根 README 应提供 cdn.jsdmirror.com 403 限流排障指引");

    const clashReadme = readUtf8("Clash/README.md");
    assert.ok(clashReadme.startsWith("# Clash\n"), "Clash README 标题应为 # Clash");
    assert.ok(clashReadme.includes("mihomo") && clashReadme.includes("1.19.27") && clashReadme.includes("1.19.34"));
    assert.ok(clashReadme.includes("Clash Party") && clashReadme.includes("FlClash"));
    assert.ok(clashReadme.includes("AWAvenue-Ads-Rule") && clashReadme.includes("CDN_PREFIX"));

    const concordReadme = readUtf8("Concord/README.md");
    for (const [label, content] of [
        ["README.md", rootReadme],
        ["docs/client-capability-matrix.md", matrixDoc],
        ["Clash/README.md", clashReadme],
        ["Concord/README.md", concordReadme],
        ["Clash/Clash_rule.js", clashJs],
        ["Concord/Concord_rule.js", concordJs]
    ]) {
        assert.ok(!/Clash\s*\/\s*Mihomo/i.test(content), `${label} 不应出现 Clash/mihomo 混合写法`);
    }
    assert.ok(concordReadme.includes("concord-net/concord"), "Concord README 应指向 concord-net/concord");
    assert.ok(!concordReadme.includes("Vialibrex/concord"), "Concord README 不应残留旧仓库 Vialibrex/concord");
    assert.ok(concordJs.includes("concord-net/concord"), "Concord_rule.js 头部注释应指向 concord-net/concord");
    assert.ok(concordReadme.includes("Concord_rule.js") && concordReadme.includes("SMART_POLICY_PRIORITY"));
    assert.ok(concordReadme.includes("AWAvenue-Ads-Rule") && concordReadme.includes("smart"));

    const surgeReadme = readUtf8("Surge/README.md");
    assert.ok(surgeReadme.includes("iOS 5.14.6+ / Mac 5.10.3+"), "Surge README 最低版本应更新为 iOS 5.14.6+ / Mac 5.10.3+");
    assert.ok(surgeReadme.includes("6.5.0+") && surgeReadme.includes("#!REQUIREMENT"));

    const surfboardReadme = readUtf8("Surfboard/README.md");
    assert.ok(surfboardReadme.includes("2.36.0+") && surfboardReadme.includes("DOMAIN-SET") && surfboardReadme.includes("#!include"));

    const egernReadme = readUtf8("Egern/README.md");
    assert.ok(egernReadme.includes("iOS / iPadOS / macOS / tvOS") && egernReadme.includes("block_quic"));

    const stashReadme = readUtf8("Stash/README.md");
    assert.ok(stashReadme.includes("iOS 3.6+") && stashReadme.includes("tvOS 3.6+"));
    assert.ok(stashReadme.includes("macOS 4.3+"));
    assert.ok(stashReadme.includes("5.0+"), "Stash README 应注明 pre-matching 的 5.0+ 版本要求");
    assert.ok(stashReadme.includes("5.1+") && stashReadme.includes("smart"));
    assert.ok(stashReadme.includes("AWAvenue-Ads-Rule"));

    const loonReadme = readUtf8("Loon/README.md");
    assert.ok(loonReadme.includes("iOS 3.2.5 (789)+") && loonReadme.includes("Country-only-cn-private.mmdb"));

    const srReadme = readUtf8("Shadowrocket/README.md");
    assert.ok(srReadme.includes("2.2.66 (2649)+") && srReadme.includes("2.2.83+"));

    const qxReadme = readUtf8("QuantumultX/README.md");
    assert.ok(qxReadme.includes("1.5.2+") && qxReadme.includes("1.5.6 (925)+"));
    assert.ok(qxReadme.includes("resource_parser_url") && qxReadme.includes("FILTER_REGION"));
});

check("workflows: verify.yml、check-urls.yml（独立脚本 + cancel-in-progress:false）、scripts/check-urls.mjs 语法与 dependabot.yml", () => {
    const dependabotYml = readUtf8(".github/dependabot.yml");
    assert.ok(dependabotYml.includes('package-ecosystem: "github-actions"'), ".github/dependabot.yml 应配置 github-actions 更新");
    assert.match(dependabotYml, /^\s+cooldown:\n\s+default-days:\s*\d+/m, ".github/dependabot.yml 应配置 cooldown.default-days");

    const checkoutPinRe = /uses:\s*actions\/checkout@[0-9a-f]{40}\b[\s\S]*?\n\s+with:\n\s+persist-credentials:\s*false\b/;
    const setupNodePinRe = /uses:\s*actions\/setup-node@[0-9a-f]{40}\b/;

    const verifyYml = readUtf8(".github/workflows/verify.yml");
    assert.match(verifyYml, /push:\n\s+branches:\s*\[main\]/, "verify.yml push 应限定 branches: [main] 避免同仓 PR 双跑");
    assert.ok(verifyYml.includes("workflow_dispatch:"), "verify.yml 应支持手动触发 workflow_dispatch");
    assert.match(verifyYml, checkoutPinRe, "verify.yml 应使用 40 位 SHA 钉死 actions/checkout 并禁用 persist-credentials");
    assert.match(verifyYml, setupNodePinRe, "verify.yml 应使用 40 位 SHA 钉死 actions/setup-node");
    assert.ok(verifyYml.includes("node-version: 26"));
    assert.ok(verifyYml.includes("contents: read"));
    assert.ok(verifyYml.includes("concurrency:"));
    assert.ok(verifyYml.includes("timeout-minutes: 10"));

    const checkUrlsYml = readUtf8(".github/workflows/check-urls.yml");
    assert.ok(checkUrlsYml.includes("schedule:"));
    assert.ok(checkUrlsYml.includes("workflow_dispatch:"));
    assert.ok(!/^\s+(push|pull_request):/m.test(checkUrlsYml), "check-urls.yml 不应在 push/pull_request 触发");
    assert.ok(checkUrlsYml.includes("cancel-in-progress: false"), "check-urls.yml 定时巡检应设 cancel-in-progress: false");
    assert.match(checkUrlsYml, checkoutPinRe, "check-urls.yml 应使用 40 位 SHA 钉死 actions/checkout 并禁用 persist-credentials");
    assert.match(checkUrlsYml, setupNodePinRe, "check-urls.yml 应使用 40 位 SHA 钉死 actions/setup-node");
    assert.ok(checkUrlsYml.includes("node-version: 26"));
    assert.ok(checkUrlsYml.includes("contents: read"));
    assert.ok(checkUrlsYml.includes("timeout-minutes: 10"));
    assert.ok(checkUrlsYml.includes("node scripts/check-urls.mjs"), "check-urls.yml 应直接调用独立脚本 scripts/check-urls.mjs");
    assert.ok(!checkUrlsYml.includes("<<'EOF'"), "check-urls.yml 不应再内嵌超长 JS heredoc");

    const checkUrlsJs = readUtf8("scripts/check-urls.mjs");
    assert.ok(checkUrlsJs.includes("raw.githubusercontent.com"), "scripts/check-urls.mjs 应检查 raw.githubusercontent.com 上游");
    assert.ok(checkUrlsJs.includes("services.nssurge.com/v1/config/validate"), "scripts/check-urls.mjs 应集成 Surge 官方在线校验 API");
    execFileSync(process.execPath, ["--check", path.join(ROOT, "scripts/check-urls.mjs")], {
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"]
    });
});

// 4. 9 端正则表达式提取与一致性格局测试（含全部重复行一致性校验）
const excludeSamples = {
    shouldExclude: [
        "剩余流量：120.5 GB",
        "到期时间：2026-12-31",
        "官网地址 example.com",
        "套餐到期: 2026-01-01",
        "已用流量 50GB / 100GB",
        "重置时间 15天",
        "加入TG群获取最新地址",
        "QQ群: 123456",
        "官方群 | 防失联",
        "客服联系",
        "订阅更新通知",
        "Expire: 30 Days",
        "Traffic Reset: 100GB",
        "Data: 100GB",
        "Remain 12.5 TB",
        "50GB / 100GB",
        "永久地址发布的通知",
        "防走丢备用链接",
        "Used: 500 MB",
        "Remain 500MB",
        "Remaining: 256.5 MB",
        "500MB / 100GB",
        "Data: 500MB",
        "维护公告 | 请更新",
        "售后工单支持",
        "使用教程",
        "续费通道",
        "发布页",
        "失联导航",
        "最新域名: a.com",
        "TG频道 @example",
        "频道: example",
        "交流群",
        "群: 12345",
        "群 | 讨论",
        "进群领福利",
        "Renew: 2026",
        "Expiration: 7 Days"
    ],
    shouldKeep: [
        "法罗群岛 01",
        "香港 | 集群 01",
        "香港 | 节点集群 | 01",
        "新加坡 | 机群 02",
        "台湾 | 機群 03",
        "群晖 NAS 01",
        "香港 | 无限流量 CN2 GIA",
        "美国 | 不限流量",
        "新加坡 | IPLC | 500GB",
        "日本 东京 1Gbps",
        "1000Mbps HK 01",
        "100M JP 01",
        "香港 BGP 01",
        "流量倍率 2x SG",
        "新加坡 2x",
        "500MB HK 01",
        "100MB/s US 01",
        "100M / 1000M TW",
        "台湾 台北 原生IP",
        "加拿大 Ontario 02",
        "Priority Transit US",
        "时间序列节点 DE",
        "有效载荷 HK 01",
        "防止拥塞 SG 01",
        "加入VIP专线 JP 01",
        "静态地址 US 01",
        "群友专线 TW 01",
        "香港 | 30DaysVPS"
    ]
};

check("regex-exclude: 9 端 excludeFilter 行为一致且全部重复行与规范主体完全一致", () => {
    const surgeStatic = extractLineMatch(surge, /^静态 = .*?policy-regex-filter=([^,]+),/m, "Surge excludeFilter");
    const surfboardStatic = extractLineMatch(surfboard, /^静态 = .*?policy-regex-filter="([^"]+)"/m, "Surfboard excludeFilter");
    const loonAll = extractLineMatch(loon, /^All = NameRegex, FilterKey = "(.+)"$/m, "Loon excludeFilter");
    const srStatic = extractLineMatch(shadowrocket, /^静态 = select,policy-regex-filter=(.+)$/m, "Shadowrocket excludeFilter");
    const qxStatic = extractLineMatch(qx, /^static = 静态, resource-tag-regex=\^All\$, server-tag-regex=([^,]+),/m, "QX excludeFilter");
    const stashFilter = extractLineMatch(stash, /^\s{4}filter:\s*'(.+)'$/m, "Stash excludeFilter");
    const egernFilterRaw = extractLineMatch(egern, /name: 静态[\s\S]*?\n\s+filter: &exclude_filter ("[^"]+")/m, "Egern excludeFilter");
    const egernFilter = JSON.parse(egernFilterRaw);
    const clashExcludeRaw = extractLineMatch(clashJs, /const excludeFilter =\s*\n\s*("[^"]+");/m, "Clash excludeFilter");
    const clashExclude = JSON.parse(clashExcludeRaw);
    const concordExcludeRaw = extractLineMatch(concordJs, /const excludeFilter =\s*\n\s*("[^"]+");/m, "Concord excludeFilter");
    const concordExclude = JSON.parse(concordExcludeRaw);

    assert.equal(concordExclude, clashExclude, "Concord 与 Clash excludeFilter 应完全一致");
    assert.ok(clashExclude.startsWith("(?i)"), "规范 excludeFilter 应以 (?i) 开头");
    const canonicalBody = clashExclude.slice(4);
    const expectedLookaheadPrefix = `(?i)^(?!.*${canonicalBody})`;

    const negativeWrapperClients = [
        ["Surge", surgeStatic],
        ["Surfboard", surfboardStatic],
        ["Loon", loonAll],
        ["Shadowrocket", srStatic],
        ["QuantumultX", qxStatic],
        ["Stash", stashFilter],
        ["Egern", egernFilter]
    ];

    for (const [client, raw] of negativeWrapperClients) {
        assert.equal(raw, `${expectedLookaheadPrefix}.*$`, `${client} excludeFilter 主体与规范不一致`);
        const re = toJsRegex(raw);
        for (const s of excludeSamples.shouldExclude) {
            assert.equal(re.test(s), false, `${client} 未排除信息节点: ${s}`);
        }
        for (const s of excludeSamples.shouldKeep) {
            assert.equal(re.test(s), true, `${client} 误杀正常节点: ${s}`);
        }
    }

    for (const [client, raw] of [["Clash", clashExclude], ["Concord", concordExclude]]) {
        const re = toJsRegex(raw);
        for (const s of excludeSamples.shouldExclude) {
            assert.equal(re.test(s), true, `${client} 未排除信息节点: ${s}`);
        }
        for (const s of excludeSamples.shouldKeep) {
            assert.equal(re.test(s), false, `${client} 误杀正常节点: ${s}`);
        }
    }

    // 校验所有重复出现的 exclude 行（Shadowrocket 20 条、QX 20 条、Loon 6 条）
    const srAllFilters = [...shadowrocket.matchAll(/policy-regex-filter=([^,\n]+)/g)].map(m => m[1]);
    assert.equal(srAllFilters.length, 20, "Shadowrocket 应提取到 20 条 policy-regex-filter");
    for (const f of srAllFilters) {
        assert.ok(f.startsWith(expectedLookaheadPrefix), `Shadowrocket 存在偏离规范的 excludeFilter: ${f.slice(0, 60)}`);
    }

    const qxAllFilters = [...qx.matchAll(/server-tag-regex=([^,\n]+)/g)].map(m => m[1]);
    assert.equal(qxAllFilters.length, 20, "Quantumult X 应提取到 20 条 server-tag-regex");
    for (const f of qxAllFilters) {
        assert.ok(f.startsWith(expectedLookaheadPrefix), `Quantumult X 存在偏离规范的 excludeFilter: ${f.slice(0, 60)}`);
    }

    const loonAllFilters = [...loon.matchAll(/NameRegex, FilterKey = "(.+)"$/gm)].map(m => m[1]);
    assert.equal(loonAllFilters.length, 6, "Loon 应提取到 6 条 [Remote Filter]");
    for (const f of loonAllFilters) {
        assert.ok(f.startsWith(expectedLookaheadPrefix), `Loon 存在偏离规范的 excludeFilter: ${f.slice(0, 60)}`);
    }
});

const regionSamples = {
    HK: ["香港 01", "九龍 02", "Hong Kong 01", "HongKong 02", "Kowloon BGP", "Tsuen Wan 01", "HKG 01", "01HK"],
    JP: ["日本 01", "東京 01", "福岡 02", "札幌 03", "京都 04", "Tokyo 01", "Osaka 02", "Narita", "Haneda", "Kyoto", "Fukuoka", "Nagoya", "Sapporo", "JPN 01", "02JP"],
    SG: ["新加坡 01", "獅城 02", "Singapore 01", "SG 01", "SGP 02", "03SG"],
    TW: ["台湾 01", "臺灣 02", "臺北 03", "臺中 04", "新竹 05", "Taipei 01", "Kaohsiung", "Taichung", "Hsinchu", "TWN 01", "04TW"],
    US: [
        "美国 01", "美東 02", "達拉斯 03", "拉斯維加斯 04", "旧金山 05", "舊金山 06",
        "洛杉矶-CA-01", "加州-CA-01", "SFO-CA-01", "硅谷 01", "俄勒冈 01", "波特兰 01", "阿什本 01",
        "Los Angeles", "Los-Angeles", "San Jose", "San Francisco", "San-Francisco", "Silicon Valley",
        "New York", "Seattle", "Dallas", "Chicago", "Fremont", "Phoenix",
        "Denver", "Atlanta", "Miami", "Oregon", "Ashburn", "Houston", "Newark",
        "USA 01", "01US", "NYC 01", "LAX 01", "SJC 01"
    ]
};
const regionNegativeSamples = [
    "HTTP2 01", "H2 01", "v2ray 01", "USB 01", "PLUS 01", "FOCUS 01", "BONUS 01",
    "STATUS 01", "TRUST 01", "CLUSTER 01", "AUS 01", "01AUS", "RUS 01", "BUS 01",
    "HKBN 01", "01JPG", "Relax 01", "Galaxy 01", "Southeast Asia SEA 01"
];

check("regex-regions: 9 端核心 5 地区（HK/JP/SG/TW/US）简繁/数字粘连正例与误杀反例一致", () => {
    const extractors = {
        Surge: code =>
            extractLineMatch(surge, new RegExp(`^${code} = .*?policy-regex-filter=([^,]+),`, "m"), `Surge ${code}`),
        Surfboard: code =>
            extractLineMatch(surfboard, new RegExp(`^${code} = .*?policy-regex-filter="([^"]+)"`, "m"), `Surfboard ${code}`),
        Loon: code =>
            extractLineMatch(loon, new RegExp(`^${code}_Filter = NameRegex, FilterKey = "(.+)"$`, "m"), `Loon ${code}`),
        Shadowrocket: code =>
            extractLineMatch(shadowrocket, new RegExp(`^${code} = url-test,policy-regex-filter=([^,]+),`, "m"), `SR ${code}`),
        QuantumultX: code =>
            extractLineMatch(qx, new RegExp(`^url-latency-benchmark = ${code}, resource-tag-regex=\\^All\\$, server-tag-regex=([^,]+),`, "m"), `QX ${code}`),
        Stash: code =>
            extractLineMatch(stash, new RegExp(`name: ${code}\\n\\s+type: url-test[\\s\\S]*?\\n\\s+filter: '([^']+)'`, "m"), `Stash ${code}`),
        Egern: code =>
            JSON.parse(
                extractLineMatch(egern, new RegExp(`name: ${code}\\n[\\s\\S]*?\\n\\s+filter: ("[^"]+")`, "m"), `Egern ${code}`)
            ),
        Clash: code =>
            JSON.parse(
                extractLineMatch(clashJs, new RegExp(`name: "${code}",\\s*\\n\\s*regex: ("[^"]+")`, "m"), `Clash ${code}`)
            ),
        Concord: code =>
            JSON.parse(
                extractLineMatch(concordJs, new RegExp(`name: "${code}",\\s*\\n\\s*regex: ("[^"]+")`, "m"), `Concord ${code}`)
            )
    };

    for (const [client, fn] of Object.entries(extractors)) {
        for (const [code, samples] of Object.entries(regionSamples)) {
            const re = toJsRegex(fn(code));
            for (const node of samples) {
                assert.equal(re.test(node), true, `${client} ${code} 未匹配样本: ${node}`);
            }
            for (const neg of regionNegativeSamples) {
                assert.equal(re.test(neg), false, `${client} ${code} 误匹配反例: ${neg}`);
            }
        }
    }
});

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

// 通用：B13 + P1-7 23 地区边界与 2-pass 互斥正反回归用例
function assertB13RegionFixtures(runMainWithMinOne, label, expectedRegionType) {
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

// 5. Clash_rule.js vm 沙箱运行回归测试
function loadClashMain(sourceOverride = clashJs) {
    const warnings = [];
    const sandbox = {
        console: {
            warn: (...args) => warnings.push(args.join(" ")),
            log: (...args) => warnings.push(args.join(" "))
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(sourceOverride, sandbox);
    return {
        main: (input, profileName) => JSON.parse(JSON.stringify(sandbox.main(input, profileName))),
        warnings
    };
}

check("clash-runtime: 正常订阅、城市识别、AWAvenue .mrs、rule 模式 fake-ip 与交叉引用", () => {
    const { main, warnings } = loadClashMain();
    const out = main({
        proxies: [
            { name: "剩余流量：10GB", type: "ss", server: "1.1.1.1", port: 443 },
            { name: "法罗群岛 01", type: "ss", server: "1.1.1.2", port: 443 },
            { name: "Kowloon BGP", type: "trojan", server: "1.1.1.3", port: 443 },
            { name: "Tsuen Wan 01", type: "ss", server: "1.1.1.4", port: 443 },
            { name: "Tokyo 01", type: "ss", server: "1.1.1.5", port: 443 },
            { name: "Sapporo 02", type: "ss", server: "1.1.1.6", port: 443 },
            { name: "São Paulo 01", type: "ss", server: "1.1.1.7", port: 443 },
            { name: "Rio 02", type: "ss", server: "1.1.1.8", port: 443 },
            { name: "CA Ontario 01", type: "ss", server: "1.1.1.9", port: 443 },
            { name: "US Priority 02", type: "ss", server: "1.1.1.10", port: 443 },
            { name: "Montreal 03", type: "ss", server: "1.1.1.11", port: 443 }
        ]
    });
    assert.equal(warnings.length, 0, `不应触发告警: ${warnings.join("; ")}`);

    const staticGroup = out["proxy-groups"].find(g => g.name === "静态");
    assert.ok(staticGroup.proxies.includes("法罗群岛 01"), "法罗群岛不应被过滤");
    assert.ok(!staticGroup.proxies.includes("剩余流量：10GB"), "信息节点应被过滤");

    assert.deepEqual(out["proxy-groups"].find(g => g.name === "HK").proxies, ["Kowloon BGP", "Tsuen Wan 01"]);
    assert.deepEqual(out["proxy-groups"].find(g => g.name === "BR").proxies, ["Rio 02", "São Paulo 01"]);
    assert.deepEqual(out["proxy-groups"].find(g => g.name === "CA").proxies, ["CA Ontario 01", "Montreal 03"]);

    assert.equal(out["rule-providers"]["ads-domain"].url, AWA_ADS_MRS_URL);
    assert.equal(out["rule-providers"]["fakeip-filter"], undefined, "不应再引用第三方 wwqgtxx fakeip-filter provider");
    assert.ok(!clashJs.includes("wwqgtxx"), "Clash_rule.js 不应残留 wwqgtxx 依赖");
    assert.deepEqual(out.sniffer["skip-domain"], ["Mijia Cloud", "+.push.apple.com"]);
    assert.equal(out.sniffer.sniff.HTTP["override-destination"], undefined);

    assert.equal(out.dns["fake-ip-filter-mode"], "rule");
    const fif = out.dns["fake-ip-filter"];
    const appleIdx = fif.indexOf("RULE-SET,apple-domain,fake-ip");
    assert.notEqual(appleIdx, -1);
    for (const topRealIp of [
        "RULE-SET,ads-domain,real-ip",
        "DOMAIN-SUFFIX,home,real-ip",
        "DOMAIN,captive.apple.com,real-ip",
        "DOMAIN-SUFFIX,cmpassport.com,real-ip",
        "DOMAIN,id6.me,real-ip",
        "DOMAIN-SUFFIX,10099.com.cn,real-ip",
        "DOMAIN-SUFFIX,3gppnetwork.org,real-ip",
        "DOMAIN-SUFFIX,steamcontent.com,real-ip",
        "DOMAIN-SUFFIX,battle.net,real-ip",
        "DOMAIN,time.apple.com,real-ip"
    ]) {
        const idx = fif.indexOf(topRealIp);
        assert.ok(idx !== -1 && idx < appleIdx, `Clash fake-ip-filter 顶置项 ${topRealIp} 须位于 apple-domain,fake-ip 之前`);
    }
    assert.ok(!fif.some(r => /^DOMAIN-WILDCARD,\*,/i.test(r) || r.includes("Mijia Cloud")), "Clash fake-ip-filter 不得包含裸 * 或含空格域名");
    assert.ok(appleIdx < fif.indexOf("RULE-SET,cn-domain,real-ip"));
    assert.equal(fif[fif.length - 1], "MATCH,fake-ip");

    // P0-8 & P1-2: nameserver-policy Portal/LANCache/.home -> system://，全部 9 个 NTP -> CN_DNS_PLAIN，rules 含 .home
    const nsp = out.dns["nameserver-policy"];
    for (const sysKey of ["rule-set:private-domain", "+.home", "captive.apple.com", "+.msftconnecttest.com", "+.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.deepEqual(nsp[sysKey], ["system://"], `Clash nameserver-policy ${sysKey} 应指向 system://`);
    }
    for (const ntpKey of ["+.ntp.org", "time.windows.com", "time.apple.com", "time.asia.apple.com", "time.android.com", "time.nist.gov", "ntp.aliyun.com", "ntp.tencent.com", "ntp.ntsc.ac.cn"]) {
        assert.deepEqual(nsp[ntpKey], ["223.5.5.5", "119.29.29.29"], `Clash nameserver-policy NTP ${ntpKey} 应走国内明文 IP`);
    }
    assert.ok(out.rules.includes("DOMAIN-SUFFIX,home,DIRECT"), "Clash rules 应包含 DOMAIN-SUFFIX,home,DIRECT");

    assert.equal(out.proxies.find(p => p.name === "Kowloon BGP")["client-fingerprint"], "chrome");
    assert.equal(out.proxies.find(p => p.name === "法罗群岛 01")["client-fingerprint"], undefined);

    assertScriptCrossReferences(out, "Clash");
});

check("clash-runtime: B11/P1-1 anytls 指纹、reject/dns/rematch 虚拟出站排除、空 reality-opts 与 P0-3 严格 DNS 域名清洗", () => {
    const { main } = loadClashMain();
    const out = main({
        proxies: [
            { name: "AnyTLS 01", type: "anytls", server: "1.1.1.1", port: 443, password: "p" },
            { name: "VLESS Empty Reality", type: "vless", server: "1.1.1.2", port: 80, uuid: "u", "reality-opts": {} },
            { name: "VLESS Real Reality", type: "vless", server: "1.1.1.3", port: 443, uuid: "u", "reality-opts": { "public-key": "abc" } },
            { name: "MyDirect", type: "direct" },
            { name: "MyReject", type: "reject" },
            { name: "MyDns", type: "dns" },
            { name: "MyRematch", type: "rematch" }
        ],
        dns: {
            "fake-ip-filter-mode": "rule",
            "fake-ip-filter": [
                "DOMAIN-SUFFIX,valid.sub.example,real-ip",
                "IP-CIDR,1.2.3.4/32,real-ip",
                "DOMAIN-SUFFIX,a..bad.example,real-ip",
                "DOMAIN,bad.trail.,real-ip"
            ],
            "nameserver-policy": {
                "time*.com,*a.com,+,+.,a.com.,a..com,a.+.com,ok.example.com": ["223.5.5.5"]
            }
        }
    });
    const byName = new Map(out.proxies.map(p => [p.name, p]));
    assert.equal(byName.get("AnyTLS 01")["client-fingerprint"], "chrome", "anytls 应补全 chrome 指纹");
    assert.equal(byName.get("AnyTLS 01")["ip-version"], "dual");
    assert.equal(byName.get("VLESS Empty Reality")["client-fingerprint"], undefined, "空 reality-opts 且无 tls 不应加指纹");
    assert.equal(byName.get("VLESS Real Reality")["client-fingerprint"], "chrome", "非空 reality public-key 应补全 chrome 指纹");
    assert.equal(byName.get("MyDirect")["ip-version"], undefined, "direct 不应注入 ip-version");
    assert.equal(byName.get("MyReject")["ip-version"], undefined, "reject 不应注入 ip-version");
    assert.equal(byName.get("MyDns")["ip-version"], undefined, "dns 不应注入 ip-version");
    assert.equal(byName.get("MyRematch")["ip-version"], undefined, "rematch 虚拟出站不应注入 ip-version");
    assert.ok(!out["proxy-groups"].find(g => g.name === "静态").proxies.includes("MyRematch"), "rematch 不应进入静态节点池");

    // P0-3 & P0-4: 订阅合法条目置于 apple-domain,fake-ip 之前，非法非域名规则与非法 DomainTrie 均被清洗
    const fif = out.dns["fake-ip-filter"];
    const validSubIdx = fif.indexOf("DOMAIN-SUFFIX,valid.sub.example,real-ip");
    assert.ok(validSubIdx !== -1 && validSubIdx < fif.indexOf("RULE-SET,apple-domain,fake-ip"), "合法订阅 fake-ip-filter 应位于 apple-domain,fake-ip 之前");
    assert.ok(!fif.some(r => r.includes("1.2.3.4/32") || r.includes("a..bad.example") || r.includes("bad.trail.")), "P0-3 Clash fake-ip-filter 应拒绝非域名规则与非法域名模式");
    assert.deepEqual(out.dns["nameserver-policy"]["ok.example.com"], ["223.5.5.5"], "P0-3 合法 nameserver-policy 域名键应保留");
    for (const bad of ["time*.com", "*a.com", "+", "+.", "a.com.", "a..com", "a.+.com"]) {
        assert.equal(out.dns["nameserver-policy"][bad], undefined, `P0-3 非法 nameserver-policy 键应清洗: ${bad}`);
    }
});

check("clash-runtime: A5 入站与 sub-rules 清洗、B1 geo-auto-update、B2 扩展指纹规范化与补全", () => {
    const { main } = loadClashMain();
    const out = main({
        "geo-auto-update": true,
        "sub-rules": { inner: ["MATCH,DIRECT"] },
        proxies: [
            { name: "HK", type: "ss", server: "1.1.1.1", port: 443 },
            { name: "FPOld", type: "trojan", server: "1.1.1.2", port: 443, password: "p", "client-fingerprint": "chrome_psk" },
            { name: "FP120", type: "trojan", server: "1.1.1.3", port: 443, password: "p", "client-fingerprint": "chrome120" },
            { name: "SnellPlain", type: "snell", server: "1.1.1.4", port: 443, psk: "p", version: 4 },
            { name: "SnellST", type: "snell", server: "1.1.1.5", port: 443, psk: "p", version: 6, "obfs-opts": { mode: "shadow-tls", host: "a.test", password: "s", version: 3 } },
            { name: "XhttpDS", type: "vless", server: "1.1.1.6", port: 80, uuid: "u", network: "xhttp", "xhttp-opts": { "download-settings": { tls: true, "client-fingerprint": "randomized" } } },
            { name: "XhttpDSTls", type: "vless", server: "1.1.1.7", port: 80, uuid: "u", network: "xhttp", "xhttp-opts": { "download-settings": { tls: true } } }
        ],
        listeners: [
            { name: "l1", type: "mixed", port: 7891, rule: "inner", proxy: "HK" },
            { name: "l2", type: "socks", port: 7892, proxy: "GoneGroup" },
            { name: "l3", type: "http", port: 7893, proxy: "主代理" }
        ],
        tunnels: [
            "tcp,127.0.0.1:6553,1.1.1.1:53,HK",
            "udp,127.0.0.1:6554,1.1.1.1:53,GoneGroup",
            { network: ["tcp"], address: "127.0.0.1:6555", target: "1.1.1.1:53", proxy: "HK" },
            { network: ["udp"], address: "127.0.0.1:6556", target: "1.1.1.1:53", proxy: "GoneGroup" }
        ]
    });

    assert.equal(out["geo-auto-update"], false, "应显式关闭冗余的 geo-auto-update");
    assert.equal(out["sub-rules"], undefined, "sub-rules 应被删除");
    assert.equal(out.listeners[0].rule, undefined, "悬空 listener.rule 应被删除");
    assert.equal(out.listeners[0].proxy, "节点·HK", "listener.proxy 应同步改名映射");
    assert.equal(out.listeners[1].proxy, undefined, "悬空 listener.proxy 应被删除");
    assert.equal(out.listeners[2].proxy, "主代理", "合法策略组引用应保留");
    assert.equal(out.tunnels[0], "tcp,127.0.0.1:6553,1.1.1.1:53,节点·HK", "字符串 tunnel 改名引用应同步");
    assert.equal(out.tunnels[1], "udp,127.0.0.1:6554,1.1.1.1:53", "字符串 tunnel 悬空 proxy 应剥离");
    assert.equal(out.tunnels[2].proxy, "节点·HK", "对象 tunnel 改名引用应同步");
    assert.equal(out.tunnels[3].proxy, undefined, "对象 tunnel 悬空 proxy 应删除");

    const byName = new Map(out.proxies.map(p => [p.name, p]));
    assert.equal(byName.get("FPOld")["client-fingerprint"], "chrome");
    assert.equal(byName.get("FP120")["client-fingerprint"], "chrome120");
    assert.equal(byName.get("SnellPlain")["client-fingerprint"], undefined, "无 TLS 混淆的 snell 不应加指纹");
    assert.equal(byName.get("SnellST")["client-fingerprint"], "chrome", "shadow-tls snell 应补全 chrome 指纹");
    assert.equal(byName.get("XhttpDS")["xhttp-opts"]["download-settings"]["client-fingerprint"], "random");
    assert.equal(byName.get("XhttpDSTls")["xhttp-opts"]["download-settings"]["client-fingerprint"], "chrome", "非 TLS 上行 + TLS download-settings 应补全 chrome 指纹");
});

check("clash-runtime: A4/A5/B1/B2/B3 默认锁定海外 DoH、INHERIT_SUB_DNS 裸标志归一化与 carriedRuleProviders 清洗", () => {
    const { main } = loadClashMain();

    // A5: 默认 INHERIT_SUB_DNS = false 锁定脚本内置海外代理 DoH，proxy-server-nameserver 默认 CN_DNS_DOH
    const outLocked = main({
        proxies: [{ name: "香港 01", type: "ss", server: "1.1.1.2", port: 443 }],
        dns: {
            nameserver: ["https://sub-leak.example/dns-query"]
        }
    });
    assert.deepEqual(
        outLocked.dns.nameserver,
        ["https://1.1.1.1/dns-query#主代理", "https://8.8.8.8/dns-query#主代理"],
        "默认 INHERIT_SUB_DNS=false 应锁定内置海外代理 DoH"
    );
    assert.deepEqual(
        outLocked.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"],
        "默认 proxy-server-nameserver 应为国内 IP-DoH"
    );

    // A4 + A5 + B1 + B2 + B5: patch INHERIT_SUB_DNS = true 测订阅继承、裸标志归一化、proxyRenames 优先与 carriedRuleProviders proxy 清洗
    const patchedInherit = clashJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    assert.notEqual(patchedInherit, clashJs, "Clash_rule.js 应包含 INHERIT_SUB_DNS 常量");
    const { main: mainInherit } = loadClashMain(patchedInherit);

    const out1 = mainInherit({
        proxies: [
            { name: "JP", type: "ss", server: "1.1.1.1", port: 443 },
            { name: "香港 01", type: "ss", server: "1.1.1.2", port: 443 },
            { name: "MyDirect", type: "direct" }
        ],
        "rule-providers": {
            "sub-nodes": { type: "http", behavior: "domain", url: "https://example.com/nodes.yaml", path: "./sub.yaml", proxy: "JP" },
            "sub-bad-proxy": { type: "http", behavior: "domain", url: "https://example.com/bad.yaml", path: "./bad.yaml", proxy: "RULES" },
            "sub-dangling-proxy": { type: "http", behavior: "domain", url: "https://example.com/d.yaml", path: "./d.yaml", proxy: "NoSuchGroup" }
        },
        dns: {
            nameserver: [
                "https://1.1.1.1/dns-query#h3&disable-ipv6&disable-qtype-65",
                "https://8.8.8.8/dns-query#%E9%A6%99%E6%B8%AF%2001",
                "https://9.9.9.9/dns-query#JP",
                "https://1.0.0.1/dns-query#MyDirect",
                "https://4.2.2.1/dns-query#respect-rules"
            ],
            "proxy-server-nameserver": [
                "https://223.5.5.5/dns-query#h3&主代理&respect-rules"
            ],
            "nameserver-policy": {
                "geosite:cn,private": ["223.5.5.5"],
                "rule-set:unknown,+.ok.example.com,*": ["223.5.5.5"]
            },
            "proxy-server-nameserver-policy": {
                "rule-set:sub-nodes,sub-bad-proxy,sub-dangling-proxy,+.node.example.com,geosite:cn": ["223.5.5.5#h3&主代理"]
            }
        }
    });

    assert.ok(
        out1.dns.nameserver.includes("https://1.1.1.1/dns-query#h3=true&disable-ipv6=true&disable-qtype-65=true"),
        "A4 裸 # 布尔标志应归一化为 =true"
    );
    assert.ok(out1.dns.nameserver.includes("https://8.8.8.8/dns-query#%E9%A6%99%E6%B8%AF%2001"), "百分号编码合法节点名应保留");
    assert.ok(
        out1.dns.nameserver.some(s => s.startsWith("https://9.9.9.9/dns-query#") && decodeURIComponent(s.split("#")[1]) === "节点·JP"),
        "B5 proxyRenames 优先：指向被改名节点的引用应改写为 节点·JP"
    );
    assert.ok(out1.dns.nameserver.includes("https://1.0.0.1/dns-query#MyDirect"), "type: direct 节点引用应保留");
    assert.ok(out1.dns.nameserver.includes("https://4.2.2.1/dns-query#RULES"), "A4 #respect-rules 应归一化为 #RULES");
    assert.deepEqual(
        out1.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query#h3=true"],
        "stripProxyRefs 应将 #h3 归一化为 #h3=true 并剔除代理与 respect-rules"
    );

    assert.equal(out1.dns["nameserver-policy"]["geosite:cn,private"], undefined, "geosite 逗号段应整段丢弃");
    assert.deepEqual(out1.dns["nameserver-policy"]["+.ok.example.com"], ["223.5.5.5"], "混合段仅保留安全域名");
    assert.deepEqual(out1.dns["proxy-server-nameserver-policy"]["+.node.example.com"], ["223.5.5.5#h3=true"]);
    assert.deepEqual(out1.dns["proxy-server-nameserver-policy"]["rule-set:sub-nodes,sub-bad-proxy,sub-dangling-proxy"], ["223.5.5.5#h3=true"]);
    assert.equal(out1["rule-providers"]["sub-nodes"].proxy, "节点·JP", "B5 carriedRuleProviders.proxy 应同步 proxyRenames");
    assert.equal(out1["rule-providers"]["sub-bad-proxy"].proxy, undefined, "B5 非出站内建名 RULES 应从 provider.proxy 清除");
    assert.equal(out1["rule-providers"]["sub-dangling-proxy"].proxy, undefined, "B5 悬空 provider.proxy 应清除");

    // B3: 唯一搬运的 provider 为 type: file 被丢弃后，空的 proxy-server-nameserver-policy 应被删除
    const out2 = main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }],
        "rule-providers": {
            "local-file": { type: "file", behavior: "domain", path: "./local.yaml" }
        },
        dns: {
            "proxy-server-nameserver": ["223.5.5.5"],
            "proxy-server-nameserver-policy": {
                "rule-set:local-file": ["223.5.5.5"]
            }
        }
    });
    assert.equal(out2["rule-providers"]["local-file"], undefined, "type: file provider 不应搬运");
    assert.equal(out2.dns["proxy-server-nameserver-policy"], undefined, "清空后的 proxy-server-nameserver-policy 应删除");
});

check("clash-runtime: 全节点被过滤时 静态 填充 REJECT 占位且无空 proxies", () => {
    const { main, warnings } = loadClashMain();
    const out = main({
        proxies: [
            { name: "剩余流量：10GB", type: "ss", server: "1.1.1.1", port: 443 },
            { name: "到期时间：2026-12-31", type: "ss", server: "1.1.1.2", port: 443 }
        ]
    });
    const staticGroup = out["proxy-groups"].find(g => g.name === "静态");
    assert.deepEqual(staticGroup.proxies, ["REJECT"]);
    for (const g of out["proxy-groups"]) {
        assert.ok(Array.isArray(g.proxies) && g.proxies.length > 0, `组 ${g.name} 不应为空`);
    }
    assert.ok(warnings.some(w => w.includes("REJECT")), "应发出 REJECT 占位告警");
});

check("clash-runtime: subDNS.hosts 正确迁移至顶层 params.hosts（顶层已有键优先）", () => {
    const { main } = loadClashMain();

    const out1 = main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }],
        dns: { hosts: { "sub.example": "10.0.0.1" } }
    });
    assert.equal(out1.dns.hosts, undefined, "params.dns.hosts 不应存在");
    assert.deepEqual(out1.hosts, { "sub.example": "10.0.0.1" });

    const out2 = main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }],
        dns: { hosts: {} }
    });
    assert.equal(out2.dns.hosts, undefined);
    assert.equal(out2.hosts, undefined, "空 subDNS.hosts 不应生成顶层 hosts");

    const out3 = main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }],
        hosts: { "shared.example": "9.9.9.9", "top.example": "8.8.8.8" },
        dns: { hosts: { "shared.example": "1.1.1.1", "sub.example": "2.2.2.2" } }
    });
    assert.deepEqual(out3.hosts, {
        "shared.example": "9.9.9.9",
        "top.example": "8.8.8.8",
        "sub.example": "2.2.2.2"
    });
});

check("clash-runtime: IPv6 默认开启，订阅显式关闭（含 dns.ipv6:true 冲突）与开启均被尊重", () => {
    const { main } = loadClashMain();
    const base = { proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }] };

    const out1 = main(JSON.parse(JSON.stringify(base)));
    assert.equal(out1.ipv6, true, "未指定时 IPv6 应默认开启");
    assert.equal(out1.dns.ipv6, true, "DNS IPv6 应跟随全局默认开启");
    assert.equal(out1.dns["fake-ip-range6"], "fdfe:dcba:9876::/64", "默认开启时应输出 IPv6 fake-ip 段");

    const out2 = main(Object.assign(JSON.parse(JSON.stringify(base)), { ipv6: false, dns: { ipv6: true } }));
    assert.equal(out2.ipv6, false, "订阅显式关闭应被尊重");
    assert.equal(out2.dns.ipv6, false, "B9 ipv6:false 时不应保留 dns.ipv6:true");
    assert.equal(out2.dns["fake-ip-range6"], undefined, "B9 ipv6:false 时不应输出 fake-ip-range6");

    const out3 = main(Object.assign(JSON.parse(JSON.stringify(base)), { ipv6: true, "rule-providers": null }));
    assert.equal(out3.ipv6, true, "订阅显式开启应被尊重，非对象 rule-providers 不应抛错");
});

check("clash-runtime: B5/P1-1 dialer-proxy（proxyRenames/间接自环/ntp.dialer-proxy/非出站名）与成环校正", () => {
    const { main } = loadClashMain();
    const out = main({
        ntp: { enable: true, server: "time.apple.com", "dialer-proxy": "HK" },
        proxies: [
            { name: "A", type: "ss", server: "1.1.1.1", port: 443, "dialer-proxy": "B" },
            { name: "B", type: "ss", server: "1.1.1.2", port: 443, "dialer-proxy": "A" },
            { name: "D", type: "ss", server: "1.1.1.3", port: 443, "dialer-proxy": "Gone" },
            { name: "E", type: "ss", server: "1.1.1.4", port: 443, "dialer-proxy": "A" },
            { name: "G", type: "ss", server: "1.1.1.5", port: 443, "dialer-proxy": "主代理" },
            { name: "SelfStatic", type: "ss", server: "1.1.1.8", port: 443, "dialer-proxy": "静态" },
            { name: "NonOutRules", type: "ss", server: "1.1.1.9", port: 443, "dialer-proxy": "RULES" },
            { name: "NonOutReject", type: "ss", server: "1.1.1.10", port: 443, "dialer-proxy": "REJECT-DROP" },
            { name: "NonOutPass", type: "ss", server: "1.1.1.11", port: 443, "dialer-proxy": "PASS" },
            { name: "OkDirect", type: "ss", server: "1.1.1.12", port: 443, "dialer-proxy": "DIRECT" },
            { name: "HK", type: "ss", server: "1.1.1.6", port: 443 },
            { name: "HK 02", type: "ss", server: "1.1.1.13", port: 443, "dialer-proxy": "HK" },
            { name: "HK 03", type: "ss", server: "1.1.1.14", port: 443, "dialer-proxy": "主代理" },
            { name: "Z", type: "ss", server: "1.1.1.7", port: 443, "dialer-proxy": "HK" }
        ]
    });
    const byName = new Map(out.proxies.map(proxy => [proxy.name, proxy]));

    assert.equal(out.ntp["dialer-proxy"], "节点·HK", "P1-1 ntp.dialer-proxy 应同步 proxyRenames 重写");
    assert.equal(byName.get("A")["dialer-proxy"], undefined, "A↔B 环应断开");
    assert.equal(byName.get("B")["dialer-proxy"], undefined, "A↔B 环应断开");
    assert.equal(byName.get("D")["dialer-proxy"], undefined, "悬空引用应删除");
    assert.equal(byName.get("E")["dialer-proxy"], "A", "有效引用应保留");
    assert.equal(byName.get("G")["dialer-proxy"], "主代理", "非地区落地节点指向 主代理 的合法链式代理应保留");
    assert.equal(byName.get("HK 03")["dialer-proxy"], undefined, "P1-1 HK 03 -> 主代理 -> HK -> HK 03 间接自环应断开");
    assert.equal(byName.get("SelfStatic")["dialer-proxy"], undefined, "B5 经 静态 组直接成员形成的自环应断开");
    assert.equal(byName.get("NonOutRules")["dialer-proxy"], undefined, "B5 非出站内建名 RULES 应剔除");
    assert.equal(byName.get("NonOutReject")["dialer-proxy"], undefined, "B5 非出站内建名 REJECT-DROP 应剔除");
    assert.equal(byName.get("NonOutPass")["dialer-proxy"], undefined, "B5 非出站内建名 PASS 应剔除");
    assert.equal(byName.get("OkDirect")["dialer-proxy"], "DIRECT", "合法出站内建名 DIRECT 应保留");
    assert.equal(byName.get("Z")["dialer-proxy"], "节点·HK", "B5 存在 HK 地区组时仍应优先按 proxyRenames 重写为 节点·HK");
    assert.equal(byName.get("HK 02")["dialer-proxy"], "节点·HK", "B5 HK 02 引用被改名节点 HK 时应指向 节点·HK");
    assert.ok(byName.has("节点·HK"), "与保留名冲突的节点应改名");

    const outNtpBad = main({
        ntp: { enable: true, "dialer-proxy": "GoneGroup" },
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }]
    });
    assert.equal(outNtpBad.ntp["dialer-proxy"], undefined, "P1-1 悬空 ntp.dialer-proxy 应清理");
});

check("clash-runtime: P0-1 ss TLS 插件顶层指纹、PREFER_H3=true、name-cert-verify 与 D2 BLOCK_QUIC", () => {
    const { main } = loadClashMain();
    const out = main({
        proxies: [
            { name: "SS-ST", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p", plugin: "shadow-tls", "plugin-opts": { host: "a.test", password: "s", version: 3 } },
            { name: "SS-ST-Keep", type: "ss", server: "1.1.1.4", port: 443, cipher: "aes-128-gcm", password: "p", "client-fingerprint": "safari", plugin: "shadow-tls", "plugin-opts": { host: "a.test", password: "s", version: 3 } },
            { name: "SS-JLS", type: "ss", server: "1.1.1.2", port: 443, cipher: "aes-128-gcm", password: "p", "client-fingerprint": "chrome_psk", plugin: "jls", "plugin-opts": { host: "a.test" } },
            { name: "SS-Restls", type: "ss", server: "1.1.1.3", port: 443, cipher: "aes-128-gcm", password: "p", "client-fingerprint": "randomized", plugin: "restls", "plugin-opts": { host: "a.test" } }
        ]
    });
    const byName = new Map(out.proxies.map(p => [p.name, p]));
    assert.equal(byName.get("SS-ST")["client-fingerprint"], "chrome", "P0-1 ss shadow-tls 应写入顶层 client-fingerprint: chrome");
    assert.equal(byName.get("SS-ST")["plugin-opts"]["client-fingerprint"], undefined, "P0-1 ss shadow-tls 不应写入无效的 plugin-opts.client-fingerprint");
    assert.equal(byName.get("SS-ST-Keep")["client-fingerprint"], "safari", "P0-1 ss 已有顶层指纹不应被覆盖");
    assert.equal(byName.get("SS-JLS")["client-fingerprint"], "chrome", "P0-1 ss jls 顶层废弃 chrome_psk 应规范化为 chrome");
    assert.equal(byName.get("SS-Restls")["client-fingerprint"], "random", "P0-1 ss restls 顶层 randomized 应规范化为 random");

    const patchedH3 = clashJs
        .replace(/const PREFER_H3 = false;/, "const PREFER_H3 = true;")
        .replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const outH3 = loadClashMain(patchedH3).main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }],
        dns: { nameserver: ["https://8.8.8.8/dns-query#name-cert-verify&h3"] }
    });
    assert.equal(outH3.dns["prefer-h3"], true, "PREFER_H3=true 应输出 dns.prefer-h3: true");
    assert.ok(!outH3.dns.nameserver.some(s => s.includes("name-cert-verify=true")), "P1-1 字符串键 name-cert-verify 不应被误归一化为 =true");

    const patchedQuic = clashJs.replace(/const BLOCK_QUIC = false;/, "const BLOCK_QUIC = true;");
    assert.notEqual(patchedQuic, clashJs);
    const outQuic = loadClashMain(patchedQuic).main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }]
    });
    const quicRule = "AND,((DST-PORT,443),(NETWORK,udp),(NOT,((RULE-SET,cn-domain)))),REJECT-DROP";
    const quicIdx = outQuic.rules.indexOf(quicRule);
    const ytIdx = outQuic.rules.indexOf("RULE-SET,youtube-domain,YouTube");
    assert.notEqual(quicIdx, -1, "D2 BLOCK_QUIC=true 应输出含 NOT,((RULE-SET,cn-domain)) 的 REJECT-DROP 规则");
    assert.ok(quicIdx < ytIdx, "D2 QUIC 阻断规则须位于 youtube-domain 之前");
});

check("clash-runtime: 拒绝含 proxy-providers 的订阅", () => {
    const { main } = loadClashMain();
    assert.throws(
        () =>
            main({
                "proxy-providers": { sub: { url: "https://example.com" } },
                proxies: []
            }),
        /proxy-providers/
    );
});

check("clash-runtime: REGION_MIN_NODES=0 下限保护不会产生空地区组", () => {
    const patched = clashJs.replace(/const REGION_MIN_NODES = \d+;/, "const REGION_MIN_NODES = 0;");
    assert.notEqual(patched, clashJs);
    const { main } = loadClashMain(patched);
    const out = main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }]
    });
    const regionGroups = out["proxy-groups"].filter(g => g.type === "url-test");
    assert.equal(regionGroups.length, 1, "只应建有至少 1 个匹配节点的 HK 组");
    assert.deepEqual(regionGroups[0].proxies, ["HK 01"]);
});

check("clash-runtime: 23 地区扩展城市、circle/128 + Qure 图标与 B13 正反用例", () => {
    const extraNodes = [
        "Abu Dhabi 01", "Buenos Aires 01", "Perth 01", "Dhaka 01", "São Paulo 01",
        "Montreal 01", "Munich 01", "Lyon 01", "Edinburgh 01", "Kowloon 01",
        "Surabaya 01", "印度尼西亚 01", "New Delhi 01", "Nagoya 01", "Seoul 01",
        "Kuala Lumpur 01", "Rotterdam 01", "Cebu 01", "SG 01", "Chiang Mai 01",
        "Ankara 01", "Hsinchu 01", "Miami 01", "Hanoi 01"
    ];
    const proxies = extraNodes.map((name, i) => ({
        name,
        type: "ss",
        server: `1.1.2.${i + 1}`,
        port: 443
    }));
    const patched = clashJs.replace(/const REGION_MIN_NODES = \d+;/, "const REGION_MIN_NODES = 1;");
    const { main } = loadClashMain(patched);
    const out = main({ proxies });
    const byRegion = new Map(
        out["proxy-groups"]
            .filter(g => g.type === "url-test")
            .map(g => [g.name, g.proxies])
    );
    assert.equal(byRegion.size, 23, "23 个地区应全部建组");
    assert.deepEqual(byRegion.get("ID"), ["Surabaya 01", "印度尼西亚 01"]);
    assert.deepEqual(byRegion.get("IN"), ["New Delhi 01"]);
    assert.deepEqual(byRegion.get("KR"), ["Seoul 01"]);
    assert.deepEqual(byRegion.get("MY"), ["Kuala Lumpur 01"]);
    assert.deepEqual(byRegion.get("BR"), ["São Paulo 01"]);
    assert.ok(!clashJs.includes("circle-flags"), "Clash_rule.js 不应残留 circle-flags");
    for (const g of out["proxy-groups"]) {
        if (g.type === "url-test") {
            assert.equal(
                g.icon,
                `${FLAG_ICON_BASE}/${g.name.toLowerCase()}.png`,
                `Clash 地区组 ${g.name} 图标未使用 circle/128 PNG`
            );
        } else {
            assert.ok(
                g.icon.startsWith("https://cdn.jsdmirror.com/gh/Koolson/Qure@master/IconSet/Color/") &&
                    g.icon.endsWith(".png"),
                `Clash 非地区组 ${g.name} 应保留 Qure PNG 图标`
            );
        }
    }

    assertB13RegionFixtures(main, "Clash", "url-test");
});


// 6. Concord_rule.js（继承式）契约与运行时回归测试
function loadConcord(source = concordJs) {
    const warnings = [];
    const sandbox = {
        console: {
            warn: (...args) => warnings.push(args.join(" ")),
            log: (...args) => warnings.push(args.join(" "))
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox);
    return {
        main: (input, profileName) => JSON.parse(JSON.stringify(sandbox.main(input, profileName))),
        warnings
    };
}

const C_OK = { name: "OK", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" };

check("concord-contract: 不兼容告警源被静默清除（含 A3 丢弃 ts://、B5 保留 ECH、B6 保留 chrome120、B9 剔除 lgbm/smart-collector）", () => {
    const patchedInherit = concordJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    assert.notEqual(patchedInherit, concordJs, "Concord_rule.js 应包含 INHERIT_SUB_DNS 常量");
    const { main, warnings } = loadConcord(patchedInherit);
    const out = main({
        proxies: [
            C_OK,
            { name: "TS", type: "tailscale", server: "x", port: 1 },
            { name: "ET", type: "easytier", server: "x", port: 1 },
            { name: "KP", type: "vmess", server: "x", port: 1, uuid: "u", cipher: "auto", network: "kcp" },
            { name: "ST", type: "vless", server: "x", port: 1, uuid: "u", "restls-opts": { password: "p" } },
            { name: "PL", type: "ss", server: "x", port: 1, cipher: "aes-128-gcm", password: "p", plugin: "kcptun" },
            { name: "FP", type: "trojan", server: "x", port: 443, password: "p", "client-fingerprint": "chrome_psk" },
            { name: "FP120", type: "trojan", server: "x", port: 443, password: "p", "client-fingerprint": "chrome120" },
            { name: "XD", type: "vless", server: "x", port: 1, uuid: "u", network: "xhttp", "xhttp-opts": { "download-settings": { "restls-opts": { password: "p" } } } },
            { name: "XF", type: "vless", server: "x", port: 1, uuid: "u", tls: true, network: "xhttp", "xhttp-opts": { "download-settings": { "client-fingerprint": "randomized" } } },
            { name: "XF120", type: "vless", server: "x", port: 1, uuid: "u", tls: true, network: "xhttp", "xhttp-opts": { "download-settings": { "client-fingerprint": "chrome120" } } },
            { name: "MU", type: "mieru", server: "x", port: 1, transport: "UDP", username: "u", password: "p", "dialer-proxy": "OK" },
            { name: "RE", type: "vless", server: "x", port: 1, uuid: "u", network: "ws", "reality-opts": {} },
            { name: "RH", type: "vless", server: "x", port: 1, uuid: "u", tls: true, network: "httpupgrade", "reality-opts": { "public-key": "A".repeat(43) } },
            { name: "HO", type: "hysteria", server: "x", port: 1, up: "10", down: "50", "obfs-protocol": "faketcp" },
            { name: "H2R", type: "hysteria2", server: "x", port: 1, password: "p", ports: "1000-2000", "realm-opts": { enable: true, "server-url": "https://r.test" } },
            { name: "H2D", type: "hysteria2", server: "x", port: 1, password: "p", "dialer-proxy": "OK", "realm-opts": { enable: true, "server-url": "https://r.test" } },
            { name: "H2OFF", type: "hysteria2", server: "x", port: 1, password: "p", ports: "1000-2000", "dialer-proxy": "OK", "realm-opts": { enable: false } },
            { name: "SN6", type: "snell", server: "x", port: 1, psk: "short", version: 6 },
            { name: "SN6O", type: "snell", server: "x", port: 1, psk: "psk-12-bytes!!", version: 6, "obfs-opts": { mode: "tls" } },
            { name: "SNR", type: "snell", server: "x", port: 1, psk: "p", version: 4, "obfs-opts": { mode: "restls" } },
            { name: "SNU", type: "snell", server: "x", port: 1, psk: "p", version: 1, udp: true },
            { name: "SNC", type: "ss", server: "x", port: 1, cipher: "made-up-cipher", password: "p" },
            { name: "SNE", type: "ss", server: "x", port: 1, cipher: "aes-128-gcm", password: "p", plugin: "v2ray-plugin", "plugin-opts": { mode: "websocket", tls: true, "ech-opts": { enable: true } } },
            { name: "SNEOFF", type: "ss", server: "x", port: 1, cipher: "aes-128-gcm", password: "p", plugin: "v2ray-plugin", "plugin-opts": { mode: "websocket", tls: true, "ech-opts": { enable: false } } },
            { name: "OVPN", type: "openvpn", server: "x", port: 1194, ca: "c", username: "u", password: "p" }
        ],
        "geodata-mode": true,
        "tuic-server": { enable: true },
        iptables: true,
        "global-client-fingerprint": "chrome",
        "lgbm-auto-update": true,
        "lgbm-update-interval": 72,
        "lgbm-url": "lgbm.bin",
        profile: { "store-selected": true, "smart-collector-size": 100 },
        listeners: [{ name: "l", type: "mixed", port: 7894 }],
        tunnels: ["tcp,127.0.0.1:7895,1.1.1.1:53"],
        "ss-config": "ss://aes-128-gcm:pass@127.0.0.1:7896",
        "vmess-config": "vmess://1:9d0cb9d0-964f-4ef6-897d-6c6b3ccf9e68@127.0.0.1:7897",
        "external-ui": "ui",
        "external-controller": "127.0.0.1:9090",
        "bind-address": "192.168.1.2",
        secret: "x",
        "unknown-key": 1,
        tun: { enable: true, stack: "mixed", gso: true, "gso-max-size": 65536, "dns-mode": "hijack", mtu: 9000 },
        experimental: { "quic-go-disable-ecn": false },
        tls: { certificate: "a" },
        "geox-url": { geoip: "geoip.dat", mmdb: "geo.mmdb" },
        dns: {
            nameserver: ["dhcp://en0", "ts://ts-node", "tailscale://ts-node", "et://bad", "223.5.5.5"]
        }
    });
    const names = out.proxies.map(p => p.name);
    assert.deepEqual(
        names.filter(n => ["TS", "ET", "KP", "ST", "PL", "XD", "RH", "HO", "H2R", "H2D", "SN6", "SN6O", "SNR", "SNU", "SNC"].includes(n)),
        [],
        "不支持节点（含 P0-2 Concord a07e86d 已移除的 type: tailscale）应剔除"
    );
    // B5 / A1: v2ray-plugin + TLS + ECH (SNE) 与 OpenVPN (OVPN) 内核均已支持，应保留
    for (const kept of ["MU", "RE", "H2OFF", "SNE", "SNEOFF", "FP120", "XF120", "OVPN"]) {
        assert.ok(names.includes(kept), kept + " 内核可构建，不应误删");
    }
    assert.equal(out["geo-auto-update"], false, "P1-1 Concord 应显式关闭 geo-auto-update");
    // B6: 废弃指纹被改写，chrome120 保留不动
    assert.equal(out.proxies.find(p => p.name === "FP")["client-fingerprint"], "chrome");
    assert.equal(out.proxies.find(p => p.name === "FP120")["client-fingerprint"], "chrome120", "chrome120 应原样保留");
    assert.equal(
        out.proxies.find(p => p.name === "XF")["xhttp-opts"]["download-settings"]["client-fingerprint"],
        "random"
    );
    assert.equal(
        out.proxies.find(p => p.name === "XF120")["xhttp-opts"]["download-settings"]["client-fingerprint"],
        "chrome120",
        "xhttp download-settings 内 chrome120 应原样保留"
    );
    // B9 / A1: 顶层 T2 死键（含 iptables/lgbm-*）与 profile.smart-collector-size 消失；tuic-server 原生透传保留
    for (const key of ["iptables", "global-client-fingerprint", "external-ui", "lgbm-auto-update", "lgbm-update-interval", "lgbm-url"]) {
        assert.equal(out[key], undefined, key + " 应被剔除");
    }
    assert.deepEqual(out["tuic-server"], { enable: true }, "tuic-server 应原样透传");
    assert.equal(out.profile["smart-collector-size"], undefined, "profile.smart-collector-size 应被剔除");
    // 2026-11-26/27: INERT 键与内建入站配置应原样透传
    assert.equal(out["geodata-mode"], true, "INERT 键 geodata-mode 应原样透传");
    assert.equal(out.listeners.length, 1, "listeners 应保留");
    assert.equal(out.tunnels.length, 1, "tunnels 应保留");
    assert.equal(out["ss-config"], "ss://aes-128-gcm:pass@127.0.0.1:7896", "ss-config 应保留");
    assert.equal(out["vmess-config"], "vmess://1:9d0cb9d0-964f-4ef6-897d-6c6b3ccf9e68@127.0.0.1:7897", "vmess-config 应保留");
    assert.equal(out["external-controller"], "127.0.0.1:9090", "客户端自管设置应透传");
    assert.equal(out.secret, "x", "客户端自管设置应透传");
    assert.equal(out["bind-address"], "192.168.1.2", "客户端自管设置应透传");
    assert.equal(out["unknown-key"], 1, "黑名单外的未知键应保留");
    assert.equal(out.tun.gso, true, "受支持的 tun.gso 应透传");
    assert.equal(out.tun["gso-max-size"], 65536, "INERT 键 tun.gso-max-size 应透传");
    assert.equal(out.tun["dns-mode"], undefined);
    assert.equal(out.tun.stack, "mixed", "INERT 键 tun.stack 应透传");
    assert.equal(out.tun.mtu, 9000, "合法 tun 设置应继承");
    assert.equal(out.tun.enable, true);
    assert.equal(out.experimental["quic-go-disable-ecn"], false, "INERT 键 experimental.quic-go-disable-ecn 应透传");
    assert.equal(out["geox-url"].geoip, "geoip.dat", "INERT 键 geox-url.geoip 应透传");
    assert.equal(out.tls.certificate, undefined);
    assert.ok(out.dns.nameserver.includes("system://"), "dhcp:// 应改写为 system://");
    assert.ok(!out.dns.nameserver.some(s => /^(ts|tailscale):\/\//i.test(s)), "A3 ts:// 与 tailscale:// DNS 应丢弃");
    assert.ok(!out.dns.nameserver.some(s => s.startsWith("et://")), "et:// 应丢弃");
    assert.ok(out.dns.nameserver.includes("223.5.5.5"), "开启 INHERIT_SUB_DNS 后合法订阅上游应继承");
    assert.equal(warnings.length, 0, "清洗不应产生日志: " + warnings.join("; "));
});

check("concord-contract: A5/B10 默认锁定海外 DoH、尊重订阅设置（固定 dns.listen 127.0.0.1:1053、append-system）", () => {
    const { main } = loadConcord();
    const baseSub = {
        proxies: [C_OK],
        mode: "global",
        "log-level": "debug",
        "mixed-port": 7890,
        ipv6: true,
        "interface-name": "eth0",
        ntp: { enable: true, server: "time.apple.com" },
        "geox-url": { mmdb: "https://example.com/geo.mmdb" },
        tun: { enable: true, stack: "gvisor", mtu: 1500, "auto-route": false },
        dns: {
            listen: "0.0.0.0:53",
            "append-system": false,
            nameserver: ["https://dns.example/dns-query"]
        },
        profile: { "store-selected": false }
    };
    const out = main(JSON.parse(JSON.stringify(baseSub)));
    assert.equal(out.mode, "global", "mode 应继承");
    assert.equal(out["log-level"], "debug");
    assert.equal(out["mixed-port"], 7890);
    assert.equal(out["interface-name"], "eth0");
    assert.equal(out.ntp.enable, true, "ntp 段应继承");
    assert.equal(out.ntp.server, "time.apple.com");
    assert.equal(out["geox-url"].mmdb, "https://example.com/geo.mmdb", "geox-url 应继承");
    assert.equal(out.tun.stack, "gvisor", "合法栈应继承");
    assert.equal(out.tun.mtu, 1500);
    assert.equal(out.tun["auto-route"], false);
    assert.equal(out.dns.listen, "127.0.0.1:1053", "dns.listen 应固定为 127.0.0.1:1053（与 Clash_rule.js 一致）");
    assert.equal(out.dns["append-system"], false, "显式 append-system: false 应保留");
    assert.deepEqual(
        out.dns.nameserver,
        ["https://1.1.1.1/dns-query#主代理", "https://8.8.8.8/dns-query#主代理"],
        "A5 默认 INHERIT_SUB_DNS=false 应锁定内置海外代理 DoH，不继承订阅 nameserver"
    );
    assert.equal(out.profile["store-selected"], false, "订阅 profile 应优先");

    // 开启 INHERIT_SUB_DNS=true 时继承订阅 nameserver
    const patchedInherit = concordJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const outInherit = loadConcord(patchedInherit).main(JSON.parse(JSON.stringify(baseSub)));
    assert.ok(outInherit.dns.nameserver.includes("https://dns.example/dns-query"), "开启 INHERIT_SUB_DNS=true 后订阅 DNS 应继承");

    // 任意自定义或省略 dns.listen 均固定为 127.0.0.1:1053；append-system: true 不输出
    const outCustom = main({
        proxies: [C_OK],
        dns: { listen: "127.0.0.1:5353", "append-system": true }
    });
    assert.equal(outCustom.dns.listen, "127.0.0.1:1053", "自定义 dns.listen 也应统一固定为 127.0.0.1:1053");
    assert.equal(outCustom.dns["append-system"], undefined, "append-system: true 不应透传");

    const outDefault = main({
        proxies: [C_OK],
        dns: {}
    });
    assert.equal(outDefault.dns.listen, "127.0.0.1:1053", "省略 dns.listen 时应输出 127.0.0.1:1053");
});

check("concord-contract: B4/B7/B8/B9/B11/C1/C2/C4 运行时专项回归", () => {
    const { main } = loadConcord();
    const out = main({
        proxies: [
            { name: "HK", type: "SS", server: "1.1.1.1", port: 443, cipher: "AES-128-GCM", password: "p" },
            { name: "Z", type: "trojan", server: "1.1.1.2", port: 443, password: "p", dialer_proxy: "HK", client_fingerprint: "chrome120", ss_opts: { enabled: true, method: "AES-256-GCM", password: "s" } },
            { name: "AnyTLS 01", type: "anytls", server: "1.1.1.3", port: 443, password: "p" },
            { name: "VLESS Empty Reality", type: "vless", server: "1.1.1.4", port: 80, uuid: "u", "reality-opts": {} },
            { name: "MyReject", type: "reject" },
            { name: "MyDns", type: "dns" },
            { name: "SnellST", type: "snell", server: "1.1.1.7", port: 443, psk: "psk-12-bytes!!", version: 6, "obfs-opts": { mode: "shadow-tls", host: "a.test", password: "s", version: 3 } },
            { name: "XhttpDSTls", type: "vless", server: "1.1.1.8", port: 80, uuid: "u", network: "xhttp", "xhttp-opts": { "download-settings": { tls: true } } },
            { name: "Tokyo 01", type: "ss", server: "1.1.1.5", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Osaka 02", type: "ss", server: "1.1.1.6", port: 443, cipher: "aes-128-gcm", password: "p" }
        ],
        dns: {
            "fake-ip-filter": [
                "time*.com",
                "*a.com",
                "+",
                "+.",
                "*",
                "a.com.",
                "a..com",
                "a.+.com",
                "+.valid.example.com"
            ],
            "nameserver-policy": {
                "time*.com,*a.com,+,+.,*,a.com.,a..com,a.+.com,ok.example.com": ["223.5.5.5"],
                "geosite:cn,private": ["223.5.5.5"]
            }
        }
    });

    const byName = new Map(out.proxies.map(p => [p.name, p]));
    // B7: cipher/method 小写化 + 下划线键折叠
    assert.equal(byName.get("节点·HK").cipher, "aes-128-gcm", "ss 大写 cipher 应小写化");
    assert.equal(byName.get("Z")["ss-opts"].method, "aes-256-gcm", "trojan ss-opts.method 应小写化");
    assert.equal(byName.get("Z")["client-fingerprint"], "chrome120", "client_fingerprint 应折叠并保留 chrome120");
    assert.equal(byName.get("Z").client_fingerprint, undefined);
    // B4: proxyRenames 重写 dialer-proxy
    assert.equal(byName.get("Z")["dialer-proxy"], "节点·HK", "dialer-proxy 应同步重写为 节点·HK");
    assert.equal(byName.get("Z").dialer_proxy, undefined);

    // B11 / A2 / B2: anytls / empty reality-opts / reject & dns / snell & xhttp download-settings
    assert.equal(byName.get("AnyTLS 01")["client-fingerprint"], "chrome");
    assert.equal(byName.get("VLESS Empty Reality")["client-fingerprint"], undefined);
    assert.equal(byName.get("SnellST")["client-fingerprint"], "chrome");
    assert.equal(byName.get("XhttpDSTls")["xhttp-opts"]["download-settings"]["client-fingerprint"], "chrome");
    assert.equal(byName.get("MyReject")["ip-version"], undefined);
    assert.equal(byName.get("MyDns")["ip-version"], undefined);
    assert.ok(!out["proxy-groups"].find(g => g.name === "静态").proxies.includes("MyDns"), "type: dns 不应进入静态组");
    assert.ok(!out["proxy-groups"].find(g => g.name === "AI").proxies.includes("MyDns"), "type: dns 不应进入业务组");
    assert.ok(!out["proxy-groups"].find(g => g.name === "兜底").proxies.includes("MyDns"), "type: dns 不应进入兜底组");

    // A6 + P0-4 + P0-8 + P1-2 + B8: 顶置 real-ip 早于 apple-domain,fake-ip；移除 wwqgtxx；DomainTrie 非法模式过滤
    assert.equal(out["rule-providers"]["fakeip-filter"], undefined, "Concord 不应再引用第三方 wwqgtxx fakeip-filter provider");
    assert.ok(!concordJs.includes("wwqgtxx"), "Concord_rule.js 不应残留 wwqgtxx 依赖");
    const fif = out.dns["fake-ip-filter"];
    assert.equal(out.dns["fake-ip-filter-mode"], "rule");
    const appleIdx = fif.indexOf("RULE-SET,apple-domain,fake-ip");
    assert.notEqual(appleIdx, -1);
    for (const topRealIp of [
        "RULE-SET,ads-domain,real-ip",
        "DOMAIN-SUFFIX,home,real-ip",
        "DOMAIN,captive.apple.com,real-ip",
        "DOMAIN-SUFFIX,cmpassport.com,real-ip",
        "DOMAIN,id6.me,real-ip",
        "DOMAIN-SUFFIX,10099.com.cn,real-ip",
        "DOMAIN-SUFFIX,3gppnetwork.org,real-ip",
        "DOMAIN-SUFFIX,steamcontent.com,real-ip",
        "DOMAIN-SUFFIX,battle.net,real-ip",
        "DOMAIN-WILDCARD,stun.*,real-ip",
        "DOMAIN-WILDCARD,*.stun.*,real-ip",
        "DOMAIN-SUFFIX,valid.example.com,real-ip"
    ]) {
        const idx = fif.indexOf(topRealIp);
        assert.ok(idx !== -1 && idx < appleIdx, `Concord fake-ip-filter ${topRealIp} 须位于 apple-domain,fake-ip 之前`);
    }
    assert.ok(!fif.some(r => /^DOMAIN-WILDCARD,\*,/i.test(r) || r.includes("Mijia Cloud")), "Concord fake-ip-filter 不得包含裸 * 或含空格域名");
    for (const bad of ["time*.com", "*a.com", "a.com.", "a..com", "a.+.com"]) {
        assert.ok(!fif.some(r => r.includes(bad)), `fake-ip-filter 不应保留非法 DomainTrie 模式: ${bad}`);
    }
    for (const sysKey of ["rule-set:private-domain", "+.home", "captive.apple.com", "+.msftconnecttest.com", "+.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.deepEqual(out.dns["nameserver-policy"][sysKey], ["system://"], `Concord nameserver-policy ${sysKey} 应指向 system://`);
    }
    for (const ntpKey of ["+.ntp.org", "time.windows.com", "time.apple.com", "time.asia.apple.com", "time.android.com", "time.nist.gov", "ntp.aliyun.com", "ntp.tencent.com", "ntp.ntsc.ac.cn"]) {
        assert.deepEqual(out.dns["nameserver-policy"][ntpKey], ["223.5.5.5", "119.29.29.29"], `Concord nameserver-policy NTP ${ntpKey} 应走国内明文 IP`);
    }
    assert.ok(out.rules.includes("DOMAIN-SUFFIX,home,DIRECT"), "Concord rules 应包含 DOMAIN-SUFFIX,home,DIRECT");
    assert.deepEqual(out.dns["nameserver-policy"]["ok.example.com"], ["223.5.5.5"]);
    assert.equal(out.dns["nameserver-policy"]["geosite:cn,private"], undefined);

    // C4: AWAvenue .mrs
    assert.equal(out["rule-providers"]["ads-domain"].url, AWA_ADS_MRS_URL);

    // C2: 默认输出 smart 地区组（且默认不输出空的 policy-priority）
    const jpGroup = out["proxy-groups"].find(g => g.name === "JP");
    assert.equal(jpGroup.type, "smart", "Concord 地区组默认应为 smart");
    assert.equal(jpGroup["policy-priority"], undefined, "SMART_POLICY_PRIORITY 为空时不应输出 policy-priority");

    // P2-4: SMART_POLICY_PRIORITY 非空时在 smart 组生效，url-test 模式不输出
    const patchedPriority = concordJs.replace(
        /const SMART_POLICY_PRIORITY = "";/,
        'const SMART_POLICY_PRIORITY = "IPLC|IEPL:1.5;x3|3x:0.5";'
    );
    assert.notEqual(patchedPriority, concordJs);
    const outPrio = loadConcord(patchedPriority).main({
        proxies: [
            { name: "Tokyo 01", type: "ss", server: "1.1.1.5", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Osaka 02", type: "ss", server: "1.1.1.6", port: 443, cipher: "aes-128-gcm", password: "p" }
        ]
    });
    assert.equal(outPrio["proxy-groups"].find(g => g.name === "JP")["policy-priority"], "IPLC|IEPL:1.5;x3|3x:0.5");

    // 切换 REGION_GROUP_TYPE = "url-test"
    const patchedUrlTest = patchedPriority.replace(
        /const REGION_GROUP_TYPE = "smart";/,
        'const REGION_GROUP_TYPE = "url-test";'
    );
    assert.notEqual(patchedUrlTest, patchedPriority);
    const outUrlTest = loadConcord(patchedUrlTest).main({
        proxies: [
            { name: "Tokyo 01", type: "ss", server: "1.1.1.5", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Osaka 02", type: "ss", server: "1.1.1.6", port: 443, cipher: "aes-128-gcm", password: "p" }
        ]
    });
    assert.equal(outUrlTest["proxy-groups"].find(g => g.name === "JP").type, "url-test");
    assert.equal(outUrlTest["proxy-groups"].find(g => g.name === "JP")["policy-priority"], undefined);

    // A4 + A5 + B2 + B3 + A3: patch INHERIT_SUB_DNS=true 测裸 # 标志归一化、网卡绑定、百分号/改名引用与 policy 合并/空清理
    const patchedInherit = concordJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const { main: mainInherit } = loadConcord(patchedInherit);
    const outDns = mainInherit({
        proxies: [
            { name: "SG", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "香港 01", type: "ss", server: "1.1.1.2", port: 443, cipher: "aes-128-gcm", password: "p" }
        ],
        "rule-providers": {
            "local-file": { type: "file", behavior: "domain", path: "./local.yaml" },
            "cn-domain": { type: "http", behavior: "domain", url: "https://example.com/cn.yaml", path: "./cn.yaml" }
        },
        dns: {
            nameserver: [
                "https://1.1.1.1/dns-query#h3&disable-ipv6&disable-qtype-65",
                "https://8.8.8.8/dns-query#%E9%A6%99%E6%B8%AF%2001",
                "https://9.9.9.9/dns-query#SG",
                "https://1.0.0.1/dns-query#eth0",
                "https://4.2.2.1/dns-query#respect-rules"
            ],
            "proxy-server-nameserver": ["https://223.5.5.5/dns-query#h3&主代理&respect-rules", "https://119.29.29.29/dns-query#en0"],
            "proxy-server-nameserver-policy": {
                "rule-set:local-file": ["223.5.5.5"]
            }
        }
    });
    assert.ok(
        outDns.dns.nameserver.includes("https://1.1.1.1/dns-query#h3=true&disable-ipv6=true&disable-qtype-65=true"),
        "A4 Concord 裸布尔标志应归一化为 =true"
    );
    assert.ok(outDns.dns.nameserver.includes("https://8.8.8.8/dns-query#%E9%A6%99%E6%B8%AF%2001"));
    assert.ok(outDns.dns.nameserver.includes("https://1.0.0.1/dns-query#eth0"), "nameserver 中网卡绑定 #eth0 应保留");
    assert.ok(outDns.dns.nameserver.includes("https://4.2.2.1/dns-query#RULES"), "A4 Concord #respect-rules 应归一化为 #RULES");
    assert.ok(
        outDns.dns.nameserver.some(s => s.startsWith("https://9.9.9.9/dns-query#") && decodeURIComponent(s.split("#")[1]) === "节点·SG")
    );
    assert.deepEqual(
        outDns.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query#h3=true", "https://119.29.29.29/dns-query#en0"],
        "A4 Concord proxy-server-nameserver 应将 #h3 归一化为 #h3=true 并保留网卡绑定"
    );
    assert.equal(outDns.dns["proxy-server-nameserver-policy"], undefined);

    // A4: 两个不同键重写后折叠为同一个 rule-set:sub-cn-domain 时应合并而非覆盖
    const outMerge = main({
        proxies: [{ name: "SG", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" }],
        "rule-providers": {
            "local-file": { type: "file", behavior: "domain", path: "./local.yaml" },
            "cn-domain": { type: "http", behavior: "domain", url: "https://example.com/cn.yaml", path: "./cn.yaml" }
        },
        dns: {
            "proxy-server-nameserver": ["223.5.5.5"],
            "proxy-server-nameserver-policy": {
                "rule-set:local-file,cn-domain": ["223.5.5.5"],
                "rule-set:cn-domain": ["119.29.29.29"]
            }
        }
    });
    assert.deepEqual(outMerge.dns["proxy-server-nameserver-policy"]["rule-set:sub-cn-domain"], ["223.5.5.5", "119.29.29.29"]);
});

check("concord-contract: P0-1/P0-2/P1-1/B5/B9/D2 顶层 ss 指纹、Tailscale/GLOBAL 门控、shadowquic/tun/rematch、大小写 hosts 环与 PREFER_H3", () => {
    const { main } = loadConcord();
    const out = main({
        ipv6: false,
        ntp: { enable: true, "dialer-proxy": "HK" },
        tun: { enable: true, "congestion-controller": "bbr3", gso: false },
        proxies: [
            C_OK,
            { ...C_OK, name: "HK", server: "1.1.1.2" },
            { ...C_OK, name: "HK 02", server: "1.1.1.3", "dialer-proxy": "HK" },
            { ...C_OK, name: "HK 03", server: "1.1.1.19", "dialer-proxy": "主代理" },
            { ...C_OK, name: "G", server: "1.1.1.4", "dialer-proxy": "主代理" },
            { ...C_OK, name: "SelfStatic", server: "1.1.1.5", "dialer-proxy": "静态" },
            { ...C_OK, name: "BadRules", server: "1.1.1.6", "dialer-proxy": "RULES" },
            { ...C_OK, name: "BadGlobal", server: "1.1.1.16", "dialer-proxy": "GLOBAL" },
            { ...C_OK, name: "BadTSOff", server: "1.1.1.17", "dialer-proxy": "TAILSCALE" },
            { ...C_OK, name: "TAILSCALE", server: "1.1.1.18" },
            { ...C_OK, name: "BadReject", server: "1.1.1.7", "dialer-proxy": "REJECT-DROP" },
            { ...C_OK, name: "BadPass", server: "1.1.1.8", "dialer-proxy": "PASS-RULE" },
            { name: "MyRematch", type: "rematch" },
            // P1-1 shadowquic
            { name: "SQ-V2Only", type: "shadowquic", server: "x", port: 443, username: "u", password: "p", "quic-versions": ["v2"] },
            { name: "SQ-BadVer", type: "shadowquic", server: "x", port: 443, username: "u", password: "p", "quic-versions": ["v99"] },
            { name: "SQ-Ok", type: "shadowquic", server: "x", port: 443, username: "u", password: "p", "quic-versions": ["v1", "v2"], "zero-rtt": true },
            // B9: snell 版本与 obfs-opts.mode 校验
            { name: "SnellBadV7", type: "snell", server: "x", port: 443, psk: "p", version: 7 },
            { name: "SnellBadNeg", type: "snell", server: "x", port: 443, psk: "p", version: -1 },
            { name: "SnellBadFloat", type: "snell", server: "x", port: 443, psk: "p", version: 1.5 },
            { name: "SnellBadObfs", type: "snell", server: "x", port: 443, psk: "p", version: 4, "obfs-opts": { mode: "unknown" } },
            { name: "SnellUpperObfs", type: "snell", server: "x", port: 443, psk: "p", version: 4, "obfs-opts": { mode: "TLS" } },
            { name: "SnellUpperST", type: "snell", server: "x", port: 443, psk: "psk-12-bytes!!", version: 6, "obfs-opts": { mode: "Shadow-TLS", host: "a.test", password: "s", version: 3 } },
            // P0-1: ss 顶层指纹（不覆盖已有顶层、不写 plugin-opts）与 wg/masque/openvpn bbr3 + 严格 IP UDP/TCP DNS 净化
            { name: "SS-ST", type: "ss", server: "1.1.2.1", port: 443, cipher: "aes-128-gcm", password: "p", plugin: "shadow-tls", plugin_opts: { host: "a.test", password: "s", version: 3 } },
            { name: "SS-JLS", type: "ss", server: "1.1.2.2", port: 443, cipher: "aes-128-gcm", password: "p", client_fingerprint: "chrome_psk", plugin: "jls", "plugin-opts": { host: "a.test" } },
            { name: "WG-BBR3", type: "wireguard", server: "1.1.2.3", port: 51820, ip: "10.0.0.2", "private-key": "k", "public-key": "p", ip_stack: { congestion_controller: "BBR3" }, dns: ["https://1.1.1.1/dns-query", "udp://223.5.5.5:53", "UDP://8.8.8.8:53", "udp://dns.example:53", "119.29.29.29", "system", "quic://dns.test"] },
            { name: "MSQ-EmptyDns", type: "masque", server: "1.1.2.4", port: 443, "private-key": "k", "public-key": "p", "ip-stack": { "congestion-controller": "bbr3" }, dns: ["https://1.1.1.1/dns-query", "system"] },
            { name: "OVPN-StrDns", type: "openvpn", server: "1.1.2.5", port: 1194, ca: "c", username: "u", password: "p", "ip-stack": { "congestion-controller": "bbr3" }, dns: "https://8.8.8.8/dns-query" }
        ],
        listeners: [
            { name: "lg", type: "mixed", port: 7891, proxy: "GLOBAL" },
            { name: "lt", type: "socks", port: 7892, proxy: "TAILSCALE" }
        ],
        "rule-providers": {
            "p-rename": { type: "http", behavior: "domain", url: "https://example.com/r1.yaml", path: "./r1.yaml", proxy: "HK" },
            "p-bad": { type: "http", behavior: "domain", url: "https://example.com/r2.yaml", path: "./r2.yaml", proxy: "RULES" },
            "p-global": { type: "http", behavior: "domain", url: "https://example.com/r4.yaml", path: "./r4.yaml", proxy: "GLOBAL" },
            "p-dangling": { type: "http", behavior: "domain", url: "https://example.com/r3.yaml", path: "./r3.yaml", proxy: "NoSuch" }
        },
        dns: {
            ipv6: true,
            "proxy-server-nameserver": ["223.5.5.5"],
            "proxy-server-nameserver-policy": {
                "rule-set:p-rename,p-bad,p-global,p-dangling": ["223.5.5.5"]
            }
        },
        hosts: {
            "*.wild-a.lan": "x.wild-b.lan",
            "*.wild-b.lan": "x.wild-a.lan",
            "+.suffix-loop.lan": "sub.suffix-loop.lan",
            "CaseDup.lan": "other-case.lan",
            "casedup.lan": "other-case.lan",
            "Other-Case.lan": "casedup.lan",
            "*.safe.lan": "10.0.0.9"
        }
    });

    const byName = new Map(out.proxies.map(p => [p.name, p]));
    // B9 ipv6:false + dns.ipv6:true & P1-1 tun
    assert.equal(out.ipv6, false);
    assert.equal(out.dns.ipv6, false, "B9 Concord ipv6:false 时 dns.ipv6 应关闭");
    assert.equal(out.dns["fake-ip-range6"], undefined, "B9 Concord ipv6:false 时不应输出 fake-ip-range6");
    assert.equal(out.tun["congestion-controller"], "cubic", "P1-1 tun.congestion-controller: bbr3 应回退 cubic");
    assert.equal(out.tun.gso, undefined, "P1-1 tun.gso: false 应静默删除消除 offload 告警");

    // B5 / P0-2 / P1-1 dialer-proxy、RESERVED_NAMES TAILSCALE、GLOBAL 剔除、rematch、shadowquic
    assert.equal(out.ntp["dialer-proxy"], "节点·HK", "P1-1 Concord ntp.dialer-proxy 应同步重写");
    assert.ok(byName.has("节点·TAILSCALE"), "P0-2 与保留名 TAILSCALE 冲突的节点应改名");
    assert.equal(byName.get("HK 02")["dialer-proxy"], "节点·HK", "B5 proxyRenames 应优先于 HK 地区组");
    assert.equal(byName.get("HK 03")["dialer-proxy"], undefined, "P1-1 HK 03 -> 主代理 -> HK -> HK 03 间接自环应断开");
    assert.equal(byName.get("G")["dialer-proxy"], "主代理", "非地区落地节点指向 主代理 应保留");
    assert.equal(byName.get("SelfStatic")["dialer-proxy"], undefined, "B5 经 静态 组直接成员自环应断开");
    assert.equal(byName.get("BadRules")["dialer-proxy"], undefined, "B5 RULES 非出站内建名应剔除");
    assert.equal(byName.get("BadGlobal")["dialer-proxy"], undefined, "P0-2 GLOBAL 应从 dialer-proxy 剔除防整份拒载");
    assert.equal(byName.get("BadTSOff")["dialer-proxy"], "节点·TAILSCALE", "P0-2 节点名 TAILSCALE 被改名后，原引用应优先按 proxyRenames 重写");
    assert.equal(out.listeners[0].proxy, undefined, "P0-2 listener.proxy: GLOBAL 应清除防拒载");
    assert.equal(out.listeners[1].proxy, "节点·TAILSCALE", "P0-2 listener.proxy 原指向同名节点应同步改名");
    assert.equal(byName.get("BadReject")["dialer-proxy"], undefined, "B5 REJECT-DROP 非出站内建名应剔除");
    assert.equal(byName.get("BadPass")["dialer-proxy"], undefined, "B5 PASS-RULE 非出站内建名应剔除");
    assert.equal(byName.get("MyRematch")["ip-version"], undefined, "P1-1 rematch 不应注入 ip-version");
    assert.ok(!out["proxy-groups"].find(g => g.name === "静态").proxies.includes("MyRematch"), "P1-1 rematch 不应入静态池");
    assert.equal(byName.get("SQ-V2Only"), undefined, "P1-1 仅 v2 shadowquic 应剔除");
    assert.equal(byName.get("SQ-BadVer"), undefined, "P1-1 未知版本 shadowquic 应剔除");
    assert.ok(byName.has("SQ-Ok"), "P1-1 含 v1 shadowquic 应保留");
    assert.equal(byName.get("SQ-Ok")["zero-rtt"], undefined, "P1-1 shadowquic zero-rtt 应静默删除");
    assert.equal(out["rule-providers"]["p-rename"].proxy, "节点·HK", "B5 carriedRuleProviders.proxy 应同步改名");
    assert.equal(out["rule-providers"]["p-bad"].proxy, undefined, "B5 carriedRuleProviders.proxy 应清除非出站内建名");
    assert.equal(out["rule-providers"]["p-global"].proxy, undefined, "P0-2 carriedRuleProviders.proxy 应清除 GLOBAL");
    assert.equal(out["rule-providers"]["p-dangling"].proxy, undefined, "B5 carriedRuleProviders.proxy 应清除悬空引用");

    // P0-2: mesh.tailscale.enable 门控与 mesh.tailscale.dialer-proxy 清洗
    const outTsOff = main({
        proxies: [
            C_OK,
            { ...C_OK, name: "UseTS", server: "1.1.3.1", "dialer-proxy": "TAILSCALE" }
        ],
        listeners: [{ name: "l", type: "socks", port: 7893, proxy: "TAILSCALE" }],
        mesh: { tailscale: { enable: false, "dialer-proxy": "TAILSCALE" } }
    });
    assert.equal(outTsOff.proxies.find(p => p.name === "UseTS")["dialer-proxy"], undefined, "mesh.tailscale 未启用时应剔除 TAILSCALE 引用");
    assert.equal(outTsOff.listeners[0].proxy, undefined, "mesh.tailscale 未启用时 listener 不得引用 TAILSCALE");
    assert.equal(outTsOff.mesh.tailscale["dialer-proxy"], undefined, "mesh.tailscale.dialer-proxy 禁止自指向 TAILSCALE");

    const outTsOn = main({
        proxies: [
            { ...C_OK, name: "HK", server: "1.1.3.2" },
            { ...C_OK, name: "UseTS", server: "1.1.3.1", "dialer-proxy": "TAILSCALE" }
        ],
        listeners: [{ name: "l", type: "socks", port: 7893, proxy: "TAILSCALE" }],
        mesh: { tailscale: { enable: true, "dialer-proxy": "HK" } }
    });
    assert.equal(outTsOn.proxies.find(p => p.name === "UseTS")["dialer-proxy"], "TAILSCALE", "mesh.tailscale.enable=true 时应放行 TAILSCALE 引用");
    assert.equal(outTsOn.listeners[0].proxy, "TAILSCALE", "mesh.tailscale.enable=true 时 listener 应放行 TAILSCALE");
    assert.equal(outTsOn.mesh.tailscale["dialer-proxy"], "节点·HK", "mesh.tailscale.dialer-proxy 应同步 proxyRenames 重写");

    // B9 snell
    for (const dropped of ["SnellBadV7", "SnellBadNeg", "SnellBadFloat", "SnellBadObfs"]) {
        assert.equal(byName.get(dropped), undefined, `B9 非法 snell 节点 ${dropped} 应剔除`);
    }
    assert.equal(byName.get("SnellUpperObfs")["obfs-opts"].mode, "tls", "B9 snell 大写 obfs-opts.mode 应规范化为小写并保留");
    assert.equal(byName.get("SnellUpperST")["obfs-opts"].mode, "shadow-tls", "B9 snell Shadow-TLS 应规范化为 shadow-tls");
    assert.equal(byName.get("SnellUpperST")["client-fingerprint"], "chrome", "B9 snell shadow-tls 应补全 chrome 指纹");

    // B9 + P1-1 hosts 通配别名环与大小写重键删环
    assert.equal(out.hosts["*.wild-a.lan"], undefined, "B9 *. 通配环应剔除");
    assert.equal(out.hosts["*.wild-b.lan"], undefined, "B9 *. 通配环应剔除");
    assert.equal(out.hosts["+.suffix-loop.lan"], undefined, "B9 +. 后缀通配自环应剔除");
    assert.equal(out.hosts["CaseDup.lan"], undefined, "P1-1 大小写重键环的大写变体应同步剔除");
    assert.equal(out.hosts["casedup.lan"], undefined, "P1-1 大小写重键环的小写变体应同步剔除");
    assert.equal(out.hosts["Other-Case.lan"], undefined, "P1-1 大小写重键环对端应同步剔除");
    assert.equal(out.hosts["*.safe.lan"], "10.0.0.9", "合法通配 hosts 应保留");

    // P0-1 ss 顶层指纹与 wg/masque/openvpn bbr3 + P1-1 严格 IP/小写 UDP/TCP remote-dns-resolve
    assert.equal(byName.get("SS-ST")["client-fingerprint"], "chrome", "P0-1 Concord ss shadow-tls 应写入顶层 client-fingerprint: chrome");
    assert.equal(byName.get("SS-ST")["plugin-opts"]["client-fingerprint"], undefined, "P0-1 Concord ss shadow-tls 不应写入 plugin-opts.client-fingerprint");
    assert.equal(byName.get("SS-JLS")["client-fingerprint"], "chrome", "P0-1 Concord ss jls 顶层废弃指纹应规范化为 chrome");
    assert.equal(byName.get("WG-BBR3")["ip-stack"]["congestion-controller"], "cubic", "D1 wireguard bbr3 应回退 cubic");
    assert.deepEqual(byName.get("WG-BBR3").dns, ["udp://223.5.5.5:53", "119.29.29.29"], "P1-1 wireguard proxy.dns 应仅保留 IP 字面量与小写 udp:// / tcp://");
    assert.equal(byName.get("MSQ-EmptyDns")["ip-stack"]["congestion-controller"], "cubic", "D1 masque bbr3 应回退 cubic");
    assert.equal(byName.get("MSQ-EmptyDns").dns, undefined, "D1 proxy.dns 过滤清空后应删除字段");
    assert.equal(byName.get("OVPN-StrDns")["ip-stack"]["congestion-controller"], "cubic", "D1 openvpn bbr3 应回退 cubic");
    assert.equal(byName.get("OVPN-StrDns").dns, undefined, "D1 openvpn 非 UDP/TCP 字符串 proxy.dns 应删除");

    // PREFER_H3 = true & name-cert-verify & D2 BLOCK_QUIC = true
    const patchedH3 = concordJs
        .replace(/const PREFER_H3 = false;/, "const PREFER_H3 = true;")
        .replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const outH3 = loadConcord(patchedH3).main({
        proxies: [C_OK],
        dns: { nameserver: ["https://8.8.8.8/dns-query#name-cert-verify&h3"] }
    });
    assert.equal(outH3.dns["prefer-h3"], true, "Concord PREFER_H3=true 应输出 dns.prefer-h3: true");
    assert.ok(!outH3.dns.nameserver.some(s => s.includes("name-cert-verify=true")), "P1-1 Concord name-cert-verify 不应被误归一化为 =true");

    const patchedQuic = concordJs.replace(/const BLOCK_QUIC = false;/, "const BLOCK_QUIC = true;");
    assert.notEqual(patchedQuic, concordJs);
    const outQuic = loadConcord(patchedQuic).main({ proxies: [C_OK] });
    const quicRule = "AND,((DST-PORT,443),(NETWORK,udp),(NOT,((RULE-SET,cn-domain)))),REJECT-DROP";
    const quicIdx = outQuic.rules.indexOf(quicRule);
    const ytIdx = outQuic.rules.indexOf("RULE-SET,youtube-domain,YouTube");
    assert.notEqual(quicIdx, -1, "D2 Concord BLOCK_QUIC=true 应输出含 NOT,((RULE-SET,cn-domain)) 的 REJECT-DROP 规则");
    assert.ok(quicIdx < ytIdx, "D2 Concord QUIC 阻断规则须位于 youtube-domain 之前");
});

check("concord-contract: 引用完整——规则/规则集/dialer/hosts（含 B9 IPv6/script 边界）", () => {
    const { main } = loadConcord();
    const out = main({
        proxies: [
            C_OK,
            { ...C_OK, name: "A", server: "1.1.1.2", "dialer-proxy": "B" },
            { ...C_OK, name: "B", server: "1.1.1.3", "dialer-proxy": "A" },
            { ...C_OK, name: "D", server: "1.1.1.4", "dialer-proxy": "Gone" }
        ],
        hosts: {
            "ok.lan": "192.168.1.1",
            "self.lan": "lan",
            "v4mapped.lan": "0:0:0:0:0:ffff:192.0.2.128",
            "script.lan": "script:custom",
            "bad-v6a.lan": "1.2.3.4::1",
            "bad-v6b.lan": "::ffff:999.0.0.1",
            "empty.lan": "",
            "obj.lan": { a: 1 },
            "cyc-a.lan": "cyc-b.lan",
            "cyc-b.lan": "cyc-a.lan"
        }
    });
    assert.equal(out.proxies.find(p => p.name === "A")["dialer-proxy"], undefined, "环应断开");
    assert.equal(out.proxies.find(p => p.name === "B")["dialer-proxy"], undefined);
    assert.equal(out.proxies.find(p => p.name === "D")["dialer-proxy"], undefined, "悬空应删除");
    assert.ok(out.proxies.some(p => p.name === "A"), "环上节点应保留");

    assert.equal(out.hosts["ok.lan"], "192.168.1.1");
    assert.equal(out.hosts["self.lan"], "lan", "lan 特殊值内核支持，应保留");
    assert.equal(out.hosts["v4mapped.lan"], "0:0:0:0:0:ffff:192.0.2.128", "合法未压缩 IPv4-mapped IPv6 应保留");
    assert.equal(out.hosts["script.lan"], "script:custom", "script:* 值应保留");
    assert.equal(out.hosts["bad-v6a.lan"], undefined, "非法 IPv6 1.2.3.4::1 应剔除");
    assert.equal(out.hosts["bad-v6b.lan"], undefined, "非法 IPv6 ::ffff:999.0.0.1 应剔除");
    assert.equal(out.hosts["empty.lan"], undefined, "空字符串 hosts 应剔除");
    assert.equal(out.hosts["obj.lan"], undefined);
    assert.equal(out.hosts["cyc-a.lan"], undefined);
    assert.equal(out.hosts["cyc-b.lan"], undefined);

    assertScriptCrossReferences(out, "Concord", [
        "REJECT-NO-DROP", "REJECT-TINYGIF", "REJECT-IMG", "REJECT-DICT", "REJECT-ARRAY", "REJECT-200", "REJECT-VIDEO"
    ]);
});

check("concord-contract: 23 地区、circle/128 + Qure 图标与 B13 正反用例", () => {
    const extraNodes = [
        "Abu Dhabi 01", "Buenos Aires 01", "Perth 01", "Dhaka 01", "São Paulo 01",
        "Montreal 01", "Munich 01", "Lyon 01", "Edinburgh 01", "Kowloon 01",
        "Surabaya 01", "印度尼西亚 01", "New Delhi 01", "Nagoya 01", "Seoul 01",
        "Kuala Lumpur 01", "Rotterdam 01", "Cebu 01", "SG 01", "Chiang Mai 01",
        "Ankara 01", "Hsinchu 01", "Miami 01", "Hanoi 01"
    ];
    const proxies = extraNodes.map((name, i) => ({
        name,
        type: "ss",
        server: `1.1.2.${i + 1}`,
        port: 443,
        cipher: "aes-128-gcm",
        password: "p"
    }));
    const patched = concordJs.replace(/const REGION_MIN_NODES = \d+;/, "const REGION_MIN_NODES = 1;");
    const { main } = loadConcord(patched);
    const out = main({ proxies });
    const byRegion = new Map(
        out["proxy-groups"]
            .filter(g => g.type === "smart")
            .map(g => [g.name, g.proxies])
    );
    assert.equal(byRegion.size, 23, "Concord 23 个地区应全部建组");
    assert.ok(!concordJs.includes("circle-flags"), "Concord_rule.js 不应残留 circle-flags");
    for (const g of out["proxy-groups"]) {
        if (g.type === "smart") {
            assert.equal(
                g.icon,
                `${FLAG_ICON_BASE}/${g.name.toLowerCase()}.png`,
                `Concord 地区组 ${g.name} 图标未使用 circle/128 PNG`
            );
        } else {
            assert.ok(
                g.icon.startsWith("https://cdn.jsdmirror.com/gh/Koolson/Qure@master/IconSet/Color/") &&
                    g.icon.endsWith(".png"),
                `Concord 非地区组 ${g.name} 应保留 Qure PNG 图标`
            );
        }
    }

    assertB13RegionFixtures(main, "Concord", "smart");
});

check("concord-contract: 分流结构与 Clash 版一致（组/规则/地区）", () => {
    const { main } = loadConcord();
    const { main: clashMain } = loadClashMain();
    const input = {
        proxies: [
            { name: "HK 01", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "HK 02", type: "ss", server: "1.1.1.2", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Tokyo 01", type: "ss", server: "1.1.1.3", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "Osaka 02", type: "ss", server: "1.1.1.4", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "剩余流量：10GB", type: "ss", server: "1.1.1.9", port: 443, cipher: "aes-128-gcm", password: "p" }
        ]
    };
    const concordOut = main(JSON.parse(JSON.stringify(input)));
    const clashOut = clashMain(JSON.parse(JSON.stringify(input)));
    assert.deepEqual(
        concordOut["proxy-groups"].map(g => g.name),
        clashOut["proxy-groups"].map(g => g.name),
        "策略组结构应与 Clash 版一致"
    );
    assert.deepEqual(concordOut.rules, clashOut.rules, "规则序列应与 Clash 版一致");
    const staticGroup = concordOut["proxy-groups"].find(g => g.name === "静态");
    assert.ok(!staticGroup.proxies.includes("剩余流量：10GB"), "信息节点不进可选组");
    const hk = concordOut["proxy-groups"].find(g => g.name === "HK");
    assert.deepEqual(hk.proxies, ["HK 01", "HK 02"]);
});

check("concord-contract: listeners 与 tunnels 引用清洗（改名映射、悬空 proxy 与已删 sub-rules）", () => {
    const { main } = loadConcord();
    const out = main({
        proxies: [
            C_OK,
            { ...C_OK, name: "HK", server: "1.1.1.2" }
        ],
        "sub-rules": {
            inner: ["MATCH,DIRECT"]
        },
        listeners: [
            { name: "l1", type: "mixed", port: 7891, rule: "inner", proxy: "HK" },
            { name: "l2", type: "socks", port: 7892, proxy: "GoneGroup" },
            { name: "l3", type: "http", port: 7893, proxy: "主代理" }
        ],
        tunnels: [
            "tcp,127.0.0.1:6553,1.1.1.1:53,HK",
            "udp,127.0.0.1:6554,1.1.1.1:53,GoneGroup",
            { network: ["tcp"], address: "127.0.0.1:6555", target: "1.1.1.1:53", proxy: "HK" },
            { network: ["udp"], address: "127.0.0.1:6556", target: "1.1.1.1:53", proxy: "GoneGroup" }
        ]
    });
    assert.equal(out["sub-rules"], undefined, "sub-rules 应被删除");
    assert.equal(out.listeners[0].rule, undefined, "悬空 listener.rule 应被删除");
    assert.equal(out.listeners[0].proxy, "节点·HK", "listener.proxy 应同步改名映射");
    assert.equal(out.listeners[1].proxy, undefined, "悬空 listener.proxy 应被删除");
    assert.equal(out.listeners[2].proxy, "主代理", "合法策略组引用应保留");
    assert.equal(out.tunnels[0], "tcp,127.0.0.1:6553,1.1.1.1:53,节点·HK", "字符串形式 tunnel 改名引用应同步");
    assert.equal(out.tunnels[1], "udp,127.0.0.1:6554,1.1.1.1:53", "字符串形式 tunnel 悬空 proxy 应剥离");
    assert.equal(out.tunnels[2].proxy, "节点·HK", "对象形式 tunnel 改名引用应同步");
    assert.equal(out.tunnels[3].proxy, undefined, "对象形式 tunnel 悬空 proxy 应删除");
});

check("concord-contract: 无可用节点时提示一次", () => {
    const { main, warnings } = loadConcord();
    const out = main({
        proxies: [
            { name: "剩余流量：10GB", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" },
            { name: "ET", type: "easytier", server: "x", port: 1 }
        ]
    });
    assert.equal(warnings.length, 1, "无可用节点应提示一次: " + warnings.join("; "));
    assert.ok(warnings[0].includes("REJECT"), "提示应说明 REJECT 占位");
    assert.deepEqual(out["proxy-groups"].find(g => g.name === "静态").proxies, ["REJECT"]);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
