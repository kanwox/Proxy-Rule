import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
    ROOT,
    MRS_DOMAIN_BASE,
    MRS_IP_BASE,
    SURGE_RULES_BASE,
    DOMAIN_SET_BASE,
    QX_RULES_BASE,
    EGERN_RULES_BASE,
    ADS_MRS_URL,
    CLIENT_ORDERED_RULE_SETS,
    QURE_ICON_SHA,
    QX_PARSER_SHA,
    BUSINESS_GROUP_ORDER,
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
    assertNoLegacyThirdPartySources,
    assertNoInlineSynologyOrAppleTV,
    assertOrderedRuleNeedles,
    assertMrsRuleSets,
    assertAIBeforeGithub,
    assertSnifferSkipDstAddress
} from "./shared.mjs";
import {
    YAML_TARGETS,
    CORE_REGIONS,
    PLACEHOLDER_SUB_URL,
    buildStaticConfigObject,
    renderStaticYaml
} from "../build-yaml.mjs";

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function runStaticConfigChecks() {
// 1. 编码、换行符与末尾换行检查（自动扫描仓库文本文件：严格 UTF-8 无 BOM + LF + EOF LF）
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
const BINARY_EXT_RE = /\.(?:png|jpe?g|webp|ico|mrs|srs|mmdb)$/i;

let cachedRepoTextFiles = null;

function listRepoTextFiles() {
    if (cachedRepoTextFiles) return cachedRepoTextFiles;
    if (fs.existsSync(path.join(ROOT, ".git"))) {
        try {
            cachedRepoTextFiles = execFileSync("git", ["-c", "core.quotepath=false", "ls-files"], {
                cwd: ROOT,
                encoding: "utf8"
            })
                .split(/\r?\n/)
                .map(s => s.trim())
                .filter(f => f && !BINARY_EXT_RE.test(f));
            return cachedRepoTextFiles;
        } catch {
            // 非 git 归档或无 git 命令时回退到目录遍历
        }
    }
    const walk = dir =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap(ent => {
            if (ent.name === ".git" || ent.name === ".tmp") return [];
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) return walk(full);
            const rel = path.relative(ROOT, full).replace(/\\/g, "/");
            return BINARY_EXT_RE.test(rel) ? [] : [rel];
        });
    cachedRepoTextFiles = walk(ROOT);
    return cachedRepoTextFiles;
}

check("encoding-and-lf: 全部文本文件为严格 UTF-8 无 BOM、LF 换行、零 Tab、非 Markdown 无尾随空格且末尾含换行符", () => {
    const textFiles = listRepoTextFiles();
    assert.ok(textFiles.length > 0, "应至少扫描到一个文本文件");
    for (const rel of textFiles) {
        if (!fs.existsSync(path.join(ROOT, rel))) continue;
        const buf = readRaw(rel);
        assert.ok(
            !(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf),
            `${rel} 包含 UTF-8 BOM`
        );
        let decoded = "";
        try {
            decoded = utf8Decoder.decode(buf);
        } catch (err) {
            assert.fail(`${rel} 包含非法 UTF-8 字节序列: ${err instanceof Error ? err.message : String(err)}`);
        }
        const crIdx = buf.indexOf(0x0d);
        assert.equal(crIdx, -1, `${rel} 包含 CR/CRLF 字节（首个偏移 ${crIdx}）`);
        const tabIdx = buf.indexOf(0x09);
        assert.equal(tabIdx, -1, `${rel} 包含 Tab 制表符（首个偏移 ${tabIdx}）`);
        assert.ok(buf.length > 0 && buf[buf.length - 1] === 0x0a, `${rel} 缺少末尾 LF 换行符`);
        if (!/\.md$/i.test(rel)) {
            const lines = decoded.split("\n");
            for (let i = 0; i < lines.length; i++) {
                assert.ok(!/[ \t]+$/.test(lines[i]), `${rel}:${i + 1} 存在尾随空格`);
            }
        }
    }
});

check("surge: DoH3+DoH、Surge 6 #!REQUIREMENT QUIC、category、20 DOMAIN-SET + 2 IP RULE-SET、顺序与锁 SHA 图标", () => {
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
    assert.ok(!/^loglevel\s*=/m.test(surge), "Surge 不应包含 loglevel");
    assert.match(surge, /^hijack-dns = \*:53$/m);
    assert.match(surge, /^disable-geoip-db-auto-update = true$/m);
    assert.match(surge, /^exclude-simple-hostnames = true$/m);
    assert.match(surge, /^skip-proxy = .*127\.0\.0\.0\/8, ::1/m);
    assert.match(surge, /^always-real-ip = <simple-hostname>,/m, "Surge always-real-ip 应包含 <simple-hostname>");

    const hostSection = sliceSection(surge, "\n[Host]\n", "\n[Proxy Group]\n", "Surge [Host]");
    for (const pat of ["*.lan", "*.home.arpa", "*.home", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Surge [Host] 缺少 ${pat} = server:system`);
    }

    const groupSection = sliceSection(surge, "\n[Proxy Group]\n", "\n[Rule]\n", "Surge [Proxy Group]");
    assert.ok(!surge.includes('policy-regex-filter="'), "Surge policy-regex-filter 不应带双引号");
    const unquotedFilters = surge.match(/policy-regex-filter=\(\?i\)/g) || [];
    assert.equal(unquotedFilters.length, 20, "Surge 应有 20 个未加引号的 policy-regex-filter（1 订阅节点 + 14 业务/兜底 + 5 地区）");
    assert.match(groupSection, /^订阅节点 = .*hidden=true/m, "Surge 订阅节点 隐藏载体组应配置 hidden=true");
    for (const region of ["香港", "日本", "新加坡", "台湾", "美国"]) {
        const regionLine = groupSection.split("\n").find(l => l.startsWith(`${region} = `));
        assert.ok(regionLine && !regionLine.includes("hidden="), `Surge 地区组 ${region} 不应隐藏`);
        assert.ok(regionLine.includes(", category=地区,"), `Surge 地区组 ${region} 应配置 category=地区`);
    }
    const categoryTags = groupSection.match(/, category=(?:核心|常用服务|社媒影音|地区),/g) || [];
    assert.equal(categoryTags.length, 21, "Surge 21 个可见策略组应全部配置 category=");

    const ruleSection = sliceSection(surge, "\n[Rule]\n", null, "Surge [Rule]");
    assert.match(ruleSection, /^RULE-SET,SYSTEM,DIRECT$/m);
    assert.match(ruleSection, /^RULE-SET,LAN,DIRECT,no-resolve$/m);
    assert.match(ruleSection, /^HOSTNAME-TYPE,SIMPLE,DIRECT$/m, "Surge 应配置 HOSTNAME-TYPE,SIMPLE,DIRECT");
    assert.ok(ruleSection.includes("AND,((DEST-PORT,123),(PROTOCOL,UDP)),DIRECT"), "Surge 缺少 NTP 直连规则");
    assertNoLegacyThirdPartySources(surge, "Surge");
    assertNoInlineSynologyOrAppleTV(ruleSection, "Surge");

    const expectedEntries = CLIENT_ORDERED_RULE_SETS.map(rs => {
        if (rs.type === "domain") {
            const opts = rs.id === "ads"
                ? "pre-matching,extended-matching,update-interval=86400"
                : "extended-matching,update-interval=604800";
            return {
                label: rs.id,
                needle: `DOMAIN-SET,${DOMAIN_SET_BASE}/${rs.id}.list,${rs.policy},${opts}`
            };
        }
        return {
            label: rs.id,
            needle: `RULE-SET,${SURGE_RULES_BASE}/${rs.id}.list,${rs.policy},update-interval=604800`
        };
    });
    assertOrderedRuleNeedles(ruleSection, expectedEntries, "Surge");

    const domainSetLines = ruleSection.match(/^DOMAIN-SET,/gm) || [];
    assert.equal(domainSetLines.length, 20, "Surge 20 个域名规则集应全部使用 DOMAIN-SET");
    const extMatches = ruleSection.match(/,extended-matching,/g) || [];
    assert.equal(extMatches.length, 20, "Surge 20 条远程域名集应开启 extended-matching，IP 集不应开启");
    assert.ok(!/telegram-ip\.list,.*extended-matching/m.test(ruleSection), "Surge telegram-ip.list 不应添加 extended-matching");
    assert.ok(!/cn-ip\.list,.*extended-matching/m.test(ruleSection), "Surge cn-ip.list 不应添加 extended-matching");
    assertCirclePngFlags(surge, "Surge");
});

check("surfboard: DoH3+DoH、20 DOMAIN-SET + 2 IP RULE-SET、cn-ip-no-resolve 在 QUIC 前、双栈黑洞与 Android Portal", () => {
    assert.match(surfboard, /^FINAL,兜底$/m);
    assert.ok(!surfboard.includes("dns-failed"), "Surfboard 不应包含 dns-failed");
    assert.ok(!surfboard.includes("icon-url"), "Surfboard 不应包含无效的 icon-url");
    assert.match(
        surfboard,
        /^encrypted-dns-server = h3:\/\/223\.5\.5\.5\/dns-query, https:\/\/223\.5\.5\.5\/dns-query, https:\/\/1\.12\.12\.12\/dns-query$/m
    );
    assert.match(surfboard, /^ipv6 = true$/m);
    assert.match(surfboard, /^skip-proxy = .*192\.168\.0\.0\/16.*fe80::\/10.*\*\.local.*\*\.lan.*\*\.home\.arpa.*\*\.home/m);
    assert.ok(!/^skip-proxy = .*127\.0\.0\.0\/8/m.test(surfboard), "Surfboard skip-proxy 不应包含 127.0.0.0/8");
    assert.ok(!/^skip-proxy = .*[\s,]::1(?:\/128)?(?:[\s,]|$)/m.test(surfboard), "Surfboard skip-proxy 不应包含 ::1");
    assert.match(surfboard, /^proxy-test-url = http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(surfboard, /^test-timeout = 5$/m);

    const hostSection = sliceSection(surfboard, "\n[Host]\n", "\n[Proxy Group]\n", "Surfboard [Host]");
    for (const pat of [
        "*.lan", "*.local", "*.home.arpa", "*.home",
        "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com",
        "connectivitycheck.gstatic.com", "connectivitycheck.android.com", "clients3.google.com",
        "lancache.steamcontent.com"
    ]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Surfboard [Host] 缺少 ${pat}`);
    }
    assert.ok(
        hostSection.includes(`DOMAIN-SET:${DOMAIN_SET_BASE}/ads.list = 0.0.0.0, ::`),
        "Surfboard [Host] 应通过 DOMAIN-SET 将广告域名映射为双栈 0.0.0.0, ::"
    );

    const groupSection = sliceSection(surfboard, "\n[Proxy Group]\n", "\n[Rule]\n", "Surfboard [Proxy Group]");
    assert.ok(
        !/(?:^|,\s*)url=/m.test(groupSection),
        "Surfboard 地区 url-test 组应继承 [General] proxy-test-url，不应重复配置 url="
    );
    const noAlerts = groupSection.match(/,\s*no-alert=true$/gm) || [];
    assert.equal(noAlerts.length, 5, "Surfboard 5 个地区 url-test 组均应开启 no-alert=true");

    const ruleSection = sliceSection(surfboard, "\n[Rule]\n", null, "Surfboard [Rule]");
    assertNoLegacyThirdPartySources(surfboard, "Surfboard");
    assertNoInlineSynologyOrAppleTV(ruleSection, "Surfboard");
    assert.ok(!/^\s*GEOIP,CN\b/m.test(ruleSection), "Surfboard 应使用本仓 cn-ip-no-resolve.list，禁止使用 GEOIP,CN");

    for (const lanRule of [
        "DOMAIN-SUFFIX,local,DIRECT",
        "DOMAIN-SUFFIX,lan,DIRECT",
        "DOMAIN-SUFFIX,home,DIRECT",
        "DOMAIN-SUFFIX,home.arpa,DIRECT",
        "DOMAIN,connectivitycheck.gstatic.com,DIRECT",
        "DOMAIN,connectivitycheck.android.com,DIRECT",
        "DOMAIN,clients3.google.com,DIRECT",
        "IP-CIDR,10.0.0.0/8,DIRECT,no-resolve",
        "IP-CIDR,100.64.0.0/10,DIRECT,no-resolve",
        "IP-CIDR,169.254.0.0/16,DIRECT,no-resolve",
        "IP-CIDR,172.16.0.0/12,DIRECT,no-resolve",
        "IP-CIDR,192.168.0.0/16,DIRECT,no-resolve",
        "IP-CIDR,224.0.0.0/4,DIRECT,no-resolve",
        "IP-CIDR,255.255.255.255/32,DIRECT,no-resolve",
        "IP-CIDR6,fc00::/7,DIRECT,no-resolve",
        "IP-CIDR6,fe80::/10,DIRECT,no-resolve",
        "IP-CIDR6,ff00::/8,DIRECT,no-resolve"
    ]) {
        assert.ok(ruleSection.includes(lanRule), `Surfboard [Rule] 缺少内联 LAN/组播/Android Portal 规则: ${lanRule}`);
    }
    assert.ok(ruleSection.includes("AND,((DEST-PORT,123),(PROTOCOL,UDP)),DIRECT"), "Surfboard 缺少 NTP 直连规则");

    const expectedEntries = CLIENT_ORDERED_RULE_SETS.map(rs => {
        const interval = rs.id === "ads" ? 86400 : 604800;
        if (rs.type === "domain") {
            return {
                label: rs.id,
                needle: `DOMAIN-SET,${DOMAIN_SET_BASE}/${rs.id}.list,${rs.policy},update-interval=${interval}`
            };
        }
        const fileName = rs.id === "cn-ip" ? "cn-ip-no-resolve.list" : `${rs.id}.list`;
        return {
            label: rs.id,
            needle: `RULE-SET,${SURGE_RULES_BASE}/${fileName},${rs.policy},update-interval=${interval}`
        };
    });
    assertOrderedRuleNeedles(ruleSection, expectedEntries, "Surfboard");

    const domainSetLines = ruleSection.match(/^DOMAIN-SET,/gm) || [];
    assert.equal(domainSetLines.length, 20, "Surfboard 20 个域名规则集应全部使用 DOMAIN-SET");

    const ytQuicIdx = ruleSection.indexOf("AND,((PROTOCOL,QUIC),(DOMAIN-SUFFIX,googlevideo.com)),REJECT");
    const ytListIdx = ruleSection.indexOf(`${DOMAIN_SET_BASE}/youtube.list`);
    assert.notEqual(ytQuicIdx, -1, "Surfboard 缺少 YouTube QUIC 阻断规则");
    assert.ok(ytQuicIdx < ytListIdx, "Surfboard YouTube QUIC 阻断规则须位于 youtube.list 之前");

    const cnIpIdx = ruleSection.indexOf(`${SURGE_RULES_BASE}/cn-ip-no-resolve.list`);
    const fallbackQuicIdx = ruleSection.indexOf("\nPROTOCOL,QUIC,REJECT\n");
    const finalIdx = ruleSection.indexOf("\nFINAL,兜底");
    assert.notEqual(fallbackQuicIdx, -1, "Surfboard 缺少代理兜底 PROTOCOL,QUIC,REJECT 规则");
    assert.ok(
        cnIpIdx < fallbackQuicIdx && fallbackQuicIdx < finalIdx,
        "Surfboard cn-ip-no-resolve.list 须位于 PROTOCOL,QUIC,REJECT 之前且 FINAL 之前"
    );
});

check("loon: 零 MMDB（无 geoip-url/FILTER_REGION）、22 条自托管远程规则、dns-server=system、Portal [Host] 与锁 SHA 图标", () => {
    assert.match(loon, /^FINAL,兜底$/m);
    assert.ok(!loon.includes("dns-failed"), "Loon 不应包含 dns-failed");
    assert.ok(!loon.includes("hidden=true"), "Loon 不支持隐藏策略组，不应包含 hidden=true");
    assert.match(loon, /^skip-proxy = 127\.0\.0\.0\/8, ::1\/128,/m, "Loon skip-proxy 应包含 127.0.0.0/8 与 ::1/128");
    assert.ok(!/^skip-proxy = .*127\.0\.0\.1\b/m.test(loon), "Loon skip-proxy 不应包含被 127.0.0.0/8 覆盖的 127.0.0.1");
    assert.match(loon, /^bypass-tun = .*255\.255\.255\.255\/32/m, "Loon bypass-tun 应包含 255.255.255.255/32");
    assert.ok(!/^bypass-tun = .*239\.255\.255\.250\/32/m.test(loon), "Loon bypass-tun 不应包含冗余的 239.255.255.250/32");
    assert.match(loon, /^dns-server = system$/m, "Loon 应配置 dns-server = system 作为加密 DNS 回退");
    assert.match(loon, /^doh-server = https:\/\/223\.5\.5\.5\/dns-query, https:\/\/1\.12\.12\.12\/dns-query$/m);
    assert.match(loon, /^doh3-server = h3:\/\/223\.5\.5\.5\/dns-query$/m);
    assert.match(loon, /^ip-mode = dual$/m);
    assert.match(loon, /^ipv6-vif = auto$/m);
    assert.match(loon, /^sni-sniffing = true$/m);
    assert.match(loon, /^hijack-dns = \*:53$/m);
    assert.match(loon, /^disconnect-on-policy-change = true$/m);
    assert.match(loon, /^proxy-test-url = http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.ok(!/geoip-url/i.test(loon), "Loon 不应包含 geoip-url");
    assert.ok(!/ipasn-url/i.test(loon), "Loon 不应包含 ipasn-url");
    assert.ok(!loon.includes("FILTER_REGION.list"), "Loon 不应包含 FILTER_REGION.list");
    assertNoLegacyThirdPartySources(loon, "Loon");

    const hostSection = sliceSection(loon, "\n[Host]\n", "\n[Remote Proxy]\n", "Loon [Host]");
    for (const pat of ["*.lan", "*.local", "*.home.arpa", "*.home", "*.localhost", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Loon [Host] 缺少 ${pat}`);
    }

    const remoteProxySection = sliceSection(loon, "\n[Remote Proxy]\n", "\n[Remote Filter]\n", "Loon [Remote Proxy]");
    assert.ok(remoteProxySection.includes("block-quic=true"), "Loon [Remote Proxy] 应启用 block-quic=true");

    const groupSection = sliceSection(loon, "\n[Proxy Group]\n", "\n[Rule]\n", "Loon [Proxy Group]");
    assert.ok(
        !/(?:^|,\s*)url=/m.test(groupSection),
        "Loon 地区 url-test 组应继承 [General] proxy-test-url，不应重复配置 url="
    );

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
        "Loon [Rule] 严禁放置 GEOIP,CN"
    );
    assertNoInlineSynologyOrAppleTV(localRuleSection, "Loon");

    const remoteRuleSection = sliceSection(loon, "\n[Remote Rule]\n", null, "Loon [Remote Rule]");
    const remoteLines = remoteRuleSection
        .split("\n")
        .map(l => l.trim())
        .filter(l => l && !l.startsWith("#") && !l.startsWith("["));
    assert.equal(remoteLines.length, 22, `Loon [Remote Rule] 应正好包含 22 条远程规则集（实际 ${remoteLines.length}）`);
    for (const line of remoteLines) {
        assert.match(line, /,tag=[^,]+,enabled=true$/, `Loon [Remote Rule] 缺少 tag=... ,enabled=true: ${line}`);
        assert.ok(!/update-interval=/i.test(line), `Loon [Remote Rule] 不支持 update-interval=: ${line}`);
    }
    const expectedEntries = CLIENT_ORDERED_RULE_SETS.map(rs => ({
        label: rs.id,
        needle: `${SURGE_RULES_BASE}/${rs.id}.list,policy=${rs.policy},tag=`
    }));
    assertOrderedRuleNeedles(remoteRuleSection, expectedEntries, "Loon");
    assert.ok(
        remoteLines[remoteLines.length - 1].startsWith(`${SURGE_RULES_BASE}/cn-ip.list,policy=DIRECT,tag=`),
        "Loon [Remote Rule] 末条须为本仓 surge/cn-ip.list"
    );
    assertCirclePngFlags(loon, "Loon");
});

check("shadowrocket: #no-h3 异构回退、20 DOMAIN-SET + 2 IP RULE-SET、无 GEOIP/update-interval 与 Portal [Host]", () => {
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
    assert.match(shadowrocket, /^tun-excluded-routes = .*255\.255\.255\.255\/32/m, "Shadowrocket tun-excluded-routes 应包含 255.255.255.255/32");
    assert.ok(!/^tun-excluded-routes = .*239\.255\.255\.250\/32/m.test(shadowrocket), "Shadowrocket tun-excluded-routes 不应包含冗余的 239.255.255.250/32");

    const hostSection = sliceSection(shadowrocket, "\n[Host]\n", "\n[Proxy Group]\n", "Shadowrocket [Host]");
    for (const pat of ["*.lan", "*.local", "*.home.arpa", "*.home", "*.localhost", "captive.apple.com", "*.msftconnecttest.com", "*.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.ok(hostSection.includes(`${pat} = server:system`), `Shadowrocket [Host] 缺少 ${pat}`);
    }

    assert.ok(
        !shadowrocket.includes('policy-regex-filter="'),
        "Shadowrocket policy-regex-filter 不应带双引号"
    );
    const filterMatches = shadowrocket.match(/policy-regex-filter=\(\?i\)/g) || [];
    assert.equal(filterMatches.length, 20, "Shadowrocket 应有 20 个未加引号的 policy-regex-filter");
    const selectProxyNames = shadowrocket.match(/,policy-select-name=代理,/g) || [];
    assert.equal(selectProxyNames.length, 12, "Shadowrocket 11 个代理业务组与兜底组均应设置 policy-select-name=代理");
    const selectDirectNames = shadowrocket.match(/,policy-select-name=DIRECT,/g) || [];
    assert.equal(selectDirectNames.length, 2, "Shadowrocket Apple 与 Microsoft 组应设置 policy-select-name=DIRECT");
    const httpUrlTests = shadowrocket.match(/url=http:\/\/www\.gstatic\.com\/generate_204/g) || [];
    assert.equal(httpUrlTests.length, 5, "Shadowrocket 5 个地区 url-test 组均应使用 http:// 测速地址");

    const ruleSection = sliceSection(shadowrocket, "\n[Rule]\n", null, "Shadowrocket [Rule]");
    assert.ok(!/^RULE-SET,.*pre-matching/m.test(ruleSection), "Shadowrocket 混合型 RULE-SET 不应带 pre-matching");
    assert.ok(!ruleSection.includes("update-interval="), "Shadowrocket 规则不支持 update-interval=");
    assert.ok(!ruleSection.includes("DEST-PORT"), "Shadowrocket 应使用 DST-PORT 而非 DEST-PORT");
    assert.ok(!/^\s*GEOIP,CN\b/m.test(ruleSection), "Shadowrocket 应使用本仓 cn-ip.list，禁止使用 GEOIP,CN");
    assertNoLegacyThirdPartySources(shadowrocket, "Shadowrocket");
    assertNoInlineSynologyOrAppleTV(ruleSection, "Shadowrocket");

    assert.ok(ruleSection.includes("AND,((DST-PORT,123),(PROTOCOL,UDP)),DIRECT"));
    assert.ok(ruleSection.includes("DOMAIN-SUFFIX,local,DIRECT"));
    assert.ok(ruleSection.includes("IP-CIDR,192.168.0.0/16,DIRECT,no-resolve"));

    const expectedEntries = CLIENT_ORDERED_RULE_SETS.map(rs => {
        if (rs.type === "domain") {
            const suffix = rs.id === "ads" ? ",pre-matching" : "";
            return {
                label: rs.id,
                needle: `DOMAIN-SET,${DOMAIN_SET_BASE}/${rs.id}.list,${rs.policy}${suffix}`
            };
        }
        return {
            label: rs.id,
            needle: `RULE-SET,${SURGE_RULES_BASE}/${rs.id}.list,${rs.policy}`
        };
    });
    assertOrderedRuleNeedles(ruleSection, expectedEntries, "Shadowrocket");

    const domainSetLines = ruleSection.match(/^DOMAIN-SET,/gm) || [];
    assert.equal(domainSetLines.length, 20, "Shadowrocket 20 个域名规则集应全部使用 DOMAIN-SET");
});

check("quantumultx: SHA 钉死解析器、23 条全部 opt-parser=false（含 private-ip）、无 filter_local IP、9 条 NTP DNS 与锁 SHA 图标", () => {
    const generalSection = sliceSection(qx, "\n[general]\n", "\n[dns]\n", "QX [general]");
    assert.match(
        generalSection,
        new RegExp(`^resource_parser_url = https://cdn\\.jsdmirror\\.com/gh/KOP-XIAO/QuantumultX@${QX_PARSER_SHA}/Scripts/resource-parser\\.js$`, "m"),
        `QX resource_parser_url 应锁定 SHA ${QX_PARSER_SHA}`
    );
    assert.ok(!generalSection.includes("QuantumultX@master/"), "QX resource_parser_url 不应使用漂移的 @master");
    assert.match(generalSection, /^udp_drop_list = QUIC$/m);
    assert.match(generalSection, /^icmp_auto_reply = true$/m);
    assert.match(generalSection, /^excluded_routes = .*127\.0\.0\.0\/8.*224\.0\.0\.0\/4.*255\.255\.255\.255\/32/m, "QX excluded_routes 应含回环、224.0.0.0/4 与 255.255.255.255/32");
    assert.match(generalSection, /^dns_exclusion_list = localhost,.*\*\.cmpassport\.com.*\*\.3gppnetwork\.org.*\*\.push\.apple\.com/m, "QX dns_exclusion_list 应含 localhost、运营商域名、3gppnetwork 与 push.apple.com");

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
    const qxNtpDomains = [
        "*.ntp.org",
        "time.apple.com",
        "time.asia.apple.com",
        "time.windows.com",
        "time.android.com",
        "time.nist.gov",
        "ntp.aliyun.com",
        "ntp.tencent.com",
        "ntp.ntsc.ac.cn"
    ];
    for (const pat of qxNtpDomains) {
        assert.ok(dnsSection.includes(`server = /${pat}/223.5.5.5`), `QX [dns] 缺少 NTP 明文解析: ${pat}`);
    }
    const serverLines = dnsSection.split("\n").map(l => l.trim()).filter(l => /^server\s*=/.test(l));
    for (const line of serverLines) {
        assert.match(line, /^server = \/[^/]+\/(?:system|223\.5\.5\.5)$/, `QX [dns] 不应包含会被 doh-server 覆盖的全局 server=: ${line}`);
    }

    assert.ok(!qx.includes("hidden=1"), "QX 不支持隐藏策略组，不应包含 hidden=1");
    assertNoLegacyThirdPartySources(qx, "QuantumultX");
    assertCirclePngFlags(qx, "QX");

    const filterRemote = sliceSection(qx, "\n[filter_remote]\n", "\n[filter_local]\n", "QX [filter_remote]");
    assert.ok(!filterRemote.includes("FILTER_REGION"), "QX [filter_remote] 不应包含 FILTER_REGION");
    assert.ok(!filterRemote.includes("inserted-resource=true"), "QX [filter_remote] 不应包含 inserted-resource=true");
    assert.ok(!filterRemote.includes("opt-parser=true"), "QX [filter_remote] 全部 23 条均为原生格式，不应包含 opt-parser=true");

    const remoteLines = filterRemote
        .split("\n")
        .map(l => l.trim())
        .filter(l => l && !l.startsWith("#") && !l.startsWith(";") && !l.startsWith("["));
    assert.equal(remoteLines.length, 23, `QX [filter_remote] 应正好包含 23 条远程规则集（实际 ${remoteLines.length}）`);
    for (const line of remoteLines) {
        assert.ok(line.includes("opt-parser=false"), `QX [filter_remote] 须设置 opt-parser=false: ${line}`);
        assert.ok(line.includes("enabled=true"), `QX [filter_remote] 须设置 enabled=true: ${line}`);
    }

    const qxPrivateIpEntry = { id: "private-ip", type: "ip", policy: "DIRECT", qxPolicy: "direct" };
    const qxOrderedRuleSets = [
        ...CLIENT_ORDERED_RULE_SETS.filter(rs => rs.id !== "telegram-ip" && rs.id !== "cn-ip"),
        qxPrivateIpEntry,
        CLIENT_ORDERED_RULE_SETS.find(rs => rs.id === "telegram-ip"),
        CLIENT_ORDERED_RULE_SETS.find(rs => rs.id === "cn-ip")
    ];
    const expectedEntries = qxOrderedRuleSets.map(rs => ({
        label: rs.id,
        needle: `${QX_RULES_BASE}/${rs.id}.list`
    }));
    assertOrderedRuleNeedles(filterRemote, expectedEntries, "QuantumultX");
    for (const rs of qxOrderedRuleSets) {
        const interval = rs.id === "ads" ? 86400 : 604800;
        const lineRe = new RegExp(
            `^${escapeRegExp(`${QX_RULES_BASE}/${rs.id}.list`)},\\s*tag=[^,]+,\\s*force-policy=${escapeRegExp(rs.qxPolicy)},\\s*update-interval=${interval},\\s*opt-parser=false,\\s*enabled=true$`,
            "m"
        );
        assert.match(filterRemote, lineRe, `QX [filter_remote] ${rs.id}.list 参数不符合契约`);
    }
    assert.ok(
        remoteLines[remoteLines.length - 1].startsWith(`${QX_RULES_BASE}/cn-ip.list,`),
        "QX [filter_remote] 末条须为本仓 quantumult-x/cn-ip.list"
    );

    const filterLocal = sliceSection(qx, "\n[filter_local]\n", null, "QX [filter_local]");
    assert.ok(!/,\s*no-resolve\b/i.test(filterLocal), "QX [filter_local] 不应包含无效的 no-resolve 参数");
    assert.ok(!/^\s*geoip\s*,/im.test(filterLocal), "QX [filter_local] 不应包含 geoip 规则");
    assert.ok(
        !/^\s*ip6?-cidr\s*,/im.test(filterLocal),
        "QX [filter_local] 不应包含 ip-cidr/ip6-cidr 规则（私网 IP 须在远程域名规则之后由 private-ip.list 匹配）"
    );
    assertNoInlineSynologyOrAppleTV(filterLocal, "QuantumultX");
    for (const inlineRule of [
        "host-suffix, local, direct",
        "host-suffix, lan, direct",
        "host-suffix, home, direct",
        "host-suffix, home.arpa, direct",
        "host, localhost, direct"
    ]) {
        assert.ok(filterLocal.includes(inlineRule), `QX [filter_local] 缺少内联局域网域名规则: ${inlineRule}`);
    }
    assert.match(filterLocal, /^host, time\.apple\.com, direct$/m, "QX 应有对时域名本地直连规则");
    assert.match(filterLocal, /^host-suffix, ntp\.org, direct$/m);
    assert.ok(
        filterLocal.indexOf("host, time.apple.com, direct") < filterLocal.indexOf("final, 兜底"),
        "对时直连规则须位于 final 之前"
    );
});

check("stash: 2 路加密 DNS、select 组 lazy:true、本仓 .mrs（tv-domain/private-ip/ads 86400s）、DNS rcode 与锁 SHA 图标", () => {
    assert.ok(!/^ipv6:\s*false\b/m.test(stash), "Stash 不应显式关闭 ipv6");
    assert.match(stash, /^\s{4}benchmark-url:\s*http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(stash, /^\s{4}benchmark-timeout:\s*5$/m);
    assert.ok(!/^sniffer:/m.test(stash), "Stash 不应包含 mihomo 专用的 sniffer: 块");
    assertNoLegacyThirdPartySources(stash, "Stash");

    const dnsBlock = sliceSection(stash, "\ndns:\n", "\nproxy-groups:\n", "Stash dns:");
    assert.ok(!/^\s+enable:/m.test(dnsBlock), "Stash dns 不应包含 enable");
    assert.ok(!/^\s+enhanced-mode:/m.test(dnsBlock), "Stash dns 不应包含 enhanced-mode");
    assert.ok(!/^\s+ipv6:/m.test(dnsBlock), "Stash dns 不应包含 ipv6");
    const nsBlock = sliceSection(dnsBlock, "\n  nameserver:\n", "\n  nameserver-policy:", "Stash dns.nameserver:");
    const nsItems = [...nsBlock.matchAll(/^\s{4}-\s+(.+)$/gm)].map(m => m[1].trim());
    assert.deepEqual(
        nsItems,
        ["'https://223.5.5.5/dns-query#h3=true'", "https://1.12.12.12/dns-query"],
        "Stash dns.nameserver 应配置 2 路跨厂商加密 DNS（#h3=true + DoH）"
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
    for (const rs of [
        "rule-set:cn-domain",
        "rule-set:games-download-cn-domain",
        "rule-set:apple-cn-domain",
        "rule-set:microsoft-cn-domain",
        "rule-set:ads-domain"
    ]) {
        assert.ok(
            fifBlock.includes(`- '${rs}'`),
            `Stash fake-ip-filter 应包含 '${rs}'`
        );
    }

    const groupsBlock = sliceSection(stash, "\nproxy-groups:\n", "\nrule-providers:\n", "Stash proxy-groups:");
    assert.ok(!/^\s+url:/m.test(groupsBlock), "Stash url-test 组应由 provider benchmark-url 统一测速，不应冗余配置 url:");
    const selectBlocks = groupsBlock.match(/^  - name: .+\n    type: select\n    lazy: true$/gm) || [];
    assert.equal(selectBlocks.length, 16, "Stash 全部 16 个 select 组均应开启 lazy: true 避免后台全量测速");

    const providersBlock = sliceSection(stash, "\nrule-providers:\n", "\nrules:\n", "Stash rule-providers:");
    assert.match(
        providersBlock,
        new RegExp(`ads-domain:[\\s\\S]*?url: "${escapeRegExp(ADS_MRS_URL)}"\\n    interval: 86400`),
        "Stash ads-domain 应指向本仓 mrs/domain/ads.mrs 且 interval: 86400"
    );
    assert.match(
        providersBlock,
        new RegExp(`tv-domain:[\\s\\S]*?url: "${escapeRegExp(`${MRS_DOMAIN_BASE}/tv.mrs`)}"`),
        "Stash tv-domain 应指向本仓 mrs/domain/tv.mrs"
    );
    assert.match(
        providersBlock,
        new RegExp(`private-ip:[\\s\\S]*?url: "${escapeRegExp(`${MRS_IP_BASE}/private-ip.mrs`)}"`),
        "Stash private-ip 应指向本仓 mrs/ip/private-ip.mrs"
    );
    const providerUrlMatches = [...providersBlock.matchAll(/^\s+url:\s*"([^"]+)"/gm)].map(m => m[1]);
    assert.equal(providerUrlMatches.length, 24, `Stash rule-providers 应包含 24 个 .mrs 规则集（实际 ${providerUrlMatches.length}）`);
    for (const u of providerUrlMatches) {
        assert.ok(
            (u.startsWith(`${MRS_DOMAIN_BASE}/`) || u.startsWith(`${MRS_IP_BASE}/`)) && u.endsWith(".mrs"),
            `Stash rule-provider URL 应指向本仓 mrs/{domain,ip}/*.mrs: ${u}`
        );
    }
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
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,ads-domain,REJECT,no-track(?:,pre-matching)?$/m);
    assert.ok(ruleItems.includes("AND,((DST-PORT,123),(NETWORK,udp)),DIRECT"), "Stash 缺少 NTP 直连规则");
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,tv-domain,TV$/m, "Stash rules 应使用聚合 RULE-SET,tv-domain,TV");
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,private-ip,DIRECT,no-resolve$/m, "Stash rules 应使用 RULE-SET,private-ip,DIRECT,no-resolve");
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,telegram-ip,Telegram,no-resolve$/m);
    assert.match(rulesBlock, /^\s+-\s+RULE-SET,cn-ip,DIRECT,no-resolve$/m);
    const stashOrderedEntries = [
        { label: "private-domain", needle: "- RULE-SET,private-domain,DIRECT" },
        { label: "private-ip", needle: "- RULE-SET,private-ip,DIRECT,no-resolve" },
        ...CLIENT_ORDERED_RULE_SETS.flatMap(rs => {
            const rsName = rs.type === "domain" ? `${rs.id}-domain` : rs.id;
            const suffix = rs.id === "ads" ? ",no-track" : (rs.type === "ip" ? ",no-resolve" : "");
            const entry = {
                label: rsName,
                needle: `- RULE-SET,${rsName},${rs.policy}${suffix}`
            };
            if (rs.id === "microsoft-cn") {
                return [entry, { label: "ntp", needle: "- AND,((DST-PORT,123),(NETWORK,udp)),DIRECT" }];
            }
            return [entry];
        }),
        { label: "MATCH", needle: "- MATCH,兜底" }
    ];
    assertOrderedRuleNeedles(rulesBlock, stashOrderedEntries, "Stash");
    assertMrsRuleSets(providerSet, ruleItems, "Stash");
    assertAIBeforeGithub(ruleItems, "Stash");
    assertCirclePngFlags(stash, "Stash");
});

check("egern: YAML 1.2 锚点、隐藏载体组与 flatten、vif_excluded_routes、23 条本仓 egern/*.yaml（含 private）与锁 SHA 图标", () => {
    assert.match(egern, /^ipv6:\s*true$/m);
    assert.match(egern, /^close_connections_on_policy_change:\s*true$/m);
    assert.match(egern, /^proxy_latency_test_url:\s*http:\/\/www\.gstatic\.com\/generate_204$/m);
    assert.match(egern, /^hijack_dns:\n\s+-\s+"?\*"?$/m, "Egern 应配置 hijack_dns");
    assertNoLegacyThirdPartySources(egern, "Egern");

    const bypassBlock = sliceSection(egern, "\nbypass_tunnel_proxy:\n", "\nvif_excluded_routes:\n", "Egern bypass_tunnel_proxy:");
    assert.ok(bypassBlock.includes('"224.0.0.0/4"'), "Egern bypass_tunnel_proxy 应包含 224.0.0.0/4");
    assert.ok(bypassBlock.includes('"255.255.255.255/32"'), "Egern bypass_tunnel_proxy 应包含 255.255.255.255/32");
    assert.ok(bypassBlock.includes('"ff00::/8"'), "Egern bypass_tunnel_proxy 应包含 ff00::/8");

    const vifBlock = sliceSection(egern, "\nvif_excluded_routes:\n", "\nreal_ip_domains:\n", "Egern vif_excluded_routes:");
    for (const cidr of ["10.0.0.0/8", "127.0.0.0/8", "192.168.0.0/16", "224.0.0.0/4", "255.255.255.255/32", "fe80::/10", "fc00::/7", "ff00::/8"]) {
        assert.ok(vifBlock.includes(`"${cidr}"`), `Egern vif_excluded_routes 缺少 ${cidr}`);
    }

    const realIpBlock = sliceSection(egern, "\nreal_ip_domains:\n", "\ndns:\n", "Egern real_ip_domains:");
    assert.ok(realIpBlock.includes('"*.push.apple.com"'), "Egern real_ip_domains 应包含 *.push.apple.com");
    assert.ok(realIpBlock.includes('"*.3gppnetwork.org"'), "Egern real_ip_domains 应包含 *.3gppnetwork.org");
    assert.ok(realIpBlock.includes('"stun.*"'), "Egern real_ip_domains 应包含 stun.*");
    assert.ok(realIpBlock.includes('"*.stun.*"'), "Egern real_ip_domains 应包含 *.stun.*");

    const groupsBlock = sliceSection(egern, "\npolicy_groups:\n", "\nrules:\n", "Egern policy_groups:");
    assert.match(
        groupsBlock,
        /- select:\n\s+name: 订阅节点\n\s+urls: &sub_urls\n[\s\S]*?\n\s+filter: &exclude_filter "[^"]+"\n[\s\S]*?\n\s+hidden: true/,
        "Egern 应配置隐藏载体组 订阅节点（hidden: true、&sub_urls、&exclude_filter）"
    );
    assert.match(
        groupsBlock,
        /- select:\n\s+name: 静态\n\s+policies: \[订阅节点\]\n\s+flatten: true/,
        "Egern 静态组应通过 policies: [订阅节点] + flatten: true 复用载体组"
    );
    for (const region of ["香港", "日本", "新加坡", "台湾", "美国"]) {
        assert.match(
            groupsBlock,
            new RegExp(`- smart:\\n\\s+name: ${region}\\n\\s+policies: \\[订阅节点\\]\\n\\s+flatten: true\\n\\s+filter: "[^"]+"`),
            `Egern ${region} smart 组应通过 policies: [订阅节点] + flatten: true 复用载体组`
        );
    }
    const businessGroups = groupsBlock.match(
        /policies:\s*\[(?:代理, DIRECT|DIRECT, 代理), 香港, 日本, 新加坡, 台湾, 美国\]\n\s+urls:\s*\*sub_urls\n\s+filter:\s*(?:&other_filter "[^"]+"|\*other_filter)/g
    ) || [];
    assert.equal(businessGroups.length, 14, "Egern 13 业务组 + 兜底组应全部使用 policies + *sub_urls + other_filter");
    assert.ok(groupsBlock.includes("urls: &sub_urls"), "Egern 应定义 &sub_urls 锚点");
    assert.ok(groupsBlock.includes("filter: &exclude_filter "), "Egern 应定义 &exclude_filter 锚点");
    assert.ok(groupsBlock.includes("filter: &other_filter "), "Egern 应定义 &other_filter 锚点");
    assertCirclePngFlags(egern, "Egern");

    const rulesBlock = sliceSection(egern, "\nrules:\n", null, "Egern rules:");
    assertNoInlineSynologyOrAppleTV(rulesBlock, "Egern");
    assert.ok(!/^\s*-\s*geoip:/m.test(rulesBlock), "Egern rules 不应包含 geoip 规则（应使用本仓 egern/cn-ip.yaml）");
    assert.match(
        rulesBlock,
        /- ip_cidr6:\n\s+match: "ff00::\/8"\n\s+policy: DIRECT\n\s+no_resolve: true/,
        "Egern rules 应内联 IPv6 组播 ff00::/8 直连"
    );
    assert.match(
        rulesBlock,
        /- and:\n\s+match:\n\s+- dest_port:\n\s+match: "123"\n\s+- protocol:\n\s+match: udp\n\s+policy: DIRECT/,
        "Egern 缺少 NTP 直连规则"
    );
    assert.match(rulesBlock, /- ip_cidr:\n\s+match: 1\.1\.1\.1\/32\n\s+policy: 代理\n\s+no_resolve: true/);
    assert.match(rulesBlock, /- ip_cidr:\n\s+match: 8\.8\.8\.8\/32\n\s+policy: 代理\n\s+no_resolve: true/);

    const expectedEntries = CLIENT_ORDERED_RULE_SETS.map(rs => ({
        label: rs.id,
        needle: `match: "${EGERN_RULES_BASE}/${rs.id}.yaml"`
    }));
    assertOrderedRuleNeedles(rulesBlock, expectedEntries, "Egern");

    assert.match(
        rulesBlock,
        new RegExp(`- rule_set:\\n\\s+match: "${escapeRegExp(`${EGERN_RULES_BASE}/private.yaml`)}"\\n\\s+policy: DIRECT\\n\\s+update_interval: 604800`),
        "Egern rules 应引用本仓 egern/private.yaml 直连"
    );

    const ruleSetMatches = [...rulesBlock.matchAll(/^\s*-\s*rule_set:/gm)];
    assert.equal(ruleSetMatches.length, 23, `Egern rules 应正好包含 23 条 rule_set（含 private.yaml，实际 ${ruleSetMatches.length}）`);
    for (const rs of CLIENT_ORDERED_RULE_SETS) {
        const interval = rs.id === "ads" ? 86400 : 604800;
        const re = new RegExp(
            `- rule_set:\\n\\s+match: "${escapeRegExp(`${EGERN_RULES_BASE}/${rs.id}.yaml`)}"\\n\\s+policy: ${escapeRegExp(rs.policy)}\\n\\s+update_interval: ${interval}`
        );
        assert.match(rulesBlock, re, `Egern rules ${rs.id}.yaml 规则块格式/策略/更新间隔不匹配`);
    }
});

check("egern: DNS 国内外拆分——本仓 egern/ads.yaml(86400s) 与国内直连集（含 synology）、forward 目标存在、NTP bootstrap 与 block_ips 无回环", () => {
    const dnsBlock = sliceSection(egern, "\ndns:\n", "\nproxies: []\n", "Egern dns:");
    const blockIpsSection = sliceSection(dnsBlock, "\n  block_ips:\n", "\n  upstreams:\n", "Egern dns.block_ips:");
    assert.ok(blockIpsSection.includes('"0.0.0.0"'), "Egern dns.block_ips 应包含 0.0.0.0");
    assert.ok(!/^\s+-\s+"?127\.0\.0\.1"?/m.test(blockIpsSection), "Egern dns.block_ips 不应包含 127.0.0.1");
    assert.ok(!/^\s+-\s+"?::1"?/m.test(blockIpsSection), "Egern dns.block_ips 不应包含 ::1");

    const upstreamsBlock = sliceSection(dnsBlock, "\n  upstreams:\n", "\n  proxy_nameservers:\n", "Egern dns.upstreams:");
    const definedUpstreams = new Set([...upstreamsBlock.matchAll(/^    ([A-Za-z0-9_-]+):\s*$/gm)].map(m => m[1]));
    const allowedForwardValues = new Set(["system", "bootstrap", "reject", ...definedUpstreams]);

    const foreignBlock = sliceSection(dnsBlock, "\n    foreign:\n", "\n  proxy_nameservers:\n", "Egern dns.upstreams.foreign:");
    const foreignCode = foreignBlock.split("\n").filter(l => !l.trim().startsWith("#")).join("\n");
    assert.ok(!foreignCode.includes("h3://"), "Egern 海外上游不应启用 h3://（避免主流 TCP 节点默认 block_quic 触发无效探测）");
    assert.ok(foreignCode.includes("https://1.1.1.1/dns-query") && foreignCode.includes("https://8.8.8.8/dns-query"), "Egern 海外上游应配置 2 路 DoH");

    assert.ok(dnsBlock.includes("proxy_nameservers:"), "应配置 proxy_nameservers 固定节点解析，避免循环依赖");
    assert.ok(dnsBlock.includes("h3://223.5.5.5/dns-query"), "应配置国内 DoH3 上游");
    const forwardBlock = sliceSection(dnsBlock, "\n  forward:\n", null, "Egern dns.forward:");
    const forwardValues = [...forwardBlock.matchAll(/^\s+value:\s*([^\s#]+)/gm)].map(m => m[1].trim());
    assert.ok(forwardValues.length > 0, "Egern dns.forward 应至少包含一条转发规则");
    for (const val of forwardValues) {
        assert.ok(
            allowedForwardValues.has(val),
            `Egern dns.forward 引用了未定义的上游目标: ${val}（允许: ${[...allowedForwardValues].join(", ")}）`
        );
    }
    assert.match(
        forwardBlock,
        new RegExp(`proxy_rule_set:\\n\\s+match: "${escapeRegExp(`${EGERN_RULES_BASE}/ads.yaml`)}"\\n\\s+value: reject\\n\\s+update_interval: 86400`),
        "Egern dns.forward 应通过本仓 egern/ads.yaml 在 DNS 层拦截广告（86400s）"
    );
    for (const [kind, dom] of [
        ["domain", "captive.apple.com"],
        ["domain_suffix", "msftconnecttest.com"],
        ["domain_suffix", "msftncsi.com"],
        ["domain", "lancache.steamcontent.com"],
        ["domain_suffix", "3gppnetwork.org"],
        ["domain_suffix", "home"]
    ]) {
        assert.match(
            forwardBlock,
            new RegExp(`${kind}:\\n\\s+match: ${dom.replace(/\./g, "\\.")}\\n\\s+value: system`),
            `Egern dns.forward 应将 ${dom} 指向 system`
        );
    }
    assert.match(
        forwardBlock,
        new RegExp(`proxy_rule_set:\\n\\s+match: "${escapeRegExp(`${EGERN_RULES_BASE}/private.yaml`)}"\\n\\s+value: system\\n\\s+update_interval: 604800`),
        "Egern dns.forward 应通过本仓 egern/private.yaml 将私有域转发至 system"
    );
    const fallbackMatch = /match:\s*"\*"\n\s+value:\s*foreign/.exec(forwardBlock);
    assert.ok(fallbackMatch, "兜底转发应指向海外上游组");
    const fallbackIdx = fallbackMatch.index;
    const ntpSuffixMatch = /(?:domain_suffix:\n\s+match:\s*["']?ntp\.org["']?|domain_wildcard:\n\s+match:\s*["']?\*\.ntp\.org["']?)\n\s+value:\s*bootstrap\b/.exec(forwardBlock);
    assert.ok(ntpSuffixMatch && ntpSuffixMatch.index < fallbackIdx, "Egern dns.forward 应在兜底转发前将 *.ntp.org 指向 bootstrap");
    for (const dom of [
        "time.windows.com",
        "time.apple.com",
        "time.asia.apple.com",
        "time.android.com",
        "time.nist.gov",
        "ntp.aliyun.com",
        "ntp.tencent.com",
        "ntp.ntsc.ac.cn"
    ]) {
        const re = new RegExp(`domain:\\n\\s+match:\\s*["']?${escapeRegExp(dom)}["']?\\n\\s+value:\\s*bootstrap\\b`);
        const m = re.exec(forwardBlock);
        assert.ok(m && m.index < fallbackIdx, `Egern dns.forward 应在兜底转发前将 ${dom} 指向 bootstrap`);
    }
    assert.match(
        forwardBlock,
        /domain_suffix:\n\s+match: cn\n\s+value: china/,
        "Egern dns.forward 应包含 domain_suffix: cn -> china"
    );
    for (const cnSet of ["synology", "games-download-cn", "apple-cn", "microsoft-cn", "cn"]) {
        const m = new RegExp(`proxy_rule_set:\\n\\s+match: "${escapeRegExp(`${EGERN_RULES_BASE}/${cnSet}.yaml`)}"\\n\\s+value: china(?:\\n\\s+update_interval: 604800)?`).exec(forwardBlock);
        assert.ok(m && m.index < fallbackIdx, `Egern dns.forward 应在兜底转发前将 egern/${cnSet}.yaml 拆分到国内上游`);
    }
    assert.ok(!/match: "\*"\n\s+value: china/.test(forwardBlock), "不应把全部域名转发到国内上游");
});

// 2b. YAML 基础结构校验（ClashRule.yaml / ConcordRule.yaml / Stash.yaml / Egern.yaml / workflows）
check("yaml-structure: YAML 无制表符、缩进与列表合法、无未闭合引号、无作用域重复键且锚点/别名有效", () => {
    const yamlTargets = [
        ["clients/Clash/ClashRule.yaml", readUtf8("clients/Clash/ClashRule.yaml")],
        ["clients/Concord/ConcordRule.yaml", readUtf8("clients/Concord/ConcordRule.yaml")],
        ["clients/Stash/Stash.yaml", stash],
        ["clients/Egern/Egern.yaml", egern],
        [".github/workflows/verify.yml", readUtf8(".github/workflows/verify.yml")],
        [".github/workflows/check-urls.yml", readUtf8(".github/workflows/check-urls.yml")],
        [".github/workflows/sync-rules.yml", readUtf8(".github/workflows/sync-rules.yml")]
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

    function stripQuotedStrings(segment) {
        return segment
            .replace(/"(?:\\.|[^"\\])*"/g, " ")
            .replace(/'(?:''|[^'])*'/g, " ");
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

            if (trimmed.startsWith("#") || trimmed === "---") continue;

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

            // 解析锚点定义 (&name) 与别名引用 (*name)，兼容标量、数组项 (- *alias) 与流式序列 ([*alias])
            const unquotedPart = stripQuotedStrings(codePart);
            for (const m of unquotedPart.matchAll(/(?:^|[\s:[-])&([A-Za-z0-9_-]+)(?=[\s,\]}]|$)/g)) {
                assert.ok(!anchors.has(m[1]), `${name}:${i + 1} 重复定义锚点: &${m[1]}`);
                anchors.add(m[1]);
            }
            for (const m of unquotedPart.matchAll(/(?:^|[\s,:[-])\*([A-Za-z0-9_-]+)(?=[\s,\]}]|$)/g)) {
                const alias = m[1];
                assert.ok(anchors.has(alias), `${name}:${i + 1} 引用了未定义或尚未声明的锚点: *${alias}`);
                aliasCounts.set(alias, (aliasCounts.get(alias) || 0) + 1);
            }

            if (/(?::|-)\s*[|>][+-]?\d*$/.test(codePart)) {
                blockScalarIndent = indent;
            }
        }

        if (name === "clients/Egern/Egern.yaml") {
            assert.equal(aliasCounts.get("sub_urls"), 14, "clients/Egern/Egern.yaml 应有 14 处 *sub_urls 引用");
            assert.equal(aliasCounts.get("other_filter"), 13, "clients/Egern/Egern.yaml 应有 13 处 *other_filter 引用");
        }
        if (name === "clients/Clash/ClashRule.yaml" || name === "clients/Concord/ConcordRule.yaml") {
            assert.equal(aliasCounts.get("core_region_exclude"), 13, `${name} 应有 13 处 *core_region_exclude 引用`);
        }
    }
});

// 2c. 7 端静态配置策略组/规则集交叉引用完整性、规则选项/关键字白名单、无重名组与 DAG 无环检查
check("static-cross-references: 7 端静态配置策略组完整有序/无重名/无环、规则关键字/选项合规与交叉引用完整", () => {
    const surgeBuiltins = new Set(["DIRECT", "REJECT", "REJECT-DROP", "REJECT-TINYGIF", "REJECT-NO-DROP"]);
    const coreRegions = ["香港", "日本", "新加坡", "台湾", "美国"];
    function assertCanonicalGroupOrder(orderedNames, client, { expectCarrier = false } = {}) {
        assert.equal(orderedNames[0], "代理", `${client} 首个策略组应为 代理`);
        assert.equal(orderedNames[1], "静态", `${client} 静态 策略组应紧跟在 代理 之下`);
        if (expectCarrier) {
            assert.equal(orderedNames[2], "订阅节点", `${client} 隐藏载体组 订阅节点 应位于 静态 之后`);
        }
        const expectedCore = [
            "代理",
            "静态",
            ...(expectCarrier ? ["订阅节点"] : []),
            ...BUSINESS_GROUP_ORDER,
            ...coreRegions,
            "兜底"
        ];
        assert.deepEqual(
            orderedNames,
            expectedCore,
            `${client} 策略组集合或顺序偏离规范（应为 代理/静态/${expectCarrier ? "订阅节点/" : ""}13 业务组/5 地区/兜底）`
        );
    }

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
            ruleOptions: new Set(["no-resolve", "pre-matching"]),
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
        assertCanonicalGroupOrder(
            groupLines.map(([name]) => name),
            client,
            { expectCarrier: client === "Surge" || client === "Surfboard" }
        );
        for (const region of coreRegions) {
            const match = groupLines.find(([name]) => name === region);
            assert.ok(match && !/\bhidden\s*=/.test(match[1]), `${client} 地区组 ${region} 不应配置 hidden`);
        }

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
        assertCanonicalGroupOrder(groupLines.map(([name]) => name), "Loon");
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
        assertCanonicalGroupOrder(policyLines.map(([name]) => name), "QuantumultX");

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
        const orderedGroups = [];
        for (const m of groupsSec.matchAll(/^  - name:\s*(.+)$/gm)) {
            const name = m[1].trim();
            assert.ok(!definedGroups.has(name), `Stash proxy-groups 存在重复策略组名: ${name}`);
            definedGroups.add(name);
            orderedGroups.push(name);
        }
        assertCanonicalGroupOrder(orderedGroups, "Stash");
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
        const orderedGroups = [];
        for (const m of groupsSec.matchAll(/^\s+name:\s*(.+)$/gm)) {
            const name = m[1].trim();
            assert.ok(!definedGroups.has(name), `Egern policy_groups 存在重复策略组名: ${name}`);
            definedGroups.add(name);
            orderedGroups.push(name);
        }
        assertCanonicalGroupOrder(orderedGroups, "Egern", { expectCarrier: true });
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
        assert.ok(targets.length >= 25, `Egern rules 数量异常: ${targets.length}`);
        for (const target of targets) {
            assert.ok(definedGroups.has(target) || egernBuiltins.has(target), `Egern rules 目标不存在: ${target}`);
        }
        assert.match(rulesSec.trimEnd(), /- default:\n\s+policy: 兜底$/, "Egern 末条规则应为 default -> 兜底");
    }
});

// 2d. 全 9 端核心 real-ip / Portal 系统 DNS / .home 与 Portal 规则直连 / 6 端回环 REJECT / Apple & Microsoft 默认直连 / Qure SHA 锁定
check("cross-client-parity: 全 9 端 real-ip、Portal/LANCache、回环 REJECT、Apple/Microsoft 默认直连与 Qure SHA 锁定一致", () => {
    const clashYaml = readUtf8("clients/Clash/ClashRule.yaml");
    const concordYaml = readUtf8("clients/Concord/ConcordRule.yaml");

    // 全仓配置禁止漂移的 Koolson/Qure@master，全部 Qure 图标锁定至 QURE_ICON_SHA
    for (const [label, text] of [
        ["ClashRule.js", clashJs],
        ["ClashRule.yaml", clashYaml],
        ["ConcordRule.js", concordJs],
        ["ConcordRule.yaml", concordYaml],
        ["Surge.conf", surge],
        ["Surfboard.conf", surfboard],
        ["Loon.conf", loon],
        ["Shadowrocket.conf", shadowrocket],
        ["QuantumultX.conf", qx],
        ["Stash.yaml", stash],
        ["Egern.yaml", egern]
    ]) {
        assert.ok(!text.includes("Koolson/Qure@master"), `${label} 禁止使用漂移的 Koolson/Qure@master`);
        for (const m of text.matchAll(/Koolson\/Qure@([^/\s"'`]+)/g)) {
            assert.equal(m[1], QURE_ICON_SHA, `${label} Qure 图标未锁定 SHA ${QURE_ICON_SHA}: ${m[1]}`);
        }
    }

    const coreRealIpNeedles = [
        "home",
        "ntp.org",
        "time.apple.com",
        "time.windows.com",
        "captive.apple.com",
        "msftconnecttest.com",
        "msftncsi.com",
        "steamcontent.com",
        "battle.net",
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
        "lancache.steamcontent.com",
        "3gppnetwork.org"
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

    // 6 端静态配置回环 REJECT 规则校验
    const loopbackRules = [
        "IP-CIDR,127.0.0.0/8,REJECT,no-resolve",
        "IP-CIDR,0.0.0.0/32,REJECT,no-resolve",
        "IP-CIDR6,::1/128,REJECT,no-resolve",
        "IP-CIDR6,::/128,REJECT,no-resolve"
    ];
    for (const [client, text] of [
        ["Surge", surge],
        ["Surfboard", surfboard],
        ["Loon", loon],
        ["Shadowrocket", shadowrocket],
        ["Stash", stash]
    ]) {
        for (const rule of loopbackRules) {
            assert.ok(text.includes(rule), `${client} 缺少回环阻断规则: ${rule}`);
        }
    }
    for (const [ruleType, cidr] of [
        ["ip_cidr", "127.0.0.0/8"],
        ["ip_cidr", "0.0.0.0/32"],
        ["ip_cidr6", "::1/128"],
        ["ip_cidr6", "::/128"]
    ]) {
        assert.match(
            egern,
            new RegExp(`- ${ruleType}:\\n\\s+match: "?${escapeRegExp(cidr)}"?\\n\\s+policy: REJECT\\n\\s+no_resolve: true`),
            `Egern 缺少回环阻断规则: ${ruleType} ${cidr}`
        );
    }

    // 全 9 端 .home 直连规则
    assert.ok(surge.includes("DOMAIN-SUFFIX,home,DIRECT"), "Surge 缺少 .home 直连规则");
    assert.ok(surfboard.includes("DOMAIN-SUFFIX,home,DIRECT"), "Surfboard 缺少 .home 直连规则");
    assert.ok(loon.includes("DOMAIN-SUFFIX,home,DIRECT"), "Loon 缺少 .home 直连规则");
    assert.ok(shadowrocket.includes("DOMAIN-SUFFIX,home,DIRECT"), "Shadowrocket 缺少 .home 直连规则");
    assert.ok(qx.includes("host-suffix, home, direct"), "QX 缺少 .home 直连规则");
    assert.ok(stash.includes("DOMAIN-SUFFIX,home,DIRECT"), "Stash 缺少 .home 直连规则");
    assert.match(egern, /- domain_suffix:\n\s+match: home\n\s+policy: DIRECT/, "Egern 缺少 .home 直连规则");
    assert.ok(clashJs.includes('"DOMAIN-SUFFIX,home,DIRECT"'), "ClashRule.js 缺少 .home 直连规则");
    assert.ok(clashYaml.includes("'DOMAIN-SUFFIX,home,DIRECT'"), "ClashRule.yaml 缺少 .home 直连规则");
    assert.ok(concordJs.includes('"DOMAIN-SUFFIX,home,DIRECT"'), "ConcordRule.js 缺少 .home 直连规则");
    assert.ok(concordYaml.includes("'DOMAIN-SUFFIX,home,DIRECT'"), "ConcordRule.yaml 缺少 .home 直连规则");

    // 全 9 端 Captive Portal 与 Steam LANCache 规则层直连
    const portalDirectRules = [
        "DOMAIN,captive.apple.com,DIRECT",
        "DOMAIN-SUFFIX,msftconnecttest.com,DIRECT",
        "DOMAIN-SUFFIX,msftncsi.com,DIRECT",
        "DOMAIN,lancache.steamcontent.com,DIRECT"
    ];
    for (const [client, text] of [
        ["Surge", surge],
        ["Surfboard", surfboard],
        ["Loon", loon],
        ["Shadowrocket", shadowrocket],
        ["Stash", stash],
        ["ClashRule.js", clashJs],
        ["ClashRule.yaml", clashYaml],
        ["ConcordRule.js", concordJs],
        ["ConcordRule.yaml", concordYaml]
    ]) {
        for (const rule of portalDirectRules) {
            assert.ok(text.includes(rule), `${client} 缺少直连规则: ${rule}`);
        }
    }
    for (const rule of [
        "host, captive.apple.com, direct",
        "host-suffix, msftconnecttest.com, direct",
        "host-suffix, msftncsi.com, direct",
        "host, lancache.steamcontent.com, direct"
    ]) {
        assert.ok(qx.includes(rule), `QX 缺少直连规则: ${rule}`);
    }
    for (const [ruleType, domain] of [
        ["domain", "captive.apple.com"],
        ["domain_suffix", "msftconnecttest.com"],
        ["domain_suffix", "msftncsi.com"],
        ["domain", "lancache.steamcontent.com"]
    ]) {
        assert.match(
            egern,
            new RegExp(`- ${ruleType}:\\n\\s+match: ${escapeRegExp(domain)}\\n\\s+policy: DIRECT`),
            `Egern 缺少直连规则: ${ruleType} ${domain}`
        );
    }

    // 全 9 端 Apple / Microsoft 默认直连策略一致性
    const directDefaultGroups = new Set(["Apple", "Microsoft"]);
    const allAppAndFallback = [...BUSINESS_GROUP_ORDER, "兜底"];
    for (const group of allAppAndFallback) {
        const expectDirect = directDefaultGroups.has(group);
        const expectedFirst = expectDirect ? "DIRECT" : "代理";
        const expectedSecond = expectDirect ? "代理" : "DIRECT";
        const expectedQxFirst = expectDirect ? "direct" : "代理";
        const expectedQxSecond = expectDirect ? "代理" : "direct";
        assert.match(
            surge,
            new RegExp(`^${group} = select, ${expectedFirst}, ${expectedSecond},`, "m"),
            `Surge ${group} 组首选策略应为 ${expectedFirst}`
        );
        assert.match(
            surfboard,
            new RegExp(`^${group} = select, ${expectedFirst}, ${expectedSecond},`, "m"),
            `Surfboard ${group} 组首选策略应为 ${expectedFirst}`
        );
        assert.match(
            loon,
            new RegExp(`^${group} = select,${expectedFirst},${expectedSecond},`, "m"),
            `Loon ${group} 组首选策略应为 ${expectedFirst}`
        );
        assert.match(
            shadowrocket,
            new RegExp(`^${group} = select,${expectedFirst},${expectedSecond},.*policy-select-name=${expectedFirst},`, "m"),
            `Shadowrocket ${group} 组首选策略与 policy-select-name 应为 ${expectedFirst}`
        );
        assert.match(
            qx,
            new RegExp(`^static = ${group}, ${expectedQxFirst}, ${expectedQxSecond},`, "m"),
            `QuantumultX ${group} 组首选策略应为 ${expectedQxFirst}`
        );
        assert.match(
            stash,
            new RegExp(`name: ${group}\\n[\\s\\S]*?\\n\\s+proxies: \\[${expectedFirst}, ${expectedSecond},`),
            `Stash ${group} 组首选策略应为 ${expectedFirst}`
        );
        assert.match(
            egern,
            new RegExp(`name: ${group}\\n\\s+policies: \\[${expectedFirst}, ${expectedSecond},`),
            `Egern ${group} 组首选策略应为 ${expectedFirst}`
        );
    }
    for (const [label, text] of [
        ["ClashRule.yaml", clashYaml],
        ["ConcordRule.yaml", concordYaml]
    ]) {
        for (const group of ["Apple", "Microsoft"]) {
            assert.match(
                text,
                new RegExp(`name: ${group}\\n\\s+type: select\\n\\s+default-selected: 直连`),
                `${label} ${group} 组应默认选中 直连`
            );
        }
    }

    // 具备 skip-proxy / bypass_tunnel_proxy 的 5 端私网覆盖
    for (const [client, block] of [
        ["Surge", extractLineMatch(surge, /^(skip-proxy = .+)$/m, "Surge skip-proxy")],
        ["Surfboard", extractLineMatch(surfboard, /^(skip-proxy = .+)$/m, "Surfboard skip-proxy")],
        ["Loon", extractLineMatch(loon, /^(skip-proxy = .+)$/m, "Loon skip-proxy")],
        ["Shadowrocket", extractLineMatch(shadowrocket, /^(skip-proxy = .+)$/m, "SR skip-proxy")],
        ["Egern", sliceSection(egern, "\nbypass_tunnel_proxy:\n", "\nvif_excluded_routes:\n", "Egern bypass_tunnel_proxy")]
    ]) {
        for (const cidr of ["192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12", "100.64.0.0/10", "fe80::/10", "fc00::/7", "*.home"]) {
            assert.ok(block.includes(cidr), `${client} 私网旁路缺少 ${cidr}`);
        }
    }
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
        "1.30 G | 200.00 G",
        "Used: 12.5 G",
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
    const surgeStatic = extractLineMatch(surge, /^订阅节点 = .*?policy-regex-filter=([^,]+),/m, "Surge excludeFilter");
    const surfboardStatic = extractLineMatch(surfboard, /^订阅节点 = .*?policy-regex-filter="([^"]+)"/m, "Surfboard excludeFilter");
    const loonAll = extractLineMatch(loon, /^All = NameRegex, FilterKey = "(.+)"$/m, "Loon excludeFilter");
    const srStatic = extractLineMatch(shadowrocket, /^静态 = select,policy-regex-filter=(.+)$/m, "Shadowrocket excludeFilter");
    const qxStatic = extractLineMatch(qx, /^static = 静态, resource-tag-regex=\^All\$, server-tag-regex=([^,]+),/m, "QX excludeFilter");
    const stashFilter = extractLineMatch(stash, /^\s{4}filter:\s*'(.+)'$/m, "Stash excludeFilter");
    const egernFilterRaw = extractLineMatch(egern, /name: 订阅节点[\s\S]*?\n\s+filter: &exclude_filter ("[^"]+")/m, "Egern excludeFilter");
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
    assert.equal(loonAllFilters.length, 7, "Loon 应提取到 7 条 [Remote Filter]（All + 5 地区 + Other_Filter）");
    for (const f of loonAllFilters) {
        assert.ok(f.startsWith(expectedLookaheadPrefix), `Loon 存在偏离规范的 excludeFilter: ${f.slice(0, 60)}`);
    }

    const egernOtherFilterRaw = extractLineMatch(egern, /name: AI[\s\S]*?\n\s+filter: &other_filter ("[^"]+")/m, "Egern other_filter");
    const egernOtherFilter = JSON.parse(egernOtherFilterRaw);
    assert.ok(
        egernOtherFilter.startsWith(expectedLookaheadPrefix),
        `Egern &other_filter 存在偏离规范的 excludeFilter: ${egernOtherFilter.slice(0, 60)}`
    );
});

const regionSamples = {
    HK: ["香港 01", "九龍 02", "荃湾 03", "荃灣 04", "Hong Kong 01", "HongKong 02", "Kowloon BGP", "Tsuen Wan 01", "HKG 01", "01HK"],
    JP: ["日本 01", "東京 01", "福岡 02", "札幌 03", "京都 04", "冲绳 05", "沖繩 06", "埼玉 07", "千葉 08", "Tokyo 01", "Osaka 02", "Narita", "Haneda", "Kyoto", "Fukuoka", "Nagoya", "Sapporo", "Okinawa", "JPN 01", "02JP"],
    SG: ["新加坡 01", "獅城 02", "Singapore 01", "SG 01", "SGP 02", "03SG"],
    TW: ["台湾 01", "臺灣 02", "臺北 03", "桃园 04", "桃園 05", "臺中 06", "台南 07", "臺南 08", "新竹 09", "Taipei 01", "Taoyuan", "Tainan", "Kaohsiung", "Taichung", "Hsinchu", "TWN 01", "04TW"],
    US: [
        "美国 01", "美東 02", "達拉斯 03", "拉斯維加斯 04", "旧金山 05", "舊金山 06",
        "洛杉矶-CA-01", "加州-CA-01", "SFO-CA-01", "硅谷 01", "俄勒冈 01", "波特兰 01", "阿什本 01",
        "圣荷西 01", "迈阿密 02", "亚特兰大 03", "凤凰城 04", "休斯顿 05", "丹佛 06", "纽瓦克 07", "华盛顿 08", "波士顿 09",
        "Los Angeles", "Los-Angeles", "San Jose", "San Francisco", "San-Francisco", "Silicon Valley",
        "New York", "Seattle", "Dallas", "Chicago", "Fremont", "Phoenix",
        "Denver", "Atlanta", "Miami", "Oregon", "Ashburn", "Houston", "Newark", "Washington", "Boston",
        "USA 01", "01US", "NYC 01", "LAX 01", "SJC 01"
    ]
};
const regionNegativeSamples = [
    "HTTP2 01", "H2 01", "v2ray 01", "USB 01", "PLUS 01", "FOCUS 01", "BONUS 01",
    "STATUS 01", "TRUST 01", "CLUSTER 01", "AUS 01", "01AUS", "RUS 01", "BUS 01",
    "HKBN 01", "01JPG", "Relax 01", "Galaxy 01", "Southeast Asia SEA 01"
];

check("regex-regions: 9 端核心 5 地区（香港/日本/新加坡/台湾/美国）简繁/数字粘连正例与误杀反例一致", () => {
    const zhName = { HK: "香港", JP: "日本", SG: "新加坡", TW: "台湾", US: "美国" };
    const extractors = {
        Surge: code =>
            extractLineMatch(surge, new RegExp(`^${zhName[code]} = .*?policy-regex-filter=([^,]+),`, "m"), `Surge ${zhName[code]}`),
        Surfboard: code =>
            extractLineMatch(surfboard, new RegExp(`^${zhName[code]} = .*?policy-regex-filter="([^"]+)"`, "m"), `Surfboard ${zhName[code]}`),
        Loon: code =>
            extractLineMatch(loon, new RegExp(`^${code}_Filter = NameRegex, FilterKey = "(.+)"$`, "m"), `Loon ${code}`),
        Shadowrocket: code =>
            extractLineMatch(shadowrocket, new RegExp(`^${zhName[code]} = url-test,policy-regex-filter=([^,]+),`, "m"), `SR ${zhName[code]}`),
        QuantumultX: code =>
            extractLineMatch(qx, new RegExp(`^url-latency-benchmark = ${zhName[code]}, resource-tag-regex=\\^All\\$, server-tag-regex=([^,]+),`, "m"), `QX ${zhName[code]}`),
        Stash: code =>
            extractLineMatch(stash, new RegExp(`name: ${zhName[code]}\\n\\s+type: url-test[\\s\\S]*?\\n\\s+filter: '([^']+)'`, "m"), `Stash ${zhName[code]}`),
        Egern: code =>
            JSON.parse(
                extractLineMatch(egern, new RegExp(`name: ${zhName[code]}\\n[\\s\\S]*?\\n\\s+filter: ("[^"]+")`, "m"), `Egern ${zhName[code]}`)
            ),
        Clash: code =>
            JSON.parse(
                extractLineMatch(clashJs, new RegExp(`name: "${zhName[code]}",\\s*\\n\\s*regex: ("[^"]+")`, "m"), `Clash ${zhName[code]}`)
            ),
        Concord: code =>
            JSON.parse(
                extractLineMatch(concordJs, new RegExp(`name: "${zhName[code]}",\\s*\\n\\s*regex: ("[^"]+")`, "m"), `Concord ${zhName[code]}`)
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

check("regex-other-nodes: 9 端全部 13 业务组与兜底组过滤正则一致且仅包含非核心 5 地区节点", () => {
    const nonCoreSamples = [
        "法罗群岛 01",
        "英国 伦敦 01",
        "德国 法兰克福 02",
        "HKBN 01",
        "USB 01",
        "Southeast Asia SEA 01"
    ];
    const allCoreSamples = Object.values(regionSamples).flat();
    const allAppAndFallback = [...BUSINESS_GROUP_ORDER, "兜底"];

    const stashGroups = sliceSection(stash, "\nproxy-groups:\n", "\nrule-providers:\n", "Stash proxy-groups:");
    const stashAnchors = new Map();
    const extractStashFilter = g => {
        const block = extractLineMatch(
            stashGroups,
            new RegExp(`(?:^|\\n)  - name: ${g}\\n([\\s\\S]*?)(?=\\n  - name:|$)`),
            `Stash ${g} group block`
        );
        const raw = extractLineMatch(block, /^\s+filter:\s*(.+)$/m, `Stash ${g} other filter`).trim();
        const defMatch = /^&([A-Za-z0-9_-]+)\s+'([^']+)'$/.exec(raw);
        if (defMatch) {
            assert.ok(!stashAnchors.has(defMatch[1]), `Stash 存在重复 YAML 锚点定义: &${defMatch[1]}`);
            stashAnchors.set(defMatch[1], defMatch[2]);
            return defMatch[2];
        }
        const aliasMatch = /^\*([A-Za-z0-9_-]+)$/.exec(raw);
        if (aliasMatch) {
            assert.ok(stashAnchors.has(aliasMatch[1]), `Stash ${g} 引用了未定义的 YAML 锚点: *${aliasMatch[1]}`);
            return stashAnchors.get(aliasMatch[1]);
        }
        const plainMatch = /^'([^']+)'$/.exec(raw);
        assert.ok(plainMatch, `Stash ${g} filter 格式非法: ${raw}`);
        return plainMatch[1];
    };

    const perGroupExtractors = [
        ["Surge", g => extractLineMatch(surge, new RegExp(`^${g} = select, .*?policy-regex-filter=([^,]+),`, "m"), `Surge ${g} other filter`)],
        ["Surfboard", g => extractLineMatch(surfboard, new RegExp(`^${g} = select, .*?policy-regex-filter="([^"]+)"`, "m"), `Surfboard ${g} other filter`)],
        ["Shadowrocket", g => extractLineMatch(shadowrocket, new RegExp(`^${g} = select,.*?policy-regex-filter=(.+)$`, "m"), `SR ${g} other filter`)],
        ["QuantumultX", g => extractLineMatch(qx, new RegExp(`^static = ${g}, .*?server-tag-regex=([^,]+),`, "m"), `QX ${g} other filter`)],
        ["Stash", extractStashFilter]
    ];

    const canonicalPositiveClients = [];
    for (const [client, extract] of perGroupExtractors) {
        const canonical = extract(allAppAndFallback[0]);
        for (const g of allAppAndFallback.slice(1)) {
            assert.equal(extract(g), canonical, `${client} ${g} 组过滤正则与 ${allAppAndFallback[0]} 组不一致`);
        }
        canonicalPositiveClients.push([client, canonical]);
    }

    // Loon: 全部 14 组统一引用 Other_Filter
    const loonOtherFilter = extractLineMatch(loon, /^Other_Filter = NameRegex, FilterKey = "(.+)"$/m, "Loon Other_Filter");
    for (const g of allAppAndFallback) {
        assert.match(loon, new RegExp(`^${g} = select,.*,Other_Filter,`, "m"), `Loon ${g} 组应引用 Other_Filter`);
    }
    canonicalPositiveClients.push(["Loon", loonOtherFilter]);

    // Egern: AI 定义 &other_filter，其余 13 组引用 *other_filter
    const egernOtherFilter = JSON.parse(
        extractLineMatch(egern, /name: AI[\s\S]*?\n\s+filter: &other_filter ("[^"]+")/m, "Egern AI other filter")
    );
    for (const g of allAppAndFallback.slice(1)) {
        assert.match(
            egern,
            new RegExp(`name: ${g}\\n\\s+policies: \\[[^\\]]+\\]\\n\\s+urls: \\*sub_urls\\n\\s+filter: \\*other_filter`),
            `Egern ${g} 组应引用 *other_filter`
        );
    }
    canonicalPositiveClients.push(["Egern", egernOtherFilter]);

    for (const [client, raw] of canonicalPositiveClients) {
        const re = toJsRegex(raw);
        for (const node of allCoreSamples) {
            assert.equal(re.test(node), false, `${client} 业务组过滤正则不应包含核心地区节点: ${node}`);
        }
        for (const node of nonCoreSamples) {
            assert.equal(re.test(node), true, `${client} 业务组过滤正则误排除了非核心地区节点: ${node}`);
        }
    }

    for (const target of YAML_TARGETS) {
        const cfg = buildStaticConfigObject(target);
        assert.equal(cfg["proxy-groups"][0].name, "代理", `${target.outputRel} 首个策略组应为 代理`);
        assert.equal(cfg["proxy-groups"][1].name, "静态", `${target.outputRel} 静态 应紧跟在 代理 之下`);
        assert.equal(cfg["proxy-groups"][0]["include-all"], undefined, `${target.outputRel} 代理组不应直接 include-all`);
        assert.equal(cfg["proxy-groups"][1]["include-all"], true, `${target.outputRel} 静态组应开启 include-all`);
        const aiGroup = cfg["proxy-groups"].find(g => g.name === "AI");
        assert.ok(aiGroup && typeof aiGroup["exclude-filter"] === "string", `${target.outputRel} AI 组应配置 exclude-filter`);
        const canonicalExclude = aiGroup["exclude-filter"];
        for (const groupName of allAppAndFallback) {
            const g = cfg["proxy-groups"].find(item => item.name === groupName);
            assert.ok(g, `${target.outputRel} 缺少策略组: ${groupName}`);
            assert.equal(
                g["exclude-filter"],
                canonicalExclude,
                `${target.outputRel} ${groupName} 组 exclude-filter 与 AI 组不一致`
            );
        }
        const exRe = toJsRegex(canonicalExclude);
        for (const node of allCoreSamples) {
            assert.equal(exRe.test(node), true, `${target.outputRel} exclude-filter 未排除核心地区节点: ${node}`);
        }
        for (const node of nonCoreSamples) {
            assert.equal(exRe.test(node), false, `${target.outputRel} exclude-filter 误排除了非核心地区节点: ${node}`);
        }
    }
});

check("clash-concord-yaml: ClashRule.yaml 与 ConcordRule.yaml 一致性、override-expr、YAML 锚点、sniffer 与 Concord 合规", () => {
    const allowedTopKeys = new Set([
        "mixed-port",
        "allow-lan",
        "mode",
        "log-level",
        "ipv6",
        "unified-delay",
        "tcp-concurrent",
        "find-process-mode",
        "geo-auto-update",
        "keep-alive-idle",
        "keep-alive-interval",
        "profile",
        "sniffer",
        "dns",
        "proxy-providers",
        "proxy-groups",
        "rule-providers",
        "rules"
    ]);
    const concordForbiddenKeys = [
        "external-controller",
        "external-controller-tls",
        "external-controller-unix",
        "external-controller-pipe",
        "external-ui-url",
        "global-client-fingerprint",
        "bbr3",
        "sub-rules"
    ];
    const builtins = new Set(["DIRECT", "REJECT", "REJECT-DROP"]);

    for (const target of YAML_TARGETS) {
        const disk = readUtf8(target.outputRel);
        const cfg = buildStaticConfigObject(target);
        const expected = renderStaticYaml(target, cfg);
        assert.equal(
            disk,
            expected,
            `${target.outputRel} 与 ${target.sourceRel} 不一致，请运行 node scripts/build-yaml.mjs 同步`
        );
        const firstLine = disk.split("\n")[0];
        assert.match(firstLine, /^# 使用说明：.*订阅链接填写处/, `${target.outputRel} 头部应包含使用说明注释`);
        for (const buildTrace of ["自动生成", "build-yaml.mjs", "请勿直接手改", "单一事实源"]) {
            assert.ok(!disk.includes(buildTrace), `${target.outputRel} 不应包含构建过程痕迹: ${buildTrace}`);
        }
        assertNoLegacyThirdPartySources(disk, target.outputRel);

        for (const key of Object.keys(cfg)) {
            assert.ok(allowedTopKeys.has(key), `${target.outputRel} 包含未预期顶层键: ${key}`);
        }
        assert.equal(
            cfg["global-client-fingerprint"],
            undefined,
            `${target.outputRel} 不应包含顶层 global-client-fingerprint`
        );
        assert.ok(
            !/^\s*global-client-fingerprint\s*:/m.test(disk),
            `${target.outputRel} 文件文本不应出现 global-client-fingerprint`
        );
        assertSnifferSkipDstAddress(cfg.sniffer, target.outputRel);

        const provider = cfg["proxy-providers"]?.All;
        assert.ok(provider, `${target.outputRel} 缺少 proxy-providers.All`);
        assert.equal(provider.type, "http", `${target.outputRel} All.type 应为 http`);
        assert.equal(provider.url, PLACEHOLDER_SUB_URL, `${target.outputRel} All.url 应为占位符`);
        if (target.id === "clash") {
            assert.equal(
                provider.override?.["ip-version"],
                undefined,
                `${target.outputRel} 不应包含无条件 override.ip-version`
            );
            const overrideExpr = provider.override?.["override-expr"];
            assert.ok(
                Array.isArray(overrideExpr) && overrideExpr.length >= 2,
                `${target.outputRel} 应配置 override.override-expr 条件注入表达式`
            );
            assert.ok(
                overrideExpr.some(e => e.includes(".ip-version")),
                `${target.outputRel} override-expr 应包含条件 .ip-version 注入`
            );
            assert.ok(
                overrideExpr.some(e => e.includes(".client-fingerprint")),
                `${target.outputRel} override-expr 应包含条件 .client-fingerprint 注入`
            );
        } else if (target.id === "concord") {
            assert.equal(
                provider.override,
                undefined,
                `${target.outputRel} 不应输出 proxy-providers.All.override`
            );
        }
        assert.equal(provider["health-check"]?.enable, true, `${target.outputRel} 应启用 health-check`);
        const excludeRe = toJsRegex(provider["exclude-filter"]);
        for (const sample of excludeSamples.shouldExclude) {
            assert.equal(excludeRe.test(sample), true, `${target.outputRel} exclude-filter 未过滤: ${sample}`);
        }
        for (const sample of excludeSamples.shouldKeep) {
            assert.equal(excludeRe.test(sample), false, `${target.outputRel} exclude-filter 误杀: ${sample}`);
        }

        const groupNames = new Set();
        const groupEdges = new Map();
        for (const g of cfg["proxy-groups"]) {
            assert.ok(!groupNames.has(g.name), `${target.outputRel} 存在重复策略组: ${g.name}`);
            groupNames.add(g.name);
            groupEdges.set(g.name, []);
        }
        for (const g of cfg["proxy-groups"]) {
            for (const member of g.proxies || []) {
                assert.ok(
                    groupNames.has(member) || builtins.has(member),
                    `${target.outputRel} 组 ${g.name} 引用了不存在成员: ${member}`
                );
                if (groupNames.has(member)) groupEdges.get(g.name).push(member);
            }
        }
        assertNoPolicyGroupCycle(groupEdges, target.outputRel);

        for (const region of CORE_REGIONS) {
            const g = cfg["proxy-groups"].find(item => item.name === region);
            assert.ok(g, `${target.outputRel} 缺少核心地区组: ${region}`);
            assert.equal(g.type, target.expectedRegionType, `${target.outputRel} 地区组 ${region} 应为 ${target.expectedRegionType}`);
            assert.equal(g["include-all"], true, `${target.outputRel} 地区组 ${region} 应启用 include-all`);
            assert.ok(typeof g.filter === "string" && g.filter.length > 0, `${target.outputRel} 地区组 ${region} 缺少 filter 正则`);
        }

        const ruleProviders = new Set(Object.keys(cfg["rule-providers"]));
        assertMrsRuleSets(ruleProviders, cfg.rules, target.outputRel);
        assertAIBeforeGithub(cfg.rules, target.outputRel);
        assert.equal(cfg["rule-providers"]["ads-domain"].interval, 86400, `${target.outputRel} ads-domain 更新间隔应为 86400`);

        for (const [cnRule, mainRule] of [
            ["RULE-SET,games-download-cn-domain,DIRECT", "RULE-SET,steam-domain,Steam"],
            ["RULE-SET,apple-cn-domain,DIRECT", "RULE-SET,apple-domain,Apple"],
            ["RULE-SET,microsoft-cn-domain,DIRECT", "RULE-SET,microsoft-domain,Microsoft"]
        ]) {
            const cnIdx = cfg.rules.indexOf(cnRule);
            const mainIdx = cfg.rules.indexOf(mainRule);
            assert.ok(cnIdx !== -1 && mainIdx !== -1 && cnIdx < mainIdx, `${target.outputRel} ${cnRule} 须位于 ${mainRule} 之前`);
        }

        const appleGroup = cfg["proxy-groups"].find(g => g.name === "Apple");
        const msGroup = cfg["proxy-groups"].find(g => g.name === "Microsoft");
        assert.equal(appleGroup?.["default-selected"], "直连", `${target.outputRel} Apple 应默认选中 直连`);
        assert.equal(msGroup?.["default-selected"], "直连", `${target.outputRel} Microsoft 应默认选中 直连`);

        assert.equal(cfg.rules[cfg.rules.length - 2], "MATCH,兜底", `${target.outputRel} 倒数第二条规则应为 MATCH,兜底`);
        assert.equal(cfg.rules[cfg.rules.length - 1], "NETWORK,UDP,REJECT", `${target.outputRel} 末条规则应为 NETWORK,UDP,REJECT`);

        for (const rule of cfg.rules) {
            for (const m of rule.matchAll(/\bRULE-SET,([^,)]+)/g)) {
                assert.ok(ruleProviders.has(m[1].trim()), `${target.outputRel} rules 规则集缺失: ${m[1].trim()} (${rule})`);
            }
            const parts = rule.split(",");
            const tail = parts.filter(part => part !== "no-resolve" && part !== "src");
            const policy = tail[tail.length - 1];
            assert.ok(groupNames.has(policy) || builtins.has(policy), `${target.outputRel} 规则目标缺失: ${policy} (${rule})`);
        }

        const fif = cfg.dns["fake-ip-filter"] || [];
        for (const item of fif) {
            const m = /^RULE-SET,([^,]+),(real-ip|fake-ip)$/i.exec(item);
            if (m) {
                assert.ok(ruleProviders.has(m[1].trim()), `${target.outputRel} fake-ip-filter 规则集缺失: ${item}`);
            }
        }
        const appleFakeIdx = fif.indexOf("RULE-SET,apple-domain,fake-ip");
        const msFakeIdx = fif.indexOf("RULE-SET,microsoft-domain,fake-ip");
        for (const [cnItem, beforeIdx, label] of [
            ["RULE-SET,games-download-cn-domain,real-ip", appleFakeIdx, "apple-domain"],
            ["RULE-SET,apple-cn-domain,real-ip", appleFakeIdx, "apple-domain"],
            ["RULE-SET,microsoft-cn-domain,real-ip", msFakeIdx, "microsoft-domain"]
        ]) {
            const idx = fif.indexOf(cnItem);
            assert.ok(idx !== -1 && beforeIdx !== -1 && idx < beforeIdx, `${target.outputRel} fake-ip-filter ${cnItem} 须位于 ${label} fake-ip 之前`);
        }

        const nsp = cfg.dns["nameserver-policy"] || {};
        for (const key of Object.keys(nsp)) {
            if (key.startsWith("rule-set:")) {
                for (const name of key.slice("rule-set:".length).split(",")) {
                    assert.ok(ruleProviders.has(name.trim()), `${target.outputRel} nameserver-policy 规则集缺失: ${name}`);
                }
            }
        }
        for (const key of [
            "rule-set:games-download-cn-domain",
            "rule-set:apple-cn-domain",
            "rule-set:microsoft-cn-domain"
        ]) {
            assert.deepEqual(
                Array.from(nsp[key] || []),
                ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"],
                `${target.outputRel} nameserver-policy ${key} 应指向国内 IP-DoH`
            );
        }

        if (target.id === "concord") {
            for (const bad of concordForbiddenKeys) {
                assert.ok(
                    !new RegExp(`(^|\\s)${escapeRegExp(bad)}\\b`, "m").test(disk),
                    `${target.outputRel} 不应包含 Concord 禁用项: ${bad}`
                );
            }
        }
    }
});

check("workflows-security: .github/workflows/*.yml Action 锁定 40 位 SHA、最小 permissions、checkout persist-credentials:false 与 job timeout-minutes", () => {
    const workflowsDir = path.join(ROOT, ".github/workflows");
    const workflowFiles = fs.readdirSync(workflowsDir)
        .filter(f => /\.ya?ml$/i.test(f))
        .sort();
    assert.ok(workflowFiles.length > 0, ".github/workflows 目录不应为空");

    for (const file of workflowFiles) {
        const rel = `.github/workflows/${file}`;
        const content = readUtf8(rel);
        const lines = content.split("\n");

        // 1. 声明最小 permissions（禁止 write-all / read-all）
        assert.match(content, /^permissions:\s*(?:\n\s+[a-z-]+:\s*(?:read|write|none)\b|\{\})/m, `${rel} 缺少顶层 permissions 最小权限声明`);
        assert.ok(!/^permissions:\s*(?:write-all|read-all)\b/m.test(content), `${rel} 禁止使用宽泛 permissions`);

        // 2. 全部 uses: 均锁定 40 位十六进制 Commit SHA
        let usesCount = 0;
        for (let i = 0; i < lines.length; i++) {
            const m = /^\s*(?:-\s+)?uses:\s*([^\s#]+)/.exec(lines[i]);
            if (!m) continue;
            usesCount += 1;
            const ref = m[1].replace(/^['"]|['"]$/g, "");
            assert.match(
                ref,
                /@[0-9a-f]{40}$/i,
                `${rel}:${i + 1} Action 未锁定 40 位 Commit SHA: ${ref}`
            );
            // 3. 每个 actions/checkout 必须配置 with.persist-credentials: false
            if (/^actions\/checkout@/i.test(ref)) {
                const usesIndent = lines[i].match(/^ */)[0].length;
                const isDashLine = /^\s*-\s+uses:/.test(lines[i]);
                const stepKeyIndent = isDashLine ? usesIndent + 2 : usesIndent;
                let hasPersistFalse = false;
                for (let j = i + 1; j < lines.length; j++) {
                    const next = lines[j];
                    const nextTrim = next.trim();
                    if (!nextTrim || nextTrim.startsWith("#")) continue;
                    const nextIndent = next.match(/^ */)[0].length;
                    if (nextIndent < stepKeyIndent) break;
                    if (/^\s+persist-credentials:\s*false\b/.test(next)) {
                        hasPersistFalse = true;
                        break;
                    }
                }
                assert.ok(hasPersistFalse, `${rel}:${i + 1} actions/checkout 必须设置 persist-credentials: false`);
            }
        }
        assert.ok(usesCount > 0, `${rel} 应至少包含一条 uses: Action 引用`);

        // 4. 每个 job 均须设置 timeout-minutes
        const jobsSection = sliceSection(content, "\njobs:\n", null, `${rel} jobs:`);
        const jobLines = jobsSection.split("\n");
        const jobs = [];
        for (let i = 1; i < jobLines.length; i++) {
            const m = /^  ([A-Za-z0-9_-]+):\s*$/.exec(jobLines[i]);
            if (m) jobs.push({ name: m[1], lineIdx: i });
        }
        assert.ok(jobs.length > 0, `${rel} jobs: 下应至少定义一个 job`);
        for (let idx = 0; idx < jobs.length; idx++) {
            const start = jobs[idx].lineIdx + 1;
            const end = idx + 1 < jobs.length ? jobs[idx + 1].lineIdx : jobLines.length;
            const body = jobLines.slice(start, end).join("\n");
            assert.match(
                body,
                /^    timeout-minutes:\s*[1-9]\d*\s*$/m,
                `${rel} job ${jobs[idx].name} 缺少有效的 timeout-minutes 配置`
            );
        }
    }
});

check("markdown-internal-links: 仓库全部 Markdown 文件站内相对路径链接有效", () => {
    const mdFiles = listRepoTextFiles().filter(f => /\.md$/i.test(f));
    assert.ok(mdFiles.length > 0, "应至少扫描到一个 Markdown 文件");
    let checkedLinks = 0;
    for (const rel of mdFiles) {
        const fullPath = path.join(ROOT, rel);
        if (!fs.existsSync(fullPath)) continue;
        const stripped = readUtf8(rel)
            .replace(/```[\s\S]*?```/g, "")
            .replace(/`[^`\n]+`/g, "");
        for (const m of stripped.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
            let target = m[1].trim();
            if (/^<.*>$/.test(target)) target = target.slice(1, -1).trim();
            target = target.split(/\s+/)[0];
            if (!target || target.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
            const relTarget = target.split("#")[0].split("?")[0];
            if (!relTarget) continue;
            const resolved = path.resolve(path.dirname(fullPath), decodeURIComponent(relTarget));
            checkedLinks += 1;
            assert.ok(
                fs.existsSync(resolved),
                `${rel} 包含失效的站内相对链接: ${target}（解析路径 ${path.relative(ROOT, resolved)}）`
            );
        }
    }
    assert.ok(checkedLinks > 0, "应至少校验到一个站内相对链接");
});
}
