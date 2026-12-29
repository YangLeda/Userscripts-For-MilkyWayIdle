import assert from "node:assert/strict";
import test from "node:test";
import { runtime } from "../src/core/runtime.js";
import "../src/core/state.js";
import "../src/core/market.js";
import "../src/core/message-state.js";
import "../src/core/asset-values.js";
import "../src/features/asset-history/00-snapshot.js";

const { api, state } = runtime;
const item = "/items/new_item";
const raw = "/items/material";
const token = "/items/constellation_token";
const rune = "/items/balance_rune";

function stack(itemHrid, count) {
  return {
    id: itemHrid,
    itemHrid,
    count,
    itemLocationHrid: "/item_locations/inventory",
  };
}

function receive(payload) {
  api.applyGameMessage(payload);
  runtime.dispatchMessage(payload);
}

test.beforeEach(() => {
  runtime.settings.get = (key) => key === "includeGuildDungeonTokensInAssets";
  state.marketApiJson = {
    timestamp: 1,
    marketData: { [raw]: { 0: { a: 110, b: 90 } } },
  };
  state.marketItemValues = {};
  state.initData_itemDetailMap = { [item]: { isTradable: true } };
  state.initData_actionDetailMap = {};
  state.initData_shopItemDetailMap = {};
  state.initData_characterItems = [stack(item, 10)];
  state.initData_myMarketListings = [];
  api.getSelfBuildScores = async () => ({
    assets: { allHouses: 0, allAbilities: 0 },
  });
  api.getGuildShrineValue = () => 0;
  api.invalidateAssetValueCache();
});

test("a new inventory item picks up its first quote at the exact level, without creating an order", async () => {
  assert.equal((await api.getAssetSnapshot()).values.inventory, 0);
  receive({
    type: "market_item_order_books_updated",
    itemHrid: item,
    marketValues: { 0: 0, 5: 1000 },
  });
  assert.equal(api.getAssetValue(item), 0);
  assert.equal(api.getAssetValue(item, 5), 1000);
  receive({
    type: "market_item_values_updated",
    marketItemValues: { [item]: { 0: 400, 5: 2000 } },
  });
  assert.equal((await api.getAssetSnapshot()).values.inventory, 4000);
  assert.equal(api.getAssetValue(item, 5), 1000);
  receive({
    type: "market_item_order_books_updated",
    itemHrid: item,
    marketValues: { 0: 500 },
  });
  assert.equal(api.getAssetValue(item), 400);
  api.invalidateAssetValueCache();
  assert.equal(api.getAssetValue(item), 500);
});

test("a new item is counted once when partially listed, and once after canceling", async () => {
  assert.equal((await api.getAssetSnapshot()).values.total, 0);
  api.validateMarketJsonFetch({
    timestamp: 2,
    marketData: { [item]: { 0: { a: -1, b: 400 } } },
  });
  assert.equal((await api.getAssetSnapshot()).values.total, 4000);
  receive({ type: "items_updated", endCharacterItems: [stack(item, 8)] });
  receive({
    type: "market_listings_updated",
    endMarketListings: [
      { id: 1, isSell: true, itemHrid: item, orderQuantity: 2, price: 9999 },
    ],
  });
  const { values } = await api.getAssetSnapshot();
  assert.equal(values.inventory, 3200);
  assert.equal(values.marketListings, 768);
  assert.equal(values.total, 3968);
  receive({
    type: "market_listings_updated",
    endMarketListings: [{ id: 1, isCancelled: true }],
  });
  receive({ type: "items_updated", endCharacterItems: [stack(item, 10)] });
  assert.equal((await api.getAssetSnapshot()).values.total, 4000);
});

test("unquoted tradable products use complete recipe costs, not developer shop prices", async () => {
  state.initData_shopItemDetailMap = {
    "/shop_items/test/new_item": {
      itemHrid: item,
      costs: [{ itemHrid: "/items/coin", count: 1 }],
    },
    raw: {
      hrid: "/shop_items/test/material",
      itemHrid: raw,
      costs: [{ itemHrid: "/items/coin", count: 1 }],
    },
  };
  state.initData_actionDetailMap = {
    craft: {
      inputItems: [{ itemHrid: raw, count: 6 }],
      outputItems: [{ itemHrid: item, count: 2 }],
    },
  };
  assert.equal(api.getAssetValue(item), 300);
  assert.equal((await api.getAssetSnapshot()).values.inventory, 3000);
  assert.equal(api.getAssetValue(item, 5), 0);
  assert.equal(api.getAssetLiquidationValue(item).value, 0);
  receive({
    type: "market_item_order_books_updated",
    itemHrid: item,
    marketValues: { 0: 450 },
  });
  assert.equal(api.getAssetValue(item), 450);
});

test("unquoted recipes do not overwrite existing values or invent uncertain proceeds", () => {
  const recipe = {
    inputItems: [{ itemHrid: raw, count: 2 }],
    outputItems: [{ itemHrid: item, count: 1 }],
  };
  const cases = [
    [{ sellPrice: 70 }, recipe, 70],
    [{ isTradable: false }, recipe, 0],
    [
      {},
      {
        ...recipe,
        inputItems: [
          ...recipe.inputItems,
          { itemHrid: "/items/unknown", count: 1 },
        ],
      },
      0,
    ],
    [
      {},
      {
        ...recipe,
        outputItems: [...recipe.outputItems, { itemHrid: raw, count: 1 }],
      },
      0,
    ],
    [{}, { ...recipe, inputItems: [{ itemHrid: item, count: 1 }] }, 0],
  ];
  for (const [detail, action, value] of cases) {
    state.initData_itemDetailMap[item] = { isTradable: true, ...detail };
    state.initData_actionDetailMap = { recipe: action };
    api.invalidateAssetValueCache();
    assert.equal(api.getAssetValue(item), value);
  }
});

test("Constellation Tokens use dungeon shop exchange value and the existing inclusion setting", async () => {
  state.initData_characterItems = [stack(token, 4)];
  state.initData_shopItemDetailMap = {
    "/shop_items/balance_rune": {
      category: "/shop_categories/dungeon",
      itemHrid: rune,
      costs: [{ itemHrid: token, count: 1000 }],
    },
  };
  state.marketItemValues = { [rune]: { 0: 250000 } };
  assert.equal(api.getAssetValue(token), 250);
  assert.equal(api.getAssetLiquidationValue(token).value, 240);
  assert.equal(api.isOptionalTokenAsset(token), true);
  assert.equal(api.isOptionalTokenAsset("/items/labyrinth_token"), false);
  assert.equal(api.isOptionalTokenAsset("/items/task_token"), false);
  const { values } = await api.getAssetSnapshot();
  assert.equal(values.nonTradableTokens, 1000);
  assert.equal(values.guildTokenValue, 0);
  assert.equal(values.inventory, 0);
  assert.equal(values.total, 1000);
  runtime.settings.get = () => false;
  assert.equal((await api.getAssetSnapshot()).values.total, 0);
});

test("a first quote for a dungeon reward also updates its previously unpriced token", () => {
  state.initData_shopItemDetailMap = {
    "/shop_items/balance_rune": {
      itemHrid: rune,
      costs: [{ itemHrid: token, count: 1000 }],
    },
  };
  assert.equal(api.getAssetValue(token), 0);
  assert.equal(api.getAssetLiquidationValue(token).value, 0);
  receive({
    type: "market_item_order_books_updated",
    marketItemOrderBooks: { itemHrid: rune, marketValues: { 0: 250000 } },
  });
  assert.equal(api.getAssetValue(token), 250);
  assert.equal(api.getAssetLiquidationValue(token).value, 240);
  receive({
    type: "market_item_order_books_updated",
    marketItemOrderBooks: { itemHrid: rune, marketValues: { 0: 300000 } },
  });
  assert.equal(api.getAssetValue(token), 250);
});
