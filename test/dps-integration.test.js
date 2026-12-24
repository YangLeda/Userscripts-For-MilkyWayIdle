import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";

import { build } from "esbuild";
import { JSDOM } from "jsdom";

function installBrowserGlobals(dom) {
  const canvasContext = new Proxy(
    {},
    {
      get(target, property) {
        if (property === "createLinearGradient") {
          return () => ({ addColorStop() {} });
        }
        if (!(property in target)) target[property] = () => {};
        return target[property];
      },
      set(target, property, value) {
        target[property] = value;
        return true;
      },
    },
  );
  dom.window.HTMLCanvasElement.prototype.getContext = () => canvasContext;
  Object.defineProperty(dom.window.navigator, "clipboard", {
    configurable: true,
    value: { writeText: async () => {} },
  });
  const globals = {
    Blob: dom.window.Blob,
    CustomEvent: dom.window.CustomEvent,
    Event: dom.window.Event,
    EventTarget: dom.window.EventTarget,
    MutationObserver: dom.window.MutationObserver,
    Option: dom.window.Option,
    document: dom.window.document,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    localStorage: dom.window.localStorage,
    navigator: dom.window.navigator,
    unsafeWindow: dom.window,
    window: dom.window,
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }
  if (!globalThis.CSS) globalThis.CSS = { escape: (value) => String(value) };
}

test("details refresh preserves scroll while viewing the fifth player", async (t) => {
  const dom = new JSDOM(
    "<!doctype html><body><div id='details'></div></body>",
    {
      url: "https://www.milkywayidle.com/",
    },
  );
  installBrowserGlobals(dom);
  t.after(() => dom.window.close());
  const bundled = await build({
    bundle: true,
    entryPoints: ["src/features/dps/50-graph-components.js"],
    format: "esm",
    loader: { ".png": "dataurl" },
    platform: "node",
    write: false,
  });
  const moduleUrl =
    "data:text/javascript;base64," +
    Buffer.from(bundled.outputFiles[0].text).toString("base64");
  const { renderDetailsRows } = await import(moduleUrl);
  const container = document.querySelector("#details");
  const rows = Array.from({ length: 5 }, (_, index) => ({
    name: `Player ${index + 1}`,
    value: 500 - index * 25,
    pct: 20,
    ps: 30,
  }));
  const nativeReplaceChildren = container.replaceChildren.bind(container);
  container.replaceChildren = (...children) => {
    nativeReplaceChildren(...children);
    container.scrollTop = 0;
  };
  renderDetailsRows(container, rows);
  container.scrollTop = 104;
  renderDetailsRows(container, rows);
  assert.equal(container.scrollTop, 104);
  assert.equal(container.lastElementChild.dataset.player, "Player 5");
});

test("damage attribution is on by default and only configurable via persistent settings", async (t) => {
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://www.milkywayidle.com/",
  });
  installBrowserGlobals(dom);
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({ files: {} }),
  }));
  const bundled = await build({
    bundle: true,
    format: "esm",
    loader: { ".png": "dataurl" },
    platform: "node",
    write: false,
    stdin: {
      resolveDir: import.meta.dirname,
      contents: `export {KikiMeter} from "../src/features/dps/60-main-panel.js";
        export {Settings} from "../src/features/dps/00-bootstrap.js";
        export {ViewData} from "../src/features/dps/30-history.js";
        export {SocketHook} from "../src/features/dps/40-socket-parser.js";
        export {calls} from "../src/features/dps/damage-credit.js";`,
    },
    plugins: [
      {
        name: "credit-fixture",
        setup(builder) {
          builder.onLoad({ filter: /damage-credit\.js$/ }, () => ({
            contents: `export const getCreditView = (view) => view.creditFixture?.();
               export const calls = [];
               export const resetCredit = () => calls.push("reset");
               export const startCredit = () => calls.push("start");
               export const confirmCreditSkill = (...args) => calls.push(args.slice(2));
               export const updateCredit = () => calls.push("update");`,
          }));
        },
      },
    ],
  });
  const moduleUrl =
    "data:text/javascript;base64," +
    Buffer.from(bundled.outputFiles[0].text).toString("base64");
  const { KikiMeter, Settings, ViewData, SocketHook, calls } = await import(
    moduleUrl
  );
  assert.equal(Settings.getDamageCredit(), true);
  const wave = () => {
    SocketHook.handleMessage({
      type: "new_battle",
      combatStartTime: "fixture",
      players: ["Bow", "Mage"].map((name) => ({
        name,
        currentHitpoints: 100,
        currentManapoints: 100,
      })),
      monsters: [{ name: "Rat", currentHitpoints: 100 }],
    });
    SocketHook.handleMessage({
      type: "battle_consumable_ability_updated",
      ability: { abilityHrid: "/abilities/maim", level: 75, slotNumber: 4 },
    });
  };
  const players = [
    { name: "Bow", damage: 80, dps: 8, healing: 10, hps: 1, breakdown: [] },
    { name: "Mage", damage: 120, dps: 12, healing: 30, hps: 3, breakdown: [] },
  ];
  const adjusted = [
    {
      ...players[0],
      damage: 120,
      dps: 12,
      rawDamage: 80,
      creditAdded: 40,
      rawDps: 8,
      creditLines: [{ name: "Mage", label: "诅咒", amount: 40 }],
    },
    {
      ...players[1],
      damage: 80,
      dps: 8,
      rawDamage: 120,
      rawDps: 12,
      creditGiven: 40,
      creditLines: [{ name: "Bow", label: "诅咒", amount: -40 }],
    },
  ];
  const ready = { status: "ready", template: true, players: adjusted };
  const view = {
    current: true,
    type: "combat",
    teamDamage: 200,
    elapsed: 10,
    players,
    creditFixture: () => ready,
  };
  ViewData.get = () => view;
  Settings.setLanguage("zh");
  KikiMeter.init({});
  t.after(() => {
    KikiMeter.destroy();
    dom.window.close();
  });
  const statusLine = () => document.querySelector("[data-credit-status]");
  const control = () => document.querySelector("[data-damage-credit-setting]");
  const first = () => document.querySelector("#kikimeter-panel [data-player]");
  const segment = () => document.querySelector("[data-credit-added]");
  const hover = (name) =>
    document
      .querySelector(`[data-player="${name}"]`)
      .dispatchEvent(new dom.window.MouseEvent("mouseenter"));
  KikiMeter.renderView(view);
  assert.equal(first().dataset.player, "Bow");
  assert.match(first().textContent, /120.*12\.0 DPS.*60\.0%/);
  assert.equal(segment().style.width, "33.33%");
  assert.equal(document.querySelector("[data-damage-credit]"), null);
  assert.equal(
    document.querySelector("[data-credit-given]").style.width,
    "33.33%",
  );
  assert.equal(statusLine().getAttribute("role"), "status");
  assert.match(statusLine().textContent, /增伤估算.*含预设配装/);
  assert.match(statusLine().title, /2 小时.*直接增伤.*队伍总伤害不变/);
  assert.equal(control(), null);
  document.querySelector('#kikimeter-panel button[title="设置"]').click();
  assert.equal(control().checked, true);
  assert.equal(control().closest("#kikimeter-panel"), null);
  hover("Bow");
  assert.match(
    document.body.textContent,
    /原始伤害 80.*增伤部分 \+40.*来自 Mage.*\+40/,
  );
  hover("Mage");
  assert.match(document.body.textContent, /原始伤害 120.*转出增伤 −40/);
  control().click();
  assert.equal(control().checked, false);
  assert.equal(statusLine(), null);
  assert.equal(document.querySelector("[data-credit-given]"), null);
  assert.equal(
    (await import(moduleUrl + "#reload")).Settings.getDamageCredit(),
    false,
  );
  assert.equal(calls.at(-1), "reset");
  calls.length = 0;
  wave();
  assert.deepEqual(calls, []);
  assert.equal(segment(), null);
  assert.equal(first().dataset.player, "Mage");
  assert.doesNotMatch(document.body.textContent, /转出增伤 −40/);
  Settings.setLanguage("en");
  control().click();
  assert.equal(Settings.getDamageCredit(), true);
  assert.deepEqual(calls, []);
  wave();
  assert.deepEqual(calls, ["start", ["/abilities/maim", 75, 4]]);
  assert.match(statusLine().textContent, /Est. boost.*presets/);
  hover("Bow");
  assert.match(document.body.textContent, /Raw damage 80.*From Mage/);
  for (const status of ["pending", "failed", "missing"]) {
    KikiMeter.renderView({ ...view, creditFixture: () => ({ status }) });
    assert.equal(statusLine().getAttribute("role"), "status");
    assert.match(statusLine().textContent, /raw damage/i);
    assert.equal(first().dataset.player, "Mage");
    assert.equal(segment(), null);
  }
  KikiMeter.renderView({ ...view, creditFixture: () => null });
  assert.equal(statusLine(), null);
  view.creditFixture = () =>
    assert.fail("history, trials and HPS must not request damage boost");
  KikiMeter.renderView({ ...view, current: false });
  KikiMeter.renderView({ ...view, type: "trial" });
  KikiMeter.togglePrimaryMode();
  assert.equal(statusLine(), null);
  assert.match(first().textContent, /30.*3\.0 HPS/);
  assert.deepEqual(
    players.map((p) => p.damage),
    [80, 120],
  );
});

test("DPS feature reuses settings and cleans repeated enable-disable cycles", async (t) => {
  const dom = new JSDOM(
    '<!doctype html><html><head></head><body><div class="Header_communityBuffs__test"></div><svg><use href="/static/media/abilities_sprite.test.svg#steady_shot"></use></svg><svg><use href="/static/media/combat_monsters_sprite.test.svg#training_rat"></use></svg></body></html>',
    {
      url: "https://www.milkywayidle.com/",
    },
  );
  installBrowserGlobals(dom);
  const originalFetch = globalThis.fetch;
  t.after(() => {
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      writable: true,
      value: originalFetch,
    });
  });
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    writable: true,
    value: async () => ({
      ok: true,
      json: async () => ({
        files: {
          skills:
            "https://cdn.example.test/assets/skills_sprite.runtime.svg?v=1",
          misc: "https://cdn.example.test/assets/misc_sprite.runtime.svg?v=1",
        },
      }),
    }),
  });
  Object.defineProperties(window, {
    innerWidth: { configurable: true, value: 390 },
    innerHeight: { configurable: true, value: 844 },
    matchMedia: {
      configurable: true,
      value: () => ({
        matches: true,
        addEventListener() {},
        removeEventListener() {},
      }),
    },
  });
  const communityBuffs = document.querySelector(
    'div[class*="Header_communityBuffs"]',
  );
  communityBuffs.getBoundingClientRect = () => ({
    left: 8,
    right: 96,
    top: 10,
    bottom: 38,
    width: 88,
    height: 28,
  });
  localStorage.setItem(
    "kikimeter:settings:v4",
    JSON.stringify({ language: "en", panelOpacity: 70 }),
  );

  const bundled = await build({
    bundle: true,
    entryPoints: ["test-support/dps-integration-entry.js"],
    format: "esm",
    loader: { ".png": "dataurl" },
    platform: "node",
    write: false,
  });
  const moduleUrl =
    "data:text/javascript;base64," +
    Buffer.from(bundled.outputFiles[0].text).toString("base64");
  const { runtime } = await import(moduleUrl);

  await runtime.start();
  document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));
  assert.equal(runtime.features.getStatus("dps").status, "active");
  assert.equal(window.__MWI_DPS.enabled, true);
  assert.equal(window.__MWI_DPS.getLanguage(), "en");
  assert.equal(document.querySelectorAll("#kikimeter-panel").length, 1);
  assert.equal(document.querySelectorAll("#kikimeter-tab-btn").length, 1);
  await new Promise((resolve) => setTimeout(resolve, 0));

  const dpsPanel = document.querySelector("#kikimeter-panel");
  const gear = dpsPanel.querySelector('button[title="Settings"]');
  gear.click();
  assert.equal(
    document.querySelector("[data-damage-credit-setting]").checked,
    true,
    "existing settings without the new field opt in",
  );
  gear.click();
  const expectedToolbarIcons = [
    ["Damage Done (DPS)", "attack"],
    ["Healing (HPS)", "stamina"],
    ["Damage Taken (DTPS)", "defense"],
    ["Live Accuracy", "steady_shot"],
    ["Settings", "settings"],
  ];
  for (const [title, symbol] of expectedToolbarIcons) {
    const button = dpsPanel.querySelector(`button[title="${title}"]`);
    assert.ok(button, `${title} toolbar button must exist`);
    assert.match(
      button.querySelector("use")?.getAttribute("href") || "",
      new RegExp(`#${symbol}$`),
      `${title} must recover its official icon after the sprite manifest loads`,
    );
  }
  assert.match(
    dpsPanel.querySelector("[data-segment-picker] use")?.getAttribute("href") ||
      "",
    /#loot_tracker$/,
  );

  const originalParse = JSON.parse;
  let parseCount = 0;
  JSON.parse = (...args) => {
    parseCount += 1;
    return originalParse(...args);
  };
  try {
    runtime.api.handleMessage(JSON.stringify({ type: "performance_probe" }));
  } finally {
    JSON.parse = originalParse;
  }
  assert.equal(parseCount, 1, "core-dispatched messages must be parsed once");

  const installBoxMetrics = (element, width, height) => {
    Object.defineProperties(element, {
      offsetWidth: { configurable: true, get: () => width },
      offsetHeight: { configurable: true, get: () => height },
    });
    element.getBoundingClientRect = () => {
      const left = Number.parseFloat(element.style.left) || 0;
      const top = Number.parseFloat(element.style.top) || 0;
      return {
        left,
        right: left + width,
        top,
        bottom: top + height,
        width,
        height,
      };
    };
  };
  const pointerEvent = (type, options) => {
    const event = new dom.window.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: options.clientX,
      clientY: options.clientY,
    });
    Object.defineProperty(event, "pointerId", { value: 1 });
    return event;
  };
  const launcher = document.querySelector("#kikimeter-tab-btn");
  installBoxMetrics(launcher, 54, 28);
  assert.equal(launcher.style.left, "102px");
  assert.equal(launcher.style.top, "10px");
  assert.equal(launcher.textContent, "DPS");
  assert.equal(window.__MWI_DPS.togglePrimaryMode(), "hps");
  assert.equal(launcher.textContent, "HPS");
  assert.equal(dpsPanel.style.display, "none");
  assert.equal(window.__MWI_DPS.togglePrimaryMode(), "dps");
  assert.equal(launcher.textContent, "DPS");

  installBoxMetrics(dpsPanel, 330, 212);
  let hiddenPanelMutations = 0;
  const hiddenPanelObserver = new dom.window.MutationObserver(
    (records) => (hiddenPanelMutations += records.length),
  );
  hiddenPanelObserver.observe(dpsPanel, {
    attributes: true,
    childList: true,
    subtree: true,
  });
  await new Promise((resolve) => setTimeout(resolve, 320));
  hiddenPanelObserver.disconnect();
  assert.equal(
    hiddenPanelMutations,
    0,
    "closed DPS panels must not be rebuilt by the 250ms timer",
  );
  launcher.click();
  assert.equal(dpsPanel.style.display, "flex");
  assert.ok(Number.parseFloat(dpsPanel.style.left) >= 4);
  assert.ok(Number.parseFloat(dpsPanel.style.left) + 330 <= 386);

  const titleRow = dpsPanel.firstElementChild;
  const originalTop = Number.parseFloat(dpsPanel.style.top);
  titleRow.dispatchEvent(
    pointerEvent("pointerdown", {
      clientX: Number.parseFloat(dpsPanel.style.left) + 20,
      clientY: originalTop + 10,
    }),
  );
  window.dispatchEvent(
    pointerEvent("pointermove", { clientX: 100, clientY: 160 }),
  );
  window.dispatchEvent(
    pointerEvent("pointerup", { clientX: 100, clientY: 160 }),
  );
  assert.ok(Number.parseFloat(dpsPanel.style.top) > originalTop);
  assert.ok(Number.parseFloat(dpsPanel.style.top) + 212 <= 844);

  const player = {
    name: "集成甲",
    currentManapoints: 100,
    currentHitpoints: 100,
    attackAttemptCounter: 0,
    isPreparingAutoAttack: true,
    combatDetails: {
      magicAccuracyRating: 661.966368000001,
      combatStats: {
        combatStyleHrids: ["/combat_styles/magic"],
        damageType: "/damage_types/fire",
        primaryTraining: "/skills/magic",
        attackInterval: 3_500_000_000,
      },
    },
  };
  for (const payload of [
    {
      type: "new_battle",
      combatStartTime: "integration",
      players: [player],
      monsters: [
        {
          name: "Training Rat",
          hrid: "/monsters/training_rat",
          currentHitpoints: 100,
          combatDetails: { magicEvasionRating: 661.966368000001 },
        },
      ],
    },
    {
      type: "battle_updated",
      pMap: { 0: { cMP: 80, cHP: 100, atkCounter: 1, isAutoAtk: true } },
      mMap: { 0: { cHP: 72 } },
    },
  ]) {
    runtime.dispatchMessage(payload, JSON.stringify(payload));
  }
  assert.equal(window.__MWI_DPS.getSessionDamage(), 28);
  window.__MWI_DPS.selectSegment("current");
  const accuracyButton = dpsPanel.querySelector(
    'button[title="Live Accuracy"]',
  );
  assert.ok(accuracyButton, "the main DPS toolbar must expose live accuracy");
  assert.match(
    accuracyButton.querySelector("use")?.getAttribute("href") || "",
    /#steady_shot$/,
  );
  accuracyButton.click();
  const playerTab = dpsPanel.querySelector(
    '[data-kikimeter-accuracy-player-tab="集成甲"]',
  );
  assert.ok(playerTab, "the accuracy view must expose a player sub-tab");
  const playerTabs = playerTab.parentElement;
  playerTabs.scrollLeft = 37;
  let accuracyRow = dpsPanel.querySelector(
    "[data-kikimeter-accuracy-monster-row]",
  );
  assert.ok(accuracyRow);
  assert.match(accuracyRow.textContent, /Training Rat/);
  assert.match(accuracyRow.textContent, /50\.00%/);
  assert.match(dpsPanel.textContent, /Accuracy rating 661\.97/);
  assert.match(accuracyRow.title, /Accuracy rating: 661\.97/);
  assert.match(accuracyRow.title, /Evasion rating: 661\.97/);
  assert.doesNotMatch(accuracyRow.title, /661\.966/);
  assert.match(
    accuracyRow.querySelector("svg use")?.getAttribute("href") || "",
    /combat_monsters_sprite\.test\.svg#training_rat$/,
  );

  const missPayload = {
    type: "battle_updated",
    pMap: { 0: { cMP: 80, cHP: 100, atkCounter: 2, isAutoAtk: true } },
    mMap: { 0: { cHP: 72 } },
  };
  runtime.dispatchMessage(missPayload, JSON.stringify(missPayload));
  window.__MWI_DPS.selectSegment("current");
  assert.equal(
    dpsPanel.querySelector('[data-kikimeter-accuracy-player-tab="集成甲"]'),
    playerTab,
  );
  assert.equal(playerTabs.scrollLeft, 37);
  accuracyRow = dpsPanel.querySelector("[data-kikimeter-accuracy-monster-row]");
  assert.match(accuracyRow.textContent, /50\.00%/);

  await runtime.features.disable("dps");
  assert.equal(window.__MWI_DPS.enabled, false);
  assert.equal(document.querySelector("#kikimeter-panel"), null);
  assert.equal(document.querySelector("#kikimeter-tab-btn"), null);

  await runtime.features.enable("dps");
  await runtime.features.restart("dps");
  assert.equal(window.__MWI_DPS.enabled, true);
  assert.equal(document.querySelectorAll("#kikimeter-panel").length, 1);
  assert.equal(document.querySelectorAll("#kikimeter-tab-btn").length, 1);

  window.__MWI_DPS.captureStart();
  window.__MWI_DPS.startClassProbe();
  runtime.dispatchMessage({ type: "capture_cleanup_fixture" });
  assert.equal(window.__MWI_DPS.captureSize(), 1);
  assert.ok(window.__MWI_DPS.getClassProbeStatus().fullMessageCount > 0);
  await runtime.features.disable("dps");
  assert.equal(window.__MWI_DPS.captureSize(), 0);
  assert.equal(window.__MWI_DPS.getClassProbeStatus().active, false);
  assert.equal(window.__MWI_DPS.getClassProbeStatus().fullMessageCount, 0);
});
