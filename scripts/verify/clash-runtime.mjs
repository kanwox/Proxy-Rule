import assert from "node:assert/strict";
import vm from "node:vm";
import {
    ADS_MRS_URL,
    MRS_DOMAIN_BASE,
    FLAG_ICON_BASE,
    QURE_ICON_BASE,
    REGION_ORDER,
    REGION_ICON_CODES,
    check,
    clashJs,
    assertNoLegacyThirdPartySources,
    assertSnifferSkipDstAddress,
    assertScriptCrossReferences,
    assertRegionFixtures
} from "./shared.mjs";

import { runSharedScriptRuntimeChecks } from "./script-runtime-shared.mjs";

// clients/Clash/ClashRule.js vm 沙箱运行回归测试
export function loadClashMain(sourceOverride = clashJs) {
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

export function runClashRuntimeChecks() {
check("clash-runtime: 正常订阅、城市识别、本仓 .mrs（tv-domain / ads 86400s）、sniffer、rule 模式 fake-ip 与交叉引用", () => {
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

    assert.equal(out["proxy-groups"][0].name, "代理", "首个策略组应为 代理");
    assert.equal(out["proxy-groups"][1].name, "静态", "静态 应紧跟在 代理 之下");
    const mainGroup = out["proxy-groups"][0];
    const staticGroup = out["proxy-groups"][1];
    assert.deepEqual(mainGroup.proxies, ["香港", "日本", "加拿大", "巴西", "静态", "直连"], "代理组应仅包含地区组 + 静态 + 直连");
    assert.ok(staticGroup.proxies.includes("法罗群岛 01"), "法罗群岛不应被过滤，应进入静态组");
    assert.ok(staticGroup.proxies.includes("Kowloon BGP"), "地区节点应进入静态组");
    assert.ok(!staticGroup.proxies.includes("剩余流量：10GB"), "信息节点应被过滤");
    const aiGroup = out["proxy-groups"].find(g => g.name === "AI");
    const finalGroup = out["proxy-groups"].find(g => g.name === "兜底");
    assert.ok(!aiGroup.proxies.includes("静态"), "业务组不应包含 静态");
    assert.ok(aiGroup.proxies.includes("法罗群岛 01") && aiGroup.proxies.includes("US Priority 02"), "业务组应包含未被活跃地区组收录的节点");
    assert.ok(!aiGroup.proxies.includes("Kowloon BGP") && !aiGroup.proxies.includes("Tokyo 01"), "业务组不应包含已被地区组收录的节点");
    assert.deepEqual(finalGroup.proxies, aiGroup.proxies, "兜底组与业务组成员结构应一致");

    for (const [region, expected] of [
        ["香港", ["Kowloon BGP", "Tsuen Wan 01"]],
        ["巴西", ["Rio 02", "São Paulo 01"]],
        ["加拿大", ["CA Ontario 01", "Montreal 03"]]
    ]) {
        const group = out["proxy-groups"].find(g => g.name === region);
        assert.deepEqual(group.proxies, expected);
        assert.equal(group.hidden, undefined, `Clash 地区组 ${region} 不应隐藏`);
    }
    assert.equal(out["proxy-groups"].find(g => g.name === "直连").hidden, true, "Clash 直连组应保持隐藏");

    assert.equal(out["rule-providers"]["ads-domain"].url, ADS_MRS_URL);
    assert.equal(out["rule-providers"]["ads-domain"].interval, 86400, "Clash ads-domain 更新间隔应为 86400");
    assert.equal(out["rule-providers"]["tv-domain"].url, `${MRS_DOMAIN_BASE}/tv.mrs`, "Clash tv-domain 应指向本仓聚合 tv.mrs");
    assert.ok(out.rules.includes("RULE-SET,tv-domain,TV"), "Clash rules 应包含聚合 RULE-SET,tv-domain,TV");
    assertNoLegacyThirdPartySources(clashJs, "Clash");
    assert.equal(out["rule-providers"]["fakeip-filter"], undefined, "不应包含第三方 wwqgtxx fakeip-filter provider");
    assert.ok(!clashJs.includes("wwqgtxx"), "clients/Clash/ClashRule.js 不应引用 wwqgtxx");
    assert.deepEqual(out.sniffer["skip-domain"], ["Mijia Cloud", "+.push.apple.com"]);
    assertSnifferSkipDstAddress(out.sniffer, "Clash");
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

    // nameserver-policy 中 Portal/LANCache/.home 走 system://，NTP 走 CN_DNS_PLAIN，rules 含 .home
    const nsp = out.dns["nameserver-policy"];
    for (const sysKey of ["rule-set:private-domain", "+.home", "captive.apple.com", "+.msftconnecttest.com", "+.msftncsi.com", "lancache.steamcontent.com"]) {
        assert.deepEqual(nsp[sysKey], ["system://"], `Clash nameserver-policy ${sysKey} 应指向 system://`);
    }
    for (const ntpKey of ["+.ntp.org", "time.windows.com", "time.apple.com", "time.asia.apple.com", "time.android.com", "time.nist.gov", "ntp.aliyun.com", "ntp.tencent.com", "ntp.ntsc.ac.cn"]) {
        assert.deepEqual(nsp[ntpKey], ["223.5.5.5", "119.29.29.29"], `Clash nameserver-policy NTP ${ntpKey} 应走国内明文 IP`);
    }
    assert.ok(out.rules.includes("DOMAIN-SUFFIX,home,DIRECT"), "Clash rules 应包含 DOMAIN-SUFFIX,home,DIRECT");
    assert.equal(out.rules[out.rules.length - 2], "MATCH,兜底", "Clash 倒数第二条规则应为 MATCH,兜底");
    assert.equal(out.rules[out.rules.length - 1], "NETWORK,UDP,REJECT", "Clash 末条规则应为 NETWORK,UDP,REJECT 以封堵非 UDP 节点回退直连");

    assert.equal(out.proxies.find(p => p.name === "Kowloon BGP")["client-fingerprint"], "chrome");
    assert.equal(out.proxies.find(p => p.name === "法罗群岛 01")["client-fingerprint"], undefined);

    assertScriptCrossReferences(out, "Clash");
});

check("clash-runtime: anytls 指纹、大写 proxy.type 归一、虚拟出站排除、空 reality-opts 与严格 DNS 域名清洗", () => {
    const patchedInherit = clashJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const { main } = loadClashMain(patchedInherit);
    const out = main({
        proxies: [
            { name: "AnyTLS 01", type: "AnyTLS", server: "1.1.1.1", port: 443, password: "p" },
            { name: "Trojan Upper", type: "TROJAN", server: "1.1.1.9", port: 443, password: "p" },
            { name: "VLESS Empty Reality", type: "VLESS", server: "1.1.1.2", port: 80, uuid: "u", "reality-opts": {} },
            { name: "VLESS Real Reality", type: "vless", server: "1.1.1.3", port: 443, uuid: "u", "reality-opts": { "public-key": "abc" } },
            { name: "MyDirect", type: "Direct" },
            { name: "MyReject", type: "REJECT" },
            { name: "MyDns", type: "DNS" },
            { name: "MyRematch", type: "ReMatch" }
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
    assert.equal(byName.get("AnyTLS 01").type, "anytls", "大写 proxy.type 应统一小写化");
    assert.equal(byName.get("AnyTLS 01")["client-fingerprint"], "chrome", "anytls 应补全 chrome 指纹");
    assert.equal(byName.get("AnyTLS 01")["ip-version"], "dual");
    assert.equal(byName.get("Trojan Upper")["client-fingerprint"], "chrome", "大写 TROJAN 应补全 chrome 指纹");
    assert.equal(byName.get("VLESS Empty Reality")["client-fingerprint"], undefined, "空 reality-opts 且无 tls 不应加指纹");
    assert.equal(byName.get("VLESS Real Reality")["client-fingerprint"], "chrome", "非空 reality public-key 应补全 chrome 指纹");
    assert.equal(byName.get("MyDirect")["ip-version"], undefined, "direct 不应注入 ip-version");
    assert.equal(byName.get("MyReject")["ip-version"], undefined, "reject 不应注入 ip-version");
    assert.equal(byName.get("MyDns")["ip-version"], undefined, "dns 不应注入 ip-version");
    assert.equal(byName.get("MyRematch")["ip-version"], undefined, "rematch 虚拟出站不应注入 ip-version");
    assert.ok(!out["proxy-groups"].find(g => g.name === "静态").proxies.includes("MyRematch"), "rematch 不应进入静态节点池");
    assert.ok(!out["proxy-groups"].find(g => g.name === "静态").proxies.includes("MyDirect"), "大写 Direct 虚拟出站不应进入静态节点池");

    // 订阅合法条目置于 apple-domain,fake-ip 之前，非法非域名规则与非法 DomainTrie 均被清洗
    const fif = out.dns["fake-ip-filter"];
    const validSubIdx = fif.indexOf("DOMAIN-SUFFIX,valid.sub.example,real-ip");
    assert.ok(validSubIdx !== -1 && validSubIdx < fif.indexOf("RULE-SET,apple-domain,fake-ip"), "合法订阅 fake-ip-filter 应位于 apple-domain,fake-ip 之前");
    assert.ok(!fif.some(r => r.includes("1.2.3.4/32") || r.includes("a..bad.example") || r.includes("bad.trail.")), "Clash fake-ip-filter 应拒绝非域名规则与非法域名模式");
    assert.deepEqual(out.dns["nameserver-policy"]["ok.example.com"], ["223.5.5.5"], "合法 nameserver-policy 域名键应保留");
    for (const bad of ["time*.com", "*a.com", "+", "+.", "a.com.", "a..com", "a.+.com"]) {
        assert.equal(out.dns["nameserver-policy"][bad], undefined, `非法 nameserver-policy 键应清洗: ${bad}`);
    }
});

check("clash-runtime: 入站与 sub-rules 清洗、geo-auto-update 与扩展指纹规范化补全", () => {
    const { main } = loadClashMain();
    const out = main({
        "geo-auto-update": true,
        "sub-rules": { inner: ["MATCH,DIRECT"] },
        proxies: [
            { name: "香港", type: "ss", server: "1.1.1.1", port: 443 },
            { name: "FPOld", type: "trojan", server: "1.1.1.2", port: 443, password: "p", "client-fingerprint": "chrome_psk" },
            { name: "FP120", type: "trojan", server: "1.1.1.3", port: 443, password: "p", "client-fingerprint": "chrome120" },
            { name: "SnellPlain", type: "snell", server: "1.1.1.4", port: 443, psk: "p", version: 4 },
            { name: "SnellST", type: "snell", server: "1.1.1.5", port: 443, psk: "p", version: 6, "obfs-opts": { mode: "shadow-tls", host: "a.test", password: "s", version: 3 } },
            { name: "XhttpDS", type: "vless", server: "1.1.1.6", port: 80, uuid: "u", network: "xhttp", "xhttp-opts": { "download-settings": { tls: true, "client-fingerprint": "randomized" } } },
            { name: "XhttpDSTls", type: "vless", server: "1.1.1.7", port: 80, uuid: "u", network: "xhttp", "xhttp-opts": { "download-settings": { tls: true } } }
        ],
        listeners: [
            { name: "l1", type: "mixed", port: 7891, rule: "inner", proxy: "香港" },
            { name: "l2", type: "socks", port: 7892, proxy: "GoneGroup" },
            { name: "l3", type: "http", port: 7893, proxy: "代理" }
        ],
        tunnels: [
            "tcp,127.0.0.1:6553,1.1.1.1:53,香港",
            "udp,127.0.0.1:6554,1.1.1.1:53,GoneGroup",
            { network: ["tcp"], address: "127.0.0.1:6555", target: "1.1.1.1:53", proxy: "香港" },
            { network: ["udp"], address: "127.0.0.1:6556", target: "1.1.1.1:53", proxy: "GoneGroup" }
        ]
    });

    assert.equal(out["geo-auto-update"], false, "应显式关闭冗余的 geo-auto-update");
    assert.equal(out["sub-rules"], undefined, "sub-rules 应被删除");
    assert.equal(out.listeners[0].rule, undefined, "悬空 listener.rule 应被删除");
    assert.equal(out.listeners[0].proxy, "节点·香港", "listener.proxy 应同步改名映射");
    assert.equal(out.listeners[1].proxy, undefined, "悬空 listener.proxy 应被删除");
    assert.equal(out.listeners[2].proxy, "代理", "合法策略组引用应保留");
    assert.equal(out.tunnels[0], "tcp,127.0.0.1:6553,1.1.1.1:53,节点·香港", "字符串 tunnel 改名引用应同步");
    assert.equal(out.tunnels[1], "udp,127.0.0.1:6554,1.1.1.1:53", "字符串 tunnel 悬空 proxy 应剥离");
    assert.equal(out.tunnels[2].proxy, "节点·香港", "对象 tunnel 改名引用应同步");
    assert.equal(out.tunnels[3].proxy, undefined, "对象 tunnel 悬空 proxy 应删除");

    const byName = new Map(out.proxies.map(p => [p.name, p]));
    assert.equal(byName.get("FPOld")["client-fingerprint"], "chrome");
    assert.equal(byName.get("FP120")["client-fingerprint"], "chrome120");
    assert.equal(byName.get("SnellPlain")["client-fingerprint"], undefined, "无 TLS 混淆的 snell 不应加指纹");
    assert.equal(byName.get("SnellST")["client-fingerprint"], "chrome", "shadow-tls snell 应补全 chrome 指纹");
    assert.equal(byName.get("XhttpDS")["xhttp-opts"]["download-settings"]["client-fingerprint"], "random");
    assert.equal(byName.get("XhttpDSTls")["xhttp-opts"]["download-settings"]["client-fingerprint"], "chrome", "非 TLS 上行 + TLS download-settings 应补全 chrome 指纹");
});

check("clash-runtime: 默认锁定海外 DoH、INHERIT_SUB_DNS 裸标志归一化与 carriedRuleProviders 清洗", () => {
    const { main } = loadClashMain();

    // 默认 INHERIT_SUB_DNS = false 锁定脚本内置海外代理 DoH，proxy-server-nameserver 默认 CN_DNS_DOH
    const outLocked = main({
        proxies: [{ name: "香港 01", type: "ss", server: "1.1.1.2", port: 443 }],
        dns: {
            nameserver: ["https://sub-leak.example/dns-query"]
        }
    });
    assert.deepEqual(
        outLocked.dns.nameserver,
        ["https://1.1.1.1/dns-query#代理", "https://8.8.8.8/dns-query#代理"],
        "默认 INHERIT_SUB_DNS=false 应锁定内置海外代理 DoH"
    );
    assert.deepEqual(
        outLocked.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"],
        "默认 proxy-server-nameserver 应为国内 IP-DoH"
    );

    // 开启 INHERIT_SUB_DNS = true 时测试订阅继承、裸标志归一化、改名映射优先与 carriedRuleProviders proxy 清洗
    const patchedInherit = clashJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    assert.notEqual(patchedInherit, clashJs, "clients/Clash/ClashRule.js 应包含 INHERIT_SUB_DNS 常量");
    const { main: mainInherit } = loadClashMain(patchedInherit);

    const out1 = mainInherit({
        proxies: [
            { name: "日本", type: "ss", server: "1.1.1.1", port: 443 },
            { name: "香港 01", type: "ss", server: "1.1.1.2", port: 443 },
            { name: "MyDirect", type: "direct" }
        ],
        "rule-providers": {
            "sub-nodes": { type: "http", behavior: "domain", url: "https://example.com/nodes.yaml", path: "./sub.yaml", proxy: "日本" },
            "sub-bad-proxy": { type: "http", behavior: "domain", url: "https://example.com/bad.yaml", path: "./bad.yaml", proxy: "RULES" },
            "sub-dangling-proxy": { type: "http", behavior: "domain", url: "https://example.com/d.yaml", path: "./d.yaml", proxy: "NoSuchGroup" }
        },
        dns: {
            nameserver: [
                "https://1.1.1.1/dns-query#h3&disable-ipv6&disable-qtype-65",
                "https://8.8.8.8/dns-query#%E9%A6%99%E6%B8%AF%2001",
                "https://9.9.9.9/dns-query#" + "日本",
                "https://1.0.0.1/dns-query#MyDirect",
                "https://4.2.2.1/dns-query#respect-rules"
            ],
            "proxy-server-nameserver": [
                "https://223.5.5.5/dns-query#h3&代理&respect-rules"
            ],
            "nameserver-policy": {
                "geosite:cn,private": ["223.5.5.5"],
                "rule-set:unknown,+.ok.example.com,*": ["223.5.5.5"]
            },
            "proxy-server-nameserver-policy": {
                "rule-set:sub-nodes,sub-bad-proxy,sub-dangling-proxy,+.node.example.com,geosite:cn": ["223.5.5.5#h3&代理"]
            }
        }
    });

    assert.ok(
        out1.dns.nameserver.includes("https://1.1.1.1/dns-query#h3=true&disable-ipv6=true&disable-qtype-65=true"),
        "裸 # 布尔标志应归一化为 =true"
    );
    assert.ok(out1.dns.nameserver.includes("https://8.8.8.8/dns-query#%E9%A6%99%E6%B8%AF%2001"), "百分号编码合法节点名应保留");
    assert.ok(
        out1.dns.nameserver.some(s => s.startsWith("https://9.9.9.9/dns-query#") && decodeURIComponent(s.split("#")[1]) === "节点·日本"),
        "proxyRenames 优先：指向被改名节点的引用应改写为 节点·日本"
    );
    assert.ok(out1.dns.nameserver.includes("https://1.0.0.1/dns-query#MyDirect"), "type: direct 节点引用应保留");
    assert.ok(out1.dns.nameserver.includes("https://4.2.2.1/dns-query#RULES"), "#respect-rules 应归一化为 #RULES");
    assert.deepEqual(
        out1.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query#h3=true"],
        "stripProxyRefs 应将 #h3 归一化为 #h3=true 并剔除代理与 respect-rules"
    );

    assert.equal(out1.dns["nameserver-policy"]["geosite:cn,private"], undefined, "geosite 逗号段应整段丢弃");
    assert.deepEqual(out1.dns["nameserver-policy"]["+.ok.example.com"], ["223.5.5.5"], "混合段仅保留安全域名");
    assert.deepEqual(out1.dns["proxy-server-nameserver-policy"]["+.node.example.com"], ["223.5.5.5#h3=true"]);
    assert.deepEqual(out1.dns["proxy-server-nameserver-policy"]["rule-set:sub-nodes,sub-bad-proxy,sub-dangling-proxy"], ["223.5.5.5#h3=true"]);
    assert.equal(out1["rule-providers"]["sub-nodes"].proxy, "节点·日本", "carriedRuleProviders.proxy 应同步 proxyRenames");
    assert.equal(out1["rule-providers"]["sub-bad-proxy"].proxy, undefined, "非出站内建名 RULES 应从 provider.proxy 清除");
    assert.equal(out1["rule-providers"]["sub-dangling-proxy"].proxy, undefined, "悬空 provider.proxy 应清除");

    // 唯一搬运的 provider 为 type: file 被丢弃后，空的 proxy-server-nameserver-policy 应被删除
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

check("clash-runtime: 全节点被过滤时 代理 填充 REJECT 占位且无空 proxies", () => {
    const { main, warnings } = loadClashMain();
    const out = main({
        proxies: [
            { name: "剩余流量：10GB", type: "ss", server: "1.1.1.1", port: 443 },
            { name: "到期时间：2026-12-31", type: "ss", server: "1.1.1.2", port: 443 }
        ]
    });
    const mainGroup = out["proxy-groups"].find(g => g.name === "代理");
    assert.deepEqual(mainGroup.proxies, ["REJECT", "直连"]);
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
    assert.equal(out2.dns.ipv6, false, "ipv6:false 时不应保留 dns.ipv6:true");
    assert.equal(out2.dns["fake-ip-range6"], undefined, "ipv6:false 时不应输出 fake-ip-range6");

    const out3 = main(Object.assign(JSON.parse(JSON.stringify(base)), { ipv6: true, "rule-providers": null }));
    assert.equal(out3.ipv6, true, "订阅显式开启应被尊重，非对象 rule-providers 不应抛错");
});

check("clash-runtime: dialer-proxy（改名映射/间接自环/ntp.dialer-proxy/非出站名）与成环校正", () => {
    const { main } = loadClashMain();
    const out = main({
        ntp: { enable: true, server: "time.apple.com", "dialer-proxy": "香港" },
        proxies: [
            { name: "A", type: "ss", server: "1.1.1.1", port: 443, "dialer-proxy": "B" },
            { name: "B", type: "ss", server: "1.1.1.2", port: 443, "dialer-proxy": "A" },
            { name: "D", type: "ss", server: "1.1.1.3", port: 443, "dialer-proxy": "Gone" },
            { name: "E", type: "ss", server: "1.1.1.4", port: 443, "dialer-proxy": "A" },
            { name: "G", type: "ss", server: "1.1.1.5", port: 443, "dialer-proxy": "代理" },
            { name: "SelfStatic", type: "ss", server: "1.1.1.8", port: 443, "dialer-proxy": "静态" },
            { name: "NonOutRules", type: "ss", server: "1.1.1.9", port: 443, "dialer-proxy": "RULES" },
            { name: "NonOutReject", type: "ss", server: "1.1.1.10", port: 443, "dialer-proxy": "REJECT-DROP" },
            { name: "NonOutPass", type: "ss", server: "1.1.1.11", port: 443, "dialer-proxy": "PASS" },
            { name: "OkDirect", type: "ss", server: "1.1.1.12", port: 443, "dialer-proxy": "DIRECT" },
            { name: "香港", type: "ss", server: "1.1.1.6", port: 443 },
            { name: "HK 02", type: "ss", server: "1.1.1.13", port: 443, "dialer-proxy": "香港" },
            { name: "HK 03", type: "ss", server: "1.1.1.14", port: 443, "dialer-proxy": "代理" },
            { name: "Tokyo 01", type: "ss", server: "1.1.1.17", port: 443 },
            { name: "Osaka 02", type: "ss", server: "1.1.1.18", port: 443 },
            { name: "US 01", type: "ss", server: "1.1.1.15", port: 443, "dialer-proxy": "AI" },
            { name: "US 02", type: "ss", server: "1.1.1.16", port: 443, "dialer-proxy": "日本" },
            { name: "Z", type: "ss", server: "1.1.1.7", port: 443, "dialer-proxy": "香港" }
        ]
    });
    const byName = new Map(out.proxies.map(proxy => [proxy.name, proxy]));

    assert.equal(out.ntp["dialer-proxy"], "节点·香港", "ntp.dialer-proxy 应同步 proxyRenames 重写");
    assert.equal(byName.get("A")["dialer-proxy"], undefined, "A↔B 环应断开");
    assert.equal(byName.get("B")["dialer-proxy"], undefined, "A↔B 环应断开");
    assert.equal(byName.get("D")["dialer-proxy"], undefined, "悬空引用应删除");
    assert.equal(byName.get("E")["dialer-proxy"], "A", "有效引用应保留");
    assert.equal(byName.get("G")["dialer-proxy"], "代理", "G 不在 代理 默认路径（香港）中，不成环应保留");
    assert.equal(byName.get("HK 03")["dialer-proxy"], undefined, "HK 03 -> 代理 -> 香港 -> HK 03 间接自环应断开");
    assert.equal(byName.get("US 01")["dialer-proxy"], undefined, "US 01 -> AI (default-selected: 美国) -> US 01 成环应断开");
    assert.equal(byName.get("US 02")["dialer-proxy"], "日本", "跨地区 US 02 -> 日本 不成环应保留");
    assert.equal(byName.get("SelfStatic")["dialer-proxy"], undefined, "SelfStatic -> 静态 -> SelfStatic 直接自环应断开");
    assert.equal(byName.get("NonOutRules")["dialer-proxy"], undefined, "非出站内建名 RULES 应剔除");
    assert.equal(byName.get("NonOutReject")["dialer-proxy"], undefined, "非出站内建名 REJECT-DROP 应剔除");
    assert.equal(byName.get("NonOutPass")["dialer-proxy"], undefined, "非出站内建名 PASS 应剔除");
    assert.equal(byName.get("OkDirect")["dialer-proxy"], "DIRECT", "合法出站内建名 DIRECT 应保留");
    assert.equal(byName.get("Z")["dialer-proxy"], "节点·香港", "存在 香港 地区组时仍应优先按 proxyRenames 重写为 节点·香港");
    assert.equal(byName.get("HK 02")["dialer-proxy"], "节点·香港", "HK 02 引用被改名节点 香港 时应指向 节点·香港");
    assert.ok(byName.has("节点·香港"), "与保留名冲突的节点应改名");

    const outNtpBad = main({
        ntp: { enable: true, "dialer-proxy": "GoneGroup" },
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }]
    });
    assert.equal(outNtpBad.ntp["dialer-proxy"], undefined, "悬空 ntp.dialer-proxy 应清理");
});

check("clash-runtime: ss TLS 插件顶层指纹、PREFER_H3 与 name-cert-verify", () => {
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
    assert.equal(byName.get("SS-ST")["client-fingerprint"], "chrome", "ss shadow-tls 应写入顶层 client-fingerprint: chrome");
    assert.equal(byName.get("SS-ST")["plugin-opts"]["client-fingerprint"], undefined, "ss shadow-tls 不应写入无效的 plugin-opts.client-fingerprint");
    assert.equal(byName.get("SS-ST-Keep")["client-fingerprint"], "safari", "ss 已有顶层指纹不应被覆盖");
    assert.equal(byName.get("SS-JLS")["client-fingerprint"], "chrome", "ss jls 顶层废弃 chrome_psk 应规范化为 chrome");
    assert.equal(byName.get("SS-Restls")["client-fingerprint"], "random", "ss restls 顶层 randomized 应规范化为 random");

    const patchedH3 = clashJs
        .replace(/const PREFER_H3 = false;/, "const PREFER_H3 = true;")
        .replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const outH3 = loadClashMain(patchedH3).main({
        proxies: [{ name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 }],
        dns: { nameserver: ["https://8.8.8.8/dns-query#name-cert-verify&h3"] }
    });
    assert.equal(outH3.dns["prefer-h3"], true, "PREFER_H3=true 应输出 dns.prefer-h3: true");
    assert.ok(!outH3.dns.nameserver.some(s => s.includes("name-cert-verify=true")), "字符串键 name-cert-verify 不应被误归一化为 =true");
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

check("clash-runtime: 23 地区扩展城市、circle/128 与 Qure 图标及边界匹配", () => {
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
    const regionGroups = out["proxy-groups"].filter(g => g.type === "url-test");
    const byRegion = new Map(regionGroups.map(g => [g.name, g.proxies]));
    assert.equal(byRegion.size, 23, "23 个地区应全部建组");
    assert.deepEqual(regionGroups.map(g => g.name), REGION_ORDER, "Clash 23 个地区组顺序应与规范一致");
    assert.deepEqual(byRegion.get("印度尼西亚"), ["Surabaya 01", "印度尼西亚 01"]);
    assert.deepEqual(byRegion.get("印度"), ["New Delhi 01"]);
    assert.deepEqual(byRegion.get("韩国"), ["Seoul 01"]);
    assert.deepEqual(byRegion.get("马来西亚"), ["Kuala Lumpur 01"]);
    assert.deepEqual(byRegion.get("巴西"), ["São Paulo 01"]);
    assert.ok(!clashJs.includes("circle-flags"), "clients/Clash/ClashRule.js 不应引用 circle-flags");
    for (const g of out["proxy-groups"]) {
        if (g.type === "url-test") {
            assert.equal(
                g.icon,
                `${FLAG_ICON_BASE}/${REGION_ICON_CODES[g.name]}.png`,
                `Clash 地区组 ${g.name} 图标未使用 circle/128 PNG`
            );
        } else {
            assert.ok(
                g.icon.startsWith(`${QURE_ICON_BASE}/`) &&
                    g.icon.endsWith(".png"),
                `Clash 非地区组 ${g.name} 应使用锁定 SHA 的 Qure PNG 图标`
            );
        }
    }

    assertRegionFixtures(main, "Clash", "url-test");
});

check("clash-runtime: DNS 自指监听展开、5 段隔离序、非法 #target 与直连策略迁移净化", () => {
    const { main } = loadClashMain();
    const patchedInherit = clashJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const { main: mainInherit } = loadClashMain(patchedInherit);
    const okNode = { name: "HK 01", type: "ss", server: "1.1.1.1", port: 443 };

    // 1) 自指源 dns.listen（如 127.0.0.1:7874）：展开为源直连 nameserver
    const outSelfDirect = main({
        proxies: [okNode],
        dns: {
            listen: "127.0.0.1:7874",
            "proxy-server-nameserver": ["udp://127.0.0.1:7874"],
            nameserver: [
                "https://doh-a.example:44443/dns-query/token",
                "https://doh-b.example:443/dns-query/token"
            ]
        }
    });
    assert.deepEqual(
        outSelfDirect.dns["proxy-server-nameserver"],
        [
            "https://doh-a.example:44443/dns-query/token",
            "https://doh-b.example:443/dns-query/token"
        ]
    );
    assertScriptCrossReferences(outSelfDirect, "Clash");

    // 2) 通配监听 0.0.0.0:53 + 127.0.0.1：仅展开原本直连项，并低优先合并命中节点域名的直连 subPolicy
    const outSelfMixed = main({
        proxies: [{ name: "HK 01", type: "ss", server: "hk.node.example", port: 443 }],
        dns: {
            listen: "0.0.0.0:53",
            "proxy-server-nameserver": ["127.0.0.1"],
            nameserver: [
                "https://223.5.5.5/dns-query",
                "https://1.1.1.1/dns-query#代理",
                "rcode://name_error"
            ],
            "nameserver-policy": {
                "+.node.example": ["223.5.5.5"],
                "+.ad.example": ["rcode://name_error"],
                "+.overseas.example": ["https://8.8.8.8/dns-query#代理"]
            }
        }
    });
    assert.deepEqual(outSelfMixed.dns["proxy-server-nameserver"], ["https://223.5.5.5/dns-query"]);
    assert.deepEqual(outSelfMixed.dns["proxy-server-nameserver-policy"], {
        "+.node.example": ["223.5.5.5"]
    });
    assertScriptCrossReferences(outSelfMixed, "Clash");

    // 3) 自指但源 nameserver 全走代理 / 存在 fallback 时，安全回退 CN_DNS_DOH
    const outSelfProxyOnly = main({
        proxies: [okNode],
        dns: {
            listen: "[::]:53",
            "proxy-server-nameserver": ["tcp://[::1]:53"],
            nameserver: ["https://1.1.1.1/dns-query#OldGroup"]
        }
    });
    assert.deepEqual(
        outSelfProxyOnly.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]
    );

    const outSelfFallback = main({
        proxies: [okNode],
        dns: {
            listen: "127.0.0.1:7874",
            "proxy-server-nameserver": ["udp://127.0.0.1:7874"],
            nameserver: ["223.5.5.5"],
            fallback: ["https://1.1.1.1/dns-query"]
        }
    });
    assert.deepEqual(
        outSelfFallback.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]
    );

    // 4) 指向最终 127.0.0.1:1053 的自指拦截；本机其他端口（如 5335）不误杀
    const outLoop1053 = mainInherit({
        proxies: [okNode],
        dns: {
            listen: "127.0.0.1:7874",
            "proxy-server-nameserver": ["udp://127.0.0.1:1053", "localhost:1053"],
            nameserver: ["udp://127.0.0.1:1053", "udp://127.0.0.1:7874", "https://9.9.9.9/dns-query#代理"],
            "nameserver-policy": {
                "dead.example": ["127.0.0.1:1053"],
                "alive.example": ["127.0.0.1:5335"]
            }
        }
    });
    assert.deepEqual(
        outLoop1053.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]
    );
    assert.deepEqual(outLoop1053.dns.nameserver, ["https://9.9.9.9/dns-query#代理"]);
    assert.equal(outLoop1053.dns["nameserver-policy"]["dead.example"], undefined);
    assert.deepEqual(outLoop1053.dns["nameserver-policy"]["alive.example"], ["127.0.0.1:5335"]);
    assertScriptCrossReferences(outLoop1053, "Clash");

    const outLocalExternal = main({
        proxies: [okNode],
        dns: {
            listen: "127.0.0.1:7874",
            "proxy-server-nameserver": ["udp://127.0.0.1:5335"]
        }
    });
    assert.deepEqual(outLocalExternal.dns["proxy-server-nameserver"], ["udp://127.0.0.1:5335"]);
    assertScriptCrossReferences(outLocalExternal, "Clash");

    // 5) nameserver-policy 5 段隔离序 + 未设 subPSN 时仅迁移命中节点域名的直连非 rcode:// 策略
    const outPolicyOrder = main({
        proxies: [{ name: "HK 01", type: "ss", server: "hk.direct.sub", port: 443 }],
        dns: {
            "nameserver-policy": {
                "+.cn": ["223.5.5.5"],
                "+.com": ["119.29.29.29"],
                "captive.apple.com": ["8.8.8.8"],
                "Captive.Apple.Com": ["8.8.4.4"],
                "captive.apple.com,custom.example": ["1.1.1.1"],
                "0.pool.ntp.org": ["8.8.8.8"],
                "+.ad.sub": ["rcode://name_error"],
                "+.overseas.sub": ["https://1.1.1.1/dns-query#GoneGroup"],
                "+.direct.sub": ["https://223.5.5.5/dns-query"]
            }
        }
    });
    assert.deepEqual(outPolicyOrder.dns["nameserver-policy"]["captive.apple.com"], ["system://"]);
    assert.equal(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.ad.sub"], undefined);
    assert.equal(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.overseas.sub"], undefined);
    assert.equal(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.com"], undefined, "宽泛 +.com 不应迁入节点解析策略");
    assert.deepEqual(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.direct.sub"], ["https://223.5.5.5/dns-query"]);
    assertScriptCrossReferences(outPolicyOrder, "Clash");

    // 6) DNS #target 校验：Clash 保留 #GLOBAL 与 #DIRECT，拒绝 #PASS / #REJECT-DROP（改写为 #RULES）
    const outTargets = mainInherit({
        proxies: [okNode],
        dns: {
            nameserver: [
                "https://1.1.1.1/dns-query#GLOBAL",
                "https://8.8.8.8/dns-query#PASS",
                "https://9.9.9.9/dns-query#REJECT-DROP",
                "https://1.0.0.1/dns-query#DIRECT"
            ]
        }
    });
    assert.deepEqual(
        outTargets.dns.nameserver,
        [
            "https://1.1.1.1/dns-query#GLOBAL",
            "https://8.8.8.8/dns-query#RULES",
            "https://9.9.9.9/dns-query#RULES",
            "https://1.0.0.1/dns-query#DIRECT"
        ]
    );
    assert.deepEqual(
        outTargets.dns["proxy-server-nameserver"],
        ["https://1.0.0.1/dns-query"],
        "INHERIT_SUB_DNS=true 且未设 subPSN 时仅继承原本直连的 #DIRECT 条目，不把 #GLOBAL 剥离为直连"
    );
    assertScriptCrossReferences(outTargets, "Clash");
});

check("clash-runtime: TUN route-address-set 清洗、DNS disable-reuse 与 overlay 上游同步改名", () => {
    const patchedInherit = clashJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const { main: mainInherit } = loadClashMain(patchedInherit);

    const out = mainInherit({
        proxies: [
            { name: "日本", type: "tailscale", "auth-key": "k" },
            { name: "香港 01", type: "ss", server: "1.1.1.1", port: 443 }
        ],
        "rule-providers": {
            "cn-ip": { type: "http", behavior: "ipcidr", url: "https://example.com/sub-cn.mrs", path: "./cn.mrs" },
            "sub-extra": { type: "http", behavior: "ipcidr", url: "https://example.com/extra.mrs", path: "./extra.mrs" }
        },
        tun: {
            enable: true,
            "route-address-set": ["cn-ip", "private-ip", "sub-extra", "gone-set"],
            "route-exclude-address-set": ["gone-only"]
        },
        listeners: [
            {
                name: "tun-in",
                type: "TUN",
                "route-address-set": ["cn-ip", "gone-a"],
                "route-exclude-address-set": ["private-ip", "gone-b"]
            },
            {
                name: "tun-empty",
                type: "tun",
                "route-address-set": ["gone-c"]
            }
        ],
        dns: {
            "respect-rules": true,
            nameserver: [
                "tls://8.8.8.8#disable-reuse",
                "ts://日本",
                "tailscale://%E6%97%A5%E6%9C%AC#disable-ipv6",
                "et://日本",
                "easytier://日本#disable-reuse"
            ],
            "proxy-server-nameserver": [
                "tls://223.5.5.5#disable-reuse&代理"
            ],
            "proxy-server-nameserver-policy": {
                "rule-set:cn-ip,sub-extra": ["223.5.5.5"]
            },
            "fake-ip-filter-mode": "rule",
            "fake-ip-filter": [
                "DOMAIN-REGEX,^foo\\.example$,real-ip",
                "DOMAIN,ok.regex.example,real-ip"
            ]
        }
    });

    assert.deepEqual(
        out.tun["route-address-set"],
        ["sub-cn-ip", "private-ip", "sub-extra"],
        "params.tun.route-address-set 应按 renamedRS 重写并剔除悬空项"
    );
    assert.equal(out.tun["route-exclude-address-set"], undefined, "清空后的 route-exclude-address-set 应删除");
    assert.deepEqual(out.listeners[0]["route-address-set"], ["sub-cn-ip"]);
    assert.deepEqual(out.listeners[0]["route-exclude-address-set"], ["private-ip"]);
    assert.equal(out.listeners[1]["route-address-set"], undefined, "tun listener 清空后的 route-address-set 应删除");

    assert.ok(
        out.dns.nameserver.includes("tls://8.8.8.8#RULES&disable-reuse=true"),
        "#disable-reuse 应归一化为 disable-reuse=true"
    );
    assert.ok(
        out.dns.nameserver.includes("ts://节点·日本"),
        "ts:// 应按 proxyRenames 同步更新 host 且不追加 #RULES"
    );
    assert.ok(
        out.dns.nameserver.includes(
            "tailscale://" + encodeURIComponent("节点·日本") + "#disable-ipv6=true"
        ),
        "百分号编码的 tailscale:// 应保持编码并同步改名且不追加 #RULES"
    );
    assert.ok(
        out.dns.nameserver.includes("et://节点·日本"),
        "et:// 应按 proxyRenames 同步更新 host 且不追加 #RULES"
    );
    assert.ok(
        out.dns.nameserver.includes("easytier://节点·日本#disable-reuse=true"),
        "easytier:// 应同步改名并保留归一化参数且不追加 #RULES"
    );
    assert.deepEqual(
        out.dns["proxy-server-nameserver"],
        ["tls://223.5.5.5#disable-reuse=true"],
        "proxy-server-nameserver 应将 #disable-reuse 归一化为 =true"
    );

    // ts/tailscale/et/easytier 不得被 isOriginallyDirectDns 迁入 proxy-server-nameserver
    const outNoPsn = mainInherit({
        proxies: [{ name: "日本", type: "tailscale", "auth-key": "k" }],
        dns: {
            nameserver: [
                "ts://日本",
                "tailscale://日本",
                "et://日本",
                "easytier://日本",
                "https://223.5.5.5/dns-query"
            ]
        }
    });
    assert.deepEqual(
        outNoPsn.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query"],
        "ts/tailscale/et/easytier 不应迁入 proxy-server-nameserver"
    );

    assert.ok(
        !out.dns["fake-ip-filter"].some(r => r.startsWith("DOMAIN-REGEX,")),
        "rule 模式 fake-ip-filter 应防御性丢弃 DOMAIN-REGEX"
    );
    assert.ok(out.dns["fake-ip-filter"].includes("DOMAIN,ok.regex.example,real-ip"));
    assertScriptCrossReferences(out, "Clash");
});

check("clash-runtime: 指纹补全扩展、hosts 展开边界与 wireguard/download-settings 域名收集", () => {
    const { main } = loadClashMain();
    const out = main({
        hosts: {
            "alias.example": "real.example",
            "wg-peer.example": "wg-real.example",
            "dl-alias.example": "dl-real.example"
        },
        proxies: [
            { name: "SocksTLS", type: "socks5", server: "alias.example", port: 443, tls: true },
            { name: "SocksPlain", type: "socks5", server: "alias.example", port: 1080 },
            { name: "TTNode", type: "trusttunnel", server: "alias.example", port: 443 },
            { name: "NaiveNode", type: "naive", server: "alias.example", port: 443 },
            { name: "JuicityNode", type: "juicity", server: "alias.example", port: 443 },
            { name: "GostTLSWS", type: "gost-relay", server: "alias.example", port: 443, tls: true, ws: true },
            { name: "GostPlain", type: "gost-relay", server: "alias.example", port: 80 },
            { name: "VlessXhttpTls", type: "vless", server: "alias.example", port: 443, uuid: "u", tls: true, network: "xhttp" },
            { name: "VlessXhttpExplicitSNI", type: "vless", server: "alias.example", port: 443, uuid: "u", tls: true, servername: "cdn.example", network: "xhttp" },
            { name: "VlessXhttpPlain", type: "vless", server: "alias.example", port: 80, uuid: "u", network: "xhttp" },
            { name: "VlessGrpcPlain", type: "vless", server: "alias.example", port: 80, uuid: "u", network: "grpc" },
            { name: "VmessGrpcPlain", type: "vmess", server: "alias.example", port: 80, uuid: "u", network: "grpc" },
            { name: "VmessH2", type: "vmess", server: "alias.example", port: 443, uuid: "u", tls: true, network: "h2" },
            { name: "VmessH2Keep", type: "vmess", server: "alias.example", port: 443, uuid: "u", tls: true, network: "h2", "h2-opts": { host: ["keep.example"] } },
            { name: "VmessDS", type: "vmess", server: "1.1.1.1", port: 80, uuid: "u", "xhttp-opts": { "download-settings": { tls: true } } },
            { name: "SSGost", type: "ss", server: "alias.example", port: 443, cipher: "aes-128-gcm", password: "p", plugin: "gost-plugin", "plugin-opts": {} },
            {
                name: "WGNode",
                type: "wireguard",
                ip: "10.0.0.2",
                "private-key": "k",
                peers: [{ server: "wg-peer.example", port: 51820, "public-key": "pk" }]
            },
            {
                name: "VlessXhttpDS",
                type: "vless",
                server: "alias.example",
                port: 443,
                uuid: "u",
                tls: true,
                network: "xhttp",
                "xhttp-opts": {
                    "download-settings": {
                        server: "dl-alias.example",
                        port: 443,
                        tls: true
                    }
                }
            }
        ],
        dns: {
            "nameserver-policy": {
                "wg-real.example": ["10.10.10.1"],
                "dl-real.example": ["10.10.10.2"],
                "unrelated.example": ["10.10.10.3"]
            }
        }
    });

    const byName = new Map(out.proxies.map(p => [p.name, p]));

    // socks5 + tls 跳过展开；普通 socks5 正常展开
    assert.equal(byName.get("SocksTLS").server, "alias.example", "socks5+tls 应跳过 hosts 展开");
    assert.equal(byName.get("SocksTLS").sni, undefined, "socks5+tls 不应写入 sni");
    assert.equal(byName.get("SocksPlain").server, "real.example");
    assert.equal(byName.get("SocksPlain").sni, undefined);

    // TLS_SNI_TYPES 与 FP_OK
    assert.equal(byName.get("TTNode").server, "real.example");
    assert.equal(byName.get("TTNode").sni, "alias.example", "trusttunnel 应保留 sni");
    assert.equal(byName.get("TTNode")["client-fingerprint"], "chrome", "trusttunnel 应补全 chrome 指纹");
    assert.equal(byName.get("NaiveNode").server, "real.example");
    assert.equal(byName.get("NaiveNode").sni, "alias.example", "naive 应保留 sni");
    assert.equal(byName.get("NaiveNode")["client-fingerprint"], undefined, "naive 不应补全指纹");
    assert.equal(byName.get("JuicityNode").sni, undefined, "juicity 不应在 TLS_SNI_TYPES 中");

    // gost-relay 指纹与 ws Host
    assert.equal(byName.get("GostTLSWS")["client-fingerprint"], "chrome", "gost-relay tls:true 应补全 chrome 指纹");
    assert.equal(byName.get("GostTLSWS").sni, "alias.example");
    assert.equal(byName.get("GostTLSWS")["ws-opts"].headers.Host, "alias.example", "gost-relay ws:true 应保留 Host");
    assert.equal(byName.get("GostPlain")["client-fingerprint"], undefined, "无 tls 的 gost-relay 不应补全指纹");

    // vless xhttp-opts.host 仅在未设置 opts.host 且未显式设置 servername 时写入
    assert.equal(byName.get("VlessXhttpTls").servername, "alias.example");
    assert.equal(byName.get("VlessXhttpTls")["xhttp-opts"].host, "alias.example", "未显式设置 servername 的 TLS xhttp 应写 xhttp-opts.host");
    assert.equal(byName.get("VlessXhttpExplicitSNI").servername, "cdn.example");
    assert.equal(byName.get("VlessXhttpExplicitSNI")["xhttp-opts"], undefined, "显式 servername 时不应写 xhttp-opts.host");
    assert.equal(byName.get("VlessXhttpPlain")["xhttp-opts"].host, "alias.example", "非 TLS 且无 servername 的 xhttp 应写 xhttp-opts.host");

    // 非 TLS vless/vmess grpc 与 h2
    assert.equal(byName.get("VlessGrpcPlain").servername, "alias.example", "非 TLS vless grpc 应保留 servername");
    assert.equal(byName.get("VmessGrpcPlain").servername, "alias.example", "非 TLS vmess grpc 应保留 servername");
    assert.deepEqual(byName.get("VmessH2")["h2-opts"].host, ["alias.example"], "h2 无 host 时应补写 [origServer]");
    assert.deepEqual(byName.get("VmessH2Keep")["h2-opts"].host, ["keep.example"], "h2 已有 host 应保留");

    // download-settings 指纹收窄为 vless
    assert.equal(byName.get("VmessDS")["xhttp-opts"]["download-settings"]["client-fingerprint"], undefined, "vmess 不应触发 xhttp download-settings 指纹补全");

    // ss gost-plugin 不写入 host
    assert.equal(byName.get("SSGost").server, "real.example");
    assert.equal(byName.get("SSGost")["plugin-opts"].host, undefined, "ss gost-plugin 不应写入 host");

    // wireguard.peers[].server 与 vless download-settings.server 展开与 proxyDomains 收集
    assert.equal(byName.get("WGNode").peers[0].server, "wg-real.example", "wireguard peer server 应展开");
    const ds = byName.get("VlessXhttpDS")["xhttp-opts"]["download-settings"];
    assert.equal(ds.server, "dl-real.example", "vless download-settings.server 应展开");
    assert.equal(ds.servername, "dl-alias.example", "vless download-settings 展开应保留原 servername");
    assert.deepEqual(
        out.dns["proxy-server-nameserver-policy"],
        {
            "wg-real.example": ["10.10.10.1"],
            "dl-real.example": ["10.10.10.2"]
        },
        "wireguard peers 与 vless download-settings 域名应纳入 proxyDomains 收集"
    );
    assertScriptCrossReferences(out, "Clash");
});

runSharedScriptRuntimeChecks({
    label: "clash",
    sourceCode: clashJs,
    loadMain: loadClashMain,
    regionGroupType: "url-test",
    okNode: { type: "ss", server: "1.1.1.1", port: 443 }
});

}
