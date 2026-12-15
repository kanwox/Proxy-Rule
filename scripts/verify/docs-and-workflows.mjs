import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
    ROOT,
    check,
    readRaw,
    readUtf8,
    toJsRegex,
    extractLineMatch,
    surge,
    surfboard,
    loon,
    shadowrocket,
    qx,
    stash,
    egern,
    clashJs,
    concordJs
} from "./shared.mjs";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const LOWERCASE_CLIENT_PATH_RE =
    /\bclients\/(?:clash|concord|egern|loon|quantumult-x|shadowrocket|stash|surfboard|surge)\//;
const LEGACY_TOP_LEVEL_CLIENT_PATH_RE =
    /(?<!clients\/)(?:(?<=^|[\s(`"'])|\.\/|@main\/|\/main\/)(?:Clash\/Clash_rule\.js|Concord\/Concord_rule\.js|Surge\/Surge\.conf|Surfboard\/Surfboard\.conf|Loon\/Loon\.conf|Shadowrocket\/Shadowrocket\.conf|QuantumultX\/QuantumultX\.conf|Stash\/Stash\.yaml|Egern\/Egern\.yaml)\b/;
const DELETED_DOC_RE = /\b(?:migration-v2\.md|CHANGELOG\.md|ISSUE_TEMPLATE)\b|banner-(?:light|dark)\.svg\b/;
const VERSION_TAG_RE = /\bV[12]\b/;

function assertNoBrokenRelativeLinks(markdown, baseDir, label) {
    const targets = [];
    // Markdown 链接与图片：[text](target)
    for (const m of markdown.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)) {
        targets.push(m[1]);
    }
    // HTML 属性：href="..." / src="..." / srcset="..."
    for (const m of markdown.matchAll(/\b(?:href|src|srcset)=["']([^"']+)["']/gi)) {
        for (const candidate of m[1].split(",")) {
            const first = candidate.trim().split(/\s+/)[0];
            if (first) targets.push(first);
        }
    }
    for (const rawTarget of targets) {
        if (
            !rawTarget ||
            rawTarget.startsWith("#") ||
            /^(?:https?|mailto|data):/i.test(rawTarget)
        ) {
            continue;
        }
        const cleanPath = rawTarget.split("#")[0].split("?")[0];
        if (!cleanPath) continue;
        const resolved = path.resolve(baseDir, cleanPath);
        assert.ok(fs.existsSync(resolved), `${label} 存在失效相对链接: ${rawTarget}`);
    }
}

export function runDocsAndWorkflowChecks() {
// 3. README、文档体系、PNG 横幅与 GitHub Actions 工作流一致性检查
check("readmes: 根目录、文档体系、规则文档与 9 端 README 版本/路径/特性描述准确", () => {
    const matrixDoc = readUtf8("docs/client-capability-matrix.md").trim();
    assert.ok(matrixDoc.length > 0, "docs/client-capability-matrix.md 应存在且非空");
    for (const clientName of ["Clash", "Concord", "Stash", "Egern", "Surge", "Surfboard", "Loon", "Shadowrocket", "Quantumult X"]) {
        assert.ok(matrixDoc.includes(clientName), `能力矩阵缺少客户端条目: ${clientName}`);
    }
    assert.ok(!/(?:^|[^不])支持 `h3:\/\/`/.test(matrixDoc), "能力矩阵不应误称 Clash / Concord 支持 h3:// scheme");
    assert.ok(matrixDoc.includes("不支持 `h3://` scheme"), "能力矩阵应明确标注 Clash / Concord 不支持 h3:// scheme");
    assert.ok(matrixDoc.includes("DOMAIN-SET"), "能力矩阵应记录 DOMAIN-SET");
    assert.ok(matrixDoc.includes("opt-parser=false"), "能力矩阵应记录 Quantumult X 全量 opt-parser=false");
    assert.ok(!matrixDoc.includes("Country-without-asn.mmdb"), "能力矩阵不应残留旧 Loon MMDB 描述");
    assert.ok(!matrixDoc.includes("Country-only-cn-private.mmdb"), "能力矩阵不应残留已移除的 Loon MMDB 依赖描述");

    const archDoc = readUtf8("docs/architecture.md").trim();
    assert.ok(archDoc.length > 0, "docs/architecture.md 应存在且非空");
    assert.ok(archDoc.includes("rules/manifest.json") || archDoc.includes("manifest.json"), "架构文档应介绍 manifest.json");

    const rulesReadme = readUtf8("rules/README.md").trim();
    assert.ok(rulesReadme.length > 0, "rules/README.md 应存在且非空");
    assert.ok(rulesReadme.includes("mrs") && rulesReadme.includes("domain-set") && rulesReadme.includes("quantumult-x") && rulesReadme.includes("egern") && rulesReadme.includes("sing-box"), "rules/README.md 应列出全部输出格式");

    const customReadme = readUtf8("rules/custom/README.md").trim();
    assert.ok(customReadme.length > 0, "rules/custom/README.md 应存在且非空");

    const rootReadme = readUtf8("README.md");
    assert.ok(rootReadme.includes("docs/assets/banner-light.png") && rootReadme.includes("docs/assets/banner-dark.png"), "根 README 应引用明暗自适应 PNG 横幅");
    assert.ok(rootReadme.includes("docs/assets/architecture-light.png") && rootReadme.includes("docs/assets/architecture-dark.png"), "根 README 应引用明暗自适应架构流程图");
    assert.ok(rootReadme.includes("docs/client-capability-matrix.md"), "根 README 应提供能力矩阵入口");
    assert.ok(rootReadme.includes("docs/architecture.md"), "根 README 应提供架构文档入口");
    assert.ok(rootReadme.includes("rules/README.md"), "根 README 应提供规则集目录入口");
    assert.ok(!LOWERCASE_CLIENT_PATH_RE.test(rootReadme), "根 README 不应残留旧小写客户端路径");
    assert.ok(!LEGACY_TOP_LEVEL_CLIENT_PATH_RE.test(rootReadme), "根 README 不应残留旧顶层客户端路径");
    assertNoBrokenRelativeLinks(rootReadme, ROOT, "README.md");

    const clientReadmes = [
        ["clients/Clash/README.md", "clients/Clash/ClashRule.js"],
        ["clients/Concord/README.md", "clients/Concord/ConcordRule.js"],
        ["clients/Stash/README.md", "clients/Stash/Stash.yaml"],
        ["clients/Egern/README.md", "clients/Egern/Egern.yaml"],
        ["clients/Surge/README.md", "clients/Surge/Surge.conf"],
        ["clients/Surfboard/README.md", "clients/Surfboard/Surfboard.conf"],
        ["clients/Loon/README.md", "clients/Loon/Loon.conf"],
        ["clients/Shadowrocket/README.md", "clients/Shadowrocket/Shadowrocket.conf"],
        ["clients/QuantumultX/README.md", "clients/QuantumultX/QuantumultX.conf"]
    ];

    const readmeContents = new Map();
    for (const [readmePath, clientFile] of clientReadmes) {
        assert.ok(rootReadme.includes(readmePath), `根 README 应包含 ${readmePath}`);
        assert.ok(rootReadme.includes(clientFile), `根 README 应包含 ${clientFile}`);
        const content = readUtf8(readmePath);
        readmeContents.set(readmePath, content);
        assert.ok(content.includes("../../README.md"), `${readmePath} 应包含返回主页的面包屑链接`);
        assert.ok(content.includes("../../rules/README.md"), `${readmePath} 应包含规则集目录面包屑链接`);
        assert.ok(content.includes("../../docs/client-capability-matrix.md"), `${readmePath} 应包含客户端能力矩阵面包屑链接`);
        assert.ok(content.includes(clientFile), `${readmePath} 应引用新路径 ${clientFile}`);
        assert.ok(!LOWERCASE_CLIENT_PATH_RE.test(content), `${readmePath} 不应残留旧小写客户端路径`);
        assertNoBrokenRelativeLinks(content, path.dirname(path.join(ROOT, readmePath)), readmePath);
    }

    for (const [label, content] of [
        ["README.md", rootReadme],
        ["docs/client-capability-matrix.md", matrixDoc],
        ["docs/architecture.md", archDoc],
        ["rules/README.md", rulesReadme],
        ["rules/custom/README.md", customReadme],
        ...readmeContents.entries()
    ]) {
        assert.ok(!DELETED_DOC_RE.test(content), `${label} 不应引用已删除文档或旧 SVG 横幅`);
        assert.ok(!VERSION_TAG_RE.test(content), `${label} 不应包含旧版本代号字样`);
    }

    const clashReadme = readmeContents.get("clients/Clash/README.md");
    assert.ok(clashReadme.startsWith("# Clash\n") || clashReadme.includes("\n# Clash\n"), "Clash README 标题应为 # Clash");
    assert.ok(clashReadme.includes("mihomo") && clashReadme.includes("1.19.27") && clashReadme.includes("1.19.34"));
    assert.ok(clashReadme.includes("Clash Party") && clashReadme.includes("FlClash"));
    assert.ok(clashReadme.includes("CDN_PREFIX") && clashReadme.includes("ADS_INTERVAL"), "Clash README 应说明 CDN_PREFIX 与 ADS_INTERVAL");

    const concordReadme = readmeContents.get("clients/Concord/README.md");
    for (const [label, content] of [
        ["README.md", rootReadme],
        ["docs/client-capability-matrix.md", matrixDoc],
        ["docs/architecture.md", archDoc],
        ["rules/README.md", rulesReadme],
        ["clients/Clash/README.md", clashReadme],
        ["clients/Concord/README.md", concordReadme],
        ["clients/Clash/ClashRule.js", clashJs],
        ["clients/Concord/ConcordRule.js", concordJs]
    ]) {
        assert.ok(!/Clash\s*\/\s*Mihomo/i.test(content), `${label} 不应出现 Clash/mihomo 混合写法`);
    }
    assert.ok(concordReadme.includes("concord-net/concord"), "Concord README 应指向 concord-net/concord");
    assert.ok(!concordReadme.includes("Vialibrex/concord"), "Concord README 不应残留旧仓库 Vialibrex/concord");
    assert.ok(concordJs.includes("concord-net/concord"), "clients/Concord/ConcordRule.js 头部注释应指向 concord-net/concord");
    assert.ok(concordReadme.includes("ConcordRule.js") && concordReadme.includes("SMART_POLICY_PRIORITY") && concordReadme.includes("ADS_INTERVAL"));
    assert.ok(concordReadme.includes("smart"));

    const surgeReadme = readmeContents.get("clients/Surge/README.md");
    assert.ok(surgeReadme.includes("iOS 5.14.6+ / Mac 5.10.3+"), "Surge README 最低版本应保留 iOS 5.14.6+ / Mac 5.10.3+");
    assert.ok(surgeReadme.includes("6.5.0+") && surgeReadme.includes("#!REQUIREMENT"));
    assert.ok(surgeReadme.includes("DOMAIN-SET"), "Surge README 应说明 DOMAIN-SET");

    const surfboardReadme = readmeContents.get("clients/Surfboard/README.md");
    assert.ok(surfboardReadme.includes("2.36.0+") && surfboardReadme.includes("DOMAIN-SET") && surfboardReadme.includes("#!include"));

    const egernReadme = readmeContents.get("clients/Egern/README.md");
    assert.ok(egernReadme.includes("iOS / iPadOS / macOS / tvOS") && egernReadme.includes("block_quic"));

    const stashReadme = readmeContents.get("clients/Stash/README.md");
    assert.ok(stashReadme.includes("iOS 3.6+") && stashReadme.includes("tvOS 3.6+"));
    assert.ok(stashReadme.includes("macOS 4.3+"));
    assert.ok(stashReadme.includes("5.0+"), "Stash README 应注明 pre-matching 的 5.0+ 版本要求");
    assert.ok(stashReadme.includes("5.1+") && stashReadme.includes("smart"));

    const loonReadme = readmeContents.get("clients/Loon/README.md");
    assert.ok(loonReadme.includes("iOS 3.2.5 (789)+"), "Loon README 应保留最低版本门槛");
    assert.ok(!loonReadme.includes("Country-only-cn-private.mmdb"), "Loon README 不应残留旧 MMDB 引用");

    const srReadme = readmeContents.get("clients/Shadowrocket/README.md");
    assert.ok(srReadme.includes("2.2.66 (2649)+") && srReadme.includes("2.2.83+"));
    assert.ok(srReadme.includes("DOMAIN-SET"), "Shadowrocket README 应说明 DOMAIN-SET");

    const qxReadme = readmeContents.get("clients/QuantumultX/README.md");
    assert.ok(qxReadme.includes("1.5.2+") && qxReadme.includes("1.5.6 (925)+"));
    assert.ok(qxReadme.includes("resource_parser_url") && qxReadme.includes("opt-parser=false"));
});

check("png-banners: docs/assets/banner-* (2400x640) 与 architecture-* (2400x984) 有效 PNG 魔数，旧 SVG 已移除", () => {
    for (const oldSvg of ["docs/assets/banner-light.svg", "docs/assets/banner-dark.svg"]) {
        assert.ok(!fs.existsSync(path.join(ROOT, oldSvg)), `旧横幅文件应已移除: ${oldSvg}`);
    }
    const expectedPngs = [
        ["docs/assets/banner-light.png", 2400, 640],
        ["docs/assets/banner-dark.png", 2400, 640],
        ["docs/assets/architecture-light.png", 2400, 984],
        ["docs/assets/architecture-dark.png", 2400, 984]
    ];
    for (const [rel, expectedWidth, expectedHeight] of expectedPngs) {
        const buf = readRaw(rel);
        assert.ok(buf.byteLength >= 24, `${rel} 文件体过小`);
        assert.ok(buf.subarray(0, 8).equals(PNG_MAGIC), `${rel} 缺少有效 PNG 魔数`);
        assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", `${rel} 缺少 PNG IHDR 块`);
        const width = buf.readUInt32BE(16);
        const height = buf.readUInt32BE(20);
        assert.equal(width, expectedWidth, `${rel} 宽度应为 ${expectedWidth}（实际 ${width}）`);
        assert.equal(height, expectedHeight, `${rel} 高度应为 ${expectedHeight}（实际 ${height}）`);
    }
});

check("workflows: verify.yml、check-urls.yml、sync-rules.yml 安全规范、dependabot.yml 与 scripts/check-urls.mjs 语法", () => {
    const dependabotYml = readUtf8(".github/dependabot.yml");
    assert.ok(dependabotYml.includes('package-ecosystem: "github-actions"'), ".github/dependabot.yml 应配置 github-actions 更新");
    assert.match(dependabotYml, /^\s+cooldown:\n\s+default-days:\s*\d+/m, ".github/dependabot.yml 应配置 cooldown.default-days");

    const checkoutPinRe = /uses:\s*actions\/checkout@[0-9a-f]{40}\b[\s\S]*?\n\s+with:\n\s+persist-credentials:\s*false\b/;
    const setupNodePinRe = /uses:\s*actions\/setup-node@[0-9a-f]{40}\b/;

    const verifyYml = readUtf8(".github/workflows/verify.yml");
    assert.match(verifyYml, /push:\n\s+branches:\s*\[main\]/, "verify.yml push 应限定 branches: [main] 避免同仓 PR 双跑");
    assert.ok(verifyYml.includes("workflow_dispatch:"), "verify.yml 应支持手动触发 workflow_dispatch");
    assert.match(verifyYml, checkoutPinRe, "verify.yml 应使用 40 位 SHA 钉死 actions/checkout 并禁用 persist-credentials");
    assert.match(verifyYml, setupNodePinRe, "verify.yml 应使用 40 位 SHA 钉死 actions/setup-node");
    assert.ok(verifyYml.includes("node-version: 26"));
    assert.ok(verifyYml.includes("contents: read"));
    assert.ok(verifyYml.includes("concurrency:"));
    assert.ok(verifyYml.includes("timeout-minutes: 10"));

    const checkUrlsYml = readUtf8(".github/workflows/check-urls.yml");
    assert.ok(checkUrlsYml.includes("schedule:"));
    assert.ok(checkUrlsYml.includes("workflow_dispatch:"));
    assert.ok(!/^\s+(push|pull_request):/m.test(checkUrlsYml), "check-urls.yml 不应在 push/pull_request 触发");
    assert.ok(checkUrlsYml.includes("cancel-in-progress: false"), "check-urls.yml 定时巡检应设 cancel-in-progress: false");
    assert.match(checkUrlsYml, checkoutPinRe, "check-urls.yml 应使用 40 位 SHA 钉死 actions/checkout 并禁用 persist-credentials");
    assert.match(checkUrlsYml, setupNodePinRe, "check-urls.yml 应使用 40 位 SHA 钉死 actions/setup-node");
    assert.ok(checkUrlsYml.includes("node-version: 26"));
    assert.ok(checkUrlsYml.includes("contents: read"));
    assert.ok(checkUrlsYml.includes("timeout-minutes: 10"));
    assert.ok(checkUrlsYml.includes("node scripts/check-urls.mjs"), "check-urls.yml 应直接调用独立脚本 scripts/check-urls.mjs");
    assert.ok(!checkUrlsYml.includes("<<'EOF'"), "check-urls.yml 不应再内嵌超长 JS heredoc");

    const syncRulesYml = readUtf8(".github/workflows/sync-rules.yml");
    assert.ok(syncRulesYml.includes("schedule:"), "sync-rules.yml 应配置定时调度 schedule");
    assert.ok(syncRulesYml.includes("workflow_dispatch:"), "sync-rules.yml 应支持手动触发 workflow_dispatch");
    assert.ok(syncRulesYml.includes("contents: write"), "sync-rules.yml 应配置最小写权限 contents: write");
    assert.ok(syncRulesYml.includes("concurrency:"), "sync-rules.yml 应配置 concurrency");
    assert.ok(syncRulesYml.includes("cancel-in-progress: false"), "sync-rules.yml 应配置 cancel-in-progress: false");
    assert.match(syncRulesYml, checkoutPinRe, "sync-rules.yml 应使用 40 位 SHA 钉死 actions/checkout 并禁用 persist-credentials");
    assert.match(syncRulesYml, setupNodePinRe, "sync-rules.yml 应使用 40 位 SHA 钉死 actions/setup-node");
    assert.ok(syncRulesYml.includes("node-version: 26"), "sync-rules.yml 应使用 node-version: 26");
    assert.ok(syncRulesYml.includes("scripts/rules/sync.mjs"), "sync-rules.yml 应调用 scripts/rules/sync.mjs");

    const checkUrlsJs = readUtf8("scripts/check-urls.mjs");
    assert.ok(checkUrlsJs.includes("raw.githubusercontent.com"), "scripts/check-urls.mjs 应检查 raw.githubusercontent.com 上游");
    assert.ok(checkUrlsJs.includes("services.nssurge.com/v1/config/validate"), "scripts/check-urls.mjs 应集成 Surge 官方在线校验 API");
    assert.ok(checkUrlsJs.includes("--skip-self-rules"), "scripts/check-urls.mjs 应支持 --skip-self-rules 参数");
    execFileSync(process.execPath, ["--check", path.join(ROOT, "scripts/check-urls.mjs")], {
        encoding: "utf8",
        stdio: ["pipe", "pipe", "pipe"]
    });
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
    const surgeStatic = extractLineMatch(surge, /^静态 = .*?policy-regex-filter=([^,]+),/m, "Surge excludeFilter");
    const surfboardStatic = extractLineMatch(surfboard, /^静态 = .*?policy-regex-filter="([^"]+)"/m, "Surfboard excludeFilter");
    const loonAll = extractLineMatch(loon, /^All = NameRegex, FilterKey = "(.+)"$/m, "Loon excludeFilter");
    const srStatic = extractLineMatch(shadowrocket, /^静态 = select,policy-regex-filter=(.+)$/m, "Shadowrocket excludeFilter");
    const qxStatic = extractLineMatch(qx, /^static = 静态, resource-tag-regex=\^All\$, server-tag-regex=([^,]+),/m, "QX excludeFilter");
    const stashFilter = extractLineMatch(stash, /^\s{4}filter:\s*'(.+)'$/m, "Stash excludeFilter");
    const egernFilterRaw = extractLineMatch(egern, /name: 静态[\s\S]*?\n\s+filter: &exclude_filter ("[^"]+")/m, "Egern excludeFilter");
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

    // 校验所有重复出现的 exclude 行（Shadowrocket 20 条、QX 20 条、Loon 6 条）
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
    assert.equal(loonAllFilters.length, 6, "Loon 应提取到 6 条 [Remote Filter]");
    for (const f of loonAllFilters) {
        assert.ok(f.startsWith(expectedLookaheadPrefix), `Loon 存在偏离规范的 excludeFilter: ${f.slice(0, 60)}`);
    }
});

const regionSamples = {
    HK: ["香港 01", "九龍 02", "Hong Kong 01", "HongKong 02", "Kowloon BGP", "Tsuen Wan 01", "HKG 01", "01HK"],
    JP: ["日本 01", "東京 01", "福岡 02", "札幌 03", "京都 04", "Tokyo 01", "Osaka 02", "Narita", "Haneda", "Kyoto", "Fukuoka", "Nagoya", "Sapporo", "JPN 01", "02JP"],
    SG: ["新加坡 01", "獅城 02", "Singapore 01", "SG 01", "SGP 02", "03SG"],
    TW: ["台湾 01", "臺灣 02", "臺北 03", "臺中 04", "新竹 05", "Taipei 01", "Kaohsiung", "Taichung", "Hsinchu", "TWN 01", "04TW"],
    US: [
        "美国 01", "美東 02", "達拉斯 03", "拉斯維加斯 04", "旧金山 05", "舊金山 06",
        "洛杉矶-CA-01", "加州-CA-01", "SFO-CA-01", "硅谷 01", "俄勒冈 01", "波特兰 01", "阿什本 01",
        "Los Angeles", "Los-Angeles", "San Jose", "San Francisco", "San-Francisco", "Silicon Valley",
        "New York", "Seattle", "Dallas", "Chicago", "Fremont", "Phoenix",
        "Denver", "Atlanta", "Miami", "Oregon", "Ashburn", "Houston", "Newark",
        "USA 01", "01US", "NYC 01", "LAX 01", "SJC 01"
    ]
};
const regionNegativeSamples = [
    "HTTP2 01", "H2 01", "v2ray 01", "USB 01", "PLUS 01", "FOCUS 01", "BONUS 01",
    "STATUS 01", "TRUST 01", "CLUSTER 01", "AUS 01", "01AUS", "RUS 01", "BUS 01",
    "HKBN 01", "01JPG", "Relax 01", "Galaxy 01", "Southeast Asia SEA 01"
];

check("regex-regions: 9 端核心 5 地区（HK/JP/SG/TW/US）简繁/数字粘连正例与误杀反例一致", () => {
    const extractors = {
        Surge: code =>
            extractLineMatch(surge, new RegExp(`^${code} = .*?policy-regex-filter=([^,]+),`, "m"), `Surge ${code}`),
        Surfboard: code =>
            extractLineMatch(surfboard, new RegExp(`^${code} = .*?policy-regex-filter="([^"]+)"`, "m"), `Surfboard ${code}`),
        Loon: code =>
            extractLineMatch(loon, new RegExp(`^${code}_Filter = NameRegex, FilterKey = "(.+)"$`, "m"), `Loon ${code}`),
        Shadowrocket: code =>
            extractLineMatch(shadowrocket, new RegExp(`^${code} = url-test,policy-regex-filter=([^,]+),`, "m"), `SR ${code}`),
        QuantumultX: code =>
            extractLineMatch(qx, new RegExp(`^url-latency-benchmark = ${code}, resource-tag-regex=\\^All\\$, server-tag-regex=([^,]+),`, "m"), `QX ${code}`),
        Stash: code =>
            extractLineMatch(stash, new RegExp(`name: ${code}\\n\\s+type: url-test[\\s\\S]*?\\n\\s+filter: '([^']+)'`, "m"), `Stash ${code}`),
        Egern: code =>
            JSON.parse(
                extractLineMatch(egern, new RegExp(`name: ${code}\\n[\\s\\S]*?\\n\\s+filter: ("[^"]+")`, "m"), `Egern ${code}`)
            ),
        Clash: code =>
            JSON.parse(
                extractLineMatch(clashJs, new RegExp(`name: "${code}",\\s*\\n\\s*regex: ("[^"]+")`, "m"), `Clash ${code}`)
            ),
        Concord: code =>
            JSON.parse(
                extractLineMatch(concordJs, new RegExp(`name: "${code}",\\s*\\n\\s*regex: ("[^"]+")`, "m"), `Concord ${code}`)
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
}
