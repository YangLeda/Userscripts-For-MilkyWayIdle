import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setImmediate } from "node:timers/promises";

import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", {
  url: "https://www.milkywayidle.com/",
});
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.location = dom.window.location;
globalThis.window = dom.window;

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/features/update-banner.js");

const manifest = {
  version: 1,
  latestVersion: "26.2",
  importantVersion: "26.1",
  title: { zh: "重要更新", en: "Important update" },
  message: { zh: "请更新", en: "Please update" },
  url: "https://malicious.example/update.user.js",
};

test("version comparison distinguishes newer important releases", () => {
  assert.equal(runtime.api.compareVersions("26.0", "26.1"), -1);
  assert.equal(runtime.api.compareVersions("26.1", "26.1.0"), 0);
  assert.equal(runtime.api.compareVersions("26.2", "26.1"), 1);
  assert.equal(runtime.api.shouldShowImportantUpdate(manifest, "26.0"), true);
  assert.equal(runtime.api.shouldShowImportantUpdate(manifest, "26.1"), false);
});

test("an important release includes its notes and can be skipped", () => {
  localStorage.clear();
  globalThis.GM_info = {
    script: {
      version: "26.0",
      downloadURL:
        "https://update.greasyfork.org/scripts/494467/MWITools.user.js",
    },
  };
  assert.equal(runtime.api.renderImportantUpdateBanner(manifest), true);
  const banner = document.querySelector("#mwitools-important-update-banner");
  assert.equal(
    banner.querySelector("a").href,
    "https://update.greasyfork.org/scripts/494467/MWITools.user.js",
  );
  assert.match(banner.textContent, /(?:最新版本|Latest version) 26\.2/);
  assert.match(banner.textContent, /请更新|Please update/);
  banner.querySelector("button").click();
  assert.equal(
    document.querySelector("#mwitools-important-update-banner"),
    null,
  );
  assert.equal(runtime.api.renderImportantUpdateBanner(manifest), false);
  delete globalThis.GM_info;
});

function setupUpdateTest(t) {
  localStorage.clear();
  globalThis.GM_info = { script: { name: "MWITools", version: "26.1" } };
  const isZH = runtime.config.isZH;
  t.after(async () => {
    await runtime.features.disable("importantUpdateBanner");
    document.querySelector("#mwitools-important-update-banner")?.remove();
    runtime.config.isZH = isZH;
    delete globalThis.GM_info;
  });
  return () => document.querySelector("#mwitools-important-update-banner");
}

test("a regular release can be deferred or opened without marking it as skipped", (t) => {
  const card = setupUpdateTest(t);
  runtime.config.isZH = true;
  const show = runtime.api.renderUpdatePrompt;
  assert.equal(show(manifest), true);
  assert.match(card().textContent, /当前版本 26\.1 → 最新版本 26\.2/);
  assert.doesNotMatch(card().textContent, /请更新|重要更新/);
  assert.equal(localStorage.length, 0);
  const later = card().querySelectorAll("button")[1];
  assert.equal(later.textContent, "稍后");
  later.click();
  assert.equal(card(), null);
  assert.equal(show(manifest), true);
  const link = card().querySelector("a");
  assert.equal(link.target, "_blank");
  assert.equal(
    link.href,
    "https://update.greasyfork.org/scripts/494467/MWITools.user.js",
  );
  link.addEventListener("click", (event) => event.preventDefault());
  link.click();
  assert.equal(card(), null);
  assert.equal(show(manifest), true);
  card().querySelector("button").click();
  assert.equal(show(manifest), false);
  assert.equal(show({ ...manifest, latestVersion: "26.3" }), true);
});

test("check the published metadata before offering a release, with manifest fallback", async (t) => {
  setupUpdateTest(t);
  const requests = [];
  let body = "// @version 26.1.0\r\n";
  const read = t.mock.fn(async () => manifest);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({ url, options });
    if (body === null) throw new Error("offline");
    return { ok: true, status: 206, text: async () => body };
  });
  const check = runtime.api.checkForUpdate;
  assert.equal(await check(read), null);
  assert.equal(read.mock.callCount(), 0);
  assert.equal(
    requests[0].url,
    "https://update.greasyfork.org/scripts/494467/MWITools.meta.js",
  );
  assert.equal(requests[0].options.headers.Range, "bytes=0-2048");
  body = "// @version 26.2";
  assert.equal(await check(read), manifest);
  body = "// @version 26.10";
  assert.deepEqual(await check(read), { latestVersion: "26.10" });
  const fail = async () => {
    throw new Error("offline");
  };
  assert.deepEqual(await check(fail), { latestVersion: "26.10" });
  body = "// @version 99.5invalid";
  assert.equal(await check(read), manifest);
  body = null;
  assert.equal(await check(read), manifest);
  assert.equal(await check(fail), null);
});

test("startup defers the check and prompt, cleans up timers and skips development builds", async (t) => {
  const card = setupUpdateTest(t);
  const feature = "importantUpdateBanner";
  const calls = [];
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return {
      ok: true,
      text: async () =>
        url.endsWith(".meta.js")
          ? "// @version 26.2"
          : JSON.stringify(manifest),
    };
  });
  await runtime.features.enable(feature);
  t.mock.timers.tick(4999);
  assert.equal(calls.length, 0);
  t.mock.timers.tick(1);
  await setImmediate();
  assert.equal(calls.length, 2);
  t.mock.timers.tick(2999);
  assert.equal(card(), null);
  t.mock.timers.tick(1);
  assert.equal(card().querySelector("b").textContent, "26.2");
  await runtime.features.restart(feature);
  assert.equal(card(), null);
  t.mock.timers.tick(5000);
  await setImmediate();
  await runtime.features.disable(feature);
  t.mock.timers.tick(3000);
  assert.equal(card(), null);
  const count = calls.length;
  for (const name of ["MWITools (dev)", "MWITools 测试"]) {
    globalThis.GM_info.script.name = name;
    await runtime.features.restart(feature);
    t.mock.timers.tick(10000);
    assert.equal(calls.length, count);
  }
});

test("manifest checks GitHub first and only falls back once after failure", async () => {
  const primaryCalls = [];
  const primary = await runtime.api.fetchImportantUpdateManifest({
    urls: ["github", "server"],
    request: async (url) => {
      primaryCalls.push(url);
      return manifest;
    },
  });
  assert.equal(primary, manifest);
  assert.deepEqual(primaryCalls, ["github"]);

  const fallbackCalls = [];
  const fallback = await runtime.api.fetchImportantUpdateManifest({
    urls: ["github", "server"],
    request: async (url) => {
      fallbackCalls.push(url);
      if (url === "github") throw new Error("offline");
      return manifest;
    },
  });
  assert.equal(fallback, manifest);
  assert.deepEqual(fallbackCalls, ["github", "server"]);

  const failedCalls = [];
  await assert.rejects(
    runtime.api.fetchImportantUpdateManifest({
      urls: ["github", "server"],
      request: async (url) => {
        failedCalls.push(url);
        throw new Error("offline");
      },
    }),
  );
  assert.deepEqual(failedCalls, ["github", "server"]);
});

test("latest version alone does not trigger an important update", () => {
  localStorage.clear();
  assert.equal(
    runtime.api.shouldShowImportantUpdate(
      { ...manifest, latestVersion: "99.0", importantVersion: "26.1" },
      "26.1",
    ),
    false,
  );
});

test("the 26.4.29 important update prompts earlier versions only", () => {
  const releaseManifest = JSON.parse(
    readFileSync(new URL("../release-manifest.json", import.meta.url), "utf8"),
  );
  const { version } = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  localStorage.clear();
  assert.equal(releaseManifest.latestVersion, version);
  assert.equal(releaseManifest.importantVersion, "26.4.29");
  assert.match(releaseManifest.title.zh, /26\.4\.29 重要更新/);
  assert.match(releaseManifest.title.en, /Important MWITools 26\.4\.29 update/);
  assert.match(
    releaseManifest.message.zh,
    /计划、火车和购物车.*额外采购.*刷新.*重算.*重新添加/,
  );
  assert.match(
    releaseManifest.message.en,
    /Planning, trains and the cart.*extra purchases.*refresh.*recalculated.*re-add/i,
  );
  localStorage.setItem("MWITools_update_banner_seen_26.4.28", "true");
  for (const installed of [
    "26.4.5",
    "26.4.18",
    "26.4.21",
    "26.4.22",
    "26.4.23",
    "26.4.24",
    "26.4.25",
    "26.4.26",
    "26.4.27",
    "26.4.28",
  ]) {
    assert.equal(
      runtime.api.shouldShowImportantUpdate(releaseManifest, installed),
      true,
    );
  }
  for (const installed of ["26.4.29", "26.4.30", version]) {
    assert.equal(
      runtime.api.shouldShowImportantUpdate(releaseManifest, installed),
      false,
    );
  }
  assert.equal(runtime.api.shouldShowImportantUpdate(releaseManifest), false);
});
