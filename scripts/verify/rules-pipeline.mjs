import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, check, readUtf8 } from "./shared.mjs";
import {
    parseMetaCubeXDomainList,
    parseAWAvenueDomainList,
    parseIpText,
    parseCustomPatch,
    mergeIR,
    applyExcludePatch,
    normalizeIR,
    countIR
} from "../rules/parsers.mjs";
import {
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
    validateCompiledOutput,
    checkSafetyGate
} from "../rules/validate.mjs";

const ALL_DOMAIN_FORMATS = ["mrs", "surge", "domain-set", "quantumult-x", "egern", "sing-box"];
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
    check("rules-manifest: rules/manifest.json 结构完整（29 规则集、QX 不含 private-ip、合法 upstream 与 compose 引用）", () => {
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
        assert.ok(!privateIp.formats.includes("quantumult-x"), "private-ip 严禁输出 quantumult-x 格式");
        assert.equal(privateIp.noResolve, true, "private-ip 应开启 noResolve");

        const telegramIp = byId.get("telegram-ip");
        assert.equal(telegramIp.noResolve, true, "telegram-ip 应开启 noResolve");
        assert.ok(telegramIp.formats.includes("quantumult-x"), "telegram-ip 应输出 quantumult-x 格式");

        const cnIp = byId.get("cn-ip");
        assert.equal(cnIp.noResolve, false, "cn-ip 主文件应设置 noResolve: false");
        assert.equal(cnIp.noResolveVariant, true, "cn-ip 应开启 noResolveVariant: true 以产出 cn-ip-no-resolve.list");
        assert.ok(cnIp.formats.includes("quantumult-x"), "cn-ip 应输出 quantumult-x 格式");
    });

    check("rules-parsers: MetaCubeX/AWAvenue/CIDR/custom 补丁解析、父后缀覆盖剪枝与白名单剔除", () => {
        const mcx = parseMetaCubeXDomainList([
            "# comment line",
            "+.Example.COM",
            "+.sub.example.com",
            "api.example.com",
            "example.com",
            "Exact.Only.ORG  # inline comment",
            ""
        ].join("\n"), "test-mcx");
        assert.deepEqual(mcx.domainSuffixes, ["example.com"], "父后缀 example.com 应剪除子后缀 sub.example.com");
        assert.deepEqual(mcx.domains, ["exact.only.org"], "已被父后缀覆盖的精确域名应剪除，保留独立精确域名");

        const awa = parseAWAvenueDomainList([
            "; semicolon comment",
            ".ads.example.net",
            ".sub.ads.example.net",
            "track.ads.example.net",
            "pixel.tracker.io"
        ].join("\n"), "test-awa");
        assert.deepEqual(awa.domainSuffixes, ["ads.example.net"]);
        assert.deepEqual(awa.domains, ["pixel.tracker.io"]);

        const ipIr = parseIpText([
            "# geoip sample",
            "10.0.0.0/8",
            "IP-CIDR,1.1.1.5/24,no-resolve",
            "1.1.1.0/24",
            "IP-CIDR6,2400:3200::/32",
            "2001:0DB8:0000:0000:0000:0000:0000:0001/32",
            "2001:DB8::/32",
            "2001:0db8:0000:0001:0001:0001:0001:0001/128",
            "2001:0:0:1:0:0:1:1/128"
        ].join("\n"), "test-ip");
        assert.deepEqual(ipIr.ipv4, ["1.1.1.0/24", "10.0.0.0/8"], "IPv4 CIDR 应掩码归零、去重并按数值排序");
        assert.deepEqual(
            ipIr.ipv6,
            [
                "2001::1:0:0:1:1/128",
                "2001:db8::/32",
                "2001:db8:0:1:1:1:1:1/128",
                "2400:3200::/32"
            ],
            "IPv6 CIDR 应掩码归零、按 RFC 5952 规范压缩并排序"
        );

        const patch = parseCustomPatch([
            "+.custom-suffix.org",
            "DOMAIN-SUFFIX,another.org",
            "DOMAIN,single.org",
            "HOST,host-only.org",
            "192.168.10.0/24",
            "IP6-CIDR,fd00::/8"
        ].join("\n"), "auto", "test-patch");
        assert.deepEqual(patch.domainSuffixes, ["another.org", "custom-suffix.org"]);
        assert.deepEqual(patch.domains, ["host-only.org", "single.org"]);
        assert.deepEqual(patch.ipv4, ["192.168.10.0/24"]);
        assert.deepEqual(patch.ipv6, ["fd00::/8"]);

        const merged = mergeIR(mcx, awa, patch);
        assert.equal(countIR(merged), 10);

        const afterExclude = applyExcludePatch(
            normalizeIR({
                domains: ["keep.io", "drop.io", "child.blocked.net"],
                domainSuffixes: ["blocked.net", "sub.blocked.net", "keep-suffix.com"],
                ipv4: ["1.1.1.0/24", "8.8.8.0/24"],
                ipv6: ["2001:db8::/32", "2400:3200::/32"]
            }),
            [
                "# whitelist",
                "+.blocked.net",
                "drop.io",
                "8.8.8.8/24",
                "2001:0DB8:0000:0000::/32"
            ].join("\n")
        );
        assert.deepEqual(afterExclude.domains, ["keep.io"], "白名单应精确剔除 drop.io 与被后缀覆盖的 child.blocked.net");
        assert.deepEqual(afterExclude.domainSuffixes, ["keep-suffix.com"], "白名单后缀应剔除目标同名及子后缀");
        assert.deepEqual(afterExclude.ipv4, ["1.1.1.0/24"], "白名单 CIDR 应规范化后剔除 8.8.8.0/24");
        assert.deepEqual(afterExclude.ipv6, ["2400:3200::/32"], "白名单 IPv6 CIDR 应跨写法命中 2001:db8::/32");
    });

    check("rules-compilers: 6 种格式编译语法、QX 无 no-resolve、Surfboard cn-ip-no-resolve、Egern YAML 与 sing-box JSON", () => {
        const domainIr = normalizeIR({
            domains: ["api.sample.org"],
            domainSuffixes: ["sample.com", "yes.example"]
        });
        const ipIr = normalizeIR({
            ipv4: ["1.1.1.0/24", "223.5.5.0/24"],
            ipv6: ["2400:3200::/32"]
        });

        // 1. mrs 源码文本
        const mrsDomain = compileMrsSourceText(domainIr, { type: "domain" });
        assert.equal(mrsDomain, "+.sample.com\n+.yes.example\napi.sample.org\n");
        const mrsIp = compileMrsSourceText(ipIr, { type: "ip" });
        assert.equal(mrsIp, "1.1.1.0/24\n223.5.5.0/24\n2400:3200::/32\n");

        // 2. Surge / Surfboard RULE-SET（含 cn-ip-no-resolve 变体）
        const surgeDomain = compileSurgeList(domainIr, { id: "sample", name: "Sample" });
        assert.ok(surgeDomain.includes("DOMAIN-SUFFIX,sample.com\n"));
        assert.ok(surgeDomain.includes("DOMAIN,api.sample.org\n"));
        const surgeCnIp = compileSurgeList(ipIr, { id: "cn-ip", noResolve: false });
        assert.ok(surgeCnIp.includes("IP-CIDR,1.1.1.0/24\n"));
        assert.ok(!surgeCnIp.includes("no-resolve"), "cn-ip 主文件不应含 no-resolve");
        const surgeCnIpNoResolve = compileSurgeList(ipIr, { id: "cn-ip", noResolve: true });
        assert.ok(surgeCnIpNoResolve.includes("IP-CIDR,1.1.1.0/24,no-resolve\n"), "Surfboard cn-ip-no-resolve 应带 no-resolve");
        assert.ok(surgeCnIpNoResolve.includes("IP-CIDR6,2400:3200::/32,no-resolve\n"), "Surfboard cn-ip-no-resolve IPv6 应带 no-resolve");

        // 3. DOMAIN-SET
        const domainSet = compileDomainSet(domainIr, { id: "sample" });
        assert.ok(domainSet.includes(".sample.com\n"));
        assert.ok(domainSet.includes("api.sample.org\n"));
        assert.ok(!domainSet.includes("+."), "DOMAIN-SET 不应包含 +.");
        assert.throws(() => compileDomainSet(ipIr), /IP CIDR/, "DOMAIN-SET 传入 IP IR 应抛错");

        // 4. Quantumult X（严禁 no-resolve）
        const qxDomain = compileQuantumultXList(domainIr, { id: "sample", policy: "Sample" });
        assert.ok(qxDomain.includes("HOST-SUFFIX,sample.com,Sample\n"));
        assert.ok(qxDomain.includes("HOST,api.sample.org,Sample\n"));
        const qxIp = compileQuantumultXList(ipIr, { id: "telegram-ip", policy: "Telegram", noResolve: true });
        assert.ok(qxIp.includes("IP-CIDR,1.1.1.0/24,Telegram\n"));
        assert.ok(qxIp.includes("IP6-CIDR,2400:3200::/32,Telegram\n"));
        assert.ok(!qxIp.includes("no-resolve"), "Quantumult X 编译产物严禁出现 no-resolve");

        // 5. Egern YAML
        const egernDomain = compileEgernYaml(domainIr, { id: "sample" });
        assert.ok(!egernDomain.includes("\t"), "Egern YAML 不应含 Tab");
        assert.ok(egernDomain.includes("domain_set:\n  - api.sample.org\n"));
        assert.ok(egernDomain.includes("domain_suffix_set:\n  - sample.com\n"));
        assert.ok(!egernDomain.includes("no_resolve:"), "Egern 域名规则集不应输出 no_resolve");
        const egernIpNoResolve = compileEgernYaml(ipIr, { id: "telegram-ip", noResolve: true });
        assert.ok(egernIpNoResolve.includes("no_resolve: true\n"));
        assert.ok(egernIpNoResolve.includes("ip_cidr_set:\n  - '1.1.1.0/24'\n") || egernIpNoResolve.includes("ip_cidr_set:\n  - 1.1.1.0/24\n"));
        assert.ok(egernIpNoResolve.includes("ip_cidr6_set:\n  - '2400:3200::/32'\n"));

        // 6. sing-box JSON
        const sbDomain = JSON.parse(compileSingBoxJson(domainIr));
        assert.equal(sbDomain.version, 2);
        assert.deepEqual(sbDomain.rules, [{ domain: ["api.sample.org"], domain_suffix: ["sample.com", "yes.example"] }]);
        assert.equal(sbDomain.rules[0].ip_cidr, undefined, "sing-box 域名规则集不应包含空的 ip_cidr 数组");
        const sbIp = JSON.parse(compileSingBoxJson(ipIr));
        assert.equal(sbIp.version, 2);
        assert.deepEqual(sbIp.rules, [{ ip_cidr: ["1.1.1.0/24", "223.5.5.0/24", "2400:3200::/32"] }]);
    });

    check("rules-validate: 合法产物通过、QX 回环与 no-resolve 拦截、魔数检验与安全熔断（>50% 报错）", () => {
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

        // 二进制魔数检验
        const fakeMrs = Buffer.concat([ZSTD_MAGIC, Buffer.alloc(16)]);
        const fakeSrs = Buffer.concat([SRS_MAGIC, Buffer.alloc(12)]);
        assert.equal(validateCompiledOutput({ format: "mrs", content: fakeMrs, id: "t" }).valid, true);
        assert.equal(validateCompiledOutput({ format: "srs", content: fakeSrs, id: "t" }).valid, true);
        assert.throws(() => validateCompiledOutput({ format: "mrs", content: Buffer.from("not-zstd-payload-12345"), id: "t" }), /Zstd/);
        assert.throws(() => validateCompiledOutput({ format: "srs", content: Buffer.from("not-srs-payload"), id: "t" }), /SRS/);

        // QX 回环与 no-resolve 拦截
        assert.throws(
            () => validateCompiledOutput({ format: "quantumult-x", content: "IP-CIDR,127.0.0.0/8,direct\n", type: "ip", id: "bad-qx", minCount: 1 }),
            /回环/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "quantumult-x", content: "IP6-CIDR,::1/128,direct\n", type: "ip", id: "bad-qx6", minCount: 1 }),
            /回环/
        );
        assert.throws(
            () => validateCompiledOutput({ format: "quantumult-x", content: "IP-CIDR,1.1.1.0/24,direct,no-resolve\n", type: "ip", id: "bad-qx-nr", minCount: 1 }),
            /no-resolve/
        );

        // minCount 门槛拦截
        assert.throws(
            () => validateCompiledOutput({ format: "domain-set", content: ".only.one\n", type: "domain", id: "low", minCount: 5 }),
            /低于最小门槛/
        );

        // 熔断校验（<=50% 通过，>50% 报错，归零报错）
        const gateOk = checkSafetyGate({ cn: 50, ads: 100 }, { cn: 100, ads: 100 }, { maxDropRatio: 0.5 });
        assert.equal(gateOk.ok, true, "恰好下降 50% 不应触发熔断");
        assert.throws(
            () => checkSafetyGate({ cn: 49, ads: 100 }, { cn: 100, ads: 100 }, { maxDropRatio: 0.5 }),
            /安全熔断/
        );
        assert.throws(
            () => checkSafetyGate({ cn: 0 }, { cn: 100 }, { maxDropRatio: 0.5 }),
            /安全熔断/
        );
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

    check("rules-syntax: scripts/rules/*.mjs 全部通过 node --check 语法校验", () => {
        for (const rel of [
            "scripts/rules/parsers.mjs",
            "scripts/rules/compilers.mjs",
            "scripts/rules/validate.mjs",
            "scripts/rules/sync.mjs"
        ]) {
            execFileSync(process.execPath, ["--check", path.join(ROOT, rel)], {
                encoding: "utf8",
                stdio: ["pipe", "pipe", "pipe"]
            });
        }
    });
}
