import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM(
  '<!doctype html><html><head></head><body><div id="anchor">Chest</div></body></html>',
  { url: "https://www.milkywayidle.com/" },
);
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.location = dom.window.location;
globalThis.window = dom.window;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.requestAnimationFrame = (callback) => {
  callback();
  return 1;
};
globalThis.innerWidth = 1_200;
globalThis.innerHeight = 800;
globalThis.GM_addStyle = (css) => {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  return style;
};
localStorage.setItem("i18nextLng", "zh-CN");

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/game-data.js");
await import("../src/core/state.js");
await import("../src/core/market.js");
await import("../src/core/action-projection.js");
await import("../src/core/asset-values.js");
await import("../src/features/settings-and-notifications.js");
await import("../src/features/production-profit-panel.js");
const { resolveGatheringActionFromElement } =
  await import("../src/features/item-tooltips.js");

test("combat tooltips cannot inherit a gathering action from React ancestors", () => {
  const actionMap = runtime.state.initData_actionDetailMap;
  const gatheringHrid = "/actions/milking/test_cow";
  runtime.state.initData_actionDetailMap = {
    [gatheringHrid]: { hrid: gatheringHrid, type: "/action_types/milking" },
  };
  try {
    const tooltip = document.createElement("div");
    tooltip.className = "MuiTooltip-popper";
    tooltip.dataset.actionHrid = "/actions/combat/rat";
    tooltip.__reactFiber$test = {
      memoizedProps: { selectedAction: { actionHrid: gatheringHrid } },
      return: {
        memoizedState: { selectedAction: { actionHrid: gatheringHrid } },
      },
    };
    assert.equal(resolveGatheringActionFromElement(tooltip), "");
    delete tooltip.dataset.actionHrid;
    assert.equal(resolveGatheringActionFromElement(tooltip), "");
    tooltip.__reactFiber$test.memoizedProps = { actionHrid: gatheringHrid };
    assert.equal(resolveGatheringActionFromElement(tooltip), gatheringHrid);
  } finally {
    runtime.state.initData_actionDetailMap = actionMap;
  }
});

const ITEM = {
  chest: "/items/test_dungeon_chest",
  unkeyed: "/items/unkeyed_chest",
  key: "/items/test_key",
  fragment: "/items/test_key_fragment",
  chimera: "/items/chimerical_token",
  task: "/items/task_token",
  labyrinth: "/items/labyrinth_token",
  rich: "/items/rich_reward",
  cheap: "/items/cheap_reward",
  shared: "/items/shared_reward",
  outside: "/items/outside_reward",
  junk: "/items/junk",
  inner: "/items/inner_chest",
  outer: "/items/outer_chest",
  loop: "/items/loop_chest",
  gift: "/items/self_gift",
  treasure: "/items/large_treasure_chest",
  treasureOuter: "/items/treasure_outer_chest",
  cowbell: "/items/cowbell",
  cowbellBag: "/items/bag_of_10_cowbells",
  cowbellBagChest: "/items/cowbell_bag_chest",
  artisanTea: "/items/artisan_tea",
  guzzlingPouch: "/items/guzzling_pouch",
  sealChest: "/items/purdoras_test_box",
  seal: "/items/seal_of_test_buff",
  coin: "/items/coin",
};

runtime.state.initData_itemDetailMap = Object.fromEntries(
  Object.entries(ITEM).map(([name, itemHrid]) => [
    itemHrid,
    { hrid: itemHrid, name: name.replaceAll("_", " ") },
  ]),
);
runtime.state.initData_itemDetailMap[ITEM.chest].openKeyItemHrid = ITEM.key;
runtime.state.initData_itemDetailMap[ITEM.seal].scrollDetail = {
  personalBuffTypeHrid: "/personal_buff_types/test",
};
runtime.state.initData_itemDetailMap[ITEM.artisanTea].consumableDetail = {
  buffs: [{ typeHrid: "/buff_types/artisan", flatBoost: 0.1 }],
};
runtime.state.initData_itemDetailMap[ITEM.guzzlingPouch].equipmentDetail = {
  noncombatStats: { drinkConcentration: 0.5 },
  noncombatEnhancementBonuses: { drinkConcentration: 0.5 },
};
runtime.state.initData_openableLootDropMap = {
  [ITEM.chest]: [
    { itemHrid: ITEM.chimera, dropRate: 1, count: 10 },
    { itemHrid: ITEM.task, dropRate: 1, count: 5 },
    { itemHrid: ITEM.labyrinth, dropRate: 1, count: 2 },
    { itemHrid: ITEM.rich, dropRate: 0.1, count: 1 },
    { itemHrid: ITEM.cheap, dropRate: 0.2, count: 1 },
    { itemHrid: ITEM.shared, dropRate: 0.05, count: 1 },
    { itemHrid: ITEM.junk, dropRate: 0.5, count: 1 },
  ],
  [ITEM.unkeyed]: [{ itemHrid: ITEM.coin, dropRate: 1, count: 10 }],
  [ITEM.inner]: [{ itemHrid: ITEM.coin, dropRate: 1, count: 100 }],
  [ITEM.outer]: [{ itemHrid: ITEM.inner, dropRate: 0.5, count: 1 }],
  [ITEM.loop]: [
    { itemHrid: ITEM.loop, dropRate: 1, count: 1 },
    { itemHrid: ITEM.coin, dropRate: 1, count: 10 },
  ],
  [ITEM.gift]: [
    { itemHrid: ITEM.gift, dropRate: 0.2, count: 1 },
    { itemHrid: ITEM.coin, dropRate: 1, count: 10 },
  ],
  [ITEM.treasure]: [
    { itemHrid: ITEM.coin, dropRate: 1, count: 100 },
    { itemHrid: ITEM.cowbell, dropRate: 1, count: 10 },
  ],
  [ITEM.treasureOuter]: [
    {
      itemHrid: ITEM.treasure,
      dropRate: 0.3,
      minCount: 1,
      maxCount: 5,
    },
  ],
  [ITEM.sealChest]: [
    { itemHrid: ITEM.seal, dropRate: 0.5, minCount: 1, maxCount: 3 },
  ],
  [ITEM.cowbellBagChest]: [
    { itemHrid: ITEM.cowbellBag, dropRate: 1, count: 1 },
  ],
};
runtime.state.initData_actionDetailMap = {
  key_recipe: {
    hrid: "key_recipe",
    type: "/action_types/crafting",
    baseTimeCost: 10_000_000_000,
    outputItems: [{ itemHrid: ITEM.key, count: 2 }],
    inputItems: [
      { itemHrid: ITEM.fragment, count: 5 },
      { itemHrid: ITEM.coin, count: 100 },
    ],
  },
};
runtime.state.initData_characterSkills = [];
runtime.state.initData_characterItems = [];
runtime.state.initData_actionTypeDrinkSlotsMap = {
  "/action_types/crafting": [],
};
runtime.state.currentEquipmentMap = {};
runtime.state.actionTypeBuffSources = {};
runtime.state.initData_shopItemDetailMap = {
  rich: {
    itemHrid: ITEM.rich,
    cost: { itemHrid: ITEM.chimera, count: 4 },
  },
  cheap: {
    itemHrid: ITEM.cheap,
    costs: [{ itemHrid: ITEM.chimera, count: 1 }],
  },
  outside: {
    itemHrid: ITEM.outside,
    cost: { itemHrid: ITEM.chimera, count: 1 },
  },
};
runtime.state.initData_taskShopItemDetailMap = {
  shared: {
    itemHrid: ITEM.shared,
    cost: { itemHrid: ITEM.task, count: 2 },
  },
};
runtime.state.initData_labyrinthShopItemDetailMap = {
  shared: {
    itemHrid: ITEM.shared,
    cost: { itemHrid: ITEM.labyrinth, count: 5 },
  },
};

const askPrices = new Map([
  [ITEM.key, 300],
  [ITEM.fragment, 20],
  [ITEM.rich, 2_000],
  [ITEM.cheap, 450],
  [ITEM.shared, 900],
  [ITEM.outside, 20_000],
  [ITEM.inner, 1],
  [ITEM.cowbellBag, 1_000],
  [ITEM.artisanTea, 120],
]);
const bidPrices = new Map([
  [ITEM.key, 240],
  [ITEM.fragment, 10],
  [ITEM.rich, 1_000],
  [ITEM.cheap, 400],
  [ITEM.shared, 600],
  [ITEM.outside, 10_000],
  [ITEM.inner, 1],
  [ITEM.cowbellBag, 1_000],
  [ITEM.artisanTea, 60],
]);
runtime.api.getAskPrice = (itemHrid) => askPrices.get(itemHrid) ?? 0;
runtime.api.getBidPrice = (itemHrid) => bidPrices.get(itemHrid) ?? 0;
runtime.api.getMarketTaxRate = (itemHrid) =>
  [ITEM.rich, ITEM.cheap, ITEM.shared, ITEM.outside].includes(itemHrid)
    ? 0.1
    : 0;
runtime.api.getNetSellPrice = (itemHrid) =>
  (bidPrices.get(itemHrid) ?? 0) * (1 - runtime.api.getMarketTaxRate(itemHrid));
runtime.api.getNetSellPriceAtAsk = (itemHrid) =>
  (askPrices.get(itemHrid) ?? 0) * (1 - runtime.api.getMarketTaxRate(itemHrid));
runtime.api.getAssetAskPrice = (...args) => runtime.api.getAskPrice(...args);
runtime.api.getAssetBidPrice = (...args) => runtime.api.getBidPrice(...args);
runtime.api.getAssetFairValue = (itemHrid) => {
  const ask = runtime.api.getAskPrice(itemHrid);
  const bid = runtime.api.getBidPrice(itemHrid);
  return ask && bid ? (ask + bid) / 2 : ask || bid || 0;
};
runtime.api.getAssetNetSellPrice = (...args) =>
  runtime.api.getNetSellPrice(...args);
runtime.api.getAssetNetSellPriceAtAsk = (...args) =>
  runtime.api.getNetSellPriceAtAsk(...args);

function setLootSettings({
  sellAtAsk,
  buyAtAsk,
  fromFragments,
  ignoreCowbells = false,
}) {
  runtime.settings.settingsMap.lootSellAtAsk.isTrue = Boolean(sellAtAsk);
  runtime.settings.settingsMap.lootBuyAtAsk.isTrue = Boolean(buyAtAsk);
  runtime.settings.settingsMap.lootKeyFromFragments.isTrue =
    Boolean(fromFragments);
  runtime.settings.settingsMap.lootIgnoreCowbells.isTrue =
    Boolean(ignoreCowbells);
}

function ensureAnchor() {
  let anchor = document.querySelector("#anchor");
  if (!anchor) {
    anchor = document.createElement("div");
    anchor.id = "anchor";
    document.body.append(anchor);
  }
  return anchor;
}

test("loot projection weights drops and includes best token redemptions", () => {
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: false,
  });
  const chest = runtime.api.projectLootChest(ITEM.chest);
  assert.ok(chest);
  assert.equal(chest.redemptions.length, 3);
  const chimera = chest.redemptions.find(
    (route) => route.tokenItemHrid === ITEM.chimera,
  );
  assert.equal(chimera.rewardItemHrid, ITEM.cheap);
  assert.equal(chimera.valuePerToken, 360);
  const tokenDrop = chest.drops.find((drop) => drop.itemHrid === ITEM.chimera);
  assert.equal(tokenDrop.valueSource, "redemption");
  assert.equal(tokenDrop.unitValue, 360);
  const shared = chest.drops.find((drop) => drop.itemHrid === ITEM.shared);
  assert.equal(shared.redemptions.length, 2);
  assert.equal(chest.grossValue, 5_355);
  assert.equal(chest.keyCost, 300);
  assert.equal(chest.netValue, 5_055);
  assert.deepEqual(chest.missing, [ITEM.junk]);
});

test("only the normal dungeon chest subtracts the entry key", () => {
  const dungeonChestHrids = [
    "/items/chimerical_chest",
    "/items/chimerical_refinement_chest",
  ];
  const entryKeyItemHrid = "/items/chimerical_entry_key";
  runtime.state.initData_itemDetailMap[entryKeyItemHrid] = {
    hrid: entryKeyItemHrid,
  };
  for (const chestHrid of dungeonChestHrids) {
    runtime.state.initData_itemDetailMap[chestHrid] = {
      hrid: chestHrid,
      openKeyItemHrid: ITEM.key,
    };
    runtime.state.initData_openableLootDropMap[chestHrid] = [
      { itemHrid: ITEM.coin, dropRate: 1, count: 1_000 },
    ];
  }
  askPrices.set(entryKeyItemHrid, 50);
  bidPrices.set(entryKeyItemHrid, 40);
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: false,
  });

  for (const chestHrid of dungeonChestHrids) {
    const refined = chestHrid.endsWith("_refinement_chest");
    const chest = runtime.api.projectLootChest(chestHrid);
    assert.equal(chest.entryKeyItemHrid, refined ? null : entryKeyItemHrid);
    assert.equal(chest.chestKeyCost, 300);
    assert.equal(chest.entryKeyCost, refined ? 0 : 50);
    assert.equal(chest.keyCost, refined ? 300 : 350);
    assert.equal(chest.netValue, refined ? 700 : 650);
    assert.equal(chest.complete, true);
  }

  const panel = runtime.api.showLootChestPanel(
    ensureAnchor(),
    dungeonChestHrids[0],
  );
  assert.match(panel.textContent, /开箱钥匙/);
  assert.match(panel.textContent, /门票钥匙/);
  runtime.api.hideProductionProfitPanel();

  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: false,
    fromFragments: false,
  });
  const bid = runtime.api.projectLootChest(dungeonChestHrids[0]);
  assert.equal(bid.chestKeyCost, 240);
  assert.equal(bid.entryKeyCost, 40);
  assert.equal(bid.keyCost, 280);
  assert.equal(bid.netValue, 720);

  askPrices.delete(entryKeyItemHrid);
  bidPrices.delete(entryKeyItemHrid);
  delete runtime.state.initData_itemDetailMap[entryKeyItemHrid];
  for (const chestHrid of dungeonChestHrids) {
    delete runtime.state.initData_itemDetailMap[chestHrid];
    delete runtime.state.initData_openableLootDropMap[chestHrid];
  }
});

test("sell-side changes can select a different best redemption", () => {
  setLootSettings({
    sellAtAsk: true,
    buyAtAsk: true,
    fromFragments: false,
  });
  const chest = runtime.api.projectLootChest(ITEM.chest);
  const chimera = chest.redemptions.find(
    (route) => route.tokenItemHrid === ITEM.chimera,
  );
  assert.equal(chimera.rewardItemHrid, ITEM.rich);
  assert.equal(chimera.valuePerToken, 450);
  assert.equal(chest.grossValue, 7_150.5);
  assert.equal(
    chest.drops.find((drop) => drop.itemHrid === ITEM.rich).redemptions.length,
    1,
  );
  assert.equal(
    chest.drops.find((drop) => drop.itemHrid === ITEM.outside),
    undefined,
  );
});

test("fragment crafting uses the actual recipe and never falls back silently", () => {
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: true,
  });
  const crafted = runtime.api.projectLootChest(ITEM.chest);
  assert.equal(crafted.keySource, "fragments");
  assert.equal(crafted.keyCost, 100);
  assert.equal(crafted.keyComplete, true);

  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: false,
    fromFragments: true,
  });
  const craftedAtBid = runtime.api.projectLootChest(ITEM.chest);
  assert.equal(craftedAtBid.keyCost, 75);
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: true,
  });

  askPrices.delete(ITEM.fragment);
  const missing = runtime.api.projectLootChest(ITEM.chest);
  assert.equal(missing.keyComplete, false);
  assert.equal(missing.netValue, null);
  assert.ok(missing.missing.includes(ITEM.fragment));
  askPrices.set(ITEM.fragment, 20);
});

test("fragment crafting includes Artisan reduction, concentration, and drink cost", () => {
  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [{ itemHrid: ITEM.artisanTea }],
  };
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: true,
  });

  const artisan = runtime.api.projectLootChest(ITEM.chest);
  assert.equal(artisan.keyCost, 92);
  assert.equal(artisan.keyComplete, true);

  runtime.state.currentEquipmentMap = {
    back: { itemHrid: ITEM.guzzlingPouch, enhancementLevel: 0 },
  };
  const concentrated = runtime.api.projectLootChest(ITEM.chest);
  assert.equal(concentrated.keyCost, 88);

  runtime.state.currentEquipmentMap.back.enhancementLevel = 5;
  const enhancedConcentrated = runtime.api.projectLootChest(ITEM.chest);
  assert.ok(Math.abs(enhancedConcentrated.keyCost - 87.52) < 1e-12);

  runtime.state.currentEquipmentMap.back.enhancementLevel = 0;

  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: false,
    fromFragments: true,
  });
  const concentratedAtBid = runtime.api.projectLootChest(ITEM.chest);
  assert.equal(concentratedAtBid.keyCost, 65.25);

  runtime.state.initData_actionTypeDrinkSlotsMap = null;
  const waiting = runtime.api.projectLootChest(ITEM.chest);
  assert.equal(waiting.keyComplete, false);
  assert.equal(waiting.netValue, null);
  assert.ok(waiting.missing.includes(ITEM.key));

  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [],
  };
  runtime.state.currentEquipmentMap = {};
});

test("nested chests recurse while self-references terminate", () => {
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: false,
  });
  const outer = runtime.api.projectLootChest(ITEM.outer);
  assert.equal(outer.grossValue, 50);
  assert.equal(outer.netValue, 50);
  assert.equal(outer.drops[0].nested, true);

  const loop = runtime.api.projectLootChest(ITEM.loop);
  assert.equal(loop.grossValue, 10);
  assert.equal(loop.complete, false);
  assert.ok(loop.missing.includes(ITEM.loop));

  const gift = runtime.api.projectLootChest(ITEM.gift);
  assert.equal(gift.grossValue, 12.5);
  assert.equal(gift.netValue, 12.5);
  assert.equal(gift.complete, true);
  const repeatedGift = gift.drops.find((drop) => drop.itemHrid === ITEM.gift);
  assert.equal(repeatedGift.nested, true);
  assert.equal(repeatedGift.unitValue, 12.5);
});

test("nested treasure chests include derived values for every inner loot item", () => {
  setLootSettings({
    sellAtAsk: true,
    buyAtAsk: true,
    fromFragments: false,
  });
  runtime.api.invalidateAssetValueCache();

  const treasure = runtime.api.projectLootChest(ITEM.treasure);
  const cowbell = treasure.drops.find((drop) => drop.itemHrid === ITEM.cowbell);
  assert.equal(cowbell.valueSource, "derived");
  assert.equal(cowbell.unitValue, 100);
  assert.equal(cowbell.value, 1_000);
  assert.equal(treasure.netValue, 1_100);
  assert.equal(treasure.complete, true);

  const outer = runtime.api.projectLootChest(ITEM.treasureOuter);
  const nestedTreasure = outer.drops[0];
  assert.ok(Math.abs(nestedTreasure.expectedCount - 0.9) < 1e-10);
  assert.equal(nestedTreasure.priced, true);
  assert.equal(nestedTreasure.nested, true);
  assert.equal(nestedTreasure.unitValue, 1_100);
  assert.ok(Math.abs(nestedTreasure.value - 990) < 1e-10);
  assert.equal(outer.complete, true);
});

test("Cowbell exclusion values direct, bag, and nested drops at zero", () => {
  setLootSettings({
    sellAtAsk: true,
    buyAtAsk: true,
    fromFragments: false,
    ignoreCowbells: true,
  });
  runtime.api.invalidateAssetValueCache();

  const treasure = runtime.api.projectLootChest(ITEM.treasure);
  const cowbell = treasure.drops.find((drop) => drop.itemHrid === ITEM.cowbell);
  assert.equal(cowbell.valueSource, "excluded");
  assert.equal(cowbell.unitValue, 0);
  assert.equal(cowbell.priced, true);
  assert.equal(treasure.netValue, 100);
  assert.equal(treasure.complete, true);

  const bagChest = runtime.api.projectLootChest(ITEM.cowbellBagChest);
  assert.equal(bagChest.drops[0].valueSource, "excluded");
  assert.equal(bagChest.netValue, 0);
  assert.equal(bagChest.complete, true);

  const outer = runtime.api.projectLootChest(ITEM.treasureOuter);
  assert.equal(outer.drops[0].nested, true);
  assert.equal(outer.drops[0].unitValue, 100);
  assert.ok(Math.abs(outer.netValue - 90) < 1e-10);
});

test("personal buff seals are retained as zero-value priced drops", () => {
  const box = runtime.api.projectLootChest(ITEM.sealChest);
  const seal = box.drops[0];

  assert.equal(seal.expectedCount, 1);
  assert.equal(seal.unitValue, 0);
  assert.equal(seal.value, 0);
  assert.equal(seal.valueSource, "zero");
  assert.equal(seal.priced, true);
  assert.equal(box.netValue, 0);
  assert.equal(box.complete, true);
  assert.deepEqual(box.missing, []);
});

test("hover is read-only and pinned panels expose synchronized switches", async () => {
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: false,
  });
  const anchor = ensureAnchor();
  const hover = runtime.api.showLootChestPanel(anchor, ITEM.chest);
  assert.ok(hover);
  assert.match(
    document.getElementById("mwitools-production-profit-panel-style")
      .textContent,
    /--mwi-hover-font-scale/,
  );
  assert.equal(hover.querySelectorAll(".mwi-loot-switch").length, 0);
  assert.equal(hover.querySelectorAll(".mwi-loot-best-badge").length, 2);

  assert.equal(runtime.api.pinActiveLootChestPanel(), true);
  let panel = document.querySelector("#mwitools-production-profit-panel");
  assert.ok(panel.classList.contains("mwi-profit-pinned"));
  assert.equal(panel.querySelectorAll(".mwi-loot-switch").length, 4);
  assert.ok(panel.querySelector(".mwi-loot-controls.has-key"));
  assert.equal(panel.parentElement, document.body);

  const sellToggle = panel.querySelector(
    'input[data-mwi-loot-setting="lootSellAtAsk"]',
  );
  sellToggle.checked = true;
  sellToggle.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  await Promise.resolve();
  panel = document.querySelector("#mwitools-production-profit-panel");
  assert.equal(runtime.settings.settingsMap.lootSellAtAsk.isTrue, true);
  assert.ok(
    panel
      .querySelector(`[data-item-hrid="${ITEM.rich}"]`)
      .classList.contains("best-redemption"),
  );

  anchor.remove();
  assert.ok(document.querySelector("#mwitools-production-profit-panel"));
  panel
    .querySelector("[data-mwi-loot-close]")
    .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  assert.equal(
    document.querySelector("#mwitools-production-profit-panel"),
    null,
  );
});

test("pinned panels close on outside clicks and when the main setting is disabled", async () => {
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: false,
  });
  runtime.api.showLootChestPanel(ensureAnchor(), ITEM.chest, { pinned: true });
  await new Promise((resolve) => setTimeout(resolve, 0));
  document.body.dispatchEvent(
    new dom.window.MouseEvent("mousedown", { bubbles: true }),
  );
  assert.equal(
    document.querySelector("#mwitools-production-profit-panel"),
    null,
  );

  runtime.api.showLootChestPanel(ensureAnchor(), ITEM.chest, { pinned: true });
  await runtime.settings.set("lootChestEstimate", false);
  assert.equal(
    document.querySelector("#mwitools-production-profit-panel"),
    null,
  );
  await runtime.settings.set("lootChestEstimate", true);
});

test("sticky loot panels survive their anchor and ignore inside touches", async () => {
  const anchor = ensureAnchor();
  const panel = runtime.api.showLootChestPanel(anchor, ITEM.chest, {
    sticky: true,
  });
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(panel.parentElement, document.body);
  anchor.remove();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(document.querySelector("#mwitools-production-profit-panel"));

  panel.dispatchEvent(
    new dom.window.MouseEvent("pointerdown", { bubbles: true }),
  );
  assert.ok(document.querySelector("#mwitools-production-profit-panel"));
  document.body.dispatchEvent(
    new dom.window.MouseEvent("pointerdown", { bubbles: true }),
  );
  assert.equal(
    document.querySelector("#mwitools-production-profit-panel"),
    null,
  );
});

test("unkeyed pinned panels hide irrelevant key switches", () => {
  setLootSettings({
    sellAtAsk: false,
    buyAtAsk: true,
    fromFragments: false,
  });
  const panel = runtime.api.showLootChestPanel(ensureAnchor(), ITEM.unkeyed, {
    pinned: true,
  });
  assert.equal(panel.querySelectorAll(".mwi-loot-switch").length, 2);
  assert.match(panel.textContent, /无需钥匙/);
  runtime.api.hideProductionProfitPanel();
});

test("openable item tooltips route to the loot panel", async () => {
  runtime.api.hideProductionProfitPanel();
  localStorage.setItem("i18nextLng", "en");
  runtime.config.isZH = false;
  runtime.state.itemEnNameToHridMap["test dungeon chest"] = ITEM.chest;
  runtime.api.getOriTextFromElement = (element) => element?.textContent ?? "";
  runtime.settings.settingsMap.itemTooltip_prices.isTrue = false;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = true;
  runtime.settings.settingsMap.lootChestEstimate.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profitRequireKey.isTrue = false;

  const tooltip = document.createElement("div");
  tooltip.className = "MuiTooltip-popper";
  tooltip.style.transform = "translate3d(0px, 0px, 0px)";
  tooltip.innerHTML =
    '<div class="ItemTooltipText_name__2JAHA"><span>test dungeon chest</span></div><div class="separator"></div>';
  document.body.append(tooltip);
  await runtime.api.handleTooltipItem(tooltip);
  const panel = document.querySelector("#mwitools-production-profit-panel");
  assert.ok(panel);
  assert.equal(panel.previousElementSibling, tooltip);
  assert.match(panel.textContent, /Opening estimate/);

  runtime.api.hideProductionProfitPanel();
  tooltip.remove();
  localStorage.setItem("i18nextLng", "zh-CN");
  runtime.config.isZH = true;
  runtime.settings.settingsMap.itemTooltip_prices.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profitRequireKey.isTrue = true;
});

test("loot chest estimates share the configured key and work without production profit", async () => {
  runtime.api.hideProductionProfitPanel();
  runtime.config.isZH = false;
  runtime.state.itemEnNameToHridMap["test dungeon chest"] = ITEM.chest;
  runtime.api.getOriTextFromElement = (element) => element?.textContent ?? "";
  runtime.settings.settingsMap.itemTooltip_prices.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = false;
  runtime.settings.settingsMap.lootChestEstimate.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profitRequireKey.isTrue = true;
  runtime.api.setTooltipProfitShortcut?.({ code: "Control", display: "Ctrl" });
  await runtime.features.enable("itemTooltip_prices");
  runtime.settings.settingsMap.itemTooltip_prices.isTrue = false;

  const makeTooltip = () => {
    const tooltip = document.createElement("div");
    tooltip.className = "MuiTooltip-popper";
    tooltip.style.transform = "translate3d(0px, 0px, 0px)";
    tooltip.innerHTML =
      '<div class="ItemTooltipText_name__2JAHA"><span>test dungeon chest</span></div><div class="separator"></div>';
    document.body.append(tooltip);
    return tooltip;
  };
  const key = (type) =>
    window.dispatchEvent(
      new dom.window.KeyboardEvent(type, {
        key: "Control",
        code: "ControlLeft",
        bubbles: true,
      }),
    );

  let tooltip = makeTooltip();
  await runtime.api.handleTooltipItem(tooltip);
  assert.equal(
    document.querySelector("#mwitools-production-profit-panel"),
    null,
  );
  key("keydown");
  assert.match(
    document.querySelector("#mwitools-production-profit-panel").textContent,
    /Opening estimate/,
  );
  key("keyup");
  assert.equal(
    document.querySelector("#mwitools-production-profit-panel"),
    null,
  );
  tooltip.remove();

  key("keydown");
  tooltip = makeTooltip();
  await runtime.api.handleTooltipItem(tooltip);
  assert.ok(document.querySelector("#mwitools-production-profit-panel"));
  assert.equal(runtime.api.pinActiveLootChestPanel(), true);
  key("keyup");
  assert.ok(
    document.querySelector("#mwitools-production-profit-panel"),
    "releasing the key must not close a pinned loot panel",
  );

  runtime.api.hideProductionProfitPanel();
  tooltip.remove();

  tooltip = makeTooltip();
  await runtime.api.handleTooltipItem(tooltip);
  const touchEvent = (type, x, y) => {
    const event = new dom.window.MouseEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
    });
    Object.defineProperties(event, {
      pointerType: { value: "touch" },
      pointerId: { value: 12 },
    });
    return event;
  };
  tooltip.dispatchEvent(touchEvent("pointerdown", 10, 10));
  await new Promise((resolve) => setTimeout(resolve, 820));
  assert.ok(
    document.querySelector("#mwitools-production-profit-panel"),
    "an 800 ms touch press should open the loot estimate",
  );
  tooltip.dispatchEvent(touchEvent("pointerup", 10, 10));
  await new Promise((resolve) => setTimeout(resolve, 0));
  document.body.dispatchEvent(touchEvent("pointerdown", 40, 40));
  assert.equal(
    document.querySelector("#mwitools-production-profit-panel"),
    null,
  );
  tooltip.remove();

  await runtime.features.disable("itemTooltip_prices");
  runtime.settings.settingsMap.itemTooltip_prices.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = true;
  runtime.config.isZH = true;
});

test("consumable tooltips use market value for HP and MP efficiency", async () => {
  runtime.api.hideProductionProfitPanel();
  runtime.config.isZH = false;
  runtime.state.itemEnNameToHridMap["artisan tea"] = ITEM.artisanTea;
  runtime.state.initData_itemDetailMap[ITEM.artisanTea].consumableDetail = {
    buffs: [{ typeHrid: "/buff_types/artisan", flatBoost: 0.1 }],
    hitpointRestore: 500,
    manapointRestore: 200,
    cooldownDuration: 60_000_000_000,
  };
  const originalFetchMarketJSON = runtime.api.fetchMarketJSON;
  const originalGetFairValue = runtime.api.getFairValue;
  runtime.api.fetchMarketJSON = async () => ({
    marketData: {
      [ITEM.artisanTea]: { 0: { a: 999, b: 50 } },
    },
  });
  runtime.api.getFairValue = () => 120;
  runtime.settings.settingsMap.itemTooltip_prices.isTrue = true;
  runtime.settings.settingsMap.showConsumTips.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = false;
  const tooltip = document.createElement("div");
  tooltip.className = "MuiTooltip-popper";
  tooltip.style.transform = "translate3d(0px, 0px, 0px)";
  tooltip.innerHTML =
    '<div class="ItemTooltipText_name__2JAHA"><span>artisan tea</span></div><div><span>Count: 10</span></div><div class="separator"></div>';
  document.body.append(tooltip);
  await runtime.api.handleTooltipItem(tooltip);
  assert.match(
    tooltip.textContent,
    /Consumable efficiency: 24 coins\/100hp, 60 coins\/100mp/,
  );
  assert.doesNotMatch(tooltip.textContent, /200 coins\/100hp|hp\/min|\/day/);
  tooltip.remove();

  runtime.config.isZH = true;
  const zhTooltip = document.createElement("div");
  zhTooltip.className = "MuiTooltip-popper";
  zhTooltip.style.transform = "translate3d(0px, 0px, 0px)";
  zhTooltip.innerHTML =
    '<div class="ItemTooltipText_name__2JAHA"><span>artisan tea</span></div><div class="separator"></div>';
  document.body.append(zhTooltip);
  await runtime.api.handleTooltipItem(zhTooltip);
  assert.match(zhTooltip.textContent, /消耗品性价比：24金\/100血，60金\/100蓝/);
  zhTooltip.remove();

  runtime.api.fetchMarketJSON = originalFetchMarketJSON;
  runtime.api.getFairValue = originalGetFairValue;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = true;
  runtime.config.isZH = true;
});

test("consumable efficiency handles toggles, missing values, and market suppression", async () => {
  runtime.config.isZH = false;
  runtime.state.itemEnNameToHridMap["artisan tea"] = ITEM.artisanTea;
  runtime.state.initData_itemDetailMap[ITEM.artisanTea].consumableDetail = {
    hitpointRestore: 500,
  };
  const originalFetchMarketJSON = runtime.api.fetchMarketJSON;
  const originalGetFairValue = runtime.api.getFairValue;
  const originalShouldSuppressMarketFeatures =
    runtime.api.shouldSuppressMarketFeatures;
  runtime.api.fetchMarketJSON = async () => ({
    marketData: { [ITEM.artisanTea]: { 0: { a: 999, b: 50 } } },
  });
  runtime.api.getFairValue = () => 0;
  runtime.api.shouldSuppressMarketFeatures = () => false;
  runtime.settings.settingsMap.itemTooltip_prices.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = false;

  const makeTooltip = () => {
    const tooltip = document.createElement("div");
    tooltip.className = "MuiTooltip-popper";
    tooltip.style.transform = "translate3d(0px, 0px, 0px)";
    tooltip.innerHTML =
      '<div class="ItemTooltipText_name__2JAHA"><span>artisan tea</span></div><div class="separator"></div>';
    document.body.append(tooltip);
    return tooltip;
  };

  runtime.settings.settingsMap.showConsumTips.isTrue = true;
  let tooltip = makeTooltip();
  await runtime.api.handleTooltipItem(tooltip);
  assert.match(tooltip.textContent, /Consumable efficiency: -/);
  tooltip.remove();

  runtime.settings.settingsMap.showConsumTips.isTrue = false;
  tooltip = makeTooltip();
  await runtime.api.handleTooltipItem(tooltip);
  assert.doesNotMatch(tooltip.textContent, /Consumable efficiency/);
  tooltip.remove();

  runtime.settings.settingsMap.showConsumTips.isTrue = true;
  runtime.state.initData_itemDetailMap[ITEM.artisanTea].consumableDetail = {};
  tooltip = makeTooltip();
  await runtime.api.handleTooltipItem(tooltip);
  assert.doesNotMatch(tooltip.textContent, /Consumable efficiency/);
  tooltip.remove();

  runtime.state.initData_itemDetailMap[ITEM.artisanTea].consumableDetail = {
    hitpointRestore: 500,
  };
  runtime.api.shouldSuppressMarketFeatures = () => true;
  tooltip = makeTooltip();
  await runtime.api.handleTooltipItem(tooltip);
  assert.doesNotMatch(tooltip.textContent, /Consumable efficiency/);
  tooltip.remove();

  runtime.api.fetchMarketJSON = originalFetchMarketJSON;
  runtime.api.getFairValue = originalGetFairValue;
  runtime.api.shouldSuppressMarketFeatures =
    originalShouldSuppressMarketFeatures;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = true;
  runtime.config.isZH = true;
});
