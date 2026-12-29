import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

import LZString from "lz-string";

import {
  compressMarketBackup,
  getDevelopmentBanner,
  getProductionBanner,
} from "../scripts/userscript-build.mjs";

const output = await readFile(
  new URL("../MWITools.js", import.meta.url),
  "utf8",
);
const GREASY_FORK_SOURCE_LIMIT = 2_097_152;
test("generated userscript has a single valid metadata block", async () => {
  assert.equal(output.indexOf("// ==UserScript=="), 0);
  assert.equal(output.match(/\/\/ ==UserScript==/g)?.length, 1);
  assert.equal(output.match(/\/\/ ==\/UserScript==/g)?.length, 1);
  const pkg = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(output.match(/^\/\/ @version\s+(\S+)$/m)?.[1], pkg.version);
  assert.match(output, /^\/\/ @run-at\s+document-start$/m);
  assert.match(output, /^\/\/ @author\s+bot7420, shykai, Stella$/m);
  assert.match(
    output,
    /^\/\/ 特别感谢：ColaCola、Zhulimoon、400badrequest、Q7$/m,
  );
  assert.match(
    output,
    /^\/\/ @updateURL\s+https:\/\/update\.greasyfork\.org\/scripts\/494467\/MWITools\.meta\.js$/m,
  );
  assert.match(
    output,
    /^\/\/ @downloadURL\s+https:\/\/update\.greasyfork\.org\/scripts\/494467\/MWITools\.user\.js$/m,
  );

  for (const directive of [
    "// @match        https://www.milkywayidle.com/*",
    "// @match        https://test.milkywayidle.com/*",
    "// @match        https://www.milkywayidlecn.com/*",
    "// @match        https://milkywayidlecn.com/*",
    "// @match        https://amvoidguy.github.io/MWICombatSimulatorTest/*",
    "// @match        https://shykai.github.io/MWICombatSimulatorTest/dist/*",
    "// @match        https://mooneycalc.netlify.app/*",
    "// @match        https://mooneycalc.vercel.app/*",
    "// @grant        GM_addStyle",
    "// @grant        GM.xmlHttpRequest",
    "// @grant        GM_xmlhttpRequest",
    "// @grant        GM_notification",
    "// @grant        GM_getValue",
    "// @grant        GM_getValues",
    "// @grant        GM_setValues",
    "// @grant        GM_setValue",
    "// @grant        GM_deleteValue",
    "// @grant        GM_deleteValues",
    "// @connect      www.milkywayidle.com",
    "// @connect      test.milkywayidle.com",
    "// @connect      www.milkywayidlecn.com",
    "// @connect      test.milkywayidlecn.com",
    "// @connect      feedback.43.167.210.211.sslip.io",
    "// @connect      mwi-guild.43.167.210.211.sslip.io",
    "// @require      https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.3.3/chart.umd.min.js#sha256-AaB6aVBgu9b1y80d/HEgMq4AnFJ7K/Y+9tzK1/MrvF4=",
    "// @require      https://cdnjs.cloudflare.com/ajax/libs/chartjs-plugin-zoom/2.0.1/chartjs-plugin-zoom.min.js#sha256-UDxwmAK+KFxnav4Dab9fcgZtCwwjkpGIwxWPNcAyepw=",
    "// @require      https://cdnjs.cloudflare.com/ajax/libs/hammer.js/2.0.8/hammer.min.js#sha256-eVNjHw5UeU0jUqPPpZHAkU1z4U+QFBBY488WvueTm88=",
  ]) {
    assert.ok(
      output.includes(directive),
      `missing metadata directive: ${directive}`,
    );
  }
  assert.equal(output.match(/^\/\/ @require\s+/gm)?.length, 3);
  assert.doesNotMatch(output, /unpkg\.com|Chart\.js@|hammerjs@/);
  assert.doesNotMatch(
    output,
    /mathjs|ChartDataLabels|chartjs-plugin-crosshair|dragscroll/,
  );
  assert.doesNotMatch(
    output,
    /script_current_assets|script_api_fail_alert|script_api_fail_popout/,
  );
  assert.match(output, /["']1\.0\.51["']/);
  assert.match(output, /__MWI_DPS/);
  assert.doesNotMatch(output, /ZHItemNames|ZHActionNames|ZHOthersDic/);
  assert.doesNotMatch(output, /KNOWN_DUNGEON_ROSTERS/);
  assert.match(output, /["']\/asset-manifest\.json["']/);
});

test("CloudFront can rewrite the update prompt URLs along with the metadata", () => {
  const source = "https://update.greasyfork.org/scripts/494467/MWITools";
  const target = "https://darbl6xu92arr.cloudfront.net/mwitools";
  const hosted = output
    .replaceAll(source + ".meta.js", target + ".meta.js")
    .replaceAll(source + ".user.js", target + ".user.js");
  assert.equal(hosted.includes(source), false);
  const script = hosted.split("// ==/UserScript==")[1];
  assert.ok(script.includes(target + ".meta.js"));
  assert.ok(script.includes(target + ".user.js"));
});

test("generated userscript is standalone JavaScript", () => {
  assert.doesNotMatch(output, /sourceMappingURL=/);
  assert.doesNotMatch(
    output,
    /__MWITOOLS_DEBUG_BUILD__|__MWITOOLS_STARTUP_DEBUG__|mwitools-startup-debug|\[MWITools Debug\]|mwitoolsNoSocket/,
  );
  assert.doesNotThrow(() => new vm.Script(output));
});

test("production userscript stays readable and unminified", () => {
  assert.match(output, /function getEffectiveInputCount\(/);
  assert.ok(output.split("\n").length > 10_000);
});

test("production userscript stays within the Greasy Fork source limit", () => {
  assert.ok(
    output.length <= GREASY_FORK_SOURCE_LIMIT,
    `userscript has ${output.length} characters; limit is ${GREASY_FORK_SOURCE_LIMIT}`,
  );
  assert.ok(
    Buffer.byteLength(output, "utf8") <= GREASY_FORK_SOURCE_LIMIT,
    `userscript has ${Buffer.byteLength(output, "utf8")} UTF-8 bytes; limit is ${GREASY_FORK_SOURCE_LIMIT}`,
  );
  assert.match(
    output,
    /Asset-center interface adapted from Everyday Profit Pro/,
  );
  assert.match(output, /Permission is hereby granted/);
});

test("market backup compression preserves the normalized JSON", async () => {
  const source = await readFile(
    new URL("../src/data/market-backup.json", import.meta.url),
    "utf8",
  );
  const compressed = compressMarketBackup(source);

  assert.equal(
    LZString.decompressFromBase64(compressed),
    JSON.stringify(JSON.parse(source)),
  );
  assert.ok(compressed.length < source.length / 2);
});

test("development metadata changes identity and embeds the production combat resource", async () => {
  const productionBanner = await getProductionBanner();
  const developmentBanner = await getDevelopmentBanner();

  assert.match(developmentBanner, /^\/\/ @name\s+MWITools \(dev\)$/m);
  assert.match(
    developmentBanner,
    /^\/\/ @namespace\s+https:\/\/fishingidle\.com\/mwitools-dev$/m,
  );

  assert.match(productionBanner, /^\/\/ @grant\s+GM_getResourceText$/m);
  assert.match(
    productionBanner,
    /^\/\/ @resource\s+mwiCombat https:\/\/raw\.githubusercontent\.com\/YangLeda\/Userscripts-For-MilkyWayIdle\/[0-9a-f]{40}\/src\/features\/combat-power\/snapshot\.json#sha256-\S+$/m,
  );
  assert.doesNotMatch(developmentBanner, /mwiCombat|GM_getResourceText/);
  const normalizeIdentity = (banner) =>
    banner
      .replace(/^\/\/ @name\s+.*$/m, "// @name <identity>")
      .replace(/^\/\/ @namespace\s+.*$/m, "// @namespace <identity>");
  assert.equal(
    normalizeIdentity(developmentBanner),
    normalizeIdentity(productionBanner)
      .replace(/^\/\/ @resource\s+mwiCombat .*\n/m, "")
      .replace(/^\/\/ @grant\s+GM_getResourceText\n/m, ""),
  );
});

test("CloudFront publishing requests invalidation without status polling", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/publish-dist.yml", import.meta.url),
    "utf8",
  );

  assert.match(workflow, /aws cloudfront create-invalidation/);
  assert.doesNotMatch(workflow, /cloudfront wait invalidation-completed/);
  assert.doesNotMatch(workflow, /GetInvalidation/);
});

test("guild XP runtime and UI are absent from the shipped userscript", () => {
  assert.doesNotMatch(
    output,
    /recordXpSnapshot|getXpHistory|calculateXpRates|mwi-guild-xp-card|guildXpTracking|guildMemberXp|guildLeaderboardXp|guildIdleMembers/,
  );
});
