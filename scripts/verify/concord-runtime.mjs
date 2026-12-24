import assert from "node:assert/strict";
import vm from "node:vm";
import { loadClashMain } from "./clash-runtime.mjs";
import {
    ADS_MRS_URL,
    MRS_DOMAIN_BASE,
    FLAG_COMMIT_SHA,
    FLAG_ICON_BASE,
    REGION_ORDER,
    REGION_ICON_CODES,
    check,
    clashJs,
    concordJs,
    assertNoLegacyThirdPartySources,
    assertSnifferSkipDstAddress,
    assertScriptCrossReferences,
    assertRegionFixtures
} from "./shared.mjs";

import {
    QURE_ICON_BASE,
    runSharedScriptRuntimeChecks
} from "./script-runtime-shared.mjs";

export function runConcordRuntimeChecks() {
// clients/Concord/ConcordRule.js 契约与运行时回归测试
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

check("concord-contract: 不支持节点与字段清洗（含 Concord v0.1.1 对齐、ts://、ECH、chrome120）", () => {
    const patchedInherit = concordJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    assert.notEqual(patchedInherit, concordJs, "clients/Concord/ConcordRule.js 应包含 INHERIT_SUB_DNS 常量");
    const { main, warnings } = loadConcord(patchedInherit);
    const out = main({
        proxies: [
            C_OK,
            { name: "TS", type: "tailscale", server: "x", port: 1 },
            { name: "ET", type: "easytier", server: "x", port: 1 },
            { name: "KP", type: "vmess", server: "x", port: 1, uuid: "u", cipher: "auto", network: "kcp" },
            { name: "ST", type: "vless", server: "x", port: 1, uuid: "u", "restls-opts": { password: "p" } },
            { name: "ST_EMPTY", type: "vless", server: "x", port: 443, uuid: "u", "restls-opts": {}, "tlsmirror-opts": {} },
            { name: "TM_ACTIVE", type: "vless", server: "x", port: 443, uuid: "u", "tlsmirror-opts": { "primary-key": "k" } },
            { name: "PL", type: "ss", server: "x", port: 1, cipher: "aes-128-gcm", password: "p", plugin: "kcptun" },
            { name: "FP", type: "trojan", server: "x", port: 443, password: "p", "client-fingerprint": "chrome_psk" },
            { name: "FP120", type: "trojan", server: "x", port: 443, password: "p", "client-fingerprint": "chrome120" },
            { name: "TR_SS_BAD", type: "trojan", server: "x", port: 443, password: "p", "ss-opts": { enabled: true, method: "aes-192-gcm", password: "s" } },
            { name: "TR_SS_OFF", type: "trojan", server: "x", port: 443, password: "p", "ss-opts": { enabled: false, method: "aes-192-gcm", password: "s" } },
            { name: "XD", type: "vless", server: "x", port: 1, uuid: "u", network: "xhttp", "xhttp-opts": { "download-settings": { "restls-opts": { password: "p" } } } },
            { name: "XF", type: "vless", server: "x", port: 1, uuid: "u", tls: true, network: "xhttp", "xhttp-opts": { "download-settings": { "client-fingerprint": "randomized" } } },
            { name: "XF120", type: "vless", server: "x", port: 1, uuid: "u", tls: true, network: "xhttp", "xhttp-opts": { "download-settings": { "client-fingerprint": "chrome120" } } },
            { name: "MU", type: "mieru", server: "x", port: 1, transport: "UDP", username: "u", password: "p", "dialer-proxy": "OK" },
            { name: "RE", type: "vless", server: "x", port: 1, uuid: "u", network: "ws", "reality-opts": {} },
            { name: "RH_TLS", type: "vless", server: "x", port: 443, uuid: "u", tls: true, network: "httpupgrade", "reality-opts": { "public-key": "A".repeat(43) } },
            { name: "RH_NOTLS", type: "vless", server: "x", port: 443, uuid: "u", tls: false, network: "ws", "reality-opts": { "public-key": "A".repeat(43) } },
            { name: "RH_ST", type: "vless", server: "x", port: 443, uuid: "u", tls: true, network: "ws", "reality-opts": { "public-key": "A".repeat(43) }, "shadow-tls-opts": { password: "p", version: 3 } },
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
            { name: "OVPN", type: "openvpn", server: "x", port: 1194, ca: "c", username: "u", password: "p" },
            { name: "WG_AMZ31", type: "wireguard", server: "1.1.1.9", port: 51820, ip: "10.0.0.2", "private-key": "k", "public-key": "p", "amnezia-wg-option": { version: 3.1, jc: 4, "disable-cookies": true }, dns: ["udp://223.5.5.5:0", "udp://223.5.5.5:53"] }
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
        "external-ui-name": "xd",
        "external-ui-url": "https://example.com/ui.zip",
        "external-controller": "127.0.0.1:9090",
        "bind-address": "192.168.1.2",
        secret: "x",
        "unknown-key": 1,
        tun: {
            enable: true,
            stack: "mixed",
            gso: true,
            "gso-max-size": 65536,
            "dns-mode": "hijack",
            mtu: 9000,
            "auto-redirect": true,
            "route-address-set": ["cn"],
            "include-mac-address": ["aa:bb:cc:dd:ee:ff"]
        },
        experimental: { "quic-go-disable-ecn": false },
        tls: { certificate: "a" },
        "geox-url": { geoip: "geoip.dat", mmdb: "geo.mmdb" },
        dns: {
            nameserver: ["dhcp://en0", "ts://ts-node", "tailscale://ts-node", "et://office", "easytier://office", "223.5.5.5#no-ecs=true"]
        }
    });
    const names = out.proxies.map(p => p.name);
    assert.deepEqual(
        names.filter(n => ["TS", "ET", "KP", "ST", "TM_ACTIVE", "PL", "XD", "TR_SS_BAD", "RH_NOTLS", "RH_ST", "HO", "H2R", "H2D", "SN6", "SN6O", "SNR", "SNU", "SNC"].includes(n)),
        [],
        "不支持的节点类型与选项组合应剔除"
    );
    // Concord v0.1.1 支持的节点组合应保留
    for (const kept of ["MU", "RE", "ST_EMPTY", "TR_SS_OFF", "RH_TLS", "H2OFF", "SNE", "SNEOFF", "FP120", "XF120", "OVPN", "WG_AMZ31"]) {
        assert.ok(names.includes(kept), kept + " 内核可构建，不应误删");
    }
    const wgAmz = out.proxies.find(p => p.name === "WG_AMZ31");
    assert.equal(wgAmz["amnezia-wg-option"]["disable-cookies"], undefined, "AmneziaWG 3.1 不支持子键应清理");
    assert.deepEqual(wgAmz.dns, ["udp://223.5.5.5:53"], "isUdpOrTcpDns 应排除端口 0");
    assert.equal(out["geo-auto-update"], false, "Concord 应显式关闭 geo-auto-update");
    // 废弃指纹被改写，chrome120 保留不动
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
    // 顶层不支持的键与 profile.smart-collector-size 被清除；Concord v0.1.1 external-ui / external-ui-name 应透传
    for (const key of ["iptables", "global-client-fingerprint", "external-ui-url", "lgbm-auto-update", "lgbm-update-interval", "lgbm-url"]) {
        assert.equal(out[key], undefined, key + " 应被剔除");
    }
    assert.equal(out["external-ui"], "ui", "Concord v0.1.1 external-ui 应透传");
    assert.equal(out["external-ui-name"], "xd", "Concord v0.1.1 external-ui-name 应透传");
    assert.deepEqual(out["tuic-server"], { enable: true }, "tuic-server 应原样透传");
    assert.equal(out.profile["smart-collector-size"], undefined, "profile.smart-collector-size 应被剔除");
    // 透传键与内建入站配置应原样保留
    assert.equal(out["geodata-mode"], true, "geodata-mode 应原样透传");
    assert.equal(out.listeners.length, 1, "listeners 应保留");
    assert.equal(out.tunnels.length, 1, "tunnels 应保留");
    assert.equal(out["ss-config"], "ss://aes-128-gcm:pass@127.0.0.1:7896", "ss-config 应保留");
    assert.equal(out["vmess-config"], "vmess://1:9d0cb9d0-964f-4ef6-897d-6c6b3ccf9e68@127.0.0.1:7897", "vmess-config 应保留");
    assert.equal(out["external-controller"], "127.0.0.1:9090", "客户端自管设置应透传");
    assert.equal(out.secret, "x", "客户端自管设置应透传");
    assert.equal(out["bind-address"], "192.168.1.2", "客户端自管设置应透传");
    assert.equal(out["unknown-key"], 1, "黑名单外的未知键应保留");
    assert.equal(out.tun.gso, true, "受支持的 tun.gso 应透传");
    assert.equal(out.tun["gso-max-size"], 65536, "tun.gso-max-size 应原样透传");
    assert.equal(out.tun["auto-redirect"], true, "Concord v0.1.1 tun.auto-redirect 应透传");
    assert.deepEqual(out.tun["route-address-set"], ["cn"], "Concord v0.1.1 tun.route-address-set 应透传");
    assert.deepEqual(out.tun["include-mac-address"], ["aa:bb:cc:dd:ee:ff"], "Concord v0.1.1 tun.include-mac-address 应透传");
    assert.equal(out.tun["dns-mode"], undefined);
    assert.equal(out.tun.stack, "mixed", "tun.stack 应原样透传");
    assert.equal(out.tun.mtu, 9000, "合法 tun 设置应继承");
    assert.equal(out.tun.enable, true);
    assert.equal(out.experimental["quic-go-disable-ecn"], false, "experimental.quic-go-disable-ecn 应原样透传");
    assert.equal(out["geox-url"].geoip, "geoip.dat", "geox-url.geoip 应原样透传");
    assert.equal(out.tls.certificate, undefined);
    assert.ok(out.dns.nameserver.includes("system://"), "dhcp:// 应改写为 system://");
    assert.ok(!out.dns.nameserver.some(s => /^(ts|tailscale):\/\//i.test(s)), "ts:// 与 tailscale:// DNS 应丢弃");
    assert.ok(out.dns.nameserver.includes("et://office"), "et:// DNS 应保留");
    assert.ok(out.dns.nameserver.includes("easytier://office"), "easytier:// DNS 应保留");
    assert.ok(out.dns.nameserver.includes("223.5.5.5"), "no-ecs=true 应被剥离并保留 223.5.5.5");
    assert.ok(!out.dns.nameserver.some(s => s.includes("no-ecs")), "Concord DNS 不应保留 no-ecs=*");
    assert.equal(warnings.length, 0, "清洗不应产生日志: " + warnings.join("; "));
});

check("concord-contract: 默认锁定海外 DoH 并尊重订阅设置（固定 dns.listen 与省略 append-system）", () => {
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
    assert.equal(out.dns.listen, "127.0.0.1:1053", "dns.listen 应固定为 127.0.0.1:1053（与 ClashRule.js 一致）");
    assert.equal(out.dns["append-system"], undefined, "Concord v0.1.1 已移除 dns.append-system，不应输出");
    assert.deepEqual(
        out.dns.nameserver,
        ["https://1.1.1.1/dns-query#代理", "https://8.8.8.8/dns-query#代理"],
        "默认 INHERIT_SUB_DNS=false 应锁定内置海外代理 DoH，不继承订阅 nameserver"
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

check("concord-contract: 节点净化、smart 策略组与 DNS 继承运行时回归", () => {
    const patchedInheritBase = concordJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const { main } = loadConcord(patchedInheritBase);
    const out = main({
        proxies: [
            { name: "香港", type: "SS", server: "1.1.1.1", port: 443, cipher: "AES-128-GCM", password: "p" },
            { name: "Z", type: "trojan", server: "1.1.1.2", port: 443, password: "p", dialer_proxy: "香港", client_fingerprint: "chrome120", ss_opts: { enabled: true, method: "AES-256-GCM", password: "s" } },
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
    // cipher/method 小写化与下划线键折叠
    assert.equal(byName.get("节点·香港").cipher, "aes-128-gcm", "ss 大写 cipher 应小写化");
    assert.equal(byName.get("Z")["ss-opts"].method, "aes-256-gcm", "trojan ss-opts.method 应小写化");
    assert.equal(byName.get("Z")["client-fingerprint"], "chrome120", "client_fingerprint 应折叠并保留 chrome120");
    assert.equal(byName.get("Z").client_fingerprint, undefined);
    // proxyRenames 重写 dialer-proxy
    assert.equal(byName.get("Z")["dialer-proxy"], "节点·香港", "dialer-proxy 应同步重写为 节点·香港");
    assert.equal(byName.get("Z").dialer_proxy, undefined);

    // anytls、空 reality-opts、reject/dns 虚拟出站与 snell/xhttp 指纹处理
    assert.equal(byName.get("AnyTLS 01")["client-fingerprint"], "chrome");
    assert.equal(byName.get("VLESS Empty Reality")["client-fingerprint"], undefined);
    assert.equal(byName.get("SnellST")["client-fingerprint"], "chrome");
    assert.equal(byName.get("XhttpDSTls")["xhttp-opts"]["download-settings"]["client-fingerprint"], "chrome");
    assert.equal(byName.get("MyReject")["ip-version"], undefined);
    assert.equal(byName.get("MyDns")["ip-version"], undefined);
    assert.ok(!out["proxy-groups"].find(g => g.name === "静态").proxies.includes("MyDns"), "type: dns 不应进入静态组");
    assert.ok(!out["proxy-groups"].find(g => g.name === "AI").proxies.includes("MyDns"), "type: dns 不应进入业务组");
    assert.ok(!out["proxy-groups"].find(g => g.name === "兜底").proxies.includes("MyDns"), "type: dns 不应进入兜底组");

    // 顶置 real-ip 早于 apple-domain,fake-ip、无外部 real-ip 依赖与非法 DomainTrie 模式过滤
    assert.equal(out["rule-providers"]["fakeip-filter"], undefined, "Concord 不应包含第三方 wwqgtxx fakeip-filter provider");
    assert.ok(!concordJs.includes("wwqgtxx"), "clients/Concord/ConcordRule.js 不应引用 wwqgtxx");
    assertNoLegacyThirdPartySources(concordJs, "Concord");
    assertSnifferSkipDstAddress(out.sniffer, "Concord");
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

    // 广告与流媒体聚合规则集使用本仓 .mrs
    assert.equal(out["rule-providers"]["ads-domain"].url, ADS_MRS_URL);
    assert.equal(out["rule-providers"]["ads-domain"].interval, 86400, "Concord ads-domain 更新间隔应为 86400");
    assert.equal(out["rule-providers"]["tv-domain"].url, `${MRS_DOMAIN_BASE}/tv.mrs`, "Concord tv-domain 应指向本仓聚合 tv.mrs");
    assert.ok(out.rules.includes("RULE-SET,tv-domain,TV"), "Concord rules 应包含聚合 RULE-SET,tv-domain,TV");

    // 默认输出 smart 地区组且不隐藏、不输出空的 policy-priority；直连组保持隐藏
    const jpGroup = out["proxy-groups"].find(g => g.name === "日本");
    assert.equal(jpGroup.type, "smart", "Concord 地区组默认应为 smart");
    assert.equal(jpGroup.hidden, undefined, "Concord 地区组不应隐藏");
    assert.equal(jpGroup["policy-priority"], undefined, "SMART_POLICY_PRIORITY 为空时不应输出 policy-priority");
    assert.equal(out["proxy-groups"].find(g => g.name === "直连").hidden, true, "Concord 直连组应保持隐藏");

    // SMART_POLICY_PRIORITY 非空时在 smart 组生效，url-test 模式不输出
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
    assert.equal(outPrio["proxy-groups"].find(g => g.name === "日本")["policy-priority"], "IPLC|IEPL:1.5;x3|3x:0.5");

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
    assert.equal(outUrlTest["proxy-groups"].find(g => g.name === "日本").type, "url-test");
    assert.equal(outUrlTest["proxy-groups"].find(g => g.name === "日本")["policy-priority"], undefined);

    // 开启 INHERIT_SUB_DNS=true 时测试裸 # 标志归一化、网卡绑定、百分号/改名引用与 policy 合并清理
    const patchedInherit = concordJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const { main: mainInherit } = loadConcord(patchedInherit);
    const outDns = mainInherit({
        proxies: [
            { name: "新加坡", type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" },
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
                "https://9.9.9.9/dns-query#" + "新加坡",
                "https://1.0.0.1/dns-query#eth0",
                "https://4.2.2.1/dns-query#respect-rules"
            ],
            "proxy-server-nameserver": ["https://223.5.5.5/dns-query#h3&代理&respect-rules", "https://119.29.29.29/dns-query#en0"],
            "proxy-server-nameserver-policy": {
                "rule-set:local-file": ["223.5.5.5"]
            }
        }
    });
    assert.ok(
        outDns.dns.nameserver.includes("https://1.1.1.1/dns-query#h3=true&disable-ipv6=true&disable-qtype-65=true"),
        "Concord 裸布尔标志应归一化为 =true"
    );
    assert.ok(outDns.dns.nameserver.includes("https://8.8.8.8/dns-query#%E9%A6%99%E6%B8%AF%2001"));
    assert.ok(outDns.dns.nameserver.includes("https://1.0.0.1/dns-query#eth0"), "nameserver 中网卡绑定 #eth0 应保留");
    assert.ok(outDns.dns.nameserver.includes("https://4.2.2.1/dns-query#RULES"), "Concord #respect-rules 应归一化为 #RULES");
    assert.ok(
        outDns.dns.nameserver.some(s => s.startsWith("https://9.9.9.9/dns-query#") && decodeURIComponent(s.split("#")[1]) === "节点·新加坡")
    );
    assert.deepEqual(
        outDns.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query#h3=true", "https://119.29.29.29/dns-query#en0"],
        "Concord proxy-server-nameserver 应将 #h3 归一化为 #h3=true 并保留网卡绑定"
    );
    assert.equal(outDns.dns["proxy-server-nameserver-policy"], undefined);

    // 两个不同键重写后折叠为同一个 rule-set:sub-cn-domain 时应合并而非覆盖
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

check("concord-contract: 顶层 ss 指纹、Tailscale/GLOBAL 门控、shadowquic/tun、hosts 环与 PREFER_H3", () => {
    const { main } = loadConcord();
    const out = main({
        ipv6: false,
        ntp: { enable: true, "dialer-proxy": "香港" },
        tun: { enable: true, "congestion-controller": "bbr3", gso: false },
        proxies: [
            C_OK,
            { ...C_OK, name: "香港", server: "1.1.1.2" },
            { ...C_OK, name: "HK 02", server: "1.1.1.3", "dialer-proxy": "香港" },
            { ...C_OK, name: "HK 03", server: "1.1.1.19", "dialer-proxy": "代理" },
            { ...C_OK, name: "Tokyo 01", server: "1.1.1.22" },
            { ...C_OK, name: "Osaka 02", server: "1.1.1.23" },
            { ...C_OK, name: "US 01", server: "1.1.1.20", "dialer-proxy": "AI" },
            { ...C_OK, name: "US 02", server: "1.1.1.21", "dialer-proxy": "日本" },
            { ...C_OK, name: "G", server: "1.1.1.4", "dialer-proxy": "代理" },
            { ...C_OK, name: "SelfStatic", server: "1.1.1.5", "dialer-proxy": "静态" },
            { ...C_OK, name: "BadRules", server: "1.1.1.6", "dialer-proxy": "RULES" },
            { ...C_OK, name: "BadGlobal", server: "1.1.1.16", "dialer-proxy": "GLOBAL" },
            { ...C_OK, name: "BadTSOff", server: "1.1.1.17", "dialer-proxy": "TAILSCALE" },
            { ...C_OK, name: "TAILSCALE", server: "1.1.1.18" },
            { ...C_OK, name: "BadReject", server: "1.1.1.7", "dialer-proxy": "REJECT-DROP" },
            { ...C_OK, name: "BadPass", server: "1.1.1.8", "dialer-proxy": "PASS-RULE" },
            { name: "MyRematch", type: "rematch" },
            // shadowquic 版本校验
            { name: "SQ-V2Only", type: "shadowquic", server: "x", port: 443, username: "u", password: "p", "quic-versions": ["v2"] },
            { name: "SQ-BadVer", type: "shadowquic", server: "x", port: 443, username: "u", password: "p", "quic-versions": ["v99"] },
            { name: "SQ-Ok", type: "shadowquic", server: "x", port: 443, username: "u", password: "p", "quic-versions": ["v1", "v2"], "zero-rtt": true },
            // snell 版本与 obfs-opts.mode 校验
            { name: "SnellBadV7", type: "snell", server: "x", port: 443, psk: "p", version: 7 },
            { name: "SnellBadNeg", type: "snell", server: "x", port: 443, psk: "p", version: -1 },
            { name: "SnellBadFloat", type: "snell", server: "x", port: 443, psk: "p", version: 1.5 },
            { name: "SnellBadObfs", type: "snell", server: "x", port: 443, psk: "p", version: 4, "obfs-opts": { mode: "unknown" } },
            { name: "SnellUpperObfs", type: "snell", server: "x", port: 443, psk: "p", version: 4, "obfs-opts": { mode: "TLS" } },
            { name: "SnellUpperST", type: "snell", server: "x", port: 443, psk: "psk-12-bytes!!", version: 6, "obfs-opts": { mode: "Shadow-TLS", host: "a.test", password: "s", version: 3 } },
            // ss 顶层指纹（不覆盖已有顶层）与 wg/masque/openvpn 的 bbr3 及远程 DNS 净化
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
            "p-rename": { type: "http", behavior: "domain", url: "https://example.com/r1.yaml", path: "./r1.yaml", proxy: "香港" },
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
    // ipv6:false 与 dns.ipv6:true 同步关闭，以及 tun 字段净化
    assert.equal(out.ipv6, false);
    assert.equal(out.dns.ipv6, false, "Concord ipv6:false 时 dns.ipv6 应关闭");
    assert.equal(out.dns["fake-ip-range6"], undefined, "Concord ipv6:false 时不应输出 fake-ip-range6");
    assert.equal(out.tun["congestion-controller"], "bbr", "tun.congestion-controller: bbr3 应回退 bbr");
    assert.equal(out.tun.gso, false, "用户显式设置的 tun.gso: false 应保留");

    // dialer-proxy、TAILSCALE/GLOBAL 门控、rematch 与 shadowquic 校验
    assert.equal(out.ntp["dialer-proxy"], "节点·香港", "Concord ntp.dialer-proxy 应同步重写");
    assert.ok(byName.has("节点·TAILSCALE"), "与保留名 TAILSCALE 冲突的节点应改名");
    assert.equal(byName.get("HK 02")["dialer-proxy"], "节点·香港", "proxyRenames 应优先于 香港 地区组");
    assert.equal(byName.get("HK 03")["dialer-proxy"], undefined, "HK 03 -> 代理 -> 香港 -> HK 03 间接自环应断开");
    assert.equal(byName.get("US 01")["dialer-proxy"], undefined, "US 01 -> AI (default-selected: 美国) -> US 01 成环应断开");
    assert.equal(byName.get("US 02")["dialer-proxy"], "日本", "跨地区 US 02 -> 日本 不成环应保留");
    assert.equal(byName.get("G")["dialer-proxy"], "代理", "G 不在 代理 默认路径（香港）中，不成环应保留");
    assert.equal(byName.get("SelfStatic")["dialer-proxy"], undefined, "SelfStatic -> 静态 -> SelfStatic 直接自环应断开");
    assert.equal(byName.get("BadRules")["dialer-proxy"], undefined, "RULES 非出站内建名应剔除");
    assert.equal(byName.get("BadGlobal")["dialer-proxy"], undefined, "GLOBAL 应从 dialer-proxy 剔除防整份拒载");
    assert.equal(byName.get("BadTSOff")["dialer-proxy"], "节点·TAILSCALE", "节点名 TAILSCALE 被改名后，原引用应优先按 proxyRenames 重写");
    assert.equal(out.listeners[0].proxy, undefined, "listener.proxy: GLOBAL 应清除防拒载");
    assert.equal(out.listeners[1].proxy, "节点·TAILSCALE", "listener.proxy 原指向同名节点应同步改名");
    assert.equal(byName.get("BadReject")["dialer-proxy"], undefined, "REJECT-DROP 非出站内建名应剔除");
    assert.equal(byName.get("BadPass")["dialer-proxy"], undefined, "PASS-RULE 非出站内建名应剔除");
    assert.equal(byName.get("MyRematch")["ip-version"], undefined, "rematch 不应注入 ip-version");
    assert.ok(!out["proxy-groups"].find(g => g.name === "静态").proxies.includes("MyRematch"), "rematch 不应入静态池");
    assert.equal(byName.get("SQ-V2Only"), undefined, "仅 v2 shadowquic 应剔除");
    assert.equal(byName.get("SQ-BadVer"), undefined, "未知版本 shadowquic 应剔除");
    assert.ok(byName.has("SQ-Ok"), "含 v1 shadowquic 应保留");
    assert.equal(byName.get("SQ-Ok")["zero-rtt"], undefined, "shadowquic zero-rtt 应被删除");
    assert.equal(out["rule-providers"]["p-rename"].proxy, "节点·香港", "carriedRuleProviders.proxy 应同步改名");
    assert.equal(out["rule-providers"]["p-bad"].proxy, undefined, "carriedRuleProviders.proxy 应清除非出站内建名");
    assert.equal(out["rule-providers"]["p-global"].proxy, undefined, "carriedRuleProviders.proxy 应清除 GLOBAL");
    assert.equal(out["rule-providers"]["p-dangling"].proxy, undefined, "carriedRuleProviders.proxy 应清除悬空引用");

    // mesh.tailscale.enable 门控与 mesh.tailscale.dialer-proxy 清洗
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
            { ...C_OK, name: "香港", server: "1.1.3.2" },
            { ...C_OK, name: "UseTS", server: "1.1.3.1", "dialer-proxy": "TAILSCALE" }
        ],
        listeners: [{ name: "l", type: "socks", port: 7893, proxy: "TAILSCALE" }],
        mesh: { tailscale: { enable: true, "dialer-proxy": "香港" } }
    });
    assert.equal(outTsOn.proxies.find(p => p.name === "UseTS")["dialer-proxy"], "TAILSCALE", "mesh.tailscale.enable=true 时应放行 TAILSCALE 引用");
    assert.equal(outTsOn.listeners[0].proxy, "TAILSCALE", "mesh.tailscale.enable=true 时 listener 应放行 TAILSCALE");
    assert.equal(outTsOn.mesh.tailscale["dialer-proxy"], "节点·香港", "mesh.tailscale.dialer-proxy 应同步 proxyRenames 重写");

    // snell 版本与混淆校验
    for (const dropped of ["SnellBadV7", "SnellBadNeg", "SnellBadFloat", "SnellBadObfs"]) {
        assert.equal(byName.get(dropped), undefined, `非法 snell 节点 ${dropped} 应剔除`);
    }
    assert.equal(byName.get("SnellUpperObfs")["obfs-opts"].mode, "tls", "snell 大写 obfs-opts.mode 应规范化为小写并保留");
    assert.equal(byName.get("SnellUpperST")["obfs-opts"].mode, "shadow-tls", "snell Shadow-TLS 应规范化为 shadow-tls");
    assert.equal(byName.get("SnellUpperST")["client-fingerprint"], "chrome", "snell shadow-tls 应补全 chrome 指纹");

    // hosts 通配别名环与大小写重键清理
    assert.equal(out.hosts["*.wild-a.lan"], undefined, "*. 通配环应剔除");
    assert.equal(out.hosts["*.wild-b.lan"], undefined, "*. 通配环应剔除");
    assert.equal(out.hosts["+.suffix-loop.lan"], undefined, "+. 后缀通配自环应剔除");
    assert.equal(out.hosts["CaseDup.lan"], undefined, "大小写重键环的大写变体应同步剔除");
    assert.equal(out.hosts["casedup.lan"], undefined, "大小写重键环的小写变体应同步剔除");
    assert.equal(out.hosts["Other-Case.lan"], undefined, "大小写重键环对端应同步剔除");
    assert.equal(out.hosts["*.safe.lan"], "10.0.0.9", "合法通配 hosts 应保留");

    // ss 顶层指纹与 wg/masque/openvpn bbr3 及 remote-dns-resolve 净化
    assert.equal(byName.get("SS-ST")["client-fingerprint"], "chrome", "Concord ss shadow-tls 应写入顶层 client-fingerprint: chrome");
    assert.equal(byName.get("SS-ST")["plugin-opts"]["client-fingerprint"], undefined, "Concord ss shadow-tls 不应写入 plugin-opts.client-fingerprint");
    assert.equal(byName.get("SS-JLS")["client-fingerprint"], "chrome", "Concord ss jls 顶层废弃指纹应规范化为 chrome");
    assert.equal(byName.get("WG-BBR3")["ip-stack"]["congestion-controller"], "bbr", "wireguard bbr3 应回退 bbr");
    assert.deepEqual(byName.get("WG-BBR3").dns, ["udp://223.5.5.5:53", "119.29.29.29"], "wireguard proxy.dns 应仅保留 IP 字面量与小写 udp:// / tcp://");
    assert.equal(byName.get("MSQ-EmptyDns")["ip-stack"]["congestion-controller"], "bbr", "masque bbr3 应回退 bbr");
    assert.equal(byName.get("MSQ-EmptyDns").dns, undefined, "proxy.dns 过滤清空后应删除字段");
    assert.equal(byName.get("OVPN-StrDns")["ip-stack"]["congestion-controller"], "bbr", "openvpn bbr3 应回退 bbr");
    assert.equal(byName.get("OVPN-StrDns").dns, undefined, "openvpn 非 UDP/TCP 字符串 proxy.dns 应删除");

    // PREFER_H3、name-cert-verify 与 BLOCK_QUIC
    const patchedH3 = concordJs
        .replace(/const PREFER_H3 = false;/, "const PREFER_H3 = true;")
        .replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const outH3 = loadConcord(patchedH3).main({
        proxies: [C_OK],
        dns: { nameserver: ["https://8.8.8.8/dns-query#name-cert-verify&h3"] }
    });
    assert.equal(outH3.dns["prefer-h3"], true, "Concord PREFER_H3=true 应输出 dns.prefer-h3: true");
    assert.ok(!outH3.dns.nameserver.some(s => s.includes("name-cert-verify=true")), "Concord name-cert-verify 不应被误归一化为 =true");

    const patchedQuic = concordJs.replace(/const BLOCK_QUIC = false;/, "const BLOCK_QUIC = true;");
    assert.notEqual(patchedQuic, concordJs);
    const outQuic = loadConcord(patchedQuic).main({ proxies: [C_OK] });
    const quicRule = "AND,((DST-PORT,443),(NETWORK,udp),(NOT,((OR,((RULE-SET,cn-domain),(RULE-SET,cn-ip,no-resolve)))))),REJECT-DROP";
    const quicIdx = outQuic.rules.indexOf(quicRule);
    const ytIdx = outQuic.rules.indexOf("RULE-SET,youtube-domain,YouTube");
    assert.notEqual(quicIdx, -1, "Concord BLOCK_QUIC=true 应输出含 OR(cn-domain, cn-ip) 的 REJECT-DROP 规则");
    assert.ok(quicIdx < ytIdx, "Concord QUIC 阻断规则须位于 youtube-domain 之前");
});

check("concord-contract: 规则、规则集、dialer-proxy 与 hosts 引用完整性", () => {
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

check("concord-contract: 23 地区、circle/128 与 Qure 图标及边界匹配", () => {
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
    const regionGroups = out["proxy-groups"].filter(g => g.type === "smart");
    const byRegion = new Map(regionGroups.map(g => [g.name, g.proxies]));
    assert.equal(byRegion.size, 23, "Concord 23 个地区应全部建组");
    assert.deepEqual(regionGroups.map(g => g.name), REGION_ORDER, "Concord 23 个地区组顺序应与规范一致");
    assert.ok(!concordJs.includes("circle-flags"), "clients/Concord/ConcordRule.js 不应引用 circle-flags");
    for (const g of out["proxy-groups"]) {
        if (g.type === "smart") {
            assert.equal(
                g.icon,
                `${FLAG_ICON_BASE}/${REGION_ICON_CODES[g.name]}.png`,
                `Concord 地区组 ${g.name} 图标未使用 circle/128 PNG`
            );
        } else {
            assert.ok(
                g.icon.startsWith(`${QURE_ICON_BASE}/`) &&
                    g.icon.endsWith(".png"),
                `Concord 非地区组 ${g.name} 应使用锁定 SHA 的 Qure PNG 图标`
            );
        }
    }

    assertRegionFixtures(main, "Concord", "smart");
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
    assert.equal(concordOut.rules[concordOut.rules.length - 2], "MATCH,兜底", "Concord 倒数第二条规则应为 MATCH,兜底");
    assert.equal(concordOut.rules[concordOut.rules.length - 1], "NETWORK,UDP,REJECT", "Concord 末条规则应为 NETWORK,UDP,REJECT 以封堵非 UDP 节点回退直连");
    assert.equal(concordOut["proxy-groups"][0].name, "代理", "首个策略组应为 代理");
    assert.equal(concordOut["proxy-groups"][1].name, "静态", "静态 应紧跟在 代理 之下");
    assert.deepEqual(concordOut["proxy-groups"][0].proxies, ["香港", "日本", "静态", "直连"]);
    const staticGroup = concordOut["proxy-groups"][1];
    assert.ok(!staticGroup.proxies.includes("剩余流量：10GB"), "信息节点不进静态组");
    const hk = concordOut["proxy-groups"].find(g => g.name === "香港");
    assert.deepEqual(hk.proxies, ["HK 01", "HK 02"]);
});

check("concord-contract: listeners 与 tunnels 引用清洗（改名映射、悬空 proxy 与 sub-rules）", () => {
    const { main } = loadConcord();
    const out = main({
        proxies: [
            C_OK,
            { ...C_OK, name: "香港", server: "1.1.1.2" }
        ],
        "sub-rules": {
            inner: ["MATCH,DIRECT"]
        },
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
    assert.equal(out["sub-rules"], undefined, "sub-rules 应被删除");
    assert.equal(out.listeners[0].rule, undefined, "悬空 listener.rule 应被删除");
    assert.equal(out.listeners[0].proxy, "节点·香港", "listener.proxy 应同步改名映射");
    assert.equal(out.listeners[1].proxy, undefined, "悬空 listener.proxy 应被删除");
    assert.equal(out.listeners[2].proxy, "代理", "合法策略组引用应保留");
    assert.equal(out.tunnels[0], "tcp,127.0.0.1:6553,1.1.1.1:53,节点·香港", "字符串形式 tunnel 改名引用应同步");
    assert.equal(out.tunnels[1], "udp,127.0.0.1:6554,1.1.1.1:53", "字符串形式 tunnel 悬空 proxy 应剥离");
    assert.equal(out.tunnels[2].proxy, "节点·香港", "对象形式 tunnel 改名引用应同步");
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
    assert.deepEqual(out["proxy-groups"].find(g => g.name === "代理").proxies, ["REJECT", "直连"]);
    assert.deepEqual(out["proxy-groups"].find(g => g.name === "静态").proxies, ["REJECT"]);
});

check("concord-contract: 应用组 default-selected 生效且保持 proxies 顺序不变", () => {
    const { main } = loadConcord();
    const withUs = main({
        proxies: [
            { ...C_OK, name: "HK 01", server: "1.1.1.1" },
            { ...C_OK, name: "HK 02", server: "1.1.1.2" },
            { ...C_OK, name: "US 01", server: "1.1.1.3" },
            { ...C_OK, name: "US 02", server: "1.1.1.4" }
        ]
    });
    const aiWithUs = withUs["proxy-groups"].find(g => g.name === "AI");
    const appleWithUs = withUs["proxy-groups"].find(g => g.name === "Apple");
    const msWithUs = withUs["proxy-groups"].find(g => g.name === "Microsoft");
    const ytWithUs = withUs["proxy-groups"].find(g => g.name === "YouTube");

    assert.equal(aiWithUs["default-selected"], "美国", "AI 在存在 美国 组时应默认选中 美国");
    assert.equal(appleWithUs["default-selected"], "直连", "Apple 应默认选中 直连");
    assert.equal(msWithUs["default-selected"], "直连", "Microsoft 应默认选中 直连");
    assert.equal(ytWithUs["default-selected"], undefined, "未配置默认项的策略组不应输出 default-selected");
    assert.deepEqual(aiWithUs.proxies.slice(0, 4), ["代理", "直连", "香港", "美国"], "AI 的 proxies 顺序不应被改变");
    assert.deepEqual(appleWithUs.proxies.slice(0, 2), ["代理", "直连"], "Apple 的 proxies 顺序不应被改变");
    assert.deepEqual(msWithUs.proxies.slice(0, 2), ["代理", "直连"], "Microsoft 的 proxies 顺序不应被改变");

    const withoutUs = main({
        proxies: [
            { ...C_OK, name: "HK 01", server: "1.1.1.1" },
            { ...C_OK, name: "HK 02", server: "1.1.1.2" }
        ]
    });
    const aiNoUs = withoutUs["proxy-groups"].find(g => g.name === "AI");
    assert.equal(aiNoUs["default-selected"], undefined, "缺少 美国 组时 AI 不应输出悬空的 default-selected");
    assert.equal(withoutUs["proxy-groups"].find(g => g.name === "Apple")["default-selected"], "直连");
    assert.equal(withoutUs["proxy-groups"].find(g => g.name === "Microsoft")["default-selected"], "直连");
});

check("concord-contract: DNS 自指监听展开、5 段隔离序、非法 #target 与前置协议清洗", () => {
    const { main } = loadConcord();
    const patchedInherit = concordJs.replace(/const INHERIT_SUB_DNS = false;/, "const INHERIT_SUB_DNS = true;");
    const { main: mainInherit } = loadConcord(patchedInherit);
    const concordExtraBuiltins = [
        "REJECT-NO-DROP", "REJECT-TINYGIF", "REJECT-IMG", "REJECT-DICT", "REJECT-ARRAY", "REJECT-200", "REJECT-VIDEO"
    ];

    // 1) 自指源 dns.listen（如 127.0.0.1:7874）：展开为源直连 nameserver（自建 DoH），同时 nameserver 锁定海外代理 DoH
    const outSelfDirect = main({
        proxies: [C_OK],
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
        ],
        "自指源 dns.listen 时应语义展开为源直连 nameserver"
    );
    assert.deepEqual(
        outSelfDirect.dns.nameserver,
        ["https://1.1.1.1/dns-query#代理", "https://8.8.8.8/dns-query#代理"]
    );
    assertScriptCrossReferences(outSelfDirect, "Concord", concordExtraBuiltins);

    // 2) 通配监听 0.0.0.0:53 + 省略默认端口 127.0.0.1：仅展开原本直连项，不把 #Proxy 剥代理，且同步低优先并入命中节点域名的直连 subPolicy
    const outSelfMixed = main({
        proxies: [{ ...C_OK, name: "HK 01", server: "hk.node.example" }],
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
    assertScriptCrossReferences(outSelfMixed, "Concord", concordExtraBuiltins);

    // 3) 自指但源 nameserver 全带 #Proxy / 开启 respect-rules / 含 fallback 时，安全回退 CN_DNS_DOH
    const outSelfProxyOnly = main({
        proxies: [C_OK],
        dns: {
            listen: "[::]:53",
            "proxy-server-nameserver": ["tcp://[::1]:53"],
            nameserver: ["https://1.1.1.1/dns-query#OldGroup"]
        }
    });
    assert.deepEqual(
        outSelfProxyOnly.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"],
        "自指且源 nameserver 全走代理时应安全回退国内 DoH"
    );

    const outSelfFallback = main({
        proxies: [C_OK],
        dns: {
            listen: "127.0.0.1:7874",
            "proxy-server-nameserver": ["udp://127.0.0.1:7874"],
            nameserver: ["223.5.5.5"],
            fallback: ["https://1.1.1.1/dns-query"]
        }
    });
    assert.deepEqual(
        outSelfFallback.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"],
        "存在 fallback 时自指应保守回退国内 DoH"
    );

    // 4) 指向最终 127.0.0.1:1053 的自指在全部列表均被拦断；本机其他端口（如 5335）绝不误杀
    const outLoop1053 = mainInherit({
        proxies: [C_OK],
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
    assertScriptCrossReferences(outLoop1053, "Concord", concordExtraBuiltins);

    const outLocalExternal = main({
        proxies: [C_OK],
        dns: {
            listen: "127.0.0.1:7874",
            "proxy-server-nameserver": ["udp://127.0.0.1:5335"]
        }
    });
    assert.deepEqual(
        outLocalExternal.dns["proxy-server-nameserver"],
        ["udp://127.0.0.1:5335"],
        "非监听端口的本地 DNS（如 5335）不应被误杀"
    );
    assertScriptCrossReferences(outLocalExternal, "Concord", concordExtraBuiltins);

    // 5) nameserver-policy 5 段隔离序 + 未设 subPSN 时仅迁移命中节点域名的直连非 rcode:// 策略
    const outPolicyOrder = main({
        proxies: [{ ...C_OK, name: "HK 01", server: "hk.direct.sub" }],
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
    assert.equal(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.ad.sub"], undefined, "rcode:// 不应迁入节点解析策略");
    assert.equal(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.overseas.sub"], undefined, "原本走代理的策略不应剥代理迁入节点解析");
    assert.equal(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.com"], undefined, "宽泛 +.com 不应迁入节点解析策略");
    assert.deepEqual(outPolicyOrder.dns["proxy-server-nameserver-policy"]["+.direct.sub"], ["https://223.5.5.5/dns-query"]);
    assertScriptCrossReferences(outPolicyOrder, "Concord", concordExtraBuiltins);

    // 6) 非法 DNS #target（Concord 禁 GLOBAL / PASS / PASS-RULE / REJECT*）与 ts:// 前置清洗不留幽灵 provider
    const outTargetsAndPreClean = mainInherit({
        proxies: [{ ...C_OK, name: "HK 01", server: "hk.corp.example" }],
        "rule-providers": {
            "sub-nodes": { type: "http", behavior: "domain", url: "https://example.com/nodes.yaml", path: "./nodes.yaml" }
        },
        dns: {
            nameserver: [
                "https://1.1.1.1/dns-query#GLOBAL",
                "https://8.8.8.8/dns-query#PASS",
                "https://9.9.9.9/dns-query#REJECT-DROP",
                "https://1.0.0.1/dns-query#DIRECT"
            ],
            "proxy-server-nameserver": ["ts://ts-node", "tailscale://ts-node"],
            "proxy-server-nameserver-policy": {
                "rule-set:sub-nodes": ["ts://ts-node"]
            },
            "nameserver-policy": {
                "+.corp.example": ["223.5.5.5"]
            }
        }
    });
    assert.deepEqual(
        outTargetsAndPreClean.dns.nameserver,
        [
            "https://1.1.1.1/dns-query#RULES",
            "https://8.8.8.8/dns-query#RULES",
            "https://9.9.9.9/dns-query#RULES",
            "https://1.0.0.1/dns-query#DIRECT"
        ],
        "Concord DNS #GLOBAL / #PASS / #REJECT-DROP 应改写为 #RULES，#DIRECT 保留"
    );
    assert.deepEqual(
        outTargetsAndPreClean.dns["proxy-server-nameserver"],
        ["https://1.0.0.1/dns-query"],
        "纯 ts:// proxy-server-nameserver 前置清空后，INHERIT_SUB_DNS=true 应仅继承原本直连的 #DIRECT 条目"
    );
    assert.equal(outTargetsAndPreClean["rule-providers"]["sub-nodes"], undefined, "前置清洗后不应保留无效 carriedRuleProviders");
    assert.deepEqual(
        outTargetsAndPreClean.dns["proxy-server-nameserver-policy"],
        { "+.corp.example": ["223.5.5.5"] },
        "纯 ts:// proxy-server-nameserver 清空后应回退迁移直连 nameserver-policy"
    );
    assertScriptCrossReferences(outTargetsAndPreClean, "Concord", concordExtraBuiltins);
});

check("concord-contract: tcp-concurrent 默认开启，订阅关闭 IPv6 时不注入 ip-version 且过滤占位死节点", () => {
    const { main } = loadConcord();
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
    assert.equal(outDnsV4["tcp-concurrent"], true, "tcp-concurrent 默认应为 true");
    assert.equal(outDnsV4.dns.ipv6, false);
    const byNameDnsV4 = new Map(outDnsV4.proxies.map(p => [p.name, p]));
    assert.equal(byNameDnsV4.get("HK 01")["ip-version"], undefined, "dns.ipv6=false 时不应注入 ip-version");
    assert.equal(byNameDnsV4.get("HK 02")["ip-version"], "ipv4", "节点已显式设置的 ip-version 应保留");
    const staticProxies = outDnsV4["proxy-groups"].find(g => g.name === "静态").proxies;
    const hkProxies = outDnsV4["proxy-groups"].find(g => g.name === "香港").proxies;
    assert.ok(!staticProxies.includes("HK 03 [Premium]") && !staticProxies.includes("HK 04 [Dummy]"), "占位死节点不应进入静态组");
    assert.deepEqual(hkProxies, ["HK 01", "HK 02"], "占位死节点不应进入地区组");

    const outTopV4 = main({
        ipv6: false,
        proxies: [
            { name: "JP 01", type: "trojan", server: "2.2.2.2", port: 443, password: "p" }
        ]
    });
    assert.equal(outTopV4.proxies[0]["ip-version"], undefined, "顶层 ipv6=false 时不应注入 ip-version");
});

check("concord-contract: hosts 域名别名展开到节点 server 并保留 TLS SNI/servername", () => {
    const { main } = loadConcord();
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
    assert.equal(byName.get("AnyTLS Explicit").server, "real-a.example", "链式域名别名应展开到最终目标域名");
    assert.equal(byName.get("AnyTLS Explicit").sni, "cdn.example", "已显式设置的 sni 不应被覆盖");
    assert.equal(byName.get("Trojan NoSNI").server, "real-a.example");
    assert.equal(byName.get("Trojan NoSNI").sni, "alias-a.example", "未显式设置 sni 的 trojan 应保留原域名作为 sni");
    assert.equal(byName.get("VLESS TLS").server, "real-a.example");
    assert.equal(byName.get("VLESS TLS").servername, "alias-a.example", "未显式设置 servername 的 VLESS TLS 应保留原域名");
    assert.equal(byName.get("IP Host").server, "ip-mapped.example", "映射到 IP 的 hosts 不应改写节点 server");
});

check("concord-contract: 节点名零宽字符剥离、国内分发规则拆分与机场私有 DNS 自动提取", () => {
    const { main } = loadConcord();
    const concordExtraBuiltins = [
        "REJECT-NO-DROP", "REJECT-TINYGIF", "REJECT-IMG", "REJECT-DICT", "REJECT-ARRAY", "REJECT-200", "REJECT-VIDEO"
    ];

    // 1) 零宽/不可见字符干扰不影响地区分类与信息节点排除，且原节点名与 dialer-proxy 引用不被篡改
    const zwHk1 = "H\u200BK 01";
    const zwHk2 = "香\u200B港\uFEFF 02";
    const zwInfo = "剩\u200B余\u2060流量：50GB";
    const outZw = main({
        proxies: [
            { ...C_OK, name: zwHk1, server: "1.1.1.1" },
            { ...C_OK, name: zwHk2, server: "1.1.1.2", "dialer-proxy": zwHk1 },
            { ...C_OK, name: zwInfo, server: "1.1.1.3" }
        ]
    });
    assert.deepEqual(
        outZw["proxy-groups"].find(g => g.name === "香港").proxies,
        [zwHk1, zwHk2],
        "Concord 含零宽字符的香港节点应准确归入 香港 组并保留原名"
    );
    assert.ok(
        !outZw["proxy-groups"].find(g => g.name === "静态").proxies.includes(zwInfo),
        "Concord 含零宽字符的信息节点应被 excludeFilter 过滤"
    );
    assert.equal(
        outZw.proxies.find(p => p.name === zwHk2)["dialer-proxy"],
        zwHk1,
        "Concord 不改写节点名时 dialer-proxy 引用应保持完整"
    );

    // 2) games-download-cn / apple-cn / microsoft-cn 拆分规则在 rules / fake-ip-filter / nameserver-policy 顺序正确
    const fif = outZw.dns["fake-ip-filter"];
    const appleFakeIdx = fif.indexOf("RULE-SET,apple-domain,fake-ip");
    for (const cnSplit of [
        "RULE-SET,games-download-cn-domain,real-ip",
        "RULE-SET,apple-cn-domain,real-ip",
        "RULE-SET,microsoft-cn-domain,real-ip"
    ]) {
        const idx = fif.indexOf(cnSplit);
        assert.ok(idx !== -1 && idx < appleFakeIdx, `Concord fake-ip-filter ${cnSplit} 须位于 apple-domain,fake-ip 之前`);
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
            `Concord nameserver-policy ${key} 应指向国内 IP-DoH`
        );
    }

    // 3) 私有 DNS 自动提取：剔除公共 DNS（含未压缩 IPv6）与虚拟网协议、跳过单标签主机名、安全处理双段公共后缀与 hosts 别名
    const outPriv = main({
        hosts: {
            "alias-node.edge.example": "hk2.jichang.example"
        },
        proxies: [
            { ...C_OK, name: "HK 01", server: "hk1.jichang.example" },
            { ...C_OK, name: "HK 02", server: "alias-node.edge.example" },
            { ...C_OK, name: "JP 01", server: "solo.other.example" },
            { ...C_OK, name: "SG 01", server: "a1.alpha.com.cn" },
            { ...C_OK, name: "TW 01", server: "b1.beta.com.cn" },
            { ...C_OK, name: "US 01", server: "us1.corp.com.cn" },
            { ...C_OK, name: "US 02", server: "us2.corp.com.cn" },
            { ...C_OK, name: "LAN 01", server: "my-nas" },
            { ...C_OK, name: "Covered 01", server: "special.jichang.example" }
        ],
        dns: {
            nameserver: [
                "223.5.5.5",
                "2400:3200:0:0:0:0:0:1",
                "https://doh.pub/dns-query",
                "et://office",
                "easytier://office",
                "ts://ts-node",
                "tailscale://ts-node",
                "https://dns.jichang.example/dns-query",
                "https://proxy-dns.example/dns-query#PROXY"
            ],
            "nameserver-policy": {
                "special.jichang.example": ["10.20.30.40"]
            }
        }
    });
    assert.deepEqual(
        outPriv.dns.nameserver,
        ["https://1.1.1.1/dns-query#代理", "https://8.8.8.8/dns-query#代理"],
        "Concord 提取私有 DNS 不应影响全局防泄漏 nameserver"
    );
    assert.deepEqual(
        outPriv.dns["proxy-server-nameserver"],
        ["https://223.5.5.5/dns-query", "https://1.12.12.12/dns-query"]
    );
    assert.deepEqual(outPriv.dns["proxy-server-nameserver-policy"], {
        "special.jichang.example": ["10.20.30.40"],
        ".jichang.example": ["https://dns.jichang.example/dns-query"],
        "solo.other.example": ["https://dns.jichang.example/dns-query"],
        "a1.alpha.com.cn": ["https://dns.jichang.example/dns-query"],
        "b1.beta.com.cn": ["https://dns.jichang.example/dns-query"],
        ".corp.com.cn": ["https://dns.jichang.example/dns-query"]
    });
    assertScriptCrossReferences(outPriv, "Concord", concordExtraBuiltins);

    // 4) 含 fallback 的订阅仍可提取节点私有 DNS 与命中节点域名的直连 policy，不迁移无关 policy
    const outFallbackPriv = main({
        proxies: [
            { ...C_OK, name: "HK 01", server: "hk1.fb.example" },
            { ...C_OK, name: "HK 02", server: "hk2.fb.example" },
            { ...C_OK, name: "JP 01", server: "jp1.special.example" }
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
    assert.deepEqual(outFallbackPriv.dns["proxy-server-nameserver-policy"], {
        "+.special.example": ["10.99.0.1"],
        ".fb.example": ["https://priv.fb.example/dns-query"]
    });
    assertScriptCrossReferences(outFallbackPriv, "Concord", concordExtraBuiltins);

    // 5) 仅含公共 DNS 或 respect-rules: true 且未标 #DIRECT 的私有 DNS 不应误绑定节点解析策略
    const outPublicOnly = main({
        proxies: [{ ...C_OK, name: "HK 01", server: "hk1.pub.example" }],
        dns: {
            "respect-rules": true,
            nameserver: ["223.5.5.5", "https://dns.alidns.com/dns-query", "https://via-rules.example/dns-query"]
        }
    });
    assert.equal(outPublicOnly.dns["proxy-server-nameserver-policy"], undefined);
});

runSharedScriptRuntimeChecks({
    label: "concord",
    sourceCode: concordJs,
    loadMain: loadConcord,
    regionGroupType: "smart",
    okNode: { type: "ss", server: "1.1.1.1", port: 443, cipher: "aes-128-gcm", password: "p" }
});
}
