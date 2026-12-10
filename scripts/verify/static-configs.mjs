import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
    ROOT,
    TEXT_FILES,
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
    QX_PARSER_SHA,
    check,
    readRaw,
    readUtf8,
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
    assertAIBeforeGithub
} from "./shared.mjs";

export function runStaticConfigChecks() {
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
    const nsBlock = sliceSection(dnsBlock, "\n  nameserver:\n", "\n  nameserver-policy:", "Stash dns.nameserver:");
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
}
