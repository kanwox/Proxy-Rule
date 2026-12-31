import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, check, checkAsync, readUtf8 } from "./shared.mjs";
import {
    parseMetaCubeXDomainList,
    parseAWAvenueDomainList,
    parseIpText,
    parseCustomPatch,
    normalizeDomain,
    mergeCidrs,
    subtractCidrs,
    findLoopbackOverlap,
    intersectsLoopbackOrUnspecified,
    mergeIR,
    applyExcludePatch,
    normalizeIR,
    countIR
} from "../rules/parsers.mjs";
import {
    SINGBOX_RULE_SET_VERSION,
    compileMrsSourceText,
    compileSurgeList,
    compileDomainSet,
    compileQuantumultXList,
    compileEgernYaml,
    compileSingBoxJson
} from "../rules/compilers.mjs";
import {
    ZSTD_MAGIC,
    SRS_MAGIC,
    SRS_VERSION,
    validateCompiledOutput,
    checkSafetyGate
} from "../rules/validate.mjs";
import {
    buildReleaseApiUrl,
    parseArgs as parseFetchReleaseArgs,
    selectAsset as selectReleaseAsset
} from "../ci/fetch-release-bin.mjs";

const ALL_DOMAIN_FORMATS = ["mrs", "surge", "domain-set", "quantumult-x", "egern", "sing-box"];
const ALL_IP_FORMATS = ["mrs", "surge", "quantumult-x", "egern", "sing-box"];
const EXPECTED_RULESET_IDS = [
    "private",
    "ads",
    "synology",
    "youtube",
    "twitter",
    "tiktok",
    "telegram",
    "spotify",
    "ai",
    "github",
    "steam",
    "paypal",
    "netflix",
    "disney",
    "primevideo",
    "apple-tvplus",
    "hbo",
    "games-download-cn",
    "apple-cn",
    "microsoft-cn",
    "google",
    "apple",
    "microsoft",
    "proxy",
    "cn",
    "tv",
    "private-ip",
    "telegram-ip",
    "cn-ip"
];

export async function runRulesPipelineChecks() {
    check("rules-manifest: rules/manifest.json 结构完整（29 规则集、含 private-ip QX、合法 upstream 与 compose 引用）", () => {
        const manifest = JSON.parse(readUtf8("rules/manifest.json"));
        assert.equal(manifest.targetBranch, "rules", "targetBranch 应为 rules");
        assert.equal(
            manifest.cdnBase,
            "https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules",
            "cdnBase 应指向本仓 @rules"
        );
        assert.ok(manifest.upstreams?.metacubex, "manifest 缺少 metacubex 上游定义");
        assert.ok(manifest.upstreams?.awavenue, "manifest 缺少 awavenue 上游定义");
        assert.ok(Array.isArray(manifest.rulesets), "manifest.rulesets 应为数组");
        assert.equal(manifest.rulesets.length, 29, `manifest.rulesets 应正好包含 29 个规则集（实际 ${manifest.rulesets.length}）`);

        const byId = new Map();
        for (const rs of manifest.rulesets) {
            assert.ok(rs.id && typeof rs.id === "string", "规则集缺少合法 id");
            assert.ok(!byId.has(rs.id), `manifest 存在重复规则集 id: ${rs.id}`);
            assert.ok(rs.type === "domain" || rs.type === "ip", `规则集 ${rs.id} type 非法: ${rs.type}`);
            assert.ok(Array.isArray(rs.formats) && rs.formats.length > 0, `规则集 ${rs.id} formats 不能为空`);
            assert.ok(typeof rs.minCount === "number" && rs.minCount > 0, `规则集 ${rs.id} minCount 应为正数`);
            byId.set(rs.id, rs);

            if (rs.compose) {
                assert.ok(Array.isArray(rs.compose) && rs.compose.length > 0, `聚合规则集 ${rs.id} compose 不能为空`);
                assert.equal(rs.upstream, undefined, `聚合规则集 ${rs.id} 不应同时指定 upstream`);
            } else {
                assert.ok(
                    rs.upstream && Object.prototype.hasOwnProperty.call(manifest.upstreams, rs.upstream),
                    `规则集 ${rs.id} 引用了未定义的 upstream: ${rs.upstream}`
                );
                const up = manifest.upstreams[rs.upstream];
                assert.ok(
                    Boolean(up.url || rs.sourcePath),
                    `规则集 ${rs.id} 缺少上游路径 sourcePath 或固定 url`
                );
            }

            if (rs.type === "domain") {
                for (const fmt of ALL_DOMAIN_FORMATS) {
                    assert.ok(rs.formats.includes(fmt), `域名规则集 ${rs.id} 缺少格式 ${fmt}`);
                }
            } else {
                assert.ok(!rs.formats.includes("domain-set"), `IP 规则集 ${rs.id} 不应包含 domain-set 格式`);
                for (const fmt of ALL_IP_FORMATS) {
                    assert.ok(rs.formats.includes(fmt), `IP 规则集 ${rs.id} 缺少格式 ${fmt}`);
                }
            }
        }

        for (const id of EXPECTED_RULESET_IDS) {
            assert.ok(byId.has(id), `manifest 缺少必需规则集: ${id}`);
        }

        const tv = byId.get("tv");
        assert.deepEqual(
            tv.compose,
            ["netflix", "disney", "primevideo", "apple-tvplus", "hbo"],
            "tv 聚合规则集应包含 5 个流媒体子集"
        );
        for (const subId of tv.compose) {
            const sub = byId.get(subId);
            assert.ok(sub && sub.type === "domain", `tv compose 引用了不存在或非域名规则集: ${subId}`);
        }

        const privateIp = byId.get("private-ip");
        assert.ok(privateIp.formats.includes("quantumult-x"), "private-ip 应输出去回环后的 quantumult-x 格式");
        assert.equal(privateIp.noResolve, true, "private-ip 应开启 noResolve");

        const telegramIp = byId.get("telegram-ip");
        assert.equal(telegramIp.noResolve, true, "telegram-ip 应开启 noResolve");
        assert.ok(telegramIp.formats.includes("quantumult-x"), "telegram-ip 应输出 quantumult-x 格式");

        const cnIp = byId.get("cn-ip");
        assert.equal(cnIp.noResolve, false, "cn-ip 主文件应设置 noResolve: false");
        assert.equal(cnIp.noResolveVariant, true, "cn-ip 应开启 noResolveVariant: true 以产出 cn-ip-no-resolve.list");
        assert.ok(cnIp.formats.includes("quantumult-x"), "cn-ip 应输出 quantumult-x 格式");
    });

    check("rules-parsers: 上游格式语义、全数字末级标签拒绝、CIDR 合并/差集、回环检测与遮蔽排除告警", () => {
        const mcxWarnings = [];
        const mcx = parseMetaCubeXDomainList(
            [
                "# comment line",
                "+.Example.COM",
                "+.sub.example.com",
                "api.example.com",
                "example.com",
                "Exact.Only.ORG  # inline comment",
                ".subonly.example.org",
                "*.wild.example.org",
                ""
            ].join("\n"),
            "test-mcx",
            { warnings: mcxWarnings }
        );
        assert.deepEqual(mcx.domainSuffixes, ["example.com"], "父后缀 example.com 应剪除子后缀 sub.example.com");
        assert.deepEqual(mcx.domains, ["exact.only.org"], "已被父后缀覆盖的精确域名应剪除，保留独立精确域名");
        assert.equal(mcxWarnings.length, 2, "MetaCubeX 纯子域与通配符条目应产出告警并跳过");

        const awa = parseAWAvenueDomainList(
            [
                "; semicolon comment",
                ".ads.example.net",
                ".sub.ads.example.net",
                "track.ads.example.net",
                "pixel.tracker.io"
            ].join("\n"),
            "test-awa"
        );
        assert.deepEqual(awa.domainSuffixes, ["ads.example.net"]);
        assert.deepEqual(awa.domains, ["pixel.tracker.io"]);
        assert.throws(
            () => parseAWAvenueDomainList("+.bad-prefix.example.com\n", "bad-awa"),
            /无法识别/,
            "AWAvenue 格式应拒绝 MetaCubeX +. 前缀"
        );

        // 全数字末级标签拒绝（防 IPv4 被误认为域名）
        assert.equal(normalizeDomain("127.0.0.1"), null, "纯 IPv4 应被 normalizeDomain 拒绝");
        assert.equal(normalizeDomain("host.12345"), null, "全数字末级标签应被拒绝");
        assert.equal(normalizeDomain("123.example.com"), "123.example.com", "非末级全数字标签合法");
        assert.equal(normalizeDomain("xn--fiqs8s"), "xn--fiqs8s", "Punycode 单标签 TLD 合法");

        // 行尾校验与 IP 地址族一致性
        assert.throws(
            () => parseCustomPatch("DOMAIN,example.com,extra-garbage", "domain", "bad-tail"),
            /非法尾随内容/
        );
        assert.throws(
            () => parseIpText("IP-CIDR,2001:db8::/32", "bad-v4"),
            /仅允许 IPv4/
        );
        assert.throws(
            () => parseIpText("IP-CIDR6,10.0.0.0/8", "bad-v6"),
            /仅允许 IPv6/
        );
        assert.throws(
            () => parseIpText("IP-CIDR,10.0.0.0/8,unexpected-flag", "bad-ip-tail"),
            /非法尾随内容/
        );

        // CIDR 合并与差集拆分
        assert.deepEqual(
            mergeCidrs(["10.0.0.0/25", "10.0.0.128/25", "10.0.0.1/32"], 4),
            ["10.0.0.0/24"],
            "相邻与重叠 IPv4 CIDR 应合并为最小网段"
        );
        assert.deepEqual(
            mergeCidrs(["2001:db8::/33", "2001:db8:8000::/33"], 6),
            ["2001:db8::/32"],
            "相邻 IPv6 CIDR 应合并"
        );
        assert.deepEqual(
            subtractCidrs(["10.0.0.0/24"], ["10.0.0.0/25"], 4),
            ["10.0.0.128/25"],
            "IPv4 子网差集应精确拆分为剩余网段"
        );
        assert.deepEqual(
            subtractCidrs(["10.0.0.0/25"], ["10.0.0.0/24"], 4),
            [],
            "IPv4 超网排除应完整删除子网"
        );
        assert.deepEqual(
            subtractCidrs(["::/127", "fc00::/7"], ["::/128", "::1/128"], 6),
            ["fc00::/7"],
            "IPv6 差集应完整剔除 ::/127（即 ::/128 + ::1/128）并保留其余网段"
        );

        // 回环与未指定网段交集检测（含任意超网）
        for (const bad of [
            "0.0.0.0/8",
            "0.0.0.0/16",
            "0.0.0.0/32",
            "127.0.0.0/8",
            "127.0.0.1/32",
            "126.0.0.0/7",
            "::/128",
            "::1/128",
            "::/127",
            "::/64",
            "::ffff:127.0.0.1/128",
            "::ffff:127.0.0.0/104"
        ]) {
            assert.equal(intersectsLoopbackOrUnspecified(bad), true, `应拦住回环/未指定网段或其超网: ${bad}`);
            assert.ok(findLoopbackOverlap(bad), `findLoopbackOverlap(${bad}) 应返回命中网段`);
        }
        for (const okCidr of ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7", "fe80::/10"]) {
            assert.equal(intersectsLoopbackOrUnspecified(okCidr), false, `常规私网段不应误报回环: ${okCidr}`);
        }

        const ipIr = parseIpText(
            [
                "# geoip sample",
                "10.0.0.0/8",
                "IP-CIDR,1.1.1.5/24,no-resolve ; trailing comment",
                "1.1.1.0/24",
                "IP-CIDR6,2400:3200::/32",
                "2001:0DB8:0000:0000:0000:0000:0000:0001/32",
                "2001:DB8::/32",
                "2001:0db8:0000:0001:0001:0001:0001:0001/128",
                "2001:0:0:1:0:0:1:1/128"
            ].join("\n"),
            "test-ip"
        );
        assert.deepEqual(ipIr.ipv4, ["1.1.1.0/24", "10.0.0.0/8"], "IPv4 CIDR 应掩码归零、去重并按数值排序");
        assert.deepEqual(
            ipIr.ipv6,
            [
                "2001::1:0:0:1:1/128",
                "2001:db8::/32",
                "2400:3200::/32"
            ],
            "IPv6 CIDR 应执行区间合并（被 2001:db8::/32 覆盖的子网自动合并）、按 RFC 5952 规范压缩并排序"
        );

        const patch = parseCustomPatch(
            [
                "+.custom-suffix.org",
                "DOMAIN-SUFFIX,another.org",
                "DOMAIN,single.org",
                "HOST,host-only.org",
                "192.168.10.0/24",
                "IP6-CIDR,fd00::/8"
            ].join("\n"),
            "auto",
            "test-patch"
        );
        assert.deepEqual(patch.domainSuffixes, ["another.org", "custom-suffix.org"]);
        assert.deepEqual(patch.domains, ["host-only.org", "single.org"]);
        assert.deepEqual(patch.ipv4, ["192.168.10.0/24"]);
        assert.deepEqual(patch.ipv6, ["fd00::/8"]);

        const merged = mergeIR(mcx, awa, patch);
        assert.equal(countIR(merged), 10);

        // 排除补丁：精确域同时移除同名后缀 + 子域排除被父后缀遮蔽告警 + IP 差集拆分
        const shadowWarnings = [];
        const afterExclude = applyExcludePatch(
            normalizeIR({
                domains: ["keep.io", "drop.io", "child.blocked.net"],
                domainSuffixes: ["blocked.net", "sub.blocked.net", "keep-suffix.com", "same-name.org"],
                ipv4: ["1.1.1.0/24", "8.8.8.0/24"],
                ipv6: ["2001:db8::/32", "2400:3200::/32"]
            }),
            [
                "# whitelist",
                "+.blocked.net",
                "drop.io",
                "same-name.org",
                "sub.keep-suffix.com",
                "+.nested.keep-suffix.com",
                "8.8.8.0/25",
                "2001:0DB8:0000:0000::/32"
            ].join("\n"),
            { sourceName: "test-exclude", warnings: shadowWarnings }
        );
        assert.deepEqual(afterExclude.domains, ["keep.io"], "白名单应精确剔除 drop.io 与被后缀覆盖的 child.blocked.net");
        assert.deepEqual(
            afterExclude.domainSuffixes,
            ["keep-suffix.com"],
            "白名单后缀应剔除目标同名及子后缀，精确域 same-name.org 应同时移除同名后缀"
        );
        assert.deepEqual(
            afterExclude.ipv4,
            ["1.1.1.0/24", "8.8.8.128/25"],
            "白名单 IPv4 子网排除应通过 CIDR 差集拆分 8.8.8.0/24"
        );
        assert.deepEqual(afterExclude.ipv6, ["2400:3200::/32"], "白名单 IPv6 CIDR 应跨写法剔除 2001:db8::/32");
        assert.equal(shadowWarnings.length, 2, "被上游父后缀 keep-suffix.com 遮蔽的精确域/子后缀排除应产生告警");
    });

    check("rules-compilers: 6 种格式编译、QX private-ip 自动去回环与 SINGBOX_RULE_SET_VERSION 常量", () => {
        const domainIr = normalizeIR({
            domains: ["api.sample.org"],
            domainSuffixes: ["sample.com", "yes.example"]
        });
        const ipIr = normalizeIR({
            ipv4: ["0.0.0.0/8", "10.0.0.0/8", "127.0.0.0/8", "192.168.0.0/16"],
            ipv6: ["::/127", "fc00::/7", "fe80::/10"]
        });

        // 1. mrs 源码文本
        const mrsDomain = compileMrsSourceText(domainIr, { type: "domain" });
        assert.equal(mrsDomain, "+.sample.com\n+.yes.example\napi.sample.org\n");
        const mrsIp = compileMrsSourceText(ipIr, { type: "ip" });
        assert.equal(mrsIp, "0.0.0.0/8\n10.0.0.0/8\n127.0.0.0/8\n192.168.0.0/16\n::/127\nfc00::/7\nfe80::/10\n");

        // 2. Surge / Surfboard RULE-SET（含 cn-ip-no-resolve 变体）
        const surgeDomain = compileSurgeList(domainIr, { id: "sample", name: "Sample" });
        assert.ok(surgeDomain.includes("DOMAIN-SUFFIX,sample.com\n"));
        assert.ok(surgeDomain.includes("DOMAIN,api.sample.org\n"));
        const surgeCnIp = compileSurgeList(ipIr, { id: "cn-ip", noResolve: false });
        assert.ok(surgeCnIp.includes("IP-CIDR,10.0.0.0/8\n"));
        assert.ok(!surgeCnIp.includes("no-resolve"), "cn-ip 主文件不应含 no-resolve");
        const surgeCnIpNoResolve = compileSurgeList(ipIr, { id: "cn-ip", noResolve: true });
        assert.ok(surgeCnIpNoResolve.includes("IP-CIDR,10.0.0.0/8,no-resolve\n"));
        assert.ok(surgeCnIpNoResolve.includes("IP-CIDR6,fc00::/7,no-resolve\n"));

        // 3. DOMAIN-SET
        const domainSet = compileDomainSet(domainIr, { id: "sample" });
        assert.ok(domainSet.includes(".sample.com\n"));
        assert.ok(domainSet.includes("api.sample.org\n"));
        assert.ok(!domainSet.includes("+."), "DOMAIN-SET 不应包含 +.");
        assert.throws(() => compileDomainSet(ipIr), /IP CIDR/, "DOMAIN-SET 传入 IP IR 应抛错");

        // 4. Quantumult X（严禁 no-resolve，并自动剔除 0.0.0.0/8、127.0.0.0/8、::/127 等回环/未指定网段）
        const qxDomain = compileQuantumultXList(domainIr, { id: "sample", policy: "Sample" });
        assert.ok(qxDomain.includes("HOST-SUFFIX,sample.com,Sample\n"));
        assert.ok(qxDomain.includes("HOST,api.sample.org,Sample\n"));
        const qxPrivateIp = compileQuantumultXList(ipIr, { id: "private-ip", policy: "direct", noResolve: true });
        assert.ok(qxPrivateIp.includes("# Total: 4\n"), "QX private-ip 头部计数应反映剔除回环后的实际条数");
        assert.ok(qxPrivateIp.includes("IP-CIDR,10.0.0.0/8,direct\n"));
        assert.ok(qxPrivateIp.includes("IP-CIDR,192.168.0.0/16,direct\n"));
        assert.ok(qxPrivateIp.includes("IP6-CIDR,fc00::/7,direct\n"));
        assert.ok(qxPrivateIp.includes("IP6-CIDR,fe80::/10,direct\n"));
        assert.ok(!qxPrivateIp.includes(",0.0.0.0/8,"), "QX private-ip 不应含 0.0.0.0/8");
        assert.ok(!qxPrivateIp.includes(",127.0.0.0/8,"), "QX private-ip 不应含 127.0.0.0/8");
        assert.ok(!qxPrivateIp.includes(",::/127,"), "QX private-ip 不应含 ::/127");
        assert.ok(!qxPrivateIp.includes("no-resolve"), "Quantumult X 编译产物严禁出现 no-resolve");
        assert.equal(
            validateCompiledOutput({
                format: "quantumult-x",
                content: qxPrivateIp,
                type: "ip",
                id: "private-ip",
                minCount: 4
            }).valid,
            true
        );

        // 5. Egern YAML
        const egernDomain = compileEgernYaml(domainIr, { id: "sample" });
        assert.ok(!egernDomain.includes("\t"), "Egern YAML 不应含 Tab");
        assert.ok(egernDomain.includes("domain_set:\n  - api.sample.org\n"));
        assert.ok(egernDomain.includes("domain_suffix_set:\n  - sample.com\n"));
        assert.ok(!egernDomain.includes("no_resolve:"), "Egern 域名规则集不应输出 no_resolve");
        const egernIpNoResolve = compileEgernYaml(ipIr, { id: "private-ip", noResolve: true });
        assert.ok(egernIpNoResolve.includes("no_resolve: true\n"));
        assert.ok(egernIpNoResolve.includes("ip_cidr6_set:\n  - '::/127'\n"));

        // 6. sing-box JSON
        const sbDomain = JSON.parse(compileSingBoxJson(domainIr));
        assert.equal(sbDomain.version, SINGBOX_RULE_SET_VERSION);
        assert.equal(SRS_VERSION, SINGBOX_RULE_SET_VERSION);
        assert.deepEqual(sbDomain.rules, [{ domain: ["api.sample.org"], domain_suffix: ["sample.com", "yes.example"] }]);
        assert.equal(sbDomain.rules[0].ip_cidr, undefined, "sing-box 域名规则集不应包含空的 ip_cidr 数组");
        const sbIp = JSON.parse(compileSingBoxJson(ipIr));
        assert.equal(sbIp.version, SINGBOX_RULE_SET_VERSION);
        assert.deepEqual(sbIp.rules, [
            { ip_cidr: ["0.0.0.0/8", "10.0.0.0/8", "127.0.0.0/8", "192.168.0.0/16", "::/127", "fc00::/7", "fe80::/10"] }
        ]);
    });

    check("rules-validate: 合法产物通过、全量负向用例拦截（回环超网/egern/sing-box/mrs-text/srs/LF/安全熔断）", () => {
        const domainIr = normalizeIR({
            domains: ["exact.example.com"],
            domainSuffixes: ["example.org", "example.net"]
        });
        const ipIr = normalizeIR({
            ipv4: ["1.1.1.0/24", "8.8.8.0/24"],
            ipv6: ["2400:3200::/32"]
        });

        assert.equal(validateCompiledOutput({ format: "mrs-text", content: compileMrsSourceText(domainIr, { type: "domain" }), type: "domain", id: "t", minCount: 3 }).valid, true);
        assert.equal(validateCompiledOutput({ format: "surge", content: compileSurgeList(domainIr), type: "domain", id: "t", minCount: 3 }).valid, true);
        assert.equal(validateCompiledOutput({ format: "surge", content: compileSurgeList(ipIr, { noResolve: true }), type: "ip", id: "t", minCount: 3, noResolve: true }).valid, true);
        assert.equal(validateCompiledOutput({ format: "domain-set", content: compileDomainSet(domainIr), type: "domain", id: "t", minCount: 3 }).valid, true);
        assert.equal(validateCompiledOutput({ format: "quantumult-x", content: compileQuantumultXList(domainIr, { id: "t" }), type: "domain", id: "t", minCount: 3 }).valid, true);
        assert.equal(validateCompiledOutput({ format: "quantumult-x", content: compileQuantumultXList(ipIr, { id: "t" }), type: "ip", id: "t", minCount: 3 }).valid, true);
        assert.equal(validateCompiledOutput({ format: "egern", content: compileEgernYaml(domainIr), type: "domain", id: "t", minCount: 3 }).valid, true);
        assert.equal(validateCompiledOutput({ format: "egern", content: compileEgernYaml(ipIr, { noResolve: true }), type: "ip", id: "t", minCount: 3, noResolve: true }).valid, true);
        assert.equal(validateCompiledOutput({ format: "sing-box", content: compileSingBoxJson(domainIr), type: "domain", id: "t", minCount: 3 }).valid, true);
        assert.equal(validateCompiledOutput({ format: "sing-box", content: compileSingBoxJson(ipIr), type: "ip", id: "t", minCount: 3 }).valid, true);

        // 二进制魔数与 .srs 版本头检验（仅放行 1 字节 uint8 版本号 + 0x78 zlib 头，拒绝非法版本头）
        const fakeMrs = Buffer.concat([ZSTD_MAGIC, Buffer.alloc(16)]);
        const fakeSrsRealLayout = Buffer.concat([SRS_MAGIC, Buffer.from([SRS_VERSION, 0x78, 0xda, 0x00, 0x00, 0x00])]);
        const fakeSrsUint16Be = Buffer.concat([SRS_MAGIC, Buffer.from([0x00, SRS_VERSION, 0x00, 0x00, 0x00])]);
        const badSrsVersion = Buffer.concat([SRS_MAGIC, Buffer.from([0x01, 0x78, 0xda, 0x00, 0x00, 0x00])]);
        assert.equal(validateCompiledOutput({ format: "mrs", content: fakeMrs, id: "t" }).valid, true);
        assert.equal(validateCompiledOutput({ format: "srs", content: fakeSrsRealLayout, id: "t" }).valid, true);
        assert.throws(() => validateCompiledOutput({ format: "srs", content: fakeSrsUint16Be, id: "t" }), /版本头/);
        assert.throws(() => validateCompiledOutput({ format: "mrs", content: Buffer.from("not-zstd-payload-12345"), id: "t" }), /Zstd/);
        assert.throws(() => validateCompiledOutput({ format: "srs", content: Buffer.from("not-srs-payload"), id: "t" }), /SRS/);
        assert.throws(() => validateCompiledOutput({ format: "srs", content: badSrsVersion, id: "t" }), /版本头/);

        // 末尾 LF 校验与 mrs-text 禁止注释行
        assert.throws(
            () => validateCompiledOutput({ format: "domain-set", content: ".example.com", type: "domain", id: "no-lf", minCount: 1 }),
            /LF/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "mrs-text", content: "# comment\n+.example.com\n", type: "domain", id: "mrs-cmt", minCount: 1 }),
            /注释行/
        );

        // QX 回环超网与 no-resolve 拦截
        for (const badLine of [
            "IP-CIDR,127.0.0.0/8,direct\n",
            "IP-CIDR,0.0.0.0/16,direct\n",
            "IP-CIDR,126.0.0.0/7,direct\n",
            "IP6-CIDR,::1/128,direct\n",
            "IP6-CIDR,::/127,direct\n",
            "IP6-CIDR,::ffff:127.0.0.0/104,direct\n"
        ]) {
            assert.throws(
                () => validateCompiledOutput({ format: "quantumult-x", content: badLine, type: "ip", id: "bad-qx", minCount: 1 }),
                /回环/
            );
        }
        assert.throws(
            () => validateCompiledOutput({ format: "quantumult-x", content: "IP-CIDR,1.1.1.0/24,direct,no-resolve\n", type: "ip", id: "bad-qx-nr", minCount: 1 }),
            /no-resolve/
        );

        // Egern 负向校验：type 不匹配与非法条目
        assert.throws(
            () => validateCompiledOutput({ format: "egern", content: "ip_cidr_set:\n  - '1.1.1.0/24'\n", type: "domain", id: "bad-egern-type", minCount: 1 }),
            /不应包含键 ip_cidr_set/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "egern", content: "domain_set:\n  - 127.0.0.1\n", type: "domain", id: "bad-egern-dom", minCount: 1 }),
            /非法域名/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "egern", content: "ip_cidr_set:\n  - '2001:db8::/32'\n", type: "ip", id: "bad-egern-v4", minCount: 1 }),
            /非法 IPv4 CIDR/
        );

        // sing-box 负向校验：type 不匹配、非字符串元素、非法域名/CIDR
        assert.throws(
            () => validateCompiledOutput({ format: "sing-box", content: '{"version":2,"rules":[{"ip_cidr":["1.1.1.0/24"]}]}\n', type: "domain", id: "bad-sb-type", minCount: 1 }),
            /未预期字段: ip_cidr/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "sing-box", content: '{"version":2,"rules":[{"domain":[123]}]}\n', type: "domain", id: "bad-sb-elem", minCount: 1 }),
            /必须为字符串/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "sing-box", content: '{"version":2,"rules":[{"domain":["127.0.0.1"]}]}\n', type: "domain", id: "bad-sb-dom", minCount: 1 }),
            /非法域名/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "sing-box", content: '{"version":2,"rules":[{"ip_cidr":["not-a-cidr"]}]}\n', type: "ip", id: "bad-sb-cidr", minCount: 1 }),
            /非法 CIDR/
        );

        // minCount 门槛拦截
        assert.throws(
            () => validateCompiledOutput({ format: "domain-set", content: ".only.one\n", type: "domain", id: "low", minCount: 5 }),
            /低于最小门槛/
        );

        // 熔断校验（<=50% 通过，>50% 报错，归零报错，意外消失报错，高基数暴增 >3x 报错，低基数扩容放行）
        const gateOk = checkSafetyGate({ cn: 50, ads: 100, small: 40 }, { cn: 100, ads: 100, small: 10 }, { maxDropRatio: 0.5 });
        assert.equal(gateOk.ok, true, "恰好下降 50% 与低基数(<50)正常扩容不应触发熔断");
        assert.throws(
            () => checkSafetyGate({ cn: 49, ads: 100 }, { cn: 100, ads: 100 }, { maxDropRatio: 0.5 }),
            /安全熔断/
        );
        assert.throws(
            () => checkSafetyGate({ cn: 0 }, { cn: 100 }, { maxDropRatio: 0.5 }),
            /安全熔断/
        );
        assert.throws(
            () => checkSafetyGate({ cn: 100 }, { cn: 100, ads: 100 }, { maxDropRatio: 0.5 }),
            /意外消失/
        );
        assert.throws(
            () => checkSafetyGate({ ads: 301 }, { ads: 100 }, { maxDropRatio: 0.5, maxGrowthMultiplier: 3, minGrowthBaseline: 50 }),
            /异常暴增/
        );
    });

    check("rules-sync-fixture: sync.mjs 本地离线 fixture 干跑、skip-binary formats 一致性与去回环验证", () => {
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "proxy-rule-sync-fixture-"));
        try {
            const upDir = path.join(tmpRoot, "upstreams");
            const customDir = path.join(tmpRoot, "custom");
            const outDir = path.join(tmpRoot, "out");
            fs.mkdirSync(upDir, { recursive: true });
            fs.mkdirSync(path.join(customDir, "extra"), { recursive: true });
            fs.mkdirSync(path.join(customDir, "exclude"), { recursive: true });

            fs.writeFileSync(
                path.join(upDir, "sample-domain.list"),
                "+.example.com\n+.sub.example.com\napi.example.org\n",
                "utf8"
            );
            fs.writeFileSync(
                path.join(upDir, "private-ip.list"),
                "0.0.0.0/8\n10.0.0.0/8\n127.0.0.0/8\n192.168.0.0/16\n::/127\nfc00::/7\n",
                "utf8"
            );
            fs.writeFileSync(
                path.join(customDir, "exclude", "sample-domain.txt"),
                "child.example.com\n",
                "utf8"
            );

            const manifestPath = path.join(tmpRoot, "manifest.json");
            fs.writeFileSync(
                manifestPath,
                JSON.stringify(
                    {
                        targetBranch: "rules",
                        cdnBase: "https://cdn.jsdmirror.com/gh/kanwox/Proxy-Rule@rules",
                        customDir,
                        upstreams: {
                            localMcx: {
                                name: "local-mcx",
                                baseUrl: pathToFileURL(upDir).href,
                                format: "metacubex-list"
                            }
                        },
                        rulesets: [
                            {
                                id: "sample-domain",
                                name: "Sample Domain",
                                type: "domain",
                                upstream: "localMcx",
                                sourcePath: "sample-domain.list",
                                formats: ["mrs", "surge", "domain-set", "quantumult-x", "egern", "sing-box"],
                                minCount: 2
                            },
                            {
                                id: "private-ip",
                                name: "Private IP",
                                type: "ip",
                                upstream: "localMcx",
                                sourcePath: "private-ip.list",
                                noResolve: true,
                                formats: ["mrs", "surge", "quantumult-x", "egern", "sing-box"],
                                minCount: 3
                            }
                        ]
                    },
                    null,
                    2
                ),
                "utf8"
            );

            execFileSync(
                process.execPath,
                [
                    path.join(ROOT, "scripts/rules/sync.mjs"),
                    "--manifest",
                    manifestPath,
                    "--out",
                    outDir,
                    "--skip-binary"
                ],
                { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
            );

            const metadata = JSON.parse(fs.readFileSync(path.join(outDir, "metadata.json"), "utf8"));
            assert.equal(metadata.binaryCompiled, false);
            assert.deepEqual(
                metadata.rulesets["sample-domain"].formats,
                ["surge", "domain-set", "quantumult-x", "egern"],
                "--skip-binary 时 metadata.formats 不应包含未生成的 mrs / sing-box"
            );
            assert.deepEqual(
                metadata.rulesets["private-ip"].formats,
                ["surge", "quantumult-x", "egern"]
            );
            assert.equal(metadata.diagnostics.warningCount, 1, "被父后缀遮蔽的子域排除应记录到 diagnostics.warningCount");

            const qxPrivate = fs.readFileSync(path.join(outDir, "quantumult-x", "private-ip.list"), "utf8");
            assert.ok(qxPrivate.includes("IP-CIDR,10.0.0.0/8,private-ip\n"));
            assert.ok(qxPrivate.includes("IP6-CIDR,fc00::/7,private-ip\n"));
            assert.ok(!qxPrivate.includes(",127.0.0.0/8,"));
            assert.ok(!qxPrivate.includes(",0.0.0.0/8,"));
            assert.ok(!qxPrivate.includes(",::/127,"));
        } finally {
            fs.rmSync(tmpRoot, { recursive: true, force: true });
        }
    });

    check("rules-custom-patches: rules/custom/{extra,exclude}/*.txt 命名合法且可被无误解析", () => {
        const manifest = JSON.parse(readUtf8("rules/manifest.json"));
        const rulesetById = new Map(manifest.rulesets.map(rs => [rs.id, rs]));
        const customDir = path.resolve(ROOT, manifest.customDir || "rules/custom");

        for (const subDir of ["extra", "exclude"]) {
            const dirPath = path.join(customDir, subDir);
            if (!fs.existsSync(dirPath)) continue;
            for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
                if (!entry.isFile() || !entry.name.endsWith(".txt")) continue;
                // extra/custom.txt 为文档示例模板，不对应具体规则集
                if (subDir === "extra" && entry.name === "custom.txt") continue;
                const id = entry.name.slice(0, -4);
                const rs = rulesetById.get(id);
                assert.ok(
                    rs,
                    `自定义补丁 rules/custom/${subDir}/${entry.name} 未匹配 manifest.json 中的任何规则集 id`
                );
                const relPath = `rules/custom/${subDir}/${entry.name}`;
                const text = readUtf8(relPath);
                parseCustomPatch(text, rs.type, relPath);
            }
        }
    });

    check("ci-fetch-release-bin: parseArgs（含 --tag）、buildReleaseApiUrl 与 selectAsset 离线单测", () => {
        const parsedDefault = parseFetchReleaseArgs([
            "--repo",
            "MetaCubeX/mihomo",
            "--asset",
            "^mihomo-linux-amd64-compatible-v[\\d.]+\\.gz$",
            "--asset",
            "^mihomo-linux-amd64-v[\\d.]+\\.gz$",
            "--mode",
            "gz",
            "--out",
            ".tmp/bin/mihomo"
        ]);
        assert.equal(parsedDefault.repo, "MetaCubeX/mihomo");
        assert.equal(parsedDefault.tag, "");
        assert.equal(parsedDefault.assetRegexes.length, 2);
        assert.equal(parsedDefault.mode, "gz");
        assert.equal(parsedDefault.entryName, "mihomo");

        const parsedTagged = parseFetchReleaseArgs([
            "--repo",
            "SagerNet/sing-box",
            "--tag",
            "v1.12.0+rc.1",
            "--asset",
            "^sing-box-[\\d.]+-linux-amd64\\.tar\\.gz$",
            "--mode",
            "tar-gz",
            "--out",
            ".tmp/bin/sing-box",
            "--entry",
            "sing-box"
        ]);
        assert.equal(parsedTagged.tag, "v1.12.0+rc.1");
        assert.equal(parsedTagged.entryName, "sing-box");

        assert.equal(
            buildReleaseApiUrl("MetaCubeX/mihomo"),
            "https://api.github.com/repos/MetaCubeX/mihomo/releases/latest"
        );
        assert.equal(
            buildReleaseApiUrl("SagerNet/sing-box", "v1.12.0+rc.1"),
            "https://api.github.com/repos/SagerNet/sing-box/releases/tags/v1.12.0%2Brc.1"
        );

        assert.throws(
            () => parseFetchReleaseArgs(["--repo", "bad", "--asset", "^a$", "--mode", "raw", "--out", "x"]),
            /无效的 --repo/
        );
        assert.throws(
            () => parseFetchReleaseArgs(["--repo", "a/b", "--tag", "", "--asset", "^a$", "--mode", "raw", "--out", "x"]),
            /--tag 需要提供非空标签名/
        );
        assert.throws(
            () => parseFetchReleaseArgs(["--repo", "a/b", "--asset", "^a$", "--mode", "zip", "--out", "x"]),
            /无效的 --mode/
        );
        assert.throws(
            () => parseFetchReleaseArgs(["--repo", "a/b", "--asset", "^a$", "--mode", "raw", "--out", "x", "--entry", "../evil"]),
            /无效的 --entry/
        );

        const validDigest = `sha256:${"A".repeat(64)}`;
        const releaseData = {
            assets: [
                {
                    name: "mihomo-linux-amd64-v1.19.0.gz",
                    digest: validDigest,
                    browser_download_url: "https://github.com/MetaCubeX/mihomo/releases/download/v1.19.0/mihomo-linux-amd64-v1.19.0.gz"
                },
                {
                    name: "mihomo-linux-amd64-compatible-v1.19.0.gz",
                    digest: `sha256:${"b".repeat(64)}`,
                    browser_download_url: "https://github.com/MetaCubeX/mihomo/releases/download/v1.19.0/mihomo-linux-amd64-compatible-v1.19.0.gz"
                }
            ]
        };
        const selected = selectReleaseAsset("MetaCubeX/mihomo", releaseData, parsedDefault.assetRegexes);
        assert.equal(selected.name, "mihomo-linux-amd64-compatible-v1.19.0.gz", "应按 assetRegexes 声明顺序优先匹配首个命中的正则");
        assert.equal(selected.expectedSha256, "b".repeat(64));

        const selectedUpper = selectReleaseAsset("MetaCubeX/mihomo", releaseData, [/^mihomo-linux-amd64-v[\d.]+\.gz$/]);
        assert.equal(selectedUpper.expectedSha256, "a".repeat(64), "SHA-256 摘要应归一化为小写");

        assert.throws(
            () => selectReleaseAsset("MetaCubeX/mihomo", { assets: [] }, [/^foo$/]),
            /未在 MetaCubeX\/mihomo Release 中找到匹配资产/
        );
        assert.throws(
            () =>
                selectReleaseAsset(
                    "MetaCubeX/mihomo",
                    {
                        assets: [
                            {
                                name: "foo",
                                digest: "md5:1234",
                                browser_download_url: "https://example.com/foo"
                            }
                        ]
                    },
                    [/^foo$/]
                ),
            /缺少有效的 SHA-256 digest/
        );
        assert.throws(
            () =>
                selectReleaseAsset(
                    "MetaCubeX/mihomo",
                    {
                        assets: [
                            {
                                name: "foo",
                                digest: validDigest,
                                browser_download_url: "http://example.com/foo"
                            }
                        ]
                    },
                    [/^foo$/]
                ),
            /非 HTTPS/
        );
    });

    await checkAsync("rules-syntax: scripts/rules/*.mjs、scripts/ci/fetch-release-bin.mjs 与 scripts/check-urls.mjs 全部通过 node --check 语法校验", async () => {
        const execFileAsync = (file, args) =>
            new Promise((resolve, reject) => {
                execFile(file, args, { encoding: "utf8" }, (err, stdout, stderr) => {
                    if (err) {
                        const detail = [stderr, stdout].map(s => String(s || "").trim()).filter(Boolean).join("\n");
                        const wrapped = new Error(
                            `${path.basename(file)} ${args.join(" ")} 执行失败（exit=${err.code ?? "unknown"}）` +
                                (detail ? `:\n${detail}` : `: ${err.message}`)
                        );
                        wrapped.cause = err;
                        wrapped.stderr = stderr;
                        wrapped.stdout = stdout;
                        reject(wrapped);
                        return;
                    }
                    resolve({ stdout: String(stdout || ""), stderr: String(stderr || "") });
                });
            });

        await Promise.all(
            [
                "scripts/rules/parsers.mjs",
                "scripts/rules/compilers.mjs",
                "scripts/rules/validate.mjs",
                "scripts/rules/sync.mjs",
                "scripts/ci/fetch-release-bin.mjs",
                "scripts/check-urls.mjs"
            ].map(rel => execFileAsync(process.execPath, ["--check", path.join(ROOT, rel)]))
        );
    });
}
