import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { JSDOM } from "jsdom";

const dom = new JSDOM(
  `<!doctype html><body>
    <div class="Header_totalLevel__8LY3Q"></div>
    <section id="inventory-parent"><div class="Inventory_items__6SXv0">
      <div><div class="Inventory_itemGrid__test">
        <div class="Inventory_label__test"><span class="Inventory_categoryButton__test" style="font-size:14px;line-height:20px">食物</span></div>
        <div class="Item_itemContainer__test"><svg aria-label="Milk"></svg></div>
      </div></div>
      <div><div class="Inventory_itemGrid__test">
        <div class="Inventory_label__test"><span class="Inventory_categoryButton__test">+ 地下城钥匙 (1)</span></div>
      </div>
    </div></section>
  </body>`,
  { url: "https://test.milkywayidle.com/" },
);
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.location = dom.window.location;
globalThis.window = dom.window;
globalThis.setTimeout = () => 0;
globalThis.clearTimeout = () => {};
localStorage.setItem("i18nextLng", "zh-CN");

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/state.js");
await import("../src/core/market.js");
await import("../src/core/asset-values.js");
await import("../src/features/asset-history/00-snapshot.js");
await import("../src/features/inventory.js");

runtime.state.initData_characterItems = [
  {
    id: 1,
    itemHrid: "/items/milk",
    itemLocationHrid: "/item_locations/inventory",
    enhancementLevel: 0,
    count: 10,
  },
  {
    id: 2,
    itemHrid: "/items/test_dungeon_key",
    itemLocationHrid: "/item_locations/inventory",
    enhancementLevel: 0,
    count: 2,
  },
];
runtime.state.currentCharacterId = "inventory-test";
runtime.state.initData_myMarketListings = [];
runtime.state.marketItemValues = {
  "/items/milk": { 0: 1000 },
  "/items/test_dungeon_key": { 0: 2500 },
};
runtime.state.marketApiJson = {
  timestamp: 1,
  marketData: {
    "/items/milk": { 0: { a: 1100, b: 900 } },
    "/items/test_dungeon_key": { 0: { a: 2600, b: 2400 } },
  },
};
runtime.state.initData_itemDetailMap = {
  "/items/milk": { categoryHrid: "/item_categories/food" },
  "/items/test_dungeon_key": {
    categoryHrid: "/item_categories/dungeon_key",
  },
};
runtime.state.itemEnNameToHridMap = { Milk: "/items/milk" };
runtime.api.fetchMarketJSON = async () => runtime.state.marketApiJson;
runtime.api.getSelfBuildScores = async () => ({
  battle: { house: 1, abilities: 2, equipment: 3, shrine: null, total: 6 },
  skilling: {
    house: 1,
    tools: 4,
    equipment: 5,
    shrine: null,
    total: 10,
    available: true,
  },
  assets: { allHouses: 10, allAbilities: 20 },
  equipmentHidden: false,
});

test("inventory total assets expose signed today P/L only with a prior record", () => {
  const originalHistory = runtime.api.assetHistory;
  runtime.api.assetHistory = {
    getComparison: () => ({
      gapDays: 1,
      record: { values: { total: 8_000 } },
    }),
  };
  assert.match(
    runtime.api.inventoryTodayProfitHtml({ total: 10_000 }),
    /is-positive[^>]*>（\+2K）/,
  );
  runtime.api.assetHistory = {
    getComparison: () => ({
      gapDays: 2,
      record: { values: { total: 7_000 } },
    }),
  };
  assert.equal(runtime.api.inventoryTodayProfitHtml({ total: 10_000 }), "");
  runtime.api.assetHistory = { getComparison: () => null };
  assert.equal(runtime.api.inventoryTodayProfitHtml({ total: 10_000 }), "");
  runtime.api.assetHistory = originalHistory;
});

test("inventory summary cards are independently optional and show the profit average", async () => {
  const originalHistory = runtime.api.assetHistory;
  const previousShowWorth = runtime.settings.settingsMap.invWorth.isTrue;
  const cards = [
    ["combat", "showInventoryCombatScore"],
    ["skilling", "showInventorySkillingScore"],
    ["assets", "showInventoryTotalAssets"],
    ["power", "showInventoryCombatPower"],
  ];
  const previous = cards.map(
    ([, setting]) => runtime.settings.settingsMap[setting].isTrue,
  );
  runtime.api.assetHistory = { getSevenDayAverage: () => 2_000 };
  runtime.settings.settingsMap.invWorth.isTrue = true;
  try {
    for (let mask = 0; mask < 2 ** cards.length; mask += 1) {
      for (const [index, [, setting]] of cards.entries()) {
        runtime.settings.settingsMap[setting].isTrue = Boolean(
          mask & (1 << index),
        );
      }
      await runtime.api.calculateNetworth();
      const summary = document.querySelector("#script_inventory_summary");
      assert.equal(summary.dataset.empty, String(mask === 0));
      for (const [index, [kind]] of cards.entries()) {
        assert.equal(
          summary.querySelector(`.mwi-summary-card--${kind}`).hidden,
          !(mask & (1 << index)),
        );
      }
      if (mask & 4) {
        assert.match(
          summary.querySelector(".mwi-summary-seven-average").textContent,
          /2K/,
        );
      }
    }
  } finally {
    runtime.api.assetHistory = originalHistory;
    for (const [index, [, setting]] of cards.entries()) {
      runtime.settings.settingsMap[setting].isTrue = previous[index];
    }
    runtime.settings.settingsMap.invWorth.isTrue = previousShowWorth;
    document.querySelector("#script_inventory_summary")?.remove();
    document.querySelector("#mwitools-inventory-summary-style")?.remove();
  }
});

test("inventory sorting uses derived values when an item has no order-book price", () => {
  const originalGetAssetValue = runtime.api.getAssetValue;
  const originalGetFairValue = runtime.api.getFairValue;
  const originalGetAskPrice = runtime.api.getAskPrice;
  const originalGetBidPrice = runtime.api.getBidPrice;
  runtime.api.getAssetValue = () => 7_500;
  runtime.api.getFairValue = () => 0;
  runtime.api.getAskPrice = () => 0;
  runtime.api.getBidPrice = () => 0;

  assert.equal(
    runtime.api.getInventorySortUnitValue("/items/derived", 0, "fair"),
    7_500,
  );
  assert.equal(
    runtime.api.getInventorySortUnitValue("/items/derived", 0, "ask"),
    7_500,
  );
  assert.equal(
    runtime.api.getInventorySortUnitValue("/items/derived", 0, "bid"),
    7_500,
  );

  runtime.api.getAskPrice = () => 8_000;
  runtime.api.getBidPrice = () => 7_000;
  assert.equal(
    runtime.api.getInventorySortUnitValue("/items/listed", 0, "ask"),
    8_000,
  );
  assert.equal(
    runtime.api.getInventorySortUnitValue("/items/listed", 0, "bid"),
    7_000,
  );

  runtime.api.getAssetValue = originalGetAssetValue;
  runtime.api.getFairValue = originalGetFairValue;
  runtime.api.getAskPrice = originalGetAskPrice;
  runtime.api.getBidPrice = originalGetBidPrice;
});

test("task token value sorting follows its independent asset switch", () => {
  const originalGetAssetValue = runtime.api.getAssetValue;
  const originalGetFairValue = runtime.api.getFairValue;
  const originalGetAskPrice = runtime.api.getAskPrice;
  const originalGetBidPrice = runtime.api.getBidPrice;
  runtime.api.getAssetValue = () => 5_000;
  runtime.api.getFairValue = () => 4_000;
  runtime.api.getAskPrice = () => 6_000;
  runtime.api.getBidPrice = () => 3_000;

  runtime.settings.settingsMap.includeTaskTokensInAssets.isTrue = false;
  for (const order of ["fair", "ask", "bid"]) {
    assert.equal(
      runtime.api.getInventorySortUnitValue("/items/task_token", 0, order),
      0,
    );
  }
  runtime.settings.settingsMap.includeTaskTokensInAssets.isTrue = true;
  assert.equal(
    runtime.api.getInventorySortUnitValue("/items/task_token", 0, "fair"),
    5_000,
  );
  assert.equal(
    runtime.api.getInventorySortUnitValue("/items/task_token", 0, "ask"),
    6_000,
  );
  runtime.settings.settingsMap.includeTaskTokensInAssets.isTrue = false;

  runtime.api.getAssetValue = originalGetAssetValue;
  runtime.api.getFairValue = originalGetFairValue;
  runtime.api.getAskPrice = originalGetAskPrice;
  runtime.api.getBidPrice = originalGetBidPrice;
});

test("inventory sorting reads the enhancement level displayed on the item", () => {
  const enhanced = document.createElement("div");
  enhanced.innerHTML = '<span class="Item_enhancementLevel__test">+11</span>';
  assert.equal(runtime.api.getInventoryItemEnhancementLevel(enhanced), 11);

  const plain = document.createElement("div");
  assert.equal(runtime.api.getInventoryItemEnhancementLevel(plain), 0);
});

test("derived currency, loot, and equipment categories participate in inventory sorting", () => {
  assert.equal(runtime.api.isSortableInventoryCategory("Currencies"), true);
  assert.equal(runtime.api.isSortableInventoryCategory("Loots"), true);
  assert.equal(runtime.api.isSortableInventoryCategory("Food"), true);
  assert.equal(runtime.api.isSortableInventoryCategory("Equipment"), true);
  assert.equal(runtime.api.isSortableInventoryCategory("装备"), true);
  assert.equal(runtime.api.isSortableInventoryCategory("裝備"), true);
  assert.equal(
    runtime.api.isSortableInventoryCategory(
      "Équipement",
      "/item_categories/equipment",
    ),
    true,
  );
});

test("inventory asset summaries rerender without restoring the removed header UI", async () => {
  assert.equal(
    document.querySelector("#mwitools-inventory-summary-style"),
    null,
  );
  const characterItems = runtime.state.initData_characterItems;
  runtime.state.initData_characterItems = null;
  runtime.api.scheduleNetworthRefresh();
  runtime.state.initData_characterItems = characterItems;
  assert.ok(document.querySelector("#mwitools-inventory-summary-style"));

  const originalGetComputedStyle = window.getComputedStyle;
  let computedStyleReadCount = 0;
  window.getComputedStyle = (...args) => {
    computedStyleReadCount += 1;
    return originalGetComputedStyle.apply(window, args);
  };
  try {
    await runtime.api.calculateNetworth();
    await Promise.resolve();
    await runtime.api.calculateNetworth();
    await Promise.resolve();
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
  }
  assert.equal(computedStyleReadCount, 0);

  assert.equal(document.querySelectorAll("#script_current_assets").length, 0);
  assert.equal(
    document.querySelectorAll("#script_inventory_summary").length,
    1,
  );
  assert.equal(document.querySelectorAll("#script_api_fail_popout").length, 0);
  assert.equal(
    document.querySelectorAll(".mwi-inventory-category-value").length,
    2,
  );
  assert.equal(
    document.querySelector(".mwi-inventory-category-value").textContent,
    "价值 10K",
  );
  assert.match(
    document.querySelector(".mwi-inventory-category-value").title,
    /分类价值: 10,000/,
  );
  assert.match(
    [...document.querySelectorAll('[class*="Inventory_label"]')][1].textContent,
    /地下城钥匙 \(1\).*价值 5K/,
  );
  assert.equal(
    document.querySelectorAll(".mwi-inventory-summary-grid .mwi-summary-card")
      .length,
    4,
  );
  assert.equal(document.querySelectorAll(".mwi-summary-icon").length, 0);
  assert.equal(
    document.querySelectorAll("#script_refresh_inventory_btn").length,
    1,
  );
  const summaryStyles = document.querySelector(
    "#mwitools-inventory-summary-style",
  ).textContent;
  assert.match(
    summaryStyles,
    /#script_inventory_summary\s*\{[^}]*display:\s*block !important/s,
  );
  assert.match(
    summaryStyles,
    /#script_inv_sort_controls\s*\{\s*display:\s*block !important;/,
  );
  assert.match(
    summaryStyles,
    /\[class\*="Item_enhancementLevel"\] ~ #script_stack_price \{\s*margin-top: 15px;/,
  );
  assert.doesNotMatch(summaryStyles, /#script_stack_price[^}]*text-shadow/);
  assert.doesNotMatch(summaryStyles, /width:\s*calc\(100% \+ \.5rem\)/);
  assert.doesNotMatch(summaryStyles, /margin-inline:\s*-\.25rem/);
  assert.match(
    summaryStyles,
    /\.mwi-inventory-summary-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-inventory-summary-grid\s*\{[^}]*gap:\s*\.0625rem/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-summary-card\s*\{[^}]*border:\s*0[^}]*border-left:\s*2px solid rgba\(var\(--mwi-summary-accent\), \.75\)[^}]*border-radius:\s*0[^}]*background:\s*transparent/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-summary-toggle\s*\{[^}]*min-height:\s*1\.375rem[^}]*padding:\s*\.1875rem \.25rem/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-summary-label\s*\{[^}]*font-size:\s*inherit/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-summary-value\s*\{[^}]*font-size:\s*inherit/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-summary-stat\s*\{[^}]*justify-content:\s*flex-start[^}]*gap:\s*\.375rem[^}]*padding:\s*\.15rem \.25rem/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-asset-toggle\s*\{[^}]*min-height:\s*0[^}]*padding:\s*\.15rem \.25rem[^}]*font-size:\s*inherit/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-asset-row\s*\{[^}]*justify-content:\s*flex-start[^}]*gap:\s*\.375rem[^}]*padding:\s*\.15rem 0[^}]*font-size:\s*inherit/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-asset-subtotal\s*\{[^}]*margin-left:\s*6px/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-summary-stat-value\s*\{[^}]*font-weight:\s*650/s,
  );
  assert.match(
    summaryStyles,
    /\.mwi-asset-row \.mwi-number, \.mwi-asset-row > span:last-child\s*\{[^}]*font-weight:\s*600/s,
  );
  const sortControls = document.querySelector("#script_inv_sort_controls");
  const summary = document.querySelector("#script_inventory_summary");
  assert.equal(sortControls.nextElementSibling, summary);
  const noneButton = document.querySelector("#script_sortByNone_btn");
  assert.equal(sortControls.dataset.sortOrder, "none");
  assert.equal(noneButton.style.fontWeight, "");
  document.querySelector("#script_sortByFair_btn").click();
  assert.equal(sortControls.dataset.sortOrder, "fair");
  assert.equal(
    document.querySelector("#script_sortByFair_btn").style.fontWeight,
    "",
  );
  assert.equal(noneButton.style.fontWeight, "");

  summary.style.display = "none";
  sortControls.style.display = "none";
  await runtime.api.calculateNetworth();
  assert.equal(summary.style.display, "");
  assert.equal(sortControls.style.display, "");
  assert.equal(
    document
      .querySelector("#script_inventory_summary")
      .style.getPropertyValue("--mwi-inventory-heading-font-size"),
    "",
  );
  assert.equal(
    document
      .querySelector("#script_inventory_summary")
      .style.getPropertyValue("--mwi-inventory-heading-line-height"),
    "",
  );
  assert.match(summaryStyles, /\.mwi-summary-stats::before/);
  assert.match(summaryStyles, /\.mwi-summary-stat::before/);
  assert.match(summaryStyles, /\.mwi-asset-rows::before/);
  assert.equal(
    document.querySelector("#toggleScores").getAttribute("aria-expanded"),
    "false",
  );
  assert.match(
    document.querySelector("#toggleScores").textContent,
    /战斗着装评分：\s*6\.0/,
  );
  assert.match(
    document.querySelector("#toggleCombatPower").textContent,
    /战斗分/,
  );
  assert.doesNotMatch(
    document.querySelector("#toggleCombatPower").textContent,
    /6\.0|战斗着装评分/,
  );
  assert.ok(document.querySelector("#toggleCombatPower svg polygon"));
  assert.match(
    document.querySelector("#toggleSkillingScores").textContent,
    /生活着装评分：\s*10\.0/,
  );
  assert.match(
    document.querySelector("#buildScores").textContent,
    /房屋：\s*1\.0/,
  );
  assert.match(
    document.querySelector("#buildScores").textContent,
    /战斗神龛：\s*—/,
  );
  assert.equal(
    document.querySelector("#inventoryCombatPower").childElementCount,
    0,
  );
  runtime.api.refreshCombatPower();
  assert.equal(
    document.querySelector("#inventoryCombatPower").childElementCount,
    0,
  );
  assert.match(
    document.querySelector("#skillingScores").textContent,
    /房屋：\s*1\.0/,
  );
  assert.match(
    document.querySelector("#skillingScores").textContent,
    /工具：\s*4\.0/,
  );
  assert.match(
    document.querySelector("#skillingScores").textContent,
    /生活神龛：\s*—/,
  );
  assert.match(
    document.querySelector("#toggleNetWorth").textContent,
    /总资产：/,
  );
  assert.match(
    document.querySelector("#toggleCurrentAssets").textContent,
    /流动资产\s*15K/,
  );
  assert.equal(
    document
      .querySelector("#toggleCurrentAssets")
      .firstElementChild.classList.contains("mwi-summary-chevron"),
    true,
  );
  assert.match(document.querySelector("#currentAssets").textContent, /装备：/);
  assert.match(document.querySelector("#currentAssets").textContent, /库存：/);
  assert.match(
    document.querySelector("#currentAssets").textContent,
    /市场订单：/,
  );
  assert.match(
    document.querySelector("#toggleNonCurrentAssets").textContent,
    /非流动资产\s*30M/,
  );
  assert.equal(
    document
      .querySelector("#toggleNonCurrentAssets")
      .firstElementChild.classList.contains("mwi-summary-chevron"),
    true,
  );
  assert.equal(document.querySelectorAll(".mwi-asset-subtotal").length, 2);
  assert.match(
    document.querySelector("#nonCurrentAssets").textContent,
    /房屋：\s*10M/,
  );
  assert.match(
    document.querySelector("#nonCurrentAssets").textContent,
    /技能：\s*20M/,
  );
  assert.match(
    document.querySelector("#nonCurrentAssets").textContent,
    /不可交易代币：\s*0/,
  );
  assert.match(
    document.querySelector("#nonCurrentAssets").textContent,
    /神龛：\s*—/,
  );
  assert.doesNotMatch(
    document.querySelector(".mwi-summary-card--assets").textContent,
    /价值/,
  );
  assert.doesNotMatch(document.body.textContent, /战力打造分/);

  document.querySelector("#toggleScores").click();
  assert.equal(document.querySelector("#buildScores").hidden, false);
  const help = document.querySelector(
    "#toggleCombatPower + .mwi-power-help-toggle",
  );
  help.click();
  assert.equal(
    document.getElementById(help.getAttribute("aria-controls")).hidden,
    false,
  );
  assert.equal(
    document.querySelector("#inventoryCombatPower").childElementCount,
    0,
  );
  assert.equal(document.querySelector("#inventoryCombatPower").hidden, true);
  document.querySelector("#toggleCombatPower").click();
  assert.equal(document.querySelector("#inventoryCombatPower").hidden, false);
  assert.ok(document.querySelector("#inventoryCombatPower .mwi-power-status"));
  assert.doesNotMatch(
    document.querySelector("#inventoryCombatPower").textContent,
    /战斗神龛|战斗着装评分/,
  );
  assert.equal(
    document.querySelector("#toggleScores").getAttribute("aria-expanded"),
    "true",
  );

  runtime.config.isZH = false;
  await runtime.api.calculateNetworth();
  await Promise.resolve();
  const englishAssets = document.querySelector(".mwi-summary-card--assets");
  for (const label of [
    "Total assets:",
    "Liquid assets",
    "Equipment:",
    "Inventory:",
    "Market orders:",
    "Non-current assets",
    "Houses:",
    "Abilities:",
    "Non-tradable tokens:",
    "Shrine:",
  ]) {
    assert.match(englishAssets.textContent, new RegExp(label));
  }
  assert.match(
    document.querySelector("#toggleScores").textContent,
    /Combat Gear Score:\s*6\.0/,
  );
  assert.match(
    document.querySelector("#toggleCombatPower").textContent,
    /Combat score/,
  );
  const englishHelp = document.querySelector(
    "#toggleCombatPower + .mwi-power-help-toggle",
  );
  assert.equal(englishHelp.getAttribute("aria-expanded"), "true");
  assert.match(
    document.getElementById(englishHelp.getAttribute("aria-controls"))
      .textContent,
    /60 seconds/,
  );
  englishHelp.click();
  assert.equal(document.querySelector("#inventoryCombatPower").hidden, false);
  assert.match(
    document.querySelector("#buildScores").textContent,
    /Combat shrine:\s*—/,
  );
  assert.doesNotMatch(
    document.querySelector("#inventoryCombatPower").textContent,
    /Combat shrine|Combat Gear Score/,
  );
  assert.match(
    document.querySelector("#inventoryCombatPower").textContent,
    /[a-z]/i,
  );
  assert.match(
    document.querySelector("#skillingScores").textContent,
    /Skilling shrine:\s*—/,
  );
  assert.doesNotMatch(englishAssets.textContent, /value/i);
  runtime.config.isZH = true;
  await runtime.api.calculateNetworth();
  await Promise.resolve();

  await runtime.api.calculateNetworth();
  await Promise.resolve();
  assert.equal(document.querySelector("#buildScores").hidden, false);
  assert.equal(document.querySelector("#inventoryCombatPower").hidden, false);
  assert.equal(
    document.querySelector("#toggleCombatPower").getAttribute("aria-expanded"),
    "true",
  );
  assert.equal(
    document.querySelector("#toggleScores").getAttribute("aria-expanded"),
    "true",
  );
});

test("inventory values stay frozen until an explicit forced refresh", async () => {
  const originalCharacterId = runtime.state.currentCharacterId;
  const originalRefresh = runtime.api.refreshAssetSnapshot;
  const originalHistory = runtime.api.assetHistory;
  let refreshCount = 0;
  runtime.state.currentCharacterId = "frozen-inventory-session";
  runtime.api.assetHistory = {
    getComparison: () => ({
      gapDays: 1,
      record: { values: { total: 1 } },
    }),
  };
  runtime.api.refreshAssetSnapshot = async () => {
    refreshCount += 1;
    return originalRefresh();
  };

  await runtime.api.calculateNetworth();
  const before = document.querySelector(
    "#script_inventory_summary",
  ).textContent;

  runtime.state.marketItemValues["/items/milk"][0] = 2_000;
  runtime.api.invalidateAssetValueCache();
  await runtime.api.calculateNetworth();

  assert.equal(
    document.querySelector("#script_inventory_summary").textContent,
    before,
  );
  assert.equal(refreshCount, 1);

  await runtime.api.calculateNetworth({ force: true });
  assert.notEqual(
    document.querySelector("#script_inventory_summary").textContent,
    before,
  );
  assert.equal(refreshCount, 2);
  assert.equal(
    document.querySelectorAll("#script_refresh_inventory_btn").length,
    1,
  );
  const shareButton = document.querySelector("#script_share_inventory_btn");
  assert.equal(
    document.querySelector("#script_refresh_inventory_btn").nextElementSibling,
    shareButton,
  );
  assert.equal(shareButton.disabled, false);
  const chatInput = document.createElement("input");
  chatInput.className = "Chat_chatInput__test";
  document.body.append(chatInput);
  shareButton.click();
  assert.ok(chatInput.value.length > 0);
  assert.match(shareButton.textContent, /已放入聊天框/);

  const originalSetTimeout = globalThis.setTimeout;
  let scheduled = 0;
  globalThis.setTimeout = () => {
    scheduled += 1;
    return scheduled;
  };
  for (let index = 0; index < 100; index += 1) {
    runtime.api.scheduleNetworthRefresh();
  }
  globalThis.setTimeout = originalSetTimeout;
  assert.equal(scheduled, 0, "mounted frozen inventory must not queue timers");

  document.querySelector("#toggleNetWorth").click();
  const refreshButton = document.querySelector("#script_refresh_inventory_btn");
  const controls = document.querySelector("#script_inv_sort_controls");
  controls.dataset.sortOrder = "fair";
  refreshButton.click();
  assert.equal(refreshButton.disabled, true);
  assert.match(refreshButton.textContent, /刷新中/);
  await delay(0);
  assert.equal(refreshButton.disabled, false);
  assert.equal(refreshButton.textContent, "刷新价值");
  assert.equal(controls.dataset.sortOrder, "fair");
  assert.equal(document.querySelector("#netWorthDetails").hidden, false);
  assert.equal(refreshCount, 3);

  runtime.state.marketItemValues["/items/milk"][0] = 1_000;
  runtime.api.invalidateAssetValueCache();
  runtime.api.refreshAssetSnapshot = originalRefresh;
  runtime.api.assetHistory = originalHistory;
  runtime.state.currentCharacterId = originalCharacterId;
  chatInput.remove();
});

test("inventory keeps its first complete valuation after late shrine data restores profit", async () => {
  const previousCharacter = runtime.state.currentCharacterId;
  const previousHistory = runtime.api.assetHistory;
  const previousGetShrine = runtime.api.getGuildShrineValue;
  const previousWorth = runtime.settings.settingsMap.invWorth.isTrue;
  let shrine = null;
  runtime.state.currentCharacterId = "inventory-before-guild-init";
  runtime.settings.settingsMap.invWorth.isTrue = true;
  runtime.api.getGuildShrineValue = () => shrine;
  runtime.api.assetHistory = {
    getComparison: () => ({
      gapDays: 1,
      record: { values: { total: 1, shrine: 0 } },
    }),
    profitValue: (values) =>
      Number.isFinite(values?.shrine) ? values.total : null,
  };
  try {
    await runtime.api.calculateNetworth();
    assert.ok(document.querySelector("#script_inventory_summary"));
    assert.equal(document.querySelector(".mwi-summary-today-profit"), null);
    assert.equal(runtime.api.inventoryNeedsCompleteSnapshot(), true);

    shrine = 100_000;
    await runtime.api.refreshAssetSnapshot();
    await runtime.api.calculateNetworth();
    const recovered = document.querySelector(".mwi-summary-today-profit");
    assert.ok(recovered, "profit should appear without refreshing inventory");
    assert.equal(runtime.api.inventoryNeedsCompleteSnapshot(), false);
    const recoveredValue = recovered.textContent;

    shrine = 200_000;
    await runtime.api.refreshAssetSnapshot();
    await runtime.api.calculateNetworth();
    assert.equal(
      document.querySelector(".mwi-summary-today-profit").textContent,
      recoveredValue,
    );
  } finally {
    runtime.api.assetHistory = previousHistory;
    runtime.api.getGuildShrineValue = previousGetShrine;
    runtime.settings.settingsMap.invWorth.isTrue = previousWorth;
    runtime.state.currentCharacterId = previousCharacter;
  }
});

test("inventory summary returns when the game reuses a processed inventory node", async () => {
  await runtime.api.calculateNetworth({ force: true });
  const inventory = document.querySelector('div[class*="Inventory_items"]');
  const originalSummary = document.querySelector("#script_inventory_summary");
  assert.ok(originalSummary);
  assert.ok(inventory.classList.contains("script_buildScore_added"));
  assert.ok(inventory.dataset.mwitoolsInventoryDisplayVersion);

  originalSummary.remove();
  await runtime.api.calculateNetworth();

  const restoredSummary = document.querySelector("#script_inventory_summary");
  assert.ok(restoredSummary);
  assert.match(restoredSummary.textContent, /战斗分/);
  assert.match(restoredSummary.textContent, /战斗着装评分/);
  assert.match(restoredSummary.textContent, /总资产/);
});

test("listing values use explicit balances and never infer buy reserves", () => {
  const totals = runtime.api.calculateMarketListingValues([
    {
      isSell: true,
      status: "partially_filled",
      itemHrid: "/items/milk",
      enhancementLevel: 0,
      orderQuantity: 10,
      filledQuantity: 4,
      unclaimedCoinCount: 100,
    },
    {
      isSell: false,
      status: "waiting",
      itemHrid: "/items/milk",
      enhancementLevel: 0,
      orderQuantity: 10,
      filledQuantity: 2,
      price: 9999,
      coinsAvailable: 5000,
      unclaimedItemCount: 2,
    },
    {
      isSell: true,
      status: "cancelled",
      itemHrid: "/items/milk",
      enhancementLevel: 0,
      orderQuantity: 10,
      filledQuantity: 2,
      coinsAvailable: 40,
      unclaimedCoinCount: 50,
      unclaimedItemCount: 3,
    },
  ]);

  assert.deepEqual(totals, { fair: 15_950, ask: 17_026, bid: 14_874 });
});

test("task tokens join inventory assets only when their switch is enabled", async () => {
  const originalCharacterId = runtime.state.currentCharacterId;
  runtime.state.currentCharacterId = "guild-currency-display";
  runtime.state.initData_itemDetailMap = {
    "/items/credit_material": {
      guildCreditConversions: [
        {
          creditItemHrid: "/items/green_guild_credit",
          itemCount: 5,
          creditCount: 10,
        },
      ],
    },
    "/items/guild_token": {
      guildCreditConversions: [
        {
          creditItemHrid: "/items/green_guild_credit",
          guildTokenCount: 1,
          creditCount: 2,
        },
      ],
    },
  };
  runtime.state.initData_taskShopItemDetailMap = {
    reward: {
      itemHrid: "/items/task_reward",
      cost: { itemHrid: "/items/task_token", count: 10 },
    },
  };
  runtime.state.marketItemValues = {
    "/items/milk": { 0: 1000 },
    "/items/bag_of_10_cowbells": { 0: 1000 },
    "/items/credit_material": { 0: 100 },
    "/items/task_reward": { 0: 1000 },
  };
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/milk",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 10,
    },
    {
      itemHrid: "/items/cowbell",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 2,
    },
    {
      itemHrid: "/items/green_guild_credit",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 3,
    },
    {
      itemHrid: "/items/guild_token",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1,
    },
    {
      itemHrid: "/items/task_token",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 4,
    },
  ];
  runtime.state.initData_guildBuffDetailMap = {
    "/guild_buffs/test": {
      isCombat: true,
      levelCosts: [
        null,
        {
          guildTokenCost: 1,
          creditCosts: [{ itemHrid: "/items/green_guild_credit", count: 1 }],
        },
      ],
    },
  };
  runtime.state.guildBuffLevels = { "/guild_buffs/test": 1 };
  runtime.state.guildDataLoaded = true;
  await runtime.settings.set("includeTaskTokensInAssets", false, {
    persist: false,
  });
  runtime.api.invalidateAssetValueCache();

  await runtime.api.calculateNetworth({ force: true });
  await Promise.resolve();

  assert.match(
    document.querySelector("#currentAssets").textContent,
    /库存：10K/,
  );
  assert.match(
    document.querySelector("#nonCurrentAssets").textContent,
    /不可交易代币：250/,
  );
  assert.match(
    document.querySelector("#nonCurrentAssets").textContent,
    /神龛：150/,
  );

  await runtime.settings.set("includeTaskTokensInAssets", true, {
    persist: false,
  });
  runtime.api.invalidateAssetValueCache();
  await runtime.api.calculateNetworth({ force: true });
  assert.match(
    document.querySelector("#currentAssets").textContent,
    /库存：10\.4K/,
  );

  await runtime.settings.set("includeCowbellsInAssets", true);
  runtime.api.invalidateAssetValueCache();
  await runtime.api.calculateNetworth();
  assert.match(document.querySelector("#nonCurrentAssets").textContent, /250/);

  const freshSnapshot = await runtime.api.getAssetSnapshot();
  assert.equal(freshSnapshot.values.nonTradableTokens, 450);

  await runtime.settings.set("includeCowbellsInAssets", false);
  await runtime.settings.set("includeTaskTokensInAssets", false, {
    persist: false,
  });
  runtime.state.currentCharacterId = originalCharacterId;
});

test("optional token setting excludes the same stacks from inventory category values", async () => {
  const optionalTokens = [
    "/items/guild_token",
    "/items/chimerical_token",
    "/items/sinister_token",
    "/items/enchanted_token",
    "/items/pirate_token",
  ];
  const previousItems = runtime.state.initData_characterItems;
  const previousDetails = runtime.state.initData_itemDetailMap;
  const previousAsset = runtime.api.getAssetValue;
  runtime.state.initData_characterItems = [
    ...optionalTokens.map((itemHrid) => ({
      itemHrid,
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1,
    })),
    {
      itemHrid: "/items/task_token",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1,
    },
  ];
  runtime.state.initData_itemDetailMap = Object.fromEntries(
    runtime.state.initData_characterItems.map(({ itemHrid }) => [
      itemHrid,
      { categoryHrid: "/item_categories/currency" },
    ]),
  );
  runtime.api.getAssetValue = () => 10;

  await runtime.settings.set("includeTaskTokensInAssets", true, {
    persist: false,
  });

  await runtime.settings.set("includeGuildDungeonTokensInAssets", true, {
    persist: false,
  });
  assert.equal(
    runtime.api
      .calculateInventoryCategoryValues()
      .get("/item_categories/currency"),
    60,
  );
  await runtime.settings.set("includeGuildDungeonTokensInAssets", false, {
    persist: false,
  });
  assert.equal(
    runtime.api
      .calculateInventoryCategoryValues()
      .get("/item_categories/currency"),
    10,
  );
  await runtime.settings.set("includeGuildDungeonTokensInAssets", true, {
    persist: false,
  });
  await runtime.settings.set("includeTaskTokensInAssets", false, {
    persist: false,
  });
  runtime.state.initData_characterItems = previousItems;
  runtime.state.initData_itemDetailMap = previousDetails;
  runtime.api.getAssetValue = previousAsset;
});

test("currency category value includes coins without a market record", () => {
  const previousItems = runtime.state.initData_characterItems;
  const previousDetails = runtime.state.initData_itemDetailMap;
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/coin",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 250,
    },
  ];
  runtime.state.initData_itemDetailMap = {
    "/items/coin": { categoryHrid: "/item_categories/currency" },
  };
  runtime.api.invalidateAssetValueCache();

  assert.equal(
    runtime.api
      .calculateInventoryCategoryValues()
      .get("/item_categories/currency"),
    250,
  );

  runtime.state.initData_characterItems = previousItems;
  runtime.state.initData_itemDetailMap = previousDetails;
  runtime.api.invalidateAssetValueCache();
});

test("market value sorting ranks every stack descending inside its category", async () => {
  document.body.innerHTML = `<section id="sort-parent"><div class="Inventory_items__newHash">
    <div class="Inventory_category__newHash"><div class="Inventory_itemGrid__newHash">
      <div class="Inventory_label__newHash"><span class="Inventory_categoryButton__newHash">Food</span></div>
      <div id="low" class="Item_itemContainer__newHash"><div class="Item_item__newHash Item_clickable__newHash"><svg aria-label="Low"></svg><span class="Item_count__newHash">2</span></div></div>
      <div id="high" class="Item_itemContainer__newHash"><div class="Item_item__newHash Item_clickable__newHash"><svg aria-label="High"></svg><span class="Item_count__newHash">1</span></div></div>
      <div id="middle" class="Item_itemContainer__newHash"><div class="Item_item__newHash Item_clickable__newHash"><svg aria-label="Middle"></svg><span class="Item_count__newHash">3</span></div></div>
    </div></div>
  </div></section>`;
  const originalGetAssetValue = runtime.api.getAssetValue;
  const originalFetchMarketJSON = runtime.api.fetchMarketJSON;
  runtime.api.getAssetValue = (hrid) =>
    ({ "/items/low": 10.25, "/items/high": 100.5, "/items/middle": 20.1 })[
      hrid
    ] ?? 0;
  runtime.state.itemEnNameToHridMap = {
    Low: "/items/low",
    High: "/items/high",
    Middle: "/items/middle",
  };
  runtime.state.marketApiJson = { marketData: {} };
  runtime.api.fetchMarketJSON = async () => runtime.state.marketApiJson;
  runtime.settings.settingsMap.invSort.isTrue = true;

  await runtime.api.addInvSortButton(
    document.querySelector(".Inventory_items__newHash"),
  );
  document.querySelector("#script_sortByFair_btn").click();

  assert.equal(document.querySelector("#high").style.order, "0");
  assert.equal(document.querySelector("#middle").style.order, "1");
  assert.equal(document.querySelector("#low").style.order, "2");
  assert.match(document.querySelector("#high").textContent, /100\.5/);
  assert.match(document.querySelector("#middle").textContent, /60\.3/);
  assert.match(document.querySelector("#low").textContent, /20\.5/);

  runtime.api.getAssetValue = originalGetAssetValue;
  runtime.api.fetchMarketJSON = originalFetchMarketJSON;
});

test("sorting prices only its selected side and indexes the first matching stack for each level", async (t) => {
  const host = document.createElement("section");
  document.body.append(host);
  const originalItems = runtime.state.initData_characterItems;
  const originalNames = runtime.state.itemEnNameToHridMap;
  const originalMarks = runtime.state.characterItemMarks;
  const sort = runtime.settings.settingsMap.invSort;
  const previous = sort.isTrue;
  t.after(() => {
    host.remove();
    runtime.state.initData_characterItems = originalItems;
    runtime.state.itemEnNameToHridMap = originalNames;
    runtime.state.characterItemMarks = originalMarks;
    sort.isTrue = previous;
  });
  sort.isTrue = true;
  const itemHrid = "/items/test_blade";
  const stack = {
    itemHrid,
    itemLocationHrid: "/item_locations/inventory",
    count: 3,
  };
  runtime.state.initData_characterItems = [
    { ...stack, itemLocationHrid: "/item_locations/main_hand", count: 500 },
    stack,
    { ...stack, count: 400 },
    { ...stack, enhancementLevel: "5", count: 2 },
  ];
  runtime.state.itemEnNameToHridMap = { Blade: itemHrid };
  runtime.state.characterItemMarks = [
    { itemHrid, kind: "lock", minEnhancementLevel: 5, maxEnhancementLevel: 8 },
  ];
  host.innerHTML = `<div class="Inventory_items__test"><div class="Inventory_itemGrid__test">
    <span class="Inventory_categoryButton__test">Equipment</span>
    ${[0, 5, 8].map((level) => `<div class="Item_itemContainer__test"><svg aria-label="Blade"></svg><span class="Item_enhancementLevel__test">+${level}</span><span class="Item_count__test">2</span></div>`).join("")}
    </div></div>`;
  t.mock.method(runtime.api, "fetchMarketJSON", async () => ({
    marketData: {},
  }));
  const fair = t.mock.method(runtime.api, "getAssetValue", (_id, level) =>
    level === 0 ? 20 : 30,
  );
  const ask = t.mock.method(runtime.api, "getAskPrice", () => 9);
  const bid = t.mock.method(runtime.api, "getBidPrice", () => 8);
  await runtime.api.addInvSortButton(host.firstElementChild);
  const controls = host.querySelector("#script_inv_sort_controls");
  const nodes = [...host.querySelectorAll(".Item_itemContainer__test")];
  const prices = () =>
    nodes.map((n) => n.querySelector("#script_stack_price").textContent);
  const calls = () => [fair, ask, bid].map((fn) => fn.mock.callCount());
  controls.mwitoolsSortItemsBy("fair");
  assert.deepEqual(prices(), ["60", "60", "60"]);
  assert.deepEqual(
    nodes.map((n) => n.style.order),
    ["0", "1", "2"],
  );
  assert.deepEqual(calls(), [3, 0, 0]);
  stack.count = 4;
  controls.mwitoolsSortItemsBy("ask");
  assert.deepEqual(prices(), ["36", "18", "18"]);
  assert.deepEqual(calls(), [3, 3, 0]);
  runtime.state.characterItemMarks.push({
    itemHrid,
    kind: "favorite",
    minEnhancementLevel: 8,
    maxEnhancementLevel: 8,
  });
  controls.mwitoolsSortItemsBy("bid");
  assert.deepEqual(
    nodes.map((n) => n.style.order),
    ["1", "2", "0"],
  );
  assert.deepEqual(prices(), ["32", "16", "16"]);
  assert.deepEqual(calls(), [3, 3, 3]);
  runtime.state.characterItemMarks[0].minEnhancementLevel = 8;
  controls.mwitoolsSortItemsBy("none");
  assert.deepEqual(prices(), ["", "", ""]);
  assert.deepEqual(
    nodes.map((n) => n.dataset.mwitoolsLocked),
    ["false", "false", "true"],
  );
  assert.deepEqual(
    nodes.map((n) => n.style.order),
    ["0", "0", "0"],
  );
  assert.deepEqual(calls(), [3, 3, 3]);
});

test("equipment sorting uses enhancement, stack size, and derived badge values", async () => {
  document.body.innerHTML = `<section><div class="Inventory_items__gear">
    <div><div class="Inventory_itemGrid__gear">
      <div class="Inventory_label__gear"><span class="Inventory_categoryButton__gear">Equipment</span></div>
      <div id="plain-gear" class="Item_itemContainer__gear"><div class="Item_item__gear"><svg aria-label="Plain Gear"></svg><span class="Item_count__gear">2</span></div></div>
      <div id="enhanced-gear" class="Item_itemContainer__gear"><div class="Item_item__gear"><svg aria-label="Enhanced Gear"></svg><span class="Item_enhancementLevel__gear">+7</span></div></div>
      <div id="derived-gear" class="Item_itemContainer__gear"><div class="Item_item__gear"><svg aria-label="Derived Gear"></svg></div></div>
    </div></div>
  </div></section>`;
  const originalAsset = runtime.api.getAssetValue;
  const originalFetch = runtime.api.fetchMarketJSON;
  runtime.state.itemEnNameToHridMap = {
    "Plain Gear": "/items/plain-gear",
    "Enhanced Gear": "/items/enhanced-gear",
    "Derived Gear": "/items/derived-gear",
  };
  runtime.api.getAssetValue = (hrid, level) =>
    hrid === "/items/plain-gear"
      ? 60
      : hrid === "/items/enhanced-gear" && level === 7
        ? 150
        : hrid === "/items/derived-gear"
          ? 140
          : 0;
  runtime.api.fetchMarketJSON = async () => ({ marketData: {} });
  runtime.settings.settingsMap.invSort.isTrue = true;

  await runtime.api.addInvSortButton(
    document.querySelector(".Inventory_items__gear"),
  );
  document.querySelector("#script_sortByFair_btn").click();

  assert.equal(document.querySelector("#enhanced-gear").style.order, "0");
  assert.equal(document.querySelector("#derived-gear").style.order, "1");
  assert.equal(document.querySelector("#plain-gear").style.order, "2");
  assert.match(document.querySelector("#enhanced-gear").textContent, /150/);
  assert.match(document.querySelector("#derived-gear").textContent, /140/);
  assert.match(document.querySelector("#plain-gear").textContent, /120/);

  runtime.api.getAssetValue = originalAsset;
  runtime.api.fetchMarketJSON = originalFetch;
});

test("all nine game languages leave inventory summary visibility to the native panel", async () => {
  const { registerGameLocaleResources } =
    await import("../src/core/game-localization.js");
  runtime.settings.settingsMap.invWorth.isTrue = true;

  const inventoryLabels = {
    en: "Inventory",
    es: "Inventario",
    fr: "Inventaire",
    pt: "Inventário",
    zh: "库存",
    "zh-TW": "庫存",
    ja: "インベントリ",
    ko: "인벤토리",
    ru: "Инвентарь",
  };

  for (const [locale, inventoryLabel] of Object.entries(inventoryLabels)) {
    if (locale !== "en" && locale !== "zh") {
      registerGameLocaleResources(locale, {
        characterManagement: { inventory: inventoryLabel },
        itemNames: { "/items/milk": `milk-${locale}` },
        actionNames: { "/actions/milking/cow": `cow-${locale}` },
        monsterNames: { "/monsters/rat": `rat-${locale}` },
        abilityNames: { "/abilities/strike": `strike-${locale}` },
      });
    }
    localStorage.setItem("i18nextLng", locale);
    document.body.innerHTML = `
      <section id="character-management">
        <nav role="tablist">
          <button id="inventory-tab" role="tab" aria-selected="true">${inventoryLabel}</button>
          <button id="equipment-tab" role="tab" aria-selected="false">equipment-${locale}</button>
        </nav>
        <div class="TabsComponent_tabPanelsContainer__test">
          <div class="TabPanel_tabPanel__test">
            <div class="Inventory_items__${locale}"></div>
          </div>
        </div>
      </section>`;

    await runtime.api.calculateNetworth({ force: true });
    await Promise.resolve();
    let summary = document.querySelector("#script_inventory_summary");
    assert.ok(summary, locale);
    assert.notEqual(summary.style.display, "none", locale);
    assert.match(summary.textContent, /战斗分/, locale);
    assert.match(summary.textContent, /战斗着装评分/, locale);
    assert.match(summary.textContent, /生活着装评分/, locale);
    assert.match(summary.textContent, /总资产/, locale);

    document
      .querySelector("#inventory-tab")
      .setAttribute("aria-selected", "false");
    document
      .querySelector("#equipment-tab")
      .setAttribute("aria-selected", "true");
    document
      .querySelector(".TabPanel_tabPanel__test")
      .classList.add("TabPanel_hidden__test");
    await runtime.api.calculateNetworth({ force: true });
    summary = document.querySelector("#script_inventory_summary");
    assert.equal(summary.style.display, "", locale);
    assert.ok(
      summary.closest('[class*="TabPanel_hidden"]'),
      `${locale} native panel`,
    );

    document
      .querySelector("#equipment-tab")
      .setAttribute("aria-selected", "false");
    document
      .querySelector("#inventory-tab")
      .setAttribute("aria-selected", "true");
    document
      .querySelector(".TabPanel_tabPanel__test")
      .classList.remove("TabPanel_hidden__test");
    await runtime.api.calculateNetworth({ force: true });
    summary = document.querySelector("#script_inventory_summary");
    assert.notEqual(summary.style.display, "none", locale);
  }
  localStorage.setItem("i18nextLng", "zh-CN");
});

test("native favorite and lock ranges apply only to matching enhancement levels", async () => {
  const { hasInventoryMark } = await import("../src/features/inventory.js");
  runtime.state.characterItemMarks = [
    {
      itemHrid: "/items/gear",
      kind: "favorite",
      minEnhancementLevel: 5,
      maxEnhancementLevel: 5,
    },
    {
      itemHrid: "/items/gear",
      kind: "lock",
      minEnhancementLevel: 0,
      maxEnhancementLevel: 1000,
    },
  ];
  assert.equal(hasInventoryMark("/items/gear", 5, "favorite"), true);
  assert.equal(hasInventoryMark("/items/gear", 4, "favorite"), false);
  assert.equal(hasInventoryMark("/items/gear", 12, "lock"), true);
  assert.equal(hasInventoryMark("/items/other", 12, "lock"), false);
  runtime.state.characterItemMarks = [];
});

test("category tabs and favorites honor asset inclusion settings with and without a frozen snapshot", async () => {
  const stateKeys = [
    "currentCharacterId",
    "initData_characterItems",
    "initData_itemDetailMap",
    "itemEnNameToHridMap",
  ];
  const savedState = Object.fromEntries(
    stateKeys.map((key) => [key, runtime.state[key]]),
  );
  const settingIds = [
    "includeCowbellsInAssets",
    "includeTaskTokensInAssets",
    "includeGuildDungeonTokensInAssets",
  ];
  const savedSettings = settingIds.map((id) => runtime.settings.get(id));
  const originalAsset = runtime.api.getAssetValue;
  const originalRefresh = runtime.api.refreshAssetSnapshot;
  const originalHtml = document.body.innerHTML;
  document.body.innerHTML = '<section id="inventory-parent"></section>';
  const parent = document.querySelector("#inventory-parent");
  const names = [
    "Coin",
    "Cowbell",
    "Task Token",
    "Guild Token",
    "Pirate Token",
  ];
  const hrids = [
    "coin",
    "cowbell",
    "task_token",
    "guild_token",
    "pirate_token",
  ].map((id) => `/items/${id}`);
  const render = (visibleNames) => {
    parent.innerHTML = `<div class="Inventory_items__test"><div><div class="Inventory_itemGrid__test">
      <button class="Inventory_categoryButton__test">货币</button>
      ${visibleNames.map((name) => `<div class="Item_itemContainer__test"><svg aria-label="${name}"></svg></div>`).join("")}
    </div></div></div>`;
    return parent.querySelector('[class*="Inventory_items"]');
  };
  const assertTotal = (total) =>
    assert.equal(
      parent.querySelector(".mwi-inventory-category-value").title,
      `分类价值: ${total}`,
    );
  try {
    runtime.state.initData_characterItems = hrids.map((itemHrid, index) => ({
      itemHrid,
      count: index + 1,
      enhancementLevel: 0,
      itemLocationHrid: "/item_locations/inventory",
    }));
    runtime.state.initData_itemDetailMap = Object.fromEntries(
      hrids.map((id) => [id, { categoryHrid: "/item_categories/currency" }]),
    );
    runtime.state.itemEnNameToHridMap = Object.fromEntries(
      names.map((name, index) => [name, hrids[index]]),
    );
    runtime.api.getAssetValue = () => 10;
    let refreshCount = 0;
    runtime.api.refreshAssetSnapshot = async () => {
      refreshCount++;
      return originalRefresh();
    };
    for (let mask = 0; mask < 8; mask++) {
      runtime.state.currentCharacterId = `category-inclusion-${mask}`;
      for (const [index, id] of settingIds.entries()) {
        await runtime.settings.set(id, Boolean(mask & (1 << index)), {
          persist: false,
        });
      }
      const expected =
        10 + (mask & 1 ? 20 : 0) + (mask & 2 ? 30 : 0) + (mask & 4 ? 90 : 0);
      // The initial visible grid can render before the snapshot is available.
      runtime.api.addInventoryCategoryValues(render(names));
      assertTotal(expected);
      render([]); // All tab with a collapsed currency category.
      await runtime.api.calculateNetworth();
      assertTotal(expected);
      render(names); // Single category tab rebuilds the grid.
      await runtime.api.calculateNetworth();
      assertTotal(expected);
      render(["Cowbell", "Guild Token"]); // Favorites/search show only matching stacks.
      await runtime.api.calculateNetworth();
      assertTotal((mask & 1 ? 20 : 0) + (mask & 4 ? 40 : 0));
      assert.equal(
        refreshCount,
        mask + 1,
        "tab switches must reuse the asset snapshot",
      );
    }
  } finally {
    Object.assign(runtime.state, savedState);
    runtime.api.getAssetValue = originalAsset;
    runtime.api.refreshAssetSnapshot = originalRefresh;
    document.body.innerHTML = originalHtml;
    for (const [index, id] of settingIds.entries()) {
      await runtime.settings.set(id, savedSettings[index], { persist: false });
    }
  }
});
