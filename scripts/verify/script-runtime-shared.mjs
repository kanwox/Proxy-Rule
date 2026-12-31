import assert from "node:assert/strict";
import {
    QURE_ICON_SHA,
    QURE_ICON_BASE,
    check,
    assertScriptCrossReferences
} from "./shared.mjs";

// 双端共享运行时回归测试：强约束 ClashRule.js 与 ConcordRule.js 共用逻辑保持一致
export function runSharedScriptRuntimeChecks({
    label,
    sourceCode,
    loadMain,
    regionGroupType,
    okNode,
    extraBuiltins = []
}) {
    const crossRefLabel = label === "concord" ? "Concord" : label === "clash" ? "Clash" : label;
    const patchConst = (name, fromVal, toVal) => {
        const re = new RegExp(`const ${name} = ${fromVal};`);
        const patched = sourceCode.replace(re, `const ${name} = ${toVal};`);
        assert.notEqual(patched, sourceCode, `${label} 应包含常量 ${name} = ${fromVal}`);
        return patched;
    };

    check(`${label}-shared: 异常输入、空订阅、单节点、非法 dns 与 Qure SHA 锁定`, () => {
        const { main, warnings } = loadMain();

        const outNull = main(null);
        assert.deepEqual(outNull["proxy-groups"].find(g => g.name === "代理").proxies, ["REJECT", "直连"]);
        assert.deepEqual(outNull["proxy-groups"].find(g => g.name === "静态").proxies, ["REJECT"]);

        const outSingle = main({
            proxies: [{ ...okNode, name: "Solo HK" }]
        });
        assert.deepEqual(
            outSingle["proxy-groups"].find(g => g.name === "代理").proxies,
            ["静态", "直连"],
            `${label}: 单节点未建地区组时 代理 应回退 ["静态", "直连"]`
        );

        const outBadDns = main({
            proxies: [{ ...okNode, name: "HK 01" }],
            dns: "not-an-object"
        });
        assert.equal(outBadDns.dns.listen, "127.0.0.1:1053", `${label}: 非法 dns 字段应安全降级`);
        assert.ok(warnings.some(w => w.includes("读取订阅 DNS 时出错")), `${label}: 非法 dns 字段应输出降级告警`);

        assert.ok(!sourceCode.includes("Koolson/Qure@master"), `${label} 不应引用漂移的 Koolson/Qure@master`);
        for (const g of outSingle["proxy-groups"]) {
            if (g.type !== regionGroupType) {
                assert.ok(
                    g.icon.startsWith(`${QURE_ICON_BASE}/`) && g.icon.endsWith(".png"),
                    `${label} 组 ${g.name} 图标应锁定 Qure SHA ${QURE_ICON_SHA}`
                );
            }
        }
    });

    check(`${label}-shared: 4 条 Portal/LANCache DIRECT、3gppnetwork.org DNS、BLOCK_QUIC 豁免 cn-ip`, () => {
        const { main } = loadMain();
        const out = main({ proxies: [{ ...okNode, name: "HK 01" }] });

        const privateIpIdx = out.rules.indexOf("RULE-SET,private-ip,DIRECT,no-resolve");
        assert.notEqual(privateIpIdx, -1);
        for (const rule of [
            "DOMAIN,captive.apple.com,DIRECT",
            "DOMAIN-SUFFIX,msftconnecttest.com,DIRECT",
            "DOMAIN-SUFFIX,msftncsi.com,DIRECT",
            "DOMAIN,lancache.steamcontent.com,DIRECT"
        ]) {
            const idx = out.rules.indexOf(rule);
            assert.ok(idx !== -1 && idx < privateIpIdx, `${label} 规则顶部应包含 ${rule}`);
        }

        assert.deepEqual(
            out.dns["nameserver-policy"]["+.3gppnetwork.org"],
            ["system://"],
            `${label} nameserver-policy 应为 +.3gppnetwork.org 指定 system://`
        );

        const patchedQuic = patchConst("BLOCK_QUIC", "false", "true");
        const outQuic = loadMain(patchedQuic).main({ proxies: [{ ...okNode, name: "HK 01" }] });
        const expectedQuic =
            "AND,((DST-PORT,443),(NETWORK,udp),(NOT,((OR,((RULE-SET,cn-domain),(RULE-SET,cn-ip,no-resolve)))))),REJECT-DROP";
        const quicIdx = outQuic.rules.indexOf(expectedQuic);
        const ytIdx = outQuic.rules.indexOf("RULE-SET,youtube-domain,YouTube");
        assert.ok(quicIdx !== -1 && quicIdx < ytIdx, `${label} BLOCK_QUIC 规则应排除 cn-domain 与 cn-ip(no-resolve)`);
    });

    check(`${label}-shared: INHERIT_SUB_DNS=false / fallback 门控 subPolicy，directSubPolicy 仅提取命中节点的非宽泛条目`, () => {
        const { main } = loadMain();
        const outLocked = main({
            proxies: [
                { ...okNode, name: "HK 01", server: "hk1.jichang.com" },
                { ...okNode, name: "HK 02", server: "hk2.jichang.com" }
            ],
            dns: {
                nameserver: [
                    "223.5.5.5",
                    "https://priv.jichang.com/dns-query"
                ],
                "nameserver-policy": {
                    "+.com": ["119.29.29.29"],
                    "+.com.cn": ["119.29.29.29"],
                    "+.unrelated.example": ["223.5.5.5"],
                    "hk1.jichang.com": ["10.10.10.10"]
                }
            }
        });
        assert.equal(outLocked.dns["nameserver-policy"]["+.com"], undefined, `${label}: INHERIT_SUB_DNS=false 不得合入 subPolicy`);
        assert.equal(outLocked.dns["nameserver-policy"]["+.unrelated.example"], undefined);
        assert.deepEqual(
            outLocked.dns["proxy-server-nameserver-policy"],
            {
                "hk1.jichang.com": ["10.10.10.10"]
            },
            `${label}: 仅迁移命中节点域名的非宽泛直连 policy，不从 nameserver 提取上游，不迁移宽泛/无关域名`
        );

        const patchedInherit = patchConst("INHERIT_SUB_DNS", "false", "true");
        const { main: mainInherit } = loadMain(patchedInherit);
        const outFallback = mainInherit({
            proxies: [{ ...okNode, name: "HK 01", server: "hk1.example.org" }],
            dns: {
                nameserver: ["223.5.5.5"],
                fallback: ["https://1.1.1.1/dns-query"],
                "nameserver-policy": {
                    "+.leak.example": ["119.29.29.29"]
                }
            }
        });
        assert.equal(
            outFallback.dns["nameserver-policy"]["+.leak.example"],
            undefined,
            `${label}: 含 fallback 时即使开启 INHERIT_SUB_DNS 也不得合入 subPolicy`
        );
    });

    check(`${label}-shared: #respect-rules=true 清洗、DOMAIN-WILDCARD glob 校验、fake-ip-filter 逗号/前导点拦截`, () => {
        const patchedInherit = patchConst("INHERIT_SUB_DNS", "false", "true");
        const { main: mainInherit } = loadMain(patchedInherit);
        const out = mainInherit({
            proxies: [{ ...okNode, name: "HK 01", server: "hk1.node.example" }],
            dns: {
                nameserver: [
                    "https://1.1.1.1/dns-query#respect-rules=true&h3=true",
                    "https://8.8.8.8/dns-query#respect-rules=false&h3=true",
                    "https://priv-rr.example/dns-query#respect-rules=true"
                ],
                "proxy-server-nameserver": [
                    "https://223.5.5.5/dns-query#respect-rules=true&h3=true"
                ],
                "fake-ip-filter-mode": "rule",
                "fake-ip-filter": [
                    "DOMAIN-WILDCARD,time*.com,real-ip",
                    "DOMAIN-WILDCARD,*.msft?,real-ip",
                    "DOMAIN-WILDCARD,.bad-lead.example,real-ip",
                    "DOMAIN-WILDCARD,*,real-ip",
                    "DOMAIN-WILDCARD,bad.trail.,real-ip"
                ]
            }
        });
        assert.ok(
            out.dns.nameserver.includes("https://1.1.1.1/dns-query#RULES&h3=true"),
            `${label}: #respect-rules=true 应转为 #RULES`
        );
        assert.ok(
            out.dns.nameserver.includes("https://8.8.8.8/dns-query#h3=true"),
            `${label}: #respect-rules=false 不应触发 #RULES`
        );
        assert.deepEqual(
            out.dns["proxy-server-nameserver"],
            ["https://223.5.5.5/dns-query#h3=true"],
            `${label}: proxy-server-nameserver 应剥离 respect-rules=true`
        );
        assert.equal(
            out.dns["proxy-server-nameserver-policy"],
            undefined,
            `${label}: 未配置节点 policy 时不应生成 proxy-server-nameserver-policy`
        );

        const fif = out.dns["fake-ip-filter"];
        assert.ok(fif.includes("DOMAIN-WILDCARD,time*.com,real-ip"), `${label}: 合法段内通配应保留`);
        assert.ok(fif.includes("DOMAIN-WILDCARD,*.msft?,real-ip"), `${label}: 合法 ? 通配应保留`);
        assert.ok(!fif.includes("DOMAIN-WILDCARD,.bad-lead.example,real-ip"), `${label}: 前导点应拒绝`);
        assert.ok(!fif.includes("DOMAIN-WILDCARD,*,real-ip"), `${label}: 裸 * 应拒绝`);
        assert.ok(!fif.includes("DOMAIN-WILDCARD,bad.trail.,real-ip"), `${label}: 尾随点应拒绝`);

        const { main } = loadMain();
        const outComma = main({
            proxies: [{ ...okNode, name: "HK 01" }],
            dns: {
                "fake-ip-filter": ["a.com,b.com", "ok.example.com"]
            }
        });
        assert.ok(
            !outComma.dns["fake-ip-filter"].some(r => r.includes("a.com,b.com")),
            `${label}: blacklist fake-ip-filter 含逗号条目必须拦截`
        );
        assert.ok(outComma.dns["fake-ip-filter"].includes("DOMAIN,ok.example.com,real-ip"));
    });

    check(`${label}-shared: dialer-proxy 两跳跨组环、虚拟出站排除、trim 与 inbounds PASS/逗号节点名`, () => {
        const { main } = loadMain();
        const out = main({
            proxies: [
                { ...okNode, name: "HK 01", server: "1.1.1.1", "dialer-proxy": " 日本 " },
                { ...okNode, name: "HK 02", server: "1.1.1.2" },
                { ...okNode, name: "JP 01", server: "1.1.1.3", "dialer-proxy": "香港" },
                { ...okNode, name: "JP 02", server: "1.1.1.4" },
                { ...okNode, name: "BadVirtual", server: "1.1.1.5", "dialer-proxy": "MyReject" },
                { ...okNode, name: "Node,Comma", server: "1.1.1.6" },
                { name: "MyReject", type: "reject" }
            ],
            listeners: [
                { name: "lp", type: "mixed", port: 7891, proxy: "PASS" },
                { name: "lpr", type: "socks", port: 7892, proxy: "PASS-RULE" }
            ],
            tunnels: [
                "tcp,127.0.0.1:6553,1.1.1.1:53,Node,Comma",
                "udp,127.0.0.1:6554,1.1.1.1:53,PASS"
            ]
        });
        const byName = new Map(out.proxies.map(p => [p.name, p]));
        assert.ok(
            !(byName.get("HK 01")["dialer-proxy"] === "日本" && byName.get("JP 01")["dialer-proxy"] === "香港"),
            `${label}: 两跳跨组环 HK 01 -> 日本 -> JP 01 -> 香港 -> HK 01 必须断开`
        );
        assert.equal(byName.get("BadVirtual")["dialer-proxy"], undefined, `${label}: 虚拟出站 reject 不得作为 dialer-proxy`);
        assert.equal(out.listeners[0].proxy, undefined, `${label}: listener.proxy 不得放行 PASS`);
        assert.equal(out.listeners[1].proxy, undefined, `${label}: listener.proxy 不得放行 PASS-RULE`);
        assert.equal(out.tunnels[0], "tcp,127.0.0.1:6553,1.1.1.1:53,Node,Comma", `${label}: 含逗号节点名 tunnel 应完整保留`);
        assert.equal(out.tunnels[1], "udp,127.0.0.1:6554,1.1.1.1:53", `${label}: tunnel PASS 应剥离`);
    });

    check(`${label}-shared: 法国 FRA 排除法兰克福/DE-FRA、US-PHL/US-IND 不双归、搬运 provider 路径规范化与 hosts 展开`, () => {
        const patchedMin1 = patchConst("REGION_MIN_NODES", "\\d+", "1");
        const { main: mainMin1 } = loadMain(patchedMin1);
        const outReg = mainMin1({
            proxies: [
                { ...okNode, name: "DE-FRA-01", server: "1.1.1.1" },
                { ...okNode, name: "德国 FRA 02", server: "1.1.1.2" },
                { ...okNode, name: "Frankfurt (FRA) 03", server: "1.1.1.3" },
                { ...okNode, name: "FRA 01", server: "1.1.1.4" },
                { ...okNode, name: "US-PHL-01", server: "1.1.1.5" },
                { ...okNode, name: "US-IND-01", server: "1.1.1.6" },
                { ...okNode, name: "圣荷西 01", server: "1.1.1.7" },
                { ...okNode, name: "布里斯班 01", server: "1.1.1.8" },
                { ...okNode, name: "爱丁堡 01", server: "1.1.1.9" },
                { ...okNode, name: "汉堡 01", server: "1.1.1.10" }
            ]
        });
        const byRegion = new Map(
            outReg["proxy-groups"]
                .filter(g => g.type === regionGroupType)
                .map(g => [g.name, g.proxies])
        );
        assert.deepEqual(
            byRegion.get("德国"),
            ["DE-FRA-01", "Frankfurt (FRA) 03", "德国 FRA 02", "汉堡 01"],
            `${label}: 法兰克福与汉堡节点应归德国`
        );
        assert.deepEqual(byRegion.get("法国"), ["FRA 01"], `${label}: DE-FRA / 德国 FRA / Frankfurt (FRA) 不应误归法国`);
        assert.equal(byRegion.get("菲律宾"), undefined, `${label}: US-PHL-01 不应误归菲律宾`);
        assert.equal(byRegion.get("印度"), undefined, `${label}: US-IND-01 不应误归印度`);
        assert.ok(byRegion.get("美国").includes("圣荷西 01"), `${label}: 圣荷西 应归美国`);
        assert.ok(byRegion.get("澳大利亚").includes("布里斯班 01"), `${label}: 布里斯班 应归澳大利亚`);
        assert.ok(byRegion.get("英国").includes("爱丁堡 01"), `${label}: 爱丁堡 应归英国`);

        const { main } = loadMain();
        const outCarried = main({
            proxies: [{ ...okNode, name: "HK 01" }],
            "rule-providers": {
                "escape-http": { type: "http", behavior: "domain", url: "https://example.com/a.yaml", path: "/etc/clash/../../evil.yaml" },
                "upper-file": { type: "FILE", behavior: "domain", path: "./local.yaml" }
            },
            dns: {
                "proxy-server-nameserver": ["223.5.5.5"],
                "proxy-server-nameserver-policy": {
                    "rule-set:escape-http,upper-file": ["223.5.5.5"]
                }
            }
        });
        assert.equal(
            outCarried["rule-providers"]["escape-http"].path,
            "./ruleset/sub-escape-http.yaml",
            `${label}: 搬运 provider 路径应规范至 ./ruleset/ 下防越界`
        );
        assert.equal(outCarried["rule-providers"]["upper-file"], undefined, `${label}: 大写 type: FILE 应被过滤`);

        const outHosts = main({
            hosts: {
                "alias-dot.example": "real-dot.example.",
                "loop-a.example": "loop-b.example",
                "loop-b.example": "loop-a.example"
            },
            proxies: [
                {
                    name: "WS Node",
                    type: "vless",
                    server: "alias-dot.example.",
                    port: 443,
                    uuid: "u",
                    tls: true,
                    network: "ws"
                },
                {
                    name: "XHTTP Node",
                    type: "vless",
                    server: "alias-dot.example",
                    port: 443,
                    uuid: "u",
                    tls: true,
                    network: "xhttp"
                },
                {
                    name: "XHTTP Explicit SNI",
                    type: "vless",
                    server: "alias-dot.example",
                    port: 443,
                    uuid: "u",
                    tls: true,
                    servername: "cdn.example",
                    network: "xhttp"
                },
                {
                    name: "Loop Node",
                    type: "trojan",
                    server: "loop-a.example",
                    port: 443,
                    password: "p"
                }
            ]
        });
        const hMap = new Map(outHosts.proxies.map(p => [p.name, p]));
        assert.equal(hMap.get("WS Node").server, "real-dot.example");
        assert.equal(hMap.get("WS Node").servername, "alias-dot.example");
        assert.equal(hMap.get("WS Node")["ws-opts"].headers.Host, "alias-dot.example");
        assert.equal(hMap.get("XHTTP Node").server, "real-dot.example");
        assert.equal(hMap.get("XHTTP Node")["xhttp-opts"].host, "alias-dot.example");
        assert.equal(hMap.get("XHTTP Explicit SNI").server, "real-dot.example");
        assert.equal(hMap.get("XHTTP Explicit SNI").servername, "cdn.example");
        assert.equal(hMap.get("XHTTP Explicit SNI")["xhttp-opts"], undefined, `${label}: 显式 servername 时不应额外写入 xhttp-opts.host`);
        assert.equal(hMap.get("Loop Node").server, "loop-a.example", `${label}: hosts 成环时应中止展开不改写 server`);
    });

    check(`${label}-shared: 应用组 default-selected 生效且保持 proxies 顺序不变`, () => {
        const { main } = loadMain();
        const withUs = main({
            proxies: [
                { ...okNode, name: "HK 01", server: "1.1.1.1" },
                { ...okNode, name: "HK 02", server: "1.1.1.2" },
                { ...okNode, name: "US 01", server: "1.1.1.3" },
                { ...okNode, name: "US 02", server: "1.1.1.4" }
            ]
        });
        const aiWithUs = withUs["proxy-groups"].find(g => g.name === "AI");
        const appleWithUs = withUs["proxy-groups"].find(g => g.name === "Apple");
        const msWithUs = withUs["proxy-groups"].find(g => g.name === "Microsoft");
        const ytWithUs = withUs["proxy-groups"].find(g => g.name === "YouTube");

        assert.equal(aiWithUs["default-selected"], "美国", `${crossRefLabel} AI 在存在 美国 组时应默认选中 美国`);
        assert.equal(appleWithUs["default-selected"], "直连", `${crossRefLabel} Apple 应默认选中 直连`);
        assert.equal(msWithUs["default-selected"], "直连", `${crossRefLabel} Microsoft 应默认选中 直连`);
        assert.equal(ytWithUs["default-selected"], undefined, `${crossRefLabel} 未配置默认项的策略组不应输出 default-selected`);
        assert.deepEqual(aiWithUs.proxies.slice(0, 4), ["代理", "直连", "香港", "美国"], `${crossRefLabel} AI 的 proxies 顺序不应被改变`);
        assert.deepEqual(appleWithUs.proxies.slice(0, 2), ["代理", "直连"], `${crossRefLabel} Apple 的 proxies 顺序不应被改变`);
        assert.deepEqual(msWithUs.proxies.slice(0, 2), ["代理", "直连"], `${crossRefLabel} Microsoft 的 proxies 顺序不应被改变`);

        const withoutUs = main({
            proxies: [
                { ...okNode, name: "HK 01", server: "1.1.1.1" },
                { ...okNode, name: "HK 02", server: "1.1.1.2" }
            ]
        });
        const aiNoUs = withoutUs["proxy-groups"].find(g => g.name === "AI");
        assert.equal(aiNoUs["default-selected"], undefined, `${crossRefLabel} 缺少 美国 组时 AI 不应输出悬空的 default-selected`);
        assert.equal(withoutUs["proxy-groups"].find(g => g.name === "Apple")["default-selected"], "直连");
        assert.equal(withoutUs["proxy-groups"].find(g => g.name === "Microsoft")["default-selected"], "直连");
    });

    check(`${label}-shared: tcp-concurrent 默认开启，订阅关闭 IPv6 时不注入 ip-version 且过滤占位死节点`, () => {
        const { main } = loadMain();
        const outDnsV4 = main({
            ipv6: true,
            dns: { ipv6: false },
            proxies: [
                { name: "HK 01", type: "anytls", server: "1.1.1.1", port: 443, password: "p" },
                { name: "HK 02", type: "anytls", server: "1.1.1.2", port: 443, password: "p", "ip-version": "ipv4" },
                { name: "HK 03 [Premium]", type: "anytls", server: "9.9.9.9", port: 1, password: "p" },
                { name: "HK 04 [Dummy]", type: "anytls", server: "127.0.0.1", port: 1, password: "p" }
            ]
        });
        assert.equal(outDnsV4["tcp-concurrent"], true, `${crossRefLabel} tcp-concurrent 默认应为 true`);
        assert.equal(outDnsV4.dns.ipv6, false);
        const byNameDnsV4 = new Map(outDnsV4.proxies.map(p => [p.name, p]));
        assert.equal(byNameDnsV4.get("HK 01")["ip-version"], undefined, `${crossRefLabel} dns.ipv6=false 时不应注入 ip-version`);
        assert.equal(byNameDnsV4.get("HK 02")["ip-version"], "ipv4", `${crossRefLabel} 节点已显式设置的 ip-version 应保留`);
        const staticProxies = outDnsV4["proxy-groups"].find(g => g.name === "静态").proxies;
        const hkProxies = outDnsV4["proxy-groups"].find(g => g.name === "香港").proxies;
        assert.ok(!staticProxies.includes("HK 03 [Premium]") && !staticProxies.includes("HK 04 [Dummy]"), `${crossRefLabel} 占位死节点不应进入静态组`);
        assert.deepEqual(hkProxies, ["HK 01", "HK 02"], `${crossRefLabel} 占位死节点不应进入地区组`);

        const outTopV4 = main({
            ipv6: false,
            proxies: [
                { name: "JP 01", type: "trojan", server: "2.2.2.2", port: 443, password: "p" }
            ]
        });
        assert.equal(outTopV4.proxies[0]["ip-version"], undefined, `${crossRefLabel} 顶层 ipv6=false 时不应注入 ip-version`);
    });

    check(`${label}-shared: hosts 域名别名展开到节点 server 并保留 TLS SNI/servername`, () => {
        const { main } = loadMain();
        const out = main({
            hosts: {
                "alias-a.example": "mid-a.example",
                "mid-a.example": ["real-a.example"],
                "ip-mapped.example": "1.2.3.4"
            },
            proxies: [
                { name: "AnyTLS Explicit", type: "anytls", server: "alias-a.example", port: 443, password: "p", sni: "cdn.example" },
                { name: "Trojan NoSNI", type: "trojan", server: "alias-a.example", port: 443, password: "p" },
                { name: "VLESS TLS", type: "vless", server: "alias-a.example", port: 443, uuid: "u", tls: true },
                { name: "IP Host", type: "trojan", server: "ip-mapped.example", port: 443, password: "p" }
            ]
        });
        const byName = new Map(out.proxies.map(p => [p.name, p]));
        assert.equal(byName.get("AnyTLS Explicit").server, "real-a.example", `${crossRefLabel} 链式域名别名应展开到最终目标域名`);
        assert.equal(byName.get("AnyTLS Explicit").sni, "cdn.example", `${crossRefLabel} 已显式设置的 sni 不应被覆盖`);
        assert.equal(byName.get("Trojan NoSNI").server, "real-a.example");
        assert.equal(byName.get("Trojan NoSNI").sni, "alias-a.example", `${crossRefLabel} 未显式设置 sni 的 trojan 应保留原域名作为 sni`);
        assert.equal(byName.get("VLESS TLS").server, "real-a.example");
        assert.equal(byName.get("VLESS TLS").servername, "alias-a.example", `${crossRefLabel} 未显式设置 servername 的 VLESS TLS 应保留原域名`);
        assert.equal(byName.get("IP Host").server, "ip-mapped.example", `${crossRefLabel} 映射到 IP 的 hosts 不应改写节点 server`);
    });

    check(`${label}-shared: 节点名零宽字符剥离、国内分发规则拆分与节点解析策略边界`, () => {
        const { main } = loadMain();

        const zwHk1 = "H\u200BK 01";
        const zwHk2 = "香\u200B港\uFEFF 02";
        const zwInfo = "剩\u200B余\u2060流量：50GB";
        const outZw = main({
            proxies: [
                { ...okNode, name: zwHk1, server: "1.1.1.1" },
                { ...okNode, name: zwHk2, server: "1.1.1.2", "dialer-proxy": zwHk1 },
                { ...okNode, name: zwInfo, server: "1.1.1.3" }
            ]
        });
        assert.deepEqual(
            outZw["proxy-groups"].find(g => g.name === "香港").proxies,
            [zwHk1, zwHk2],
            `${crossRefLabel} 含零宽字符的香港节点应准确归入 香港 组并保留原名`
        );
        assert.ok(
            !outZw["proxy-groups"].find(g => g.name === "静态").proxies.includes(zwInfo),
            `${crossRefLabel} 含零宽字符的信息节点应被 excludeFilter 过滤`
        );
        assert.equal(
            outZw.proxies.find(p => p.name === zwHk2)["dialer-proxy"],
            zwHk1,
            `${crossRefLabel} 不改写节点名时 dialer-proxy 引用应保持完整`
        );

        const fif = outZw.dns["fake-ip-filter"];
        const appleFakeIdx = fif.indexOf("RULE-SET,apple-domain,fake-ip");
        for (const cnSplit of [
            "RULE-SET,games-download-cn-domain,real-ip",
            "RULE-SET,apple-cn-domain,real-ip",
            "RULE-SET,microsoft-cn-domain,real-ip"
        ]) {
            const idx = fif.indexOf(cnSplit);
            assert.ok(idx !== -1 && idx < appleFakeIdx, `${crossRefLabel} fake-ip-filter ${cnSplit} 须位于 apple-domain,fake-ip 之前`);
        }
        const nsp = outZw.dns["nameserver-policy"];
        for (const key of [
            "rule-set:games-download-cn-domain",
            "rule-set:apple-cn-domain",
            "rule-set:microsoft-cn-domain"
        ]) {
            assert.deepEqual(
                nsp[key],
                ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"],
                `${crossRefLabel} nameserver-policy ${key} 应指向国内 IP-DoH`
            );
        }

        const outPolicy = main({
            hosts: {
                "alias-node.edge.example": "hk2.jichang.example"
            },
            proxies: [
                { ...okNode, name: "HK 01", server: "hk1.jichang.example" },
                { ...okNode, name: "HK 02", server: "alias-node.edge.example" },
                { ...okNode, name: "JP 01", server: "solo.other.example" },
                { ...okNode, name: "Covered 01", server: "special.jichang.example" }
            ],
            dns: {
                nameserver: [
                    "223.5.5.5",
                    "https://dns.jichang.example/dns-query",
                    "https://proxy-dns.example/dns-query#PROXY"
                ],
                "nameserver-policy": {
                    "special.jichang.example": ["10.20.30.40"],
                    "hk2.jichang.example": ["10.20.30.41"],
                    "+.unrelated.example": ["223.5.5.5"]
                }
            }
        });
        assert.deepEqual(
            outPolicy.dns.nameserver,
            ["https://1.1.1.1/dns-query#代理", "https://8.8.8.8/dns-query#代理"],
            `${crossRefLabel} 全局防泄漏 nameserver 应保持锁定`
        );
        assert.deepEqual(
            outPolicy.dns["proxy-server-nameserver"],
            ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]
        );
        assert.deepEqual(outPolicy.dns["proxy-server-nameserver-policy"], {
            "special.jichang.example": ["10.20.30.40"],
            "hk2.jichang.example": ["10.20.30.41"]
        });
        assertScriptCrossReferences(outPolicy, crossRefLabel, extraBuiltins);

        const outFallback = main({
            proxies: [
                { ...okNode, name: "HK 01", server: "hk1.fb.example" },
                { ...okNode, name: "JP 01", server: "jp1.special.example" }
            ],
            dns: {
                nameserver: ["223.5.5.5", "https://priv.fb.example/dns-query"],
                fallback: ["https://1.1.1.1/dns-query"],
                "nameserver-policy": {
                    "+.special.example": ["10.99.0.1"],
                    "+.unrelated.example": ["223.5.5.5"]
                }
            }
        });
        assert.deepEqual(outFallback.dns["proxy-server-nameserver-policy"], {
            "+.special.example": ["10.99.0.1"]
        });
        assertScriptCrossReferences(outFallback, crossRefLabel, extraBuiltins);

        const outNoPolicy = main({
            proxies: [{ ...okNode, name: "HK 01", server: "hk1.pub.example" }],
            dns: {
                nameserver: ["223.5.5.5", "https://custom-dns.example/dns-query"]
            }
        });
        assert.equal(outNoPolicy.dns["proxy-server-nameserver-policy"], undefined);
    });
}
