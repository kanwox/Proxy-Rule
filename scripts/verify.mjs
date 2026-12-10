#!/usr/bin/env node
/**
 * 仓库配置静态检查与 Clash / Concord 脚本运行时回归验证入口（零外部依赖）。
 * 用法：node scripts/verify.mjs
 */

import { getSummary } from "./verify/shared.mjs";
import { runStaticConfigChecks } from "./verify/static-configs.mjs";
import { runDocsAndWorkflowChecks } from "./verify/docs-and-workflows.mjs";
import { runClashRuntimeChecks } from "./verify/clash-runtime.mjs";
import { runConcordRuntimeChecks } from "./verify/concord-runtime.mjs";

runStaticConfigChecks();
runDocsAndWorkflowChecks();
runClashRuntimeChecks();
runConcordRuntimeChecks();

const { passed, failed } = getSummary();
console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
