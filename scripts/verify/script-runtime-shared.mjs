import assert from "node:assert/strict";
import { check } from "./shared.mjs";

export const QURE_COMMIT_SHA = "4ec0bc969be9b0c12356f483a069cf02f9806c23";
export const QURE_ICON_BASE =
    `https://cdn.jsdmirror.com/gh/Koolson/Qure@${QURE_COMMIT_SHA}/IconSet/Color`;

// 双端共享运行时回归测试：强约束 ClashRule.js 与 ConcordRule.js 共用逻辑保持一致
export function runSharedScriptRuntimeChecks({
    label,
    sourceCode,
    loadMain,
    regionGroupType,
    okNode
}) {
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
                    `${label} 组 ${g.name} 图标应锁定 Qure SHA ${QURE_COMMIT_SHA}`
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
                    "1.1.1.2",
                    "9.9.9.10",
                    "94.140.14.140",
                    "100.100.100.100",
                    "https://priv.jichang.com/dns-query"
                ],
                "nameserver-policy": {
                    "+.com": ["119.29.29.29"],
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
                "hk1.jichang.com": ["10.10.10.10"],
                "hk2.jichang.com": ["https://priv.jichang.com/dns-query"]
            },
            `${label}: 宽泛 +.com 与公共/Tailscale DNS 不应覆盖私有节点 DNS 绑定，无关域名不迁入节点解析`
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
            `${label}: 含 #respect-rules=true 的私有 DNS 不应判为直连并绑定节点解析`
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
        assert.equal(hMap.get("Loop Node").server, "loop-a.example", `${label}: hosts 成环时应中止展开不改写 server`);
    });
}
