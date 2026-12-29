import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", {
  url: "https://www.milkywayidle.com/",
});
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.location = dom.window.location;
globalThis.window = dom.window;
globalThis.Event = dom.window.Event;

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/game-data.js");
await import("../src/core/state.js");
await import("../src/core/market.js");
await import("../src/core/action-projection.js");
await import("../src/core/procurement.js");
await import("../src/core/messages.js");

const procurement = runtime.api.procurement;

runtime.state.initData_itemDetailMap = {
  "/items/log": { name: "Log" },
  "/items/board": { name: "Board" },
  "/items/nail": { name: "Nail" },
  "/items/final": { name: "Final" },
};
runtime.state.initData_actionDetailMap = {
  "/actions/crafting/board": {
    hrid: "/actions/crafting/board",
    name: "Board",
    type: "/action_types/crafting",
    inputItems: [{ itemHrid: "/items/log", count: 2 }],
    outputItems: [{ itemHrid: "/items/board", count: 1 }],
  },
  "/actions/crafting/final": {
    hrid: "/actions/crafting/final",
    name: "Final",
    type: "/action_types/crafting",
    inputItems: [{ itemHrid: "/items/nail", count: 2 }],
    upgradeItemHrid: "/items/board",
    outputItems: [{ itemHrid: "/items/final", count: 1 }],
  },
  "/actions/crafting/stacked-final": {
    hrid: "/actions/crafting/stacked-final",
    name: "Stacked Final",
    type: "/action_types/crafting",
    inputItems: [{ itemHrid: "/items/board", count: 8 }],
    upgradeItemHrid: "/items/board",
    outputItems: [{ itemHrid: "/items/final", count: 1 }],
  },
};
runtime.state.initData_characterItems = [
  {
    id: "log-stack",
    itemHrid: "/items/log",
    itemLocationHrid: "/item_locations/inventory",
    enhancementLevel: 0,
    count: 5,
  },
  {
    id: "nail-stack",
    itemHrid: "/items/nail",
    itemLocationHrid: "/item_locations/inventory",
    enhancementLevel: 0,
    count: 1,
  },
];
runtime.api.getTeaBuffsByActionHrid = () => ({ lessResource: 10 });
procurement.setSetting("safetyLevel", "off");
procurement.loadCharacterData("character-a");

test("character initialization snapshots the message inventory instead of stale state", () => {
  runtime.state.currentCharacterId = "stale-character";
  runtime.state.initData_characterItems = [];

  runtime.dispatchMessage({
    type: "init_character_data",
    character: { id: "message-character" },
    characterItems: [
      {
        id: "message-log-stack",
        itemHrid: "/items/log",
        itemLocationHrid: "/item_locations/inventory",
        enhancementLevel: 0,
        count: 42,
      },
    ],
  });

  assert.equal(procurement.activeCharacterId, "message-character");
  assert.equal(procurement.getInventoryCount("/items/log"), 42);
  assert.deepEqual(runtime.state.initData_characterItems, []);

  runtime.state.currentCharacterId = "character-a";
  runtime.state.initData_characterItems = [
    {
      id: "log-stack",
      itemHrid: "/items/log",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 5,
    },
    {
      id: "nail-stack",
      itemHrid: "/items/nail",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1,
    },
  ];
  procurement.loadCharacterData("character-a");
});

test("procurement computes direct shortages and recursive upgrade leaves", () => {
  const direct = procurement.calculateRequirements(
    "/actions/crafting/final",
    3,
  );
  const nail = direct.materials.find(
    (material) => material.itemHrid === "/items/nail",
  );
  const board = direct.materials.find(
    (material) => material.itemHrid === "/items/board",
  );
  assert.equal(nail.suggested, 6);
  assert.equal(nail.shortage, 5);
  assert.equal(board.suggested, 3);

  const chain = procurement.calculateUpgradeChain("/actions/crafting/final", 3);
  assert.equal(chain.stages.length, 2);
  assert.deepEqual(
    chain.leaves.map(({ itemHrid, suggested }) => [itemHrid, suggested]),
    [
      ["/items/nail", 6],
      ["/items/log", 6],
    ],
  );
});

test("upgrade chains use current tea output without purchasing the tea itself", () => {
  const previous = {
    skills: runtime.state.initData_characterSkills,
    slots: runtime.state.initData_actionTypeDrinkSlotsMap,
    equipment: runtime.state.currentEquipmentMap,
    buffs: runtime.state.actionTypeBuffSources,
  };
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [{ itemHrid: "/items/gourmet_tea" }],
  };
  runtime.state.currentEquipmentMap = {};
  runtime.state.actionTypeBuffSources = {};
  runtime.state.initData_itemDetailMap["/items/gourmet_tea"] = {
    name: "Gourmet Tea",
    consumableDetail: {
      buffs: [{ typeHrid: "/buff_types/gourmet", flatBoost: 1 }],
    },
  };

  const chain = procurement.calculateUpgradeChain("/actions/crafting/final", 3);
  assert.equal(chain.stages[1].count, 2);
  assert.equal(
    chain.leaves.find((material) => material.itemHrid === "/items/log")
      .suggested,
    4,
  );
  assert.equal(
    chain.leaves.some((material) => material.itemHrid === "/items/gourmet_tea"),
    false,
  );

  runtime.state.initData_characterSkills = previous.skills;
  runtime.state.initData_actionTypeDrinkSlotsMap = previous.slots;
  runtime.state.currentEquipmentMap = previous.equipment;
  runtime.state.actionTypeBuffSources = previous.buffs;
  delete runtime.state.initData_itemDetailMap["/items/gourmet_tea"];
});

test("upgrade chains buy an intermediate when current tea diverts all output", () => {
  const previous = {
    skills: runtime.state.initData_characterSkills,
    slots: runtime.state.initData_actionTypeDrinkSlotsMap,
    equipment: runtime.state.currentEquipmentMap,
    buffs: runtime.state.actionTypeBuffSources,
  };
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [{ itemHrid: "/items/processing_tea" }],
  };
  runtime.state.currentEquipmentMap = {};
  runtime.state.actionTypeBuffSources = {};
  runtime.state.initData_itemDetailMap["/items/processing_tea"] = {
    name: "Processing Tea",
    consumableDetail: {
      buffs: [{ typeHrid: "/buff_types/processing", flatBoost: 1 }],
    },
  };
  runtime.state.initData_actionDetailMap["/actions/crafting/board_lumber"] = {
    hrid: "/actions/crafting/board_lumber",
    type: "/action_types/crafting",
    inputItems: [{ itemHrid: "/items/board", count: 1 }],
    outputItems: [{ itemHrid: "/items/board_lumber", count: 1 }],
  };

  const chain = procurement.calculateUpgradeChain("/actions/crafting/final", 3);
  assert.deepEqual(chain.unavailableOutputs, ["/items/board"]);
  assert.equal(chain.stages.length, 1);
  assert.equal(
    chain.leaves.find((material) => material.itemHrid === "/items/board")
      .suggested,
    3,
  );

  runtime.state.initData_characterSkills = previous.skills;
  runtime.state.initData_actionTypeDrinkSlotsMap = previous.slots;
  runtime.state.currentEquipmentMap = previous.equipment;
  runtime.state.actionTypeBuffSources = previous.buffs;
  delete runtime.state.initData_itemDetailMap["/items/processing_tea"];
  delete runtime.state.initData_actionDetailMap[
    "/actions/crafting/board_lumber"
  ];
});

test("non-back refinement upgrades remain purchasable", () => {
  Object.assign(runtime.state.initData_itemDetailMap, {
    "/items/test_sword": {
      name: "Test Sword",
      equipmentDetail: { type: "/equipment_types/main_hand" },
    },
    "/items/test_sword_refined": {
      name: "Test Sword ★",
      equipmentDetail: { type: "/equipment_types/main_hand" },
    },
    "/items/refinement_shard": { name: "Refinement Shard" },
  });
  runtime.state.initData_actionDetailMap["/actions/forge/test_sword_refined"] =
    {
      hrid: "/actions/forge/test_sword_refined",
      name: "Test Sword ★",
      type: "/action_types/forging",
      upgradeItemHrid: "/items/test_sword",
      inputItems: [{ itemHrid: "/items/refinement_shard", count: 10 }],
      outputItems: [{ itemHrid: "/items/test_sword_refined", count: 1 }],
    };

  const direct = procurement.calculateRequirements(
    "/actions/forge/test_sword_refined",
    1,
  );
  assert.equal(
    direct.materials.find(
      (material) => material.itemHrid === "/items/test_sword",
    ).purchasable,
    true,
  );
  const chain = procurement.calculateUpgradeChain(
    "/actions/forge/test_sword_refined",
    1,
  );
  assert.equal(
    chain.leaves.some((material) => material.itemHrid === "/items/test_sword"),
    true,
  );
});

test("artisan safety margin uses per-action fractional variance and pouch concentration", () => {
  procurement.setSetting("safetyLevel", "95");
  procurement.setSetting("safetyThreshold", 10);
  const buffered = procurement.suggestedMaterialCount(2, 100, 0.1);
  assert.equal(buffered.expected, 180);
  assert.equal(buffered.suggested, 187);

  procurement.setSetting("safetyLevel", "off");
  procurement.setSetting("guzzlingPouchLevel", 0);
  const concentrated = procurement.calculateRequirements(
    "/actions/crafting/final",
    100,
  );
  assert.equal(
    concentrated.materials.find(
      (material) => material.itemHrid === "/items/nail",
    ).suggested,
    178,
  );
  procurement.setSetting("guzzlingPouchLevel", -1);
});

test("upgrade recipes add one unreduced base item to artisan-adjusted materials", () => {
  const result = procurement.calculateRequirements(
    "/actions/crafting/stacked-final",
    3,
  );
  const board = result.materials.find(
    (material) => material.itemHrid === "/items/board",
  );
  assert.equal(board.raw, 27);
  assert.equal(board.expected, 24.6);
  assert.equal(board.suggested, 25);

  const chain = procurement.calculateUpgradeChain(
    "/actions/crafting/stacked-final",
    3,
  );
  assert.deepEqual(
    chain.leaves.map(({ itemHrid, suggested }) => [itemHrid, suggested]),
    [["/items/log", 45]],
  );
});

test("selected upgrade stages buy predecessor items when their producer is excluded", () => {
  const chain = procurement.calculateUpgradeChain("/actions/crafting/final", 3);
  const materials = procurement.selectUpgradeChainMaterials(chain, [
    "/actions/crafting/final",
  ]);
  assert.deepEqual(
    materials.map(({ itemHrid, suggested }) => [itemHrid, suggested]),
    [
      ["/items/nail", 6],
      ["/items/board", 3],
    ],
  );
});

test("projects share inventory and remove their generated shopping quantities", () => {
  const chain = procurement.calculateUpgradeChain("/actions/crafting/final", 3);
  const plan = procurement.createPlan(
    "/actions/crafting/final",
    3,
    chain.leaves,
  );
  assert.ok(plan?.id);
  assert.equal(procurement.getLockedDetails("/items/log").total, 5);
  assert.equal(procurement.getEffectiveInventory("/items/log"), 0);
  assert.equal(procurement.getEffectiveInventory("/items/log", 0, plan.id), 5);

  const first = procurement.addProjectRequirementsToCart(plan.id);
  const second = procurement.addProjectRequirementsToCart(plan.id);
  assert.equal(first.added, 2);
  assert.equal(second.added, 0);
  assert.deepEqual(
    procurement
      .getCartItems()
      .map((item) => [item.itemHrid, item.allocations.projects[plan.id]]),
    [
      ["/items/nail", 5],
      ["/items/log", 1],
    ],
  );
  procurement.removePlan(plan.id);
  assert.deepEqual(procurement.getCartItems(), []);
});

test("a recipe can spend its own reservation while other projects keep theirs", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const stack = { ...runtime.state.initData_characterItems[0], count: 7 };
  procurement.loadCharacterData("own-reservation", [stack]);
  const action = "/actions/crafting/board";
  procurement.createPlan(action, 1);
  const project = procurement.createPlan(action, 3);
  procurement.addProjectRequirementsToCart(project.id);
  assert.equal(procurement.getCartItem(stack.itemHrid).quantity, 1);
  const [material] = procurement.calculateRequirements(action, 3).materials;
  assert.equal(material.locked, 2);
  assert.equal(material.shortage, 1);
  assert.equal(material.addableShortage, 0);
  assert.equal(
    procurement.calculateRequirements(action, 3, {
      excludeActionHrids: new Set(),
    }).missingQuantity,
    6,
  );
  procurement.applyInventoryUpdates([{ ...stack, count: 8 }]);
  assert.equal(procurement.calculateRequirements(action, 3).missingQuantity, 0);
  assert.equal(procurement.getCartItem(stack.itemHrid), null);
});

test("editing dungeon key counts uses the same recipe’s reserved stock in the production preview", (t) => {
  const actions = runtime.state.initData_actionDetailMap;
  const priorTea = runtime.api.getTeaBuffsByActionHrid;
  t.after(() => {
    runtime.state.initData_actionDetailMap = actions;
    runtime.api.getTeaBuffsByActionHrid = priorTea;
    procurement.loadCharacterData("character-a");
  });
  runtime.api.getTeaBuffsByActionHrid = () => ({});
  const recipes = [
    ["chimerical_entry_key", 100000, ["umbral_leather", "beast_leather"]],
    ["sinister_entry_key", 150000, ["holy_cheese", "rainbow_cheese"]],
    ["pirate_entry_key", 300000, ["arcane_lumber", "redwood_lumber"]],
    ["enchanted_entry_key", 250000, ["radiant_fabric", "silk_fabric"]],
    [
      "constellation_entry_key",
      400000,
      ["eternal_cheese", "ancient_lumber", "dragon_leather", "ethereal_fabric"],
      8,
    ],
    [
      "enchanted_chest_key",
      0,
      [
        "brown_key_fragment",
        "orange_key_fragment",
        "stone_key_fragment",
        "burning_key_fragment",
      ],
    ],
  ];
  const inventory = [];
  runtime.state.initData_actionDetailMap = { ...actions };
  for (const [output, coins, parts, perRun = 100] of recipes) {
    const hrid = "/actions/crafting/" + output;
    const inputs = parts.map((part) => ({
      itemHrid: "/items/" + part,
      count: coins ? perRun : 1,
    }));
    for (const { itemHrid } of inputs) {
      inventory.push({
        itemHrid,
        hash: "/item_locations/inventory::" + itemHrid + "::0",
        itemLocationHrid: "/item_locations/inventory",
        enhancementLevel: 0,
        count: coins ? perRun * 4.5 : 5,
      });
    }
    if (coins) inputs.unshift({ itemHrid: "/items/coin", count: coins });
    runtime.state.initData_actionDetailMap[hrid] = {
      hrid,
      type: "/action_types/crafting",
      inputItems: inputs,
      outputItems: [{ itemHrid: "/items/" + output, count: 1 }],
    };
  }
  procurement.loadCharacterData("ticket-preview", inventory);
  for (const [output, coins, parts, perRun = 100] of recipes) {
    const action = "/actions/crafting/" + output;
    const preview = (count) =>
      procurement.calculateRequirements(action, count, {
        productionPreview: true,
      });
    if (!coins) {
      assert.equal(preview(5).missingQuantity, 0);
      procurement.createPlan(action, 8);
      assert.equal(preview(5).missingQuantity, 0);
      assert.equal(preview(6).missingQuantity, 4);
      continue;
    }
    procurement.createPlan(action, 8);
    assert.equal(
      procurement.calculateRequirements(action, 5).missingQuantity,
      parts.length * perRun * 5,
    );
    assert.equal(preview(4).missingQuantity, 0);
    assert.equal(preview(8).missingQuantity, parts.length * perRun * 3.5);
    const materials = preview(5).materials;
    assert.deepEqual(
      materials
        .filter((m) => m.purchasable)
        .map((m) => [m.owned, m.locked, m.shortage, m.addableShortage]),
      parts.map(() => [perRun * 4.5, 0, perRun / 2, perRun / 2]),
    );
    assert.equal(
      procurement.addRequirementsToCart(materials, "production").added,
      parts.length,
    );
    assert.equal(
      procurement.addRequirementsToCart(preview(5).materials, "production")
        .added,
      0,
    );
  }
  const cart = procurement.getCartItems();
  assert.equal(cart.length, 12);
  assert.equal(cart.filter((row) => row.quantity === 50).length, 8);
  assert.equal(cart.filter((row) => row.quantity === 4).length, 4);
});

test("a production preview keeps other recipes, plans and extra shopping separate across an upgrade chain", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  t.mock.method(runtime.api, "getTeaBuffsByActionHrid", () => ({}));
  const itemHrid = "/items/log";
  const action = "/actions/crafting/final";
  const precursor = "/actions/crafting/board";
  procurement.loadCharacterData("preview-ownership", [{ itemHrid, count: 11 }]);
  const other = procurement.createPlan(precursor, 3);
  const own = procurement.createPlan(action, 4);
  procurement.addProjectRequirementsToCart(own.id);
  const separate = procurement.createPlan(precursor, 2);
  procurement.addProjectRequirementsToCart(separate.id);
  procurement.syncPlanningRequirements([{ itemHrid, remainingShortage: 9 }]);
  procurement.setManualQuantity(itemHrid, 12);
  const select = (options) =>
    procurement
      .calculateUpgradeChain(action, 5, options)
      .leaves.find((m) => m.itemHrid === itemHrid);
  const preview = select({ productionPreview: true });
  assert.deepEqual(
    preview.lockedByPlans.map((p) => p.id),
    [other.id],
  );
  assert.equal(preview.effectiveOwned, 5);
  assert.equal(preview.shortage, 5);
  assert.equal(preview.cartQuantity, 3);
  assert.equal(preview.addableShortage, 2);
  assert.equal(select().effectiveOwned, 0);
  assert.equal(procurement.getProjectReservedInventory(itemHrid), 11);
  assert.equal(
    procurement.addRequirementsToCart([preview], "production").added,
    1,
  );
  assert.equal(select({ productionPreview: true }).addableShortage, 0);
  assert.deepEqual(procurement.getCartAllocationSummary(itemHrid), {
    total: 30,
    manual: 12,
    planning: 9,
    reserve: 0,
    direct: 2,
    project: 7,
    projects: { [own.id]: 3, [separate.id]: 4 },
  });
});

test("each upgrade stage excludes only the root project's reservation", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const stack = { ...runtime.state.initData_characterItems[0], count: 11 };
  procurement.loadCharacterData("chain-reservation", [stack]);
  procurement.createPlan("/actions/crafting/board", 3);
  const action = "/actions/crafting/final";
  const chain = () => procurement.calculateUpgradeChain(action, 3);
  const project = procurement.createPlan(action, 3, chain().leaves);
  procurement.addProjectRequirementsToCart(project.id);
  const material = chain().leaves.find(
    ({ itemHrid }) => itemHrid === stack.itemHrid,
  );
  assert.equal(material.locked, 6);
  assert.equal(material.shortage, 1);
  assert.equal(material.addableShortage, 0);
});

test("reopening the remaining quest count reuses the active project", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const stack = { ...runtime.state.initData_characterItems[0], count: 5 };
  procurement.loadCharacterData("quest-resume", [stack]);
  const actionHrid = "/actions/crafting/board";
  const original = procurement.createPlan(actionHrid, 3);
  procurement.addProjectRequirementsToCart(original.id);
  runtime.dispatchMessage({
    type: "action_completed",
    endCharacterAction: { actionHrid, currentCount: 1 },
    endCharacterItems: [{ ...stack, count: 3 }],
  });
  const { materials } = procurement.calculateRequirements(actionHrid, 2);
  assert.equal(materials[0].shortage, 1);
  assert.equal(materials[0].addableShortage, 0);
  const resumed = procurement.createPlan(actionHrid, 2, materials);
  assert.equal(resumed.id, original.id);
  assert.equal(procurement.addProjectRequirementsToCart(resumed.id).added, 0);
  assert.equal(procurement.getCartItem(stack.itemHrid).quantity, 1);
});

test("grouping train stops counts shared stock once and keeps unrelated locks", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const stack = { ...runtime.state.initData_characterItems[0], count: 11 };
  procurement.loadCharacterData("train-reservations", [stack]);
  const action = "/actions/crafting/board";
  const separate = procurement.createPlan(action, 1);
  const stops = [2, 3];
  for (const count of stops) procurement.createPlan(action, count);
  const groups = stops.map(
    (count) => procurement.calculateRequirements(action, count).materials,
  );
  for (const order of [groups, groups.slice().reverse()]) {
    const [material] = procurement.aggregateRequirements(order);
    assert.equal(material.shortage, 1);
    assert.equal(material.effectiveOwned, 9);
    assert.deepEqual(
      material.lockedByPlans.map(({ id }) => id),
      [separate.id],
    );
  }
});

test("six of seven actions leave exactly one recipe of demand", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const stack = { ...runtime.state.initData_characterItems[0], count: 14 };
  procurement.loadCharacterData("fractional-progress", [stack]);
  const actionHrid = "/actions/crafting/board";
  const project = procurement.createPlan(actionHrid, 7, [
    { itemHrid: stack.itemHrid, suggested: 14, purchasable: true },
  ]);
  procurement.addProjectRequirementsToCart(project.id);
  for (let currentCount = 1; currentCount <= 6; currentCount++) {
    runtime.dispatchMessage({
      type: "action_completed",
      endCharacterAction: { actionHrid, currentCount },
      endCharacterItems: [{ ...stack, count: 14 - 2 * currentCount }],
    });
  }
  assert.equal(procurement.getCartItem(stack.itemHrid)?.quantity ?? 0, 0);
});

test("a five-action project finishes in three cycles without rebuying two recipes", (t) => {
  const actions = runtime.state.currentActionsHridList;
  const items = runtime.state.initData_characterItems;
  t.after(() => {
    runtime.state.currentActionsHridList = actions;
    runtime.state.initData_characterItems = items;
    procurement.loadCharacterData("character-a");
  });
  const stack = { ...items[0], count: 10 };
  const actionHrid = "/actions/crafting/board";
  runtime.state.currentActionsHridList = [];
  runtime.api.applyGameMessage({
    type: "actions_updated",
    endCharacterActions: [{ id: 42, actionHrid, currentCount: 0, maxCount: 5 }],
  });
  runtime.state.initData_characterItems = [stack];
  procurement.loadCharacterData("batch-count");
  const project = procurement.createPlan(actionHrid, 5, [
    { itemHrid: stack.itemHrid, suggested: 10, purchasable: true },
  ]);
  procurement.addProjectRequirementsToCart(project.id);
  for (const currentCount of [1, 3, 5]) {
    const frame = {
      type: "action_completed",
      endCharacterAction: {
        id: "42",
        actionHrid,
        currentCount,
        maxCount: 5,
        isDone: false,
      },
      endCharacterItems: [{ ...stack, count: 10 - 2 * currentCount }],
    };
    runtime.api.applyGameMessage(frame);
    runtime.dispatchMessage(frame);
    assert.equal(procurement.getPlans()[0].progress, currentCount);
    assert.equal(procurement.getCartItem(stack.itemHrid), null);
  }
  assert.equal(procurement.getPlans()[0].status, "completed");
});

test("bonus products do not inflate progress or duplicate it across sequential projects", (t) => {
  const actions = runtime.state.currentActionsHridList;
  const items = runtime.state.initData_characterItems;
  t.after(() => {
    runtime.state.currentActionsHridList = actions;
    runtime.state.initData_characterItems = items;
    procurement.loadCharacterData("character-a");
  });
  const actionHrid = "/actions/crafting/board";
  runtime.state.currentActionsHridList = [
    { id: 10, actionHrid, currentCount: 5 },
  ];
  runtime.state.initData_characterItems = [];
  procurement.loadCharacterData("batch-projects");
  procurement.createPlan(actionHrid, 1);
  procurement.createPlan(actionHrid, 3);
  const frame = {
    type: "action_completed",
    endCharacterAction: { id: "10", currentCount: 7, isDone: true },
    endCharacterItems: [
      {
        id: "boards",
        itemHrid: "/items/board",
        itemLocationHrid: "/item_locations/inventory",
        count: 4,
      },
    ],
  };
  runtime.api.applyGameMessage(frame);
  runtime.dispatchMessage(frame);
  assert.deepEqual(
    procurement.getPlans().map(({ progress }) => progress),
    [1, 1],
  );
  assert.equal(procurement.getInventoryCount("/items/board"), 4);
});

test("reconnecting reconciles project purchases with the new inventory", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const stack = { ...runtime.state.initData_characterItems[0], count: 5 };
  procurement.loadCharacterData("project-reconnect", [stack]);
  const project = procurement.createPlan("/actions/crafting/board", 3);
  procurement.addProjectRequirementsToCart(project.id);
  procurement.addToCart({ itemHrid: "/items/nail", quantity: 2 });
  assert.equal(procurement.getCartItem(stack.itemHrid).quantity, 1);
  procurement.loadCharacterData("project-reconnect", [{ ...stack, count: 6 }]);
  assert.equal(procurement.getCartItem(stack.itemHrid)?.quantity ?? 0, 0);
  assert.equal(procurement.getCartItem("/items/nail").quantity, 2);
  // Stock consumed offline is not evidence that the project needs to buy it again.
  procurement.loadCharacterData("project-reconnect", []);
  assert.equal(procurement.getCartItem(stack.itemHrid), null);
});

test("changing project ingredients removes obsolete shopping rows", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  procurement.loadCharacterData("project-edit", []);
  const project = procurement.createPlan("/actions/crafting/board", 2, [
    { itemHrid: "/items/nail", suggested: 4, purchasable: true },
  ]);
  procurement.addProjectRequirementsToCart(project.id);
  procurement.updatePlan(project.id, { targetCount: 3 });
  assert.equal(procurement.getCartItem("/items/nail"), null);
  assert.equal(procurement.getCartItem("/items/log").quantity, 6);
});

test("fulfilled and cleared shopping rows leave production goals active", () => {
  for (const plan of procurement.getPlans()) procurement.removePlan(plan.id);
  procurement.clearCart({ includeStarred: true });
  const purchased = procurement.createPlan("/actions/crafting/board", 10, [
    {
      itemHrid: "/items/log",
      enhancementLevel: 0,
      suggested: 10,
      purchasable: true,
    },
  ]);
  procurement.addProjectRequirementsToCart(purchased.id);
  assert.equal(
    procurement.getPlans().some((plan) => plan.id === purchased.id),
    true,
  );
  procurement.confirmMarketPurchase("/items/log", 5);
  assert.equal(
    procurement.getPlans().some((plan) => plan.id === purchased.id),
    true,
  );
  assert.equal(procurement.getCartItem("/items/log"), null);
  assert.equal(procurement.getProjectReservedInventory("/items/log"), 5);

  const cleared = procurement.createPlan("/actions/crafting/final", 3, [
    {
      itemHrid: "/items/nail",
      enhancementLevel: 0,
      suggested: 6,
      purchasable: true,
    },
    {
      itemHrid: "/items/log",
      enhancementLevel: 0,
      suggested: 6,
      purchasable: true,
    },
  ]);
  procurement.addProjectRequirementsToCart(cleared.id);
  procurement.clearCart({ includeStarred: true });
  assert.equal(
    procurement.getPlans().some((plan) => plan.id === cleared.id),
    true,
  );
  assert.deepEqual(procurement.getCartItems(), []);
  procurement.updatePlan(purchased.id, { status: "completed" });
  assert.equal(
    procurement.getPlans().find(({ id }) => id === purchased.id).status,
    "completed",
  );
  for (const plan of procurement.getPlans()) procurement.removePlan(plan.id);
});

test("confirmed purchases suppress the matching inventory delta only once", () => {
  procurement.clearCart({ includeStarred: true });
  procurement.addToCart({ itemHrid: "/items/board", quantity: 10 });
  assert.equal(procurement.confirmMarketPurchase("/items/board", 4), true);
  assert.equal(procurement.getCartItem("/items/board").quantity, 6);

  procurement.applyInventoryUpdates([
    {
      id: "board-stack",
      itemHrid: "/items/board",
      itemLocationHrid: "/item_locations/inventory",
      count: 4,
    },
  ]);
  assert.equal(procurement.getCartItem("/items/board").quantity, 6);

  procurement.applyInventoryUpdates([
    {
      id: "board-stack",
      itemHrid: "/items/board",
      itemLocationHrid: "/item_locations/inventory",
      count: 6,
    },
  ]);
  // A positive delta without a purchase must not consume manual requests.
  assert.equal(procurement.getCartItem("/items/board").quantity, 6);
});

test("only completed production releases a project's actual inventory reservation", () => {
  const character = "completion-regression";
  const stack = {
    id: "planned-logs",
    itemHrid: "/items/log",
    itemLocationHrid: "/item_locations/inventory",
    count: 4,
  };
  procurement.loadCharacterData(character, [stack]);
  const plan = procurement.createPlan("/actions/crafting/board", 2, [
    { itemHrid: stack.itemHrid, suggested: 4, purchasable: true },
  ]);
  procurement.addProjectRequirementsToCart(plan.id);
  assert.equal(procurement.getProjectReservedInventory(stack.itemHrid), 4);
  assert.equal(procurement.getCartItem(stack.itemHrid), null);
  const complete = (currentCount, count, isDone) => {
    runtime.dispatchMessage({
      type: "action_completed",
      endCharacterAction: {
        actionHrid: plan.actionHrid,
        currentCount,
        isDone,
      },
      endCharacterItems: [{ ...stack, count }],
    });
  };
  complete(1, 2, false);
  assert.equal(procurement.getInventoryCount(stack.itemHrid), 2);
  assert.equal(procurement.getProjectReservedInventory(stack.itemHrid), 2);
  assert.equal(procurement.getPlans()[0].status, "active");
  complete(2, 0, true);
  assert.equal(procurement.getInventoryCount(stack.itemHrid), 0);
  assert.equal(procurement.getProjectReservedInventory(stack.itemHrid), 0);
  assert.equal(procurement.getPlans()[0].status, "completed");
  procurement.loadCharacterData(character, []);
  assert.equal(procurement.getPlans()[0].status, "completed");
  procurement.updatePlan(plan.id, { status: "active" });
  assert.equal(procurement.getPlans()[0].status, "active");
  assert.equal(procurement.getPlans()[0].progress, 0);
});

test("empty inventory hashes fall back to independent stack IDs or the item slot", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const boards = [
    { hash: "", id: 41, itemHrid: "/items/arcane_lumber", count: 450 },
    { hash: "", id: 42, itemHrid: "/items/redwood_lumber", count: 450 },
    { hash: "", id: 43, itemHrid: "/items/redwood_lumber", count: 50 },
    { hash: "", itemHrid: "/items/radiant_fabric", count: 90 },
    { hash: "", itemHrid: "/items/silk_fabric", count: 70 },
  ];
  procurement.loadCharacterData("blank-hash", boards);
  assert.equal(procurement.getInventoryCount(boards[0].itemHrid), 450);
  assert.equal(procurement.getInventoryCount(boards[1].itemHrid), 500);
  assert.equal(procurement.getInventoryCount(boards[3].itemHrid), 90);
  assert.equal(procurement.getInventoryCount(boards[4].itemHrid), 70);
  procurement.applyInventoryUpdates([{ ...boards[2], count: 0 }]);
  assert.equal(procurement.getInventoryCount(boards[1].itemHrid), 450);
  procurement.applyInventoryUpdates([{ ...boards[0], count: 300 }]);
  assert.equal(procurement.getInventoryCount(boards[0].itemHrid), 300);
  assert.equal(procurement.getInventoryCount(boards[1].itemHrid), 450);
});

test("removing one inventory stack preserves other stacks and same-frame replacements in both orders", (t) => {
  t.after(() => procurement.loadCharacterData("character-a"));
  const itemHrid = "/items/arcane_lumber";
  const stack = (id, count) => ({
    id,
    hash: "hash-" + id,
    itemHrid,
    count,
    enhancementLevel: 0,
    itemLocationHrid: "/item_locations/inventory",
  });
  const update = (endCharacterItems) =>
    runtime.dispatchMessage({ type: "items_updated", endCharacterItems });
  const batch = [stack(3, 600), stack(1, 0)];
  for (const changes of [batch, batch.slice().reverse()]) {
    procurement.loadCharacterData("replaced-stack", [
      stack(1, 450),
      stack(2, 25),
    ]);
    assert.equal(procurement.getInventoryCount(itemHrid), 475);
    update(changes);
    assert.equal(procurement.getInventoryCount(itemHrid), 625);
    update([stack(1, 0)]);
    assert.equal(procurement.getInventoryCount(itemHrid), 625);
    update([{ ...stack(2, 0), hash: undefined }]);
    assert.equal(procurement.getInventoryCount(itemHrid), 600);
    update([stack(3, 0)]);
    assert.equal(procurement.getInventoryCount(itemHrid), 0);
  }
});

test("zero-count updates remove depleted stacks even when their stable id is omitted", () => {
  const previousItems = runtime.state.initData_characterItems;
  runtime.state.initData_characterItems = [
    {
      id: "fragment-stack",
      itemHrid: "/items/stone_key_fragment",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1,
    },
  ];
  procurement.loadCharacterData("inventory-depletion");
  assert.equal(procurement.getInventoryCount("/items/stone_key_fragment"), 1);

  procurement.applyInventoryUpdates([
    {
      itemHrid: "/items/stone_key_fragment",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 0,
    },
  ]);
  assert.equal(procurement.getInventoryCount("/items/stone_key_fragment"), 0);

  runtime.state.initData_characterItems = previousItems;
  procurement.loadCharacterData("character-a");
});

test("full inventory refresh expands project cart shortages without changing manual items", () => {
  runtime.state.initData_characterItems = [
    {
      id: "refresh-log-stack",
      itemHrid: "/items/log",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 10,
    },
  ];
  procurement.loadCharacterData("inventory-refresh");
  procurement.clearCart({ includeStarred: true });
  for (const plan of procurement.getPlans()) procurement.removePlan(plan.id);
  const plan = procurement.createPlan("/actions/crafting/board", 6, [
    {
      itemHrid: "/items/log",
      enhancementLevel: 0,
      suggested: 12,
      purchasable: true,
    },
  ]);
  procurement.addProjectRequirementsToCart(plan.id);
  procurement.addToCart({ itemHrid: "/items/log", quantity: 4 });
  assert.deepEqual(procurement.getCartAllocationSummary("/items/log"), {
    total: 6,
    manual: 4,
    planning: 0,
    reserve: 0,
    project: 2,
    projects: { [plan.id]: 2 },
  });

  const result = procurement.replaceInventorySnapshot([
    {
      id: "refresh-log-stack",
      itemHrid: "/items/log",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 3,
    },
  ]);
  assert.equal(result.changedItemCount, 1);
  assert.equal(procurement.getInventoryCount("/items/log"), 3);
  assert.deepEqual(procurement.getCartAllocationSummary("/items/log"), {
    total: 13,
    manual: 4,
    planning: 0,
    reserve: 0,
    project: 9,
    projects: { [plan.id]: 9 },
  });

  runtime.state.initData_characterItems = [
    {
      id: "log-stack",
      itemHrid: "/items/log",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 5,
    },
    {
      id: "nail-stack",
      itemHrid: "/items/nail",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1,
    },
  ];
  procurement.loadCharacterData("character-a");
});

test("shopping data is isolated by server and character", () => {
  procurement.addToCart({ itemHrid: "/items/nail", quantity: 7 });
  procurement.loadCharacterData("character-b");
  assert.equal(procurement.getCartItems().length, 0);
  procurement.loadCharacterData("character-a");
  assert.equal(procurement.getCartItem("/items/nail").quantity, 7);
  assert.equal(window.MWITools.shopping.apiVersion, 1);
  assert.notEqual(
    window.MWITools.shopping.getCartItems(),
    procurement.getCartItems(),
  );
});

test("cart order is validated, persisted, and keeps omitted or new items", () => {
  procurement.loadCharacterData("cart-order-character");
  procurement.clearCart({ includeStarred: true });
  procurement.addToCart({ itemHrid: "/items/nail", quantity: 1 });
  procurement.addToCart({ itemHrid: "/items/board", quantity: 1 });
  procurement.addToCart({ itemHrid: "/items/astral_enhancer", quantity: 1 });

  assert.equal(
    procurement.setCartOrder([
      "/items/astral_enhancer#0",
      "/items/astral_enhancer#0",
      "/items/missing#0",
      "/items/nail#0",
    ]),
    true,
  );
  assert.deepEqual(
    procurement.getCartItems().map((item) => item.itemHrid),
    ["/items/astral_enhancer", "/items/nail", "/items/board"],
  );
  procurement.addToCart({ itemHrid: "/items/protection_mirror", quantity: 1 });
  assert.deepEqual(
    procurement.getCartItems().map((item) => item.itemHrid),
    [
      "/items/astral_enhancer",
      "/items/nail",
      "/items/board",
      "/items/protection_mirror",
    ],
  );

  procurement.loadCharacterData("cart-order-other");
  procurement.loadCharacterData("cart-order-character");
  assert.deepEqual(
    procurement.getCartItems().map((item) => item.itemHrid),
    [
      "/items/astral_enhancer",
      "/items/nail",
      "/items/board",
      "/items/protection_mirror",
    ],
  );
  procurement.loadCharacterData("character-a");
});

test("v1 shopping data clears previous quantities and rebuilds project claims", () => {
  localStorage.setItem(
    "MWITools_procurement_v1:production:legacy-character",
    JSON.stringify({
      version: 1,
      cart: [
        {
          itemHrid: "/items/log",
          enhancementLevel: 0,
          quantity: 10,
        },
      ],
      plans: [
        {
          id: "legacy-project",
          actionHrid: "/actions/crafting/board",
          targetCount: 4,
          materials: { "/items/log#0": 8 },
          status: "active",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    }),
  );
  procurement.loadCharacterData("legacy-character");
  assert.deepEqual(procurement.getCartAllocationSummary("/items/log"), {
    total: 3,
    manual: 0,
    planning: 0,
    reserve: 0,
    project: 3,
    projects: { "legacy-project": 3 },
  });
  assert.equal(
    JSON.parse(
      localStorage.getItem(
        "MWITools_procurement_v1:production:legacy-character",
      ),
    ).version,
    4,
  );
});

test("v2 planning policies migrate to per-goal strategies", () => {
  localStorage.setItem(
    "MWITools_procurement_v1:production:legacy-planning-character",
    JSON.stringify({
      version: 2,
      cart: [],
      plans: [],
      planning: {
        goals: [
          {
            id: "item:/items/board",
            kind: "item",
            targetHrid: "/items/board",
            target: 7,
          },
        ],
        policies: { "/items/board": "acquire", "/items/log": "produce" },
      },
    }),
  );
  procurement.loadCharacterData("legacy-planning-character");
  assert.deepEqual(procurement.getPlanningData(), {
    goals: [
      {
        id: "item:/items/board",
        kind: "item",
        targetHrid: "/items/board",
        target: 7,
        policy: "chain",
      },
    ],
    overrides: {
      "item:/items/board": { "/items/board": "buy" },
    },
    defaults: { item: "chain", house: "chain" },
  });
  assert.equal(
    JSON.parse(
      localStorage.getItem(
        "MWITools_procurement_v1:production:legacy-planning-character",
      ),
    ).version,
    4,
  );
});

test("two demands of 80 and 70 share 100 inventory with 20 additional manual purchases", () => {
  runtime.state.initData_characterItems = [
    {
      id: "shared-logs",
      itemHrid: "/items/log",
      itemLocationHrid: "/item_locations/inventory",
      count: 100,
    },
  ];
  procurement.loadCharacterData("shared-material-regression");
  procurement.addToCart({ itemHrid: "/items/log", quantity: 20 });
  const create = (count) =>
    procurement.createPlan("/actions/crafting/board", count, [
      {
        itemHrid: "/items/log",
        enhancementLevel: 0,
        suggested: count,
        purchasable: true,
      },
    ]);
  const one = create(80),
    two = create(70);
  procurement.addProjectRequirementsToCart(one.id);
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
  assert.equal(procurement.getProjectReservedInventory("/items/log"), 100);
  procurement.addProjectRequirementsToCart(two.id);
  assert.equal(procurement.getCartItem("/items/log").quantity, 70);
  assert.equal(procurement.getCartAllocationSummary("/items/log").manual, 20);
  assert.equal(procurement.getCartAllocationSummary("/items/log").project, 50);
  assert.deepEqual(
    procurement.getCartAllocationSummary("/items/log").projects,
    { [two.id]: 50 },
  );
  procurement.addProjectRequirementsToCart(two.id);
  assert.equal(procurement.getCartItem("/items/log").quantity, 70);
  procurement.removePlan(two.id);
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
  assert.equal(procurement.getProjectReservedInventory("/items/log"), 80);
});

const logHrid = "/items/log";
const logStack = (count) => ({
  id: "arrival-stack",
  itemHrid: logHrid,
  itemLocationHrid: "/item_locations/inventory",
  count,
});

function startOrder(characterId) {
  procurement.loadCharacterData(characterId, []);
  procurement.syncPlanningRequirements([
    {
      itemHrid: logHrid,
      remainingShortage: 50,
      reserveShortage: 10,
      purchasable: true,
    },
  ]);
  procurement.addToCart({ itemHrid: logHrid, quantity: 20 });
  assert.equal(procurement.getCartItem(logHrid).quantity, 70);
}

function fill(count, transactionId) {
  return {
    type: "info",
    message: "infoNotification.buyOrderCompleted",
    transactionId,
    variables: [
      { name: "itemHrid", data: logHrid },
      { name: "count", data: count },
      { name: "enhancementLevel", data: 0 },
    ],
  };
}

test("a synchronised cart replaces only automatic shares and isolates enhancements", () => {
  startOrder("cart-shares");
  const demand = [
    {
      itemHrid: logHrid,
      remainingShortage: 50,
      reserveShortage: 10,
      purchasable: true,
    },
    { itemHrid: "/items/coin", remainingShortage: 100, purchasable: true },
    {
      itemHrid: "/items/soulbound",
      remainingShortage: 100,
      purchasable: false,
    },
  ];
  assert.equal(procurement.syncPlanningRequirements(demand).changed, false);
  assert.deepEqual(procurement.getCartAllocationSummary(logHrid), {
    project: 0,
    projects: {},
    planning: 40,
    reserve: 10,
    manual: 20,
    total: 70,
  });
  assert.equal(procurement.getCartItems().length, 1);
  procurement.setManualQuantity(logHrid, 8, 5);
  procurement.setManualQuantity(logHrid, 3);
  assert.equal(procurement.getCartItem(logHrid, 5).quantity, 8);
  assert.equal(procurement.getCartItem(logHrid).quantity, 53);
  procurement.syncPlanningRequirements([]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 3);
  procurement.setManualQuantity(logHrid, 0);
  assert.equal(procurement.getCartItem(logHrid), null);
  assert.equal(procurement.getCartItem(logHrid, 5).quantity, 8);
});

test("inventory gains from actions, drops or unknown sources never consume a manual request", () => {
  startOrder("cart-production");
  runtime.dispatchMessage({
    type: "action_completed",
    endCharacterAction: {
      actionHrid: "/actions/gathering/log",
      currentCount: 1,
    },
    endCharacterItems: [logStack(60)],
  });
  assert.equal(procurement.getCartAllocationSummary(logHrid).total, 20);
  procurement.applyInventoryUpdates([logStack(120)]);
  assert.equal(procurement.getCartAllocationSummary(logHrid).manual, 20);
  procurement.replaceInventorySnapshot([logStack(160)]);
  assert.equal(procurement.getCartAllocationSummary(logHrid).manual, 20);
});

test("inventory before or after a receipt fulfils exactly one 60-unit fill, even when replayed", () => {
  for (const inventoryFirst of [false, true]) {
    startOrder("receipt-" + inventoryFirst);
    const arrive = () =>
      runtime.dispatchMessage({
        type: "items_updated",
        endCharacterItems: [logStack(60)],
      });
    if (inventoryFirst) {
      arrive();
      assert.equal(procurement.getCartItem(logHrid).quantity, 20);
    }
    runtime.dispatchMessage(fill(60, "first"));
    assert.equal(procurement.getProjectedInventoryCount(logHrid), 60);
    assert.equal(procurement.getCartItem(logHrid).quantity, 10);
    if (!inventoryFirst) arrive();
    runtime.dispatchMessage(fill(60, "first"));
    arrive();
    assert.equal(procurement.getCartItem(logHrid).quantity, 10);
    assert.equal(procurement.getProjectedInventoryCount(logHrid), 60);
    assert.equal(procurement.getInventoryCount(logHrid), 60);
  }
});

test("equal partial fills are distinct while repeated notifications and open orders have no effect", () => {
  startOrder("cart-partials");
  runtime.dispatchMessage({
    ...fill(60, "order"),
    message: "infoNotification.buyOrderCreated",
  });
  assert.equal(procurement.getCartItem(logHrid).quantity, 70);
  runtime.dispatchMessage(fill(30, "fill-a"));
  procurement.applyInventoryUpdates([logStack(30)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 40);
  procurement.applyInventoryUpdates([logStack(60)]);
  runtime.dispatchMessage(fill(30, "fill-a"));
  assert.equal(procurement.getCartItem(logHrid).quantity, 20);
  runtime.dispatchMessage(fill(30, "fill-b"));
  assert.equal(procurement.getCartItem(logHrid).quantity, 10);
  assert.equal(procurement.getProjectedInventoryCount(logHrid), 60);
  runtime.dispatchMessage(fill(10, "fill-c"));
  assert.equal(procurement.getCartItem(logHrid), null);
});

test("mixed production and purchases consume a manual request only after all automatic demand", () => {
  startOrder("cart-mixed");
  runtime.dispatchMessage({
    type: "action_completed",
    endCharacterAction: {
      actionHrid: "/actions/gathering/log",
      currentCount: 1,
    },
    endCharacterItems: [logStack(30)],
  });
  runtime.dispatchMessage(fill(25, "fill"));
  assert.equal(procurement.getCartItem(logHrid).quantity, 15);
  procurement.applyInventoryUpdates([logStack(55)]);
  assert.equal(procurement.getCartAllocationSummary(logHrid).manual, 15);
});

test("inventory arriving against old projects cannot cover a unified plan twice", () => {
  procurement.loadCharacterData("pending-project", [logStack(10)]);
  const project = procurement.createPlan("/actions/crafting/board", 20, [
    { itemHrid: logHrid, suggested: 30, purchasable: true },
  ]);
  procurement.addProjectRequirementsToCart(project.id);
  procurement.syncPlanningRequirements([
    { itemHrid: logHrid, remainingShortage: 40, purchasable: true },
  ]);
  procurement.addToCart({ itemHrid: logHrid, quantity: 20 });
  procurement.confirmMarketPurchase(logHrid, 35);
  assert.equal(procurement.getProjectedInventoryCount(logHrid), 25);
  assert.equal(procurement.getCartItem(logHrid).quantity, 45);
  procurement.applyInventoryUpdates([logStack(45)]);
  assert.equal(procurement.getProjectReservedInventory(logHrid), 30);
  assert.equal(procurement.getProjectedInventoryCount(logHrid), 45);
  assert.equal(procurement.getCartItem(logHrid).quantity, 45);
  procurement.updatePlan(project.id, { enabled: false });
  assert.equal(procurement.getProjectReservedInventory(logHrid), 0);
});

test("independent reserve settings retain manual quantities and follow project consumption", () => {
  procurement.loadCharacterData("reserve-project", [logStack(100)]);
  procurement.updateCartItem(logHrid, 0, { threshold: 50 });
  assert.equal(procurement.getCartItem(logHrid).quantity, 0);
  const project = procurement.createPlan("/actions/crafting/board", 10, [
    { itemHrid: logHrid, suggested: 80, purchasable: true },
  ]);
  procurement.addProjectRequirementsToCart(project.id);
  procurement.addToCart({ itemHrid: logHrid, quantity: 20 });
  assert.equal(procurement.getCartItem(logHrid).quantity, 50);
  procurement.setSetting("autoRestockEnabled", false);
  assert.equal(procurement.getCartItem(logHrid).quantity, 20);
  procurement.setSetting("autoRestockEnabled", true);
  assert.equal(procurement.getCartItem(logHrid).quantity, 50);
  procurement.updateCartItem(logHrid, 0, { threshold: 60 });
  assert.equal(procurement.getCartItem(logHrid).quantity, 60);
  procurement.removePlan(project.id);
  assert.equal(procurement.getCartItem(logHrid).quantity, 20);
  procurement.updateCartItem(logHrid, 0, { starred: false });
  assert.equal(procurement.getCartItem(logHrid).quantity, 20);
});

function legacyOrder(characterId) {
  const key = "MWITools_procurement_v1:production:" + characterId;
  localStorage.setItem(
    key,
    JSON.stringify({
      version: 3,
      cart: [
        {
          itemHrid: logHrid,
          starred: true,
          quantity: 20,
          threshold: 10,
          allocations: { manual: 12, planning: 4, projects: { a: 4 } },
        },
        { itemHrid: "/items/board", quantity: 10 },
        { itemHrid: "/items/nail", starred: true, quantity: 6 },
      ],
      plans: [
        {
          id: "a",
          actionHrid: "/actions/crafting/board",
          targetCount: 10,
          progress: 4,
          onlineProgress: 4,
          status: "active",
          cartManaged: true,
          materials: { "/items/log#0": 100 },
        },
      ],
      planning: {
        goals: [
          {
            kind: "house",
            targetHrid: "/house_rooms/workshop",
            target: 2,
            enabled: false,
          },
        ],
        overrides: { a: { "/items/log": "buy" } },
      },
    }),
  );
  return key;
}

test("version 3 quantities are discarded once; projects, progress, settings and favourites survive across characters", () => {
  const id = "migration-reload";
  const key = legacyOrder(id);
  procurement.loadCharacterData(id, [logStack(20)]);
  assert.equal(JSON.parse(localStorage.getItem(key)).version, 4);
  assert.deepEqual(procurement.getCartAllocationSummary(logHrid), {
    total: 50,
    manual: 0,
    planning: 0,
    reserve: 10,
    project: 40,
    projects: { a: 40 },
  });
  assert.equal(procurement.getCartItem(logHrid).threshold, 10);
  assert.equal(procurement.getCartItem(logHrid).starred, true);
  assert.equal(procurement.getCartItem("/items/nail").quantity, 0);
  assert.equal(procurement.getCartItem("/items/board"), null);
  assert.equal(procurement.getPlans()[0].progress, 4);
  assert.equal(procurement.getPlanningData().goals[0].enabled, false);
  assert.equal(procurement.getPlanningData().overrides.a[logHrid], "buy");
  procurement.addToCart({ itemHrid: logHrid, quantity: 20 });
  procurement.loadCharacterData("new-empty-character", []);
  assert.equal(procurement.getCartItems().length, 0);
  procurement.loadCharacterData(id, [logStack(20)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 70);
});

test("migration waits for a full inventory and retries a failed save from the original snapshot", (t) => {
  const id = "migration-retry";
  const key = legacyOrder(id);
  const original = localStorage.getItem(key);
  procurement.loadCharacterData(id, null);
  assert.equal(procurement.ready, false);
  assert.equal(localStorage.getItem(key), original);
  const storage = t.mock.method(dom.window.Storage.prototype, "setItem", () => {
    throw new Error("Quota exceeded");
  });
  assert.throws(
    () => procurement.replaceInventorySnapshot([logStack(20)]),
    /Quota exceeded/,
  );
  storage.mock.restore();
  assert.equal(localStorage.getItem(key), original);
  procurement.loadCharacterData(id, [logStack(20)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 50);
  assert.equal(JSON.parse(localStorage.getItem(key)).version, 4);
});

test("quick material requests neither spend manual allocations nor duplicate on re-add", () => {
  procurement.loadCharacterData("isolated-ad-hoc", []);
  runtime.api.getTeaBuffsByActionHrid = () => ({});
  procurement.setManualQuantity(logHrid, 4);
  const add = () =>
    procurement.addRequirementsToCart(
      procurement.calculateRequirements("/actions/crafting/board", 5).materials,
      "train",
    );
  assert.equal(add().added, 1);
  assert.equal(procurement.getCartItem(logHrid).quantity, 14);
  assert.equal(procurement.getCartItem(logHrid).source, "train");
  procurement.syncPlanningRequirements([]);
  assert.equal(add().added, 0);
  assert.equal(procurement.getRequirementCartCount(logHrid), 10);
  procurement.applyInventoryUpdates([logStack(14)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 4);
  assert.equal(procurement.getCartAllocationSummary(logHrid).manual, 4);
});

test("anonymous receipt replay needs a second delivery before it can consume more manual quantity", () => {
  startOrder("anonymous-replay");
  runtime.dispatchMessage(fill(60));
  procurement.applyInventoryUpdates([logStack(60)]);
  runtime.dispatchMessage(fill(60));
  assert.equal(procurement.getCartItem(logHrid).quantity, 10);
  runtime.dispatchMessage({
    type: "action_completed",
    endCharacterAction: {
      actionHrid: "/actions/gathering/log",
      currentCount: 1,
    },
    endCharacterItems: [logStack(120)],
  });
  assert.equal(procurement.getCartItem(logHrid).quantity, 10);

  startOrder("anonymous-separate-fills");
  runtime.dispatchMessage(fill(30));
  runtime.dispatchMessage(fill(30));
  assert.equal(procurement.getCartItem(logHrid).quantity, 40);
  procurement.applyInventoryUpdates([logStack(60)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 10);
});

test("clearing mixed shopping rows keeps calculated quantities, thresholds and project ownership separate", () => {
  startOrder("mixed-row-clear");
  procurement.updateCartItem(logHrid, 0, { starred: true, threshold: 10 });
  const project = procurement.createPlan("/actions/crafting/board", 2);
  procurement.addProjectRequirementsToCart(project.id);
  procurement.addRequirementsToCart(
    [{ itemHrid: logHrid, purchasable: true, addableShortage: 3 }],
    "train",
  );
  assert.equal(procurement.getCartItem(logHrid).quantity, 77);
  procurement.clearCart({ preservePlanning: true });
  assert.equal(procurement.getCartItem(logHrid).quantity, 77);
  assert.equal(
    procurement.removeFromCart(logHrid, 0, { preservePlanning: true }).ok,
    true,
  );
  assert.deepEqual(procurement.getCartAllocationSummary(logHrid), {
    total: 50,
    manual: 0,
    reserve: 10,
    planning: 40,
    project: 0,
    projects: {},
  });
  assert.equal(procurement.getCartItem(logHrid).starred, true);
  assert.equal(procurement.getCartItem(logHrid).threshold, 10);
  assert.equal(procurement.getPlans()[0].cartManaged, false);
  procurement.setManualQuantity(logHrid, 4);
  procurement.setManualQuantity("/items/nail", 7);
  procurement.clearCart({ includeStarred: true, preservePlanning: true });
  assert.equal(procurement.getCartItem(logHrid).quantity, 50);
  assert.equal(procurement.getCartItem("/items/nail"), null);
  procurement.clearCart({ includeStarred: true });
  assert.equal(procurement.getCartItem(logHrid), null);
});

async function setupIntegratedPlanner() {
  await import("../src/core/planning.js");
  await import("../src/core/train-planning.js");
  runtime.state.initData_itemDetailMap[logHrid].isTradable = true;
  runtime.state.initData_itemDetailMap["/items/board"].isTradable = true;
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {};
  runtime.state.currentEquipmentMap = {};
  runtime.state.actionTypeBuffSources = {};
  runtime.state.initData_shopItemDetailMap = {};
  runtime.api.getToolsSpeedBuffByActionHrid = () => 0;
  runtime.api.getTotalEffiPercentage = () => 0;
  runtime.api.getTeaBuffsByActionHrid = () => ({});
  return runtime.api.planning;
}

test("old projects, new craft goals and reserve use one stock pool after migration and one action delta", async () => {
  const planning = await setupIntegratedPlanner();
  const actionHrid = "/actions/crafting/board";
  const id = "shared-migration";
  const key = "MWITools_procurement_v1:production:" + id;
  localStorage.setItem(
    key,
    JSON.stringify({
      version: 3,
      // Holding 30 covers the first 30 of the 40 to retain after crafting.
      cart: [{ itemHrid: logHrid, quantity: 81, starred: true, threshold: 40 }],
      plans: [
        {
          id: "old",
          actionHrid,
          targetCount: 5,
          progress: 4,
          onlineProgress: 4,
          cartManaged: true,
          status: "active",
          materials: { "/items/log#0": 10 },
        },
      ],
      planning: {
        goals: [
          {
            id: "holding",
            kind: "item",
            targetHrid: logHrid,
            target: 30,
            policy: "buy",
          },
        ],
      },
    }),
  );
  procurement.loadCharacterData(id, [logStack(12)]);
  assert.equal(procurement.getProjectReservedInventory(logHrid), 2);
  assert.equal(procurement.getCartAllocationSummary(logHrid).reserve, 10);
  assert.equal(procurement.getCartItem(logHrid).quantity, 30);
  const custom = planning.addCraftGoal(actionHrid, 10);
  assert.equal(procurement.getCartItem(logHrid).quantity, 50);
  procurement.setManualQuantity(logHrid, 20);
  assert.equal(procurement.getCartItem(logHrid).quantity, 70);
  procurement.loadCharacterData(id, [logStack(12)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 70);
  runtime.state.initData_characterItems = [logStack(12)];
  runtime.state.currentActionsHridList = [
    { id: 14, actionHrid, currentCount: 0 },
  ];
  const frame = {
    type: "action_completed",
    endCharacterAction: { id: 14, actionHrid, currentCount: 2 },
    endCharacterItems: [
      logStack(8),
      {
        id: "created",
        itemLocationHrid: "/item_locations/inventory",
        itemHrid: "/items/board",
        count: 2,
      },
    ],
  };
  runtime.api.applyGameMessage(frame);
  runtime.dispatchMessage(frame);
  assert.equal(procurement.getPlans()[0].status, "completed");
  assert.equal(planning.getGoals().find((g) => g.id === custom.id).progress, 1);
  assert.equal(procurement.getCartItem(logHrid).quantity, 70);
  runtime.dispatchMessage(fill(60, "merged"));
  planning.recalculate();
  assert.equal(procurement.getCartItem(logHrid).quantity, 10);
  procurement.applyInventoryUpdates([logStack(68)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 10);
});

test("initialization distinguishes a missing inventory frame from an explicit empty snapshot", async () => {
  await setupIntegratedPlanner();
  const id = "init-without-inventory";
  const key = legacyOrder(id);
  const original = localStorage.getItem(key);
  const init = {
    type: "init_character_data",
    character: { id },
    characterSkills: [],
    actionTypeDrinkSlotsMap: {},
  };
  runtime.api.handleMessage(JSON.stringify(init));
  assert.equal(procurement.ready, false);
  runtime.api.handleMessage(
    JSON.stringify({
      type: "items_updated",
      endCharacterItems: [logStack(5)],
    }),
  );
  assert.equal(procurement.getInventoryCount(logHrid), 0);
  assert.equal(procurement.replaceInventorySnapshot(null), null);
  assert.equal(procurement.ready, false);
  assert.equal(localStorage.getItem(key), original);
  runtime.api.handleMessage(
    JSON.stringify({ ...init, characterItems: [logStack(20)] }),
  );
  assert.equal(procurement.ready, true);
  assert.equal(procurement.getCartItem(logHrid).quantity, 50);
  const migrated = localStorage.getItem(key);
  assert.equal(JSON.parse(migrated).version, 4);

  runtime.api.handleMessage(JSON.stringify(init));
  assert.equal(procurement.ready, false);
  assert.equal(localStorage.getItem(key), migrated);
  procurement.replaceInventorySnapshot([logStack(20)]);
  assert.equal(procurement.ready, true);
  assert.equal(procurement.getCartItem(logHrid).quantity, 50);

  const empty = "init-with-empty-inventory";
  const emptyKey = legacyOrder(empty);
  runtime.api.handleMessage(
    JSON.stringify({ ...init, character: { id: empty }, characterItems: [] }),
  );
  assert.equal(procurement.ready, true);
  assert.equal(JSON.parse(localStorage.getItem(emptyKey)).version, 4);
  assert.equal(procurement.getCartItem(logHrid).quantity, 70);
});

test("late client data rebuilds a migrated character's goals and shopping requirements", async () => {
  const planning = await setupIntegratedPlanner();
  const id = "late-catalog";
  const key = "MWITools_procurement_v1:production:" + id;
  localStorage.setItem(
    key,
    JSON.stringify({
      version: 3,
      cart: [{ itemHrid: logHrid, quantity: 99 }],
      planning: {
        goals: [
          {
            id: "boards",
            kind: "item",
            targetHrid: "/items/board",
            target: 10,
            policy: "chain",
          },
        ],
      },
    }),
  );
  const client = {
    type: "init_client_data",
    itemDetailMap: runtime.state.initData_itemDetailMap,
    actionDetailMap: runtime.state.initData_actionDetailMap,
    shopItemDetailMap: {},
  };
  runtime.state.initData_actionDetailMap = null;
  runtime.state.initData_itemDetailMap = null;
  runtime.api.handleMessage(
    JSON.stringify({
      type: "init_character_data",
      character: { id },
      characterItems: [logStack(2)],
      characterSkills: [],
      actionTypeDrinkSlotsMap: {},
    }),
  );
  runtime.api.handleMessage(JSON.stringify(client));
  assert.equal(planning.calculate().steps[0]?.actionCount, 10);
  assert.equal(procurement.getCartAllocationSummary(logHrid).planning, 18);
  assert.equal(JSON.parse(localStorage.getItem(key)).cart[0]?.quantity, 18);
});

test("one delivery cannot cover both a reserve and a quick shopping request", async () => {
  const planning = await setupIntegratedPlanner();
  const action = "/actions/crafting/board";
  procurement.loadCharacterData("quick-with-reserve", []);
  procurement.updateCartItem(logHrid, 0, { threshold: 10, starred: true });
  procurement.addRequirementsToCart(
    procurement.calculateRequirements(action, 5).materials,
    "production",
  );
  procurement.setManualQuantity(logHrid, 2);
  planning.addCraftGoal(action, 5);
  assert.equal(procurement.getCartItem(logHrid).quantity, 32);
  procurement.confirmMarketPurchase(logHrid, 20);
  assert.deepEqual(procurement.getCartAllocationSummary(logHrid), {
    total: 12,
    manual: 2,
    planning: 0,
    reserve: 0,
    direct: 10,
    project: 0,
    projects: {},
  });
  procurement.applyInventoryUpdates([logStack(20)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 12);
  procurement.applyInventoryUpdates([logStack(30)]);
  assert.equal(procurement.getCartItem(logHrid).quantity, 2);
  procurement.confirmMarketPurchase(logHrid, 10);
  assert.equal(procurement.getCartItem(logHrid).quantity, 2);
});
