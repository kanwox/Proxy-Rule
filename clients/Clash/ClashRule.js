// 需较新的 mihomo 内核（最低 ≥ 1.19.28，推荐 ≥ 1.19.35）；首次启动联网下载规则集，在日志确认全部下载成功。

// ── 可调参数 ──
const CDN_PREFIX = "https://cdn.jsdmirror.com/gh"; // 规则集与图标镜像前缀（遇突发限流 403 可改用其他 GitHub 镜像）
const DEFAULT_IP_VERSION = "dual"; // 双栈偏好：dual(并发择优) / ipv6-prefer / ipv4-prefer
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

// 剔除节点名中用于干扰匹配的零宽/不可见字符，保留 ZWNJ(200C)/ZWJ(200D) 与变体选择符以维持 emoji 完整
const INVISIBLE_CHARS_RE =
    /[\u00AD\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u115F\u1160\u3164\uFFA0]/g;
const toMatchableName = name =>
    typeof name === "string" ? name.replace(INVISIBLE_CHARS_RE, "") : "";

const isIpv4 = value => {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return false;
    return value.split(".").every(part => {
        if (part.length > 1 && part.startsWith("0")) return false;
        return Number(part) <= 255;
    });
};

const isIp = value => {
    if (typeof value !== "string") return false;
    let candidate = value.trim();
    if (!candidate) return false;
    if (isIpv4(candidate)) return true;
    if (candidate.startsWith("[") && candidate.endsWith("]")) {
        candidate = candidate.slice(1, -1);
    }
    const zoneIdx = candidate.indexOf("%");
    if (zoneIdx !== -1) {
        const zone = candidate.slice(zoneIdx + 1);
        if (!zone || /[\s%]/.test(zone)) return false;
        candidate = candidate.slice(0, zoneIdx);
    }
    if (!candidate.includes(":")) return false;
    const halves = candidate.split("::");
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
    params.proxies.forEach(proxy => {
        if (typeof proxy.type === "string") {
            proxy.type = proxy.type.trim().toLowerCase();
        }
    });

    // proxy-providers 订阅的节点在内核运行时才拉取，预处理脚本无法读取节点列表来生成地区组与过滤规则；
    // 不支持该形态，直接拒绝生成
    if (
        isPlainObject(params["proxy-providers"]) &&
        Object.keys(params["proxy-providers"]).length > 0
    ) {
        throw new Error(
            "[ClashRule.js] 检测到 proxy-providers 订阅。本脚本需在预处理阶段读取节点列表以动态生成 23 地区组并过滤信息节点，不支持 proxy-providers 形态；请改用节点平铺订阅，或将订阅转换为标准 Clash 节点列表后导入。"
        );
    }

    // 记住面板手动选择与 fake-ip 缓存；订阅已设置的项以订阅为准
    params.profile = Object.assign(
        { "store-selected": true, "store-fake-ip": true },
        isPlainObject(params.profile) ? params.profile : {}
    );

    // 订阅原始 rule-providers 快照：判断 rule-set: 依赖是否确有定义，须在下方覆写前读取
    const subRuleProviders = isPlainObject(params["rule-providers"])
        ? Object.assign({}, params["rule-providers"])
        : {};

    const basicOptions = {
        "unified-delay": true,
        "tcp-concurrent": TCP_CONCURRENT,
        // 不匹配进程名：省掉每条连接的进程查找
        "find-process-mode": "off",
        // 全量规则均使用 .mrs rule-providers，关闭 Geo 数据库后台自动更新
        "geo-auto-update": false,
        // TCP 保活（秒）：平衡移动端电量与 NAT 会话活性，避免被中间网关静默重置
        "keep-alive-idle": 300,
        "keep-alive-interval": 30
    };
    // IPv6 默认开启；订阅显式关闭则尊重（纯 IPv4 下双栈重试与 AAAA fake-ip 有兼容问题）
    const ipv6Enabled = params.ipv6 !== false;
    params.ipv6 = ipv6Enabled;
    Object.assign(params, basicOptions);
    // 清除全局指纹字段，统一在节点级按协议补全 client-fingerprint
    delete params["global-client-fingerprint"];
    // 订阅 sub-rules 引用原组/规则集，重建后必然悬空并导致内核拒载；脚本不生成 SUB-RULE，整段丢弃
    delete params["sub-rules"];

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
            // 跳过米家非标准 SNI 与 Apple 推送长连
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

    // 内建策略名。RULES 由内核单独特判：DNS 连接按路由规则出站，不查策略表
    const BUILTIN_POLICIES = new Set([
        "DIRECT",
        "REJECT",
        "REJECT-DROP",
        "COMPATIBLE",
        "PASS",
        "PASS-RULE",
        "GLOBAL",
        "RULES"
    ]);

    // 内核中节点与策略组共享同一命名空间，且要求节点名唯一：与自建组/地区组/内建 outbound 重名的节点、
    // 以及订阅内的重名节点，都会让内核启动直接报错，这里抢先改名。须在地区统计、PROXY_NAMES 收集与
    // 组生成前完成；改名后的节点名照常参与地区分类（如 "节点·US" 仍命中 US 正则的独立 token 条件）
    const RESERVED_NAMES = new Set([
        ...OWN_GROUPS,
        ...regions.map(region => region.name),
        ...BUILTIN_POLICIES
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

    // 内核用 Go 正则，JS 侧按是否有 (?i) 前缀决定是否开启大小写不敏感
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

    const hasOwn = (object, key) =>
        Object.prototype.hasOwnProperty.call(object, key);

    // 取自实际会建组的 activeRegions，避免引用到节点不足未建组的地区（内核找不到目标组）
    const REGION_NAMES = new Set(activeRegionNames);

    // 包含自定义 type: direct 节点（DNS 可经直连出站指定网卡/参数），排除 reject / dns / rematch
    const PROXY_NAMES = new Set(
        params.proxies
            .filter(
                proxy =>
                    proxy &&
                    proxy.type !== "reject" &&
                    proxy.type !== "dns" &&
                    proxy.type !== "rematch" &&
                    proxy.name
            )
            .map(proxy => proxy.name)
    );

    // 可作为出站（dialer-proxy / rule-provider.proxy）的内建策略名，排除非出站指令
    const isOutboundBuiltin = name =>
        BUILTIN_POLICIES.has(name) &&
        name !== "RULES" &&
        name !== "PASS" &&
        name !== "PASS-RULE" &&
        !name.startsWith("REJECT");

    // 校验 DNS 条目尾部 "#目标"：仅放行真实出站内建名（DIRECT / COMPATIBLE / GLOBAL，排除 PASS / REJECT*）与 RULES；
    // 指向已删除对象则剥掉并补 #RULES
    const refValid = ref =>
        isOutboundBuiltin(ref) ||
        ref === "RULES" ||
        OWN_GROUPS.indexOf(ref) !== -1 ||
        REGION_NAMES.has(ref) ||
        PROXY_NAMES.has(ref);

    // mihomo DNS URL 尾部 # 后常见的无等号布尔参数：内核将无 "=" 段按代理/网卡名解析，
    // 须归一化为 `${flag}=true`（respect-rules 转 #RULES 或剥离），避免覆盖前置 #proxy
    // 注：name-cert-verify 为证书校验域名字符串参数，非布尔开关，不列入此表
    const DNS_BARE_FLAGS = new Set([
        "h3",
        "ecs-override",
        "skip-cert-verify",
        "disable-ipv4",
        "disable-ipv6",
        "respect-rules"
    ]);
    const isDnsBareFlag = part => {
        const lower = part.toLowerCase();
        return DNS_BARE_FLAGS.has(lower) || /^disable-qtype-\d+$/.test(lower);
    };

    const safeDecode = value => {
        try {
            return decodeURIComponent(value);
        } catch {
            return value;
        }
    };

    const subInterfaceName =
        typeof params["interface-name"] === "string"
            ? params["interface-name"].trim()
            : "";

    // 常见网卡名模式（Linux / macOS / BSD / Android / OpenWrt），避免误把网卡绑定当成悬空策略组改写为 #RULES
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

    // 校验域名模式合法性，过滤非法通配、空标签与尾随点：
    // 拒绝尾部点、空白、空标签（首个 "." 除外）、局部通配（time*.com / *a.com）、非首段 "+" 及裸通吃项
    const isValidDomainPattern = (pattern, allowStar = false) => {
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

    // 将传统 blacklist 模式的 fake-ip-filter 域名模式转为 rule 模式条目数组；
    // 校验域名模式后展开为 DOMAIN / DOMAIN-SUFFIX / DOMAIN-WILDCARD 规则
    const toRealIpRules = pattern => {
        const s = String(pattern).trim();
        if (!s || s.includes(",") || /^(rule-set|geosite|geoip):/i.test(s)) {
            return [];
        }
        if (!isValidDomainPattern(s)) return [];

        if (s.startsWith("+.")) {
            const rest = s.slice(2);
            if (rest.includes("*")) {
                return [
                    "DOMAIN-WILDCARD," + rest + ",real-ip",
                    "DOMAIN-WILDCARD,*." + rest + ",real-ip"
                ];
            }
            return ["DOMAIN-SUFFIX," + rest + ",real-ip"];
        }

        if (s.startsWith(".")) {
            return ["DOMAIN-WILDCARD,*." + s.slice(1) + ",real-ip"];
        }

        if (s.includes("*")) {
            return ["DOMAIN-WILDCARD," + s + ",real-ip"];
        }

        return ["DOMAIN," + s + ",real-ip"];
    };

    // 清洗订阅已有的 rule 模式 fake-ip-filter 条目：按白名单仅保留 mihomo 允许的纯域名规则，
    // 剔除 IP-CIDR / DST-PORT / AND / RULE-SET / GEOSITE / GEOIP / MATCH / 非法域名与空白
    const sanitizeFakeIpRule = rule => {
        const parts = String(rule)
            .split(",")
            .map(part => part.trim());
        if (parts.length !== 3) return null;

        const ruleType = parts[0].toUpperCase();
        const payload = parts[1];
        const action = parts[2].toLowerCase();

        if (action !== "fake-ip" && action !== "real-ip") return null;
        if (payload === "" || /\s/.test(payload)) return null;

        if (ruleType === "DOMAIN" || ruleType === "DOMAIN-SUFFIX") {
            if (
                payload.includes("*") ||
                payload.includes("+") ||
                payload.startsWith(".") ||
                !isValidDomainPattern(payload)
            ) {
                return null;
            }
            return `${ruleType},${payload},${action}`;
        }

        if (ruleType === "DOMAIN-KEYWORD") {
            return `${ruleType},${payload},${action}`;
        }

        if (ruleType === "DOMAIN-WILDCARD") {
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
            return `${ruleType},${payload},${action}`;
        }

        return null;
    };

    const mergePolicyEntry = (target, key, servers) => {
        if (!key || servers.length === 0) return;

        if (hasOwn(target, key)) {
            target[key] = [...new Set([...target[key], ...servers])];
        } else {
            target[key] = [...new Set(servers)];
        }
    };

    // 特殊内建 DNS 协议不走代理路由，无需补 #RULES
    const isSpecialDnsScheme = s =>
        /^(system|rcode|dhcp):\/\//i.test(s) ||
        s.toLowerCase() === "system";

    // 解析 DNS 片段含 "=" 的键值参数；键名小写化，值去除首尾空白
    const parseDnsParam = decoded => {
        const eq = decoded.indexOf("=");
        if (eq === -1) return null;
        return {
            key: decoded.slice(0, eq).trim().toLowerCase(),
            value: decoded.slice(eq + 1).trim().toLowerCase()
        };
    };

    // # 后按 "&" 分段：含 "=" 的参数与网卡绑定原样保留，已知裸布尔标志归一化为 `${flag}=true`
    // （respect-rules 或 respect-rules=true 转为 #RULES）；代理/策略组名经百分号解码并优先查 proxyRenames 后校验，
    // 全部失效、或原订阅 respect-rules / 条目含 respect-rules 且无有效目标时补 #RULES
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
        const flagParts = [];
        const targetParts = [];
        let hasRespectRulesFlag = false;

        for (const part of rawParts) {
            const decoded = safeDecode(part);
            const kv = parseDnsParam(decoded);
            if (kv) {
                if (kv.key === "respect-rules") {
                    if (kv.value !== "false") {
                        hasRespectRulesFlag = true;
                    }
                    continue;
                }
                paramParts.push(part);
            } else if (isDnsBareFlag(decoded)) {
                const lower = decoded.toLowerCase();
                if (lower === "respect-rules") {
                    hasRespectRulesFlag = true;
                } else {
                    flagParts.push(lower + "=true");
                }
            } else {
                targetParts.push(part);
            }
        }

        const validTargets = [];

        for (const part of targetParts) {
            const decoded = safeDecode(part);
            const renamed = proxyRenames.get(decoded);

            if (renamed !== undefined && refValid(renamed)) {
                const encoded =
                    part !== decoded || /[\s#&%]/.test(renamed)
                        ? encodeURIComponent(renamed)
                        : renamed;
                validTargets.push(encoded);
                continue;
            }

            if (refValid(decoded) || isInterfaceBinding(decoded)) {
                validTargets.push(part);
            }
        }

        const needRulesFallback =
            !isSpecialDnsScheme(base) &&
            validTargets.length === 0 &&
            (targetParts.length > 0 || respectRules || hasRespectRulesFlag);

        const finalTargets = needRulesFallback ? ["RULES"] : validTargets;
        const finalParts = [...finalTargets, ...flagParts, ...paramParts];

        return finalParts.length > 0
            ? base + "#" + finalParts.join("&")
            : base;
    };

    // 节点解析 DNS 不得经代理/策略组或 respect-rules 出站，否则形成"需要节点才能解析节点"的循环；
    // 合法传输参数与网卡绑定保留，非路由裸布尔开关归一化为 `${flag}=true`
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
                const decoded = safeDecode(part);
                const kv = parseDnsParam(decoded);
                if (kv) {
                    if (kv.key === "respect-rules" && kv.value !== "false") {
                        return;
                    }
                    kept.push(part);
                } else if (isInterfaceBinding(decoded)) {
                    kept.push(part);
                } else if (isDnsBareFlag(decoded)) {
                    const lower = decoded.toLowerCase();
                    if (lower !== "respect-rules") {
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
            const decoded = safeDecode(part);
            const kv = parseDnsParam(decoded);
            if (kv) {
                if (kv.key === "respect-rules" && kv.value !== "false") {
                    hasRespectRulesFlag = true;
                }
                continue;
            }
            if (isDnsBareFlag(decoded)) {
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
                isIp(target)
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
                !isIp(lower) &&
                !lower.includes("*") &&
                !lower.includes("+") &&
                !lower.startsWith(".") &&
                isValidDomainPattern(lower)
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

        const rawSubNS = stringList(subDNS.nameserver);
        const rawSubPSN = stringList(subDNS["proxy-server-nameserver"]);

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

        const rawPolicy = asPlainObject(subDNS["nameserver-policy"]);
        const subPolicy = {};
        const directSubPolicy = {};

        // 统一输出 fake-ip-filter-mode: rule；
        // 订阅为缺省/blacklist 时逐项转换为 rule 条目，已为 rule 时清洗并保留合法条目，whitelist 语义相反直接跳过
        const modeRaw = subDNS["fake-ip-filter-mode"];
        const mode =
            typeof modeRaw === "string"
                ? modeRaw.trim().toLowerCase()
                : "";

        const subFilter =
            mode === "" || mode === "blacklist"
                ? stringList(subDNS["fake-ip-filter"]).flatMap(
                      toRealIpRules
                  )
                : mode === "rule"
                  ? stringList(subDNS["fake-ip-filter"])
                        .map(sanitizeFakeIpRule)
                        .filter(Boolean)
                  : [];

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

        // 逐键按逗号分段清洗：丢弃通吃段、非法 DomainTrie 模式、rule-set:/geosite:/geoip: 段、自指上游与空服务器列表；
        // 另提取原本直连、非 rcode://、非宽泛且命中节点域名的子集 directSubPolicy 供节点解析借道/迁移
        for (const key of Object.keys(rawPolicy)) {
            const rawServers = stringList(rawPolicy[key]).filter(
                item => !isSelfListen(item)
            );
            if (rawServers.length === 0) continue;

            const safeDomains = parsePolicyKey(key)
                .filter(
                    seg =>
                        seg.kind === "domain" &&
                        isValidDomainPattern(seg.value)
                )
                .map(seg => seg.value);

            if (safeDomains.length === 0) continue;

            const normKey = safeDomains.join(",");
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
                const matchedNodePatterns = safeDomains.filter(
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
        // 混合键拆分输出（域名段与 rule-set: 段独立），允许 "*"，拒绝内核硬报错的 "+" / "+." / 局部通配；空服务器列表直接丢弃
        const rawPSNPolicy = asPlainObject(
            subDNS["proxy-server-nameserver-policy"]
        );

        const subPSNPolicy = {};
        const carriedRuleProviders = {};

        for (const key of Object.keys(rawPSNPolicy)) {
            const { servers } = expandPsnServers(
                stringList(rawPSNPolicy[key]),
                false
            );
            if (servers.length === 0) continue;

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

                if (isValidDomainPattern(seg.value, true)) {
                    domainSegs.push(seg.value);
                }
            }

            if (domainSegs.length > 0) {
                mergePolicyEntry(subPSNPolicy, domainSegs.join(","), servers);
            }

            if (validRSNames.length > 0) {
                mergePolicyEntry(
                    subPSNPolicy,
                    "rule-set:" + validRSNames.join(","),
                    servers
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
            subFilter,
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
            "[ClashRule.js] 读取订阅 DNS 时出错（" +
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
        subFilter,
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
        // 固定回环 + 非特权端口：订阅常见 0.0.0.0:53，被系统 DNS 占住会导致内核启动失败；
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
        // rule 模式按从上到下顺序决策：
        // 1) ads-domain 最先放行 real-ip，确保命中 nameserver-policy 的 rcode://name_error 直接拒答（防被下方 apple/google/microsoft fake-ip 遮蔽）
        // 2) 窄范围 real-ip 刚需（局域网含 .home、Captive Portal/NCSI、运营商认证、LANCache/游戏平台、NTP、STUN 及订阅自定义项）与国内大厂直连拆分集置顶
        // 3) Apple / Google / Microsoft / AI 强制 fake-ip（早于 cn-domain，避免其余海外或国际服务域名拿到真实 IP 绕过策略组分流）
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
                "DOMAIN-WILDCARD,stun.*,real-ip",
                "DOMAIN-WILDCARD,*.stun.*,real-ip",
                ...subFilter,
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

    // mihomo 的 hosts 位于顶层而非 dns 下；若订阅误放在 dns.hosts，迁回顶层（顶层已有同名键优先）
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
                isOutboundBuiltin(resolved);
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

    // 仅这四类协议顶层按 TLS 补全默认指纹，hysteria2 / tuic 内核未提供该字段；
    // ss（shadow-tls/restls/jls，mihomo 读顶层 client-fingerprint）、snell（shadow-tls/restls/jls）与 xhttp download-settings 同步规范化废弃指纹并按需补全
    const FP_OK = ["vless", "vmess", "trojan", "anytls"];
    const NO_IP_VERSION_TYPES = new Set(["direct", "reject", "dns", "rematch"]);
    const SNELL_TLS_OBFS = new Set(["shadow-tls", "restls", "jls"]);
    const SS_TLS_PLUGINS = new Set(["shadow-tls", "restls", "jls"]);

    const hasRealityKey = opts =>
        isPlainObject(opts) &&
        typeof opts["public-key"] === "string" &&
        opts["public-key"].trim() !== "";

    const normalizeFingerprint = target => {
        if (!isPlainObject(target)) return;
        const fp = target["client-fingerprint"];
        if (typeof fp !== "string") return;
        if (/^chrome_/i.test(fp)) target["client-fingerprint"] = "chrome";
        else if (fp.toLowerCase() === "randomized") {
            target["client-fingerprint"] = "random";
        }
    };

    params.proxies.forEach(proxy => {
        // 订阅关闭 IPv6 或节点已显式设置时不注入
        if (
            dnsIPv6 &&
            !NO_IP_VERSION_TYPES.has(proxy.type) &&
            !("ip-version" in proxy)
        ) {
            proxy["ip-version"] = DEFAULT_IP_VERSION;
        }

        normalizeFingerprint(proxy);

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
            if (SNELL_TLS_OBFS.has(obfsMode)) {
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
            normalizeFingerprint(ds);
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

    activeRegions.forEach(region => {
        groups.push({
            name: region.name,
            type: "url-test",
            icon: region.icon,
            proxies: regionNodeNames.get(region.name),
            "empty-fallback": "REJECT",
            url: TEST_URL_PROXY,
            interval: 300,
            tolerance: 30,
            lazy: true,
            timeout: 5000,
            "max-failed-times": 5,
            "expected-status": 204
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
            "[ClashRule.js] 订阅节点全部被 excludeFilter 过滤，「代理」组已填充 REJECT 占位，需代理的流量将被拒绝，直连规则不受影响；请检查 excludeFilter 或节点命名。"
        );
    }

    // dialer-proxy 引用校验：优先按 proxyRenames 同步重定向，排除虚拟出站与非出站内建名，
    // 通过 proxy+group 统一有向图 DFS 断开节点间成环与任意多跳跨组环；同步校正 ntp.dialer-proxy
    const fixDialerProxies = (proxies, groupList) => {
        const known = new Set([
            ...PROXY_NAMES,
            ...groupList.map(group => group.name),
            ...[...BUILTIN_POLICIES].filter(isOutboundBuiltin)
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

        if (isPlainObject(params.ntp)) {
            Object.keys(params.ntp).forEach(key => {
                if (key.toLowerCase() !== "dialer-proxy") return;
                const raw = params.ntp[key];
                if (typeof raw !== "string" || raw.trim() === "") {
                    if (raw !== undefined && raw !== "") delete params.ntp[key];
                    return;
                }
                const trimmed = raw.trim();
                const resolved = proxyRenames.get(trimmed) || trimmed;
                if (known.has(resolved)) params.ntp[key] = resolved;
                else delete params.ntp[key];
            });
        }

        const byName = new Map(proxies.map(proxy => [proxy.name, proxy]));
        const groupByName = new Map(
            groupList.map(group => [group.name, group])
        );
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
            // 直连 select 组时同时考察其直接成员与默认选定成员，防止节点指向包含自身的 select 组（如 静态）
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
                        for (const member of groupNextTargets(
                            group,
                            fromProxy
                        )) {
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

    // listeners / tunnels 引用校验：指向不存在节点/组或已删除 sub-rules 会导致内核拒载；
    // 同步改名映射，清除悬空 proxy 与 rule 引用，让连接回退到主规则集
    const fixInbounds = () => {
        const known = new Set([
            ...params.proxies.map(proxy => proxy.name),
            ...groups.map(group => group.name),
            ...[...BUILTIN_POLICIES].filter(
                name =>
                    name !== "RULES" &&
                    name !== "PASS" &&
                    name !== "PASS-RULE"
            )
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

    fixDialerProxies(params.proxies, groups);

    params["proxy-groups"] = groups;

    fixInbounds();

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
        // Telegram IP 段加 no-resolve，避免域名流量中途触发同步 DNS 解析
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
        // 当兜底所选节点不支持 UDP（udp: false）时，mihomo 会跳过 MATCH 继续向下匹配并默认回退 DIRECT；
        // 后置 UDP 拒接防止非 UDP 节点泄漏真实 IP（兜底切换为 DIRECT 时已于 MATCH 命中返回，不受影响）
        "NETWORK,UDP,REJECT"
    ];

    // hosts 域名别名展开到节点 server：proxy-server-nameserver 直查 DoH 时不经本地 DNS 监听的 hosts 别名改写，
    // 在配置期将域名到域名的映射直接展开到节点；成环时中止展开不改写 server，展开时保留原域名作为 TLS SNI 与 HTTP Host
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
                isIp(target)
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
                "shadowquic"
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
                    ["obfs", "v2ray-plugin", "shadow-tls", "restls", "jls"].includes(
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
