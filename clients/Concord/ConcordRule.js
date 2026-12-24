// 适用于 Concord 内核的节点平铺订阅覆写脚本；首次启动联网下载规则集，在日志确认全部下载成功。

// ── 可调参数 ──
const CDN_PREFIX = "https://cdn.jsdmirror.com/gh"; // 规则集与图标镜像前缀（遇突发限流 403 可改用其他 GitHub 镜像）
const DEFAULT_IP_VERSION = "dual"; // 双栈偏好：dual(并发择优) / ipv6-prefer / ipv4-prefer
const REGION_GROUP_TYPE = "smart"; // 地区组类型：smart(Concord 原生智能组：支持失败自动换节点重拨与 1h 域名粘性) / url-test
const SMART_POLICY_PRIORITY = "";  // 可选 smart 组权重（分号分隔，如 "IPLC|IEPL:1.5;x3|3x:0.5"；因子 >1 表示优先；留空不输出）
const REGION_MIN_NODES = 2;        // 达到该值才建组
const RS_INTERVAL = 604800;        // 常规规则集更新周期：一周
const ADS_INTERVAL = 86400;        // 广告规则集更新周期：一天
const CN_DNS_DOH = [
    "https://223.5.5.5/dns-query",
    "https://1.12.12.12/dns-query"
];
const CN_DNS_PLAIN = ["223.5.5.5", "119.29.29.29"];
const TEST_URL_PROXY = "https://www.gstatic.com/generate_204";
const PREFER_H3 = false;          // DoH 并发尝试 HTTP/3：UDP 被限速或不支持时反而更慢
const BLOCK_QUIC = false;         // 拒绝非国内流量 UDP 443（REJECT-DROP）迫使回退 TCP；仅节点不支持 UDP 时开
const TCP_CONCURRENT = true;      // 多 IP 并发建连竞速：共享入口专线或弱路由环境可关闭
const INHERIT_SUB_DNS = false;    // 是否继承无 fallback 订阅的 nameserver（默认锁定脚本内置海外代理 DoH 防泄漏）
const DNS_LISTEN = "127.0.0.1:1053"; // 本地 DNS 监听地址（回环非特权端口，供 params.dns.listen 与自指上游检测共用）

// 部分客户端脚本引擎无 console.warn：统一经此降级输出，避免 TypeError 中断转换
const warnLog = (...args) => {
    if (typeof console === "undefined") return;
    if (typeof console.warn === "function") console.warn(...args);
    else if (typeof console.log === "function") console.log(...args);
};

const isPlainObject = value =>
    value &&
    typeof value === "object" &&
    !Array.isArray(value);

// UTF-8 字节数：snell 的 PSK/userkey 长度限制按字节计，不是 JS 字符数
const utf8Bytes = str => {
    let n = 0;
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        if (c < 0x80) n += 1;
        else if (c < 0x800) n += 2;
        else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
            n += 4;
            i++;
        } else n += 3;
    }
    return n;
};

// ── 字段净化：黑名单与节点级助手 ──
// 只处理订阅透传内容；黑名单外的未知键保留

// Concord 未实现的扩展功能键，静默丢弃；受支持与内核自行忽略的键原样透传
const CONCORD_TOP_DROP = [
    "iptables", "clash-for-android", "inbound-tfo",
    "inbound-mptcp",
    "external-controller-pipe", "external-controller-unix",
    "external-controller-tls", "external-controller-routing-mark",
    "external-ui-url",
    "external-doh-server",
    "global-client-fingerprint",
    "lgbm-auto-update", "lgbm-update-interval", "lgbm-url"
];

// 内建策略名（含各类 REJECT-* 变体）；RULES 仅用于 DNS 路由出站，不作普通 dialer-proxy 目标
const BUILTIN_POLICIES = new Set([
    "DIRECT",
    "REJECT",
    "REJECT-DROP",
    "REJECT-NO-DROP",
    "REJECT-TINYGIF",
    "REJECT-IMG",
    "REJECT-DICT",
    "REJECT-ARRAY",
    "REJECT-200",
    "REJECT-VIDEO",
    "COMPATIBLE",
    "PASS",
    "PASS-RULE",
    "GLOBAL",
    "RULES"
]);

// 可作为出站（dialer-proxy / rule-provider.proxy）的内建策略名：
// 未显式定义 GLOBAL 组时引用 GLOBAL 会导致内核拒载，一并排除
const isOutboundBuiltin = name =>
    BUILTIN_POLICIES.has(name) &&
    name !== "RULES" &&
    name !== "GLOBAL" &&
    name !== "PASS" &&
    name !== "PASS-RULE" &&
    !name.startsWith("REJECT");

// Concord 不支持的客户端配置段键

// tun 不支持键
const CONCORD_TUN_DROP = [
    "dns-mode", "inet6-address",
    "iproute2-table-index", "iproute2-rule-index",
    "loopback-address",
    "include-uid-range", "exclude-uid-range",
    "exclude-src-port-range", "exclude-dst-port-range",
    "include-android-user", "include-package", "exclude-package",
    "endpoint-independent-nat", "icmp-timeout", "file-descriptor"
];

// tls 入站设置不被使用（custom-certifactes 生效，不删）
const CONCORD_TLS_DROP = [
    "certificate", "private-key", "client-auth-type",
    "client-auth-cert", "ech-key"
];

// amnezia-wg-option v3 / v3.1 中 Concord 不支持的子键
const CONCORD_AMNEZIA_DROP = [
    "content-padding-addition", "rekey-after-time", "rekey-timeout",
    "reject-after-time", "keepalive-timeout", "max-handshake-attempts",
    "disable-cookies"
];

// 不支持的节点类型：保留会被 Concord 隔离；tailscale 须通过顶层 mesh.tailscale 配置，
// easytier 官方默认发行包未内置动态库（需自编译 --easytier），默认维持过滤
const CONCORD_NODE_TYPE_DROP = new Set([
    "tailscale", "easytier", "zerotier", "sudoku", "trusttunnel"
]);

// 不支持的传输网络
const CONCORD_NETWORK_DROP = new Set(["mkcp", "kcp", "mekya"]);

// 不支持的 TLS 选项（含 xhttp download-settings 内）
const CONCORD_TLS_OPT_DROP = ["restls-opts", "tlsmirror-opts"];

// 不支持的 ss 插件
const CONCORD_SS_PLUGIN_DROP = new Set(["restls", "kcptun"]);

// ss 加密白名单：内核仅接受列表内的加密算法
const CONCORD_SS_CIPHER_OK = new Set([
    "none",
    "aes-128-gcm", "aes-256-gcm",
    "aes-128-ccm", "aes-256-ccm",
    "aes-128-gcm-siv", "aes-256-gcm-siv",
    "chacha20-ietf-poly1305", "xchacha20-ietf-poly1305",
    "2022-blake3-aes-128-gcm", "2022-blake3-aes-256-gcm",
    "2022-blake3-chacha20-poly1305", "2022-blake3-chacha8-poly1305",
    "aes-128-ctr", "aes-192-ctr", "aes-256-ctr",
    "aes-128-cfb", "aes-192-cfb", "aes-256-cfb",
    "rc4-md5", "chacha20-ietf", "chacha20", "xchacha20"
]);

// Concord 不支持的 DNS 上游协议（剔除后若对应 policy 键为空则一并删除，避免形成 REFUSED 黑洞）
const CONCORD_DNS_SCHEME_DROP = /^(ts|tailscale):\/\//i;

// snell 合法 obfs-opts.mode 白名单（内核仅认严格小写）
const CONCORD_SNELL_OBFS_OK = new Set(["", "tls", "http", "shadow-tls", "jls"]);

// wireguard / masque / openvpn 节点类型集合（用于 ip-stack 与 remote-dns-resolve 净化）
const CONCORD_TUN_PROXY_TYPES = new Set(["wireguard", "masque", "openvpn"]);

const isIpv4 = value => {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return false;
    return value.split(".").every(part => {
        if (part.length > 1 && part.startsWith("0")) return false;
        return Number(part) <= 255;
    });
};

const isIp = value => {
    if (isIpv4(value)) return true;
    if (!value.includes(":")) return false;
    const halves = value.split("::");
    if (halves.length > 2) return false;
    const splitGroups = s => (s === "" ? [] : s.split(":"));
    const left = splitGroups(halves[0]);
    const right = halves.length === 2 ? splitGroups(halves[1]) : [];
    if (left.includes("") || right.includes("")) return false;
    const all = [...left, ...right];
    const isHex = g => /^[0-9a-fA-F]{1,4}$/.test(g);
    let hasV4Tail = false;
    if (all.length > 0 && all[all.length - 1].includes(".")) {
        if (halves.length === 2 && right.length === 0) return false;
        if (!isIpv4(all[all.length - 1])) return false;
        hasV4Tail = true;
    }
    const hexGroups = hasV4Tail ? all.slice(0, -1) : all;
    if (!hexGroups.every(isHex)) return false;
    const units = hexGroups.length + (hasV4Tail ? 2 : 0);
    return halves.length === 2 ? units <= 7 : units === 8;
};

// 剔除节点名中用于干扰匹配的零宽/不可见字符，保留 ZWNJ(200C)/ZWJ(200D) 与变体选择符以维持 emoji 完整
const INVISIBLE_CHARS_RE =
    /[\u00AD\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u115F\u1160\u3164\uFFA0]/g;
const toMatchableName = name =>
    typeof name === "string" ? name.replace(INVISIBLE_CHARS_RE, "") : "";

// 识别节点 server 中的 IP 字面量（兼容带方括号与 zone id 的 IPv6）
const isIpLiteral = value => {
    if (typeof value !== "string") return false;
    let candidate = value.trim();
    if (!candidate) return false;
    if (candidate.startsWith("[") && candidate.endsWith("]")) {
        candidate = candidate.slice(1, -1);
    }
    const zoneIdx = candidate.indexOf("%");
    if (zoneIdx !== -1) {
        const zone = candidate.slice(zoneIdx + 1);
        if (!zone || /[\s%]/.test(zone)) return false;
        candidate = candidate.slice(0, zoneIdx);
    }
    return isIp(candidate);
};

// 将合法 IPv6 压缩为 RFC 5952 规范形式以便精确比对；非 IPv6 或非法写法原样返回
const canonicalIpv6 = ip => {
    if (typeof ip !== "string" || !ip.includes(":")) return ip;
    let candidate = ip.trim().toLowerCase();
    const zoneIdx = candidate.indexOf("%");
    if (zoneIdx !== -1) candidate = candidate.slice(0, zoneIdx);
    const lastColon = candidate.lastIndexOf(":");
    const tail = candidate.slice(lastColon + 1);
    if (tail.includes(".")) {
        if (!isIpv4(tail)) return ip;
        const o = tail.split(".").map(Number);
        const hexTail = `${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
        candidate = `${candidate.slice(0, lastColon + 1)}${hexTail}`;
    }
    const halves = candidate.split("::");
    if (halves.length > 2) return ip;
    const head = halves[0] ? halves[0].split(":") : [];
    const end = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
    const fill = 8 - head.length - end.length;
    if (halves.length === 2 ? fill < 1 : fill !== 0) return ip;
    const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill("0"), ...end];
    if (!groups.every(g => /^[0-9a-f]{1,4}$/.test(g))) return ip;
    const parts = groups.map(g => parseInt(g, 16).toString(16));
    let bestStart = -1;
    let bestLen = 1;
    for (let i = 0; i < 8; ) {
        if (parts[i] !== "0") {
            i++;
            continue;
        }
        let j = i;
        while (j < 8 && parts[j] === "0") j++;
        if (j - i > bestLen) {
            bestStart = i;
            bestLen = j - i;
        }
        i = j;
    }
    if (bestStart < 0) return parts.join(":");
    return `${parts.slice(0, bestStart).join(":")}::${parts.slice(bestStart + bestLen).join(":")}`;
};

// 主流公共 DNS IP 集合（IPv6 经 canonicalIpv6 归一化），用于反推订阅 nameserver 中的机场私有 DNS
const COMMON_PUBLIC_DNS_IPS = new Set(
    [
        // 阿里 / 腾讯 / 114 / 百度 / CNNIC / 360 / 火山 / OneDNS / 教育网 / Quad101
        "223.5.5.5", "223.6.6.6", "2400:3200::1", "2400:3200:baba::1",
        "119.29.29.29", "119.28.28.28", "182.254.116.116",
        "1.12.12.12", "120.53.53.53", "2402:4e00::", "2402:4e00:1::",
        "114.114.114.114", "114.114.115.115",
        "180.76.76.76", "2400:da00::6666",
        "1.2.4.8", "210.2.4.8",
        "101.226.4.6", "218.30.118.6", "123.125.81.6",
        "180.184.1.1", "180.184.2.2",
        "117.50.10.10", "117.50.11.11", "52.80.52.52", "52.80.66.66",
        "101.6.6.6", "2001:da8::666", "240c::6666", "240c::6644",
        "202.141.162.123", "202.141.178.13",
        "101.101.101.101", "2001:de4::101",
        // Cloudflare / Google / Quad9 / OpenDNS / AdGuard / DNS.SB / Level3 / Tailscale
        "1.1.1.1", "1.0.0.1", "1.1.1.2", "1.0.0.2", "1.1.1.3", "1.0.0.3",
        "2606:4700:4700::1111", "2606:4700:4700::1001",
        "2606:4700:4700::1112", "2606:4700:4700::1002",
        "2606:4700:4700::1113", "2606:4700:4700::1003",
        "8.8.8.8", "8.8.4.4", "2001:4860:4860::8888", "2001:4860:4860::8844",
        "9.9.9.9", "149.112.112.112", "9.9.9.10", "149.112.112.10", "9.9.9.11", "149.112.112.11",
        "2620:fe::fe", "2620:fe::9", "2620:fe::10", "2620:fe::fe:10", "2620:fe::11", "2620:fe::fe:11",
        "208.67.222.222", "208.67.220.220",
        "94.140.14.14", "94.140.15.15", "94.140.14.140", "94.140.14.141",
        "2a10:50c0::ad1:ff", "2a10:50c0::ad2:ff", "2a10:50c0::1:ff", "2a10:50c0::2:ff",
        "185.222.222.222", "45.11.45.11", "2a09::", "2a11::",
        "4.2.2.1", "4.2.2.2",
        "100.100.100.100"
    ].map(canonicalIpv6)
);

// 主流公共 DNS 域名后缀（按精确或子域后缀匹配，避免误判机场域名）
const COMMON_PUBLIC_DNS_DOMAINS = [
    "alidns.com", "doh.pub", "dot.pub", "dns.pub", "dnspod.cn",
    "dns.baidu.com", "sdns.cn", "doh.360.cn", "dot.360.cn", "dns.360.cn",
    "onedns.net", "quad101.net", "dns.twnic.tw",
    "cloudflare-dns.com", "dns.cloudflare.com", "one.one.one.one",
    "dns.google", "quad9.net", "opendns.com", "adguard-dns.com", "adguard.com",
    "controld.com", "dns.sb", "doh.sb", "nextdns.io", "dns.apple.com"
];

// 常见双段公共后缀：简化同后缀节点域名策略时保留三段，避免合并为 .com.cn 等公共后缀
const MULTI_PART_TLDS = new Set([
    "com.cn", "net.cn", "org.cn", "gov.cn", "edu.cn", "ac.cn",
    "co.jp", "ne.jp", "or.jp", "co.uk", "org.uk", "ac.uk",
    "com.hk", "org.hk", "edu.hk", "com.tw", "org.tw", "edu.tw",
    "com.sg", "com.au", "net.au", "org.au", "com.br", "co.kr",
    "com.my", "com.tr", "co.in"
]);

const extractDnsHost = entry => {
    const base = String(entry || "")
        .split("#")[0]
        .trim()
        .toLowerCase();
    if (
        !base ||
        base === "system" ||
        /^(system|dhcp|rcode|et|easytier|ts|tailscale):\/\//.test(base)
    ) {
        return "";
    }
    let rest = base.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split(/[/?]/)[0];
    const atIdx = rest.lastIndexOf("@");
    if (atIdx !== -1) rest = rest.slice(atIdx + 1);
    if (!rest) return "";
    if (rest.startsWith("[")) {
        const close = rest.indexOf("]");
        if (close === -1) return "";
        return canonicalIpv6(rest.slice(1, close));
    }
    const firstColon = rest.indexOf(":");
    const lastColon = rest.lastIndexOf(":");
    if (firstColon !== -1 && firstColon === lastColon) {
        return rest.slice(0, lastColon);
    }
    return canonicalIpv6(rest);
};

const isLoopbackOrUnspecifiedHost = host => {
    if (!host) return true;
    if (
        host === "localhost" ||
        host === "0.0.0.0" ||
        host === "::" ||
        host === "::1"
    ) {
        return true;
    }
    if (host.startsWith("127.") && isIpv4(host)) return true;
    return /^::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}$/.test(host);
};

const isPublicOrSpecialDns = entry => {
    const host = extractDnsHost(entry);
    if (isLoopbackOrUnspecifiedHost(host)) return true;
    if (COMMON_PUBLIC_DNS_IPS.has(host)) return true;
    return COMMON_PUBLIC_DNS_DOMAINS.some(
        domain => host === domain || host.endsWith("." + domain)
    );
};

// 仅允许 IP 字面量（可带 1..65535 端口）与小写 udp:// / tcp://（或无 scheme），过滤域名与加密协议
const isUdpOrTcpDns = entry => {
    const raw = String(entry).trim();
    if (!raw) return false;
    let rest = raw;
    const schemeIdx = raw.indexOf("://");
    if (schemeIdx !== -1) {
        const scheme = raw.slice(0, schemeIdx);
        if (scheme !== "udp" && scheme !== "tcp") return false;
        rest = raw.slice(schemeIdx + 3);
    }
    rest = rest.split(/[#?/]/)[0];
    if (!rest) return false;
    if (rest.startsWith("[")) {
        const close = rest.indexOf("]");
        if (close === -1) return false;
        const host = rest.slice(1, close);
        if (!host.includes(":") || !isIp(host)) return false;
        const tail = rest.slice(close + 1);
        if (tail === "") return true;
        const portMatch = /^:(\d+)$/.exec(tail);
        if (!portMatch) return false;
        const port = Number(portMatch[1]);
        return port >= 1 && port <= 65535;
    }
    if (isIp(rest)) return true;
    const v4Port = /^([^:]+):(\d+)$/.exec(rest);
    if (!v4Port || !isIpv4(v4Port[1])) return false;
    const port = Number(v4Port[2]);
    return port >= 1 && port <= 65535;
};

// 判断 restls-opts / tlsmirror-opts 是否包含实际生效字段（空壳对象不触发隔离）
const hasActiveTlsOpt = (container, optKey) => {
    const opts = isPlainObject(container[optKey]) ? container[optKey] : null;
    if (!opts) return false;
    const keys =
        optKey === "restls-opts"
            ? ["password", "version-hint", "restls-script"]
            : ["primary-key"];
    return keys.some(
        k => typeof opts[k] === "string" && opts[k].trim() !== ""
    );
};

// trojan ss-opts.enabled: true 时 Concord 不支持的加密算法
const CONCORD_TROJAN_SS_UNSUPPORTED = new Set([
    "aes-192-gcm",
    "aes-192-ccm",
    "chacha8-ietf-poly1305",
    "xchacha8-ietf-poly1305"
]);

// 节点准入：丢弃 Concord 会隔离/拒绝构建的节点，避免策略组引用后整组拒绝连接
const concordNodeSupported = proxy => {
    const type = String(proxy.type || "").toLowerCase();
    if (CONCORD_NODE_TYPE_DROP.has(type)) return false;
    if (CONCORD_NETWORK_DROP.has(String(proxy.network || "").toLowerCase())) {
        return false;
    }

    // download-settings 位于 xhttp-opts 下；仅 restls-opts / tlsmirror-opts 含实际生效字段时才剔除
    const xhttp = isPlainObject(proxy["xhttp-opts"])
        ? proxy["xhttp-opts"]
        : {};
    const download = isPlainObject(xhttp["download-settings"])
        ? xhttp["download-settings"]
        : {};
    if (
        CONCORD_TLS_OPT_DROP.some(
            key => hasActiveTlsOpt(proxy, key) || hasActiveTlsOpt(download, key)
        )
    ) {
        return false;
    }

    if (type === "ss") {
        const plugin = String(proxy.plugin || "").toLowerCase();
        if (CONCORD_SS_PLUGIN_DROP.has(plugin)) return false;
        if (
            !CONCORD_SS_CIPHER_OK.has(
                String(proxy.cipher || "").toLowerCase()
            )
        ) {
            return false;
        }
    }

    if (type === "trojan" && isPlainObject(proxy["ss-opts"])) {
        const ssOpts = proxy["ss-opts"];
        if (ssOpts.enabled === true) {
            const method = String(ssOpts.method || "").trim().toLowerCase();
            if (CONCORD_TROJAN_SS_UNSUPPORTED.has(method)) return false;
        }
    }

    // REALITY 以 public-key 非空为启用；ws / httpupgrade 在 tls: true 且未启用 shadow-tls / jls 时
    // Concord 会忽略 reality-opts 退化为普通 TLS（与 mihomo 对齐），其余 ws / httpupgrade + reality-opts 组合剔除
    const reality = isPlainObject(proxy["reality-opts"])
        ? proxy["reality-opts"]
        : {};
    const network = String(proxy.network || "").toLowerCase();
    if (
        typeof reality["public-key"] === "string" &&
        reality["public-key"] !== "" &&
        (network === "ws" || network === "httpupgrade")
    ) {
        const tlsEnabled = type === "trojan" || proxy.tls === true;
        const stOpts = isPlainObject(proxy["shadow-tls-opts"])
            ? proxy["shadow-tls-opts"]
            : {};
        const hasShadowTls =
            (typeof stOpts.password === "string" && stOpts.password !== "") ||
            Number(stOpts.version || 0) !== 0;
        const jlsOpts = isPlainObject(proxy["jls-opts"])
            ? proxy["jls-opts"]
            : {};
        const hasJls =
            (typeof jlsOpts.username === "string" && jlsOpts.username !== "") ||
            (typeof jlsOpts.password === "string" && jlsOpts.password !== "");
        if (!tlsEnabled || hasShadowTls || hasJls) {
            return false;
        }
    }
    // Hysteria faketcp 不支持：内核取 obfs-protocol 优先、protocol 兜底
    if (type === "hysteria") {
        const proto = String(
            proxy["obfs-protocol"] || proxy.protocol || ""
        ).toLowerCase();
        if (proto === "faketcp") return false;
    }

    // hysteria2 启用 realm 时与 ports、dialer-proxy 互斥
    if (type === "hysteria2") {
        const realm = isPlainObject(proxy["realm-opts"])
            ? proxy["realm-opts"]
            : {};
        if (realm.enable === true) {
            if (String(proxy.ports || "").trim() !== "") return false;
            if (proxy["dialer-proxy"]) return false;
        }
    }

    // snell 协议约束：version 归一化后仅支持 1/2/3/4/6；v1/v2 不支持 UDP；v6 限制 PSK/userkey 字节长度并拒绝 simple-obfs
    if (type === "snell") {
        const hasVersion =
            proxy.version !== undefined &&
            proxy.version !== null &&
            String(proxy.version).trim() !== "";
        const rawVersion = hasVersion ? Number(proxy.version) : 0;
        if (!Number.isInteger(rawVersion) || rawVersion < 0) return false;
        const version =
            rawVersion === 0 ? 1 : rawVersion === 5 ? 4 : rawVersion;
        if (
            version !== 1 &&
            version !== 2 &&
            version !== 3 &&
            version !== 4 &&
            version !== 6
        ) {
            return false;
        }
        const obfs = isPlainObject(proxy["obfs-opts"])
            ? proxy["obfs-opts"]
            : {};
        const obfsMode =
            obfs.mode === undefined || obfs.mode === null
                ? ""
                : typeof obfs.mode === "string"
                  ? obfs.mode.trim().toLowerCase()
                  : null;
        if (obfsMode === null || !CONCORD_SNELL_OBFS_OK.has(obfsMode)) {
            return false;
        }
        if ((version === 1 || version === 2) && proxy.udp === true) {
            return false;
        }
        if (version === 6) {
            const pskLen = utf8Bytes(String(proxy.psk || ""));
            if (pskLen < 12 || pskLen > 255) return false;
            if (utf8Bytes(String(proxy.userkey || "")) > 255) return false;
            if (obfsMode === "tls" || obfsMode === "http") return false;
        }
    }

    // shadowquic 仅支持 QUIC v1，quic-versions 缺失 v1 或含未知值时剔除
    if (type === "shadowquic" && proxy["quic-versions"] !== undefined) {
        const rawVersions = Array.isArray(proxy["quic-versions"])
            ? proxy["quic-versions"]
            : typeof proxy["quic-versions"] === "string"
              ? [proxy["quic-versions"]]
              : null;
        if (rawVersions === null) return false;
        if (rawVersions.length > 0) {
            let hasV1 = false;
            for (const item of rawVersions) {
                if (typeof item !== "string") return false;
                const norm = item.trim().toLowerCase().replace(/_/g, "-");
                if (
                    norm === "v1" ||
                    norm === "1" ||
                    norm === "rfc9000" ||
                    norm === "rfc-9000"
                ) {
                    hasV1 = true;
                } else if (
                    norm !== "v2" &&
                    norm !== "2" &&
                    norm !== "rfc9369" &&
                    norm !== "rfc-9369"
                ) {
                    return false;
                }
            }
            if (!hasV1) return false;
        }
    }

    return true;
};

// 折叠映射键名：ASCII 小写并将 "_" 转为 "-"
const foldKeys = obj => {
    if (!isPlainObject(obj)) return;
    Object.keys(obj).forEach(key => {
        const canonical = String(key).toLowerCase().replace(/_/g, "-");
        if (canonical === key) return;
        if (!(canonical in obj)) {
            obj[canonical] = obj[key];
        }
        delete obj[key];
    });
};

// 节点字段规范化：转换兼容字段，移除 Concord 不支持的字段
const concordNormalizeNode = proxy => {
    // 变体键归一：Concord 解析节点时折叠大写与 "_" -> "-"，脚本后续按连字符小写匹配；
    // 先归一顶层及常见选项子对象键，避免 ws_path / client_fingerprint / reality_opts 等漏检
    foldKeys(proxy);
    [
        "xhttp-opts",
        "reality-opts",
        "realm-opts",
        "obfs-opts",
        "ss-opts",
        "plugin-opts",
        "ip-stack",
        "amnezia-wg-option",
        "restls-opts",
        "tlsmirror-opts",
        "shadow-tls-opts",
        "jls-opts"
    ].forEach(sub => {
        if (isPlainObject(proxy[sub])) foldKeys(proxy[sub]);
    });
    if (
        isPlainObject(proxy["xhttp-opts"]) &&
        isPlainObject(proxy["xhttp-opts"]["download-settings"])
    ) {
        const ds = proxy["xhttp-opts"]["download-settings"];
        foldKeys(ds);
        ["restls-opts", "tlsmirror-opts", "reality-opts"].forEach(sub => {
            if (isPlainObject(ds[sub])) foldKeys(ds[sub]);
        });
    }

    if (typeof proxy.type === "string") proxy.type = proxy.type.toLowerCase();
    if (typeof proxy.plugin === "string") {
        proxy.plugin = proxy.plugin.toLowerCase();
    }
    // Concord 校验 ss 加密算法区分大小写，统一转为小写
    if (proxy.type === "ss" && typeof proxy.cipher === "string") {
        proxy.cipher = proxy.cipher.toLowerCase();
    }
    if (
        proxy.type === "trojan" &&
        isPlainObject(proxy["ss-opts"]) &&
        typeof proxy["ss-opts"].method === "string"
    ) {
        proxy["ss-opts"].method = proxy["ss-opts"].method.toLowerCase();
    }

    // 将 ws-path / ws-headers 规范化为 ws-opts
    if (
        proxy["ws-path"] !== undefined ||
        proxy["ws-headers"] !== undefined
    ) {
        const opts = isPlainObject(proxy["ws-opts"])
            ? proxy["ws-opts"]
            : {};
        if (proxy["ws-path"] !== undefined && opts.path === undefined) {
            opts.path = proxy["ws-path"];
        }
        if (
            proxy["ws-headers"] !== undefined &&
            opts.headers === undefined
        ) {
            opts.headers = proxy["ws-headers"];
        }
        proxy["ws-opts"] = opts;
        delete proxy["ws-path"];
        delete proxy["ws-headers"];
    }

    // 非 map 的 smux 无效，删除
    if ("smux" in proxy && !isPlainObject(proxy.smux)) delete proxy.smux;

    // 规范化 chrome_* 下划线变体与 randomized；chrome120 为 Concord 有效指纹，保留不动
    const normalizeFpField = target => {
        if (!isPlainObject(target)) return;
        const fp = target["client-fingerprint"];
        if (typeof fp !== "string") return;
        if (/^chrome_/i.test(fp)) target["client-fingerprint"] = "chrome";
        else if (fp.toLowerCase() === "randomized") {
            target["client-fingerprint"] = "random";
        }
    };
    normalizeFpField(proxy);

    // 同步规范化 xhttp download-settings 内的 client-fingerprint
    const xhttpOpts = isPlainObject(proxy["xhttp-opts"])
        ? proxy["xhttp-opts"]
        : {};
    if (isPlainObject(xhttpOpts["download-settings"])) {
        normalizeFpField(xhttpOpts["download-settings"]);
    }

    // shadowquic：Concord 不支持 zero-rtt，移除该字段
    if (proxy.type === "shadowquic") {
        delete proxy["zero-rtt"];
    }

    // snell：obfs-opts.mode 统一转小写；mode/userkey 仅 v6 有效
    if (proxy.type === "snell") {
        if (
            isPlainObject(proxy["obfs-opts"]) &&
            typeof proxy["obfs-opts"].mode === "string"
        ) {
            proxy["obfs-opts"].mode = proxy["obfs-opts"].mode
                .trim()
                .toLowerCase();
        }
        if (Number(proxy.version) !== 6) {
            delete proxy.mode;
            delete proxy.userkey;
        }
    }

    // wireguard / masque / openvpn：ip-stack.congestion-controller 为 bbr3 时回退为 bbr；
    // remote-dns-resolve 仅支持 UDP/TCP DNS，过滤不支持的上游条目
    if (CONCORD_TUN_PROXY_TYPES.has(proxy.type)) {
        const ipStack = proxy["ip-stack"];
        if (
            isPlainObject(ipStack) &&
            typeof ipStack["congestion-controller"] === "string" &&
            ipStack["congestion-controller"].trim().toLowerCase() === "bbr3"
        ) {
            ipStack["congestion-controller"] = "bbr";
        }
        if (typeof proxy.dns === "string") {
            if (!isUdpOrTcpDns(proxy.dns)) delete proxy.dns;
        } else if (Array.isArray(proxy.dns)) {
            const filteredDns = proxy.dns.filter(
                item => typeof item === "string" && isUdpOrTcpDns(item)
            );
            if (filteredDns.length > 0) proxy.dns = filteredDns;
            else delete proxy.dns;
        }
    }

    // amnezia v3 / v3.1 不应用的子键删除
    const amnezia = proxy["amnezia-wg-option"];
    if (isPlainObject(amnezia)) {
        const ver = Number(amnezia.version);
        if (ver === 3 || ver === 3.1) {
            CONCORD_AMNEZIA_DROP.forEach(key => delete amnezia[key]);
        }
    }
};

// dialer-proxy 引用校验：先按改名表同步重定向，排除虚拟出站与非出站内建名（含 GLOBAL）及悬空引用；
// 仅在 mesh.tailscale.enable === true 时放行 TAILSCALE；同步校正 ntp.dialer-proxy 与 mesh.tailscale.dialer-proxy（禁止指向 TAILSCALE）；
// 通过 proxy+group 统一有向图 DFS 断开节点间成环与任意多跳跨组环
const concordFixDialers = (
    params,
    groups,
    proxyRenames = new Map(),
    tailscaleEnabled = false
) => {
    const proxies = params.proxies;
    const outboundProxyNames = proxies
        .filter(
            proxy =>
                proxy &&
                proxy.name &&
                proxy.type !== "reject" &&
                proxy.type !== "dns" &&
                proxy.type !== "rematch"
        )
        .map(proxy => proxy.name);

    const known = new Set([
        ...outboundProxyNames,
        ...groups.map(group => group.name),
        ...[...BUILTIN_POLICIES].filter(isOutboundBuiltin),
        ...(tailscaleEnabled ? ["TAILSCALE"] : [])
    ]);

    proxies.forEach(proxy => {
        const raw = proxy["dialer-proxy"];
        if (raw === undefined) return;
        if (typeof raw !== "string") {
            delete proxy["dialer-proxy"];
            return;
        }
        const trimmed = raw.trim();
        if (trimmed === "") {
            delete proxy["dialer-proxy"];
            return;
        }
        const resolved = proxyRenames.get(trimmed) || trimmed;
        if (known.has(resolved)) {
            proxy["dialer-proxy"] = resolved;
        } else {
            delete proxy["dialer-proxy"];
        }
    });

    const sanitizeExternalDialer = (obj, forbidTailscale = false) => {
        if (!isPlainObject(obj)) return;
        Object.keys(obj).forEach(key => {
            if (key.toLowerCase().replace(/_/g, "-") !== "dialer-proxy") return;
            const raw = obj[key];
            if (typeof raw !== "string" || raw.trim() === "") {
                if (raw !== undefined && raw !== "") delete obj[key];
                return;
            }
            const trimmed = raw.trim();
            const resolved = proxyRenames.get(trimmed) || trimmed;
            if (
                (!forbidTailscale || resolved !== "TAILSCALE") &&
                known.has(resolved)
            ) {
                obj[key] = resolved;
            } else {
                delete obj[key];
            }
        });
    };

    sanitizeExternalDialer(params.ntp, false);
    if (isPlainObject(params.mesh)) {
        sanitizeExternalDialer(params.mesh.tailscale, true);
    }

    const byName = new Map(proxies.map(proxy => [proxy.name, proxy]));
    const groupByName = new Map(groups.map(group => [group.name, group]));
    const selectTargetOf = group => {
        const members = group.proxies || [];
        const def = group["default-selected"];
        if (typeof def === "string" && members.includes(def)) {
            return def;
        }
        return members.length > 0 ? members[0] : null;
    };
    const groupNextTargets = (group, isDirectFromProxy) => {
        const members = group.proxies || [];
        if (group.type === "url-test" || group.type === "smart") {
            return members;
        }
        const chosen = selectTargetOf(group);
        if (!isDirectFromProxy) {
            return chosen !== null ? [chosen] : [];
        }
        const out = [...members];
        if (chosen !== null && !out.includes(chosen)) out.push(chosen);
        return out;
    };

    // 统一有向图 DFS：在 proxy <-> group 混合路径上检测回边，每轮断开环上最早可达的 proxy.dialer-proxy 并重检直至无环
    let brokeCycle;
    do {
        brokeCycle = false;
        const visited = new Set();
        const onStack = new Set();
        const stack = [];

        const dfs = (node, fromProxy) => {
            if (brokeCycle) return;
            if (onStack.has(node)) {
                const cycleStart = stack.indexOf(node);
                for (let i = cycleStart; i < stack.length; i++) {
                    const p = byName.get(stack[i]);
                    if (p && p["dialer-proxy"] !== undefined) {
                        delete p["dialer-proxy"];
                        brokeCycle = true;
                    }
                }
                return;
            }
            const visitKey = `${node}\0${fromProxy ? 1 : 0}`;
            if (visited.has(visitKey)) return;

            onStack.add(node);
            stack.push(node);

            const proxy = byName.get(node);
            if (proxy) {
                const next = proxy["dialer-proxy"];
                if (typeof next === "string" && next !== "") {
                    dfs(next, true);
                }
            } else {
                const group = groupByName.get(node);
                if (group) {
                    for (const member of groupNextTargets(group, fromProxy)) {
                        if (brokeCycle) break;
                        dfs(member, false);
                    }
                }
            }

            stack.pop();
            onStack.delete(node);
            if (!brokeCycle) visited.add(visitKey);
        };

        for (const proxy of proxies) {
            if (brokeCycle) break;
            if (
                typeof proxy["dialer-proxy"] === "string" &&
                proxy["dialer-proxy"] !== ""
            ) {
                dfs(proxy.name, false);
            }
        }
    } while (brokeCycle);
};

// listeners / tunnels 引用校验：同步改名映射并清除悬空 proxy、GLOBAL、PASS/PASS-RULE 与已删 sub-rules 引用，避免内核拒载
const concordFixInbounds = (
    params,
    proxyRenames = new Map(),
    tailscaleEnabled = false
) => {
    const known = new Set([
        ...params.proxies.map(proxy => proxy.name),
        ...params["proxy-groups"].map(group => group.name),
        ...[...BUILTIN_POLICIES].filter(
            name =>
                name !== "RULES" &&
                name !== "GLOBAL" &&
                name !== "PASS" &&
                name !== "PASS-RULE"
        ),
        ...(tailscaleEnabled ? ["TAILSCALE"] : [])
    ]);

    const resolveProxy = name => {
        if (typeof name !== "string") return null;
        const trimmed = name.trim();
        if (trimmed === "") return null;
        const resolved = proxyRenames.get(trimmed) || trimmed;
        return known.has(resolved) ? resolved : null;
    };

    if (Array.isArray(params.listeners)) {
        params.listeners.forEach(listener => {
            if (!isPlainObject(listener)) return;
            Object.keys(listener).forEach(key => {
                const lower = key.toLowerCase();
                if (lower === "rule") {
                    // 脚本不生成且已删除 sub-rules，任何非空 rule 都会触发拒载
                    delete listener[key];
                } else if (lower === "proxy") {
                    const resolved = resolveProxy(listener[key]);
                    if (resolved) listener[key] = resolved;
                    else delete listener[key];
                }
            });
        });
    }

    if (Array.isArray(params.tunnels)) {
        params.tunnels = params.tunnels.map(item => {
            if (typeof item === "string") {
                const parts = item.split(",");
                if (parts.length >= 4) {
                    const head = parts.slice(0, 3);
                    const rawProxy = parts.slice(3).join(",").trim();
                    if (rawProxy !== "") {
                        const resolved = resolveProxy(rawProxy);
                        if (resolved) {
                            return [...head, resolved].join(",");
                        }
                        return head.join(",");
                    }
                }
                return item;
            }
            if (isPlainObject(item)) {
                Object.keys(item).forEach(key => {
                    if (key.toLowerCase() === "proxy") {
                        const resolved = resolveProxy(item[key]);
                        if (resolved) item[key] = resolved;
                        else delete item[key];
                    }
                });
            }
            return item;
        });
    }
};

// hosts 清洗：非法键/值、多值非全 IP、自映射、别名环会被 Concord 拒载或跳过。
// lan 值与指向已删条目的别名合法，保留
const concordCleanHosts = hosts => {
    const validKey = key =>
        key !== "" &&
        !key.startsWith(".") &&
        !key.endsWith(".") &&
        !/\s/.test(key);
    const itemsOf = value => {
        const list = Array.isArray(value) ? value : [value];
        if (
            list.length === 0 ||
            list.some(
                item =>
                    (typeof item !== "string" &&
                        typeof item !== "number" &&
                        typeof item !== "boolean") ||
                    String(item).trim() === ""
            )
        ) {
            return null;
        }
        return list.map(item => String(item).trim());
    };

    const deleted = new Set();
    const alias = new Map();
    const activeKeys = new Set();
    const lowerKeys = new Map();
    Object.keys(hosts).forEach(key => {
        const lower = key.toLowerCase();
        if (!lowerKeys.has(lower)) lowerKeys.set(lower, []);
        lowerKeys.get(lower).push(key);
    });

    Object.keys(hosts).forEach(key => {
        const lower = key.toLowerCase();
        const items = itemsOf(hosts[key]);
        if (
            !validKey(key) ||
            items === null ||
            (items.length > 1 && items.some(item => !isIp(item)))
        ) {
            deleted.add(key);
            return;
        }
        activeKeys.add(lower);
        if (items.length === 1) {
            const value = items[0];
            if (value === "lan" || isIp(value) || value.startsWith("script:")) {
                return;
            }
            if (value.includes(":") || value.toLowerCase() === lower) {
                deleted.add(key);
                if (
                    (lowerKeys.get(lower) || []).every(
                        origKey => origKey === key || deleted.has(origKey)
                    )
                ) {
                    activeKeys.delete(lower);
                }
                return;
            }
            alias.set(lower, value.toLowerCase());
        }
    });

    // 模拟 Concord DomainTrie 查找顺序：精确匹配 → 单级 * 通配（精确段多者优先）→ 最长 +. 后缀通配
    const lookupHostKey = target => {
        if (activeKeys.has(target)) return target;
        const tLabels = target.split(".");
        let bestWild = null;
        let bestExact = -1;
        for (const k of activeKeys) {
            if (!k.includes("*") || k.startsWith("+.")) continue;
            const kLabels = k.split(".");
            if (kLabels.length !== tLabels.length) continue;
            let exact = 0;
            let matched = true;
            for (let i = 0; i < kLabels.length; i++) {
                if (kLabels[i] === tLabels[i]) exact++;
                else if (kLabels[i] !== "*") {
                    matched = false;
                    break;
                }
            }
            if (matched && exact > bestExact) {
                bestExact = exact;
                bestWild = k;
            }
        }
        if (bestWild !== null) return bestWild;
        for (let i = 0; i < tLabels.length; i++) {
            const candidate = "+." + tLabels.slice(i).join(".");
            if (activeKeys.has(candidate)) return candidate;
        }
        return undefined;
    };

    // 别名环检测（含 *. / +. 通配别名环，迭代至不动点避免删环后暴露新通配环；大小写重键全部同步删除）
    let removed;
    do {
        removed = false;
        alias.forEach((target, start) => {
            if (!activeKeys.has(start)) return;
            const chain = [start];
            const onChain = new Set([start]);
            let cur = lookupHostKey(target);
            while (cur !== undefined && activeKeys.has(cur)) {
                if (onChain.has(cur)) {
                    for (let i = chain.indexOf(cur); i < chain.length; i++) {
                        const k = chain[i];
                        (lowerKeys.get(k) || []).forEach(origKey =>
                            deleted.add(origKey)
                        );
                        activeKeys.delete(k);
                        removed = true;
                    }
                    break;
                }
                if (!alias.has(cur)) break;
                onChain.add(cur);
                chain.push(cur);
                cur = lookupHostKey(alias.get(cur));
            }
        });
    } while (removed);

    deleted.forEach(key => delete hosts[key]);
};

function main(params, profileName) {
    if (!params || typeof params !== "object") params = {};
    if (!Array.isArray(params.proxies)) params.proxies = [];

    // 内核要求节点名非空且唯一，空名或 name 非字符串会让整份配置启动失败，直接丢弃
    params.proxies = params.proxies.filter(
        proxy =>
            proxy &&
            typeof proxy.name === "string" &&
            proxy.name !== ""
    );

    // ── 字段净化：节点准入与规范化 ──
    // 先规范化再准入，变体键与大小写差异不会漏过检查；
    // 不支持的节点先行丢弃，后续地区统计、组生成与 DNS 引用校验自然将其排除
    params.proxies.forEach(concordNormalizeNode);
    params.proxies = params.proxies.filter(concordNodeSupported);

    // proxy-providers 订阅的节点在内核运行时才拉取，预处理脚本无法读取节点列表来生成地区组与过滤规则；
    // 不支持该形态，直接拒绝生成
    if (
        isPlainObject(params["proxy-providers"]) &&
        Object.keys(params["proxy-providers"]).length > 0
    ) {
        throw new Error(
            "[ConcordRule.js] 检测到 proxy-providers 订阅。本脚本需在预处理阶段读取节点列表以动态生成 23 地区组并过滤信息节点，不支持 proxy-providers 形态；请改用节点平铺订阅，或将订阅转换为标准 Clash 节点列表后导入。"
        );
    }

    // 记住面板手动选择与 fake-ip 缓存；订阅已设置的项以订阅为准，移除 Concord 不支持的 smart-collector-size
    params.profile = Object.assign(
        { "store-selected": true, "store-fake-ip": true },
        isPlainObject(params.profile) ? params.profile : {}
    );
    delete params.profile["smart-collector-size"];

    // 订阅原始 rule-providers 快照：判断 rule-set: 依赖是否确有定义，须在下方覆写前读取
    const subRuleProviders = isPlainObject(params["rule-providers"])
        ? Object.assign({}, params["rule-providers"])
        : {};

    const basicOptions = {
        "unified-delay": true,
        "tcp-concurrent": TCP_CONCURRENT,
        // 不匹配进程名：省掉每条连接的进程查找
        "find-process-mode": "off",
        // 全量规则均使用 .mrs rule-providers，关闭 Geo 数据库后台自动更新（Concord 无本地文件时也会调度下载）
        "geo-auto-update": false,
        // TCP 保活（秒）：平衡移动端电量与 NAT 会话活性，避免被中间网关静默重置
        "keep-alive-idle": 300,
        "keep-alive-interval": 30
    };
    // IPv6 默认开启；订阅显式关闭则尊重（纯 IPv4 下双栈重试与 AAAA fake-ip 有兼容问题）
    const ipv6Enabled = params.ipv6 !== false;
    params.ipv6 = ipv6Enabled;
    Object.assign(params, basicOptions);
    // 清除全局指纹字段，改在节点级按协议补全 client-fingerprint
    delete params["global-client-fingerprint"];

    params.sniffer = {
        enable: true,
        "force-dns-mapping": true,
        // 纯 IP 流量强制嗅探：应用绕过系统 DNS 直连 IP 时，从 TLS SNI / HTTP Host 还原域名参与分流，避免兜底误判
        "parse-pure-ip": true,
        "override-destination": true,
        sniff: {
            HTTP: {
                ports: [80, "8080-8880"]
            },
            TLS: {
                ports: [443, 8443]
            },
            QUIC: {
                ports: [443, 8443]
            }
        },
        "skip-domain": [
            // 仅豁免米家与 Apple Push（APNs）：Concord 对含空格的 "Mijia Cloud" 会在域名校验阶段直接跳过嗅探，
            // 保留该条目以与 Clash 配置保持兼容
            "Mijia Cloud",
            "+.push.apple.com"
        ],
        // 跳过回环与局域网私网段（不含 fake-ip 使用的 198.18.0.0/15 与 fc00::/7），避免覆写目标绕过私网与回环规则
        "skip-dst-address": [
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
        ]
    };

    // 过滤节点名中的信息类条目（剩余流量、到期时间、群链接等）
    const excludeFilter =
        "(?i)(剩余|官网|套餐|已用|到期|过期|重置|更新|刷新|订阅|通知|公告|本站|网址|客服|售后|教程|工单|续费|发布页|欢迎|Expir(e|y|ation)|Traffic|Reset|(可用|查询|超出|总)流量|流量([:：]|\\s*(可用|耗尽|不足|提醒|查询|统计|清零))|有效(期|至|时间)|时间[:：]|(最新|发布|永久|备用)(地址|域名)|(地址|域名)[:：]|(QQ|TG|Telegram|电报|微信|交流|官方|用户|备用|讨论|聊天|反馈|吹水|福利)\\s*群|(^|[^一-龥])群([:：|｜\\s]|$)|[加入进]群|群聊|群号|群组|群链接|(TG|Telegram|电报|官方|备用)\\s*频道|频道[:：]|加入(我们|TG|电报|频道|Telegram|QQ)|失联|防走丢|(^|[^A-Za-z0-9])(Renew(al|ed|s)?|\\d+\\s*Days?|(Data|Used|Left|Remain(ing)?|Quota)\\s*[:：\\s]*\\d+(\\.\\d+)?\\s*[MGT]B?|\\d+(\\.\\d+)?\\s*(MB|GB|TB)\\s*[/|｜]\\s*\\d+(\\.\\d+)?\\s*(MB|GB|TB))([^A-Za-z0-9]|$)|^\\s*\\d+(\\.\\d+)?\\s*[MGT]B?\\s*[/|｜]\\s*\\d+(\\.\\d+)?\\s*[MGT]B?\\s*$)";

    const QURE_ICON_BASE =
        `${CDN_PREFIX}/Koolson/Qure@4ec0bc969be9b0c12356f483a069cf02f9806c23/IconSet/Color`;
    const qureIcon = name => `${QURE_ICON_BASE}/${name}`;

    const FLAG_ICON_BASE =
        `${CDN_PREFIX}/open-assets-hub/country-flag-collection@645795fc97c0e90b57fd2796653b79428e2a5cec/circle/128`;
    const flagIcon = code => `${FLAG_ICON_BASE}/${code}.png`;

    // 地区匹配表：regex（不区分大小写）、codeRegex（区分大小写）、codeExclude（排除词）
    const regions = [
        {
            name: "香港",
            regex: "(?i)(香港|九龙|九龍|荃湾|荃灣|🇭🇰|(^|[^A-Za-z])HKG?([^A-Za-z]|$)|Hong[ -]?Kong|Kowloon|Tsuen[ -]?Wan)",
            icon: flagIcon("hk")
        },
        {
            name: "日本",
            regex: "(?i)(日本|东京|東京|大阪|名古屋|福冈|福岡|札幌|京都|冲绳|沖繩|埼玉|千叶|千葉|🇯🇵|(^|[^A-Za-z])JPN?([^A-Za-z]|$)|Japan|Tokyo|Osaka|Narita|Haneda|Kyoto|Fukuoka|Nagoya|Sapporo|Okinawa)",
            icon: flagIcon("jp")
        },
        {
            name: "新加坡",
            regex: "(?i)(新加坡|狮城|獅城|🇸🇬|(^|[^A-Za-z])SGP?([^A-Za-z]|$)|Singapore)",
            icon: flagIcon("sg")
        },
        {
            name: "台湾",
            regex: "(?i)(台湾|台灣|臺灣|台北|臺北|新北|桃园|桃園|台中|臺中|台南|臺南|高雄|新竹|🇹🇼|(^|[^A-Za-z])TWN?([^A-Za-z]|$)|Taiwan|Taipei|Kaohsiung|Taichung|Hsinchu|Taoyuan|Tainan)",
            icon: flagIcon("tw")
        },
        {
            name: "美国",
            regex: "(?i)(美国|美國|美西|美东|美東|加州|达拉斯|達拉斯|芝加哥|拉斯维加斯|拉斯維加斯|洛杉矶|洛杉磯|圣何塞|聖何塞|圣荷西|聖荷西|旧金山|舊金山|硅谷|矽谷|圣克拉拉|聖克拉拉|西雅图|西雅圖|纽约|紐約|波特兰|波特蘭|俄勒冈|俄勒岡|弗吉尼亚|弗吉尼亞|维吉尼亚|維吉尼亞|阿什本|迈阿密|邁阿密|亚特兰大|亞特蘭大|凤凰城|鳳凰城|休斯顿|休斯頓|丹佛|纽瓦克|紐瓦克|华盛顿|華盛頓|波士顿|波士頓|🇺🇸|(^|[^A-Za-z])(USA?|SFO|LAX|SJC|NYC)([^A-Za-z]|$)|United[ -]?States|California|Los[ -]?Angeles|San[ -]?Jose|San[ -]?Francisco|Silicon[ -]?Valley|Santa[ -]?Clara|New[ -]?York|Seattle|Dallas|Chicago|Fremont|Phoenix|Denver|Atlanta|Miami|Las[ -]?Vegas|Portland|Oregon|Ashburn|Virginia|Houston|Newark|Washington|Boston)",
            icon: flagIcon("us")
        },
        {
            name: "韩国",
            regex: "(?i)(韩国|韓國|南韩|南韓|首尔|首爾|釜山|仁川|春川|🇰🇷|(^|[^A-Za-z0-9])(KR|KOR)([^A-Za-z]|$)|Korea|Seoul|Busan|Incheon|Chuncheon)",
            icon: flagIcon("kr")
        },
        {
            name: "英国",
            regex: "(?i)(英国|英國|伦敦|倫敦|曼彻斯特|曼徹斯特|爱丁堡|愛丁堡|🇬🇧|(^|[^A-Za-z0-9])(UK|GB|GBR)([^A-Za-z]|$)|United[ -]?Kingdom|England|London|Manchester|Edinburgh)",
            icon: flagIcon("gb")
        },
        {
            name: "德国",
            regex: "(?i)(德国|德國|法兰克福|法蘭克福|柏林|慕尼黑|杜塞尔多夫|杜塞爾多夫|纽伦堡|紐倫堡|汉堡|漢堡|🇩🇪|(^|[^A-Za-z0-9])(DEU|DE-FRA)([^A-Za-z]|$)|Germany|Frankfurt|Berlin|Munich|Düsseldorf|Dusseldorf|Nuremberg|Hamburg)",
            codeRegex: "(^|[^A-Za-z0-9])DE([^A-Za-z]|$)",
            codeExclude: "(?i)Rio[ -]?de[ -]?Janeiro",
            icon: flagIcon("de")
        },
        {
            name: "荷兰",
            regex: "(?i)(荷兰|荷蘭|阿姆斯特丹|鹿特丹|🇳🇱|(^|[^A-Za-z0-9])(NL|NLD)([^A-Za-z]|$)|Netherlands|Amsterdam|Rotterdam)",
            icon: flagIcon("nl")
        },
        {
            name: "法国",
            regex: "(?i)(法国|法國|巴黎|马赛|馬賽|里昂|🇫🇷|(^|[^A-Za-z0-9])FR([^A-Za-z]|$)|France|Paris|Marseille|Lyon)",
            codeRegex: "(^|[^A-Za-z0-9])FRA([^A-Za-z]|$)",
            codeExclude: "(?i)(德国|德國|法兰克福|法蘭克福|🇩🇪|Germany|Frankfurt|(^|[^A-Za-z0-9])DEU?([^A-Za-z]|$))",
            icon: flagIcon("fr")
        },
        {
            name: "加拿大",
            regex: "(?i)(加拿大|多伦多|多倫多|温哥华|溫哥華|蒙特利尔|蒙特利爾|卡尔加里|卡爾加里|🇨🇦|(^|[^A-Za-z0-9])CAN([^A-Za-z]|$)|Canada|Toronto|Vancouver|Montreal|Calgary)",
            codeRegex: "(^|[^A-Za-z0-9])CA([^A-Za-z]|$)",
            codeExclude: "(?i)(美国|美國|美西|美东|美東|加州|洛杉矶|洛杉磯|圣何塞|聖何塞|圣荷西|聖荷西|旧金山|舊金山|硅谷|矽谷|圣克拉拉|聖克拉拉|🇺🇸|(^|[^A-Za-z])(USA?|SFO|LAX|SJC)([^A-Za-z]|$)|United[ -]?States|California|Los[ -]?Angeles|San[ -]?Jose|Silicon[ -]?Valley|Fremont|San[ -]?Francisco|Santa[ -]?Clara)",
            icon: flagIcon("ca")
        },
        {
            name: "澳大利亚",
            regex: "(?i)(澳大利亚|澳大利亞|澳洲|悉尼|雪梨|墨尔本|墨爾本|布里斯班|珀斯|阿德莱德|阿德萊德|🇦🇺|(^|[^A-Za-z0-9])AUS?([^A-Za-z]|$)|Australia|Sydney|Melbourne|Brisbane|Perth|Adelaide)",
            icon: flagIcon("au")
        },
        {
            name: "马来西亚",
            regex: "(?i)(马来西亚|馬來西亞|吉隆坡|新山|赛城|賽城|🇲🇾|(^|[^A-Za-z0-9])MYS([^A-Za-z]|$)|Malaysia|Kuala[ -]?Lumpur|Johor[ -]?Bahru|Cyberjaya)",
            codeRegex: "(^|[^A-Za-z0-9])MY([^A-Za-z]|$)",
            icon: flagIcon("my")
        },
        {
            name: "泰国",
            regex: "(?i)(泰国|泰國|曼谷|清迈|清邁|芭堤雅|芭提雅|🇹🇭|Thailand|Bangkok|Pattaya|Chiang[ -]?Mai|(^|[^A-Za-z0-9])THA([^A-Za-z]|$))",
            codeRegex: "(^|[^A-Za-z0-9])TH([^A-Za-z]|$)",
            icon: flagIcon("th")
        },
        {
            name: "越南",
            regex: "(?i)(越南|河内|河內|胡志明|🇻🇳|(^|[^A-Za-z0-9])(VN|VNM)([^A-Za-z]|$)|Viet[ -]?Nam|Hanoi|Ho[ -]?Chi[ -]?Minh)",
            icon: flagIcon("vn")
        },
        {
            name: "菲律宾",
            regex: "(?i)(菲律宾|菲律賓|马尼拉|馬尼拉|宿务|宿霧|🇵🇭|(^|[^A-Za-z0-9])PH([^A-Za-z]|$)|Philippines|Manila|Cebu)",
            codeRegex: "(^|[^A-Za-z0-9])PHL([^A-Za-z]|$)",
            codeExclude: "(?i)(美国|美國|🇺🇸|(^|[^A-Za-z])USA?([^A-Za-z]|$)|United[ -]?States|Philadelphia)",
            icon: flagIcon("ph")
        },
        {
            name: "印度尼西亚",
            regex: "(?i)(印度尼西亚|印度尼西亞|印尼|雅加达|雅加達|泗水|🇮🇩|Indonesia|Jakarta|Surabaya|(^|[^A-Za-z0-9])IDN([^A-Za-z]|$))",
            codeRegex: "(^|[^A-Za-z0-9])ID([^A-Za-z:=：]|$)",
            codeExclude: "(?i)(Node|Server|Relay|Proxy|User|Client|Line|Group|Device|Account|Host)[ _-]+ID([^A-Za-z]|$)",
            icon: flagIcon("id")
        },
        {
            name: "印度",
            regex: "(?i)(印度([^尼]|$)|新德里|孟买|孟買|班加罗尔|班加羅爾|金奈|海得拉巴|🇮🇳|(^|[^A-Za-z0-9])India([^A-Za-z]|$)|Mumbai|(New[ -]?)?Delhi|Bangalore|Chennai|Hyderabad)",
            codeRegex: "(^|[^A-Za-z0-9])(IN|IND)([^A-Za-z]|$)",
            codeExclude: "(?i)((Relay|Direct|Made|Server|Node|Proxy|Fast)[ _-]+IN([^A-Za-z]|$)|美国|美國|🇺🇸|(^|[^A-Za-z])USA?([^A-Za-z]|$)|United[ -]?States|Indiana|Indianapolis)",
            icon: flagIcon("in")
        },
        {
            name: "土耳其",
            regex: "(?i)(土耳其|伊斯坦布尔|伊斯坦布爾|安卡拉|🇹🇷|(^|[^A-Za-z0-9])TUR([^A-Za-z]|$)|Turkey|T[üu]rk[iİı]ye|[Iİ]stanbul|Ankara)",
            // 大小写敏感：仅匹配大写 TR，并排除易与英文词冲突的大写未入表 ISO-2 国码（PT 豁免 禁/止/持 前缀防误杀 禁止PT/支持PT）
            codeRegex: "^(?!.*(?:(?:^|[^A-Za-z0-9])(?:NO|AT|IT|IS|BE)(?:[^A-Za-z]|$)|(?:^|[^A-Za-z0-9禁止持])PT(?:[^A-Za-z]|$))).*(^|[^A-Za-z0-9])TR([^A-Za-z]|$)",
            // 结合 excludeOtherRegions: true 自动排除全部其余 22 个入表地区，此处仅维护常见未入表国家/城市/旗帜与无歧义 ISO 码
            codeExclude: "(?i)(瑞士|苏黎世|蘇黎世|日内瓦|日內瓦|瑞典|斯德哥尔摩|斯德哥爾摩|俄罗斯|俄羅斯|俄国|俄國|莫斯科|圣彼得堡|聖彼得堡|意大利|義大利|米兰|米蘭|罗马|羅馬|挪威|奥斯陆|奧斯陸|芬兰|芬蘭|赫尔辛基|赫爾辛基|波兰|波蘭|华沙|華沙|捷克|布拉格|奥地利|奧地利|维也纳|維也納|西班牙|马德里|馬德里|巴塞罗那|巴塞隆納|葡萄牙|里斯本|墨西哥|智利|南非|以色列|特拉维夫|特拉維夫|乌克兰|烏克蘭|基辅|基輔|爱尔兰|愛爾蘭|都柏林|卢森堡|盧森堡|罗马尼亚|羅馬尼亞|比利时|比利時|丹麦|丹麥|冰岛|冰島|匈牙利|希腊|希臘|保加利亚|保加利亞|新西兰|新西蘭|纽西兰|紐西蘭|哥伦比亚|哥倫比亞|秘鲁|秘魯|哈萨克斯坦|哈薩克斯坦|巴基斯坦|尼日利亚|尼日利亞|埃及|沙特|澳门|澳門|柬埔寨|🇨🇭|🇸🇪|🇷🇺|🇮🇹|🇳🇴|🇫🇮|🇵🇱|🇨🇿|🇦🇹|🇪🇸|🇵🇹|🇲🇽|🇨🇱|🇿🇦|🇮🇱|🇺🇦|🇮🇪|🇱🇺|🇷🇴|🇧🇪|🇩🇰|🇮🇸|🇭🇺|🇬🇷|🇧🇬|🇳🇿|🇨🇴|🇵🇪|🇰🇿|🇵🇰|🇳🇬|🇪🇬|🇸🇦|🇲🇴|🇰🇭|Switzerland|Z[üu]rich|Geneva|Sweden|Stockholm|Russia|Moscow|Italy|Milan|Rome|Norway|Oslo|Finland|Helsinki|Poland|Warsaw|Czech(ia)?|Prague|Austria|Vienna|Spain|Madrid|Barcelona|Portugal|Lisbon|Mexico|Chile|Santiago|South[ -]?Africa|Johannesburg|Israel|Tel[ -]?Aviv|Ukraine|Kyiv|Kiev|Ireland|Dublin|Luxembourg|Romania|Bucharest|Belgium|Brussels|Denmark|Copenhagen|Iceland|Reykjavik|Hungary|Budapest|Greece|Athens|Bulgaria|Sofia|New[ -]?Zealand|Auckland|Colombia|Peru|Kazakhstan|Pakistan|Nigeria|Egypt|Saudi|Macau|Macao|Cambodia|(^|[^A-Za-z0-9])(CH|CHE|SE|SWE|RU|RUS|ITA|NOR|FI|FIN|PL|POL|CZ|CZE|AUT|ES|ESP|PRT|MX|MEX|CL|CHL|ZA|ZAF|IL|ISR|UA|UKR|IE|IRL|LU|LUX|RO|ROU|BEL|DK|DNK|ISL|HU|HUN|GR|GRC|BG|BGR|NZ|NZL|COL|PER|KZ|KAZ|PK|PAK|NG|NGA|EG|EGY|SA|SAU|MO|MAC|KH|KHM)([^A-Za-z]|$))",
            excludeOtherRegions: true,
            icon: flagIcon("tr")
        },
        {
            name: "阿联酋",
            regex: "(?i)(阿联酋|阿聯酋|迪拜|杜拜|阿布扎比|阿布達比|🇦🇪|(^|[^A-Za-z])(UAE|AE)([^A-Za-z]|$)|Emirates|Dubai|Abu[ -]?Dhabi)",
            icon: flagIcon("ae")
        },
        {
            name: "巴西",
            regex: "(?i)(巴西|圣保罗|聖保羅|里约|里約|🇧🇷|(^|[^A-Za-z0-9])BRA?([^A-Za-z]|$)|Brazil|Brasil|(Sao|São)[ -]?Paulo|Rio[ -]?de[ -]?Janeiro|(^|[^A-Za-z0-9])Rio([^A-Za-z]|$))",
            icon: flagIcon("br")
        },
        {
            name: "阿根廷",
            regex: "(?i)(阿根廷|布宜诺斯艾利斯|布宜諾斯艾利斯|🇦🇷|(^|[^A-Za-z0-9])ARG?([^A-Za-z]|$)|Argentina|Buenos[ -]?Aires)",
            icon: flagIcon("ar")
        },
        {
            name: "孟加拉",
            regex: "(?i)(孟加拉|孟加拉國|达卡|達卡|🇧🇩|(^|[^A-Za-z0-9])(BD|BGD)([^A-Za-z]|$)|Bangladesh|Dhaka)",
            icon: flagIcon("bd")
        }
    ];

    const apps = [
        { name: "AI", icon: "ChatGPT.png", defaultSelected: "美国" },
        { name: "Apple", icon: "Apple.png", defaultSelected: "直连" },
        { name: "GitHub", icon: "GitHub.png" },
        { name: "Google", icon: "Google_Search.png" },
        { name: "Microsoft", icon: "Microsoft.png", defaultSelected: "直连" },
        { name: "PayPal", icon: "PayPal.png" },
        { name: "Spotify", icon: "Spotify.png" },
        { name: "Steam", icon: "Steam.png" },
        { name: "Telegram", icon: "Telegram_X.png" },
        { name: "TikTok", icon: "TikTok_1.png" },
        { name: "TV", icon: "Netflix.png" },
        { name: "X", icon: "X.png" },
        { name: "YouTube", icon: "YouTube.png" }
    ];

    const OWN_GROUPS = [
        "代理",
        "静态",
        "直连",
        "兜底",
        ...apps.map(app => app.name)
    ];

    // mesh.tailscale 仅在显式 enable: true 时注册内建 TAILSCALE 出站
    const tailscaleEnabled =
        isPlainObject(params.mesh) &&
        isPlainObject(params.mesh.tailscale) &&
        params.mesh.tailscale.enable === true;

    // 内核中节点与策略组共享同一命名空间，且要求节点名唯一：与自建组/地区组/内建 outbound（含 TAILSCALE）重名的节点、
    // 以及订阅内的重名节点，都会让内核启动直接报错，这里抢先改名。须在地区统计、PROXY_NAMES 收集与
    // 组生成前完成；改名后的节点名照常参与地区分类（如 "节点·US" 仍命中 US 正则的独立 token 条件）
    const RESERVED_NAMES = new Set([
        ...OWN_GROUPS,
        ...regions.map(region => region.name),
        ...BUILTIN_POLICIES,
        "TAILSCALE"
    ]);

    const usedProxyNames = new Set();
    const proxyRenames = new Map();

    params.proxies.forEach(proxy => {
        let name = proxy.name;
        const originalName = name;

        if (RESERVED_NAMES.has(name) || usedProxyNames.has(name)) {
            const reservedHit = RESERVED_NAMES.has(name);
            let candidate = name;
            let suffix = 0;

            do {
                suffix++;
                candidate = reservedHit
                    ? "节点·" + name + (suffix > 1 ? "·" + suffix : "")
                    : name + "·" + suffix;
            } while (
                RESERVED_NAMES.has(candidate) ||
                usedProxyNames.has(candidate)
            );

            name = candidate;
            proxy.name = name;
        }

        if (name !== originalName && !proxyRenames.has(originalName)) {
            proxyRenames.set(originalName, name);
        }

        usedProxyNames.add(name);
    });

    // 旧名仍被最终节点占用时不改写引用：此时旧名指向原节点而非被改名的副本
    const finalProxyNames = new Set(params.proxies.map(proxy => proxy.name));

    [...proxyRenames.keys()].forEach(oldName => {
        if (finalProxyNames.has(oldName)) proxyRenames.delete(oldName);
    });

    // 自然排序：名字中的连续数字段按数值比较，保证多位数序号排在个位数之后。
    // 排序结果经下方各组的显式 proxies 列表带入最终配置
    const naturalCompare = (a, b) => {
        const chunk = s => {
            const parts = [];
            // /g 正则的 exec 状态不跨调用共享
            const chunkRe = /(\d+)|(\D+)/g;
            let m;
            while ((m = chunkRe.exec(s)) !== null) {
                parts.push(m[1] !== undefined ? Number(m[1]) : m[2]);
            }
            return parts;
        };
        const pa = chunk(a), pb = chunk(b);
        for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
            const x = pa[i], y = pb[i];
            if (x === y) continue;
            if (typeof x === "number" && typeof y === "number") return x - y;
            return String(x) < String(y) ? -1 : 1;
        }
        return pa.length - pb.length;
    };

    params.proxies.sort((a, b) => naturalCompare(a.name, b.name));

    // 地区正则仅用于 JS 侧分类：按 (?i) 前缀决定是否忽略大小写（支持大小写敏感 codeRegex）
    const toJsRegex = goStyleRegex => {
        const ci = goStyleRegex.startsWith("(?i)");
        return new RegExp(
            ci ? goStyleRegex.slice(4) : goStyleRegex,
            ci ? "i" : ""
        );
    };

    const allProxies = params.proxies.filter(
        proxy =>
            proxy.type !== "direct" &&
            proxy.type !== "reject" &&
            proxy.type !== "dns" &&
            proxy.type !== "rematch"
    );
    const excludeRe = toJsRegex(excludeFilter);

    const PLACEHOLDER_SERVERS = new Set([
        "0.0.0.0",
        "127.0.0.1",
        "::",
        "::1",
        "1.1.1.1",
        "8.8.8.8",
        "9.9.9.9"
    ]);
    const isPlaceholderProxy = proxy =>
        typeof proxy.server === "string" &&
        PLACEHOLDER_SERVERS.has(proxy.server.trim().toLowerCase()) &&
        proxy.port !== undefined &&
        proxy.port !== null &&
        String(proxy.port).trim() !== "" &&
        Number(proxy.port) === 1;

    const usableProxies = allProxies.filter(
        proxy =>
            !excludeRe.test(toMatchableName(proxy.name)) &&
            !isPlaceholderProxy(proxy)
    );
    const usableNames = usableProxies.map(proxy => proxy.name);

    const compiledRegions = regions.map(region => ({
        region,
        re: toJsRegex(region.regex),
        codeRe: region.codeRegex ? toJsRegex(region.codeRegex) : null,
        codeExcludeRe: region.codeExclude
            ? toJsRegex(region.codeExclude)
            : null
    }));
    const matchedByOtherRegion = new Set();
    const rawRegionMatches = new Map();

    // Pass 1：常规地区匹配，并记录已归属任一入表地区的节点（无论是否达建组下限）
    compiledRegions.forEach(item => {
        if (item.region.excludeOtherRegions) return;
        const matched = usableProxies
            .filter(proxy => {
                const matchName = toMatchableName(proxy.name);
                return (
                    item.re.test(matchName) ||
                    (item.codeRe &&
                        item.codeRe.test(matchName) &&
                        !(
                            item.codeExcludeRe &&
                            item.codeExcludeRe.test(matchName)
                        ))
                );
            })
            .map(proxy => proxy.name);
        rawRegionMatches.set(item.region.name, matched);
        matched.forEach(name => matchedByOtherRegion.add(name));
    });

    // Pass 2：带 excludeOtherRegions 的地区（如 TR），codeRegex 自动排除已归属其他入表地区的节点
    compiledRegions.forEach(item => {
        if (!item.region.excludeOtherRegions) return;
        const matched = usableProxies
            .filter(proxy => {
                const matchName = toMatchableName(proxy.name);
                return (
                    item.re.test(matchName) ||
                    (item.codeRe &&
                        item.codeRe.test(matchName) &&
                        !matchedByOtherRegion.has(proxy.name) &&
                        !(
                            item.codeExcludeRe &&
                            item.codeExcludeRe.test(matchName)
                        ))
                );
            })
            .map(proxy => proxy.name);
        rawRegionMatches.set(item.region.name, matched);
    });

    const minRegionNodes = Math.max(1, REGION_MIN_NODES);
    const regionNodeNames = new Map();
    const activeRegions = regions.filter(region => {
        const matched = rawRegionMatches.get(region.name) || [];
        if (matched.length >= minRegionNodes) {
            regionNodeNames.set(region.name, matched);
            return true;
        }

        return false;
    });

    const hasActiveRegions = activeRegions.length > 0;
    const activeRegionNames = activeRegions.map(region => region.name);
    const activeRegionNodeSet = new Set();
    regionNodeNames.forEach(names => {
        names.forEach(name => activeRegionNodeSet.add(name));
    });
    const unmatchedNames = usableNames.filter(
        name => !activeRegionNodeSet.has(name)
    );

    // ── 订阅 DNS 清洗 ──
    // 清洗指向已重建规则集/策略组的引用及 geosite/geoip，避免内核报错或额外下载 geo 文件

    // 取自实际会建组的 activeRegions，避免引用到节点不足未建组的地区（内核找不到目标组）
    const REGION_NAMES = new Set(activeRegionNames);

    // 包含 type: direct 的命名出站（常用于指定网卡出口的 DNS 上游），排除 reject / dns / rematch
    const PROXY_NAMES = new Set(
        params.proxies
            .filter(
                proxy =>
                    proxy &&
                    proxy.name &&
                    proxy.type !== "reject" &&
                    proxy.type !== "dns" &&
                    proxy.type !== "rematch"
            )
            .map(proxy => proxy.name)
    );

    // 校验 DNS 条目尾部 "#目标"：仅放行真实出站内建名（DIRECT / COMPATIBLE，排除 GLOBAL / PASS / REJECT*）与 RULES；
    // TAILSCALE 仅在 mesh.tailscale.enable === true 时有效；指向已删除对象则剥掉并补 #RULES
    const refValid = ref =>
        isOutboundBuiltin(ref) ||
        ref === "RULES" ||
        (tailscaleEnabled && ref === "TAILSCALE") ||
        OWN_GROUPS.indexOf(ref) !== -1 ||
        REGION_NAMES.has(ref) ||
        PROXY_NAMES.has(ref);

    const subInterfaceName =
        typeof params["interface-name"] === "string"
            ? params["interface-name"].trim()
            : "";

    // 常见网卡名模式（Linux / macOS / BSD / Android / OpenWrt），避免误把网卡绑定（如 #en0 / #eth0）当成悬空策略组改写为 #RULES
    const INTERFACE_NAME_RE =
        /^(?:eth|en|em|igb|ix|re|vtnet|wlan|wifi|utun|tun|tap|wg|ppp|br|bond|vlan|docker|virbr|veth|rmnet_data|ccmni|pdp_ip|tailscale|lo)\d+(?:\.\d+)?$|^(?:en|wl)[opsx][a-z0-9]+(?:\.\d+)?$|^(?:br|pppoe)-[a-z0-9_-]+$|^zt[a-z0-9]+$|^lo$/i;

    const isInterfaceBinding = ref =>
        (subInterfaceName !== "" && ref === subInterfaceName) ||
        INTERFACE_NAME_RE.test(ref);

    const asPlainObject = value =>
        isPlainObject(value) ? value : {};

    const stringList = value => {
        if (value === undefined || value === null) return [];

        const list = Array.isArray(value) ? value : [value];

        return list
            .filter(item => typeof item === "string")
            .map(item => item.trim())
            .filter(Boolean);
    };

    const hasOwn = (object, key) =>
        Object.prototype.hasOwnProperty.call(object, key);

    // 拆分逗号分隔的 nameserver-policy / proxy-server-nameserver-policy 键，
    // 区分 domain、rule-set 与 geo（geosite/geoip），兼容 "rule-set:a,b" / "geosite:cn,private" 续接写法
    const parsePolicyKey = key => {
        const parts = String(key)
            .split(",")
            .map(part => part.trim())
            .filter(Boolean);
        const out = [];
        let activePrefix = null; // "rule-set" | "geo" | null

        for (const part of parts) {
            const rsMatch = /^rule-set:(.*)$/i.exec(part);
            if (rsMatch) {
                activePrefix = "rule-set";
                const name = rsMatch[1].trim();
                if (name) out.push({ kind: "rule-set", value: name });
                continue;
            }

            if (/^(geosite|geoip):/i.test(part)) {
                activePrefix = "geo";
                out.push({ kind: "geo", value: part });
                continue;
            }

            if (
                activePrefix === "rule-set" &&
                hasOwn(subRuleProviders, part)
            ) {
                out.push({ kind: "rule-set", value: part });
                continue;
            }

            // 裸标识符紧跟在 rule-set:/geosite:/geoip: 后视为同类续接；
            // 含域名特征字符（. / * / + / :）时结束续接，按独立域名模式处理（如 "rule-set:a,+.node.com"）
            if (activePrefix && !/[.*+:]/.test(part)) {
                out.push({ kind: activePrefix, value: part });
                continue;
            }

            activePrefix = null;
            out.push({ kind: "domain", value: part });
        }

        return out;
    };

    // 提取逗号多值键中的全部 rule-set 名称（支持 "rule-set:a,b"、"rule-set:a,+.node.com"、"+.node.com,rule-set:a"）
    const ruleSetNames = key =>
        parsePolicyKey(key)
            .filter(seg => seg.kind === "rule-set")
            .map(seg => seg.value);

    const mergePolicyEntry = (target, key, servers) => {
        if (!key || servers.length === 0) return;

        if (hasOwn(target, key)) {
            target[key] = [...new Set([...target[key], ...servers])];
        } else {
            target[key] = [...new Set(servers)];
        }
    };

    // 校验域名模式合法性：
    // 拒绝尾部点、空白、空标签（首个 "." 除外）、局部通配（time*.com / *a.com）、非首段 "+" 及裸通吃项
    const isValidConcordDomainPattern = (pattern, allowStar = false) => {
        if (typeof pattern !== "string" || pattern.length === 0) return false;
        if (/\s/.test(pattern) || pattern.endsWith(".")) return false;
        if (pattern === "*") return allowStar;
        if (pattern === "+" || pattern === "+." || pattern === ".") {
            return false;
        }
        const labels = pattern.split(".");
        if (labels.slice(1).some(label => label === "")) return false;
        for (let i = 0; i < labels.length; i++) {
            const label = labels[i];
            if (label.includes("+")) {
                if (label !== "+" || i !== 0 || labels.length === 1) {
                    return false;
                }
            }
            if (label.includes("*") && label !== "*") return false;
        }
        return labels.some(
            label => label !== "" && label !== "+" && label !== "*"
        );
    };

    // 将通过 DomainTrie 校验的黑名单域名模式转换为 Concord fake-ip-filter-mode: rule 规则
    const domainPatternToFilterRules = pattern => {
        if (pattern.startsWith("+.")) {
            const rest = pattern.slice(2);
            if (!rest.includes("*")) {
                return [`DOMAIN-SUFFIX,${rest},real-ip`];
            }
            return [
                `DOMAIN-WILDCARD,${rest},real-ip`,
                `DOMAIN-WILDCARD,*.${rest},real-ip`
            ];
        }
        if (pattern.startsWith(".")) {
            return [`DOMAIN-WILDCARD,*.${pattern.slice(1)},real-ip`];
        }
        if (pattern.includes("*")) {
            return [`DOMAIN-WILDCARD,${pattern},real-ip`];
        }
        return [`DOMAIN,${pattern},real-ip`];
    };

    // 清洗订阅已为 fake-ip-filter-mode: rule 时的单条规则（仅保留安全的纯域名规则）
    const sanitizeSubFilterRule = line => {
        const parts = String(line)
            .split(",")
            .map(part => part.trim());
        if (parts.length !== 3) return null;
        const type = parts[0].toUpperCase();
        const payload = parts[1];
        const action = parts[2].toLowerCase();
        if (action !== "real-ip" && action !== "fake-ip") return null;
        if (payload === "" || /\s/.test(payload)) return null;
        if (type === "DOMAIN" || type === "DOMAIN-SUFFIX") {
            if (
                payload.includes("*") ||
                payload.includes("+") ||
                payload.startsWith(".") ||
                !isValidConcordDomainPattern(payload)
            ) {
                return null;
            }
            return `${type},${payload},${action}`;
        }
        if (type === "DOMAIN-KEYWORD") {
            return `${type},${payload},${action}`;
        }
        if (type === "DOMAIN-WILDCARD") {
            if (
                payload.includes(",") ||
                payload.includes("+") ||
                payload.startsWith(".") ||
                payload.endsWith(".") ||
                payload === "*" ||
                payload.split(".").some(label => label === "") ||
                !/[^.*?]/.test(payload)
            ) {
                return null;
            }
            return `${type},${payload},${action}`;
        }
        return null;
    };

    // 特殊内建 DNS 协议不走代理路由，无需补 #RULES
    const isSpecialDnsScheme = s =>
        /^(system|rcode|dhcp):\/\//i.test(s) ||
        s.toLowerCase() === "system";

    // mihomo / Concord 常见裸布尔 DNS 参数（不含 "="）：内核将无 "=" 段按代理/网卡名解析，
    // 须归一化为 `${flag}=true`（respect-rules 转 #RULES 或剥离，Concord 未用的 no-ecs 直接剥离）
    // 注：name-cert-verify 为证书校验域名字符串参数，非布尔开关，不列入此表
    const BARE_DNS_FLAGS = new Set([
        "h3",
        "ecs-override",
        "skip-cert-verify",
        "disable-ipv4",
        "disable-ipv6",
        "respect-rules",
        "no-ecs"
    ]);
    const isBareDnsFlag = part => {
        const lower = part.toLowerCase();
        return (
            BARE_DNS_FLAGS.has(lower) ||
            /^disable-qtype-\d+$/i.test(lower)
        );
    };
    const decodeFragmentPart = part => {
        try {
            return decodeURIComponent(part);
        } catch {
            return part;
        }
    };
    const parseDnsParam = decoded => {
        const eq = decoded.indexOf("=");
        if (eq === -1) return null;
        return {
            key: decoded.slice(0, eq).trim().toLowerCase(),
            value: decoded.slice(eq + 1).trim().toLowerCase()
        };
    };

    // # 后按 "&" 分段：含 "=" 参数原样保留（respect-rules=true 转 #RULES、no-ecs=* 剥离），
    // 已知裸布尔标志归一化为 `${flag}=true`（respect-rules 转 #RULES、no-ecs 剥离）；
    // 其余段经百分号解码并优先查改名表后校验；目标全部失效、或原订阅/条目含 respect-rules 且无有效目标时补 #RULES
    const stripDanglingRef = (entry, respectRules = false) => {
        const s = String(entry).trim();
        const hash = s.indexOf("#");

        if (hash === -1) {
            return respectRules && !isSpecialDnsScheme(s)
                ? s + "#RULES"
                : s;
        }

        const base = s.slice(0, hash);
        const rawParts = s
            .slice(hash + 1)
            .split("&")
            .map(part => part.trim())
            .filter(Boolean);

        const paramParts = [];
        const targetParts = [];
        let hasRespectRulesFlag = false;
        rawParts.forEach(part => {
            const decoded = decodeFragmentPart(part);
            const kv = parseDnsParam(decoded);
            if (kv) {
                if (kv.key === "respect-rules") {
                    if (kv.value !== "false") {
                        hasRespectRulesFlag = true;
                    }
                    return;
                }
                if (kv.key === "no-ecs") return;
                paramParts.push(part);
            } else if (isBareDnsFlag(decoded)) {
                const lower = decoded.toLowerCase();
                if (lower === "respect-rules") {
                    hasRespectRulesFlag = true;
                } else if (lower !== "no-ecs") {
                    paramParts.push(lower + "=true");
                }
            } else {
                targetParts.push({ raw: part, decoded });
            }
        });

        const validTargets = [];
        targetParts.forEach(({ raw, decoded }) => {
            const renamed = proxyRenames.get(decoded);
            const resolved = renamed || decoded;
            if (refValid(resolved) || isInterfaceBinding(decoded)) {
                validTargets.push(
                    renamed
                        ? renamed
                              .replace(/%/g, "%25")
                              .replace(/&/g, "%26")
                              .replace(/#/g, "%23")
                        : raw
                );
            }
        });

        const needRulesFallback =
            !isSpecialDnsScheme(base) &&
            validTargets.length === 0 &&
            (targetParts.length > 0 || respectRules || hasRespectRulesFlag);

        const finalTargets = needRulesFallback ? ["RULES"] : validTargets;
        const finalParts = [...finalTargets, ...paramParts];

        return finalParts.length > 0
            ? base + "#" + finalParts.join("&")
            : base;
    };

    // 节点解析 DNS 不得经代理/策略组或 respect-rules 出站，否则形成"需要节点才能解析节点"的循环；
    // 保留传输参数与网卡绑定，非路由裸布尔标志归一化为 `${flag}=true`（剥离 respect-rules 与 no-ecs）
    const stripProxyRefs = entry => {
        const s = String(entry).trim();
        const hash = s.indexOf("#");

        if (hash === -1) return s;

        const kept = [];
        s.slice(hash + 1)
            .split("&")
            .map(part => part.trim())
            .forEach(part => {
                if (part === "") return;
                const decoded = decodeFragmentPart(part);
                const kv = parseDnsParam(decoded);
                if (kv) {
                    if (kv.key === "no-ecs") return;
                    if (kv.key === "respect-rules" && kv.value !== "false") {
                        return;
                    }
                    kept.push(part);
                } else if (isInterfaceBinding(decoded)) {
                    kept.push(part);
                } else if (isBareDnsFlag(decoded)) {
                    const lower = decoded.toLowerCase();
                    if (lower !== "respect-rules" && lower !== "no-ecs") {
                        kept.push(lower + "=true");
                    }
                }
            });

        return kept.length > 0
            ? s.slice(0, hash) + "#" + kept.join("&")
            : s.slice(0, hash);
    };

    const normalizeDnsHost = rawHost => {
        const h = String(rawHost || "").trim().toLowerCase();
        if (h === "") return "wildcard-any";
        if (h === "0.0.0.0") return "wildcard-v4";
        if (
            h === "::" ||
            /^(?:0{1,4}:){7}0{1,4}$/.test(h) ||
            (h.includes("::") &&
                h.split("::").length === 2 &&
                h
                    .split(":")
                    .filter(Boolean)
                    .every(seg => /^0{1,4}$/.test(seg)))
        ) {
            return "wildcard-any";
        }
        if (
            h === "127.0.0.1" ||
            /^(?:0{1,4}:){5}ffff:127\.0\.0\.1$|^::ffff:127\.0\.0\.1$|^0{1,4}::ffff:127\.0\.0\.1$/.test(
                h
            )
        ) {
            return "loopback-v4";
        }
        if (
            h === "::1" ||
            /^(?:0{1,4}:){7}0{0,3}1$/.test(h) ||
            /^::0{0,3}1$/.test(h) ||
            (h.includes("::") &&
                h.split("::").length === 2 &&
                /^0{0,3}1$/.test(h.split(":").pop()) &&
                h
                    .split(":")
                    .slice(0, -1)
                    .filter(Boolean)
                    .every(seg => /^0{1,4}$/.test(seg)))
        ) {
            return "loopback-v6";
        }
        if (h === "localhost") return "loopback-any";
        return h;
    };

    const parsePortNumber = rawPort => {
        if (!/^\d{1,5}$/.test(rawPort)) return null;
        const port = Number(rawPort);
        return port >= 1 && port <= 65535 ? port : null;
    };

    const parseListenEndpoint = raw => {
        if (typeof raw !== "string") return null;
        const s = raw.trim();
        if (!s) return null;
        if (s.startsWith("[")) {
            const close = s.indexOf("]");
            if (close === -1) return null;
            const tail = s.slice(close + 1);
            if (!tail.startsWith(":")) return null;
            const port = parsePortNumber(tail.slice(1));
            if (port === null) return null;
            return { host: normalizeDnsHost(s.slice(1, close)), port };
        }
        const colon = s.lastIndexOf(":");
        if (colon === -1 || s.indexOf(":") !== colon) return null;
        const port = parsePortNumber(s.slice(colon + 1));
        if (port === null) return null;
        return { host: normalizeDnsHost(s.slice(0, colon)), port };
    };

    // 仅匹配明文 UDP/TCP（或无 scheme）DNS 上游端点；不触碰 DoH / DoT / DoQ / system / dhcp / rcode 等协议
    const parsePlainDnsEndpoint = entry => {
        const raw = String(entry || "").trim();
        if (!raw) return null;
        const withoutFrag = raw.split("#")[0].trim();
        if (!withoutFrag || withoutFrag.toLowerCase() === "system") return null;
        let rest = withoutFrag;
        const schemeIdx = withoutFrag.indexOf("://");
        if (schemeIdx !== -1) {
            const scheme = withoutFrag.slice(0, schemeIdx).toLowerCase();
            if (scheme !== "udp" && scheme !== "tcp") return null;
            rest = withoutFrag.slice(schemeIdx + 3);
        }
        rest = rest.replace(/\/+$/, "").trim();
        if (!rest || /[/?\s]/.test(rest)) return null;
        if (rest.startsWith("[")) {
            const close = rest.indexOf("]");
            if (close === -1) return null;
            const host = rest.slice(1, close);
            const tail = rest.slice(close + 1);
            if (tail === "") return { host: normalizeDnsHost(host), port: 53 };
            if (!tail.startsWith(":")) return null;
            const port = parsePortNumber(tail.slice(1));
            return port === null ? null : { host: normalizeDnsHost(host), port };
        }
        const firstColon = rest.indexOf(":");
        const lastColon = rest.lastIndexOf(":");
        if (firstColon === -1) {
            return { host: normalizeDnsHost(rest), port: 53 };
        }
        if (firstColon !== lastColon) {
            return { host: normalizeDnsHost(rest), port: 53 };
        }
        const hostPart = rest.slice(0, lastColon);
        if (!hostPart) return null;
        const port = parsePortNumber(rest.slice(lastColon + 1));
        return port === null ? null : { host: normalizeDnsHost(hostPart), port };
    };

    const listenMatchesUpstream = (listenEp, upstreamEp) => {
        if (!listenEp || !upstreamEp || listenEp.port !== upstreamEp.port) {
            return false;
        }
        const lh = listenEp.host;
        const uh = upstreamEp.host;
        if (lh === uh) return true;
        const isLoopback = h =>
            h === "loopback-v4" || h === "loopback-v6" || h === "loopback-any";
        if (lh === "wildcard-any") {
            return isLoopback(uh) || uh === "wildcard-v4" || uh === "wildcard-any";
        }
        if (lh === "wildcard-v4") {
            return (
                uh === "loopback-v4" ||
                uh === "loopback-any" ||
                uh === "wildcard-v4"
            );
        }
        if (lh === "loopback-any") return isLoopback(uh);
        if (uh === "loopback-any") {
            return lh === "loopback-v4" || lh === "loopback-v6";
        }
        return false;
    };

    const isRcodeDns = entry =>
        /^rcode:\/\//i.test(String(entry || "").split("#")[0].trim());

    // Concord 协议预净化：提前剔除不支持的 ts:// / tailscale://，并将 dhcp:// 规范化为 system://，
    // 确保 deriveSubDNS 分支决策与 rule-provider 搬运基于净化后的真实可用上游
    const preprocessConcordDnsEntry = entry => {
        const s = String(entry || "").trim();
        if (!s) return null;
        if (CONCORD_DNS_SCHEME_DROP.test(s.split("#")[0].trim())) return null;
        return s.replace(/^dhcp:\/\/[^#]*/i, "system://");
    };

    const preprocessConcordDnsList = value =>
        stringList(value)
            .map(preprocessConcordDnsEntry)
            .filter(Boolean);

    // 判断原始订阅 DNS 上游是否原本就走直连且适合借道/迁移至节点解析（排除 rcode://、自指与代理/规则路由项）
    const isOriginallyDirectDns = (rawEntry, respectRules, isSelfListen) => {
        const s = String(rawEntry || "").trim();
        if (!s) return false;
        const hash = s.indexOf("#");
        const base = (hash === -1 ? s : s.slice(0, hash)).trim();
        if (!base || isRcodeDns(base) || isSelfListen(s)) return false;
        if (isSpecialDnsScheme(base)) return true;
        if (hash === -1) return !respectRules;

        const parts = s
            .slice(hash + 1)
            .split("&")
            .map(part => part.trim())
            .filter(Boolean);

        let hasDirectTarget = false;
        let hasNonDirectTarget = false;
        let hasRespectRulesFlag = false;

        for (const part of parts) {
            const decoded = decodeFragmentPart(part);
            const kv = parseDnsParam(decoded);
            if (kv) {
                if (kv.key === "respect-rules" && kv.value !== "false") {
                    hasRespectRulesFlag = true;
                }
                continue;
            }
            if (isBareDnsFlag(decoded)) {
                if (decoded.toLowerCase() === "respect-rules") {
                    hasRespectRulesFlag = true;
                }
                continue;
            }
            if (decoded === "DIRECT" || isInterfaceBinding(decoded)) {
                hasDirectTarget = true;
            } else {
                hasNonDirectTarget = true;
            }
        }

        if (hasNonDirectTarget || hasRespectRulesFlag) return false;
        if (hasDirectTarget) return true;
        return !respectRules;
    };

    // ── 读取订阅 DNS ──
    // 不可迁移字段静默丢弃、以脚本配置为准；读取异常则整段放弃订阅 DNS（见下方 catch）
    const deriveSubDNS = rawDNS => {
        const subDNS = isPlainObject(rawDNS) ? rawDNS : {};
        const subRespectRules = subDNS["respect-rules"] === true;
        const hasFallbackComplexity =
            subDNS.fallback !== undefined ||
            subDNS["fallback-filter"] !== undefined;

        // 收集有效节点的最终域名（展开精确域名→域名 hosts 别名，排除 IP 字面量与非法域名）
        const mergedHostsForDomains = Object.assign(
            {},
            isPlainObject(subDNS.hosts) ? subDNS.hosts : {},
            isPlainObject(params.hosts) ? params.hosts : {}
        );
        const exactHostAlias = new Map();
        for (const key of Object.keys(mergedHostsForDomains)) {
            const normKey = key.trim().toLowerCase();
            if (
                !normKey ||
                normKey.includes("*") ||
                normKey.startsWith("+.") ||
                normKey.startsWith(".")
            ) {
                continue;
            }
            const rawVal = mergedHostsForDomains[key];
            const valStr =
                typeof rawVal === "string"
                    ? rawVal
                    : Array.isArray(rawVal) &&
                        rawVal.length === 1 &&
                        typeof rawVal[0] === "string"
                      ? rawVal[0]
                      : "";
            const target = valStr.trim();
            if (
                !target ||
                target === "lan" ||
                target.startsWith("script:") ||
                /\s/.test(target) ||
                isIpLiteral(target)
            ) {
                continue;
            }
            exactHostAlias.set(normKey, target);
        }

        const proxyDomains = new Set();
        for (const proxy of params.proxies) {
            if (
                !proxy ||
                proxy.type === "direct" ||
                proxy.type === "reject" ||
                proxy.type === "dns" ||
                proxy.type === "rematch" ||
                typeof proxy.server !== "string"
            ) {
                continue;
            }
            let cur = proxy.server.trim().replace(/\.+$/, "");
            if (!cur) continue;
            const seen = new Set([cur.toLowerCase()]);
            while (exactHostAlias.has(cur.toLowerCase())) {
                const next = exactHostAlias
                    .get(cur.toLowerCase())
                    .replace(/\.+$/, "");
                if (!next || seen.has(next.toLowerCase())) break;
                seen.add(next.toLowerCase());
                cur = next;
            }
            const lower = cur.toLowerCase();
            if (
                !isIpLiteral(lower) &&
                !lower.includes("*") &&
                !lower.includes("+") &&
                !lower.startsWith(".") &&
                isValidConcordDomainPattern(lower)
            ) {
                proxyDomains.add(lower);
            }
        }

        const domainMatchesSinglePattern = (domain, rawPattern) => {
            const pattern = String(rawPattern || "").trim().toLowerCase();
            if (!pattern) return false;
            if (pattern === "*") return !domain.includes(".");
            if (pattern.startsWith("+.")) {
                const suffix = pattern.slice(2);
                return domain === suffix || domain.endsWith("." + suffix);
            }
            if (pattern.startsWith(".")) {
                const suffix = pattern.slice(1);
                return domain !== suffix && domain.endsWith("." + suffix);
            }
            if (pattern.includes("*")) {
                const pLabels = pattern.split(".");
                const dLabels = domain.split(".");
                return (
                    pLabels.length === dLabels.length &&
                    pLabels.every(
                        (label, i) => label === "*" || label === dLabels[i]
                    )
                );
            }
            return domain === pattern;
        };

        const domainMatchesPolicyKey = (domain, policyKey) =>
            parsePolicyKey(policyKey).some(
                seg =>
                    seg.kind === "domain" &&
                    domainMatchesSinglePattern(domain, seg.value)
            );

        // 将提取到的机场私有 DNS 定向写入 proxy-server-nameserver-policy（仅覆盖未被既有策略命中的节点域名）
        const mergePrivateNodeDns = (basePolicy, privateDns) => {
            const merged = Object.assign({}, basePolicy || {});
            if (privateDns.length > 0 && proxyDomains.size > 0) {
                const existingKeys = Object.keys(merged);
                const uncovered = [...proxyDomains].filter(
                    domain =>
                        domain.includes(".") &&
                        !existingKeys.some(key =>
                            domainMatchesPolicyKey(domain, key)
                        )
                );
                const suffixGroups = new Map();
                const exactOnly = [];
                for (const domain of uncovered) {
                    const parts = domain.split(".");
                    const tail2 = parts.slice(-2).join(".");
                    const baseLen = MULTI_PART_TLDS.has(tail2) ? 3 : 2;
                    if (parts.length > baseLen) {
                        const parent = parts.slice(-baseLen).join(".");
                        if (!suffixGroups.has(parent)) {
                            suffixGroups.set(parent, []);
                        }
                        suffixGroups.get(parent).push(domain);
                    } else {
                        exactOnly.push(domain);
                    }
                }
                for (const [parent, list] of suffixGroups.entries()) {
                    if (list.length >= 2) {
                        mergePolicyEntry(merged, "." + parent, privateDns);
                    } else {
                        mergePolicyEntry(merged, list[0], privateDns);
                    }
                }
                for (const domain of exactOnly) {
                    mergePolicyEntry(merged, domain, privateDns);
                }
            }
            return Object.keys(merged).length > 0 ? merged : undefined;
        };

        // 检测指向源 dns.listen（覆写后已无监听）或最终 DNS_LISTEN（会与 #代理 成环）的明文自指上游；
        // 不匹配本机其他端口（如 127.0.0.1:5335 本地 DNS），避免误杀
        const subListenEp = parseListenEndpoint(subDNS.listen);
        const targetListenEp = parseListenEndpoint(DNS_LISTEN);
        const isSelfListen = entry => {
            const up = parsePlainDnsEndpoint(entry);
            if (!up) return false;
            return (
                listenMatchesUpstream(subListenEp, up) ||
                listenMatchesUpstream(targetListenEp, up)
            );
        };

        const cleanWithRules = item =>
            stripDanglingRef(item, subRespectRules);

        const rawSubNS = preprocessConcordDnsList(subDNS.nameserver);
        const rawSubPSN = preprocessConcordDnsList(
            subDNS["proxy-server-nameserver"]
        );

        const subNS = rawSubNS
            .filter(item => !isSelfListen(item))
            .map(cleanWithRules);

        // 源 nameserver 中原本直连、非自指、非 rcode:// 的上游（存在 fallback 时全局展开保持保守，但仍提取私有 DNS 供节点域名使用）
        const allDirectSubNS = [
            ...new Set(
                rawSubNS
                    .filter(item =>
                        isOriginallyDirectDns(
                            item,
                            subRespectRules,
                            isSelfListen
                        )
                    )
                    .map(stripProxyRefs)
            )
        ];
        const directSubNS = hasFallbackComplexity ? [] : allDirectSubNS;
        const privateNodeDns = allDirectSubNS.filter(
            item => !isPublicOrSpecialDns(item)
        );

        // fake-ip-filter 继承并转换为 rule 模式条目：
        // - 缺省/blacklist：过滤 rule-set/geosite/geoip 与不合法 DomainTrie 模式，再转 DOMAIN/DOMAIN-SUFFIX/DOMAIN-WILDCARD
        // - rule：仅保留安全的纯域名规则（剔除 RULE-SET/GEOSITE/MATCH/IP 等）
        // - whitelist：语义相反，放弃继承
        const modeRaw = subDNS["fake-ip-filter-mode"];
        const mode =
            typeof modeRaw === "string"
                ? modeRaw.trim().toLowerCase()
                : "";

        let subFilterRules = [];
        if (mode === "" || mode === "blacklist") {
            stringList(subDNS["fake-ip-filter"]).forEach(item => {
                if (
                    item.includes(",") ||
                    /^(rule-set|geosite|geoip):/i.test(item)
                ) {
                    return;
                }
                if (!isValidConcordDomainPattern(item)) return;
                subFilterRules.push(...domainPatternToFilterRules(item));
            });
        } else if (mode === "rule") {
            stringList(subDNS["fake-ip-filter"]).forEach(line => {
                const rule = sanitizeSubFilterRule(line);
                if (rule) subFilterRules.push(rule);
            });
        }

        // 判定是否为宽泛的单级/纯 TLD 域名模式（如 "+.com" / ".cn" / "*"），避免覆盖私有节点 DNS 绑定
        const isBroadDomainPattern = rawPattern => {
            const p = String(rawPattern || "").trim().toLowerCase();
            if (!p || p === "*") return true;
            const body = p.startsWith("+.")
                ? p.slice(2)
                : p.startsWith(".")
                  ? p.slice(1)
                  : p;
            const labels = body.split(".").filter(Boolean);
            if (labels.length <= 1) return true;
            if (labels.length === 2 && MULTI_PART_TLDS.has(labels.join("."))) {
                return true;
            }
            return labels.every(label => label === "*");
        };

        // 逐键清洗 nameserver-policy：按逗号分段解析，剔除 rule-set:/geosite:/geoip:、通吃键与非法 DomainTrie 模式，
        // 同步剔除自指上游；另提取原本直连、非 rcode://、非宽泛且命中节点域名的子集 directSubPolicy 供节点解析借道/迁移
        const rawSubPolicy = asPlainObject(subDNS["nameserver-policy"]);
        const subPolicy = {};
        const directSubPolicy = {};
        for (const key of Object.keys(rawSubPolicy)) {
            const rawServers = preprocessConcordDnsList(
                rawSubPolicy[key]
            ).filter(item => !isSelfListen(item));
            if (rawServers.length === 0) continue;

            const keptDomains = parsePolicyKey(key)
                .filter(
                    seg =>
                        seg.kind === "domain" &&
                        isValidConcordDomainPattern(seg.value)
                )
                .map(seg => seg.value);

            if (keptDomains.length === 0) continue;

            const normKey = keptDomains.join(",");
            mergePolicyEntry(
                subPolicy,
                normKey,
                rawServers.map(cleanWithRules)
            );

            const directServers = rawServers
                .filter(item =>
                    isOriginallyDirectDns(
                        item,
                        subRespectRules,
                        isSelfListen
                    )
                )
                .map(stripProxyRefs);
            if (directServers.length > 0 && proxyDomains.size > 0) {
                const matchedNodePatterns = keptDomains.filter(
                    pattern =>
                        !isBroadDomainPattern(pattern) &&
                        [...proxyDomains].some(domain =>
                            domainMatchesSinglePattern(domain, pattern)
                        )
                );
                if (matchedNodePatterns.length > 0) {
                    mergePolicyEntry(
                        directSubPolicy,
                        matchedNodePatterns.join(","),
                        directServers
                    );
                }
            }
        }

        // 展开节点解析服务器列表：自指项按源直连 nameserver 语义展开（避免指向死端口或成环）
        const expandPsnServers = (rawList, dropRcode = false) => {
            const expanded = [];
            let hadSelfListen = false;
            for (const item of rawList) {
                if (isSelfListen(item)) {
                    hadSelfListen = true;
                    expanded.push(...directSubNS);
                    continue;
                }
                if (dropRcode && isRcodeDns(item)) continue;
                expanded.push(stripProxyRefs(item));
            }
            return {
                servers: [...new Set(expanded)],
                hadSelfListen
            };
        };

        // ── 清洗 proxy-server-nameserver-policy ──
        // 键：按逗号分段解析；geosite:/geoip: 与非法 DomainTrie 丢弃；rule-set: 仅在订阅原始 rule-providers 有定义时保留并搬运；
        // 混合键拆分输出（域名段与 rule-set: 段独立），重名键合并；允许 "*"，拒绝 Concord DomainTrie 硬报错的 "+" / "+."
        const rawPSNPolicy = asPlainObject(
            subDNS["proxy-server-nameserver-policy"]
        );

        const subPSNPolicy = {};
        const carriedRuleProviders = {};

        for (const key of Object.keys(rawPSNPolicy)) {
            const { servers: cleanedServers } = expandPsnServers(
                preprocessConcordDnsList(rawPSNPolicy[key]),
                false
            );
            if (cleanedServers.length === 0) continue;

            const segments = parsePolicyKey(key);
            const domainSegs = [];
            const validRSNames = [];

            for (const seg of segments) {
                if (seg.kind === "geo") continue;

                if (seg.kind === "rule-set") {
                    if (hasOwn(subRuleProviders, seg.value)) {
                        carriedRuleProviders[seg.value] =
                            subRuleProviders[seg.value];
                        if (validRSNames.indexOf(seg.value) === -1) {
                            validRSNames.push(seg.value);
                        }
                    }
                    continue;
                }

                if (isValidConcordDomainPattern(seg.value, true)) {
                    domainSegs.push(seg.value);
                }
            }

            if (domainSegs.length > 0) {
                mergePolicyEntry(
                    subPSNPolicy,
                    domainSegs.join(","),
                    cleanedServers
                );
            }
            if (validRSNames.length > 0) {
                mergePolicyEntry(
                    subPSNPolicy,
                    "rule-set:" + validRSNames.join(","),
                    cleanedServers
                );
            }
        }

        const mergeWithDirectSubPolicy = basePolicy => {
            const merged = Object.assign({}, basePolicy);
            for (const key of Object.keys(directSubPolicy)) {
                if (!hasOwn(merged, key)) {
                    merged[key] = directSubPolicy[key];
                }
            }
            return Object.keys(merged).length > 0 ? merged : undefined;
        };

        const psnExpanded = expandPsnServers(rawSubPSN, true);

        let proxyServerNameserver;
        let proxyServerNameserverPolicy;

        if (psnExpanded.servers.length > 0) {
            // 机场显式设置节点 DNS（或自指成功展开为源直连 nameserver）时独占使用，不混入公共 DNS
            proxyServerNameserver = psnExpanded.servers;
            proxyServerNameserverPolicy = psnExpanded.hadSelfListen
                ? mergeWithDirectSubPolicy(subPSNPolicy)
                : subPSNPolicy;
        } else if (psnExpanded.hadSelfListen) {
            // 源节点 DNS 全部为自指且无可用直连 nameserver 展开：安全回退国内 DoH，保留合法节点 policy 并补齐私有 DNS
            proxyServerNameserver = [...CN_DNS_DOH];
            proxyServerNameserverPolicy = mergePrivateNodeDns(
                mergeWithDirectSubPolicy(subPSNPolicy),
                privateNodeDns
            );
        } else {
            // 节点 policy 视为未设置：放弃已收集的订阅 rule-set 依赖，避免无引用的 provider 凭空下载
            for (const key of Object.keys(carriedRuleProviders)) {
                delete carriedRuleProviders[key];
            }

            // 未显式设置节点 DNS 时：仅在 INHERIT_SUB_DNS 且无 fallback 时继承整组直连 nameserver，
            // 其余场景节点解析默认使用国内 DoH，并把提取出的机场私有 DNS 定向绑定至节点域名策略
            if (
                INHERIT_SUB_DNS &&
                !hasFallbackComplexity &&
                directSubNS.length > 0
            ) {
                proxyServerNameserver = [...directSubNS];
                proxyServerNameserverPolicy =
                    Object.keys(directSubPolicy).length > 0
                        ? directSubPolicy
                        : undefined;
            } else {
                proxyServerNameserver = [...CN_DNS_DOH];
                proxyServerNameserverPolicy = mergePrivateNodeDns(
                    directSubPolicy,
                    privateNodeDns
                );
            }
        }

        return {
            subDNS,
            subNS,
            subPolicy,
            subFilterRules,
            hasFallbackComplexity,
            carriedRuleProviders,
            proxyServerNameserver,
            proxyServerNameserverPolicy
        };
    };

    let dnsInfo;

    try {
        const rawDNS = params.dns;

        if (
            rawDNS !== undefined &&
            rawDNS !== null &&
            !isPlainObject(rawDNS)
        ) {
            throw new Error("dns 字段不是对象");
        }

        dnsInfo = deriveSubDNS(rawDNS);
    } catch (error) {
        warnLog(
            "[ConcordRule.js] 读取订阅 DNS 时出错（" +
                (error && error.message
                    ? error.message
                    : String(error)) +
                "），已放弃订阅 DNS，改用脚本默认配置。"
        );

        dnsInfo = deriveSubDNS(null);
    }

    const {
        subDNS,
        subNS,
        subPolicy,
        subFilterRules,
        hasFallbackComplexity,
        carriedRuleProviders,
        proxyServerNameserver,
        proxyServerNameserverPolicy
    } = dnsInfo;

    // DNS 层 IPv6：顶层关闭 IPv6 时同步关闭（避免 ipv6: false 与 dns.ipv6: true / fake-ip-range6 冲突）；否则订阅显式关闭则尊重
    const dnsIPv6 = ipv6Enabled && subDNS.ipv6 !== false;

    // 5 段隔离序合并助手：head（ads-domain → 内置强不变量域名 Trie → private-domain）
    // → middle（订阅 subPolicy 独立 Trie，跳过已存在于 head/tail 的同名键）→ tail（cn-domain）
    const mergeOrderedPolicy = (head, middle, tail) => {
        const out = Object.assign({}, head);
        for (const key of Object.keys(middle)) {
            if (!hasOwn(out, key) && !hasOwn(tail, key)) {
                out[key] = middle[key];
            }
        }
        return Object.assign(out, tail);
    };

    params.dns = {
        enable: true,
        // 固定回环 + 非特权端口：订阅常见 0.0.0.0:53，被系统 DNS 占住或在非 root 环境绑定会触发 Permission denied (os error 13)；
        // 要给局域网设备当 DNS 用时改上方 DNS_LISTEN 并自行确认端口与防火墙
        listen: DNS_LISTEN,
        ipv6: dnsIPv6,
        "prefer-h3": PREFER_H3,
        "enhanced-mode": "fake-ip",
        "fake-ip-range": "198.18.0.1/16",
        // IPv6 fake-ip 段（仅 DNS 启用 IPv6 时输出），使用 ULA 私有前缀避免与常见局域网冲突
        ...(dnsIPv6
            ? { "fake-ip-range6": "fdfe:dcba:9876::/64" }
            : {}),
        "cache-algorithm": "arc",
        "fake-ip-filter-mode": "rule",
        "use-hosts":
            typeof subDNS["use-hosts"] === "boolean"
                ? subDNS["use-hosts"]
                : true,
        "use-system-hosts":
            typeof subDNS["use-system-hosts"] === "boolean"
                ? subDNS["use-system-hosts"]
                : true,
        // 规则模式按序匹配：
        // 1) ads-domain 最先放行 real-ip，确保命中 nameserver-policy 的 rcode://name_error 直接拒答（防被下方 apple/google/microsoft fake-ip 遮蔽）
        // 2) 局域网（含 .home）、Captive Portal/NCSI、运营商认证、LANCache/游戏平台、NTP、STUN 刚需、订阅合法条目与国内大厂直连拆分集置顶
        // 3) Apple / Google / Microsoft / AI 优先 fake-ip，避免其余海外或国际服务域名被后续 cn-domain 截走 real-ip
        // 4) private-domain / cn-domain 兜底 real-ip，其余一律 fake-ip
        "fake-ip-filter": [
            ...new Set([
                "RULE-SET,ads-domain,real-ip",
                "DOMAIN-SUFFIX,lan,real-ip",
                "DOMAIN-SUFFIX,local,real-ip",
                "DOMAIN-SUFFIX,home,real-ip",
                "DOMAIN-SUFFIX,home.arpa,real-ip",
                "DOMAIN,captive.apple.com,real-ip",
                "DOMAIN-SUFFIX,msftconnecttest.com,real-ip",
                "DOMAIN-SUFFIX,msftncsi.com,real-ip",
                "DOMAIN,localhost.ptlogin2.qq.com,real-ip",
                "DOMAIN,localhost.sec.qq.com,real-ip",
                "DOMAIN,localhost.work.weixin.qq.com,real-ip",
                "DOMAIN-SUFFIX,cmpassport.com,real-ip",
                "DOMAIN,id6.me,real-ip",
                "DOMAIN-SUFFIX,10099.com.cn,real-ip",
                "DOMAIN-SUFFIX,3gppnetwork.org,real-ip",
                "DOMAIN-SUFFIX,steamcontent.com,real-ip",
                "DOMAIN-SUFFIX,battle.net,real-ip",
                "DOMAIN-SUFFIX,ntp.org,real-ip",
                "DOMAIN-SUFFIX,xboxlive.com,real-ip",
                "DOMAIN-SUFFIX,playstation.net,real-ip",
                "DOMAIN-SUFFIX,xbox.com,real-ip",
                "DOMAIN,xbox.ipv6.microsoft.com,real-ip",
                "DOMAIN-SUFFIX,srv.nintendo.net,real-ip",
                "DOMAIN,time.windows.com,real-ip",
                "DOMAIN,time.apple.com,real-ip",
                "DOMAIN,time.asia.apple.com,real-ip",
                "DOMAIN,time.android.com,real-ip",
                "DOMAIN,time.nist.gov,real-ip",
                "DOMAIN,ntp.aliyun.com,real-ip",
                "DOMAIN,ntp.tencent.com,real-ip",
                "DOMAIN,ntp.ntsc.ac.cn,real-ip",
                // STUN 通配：Concord DOMAIN-WILDCARD 的 * 支持跨级匹配，覆盖所有含 stun 段的域名
                "DOMAIN-WILDCARD,stun.*,real-ip",
                "DOMAIN-WILDCARD,*.stun.*,real-ip",
                ...subFilterRules,
                "RULE-SET,games-download-cn-domain,real-ip",
                "RULE-SET,apple-cn-domain,real-ip",
                "RULE-SET,microsoft-cn-domain,real-ip",
                "RULE-SET,apple-domain,fake-ip",
                "RULE-SET,google-domain,fake-ip",
                "RULE-SET,microsoft-domain,fake-ip",
                "RULE-SET,ai-domain,fake-ip",
                "RULE-SET,private-domain,real-ip",
                "RULE-SET,cn-domain,real-ip",
                "MATCH,fake-ip"
            ])
        ],
        // 引导 DNS：仅解析其它 DoH 服务器域名；明文 IP 最快且不依赖证书校验（时钟不准时 DoT 证书校验会失败）
        "default-nameserver": [...CN_DNS_PLAIN],
        "proxy-server-nameserver": proxyServerNameserver,
        ...(proxyServerNameserverPolicy &&
        Object.keys(proxyServerNameserverPolicy).length > 0
            ? {
                  "proxy-server-nameserver-policy":
                      proxyServerNameserverPolicy
              }
            : {}),
        // 默认锁定脚本内置海外代理 DoH 防泄漏；仅在开启 INHERIT_SUB_DNS 且订阅无 fallback 时继承订阅 nameserver
        nameserver:
            INHERIT_SUB_DNS && !hasFallbackComplexity && subNS.length > 0
                ? [...new Set(subNS)]
                : [
                      "https://1.1.1.1/dns-query#代理",
                      "https://8.8.8.8/dns-query#代理"
                  ],
        // DIRECT 命中且未被 policy 覆盖的域名用国内明文 DNS；DoH 在部分环境会反复回退 default-nameserver，拖高延迟
        "direct-nameserver": [...CN_DNS_PLAIN],
        // true：DIRECT 命中域名先走 nameserver-policy，未被覆盖才落到 direct-nameserver
        "direct-nameserver-follow-policy": true,
        // 按 5 段顺序构造（连续域名合并为单个 DomainTrie，遇 rule-set 切段）：
        // 广告拒答 → 本地/Portal/LANCache/NTP 独立 Trie → private-domain 隔离段 → 订阅 subPolicy 独立 Trie → 国内分发与国内域名 IP-DoH
        "nameserver-policy": mergeOrderedPolicy(
            {
                "rule-set:ads-domain": ["rcode://name_error"],
                "+.home": ["system://"],
                "captive.apple.com": ["system://"],
                "+.msftconnecttest.com": ["system://"],
                "+.msftncsi.com": ["system://"],
                "lancache.steamcontent.com": ["system://"],
                "+.3gppnetwork.org": ["system://"],
                "+.ntp.org": [...CN_DNS_PLAIN],
                "time.windows.com": [...CN_DNS_PLAIN],
                "time.apple.com": [...CN_DNS_PLAIN],
                "time.asia.apple.com": [...CN_DNS_PLAIN],
                "time.android.com": [...CN_DNS_PLAIN],
                "time.nist.gov": [...CN_DNS_PLAIN],
                "ntp.aliyun.com": [...CN_DNS_PLAIN],
                "ntp.tencent.com": [...CN_DNS_PLAIN],
                "ntp.ntsc.ac.cn": [...CN_DNS_PLAIN],
                "rule-set:private-domain": ["system://"]
            },
            INHERIT_SUB_DNS && !hasFallbackComplexity ? subPolicy : {},
            {
                "rule-set:games-download-cn-domain": [...CN_DNS_DOH],
                "rule-set:apple-cn-domain": [...CN_DNS_DOH],
                "rule-set:microsoft-cn-domain": [...CN_DNS_DOH],
                "rule-set:cn-domain": [...CN_DNS_DOH]
            }
        )
    };

    // hosts 位于顶层而非 dns 下；若订阅误放在 dns.hosts，迁回顶层（顶层已有同名键优先）
    if (isPlainObject(subDNS.hosts) && Object.keys(subDNS.hosts).length > 0) {
        params.hosts = Object.assign(
            {},
            subDNS.hosts,
            isPlainObject(params.hosts) ? params.hosts : {}
        );
    }

    // 远程规则集：本仓 rules 分支每日同步编译的 .mrs 二进制规则集
    const RS_BASE = `${CDN_PREFIX}/kanwox/Proxy-Rule@rules/mrs`;

    const domainProvider = (name, interval = RS_INTERVAL) => ({
        type: "http",
        behavior: "domain",
        format: "mrs",
        url: `${RS_BASE}/domain/${name}.mrs`,
        path: `./ruleset/domain-${name}.mrs`,
        interval
    });

    const ipProvider = name => ({
        type: "http",
        behavior: "ipcidr",
        format: "mrs",
        url: `${RS_BASE}/ip/${name}.mrs`,
        path: `./ruleset/ip-${name}.mrs`,
        interval: RS_INTERVAL
    });

    // 引用名 → rules 分支规则集 ID（共 21 个域名集，ads-domain 单独使用 ADS_INTERVAL）
    const DOMAIN_SETS = {
        "private-domain": "private",
        "synology-domain": "synology",
        "games-download-cn-domain": "games-download-cn",
        "apple-cn-domain": "apple-cn",
        "microsoft-cn-domain": "microsoft-cn",
        "youtube-domain": "youtube",
        "twitter-domain": "twitter",
        "tiktok-domain": "tiktok",
        "telegram-domain": "telegram",
        "spotify-domain": "spotify",
        "ai-domain": "ai",
        "github-domain": "github",
        "steam-domain": "steam",
        "paypal-domain": "paypal",
        "tv-domain": "tv",
        "google-domain": "google",
        "apple-domain": "apple",
        "microsoft-domain": "microsoft",
        "proxy-domain": "proxy",
        "cn-domain": "cn"
    };

    const IP_SETS = {
        "private-ip": "private-ip",
        "telegram-ip": "telegram-ip",
        "cn-ip": "cn-ip"
    };

    // 重建 rule-providers；订阅节点解析引用的 provider 由 carriedRuleProviders 迁入
    params["rule-providers"] = {};

    Object.keys(DOMAIN_SETS).forEach(key => {
        params["rule-providers"][key] = domainProvider(DOMAIN_SETS[key]);
    });

    // 广告规则集（每日更新）
    params["rule-providers"]["ads-domain"] = domainProvider("ads", ADS_INTERVAL);

    Object.keys(IP_SETS).forEach(key => {
        params["rule-providers"][key] = ipProvider(IP_SETS[key]);
    });

    const renamedRS = {};

    // 并入订阅节点解析引用的 rule-set；与自建同名时改名 sub-<原名>（冲突加序号），并同步改写 policy 键
    // type: file 指向订阅方本地文件，搬运会令内核启动报错，连同 policy 中的引用一并丢弃
    const droppedCarriedRS = new Set();

    Object.keys(carriedRuleProviders).forEach(name => {
        const provider = carriedRuleProviders[name];

        if (
            !isPlainObject(provider) ||
            String(provider.type || "").trim().toLowerCase() === "file"
        ) {
            droppedCarriedRS.add(name);
            return;
        }

        let finalName = name;

        if (hasOwn(params["rule-providers"], name)) {
            let suffix = 1;
            finalName = "sub-" + name;

            while (
                hasOwn(params["rule-providers"], finalName) ||
                hasOwn(carriedRuleProviders, finalName)
            ) {
                suffix++;
                finalName = "sub-" + name + "-" + suffix;
            }

            renamedRS[name] = finalName;
        }

        // path 可能含绝对路径或 ../ 越界，也可能与自建缓存文件冲突；统一规范至 ./ruleset/ 下并保留原扩展名
        const finalProvider = Object.assign({}, provider);

        // 清洗搬运 provider 的悬空 proxy 字段（同步改名表，无效出站删除以回退默认直连）
        Object.keys(finalProvider).forEach(key => {
            if (key.toLowerCase() !== "proxy") return;
            const raw = finalProvider[key];
            if (typeof raw !== "string" || raw.trim() === "") {
                delete finalProvider[key];
                return;
            }
            const trimmed = raw.trim();
            const resolved = proxyRenames.get(trimmed) || trimmed;
            const validOutbound =
                OWN_GROUPS.indexOf(resolved) !== -1 ||
                REGION_NAMES.has(resolved) ||
                PROXY_NAMES.has(resolved) ||
                isOutboundBuiltin(resolved) ||
                (tailscaleEnabled && resolved === "TAILSCALE");
            if (validOutbound) finalProvider[key] = resolved;
            else delete finalProvider[key];
        });

        if (
            typeof finalProvider.path === "string" &&
            finalProvider.path.trim().length > 0
        ) {
            const segs = finalProvider.path.trim().split(/[\\/]/);
            const base = segs[segs.length - 1];
            const dot = base.lastIndexOf(".");
            const ext = dot > 0 ? base.slice(dot) : "";
            const safeName = finalName.replace(/[^A-Za-z0-9._-]/g, "_");
            const filePrefix = safeName.startsWith("sub-")
                ? safeName
                : "sub-" + safeName;

            finalProvider.path = `./ruleset/${filePrefix}${ext}`;
        }

        params["rule-providers"][finalName] = finalProvider;
    });

    if (
        (Object.keys(renamedRS).length > 0 ||
            droppedCarriedRS.size > 0) &&
        params.dns["proxy-server-nameserver-policy"]
    ) {
        const oldPolicy =
            params.dns["proxy-server-nameserver-policy"];
        const newPolicy = {};

        Object.keys(oldPolicy).forEach(key => {
            const names = ruleSetNames(key);

            if (names.length === 0) {
                mergePolicyEntry(newPolicy, key, oldPolicy[key]);
                return;
            }

            // 被丢弃的 file 类型引用从键里剔除，整条作废
            const keptNames = names.filter(
                name => !droppedCarriedRS.has(name)
            );

            if (keptNames.length === 0) return;

            const rewrittenNames = keptNames.map(
                name => renamedRS[name] || name
            );

            mergePolicyEntry(
                newPolicy,
                "rule-set:" + rewrittenNames.join(","),
                oldPolicy[key]
            );
        });

        if (Object.keys(newPolicy).length > 0) {
            params.dns["proxy-server-nameserver-policy"] = newPolicy;
        } else {
            delete params.dns["proxy-server-nameserver-policy"];
        }
    }

    // 默认指纹补全：vless/vmess/trojan/anytls TLS 节点、ss（shadow-tls / jls，Concord 读顶层 client-fingerprint）、snell（shadow-tls / jls）与 xhttp download-settings；不覆盖已有取值
    const FP_OK = ["vless", "vmess", "trojan", "anytls"];
    const SS_TLS_PLUGINS = new Set(["shadow-tls", "jls"]);
    const hasRealityKey = opts =>
        isPlainObject(opts) &&
        typeof opts["public-key"] === "string" &&
        opts["public-key"].trim() !== "";

    params.proxies.forEach(proxy => {
        // 订阅关闭 IPv6 或节点已显式设置时不注入；direct/reject/dns/rematch 虚拟出站无需 ip-version
        if (
            dnsIPv6 &&
            proxy.type !== "direct" &&
            proxy.type !== "reject" &&
            proxy.type !== "dns" &&
            proxy.type !== "rematch" &&
            !("ip-version" in proxy)
        ) {
            proxy["ip-version"] = DEFAULT_IP_VERSION;
        }

        if (
            FP_OK.indexOf(proxy.type) !== -1 &&
            !proxy["client-fingerprint"]
        ) {
            const usesTLS =
                proxy.type === "trojan" ||
                proxy.type === "anytls" ||
                proxy.tls === true ||
                hasRealityKey(proxy["reality-opts"]);

            if (usesTLS) {
                proxy["client-fingerprint"] = "chrome";
            }
        }

        if (
            proxy.type === "ss" &&
            SS_TLS_PLUGINS.has(String(proxy.plugin || "").toLowerCase()) &&
            !proxy["client-fingerprint"]
        ) {
            proxy["client-fingerprint"] = "chrome";
        }

        if (proxy.type === "snell" && !proxy["client-fingerprint"]) {
            const obfsMode = isPlainObject(proxy["obfs-opts"])
                ? String(proxy["obfs-opts"].mode || "").toLowerCase()
                : "";
            if (obfsMode === "shadow-tls" || obfsMode === "jls") {
                proxy["client-fingerprint"] = "chrome";
            }
        }

        if (
            (proxy.type === "vless" ||
                proxy.type === "vmess" ||
                proxy.type === "trojan") &&
            isPlainObject(proxy["xhttp-opts"]) &&
            isPlainObject(proxy["xhttp-opts"]["download-settings"])
        ) {
            const ds = proxy["xhttp-opts"]["download-settings"];
            if (!ds["client-fingerprint"] && !proxy["client-fingerprint"]) {
                const dsUsesTLS =
                    ds.tls === true || hasRealityKey(ds["reality-opts"]);
                if (dsUsesTLS) {
                    ds["client-fingerprint"] = "chrome";
                }
            }
        }
    });

    const groups = [];

    // 代理：地区优选组 → 静态 → 直连；无可用地区组时静态置前避免默认落入直连，无可用节点时填充 REJECT 占位
    groups.push({
        name: "代理",
        type: "select",
        icon: qureIcon("Proxy.png"),
        proxies:
            usableNames.length > 0
                ? hasActiveRegions
                    ? [...activeRegionNames, "静态", "直连"]
                    : ["静态", "直连"]
                : ["REJECT", "直连"],
        "empty-fallback": "REJECT"
    });

    // 静态：包含全部有效节点，供手动直选单节点
    groups.push({
        name: "静态",
        type: "select",
        icon: qureIcon("Static.png"),
        proxies: usableNames.length > 0 ? [...usableNames] : ["REJECT"],
        "empty-fallback": "REJECT"
    });

    // 隐藏直连组，供策略组统一引用
    groups.push({
        name: "直连",
        type: "select",
        hidden: true,
        icon: qureIcon("Direct.png"),
        proxies: ["DIRECT"]
    });

    const appProxiesList = [
        "代理",
        "直连",
        ...activeRegionNames
    ];

    // 业务策略组：策略目标在前，未被地区组收录的有效节点在后
    apps.forEach(app => {
        const appProxies = [...appProxiesList, ...unmatchedNames];
        groups.push({
            name: app.name,
            type: "select",
            ...(app.defaultSelected && appProxies.includes(app.defaultSelected)
                ? { "default-selected": app.defaultSelected }
                : {}),
            icon: qureIcon(app.icon),
            proxies: appProxies
        });
    });

    // 地区组默认使用 Concord 原生 smart 组，支持失败重拨与域名粘性
    const regionGroupType =
        REGION_GROUP_TYPE === "url-test" ? "url-test" : "smart";
    const smartPriority =
        regionGroupType === "smart" &&
        typeof SMART_POLICY_PRIORITY === "string" &&
        SMART_POLICY_PRIORITY.trim() !== ""
            ? { "policy-priority": SMART_POLICY_PRIORITY.trim() }
            : {};

    activeRegions.forEach(region => {
        groups.push({
            name: region.name,
            type: regionGroupType,
            icon: region.icon,
            proxies: regionNodeNames.get(region.name),
            "empty-fallback": "REJECT",
            url: TEST_URL_PROXY,
            interval: 300,
            tolerance: 30,
            lazy: true,
            timeout: 5000,
            "max-failed-times": 5,
            "expected-status": 204,
            ...smartPriority
        });
    });

    // 兜底必须保持为最后一个策略组，默认出口为代理
    groups.push({
        name: "兜底",
        type: "select",
        icon: qureIcon("Final.png"),
        proxies: [...appProxiesList, ...unmatchedNames]
    });

    // 全部节点被 excludeFilter 过滤时「代理」已填充 REJECT 占位，转换期留一条告警便于排查
    if (usableNames.length === 0) {
        warnLog(
            "[ConcordRule.js] 订阅节点全部被 excludeFilter 过滤，「代理」组已填充 REJECT 占位，需代理的流量将被拒绝，直连规则不受影响；请检查 excludeFilter 或节点命名。"
        );
    }

    params["proxy-groups"] = groups;

    // 规则先命中先决定，顺序：私网/广告 → NAS 与国内大厂分发直连 → 传输层兜底（NTP、QUIC，须先于应用分流）→ 应用分流 → 国内直连 → MATCH
    // cn-domain 排在 Google / Apple / Microsoft 之后，避免其海外或国际服务域名被直连截胡
    params.rules = [
        // 防止代理回环
        "IP-CIDR,127.0.0.0/8,REJECT,no-resolve",
        "IP-CIDR,0.0.0.0/32,REJECT,no-resolve",
        "IP-CIDR6,::1/128,REJECT,no-resolve",
        "IP-CIDR6,::/128,REJECT,no-resolve",
        "AND,((IN-TYPE,TUN),(DST-PORT,853)),REJECT",

        "RULE-SET,private-domain,DIRECT",
        "DOMAIN-SUFFIX,home,DIRECT",
        "DOMAIN,captive.apple.com,DIRECT",
        "DOMAIN-SUFFIX,msftconnecttest.com,DIRECT",
        "DOMAIN-SUFFIX,msftncsi.com,DIRECT",
        "DOMAIN,lancache.steamcontent.com,DIRECT",
        "RULE-SET,private-ip,DIRECT,no-resolve",
        "RULE-SET,ads-domain,REJECT",
        // 群晖官方服务及其 DDNS 直连；须早于 proxy-domain 和 MATCH
        "RULE-SET,synology-domain,DIRECT",
        // 游戏平台及 Apple / Microsoft 中国大陆服务直连；须早于 Steam / Apple / Microsoft 分流组
        "RULE-SET,games-download-cn-domain,DIRECT",
        "RULE-SET,apple-cn-domain,DIRECT",
        "RULE-SET,microsoft-cn-domain,DIRECT",
        // 系统对时优先于业务分流：很多节点丢弃/限制 UDP 123，时间偏差会连带导致全局 TLS 证书校验失败
        "AND,((DST-PORT,123),(NETWORK,udp)),DIRECT",
        ...(BLOCK_QUIC
            ? [
                  "AND,((DST-PORT,443),(NETWORK,udp),(NOT,((OR,((RULE-SET,cn-domain),(RULE-SET,cn-ip,no-resolve)))))),REJECT-DROP"
              ]
            : []),

        "RULE-SET,youtube-domain,YouTube",
        "RULE-SET,twitter-domain,X",
        "RULE-SET,tiktok-domain,TikTok",
        "RULE-SET,telegram-domain,Telegram",
        // Telegram IP 段规则加 no-resolve 避免域名流量中途触发同步 DNS 解析；客户端仍会对真实 IP 匹配兜底
        "RULE-SET,telegram-ip,Telegram,no-resolve",
        "RULE-SET,spotify-domain,Spotify",
        "RULE-SET,ai-domain,AI",
        "RULE-SET,github-domain,GitHub",
        "RULE-SET,steam-domain,Steam",
        "RULE-SET,paypal-domain,PayPal",

        "RULE-SET,tv-domain,TV",

        "RULE-SET,google-domain,Google",
        "RULE-SET,apple-domain,Apple",
        "RULE-SET,microsoft-domain,Microsoft",

        "RULE-SET,proxy-domain,代理",

        "RULE-SET,cn-domain,DIRECT",

        "RULE-SET,cn-ip,DIRECT",

        "MATCH,兜底",
        // 当兜底所选节点不支持 UDP（udp: false）时，Concord 会跳过 MATCH 继续向下匹配并默认回退 DIRECT；
        // 后置 UDP 拒接防止非 UDP 节点泄漏真实 IP（兜底切换为 DIRECT 时已于 MATCH 命中返回，不受影响）
        "NETWORK,UDP,REJECT"
    ];

    // ── 字段净化：订阅透传内容 ──

    // 1) 顶层功能键黑名单；客户端自管设置原样透传
    CONCORD_TOP_DROP.forEach(key => {
        delete params[key];
    });

    // 订阅 sub-rules 引用原组/规则集，重建后必然悬空；脚本不生成 SUB-RULE 规则，整段丢弃
    delete params["sub-rules"];

    // 2) 清理 tun / tls 中 Concord 不支持的配置项，并将 bbr3 回退为 bbr
    if (isPlainObject(params.tun)) {
        CONCORD_TUN_DROP.forEach(key => {
            delete params.tun[key];
        });
        if (
            typeof params.tun["congestion-controller"] === "string" &&
            params.tun["congestion-controller"].trim().toLowerCase() === "bbr3"
        ) {
            params.tun["congestion-controller"] = "bbr";
        }
    }
    if (isPlainObject(params.tls)) {
        CONCORD_TLS_DROP.forEach(key => {
            delete params.tls[key];
        });
    }

    // 3) rule-providers：删无效非对象条目与 path-in-bundle（override-expr 仅属 proxy-providers）
    const droppedProviders = new Set();
    Object.keys(params["rule-providers"]).forEach(name => {
        const provider = params["rule-providers"][name];
        if (!isPlainObject(provider)) {
            delete params["rule-providers"][name];
            droppedProviders.add(name);
            return;
        }
        delete provider["path-in-bundle"];
    });

    // 4) DNS 上游：剔除不支持的协议，dhcp:// 规范化为 system://；
    // 清理后为空的列表回退脚本默认值
    const cleanDnsList = list => [
        ...new Set(
            stringList(list)
                .filter(
                    entry =>
                        !CONCORD_DNS_SCHEME_DROP.test(
                            entry.split("#")[0].trim()
                        )
                )
                .map(entry =>
                    entry.replace(/^dhcp:\/\/[^#]*/i, "system://")
                )
        )
    ];

    const cleanDnsPolicy = policy => {
        const out = {};
        Object.keys(policy).forEach(key => {
            const cleaned = cleanDnsList(policy[key]);
            // 清空的 policy 键整条删除，避免 Concord 对空列表回 REFUSED
            if (cleaned.length > 0) out[key] = cleaned;
        });
        return out;
    };

    params.dns.nameserver = cleanDnsList(params.dns.nameserver);
    if (params.dns.nameserver.length === 0) {
        params.dns.nameserver = [
            "https://1.1.1.1/dns-query#代理",
            "https://8.8.8.8/dns-query#代理"
        ];
    }
    params.dns["default-nameserver"] = cleanDnsList(
        params.dns["default-nameserver"]
    );
    if (params.dns["default-nameserver"].length === 0) {
        params.dns["default-nameserver"] = [...CN_DNS_PLAIN];
    }
    params.dns["direct-nameserver"] = cleanDnsList(
        params.dns["direct-nameserver"]
    );
    if (params.dns["direct-nameserver"].length === 0) {
        params.dns["direct-nameserver"] = [...CN_DNS_PLAIN];
    }
    params.dns["proxy-server-nameserver"] = cleanDnsList(
        params.dns["proxy-server-nameserver"]
    );
    if (params.dns["proxy-server-nameserver"].length === 0) {
        // Concord 禁止 policy 存在时 proxy-server-nameserver 为空（硬报错），兜底国内 DoH
        params.dns["proxy-server-nameserver"] = [...CN_DNS_DOH];
    }
    params.dns["nameserver-policy"] = cleanDnsPolicy(
        params.dns["nameserver-policy"]
    );
    if (params.dns["proxy-server-nameserver-policy"]) {
        params.dns["proxy-server-nameserver-policy"] = cleanDnsPolicy(
            params.dns["proxy-server-nameserver-policy"]
        );
    }

    // 5) 被丢弃 provider 的引用清理：DNS policy 的 rule-set 键与 fake-ip-filter 条目
    if (droppedProviders.size > 0) {
        [
            "nameserver-policy",
            "proxy-server-nameserver-policy"
        ].forEach(field => {
            const policy = params.dns[field];
            if (!isPlainObject(policy)) return;
            const next = {};
            Object.keys(policy).forEach(key => {
                const names = ruleSetNames(key);
                if (names.length === 0) {
                    next[key] = policy[key];
                    return;
                }
                const kept = names.filter(
                    name => !droppedProviders.has(name)
                );
                if (kept.length === 0) return;
                next["rule-set:" + kept.join(",")] = policy[key];
            });
            params.dns[field] = next;
        });
        params.dns["fake-ip-filter"] = params.dns[
            "fake-ip-filter"
        ].filter(item => {
            const text = String(item);
            const legacy = /^rule-set:(.+)$/i.exec(text);
            if (legacy) return !droppedProviders.has(legacy[1].trim());
            const rule = /^RULE-SET,([^,]+),/i.exec(text);
            if (rule) return !droppedProviders.has(rule[1].trim());
            return true;
        });
    }
    if (
        params.dns["proxy-server-nameserver-policy"] &&
        Object.keys(params.dns["proxy-server-nameserver-policy"])
            .length === 0
    ) {
        delete params.dns["proxy-server-nameserver-policy"];
    }

    // 6) hosts：删除非法条目、自映射与别名环
    if (isPlainObject(params.hosts)) {
        concordCleanHosts(params.hosts);
    }

    // 7) dialer-proxy 引用校验：同步改名映射，校验 ntp / mesh.tailscale 拨号代理，再清除悬空引用与环（避免整份拒载）
    concordFixDialers(
        params,
        params["proxy-groups"],
        proxyRenames,
        tailscaleEnabled
    );

    // 8) listeners / tunnels 引用校验：同步改名映射，清除悬空 proxy（含 GLOBAL）与已删 sub-rules 的 rule 引用（避免整份拒载）
    concordFixInbounds(params, proxyRenames, tailscaleEnabled);

    // 9) hosts 域名别名展开到节点 server：proxy-server-nameserver 直查 DoH 时不经本地 DNS 监听的 hosts 别名改写，
    //    在配置期将域名到域名的映射直接展开到节点；成环时中止展开不改写 server，展开时保留原域名作为 TLS SNI 与 HTTP Host
    if (isPlainObject(params.hosts) && Array.isArray(params.proxies)) {
        const hostAliasMap = new Map();
        for (const key of Object.keys(params.hosts)) {
            const normKey = key.trim().replace(/\.+$/, "").toLowerCase();
            if (
                !normKey ||
                normKey.includes("*") ||
                normKey.startsWith("+.") ||
                normKey.startsWith(".")
            ) {
                continue;
            }
            const rawVal = params.hosts[key];
            const valStr =
                typeof rawVal === "string"
                    ? rawVal
                    : Array.isArray(rawVal) &&
                        rawVal.length === 1 &&
                        typeof rawVal[0] === "string"
                      ? rawVal[0]
                      : "";
            const target = valStr.trim().replace(/\.+$/, "");
            if (
                !target ||
                target === "lan" ||
                target.startsWith("script:") ||
                /\s/.test(target) ||
                isIpLiteral(target)
            ) {
                continue;
            }
            hostAliasMap.set(normKey, target);
        }

        if (hostAliasMap.size > 0) {
            const TLS_SNI_TYPES = new Set([
                "trojan",
                "anytls",
                "hysteria",
                "hysteria2",
                "tuic",
                "juicity",
                "shadowquic",
                "naive"
            ]);
            const hasHeaderKey = (headers, name) =>
                isPlainObject(headers) &&
                Object.keys(headers).some(
                    k => k.toLowerCase() === name && Boolean(headers[k])
                );
            for (const proxy of params.proxies) {
                if (!proxy || typeof proxy.server !== "string") continue;
                const origServer = proxy.server.trim().replace(/\.+$/, "");
                if (!origServer) continue;
                let cur = origServer;
                const seen = new Set([cur.toLowerCase()]);
                let cycled = false;
                while (hostAliasMap.has(cur.toLowerCase())) {
                    const next = hostAliasMap.get(cur.toLowerCase());
                    if (seen.has(next.toLowerCase())) {
                        cycled = true;
                        break;
                    }
                    seen.add(next.toLowerCase());
                    cur = next;
                }
                if (cycled || cur.toLowerCase() === origServer.toLowerCase()) {
                    continue;
                }

                if (proxy.type === "vmess" || proxy.type === "vless") {
                    const usesTLS =
                        proxy.tls === true ||
                        hasRealityKey(proxy["reality-opts"]);
                    if (usesTLS && !proxy.servername && !proxy.sni) {
                        proxy.servername = origServer;
                    }
                } else if (
                    (TLS_SNI_TYPES.has(proxy.type) || proxy.tls === true) &&
                    !proxy.sni &&
                    !proxy.servername
                ) {
                    proxy.sni = origServer;
                }

                // 保留传输层 HTTP Host，避免展开 server 后 CDN/反代因缺少原 Host 返回 403/404
                const net = String(proxy.network || "").toLowerCase();
                if (net === "ws" || isPlainObject(proxy["ws-opts"])) {
                    const opts = isPlainObject(proxy["ws-opts"])
                        ? proxy["ws-opts"]
                        : (proxy["ws-opts"] = {});
                    if (!hasHeaderKey(opts.headers, "host")) {
                        if (!isPlainObject(opts.headers)) opts.headers = {};
                        opts.headers.Host = origServer;
                    }
                }
                if (net === "http" || isPlainObject(proxy["http-opts"])) {
                    const opts = isPlainObject(proxy["http-opts"])
                        ? proxy["http-opts"]
                        : (proxy["http-opts"] = {});
                    if (!hasHeaderKey(opts.headers, "host")) {
                        if (!isPlainObject(opts.headers)) opts.headers = {};
                        opts.headers.Host = [origServer];
                    }
                }
                if (net === "xhttp" || isPlainObject(proxy["xhttp-opts"])) {
                    const opts = isPlainObject(proxy["xhttp-opts"])
                        ? proxy["xhttp-opts"]
                        : (proxy["xhttp-opts"] = {});
                    if (!opts.host) opts.host = origServer;
                }
                if (
                    proxy.type === "ss" &&
                    isPlainObject(proxy["plugin-opts"]) &&
                    !proxy["plugin-opts"].host &&
                    ["obfs", "v2ray-plugin", "shadow-tls", "jls"].includes(
                        String(proxy.plugin || "").toLowerCase()
                    )
                ) {
                    proxy["plugin-opts"].host = origServer;
                }
                if (
                    proxy.type === "snell" &&
                    isPlainObject(proxy["obfs-opts"]) &&
                    proxy["obfs-opts"].mode &&
                    !proxy["obfs-opts"].host
                ) {
                    proxy["obfs-opts"].host = origServer;
                }

                proxy.server = cur;
            }
        }
    }

    return params;
}

if (typeof module !== "undefined") {
    module.exports = main;
    module.exports.main = main;
}
