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
await import("../src/core/planning.js");
await import("../src/core/train-planning.js");

const procurement = runtime.api.procurement;
const planning = runtime.api.planning;

runtime.state.initData_itemDetailMap = {
  "/items/log": { name: "Log", isTradable: true },
  "/items/board": { name: "Board", isTradable: true },
  "/items/nail": { name: "Nail", isTradable: true },
  "/items/final": { name: "Final", isTradable: true },
};
runtime.state.initData_actionDetailMap = {
  "/actions/woodcutting/log": {
    hrid: "/actions/woodcutting/log",
    name: "Log",
    type: "/action_types/woodcutting",
    baseTimeCost: 10_000_000_000,
    dropTable: [
      { itemHrid: "/items/log", dropRate: 1, minCount: 1, maxCount: 1 },
    ],
  },
  "/actions/crafting/board": {
    hrid: "/actions/crafting/board",
    name: "Board",
    type: "/action_types/crafting",
    baseTimeCost: 10_000_000_000,
    inputItems: [{ itemHrid: "/items/log", count: 2 }],
    outputItems: [{ itemHrid: "/items/board", count: 1 }],
  },
  "/actions/crafting/project-one": {
    hrid: "/actions/crafting/project-one",
    name: "Project one",
    type: "/action_types/crafting",
    baseTimeCost: 10_000_000_000,
    inputItems: [{ itemHrid: "/items/log", count: 1 }],
    outputItems: [{ itemHrid: "/items/nail", count: 1 }],
  },
  "/actions/crafting/project-two": {
    hrid: "/actions/crafting/project-two",
    name: "Project two",
    type: "/action_types/crafting",
    baseTimeCost: 10_000_000_000,
    inputItems: [{ itemHrid: "/items/log", count: 1 }],
    outputItems: [{ itemHrid: "/items/final", count: 1 }],
  },
};
runtime.state.initData_characterSkills = [];
runtime.state.initData_actionTypeDrinkSlotsMap = {};
runtime.state.currentEquipmentMap = {};
runtime.state.actionTypeBuffSources = {};
runtime.state.initData_shopItemDetailMap = {};
runtime.state.initData_houseRoomDetailMap = {
  "/house_rooms/workshop": {
    name: "Workshop",
    upgradeCostsMap: {
      1: [{ itemHrid: "/items/board", count: 3 }],
      2: [{ itemHrid: "/items/board", count: 5 }],
    },
  },
};
runtime.state.initData_characterHouseRoomMap = {
  "/house_rooms/workshop": {
    houseRoomHrid: "/house_rooms/workshop",
    level: 0,
  },
};
runtime.state.initData_characterItems = [
  {
    id: "logs",
    itemHrid: "/items/log",
    itemLocationHrid: "/item_locations/inventory",
    enhancementLevel: 0,
    count: 50,
  },
];
runtime.api.getToolsSpeedBuffByActionHrid = () => 0;
runtime.api.getTotalEffiPercentage = () => 0;

test("craftable targets remain discoverable while player data is still loading", () => {
  const previousSkills = runtime.state.initData_characterSkills;
  runtime.state.initData_characterSkills = null;
  try {
    assert.equal(planning.isCraftableItem("/items/board"), true);
    assert.equal(planning.isCraftableItem("/items/log"), false);
  } finally {
    runtime.state.initData_characterSkills = previousSkills;
  }
});

test("projects aggregate inventory and cart coverage by source", () => {
  procurement.loadCharacterData("planning-ledger");
  const one = procurement.createPlan("/actions/crafting/project-one", 100, [
    {
      itemHrid: "/items/log",
      enhancementLevel: 0,
      suggested: 100,
      purchasable: true,
    },
  ]);
  assert.equal(procurement.addProjectRequirementsToCart(one.id).added, 1);
  assert.equal(procurement.getCartItem("/items/log").quantity, 50);

  const two = procurement.createPlan("/actions/crafting/project-two", 200, [
    {
      itemHrid: "/items/log",
      enhancementLevel: 0,
      suggested: 200,
      purchasable: true,
    },
  ]);
  assert.equal(procurement.addProjectRequirementsToCart(two.id).added, 1);
  assert.deepEqual(procurement.getCartAllocationSummary("/items/log"), {
    total: 250,
    manual: 0,
    reserve: 0,
    planning: 0,
    project: 250,
    projects: { [one.id]: 50, [two.id]: 200 },
  });
  assert.equal(procurement.getProjectReservedInventory("/items/log"), 50);
});

test("planning keeps project and manual cart quantities separate", () => {
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/log",
    target: 1000,
  });
  let result = planning.calculate();
  let log = result.materials.find(
    (material) => material.itemHrid === "/items/log",
  );
  assert.equal(log.required, 1000);
  assert.equal(log.owned, 50);
  assert.equal(log.projectInventory, 50);
  assert.equal(log.cart.project, 250);
  assert.equal(log.addableShortage, 0);

  assert.equal(planning.addShortagesToCart().added, 0);
  assert.equal(procurement.getCartItem("/items/log").quantity, 1250);
  result = planning.calculate();
  log = result.materials.find((material) => material.itemHrid === "/items/log");
  assert.equal(log.cart.planning, 1000);
  assert.equal(log.addableShortage, 0);
  assert.equal(planning.addShortagesToCart().added, 0);

  procurement.addToCart({ itemHrid: "/items/log", quantity: 100 });
  assert.equal(procurement.getCartItem("/items/log").quantity, 1350);
  assert.equal(planning.calculate().materials[0].addableShortage, 0);
  assert.equal(procurement.getCartAllocationSummary("/items/log").manual, 100);
});

test("planning recursively expands item and house goals with shared inventory", () => {
  procurement.loadCharacterData("planning-recursion");
  runtime.state.initData_characterItems = [];
  procurement.loadCharacterData("planning-recursion");
  const previousProfile = runtime.api.getActionProductionProfile;
  runtime.api.getActionProductionProfile = (actionHrid, options) =>
    actionHrid === "/actions/crafting/board"
      ? {
          status: "complete",
          outputs: [{ itemHrid: "/items/board", count: 2 }],
          teaEffects: { lessResource: 0.5 },
        }
      : previousProfile(actionHrid, options);
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/board",
    target: 2,
  });
  planning.upsertGoal({
    kind: "house",
    targetHrid: "/house_rooms/workshop",
    target: 99,
  });
  assert.equal(
    planning
      .getGoals()
      .find((goal) => goal.targetHrid === "/house_rooms/workshop").target,
    2,
  );
  const result = planning.calculate();
  const board = result.steps.find((step) => step.itemHrid === "/items/board");
  const log = result.materials.find(
    (material) => material.itemHrid === "/items/log",
  );
  // The house still demands exactly 8 boards. The item and both house tiers
  // are pooled before rounding, so the combined 10-board demand takes five
  // buffed batches and five logs.
  assert.equal(board.requiredOutput, 10);
  assert.equal(board.actionCount, 5);
  assert.equal(log.required, 5);

  runtime.api.getActionProductionProfile = previousProfile;

  planning.setPolicy("/items/board", "acquire");
  const acquired = planning.calculate();
  assert.equal(
    acquired.steps.some((step) => step.itemHrid === "/items/board"),
    false,
  );
  assert.equal(
    acquired.materials.find((material) => material.itemHrid === "/items/board")
      .required,
    10,
  );
});

test("planning goals and policies remain isolated by character", () => {
  procurement.loadCharacterData("planning-empty");
  assert.deepEqual(planning.getGoals(), []);
  assert.equal(planning.getPolicy("/items/board"), "produce");
  procurement.loadCharacterData("planning-recursion");
  assert.equal(planning.getGoals().length, 2);
  assert.equal(planning.getPolicy("/items/board"), "acquire");
});

test("deleting a house goal clears only that goal and its planning allocation", () => {
  const character = "planning-house-removal";
  procurement.loadCharacterData(character, []);
  const home = planning.upsertGoal({
    id: "saved-house-goal",
    kind: "house",
    targetHrid: "/house_rooms/workshop",
    target: 1,
    policy: "buy",
  });
  const item = planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/log",
    target: 2,
    policy: "buy",
  });
  planning.setNodePolicy(home.id, "/items/board", "buy");
  planning.calculate();
  planning.addShortagesToCart();
  procurement.addToCart({ itemHrid: "/items/board", quantity: 1 });
  assert.ok(procurement.getCartAllocationSummary("/items/board").planning > 0);
  assert.equal(planning.removeGoal(home.id), true);
  procurement.loadCharacterData(character, []);
  assert.deepEqual(
    planning.getGoals().map(({ id }) => id),
    [item.id],
  );
  assert.equal(planning.getNodePolicy(home.id, "/items/board"), "chain");
  assert.equal(
    procurement.getCartAllocationSummary("/items/board").planning,
    0,
  );
  assert.equal(procurement.getCartAllocationSummary("/items/board").manual, 1);
});

test("released allocations are removed without increasing manual demand", () => {
  runtime.state.initData_characterItems = [
    {
      id: "release-logs",
      itemHrid: "/items/log",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 50,
    },
  ];
  procurement.loadCharacterData("planning-release");
  const project = procurement.createPlan("/actions/crafting/project-one", 100, [
    {
      itemHrid: "/items/log",
      enhancementLevel: 0,
      suggested: 100,
      purchasable: true,
    },
  ]);
  procurement.addProjectRequirementsToCart(project.id);
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/log",
    target: 1000,
  });
  planning.calculate();
  planning.addShortagesToCart();

  procurement.updatePlan(project.id, { status: "completed" });
  assert.deepEqual(procurement.getCartAllocationSummary("/items/log"), {
    total: 950,
    manual: 0,
    reserve: 0,
    planning: 950,
    project: 0,
    projects: {},
  });

  planning.recalculate();
  assert.deepEqual(procurement.getCartAllocationSummary("/items/log"), {
    total: 950,
    manual: 0,
    reserve: 0,
    planning: 950,
    project: 0,
    projects: {},
  });
});

test("goal and recipe edits automatically replace the shared result and reuse it between changes", () => {
  procurement.loadCharacterData("planning-live-snapshot", []);
  const goal = planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/board",
    target: 2,
  });
  const before = planning.getDiagnostics().calculationCount;
  const snapshot = planning.getResult();
  assert.equal(snapshot.materials[0].required, 4);
  assert.equal(planning.calculate(), snapshot);
  assert.equal(planning.getDiagnostics().calculationCount, before);
  planning.updateGoal(goal.id, { target: 3 });
  assert.equal(planning.isDirty(), false);
  assert.notEqual(planning.getResult(), snapshot);
  assert.equal(planning.getDiagnostics().calculationCount, before + 1);
  assert.equal(procurement.getCartItem("/items/log").quantity, 6);
  planning.setNodePolicy(goal.id, "/items/board", "buy");
  assert.equal(planning.getDecisionResult().nodes[0].policy, "buy");
  assert.equal(procurement.getCartItem("/items/board").quantity, 3);
  assert.equal(procurement.getCartItem("/items/log"), null);
});

test("inventory updates, recalculations and toggles use live stock instead of stale wizard snapshots", () => {
  procurement.loadCharacterData("planning-live-inventory", []);
  const goal = planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/board",
    target: 2,
  });
  assert.equal(planning.calculateDecisions().steps[0].requiredOutput, 2);
  procurement.applyInventoryUpdates([stock("board", 100)]);
  runtime.dispatchMessage({ type: "community_buffs_updated" });
  assert.equal(planning.calculateMaterials().steps.length, 0);
  assert.equal(procurement.getCartItem("/items/log"), null);
  planning.updateGoal(goal.id, { target: 103 });
  assert.equal(procurement.getCartItem("/items/log").quantity, 6);
  planning.updateGoal(goal.id, { enabled: false });
  assert.equal(procurement.getCartItem("/items/log"), null);
  planning.updateGoal(goal.id, { enabled: true });
  assert.equal(procurement.getCartItem("/items/log").quantity, 6);
});

test("Planning displays the production shortage instead of the final holding target", () => {
  runtime.state.initData_characterItems = [
    {
      id: "owned-boards",
      itemHrid: "/items/board",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 352,
    },
  ];
  procurement.loadCharacterData("planning-decision-shortage");
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/board",
    target: 353,
  });

  const board = planning
    .calculateDecisions()
    .nodes.find((node) => node.itemHrid === "/items/board");
  assert.equal(board.requiredOutput, 353);
  assert.equal(board.requiredAfterSupply, 1);
  assert.equal(board.branches[0].remaining, 1);
});

test("a planning cart allocation does not masquerade as owned inventory", () => {
  runtime.state.initData_characterItems = [];
  procurement.loadCharacterData("planning-cart-is-not-inventory");
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/log",
    target: 1,
    policy: "buy",
  });
  planning.calculateDecisions();
  let material = planning.calculateMaterials().materials[0];
  assert.equal(material.purchasable, true);
  assert.equal(material.remainingShortage, 1);
  assert.equal(material.addableShortage, 0);

  planning.addShortagesToCart();
  material = planning.calculateMaterials().materials[0];
  assert.equal(material.cart.planning, 1);
  assert.equal(material.remainingShortage, 1);
  assert.equal(material.addableShortage, 0);
});

test("chain, single-layer, and buy strategies stop at the intended depth", () => {
  runtime.state.initData_itemDetailMap = {
    ...runtime.state.initData_itemDetailMap,
    "/items/cabinet": { name: "Cabinet", isTradable: true },
  };
  runtime.state.initData_actionDetailMap = {
    ...runtime.state.initData_actionDetailMap,
    "/actions/crafting/cabinet": {
      hrid: "/actions/crafting/cabinet",
      name: "Cabinet",
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      inputItems: [{ itemHrid: "/items/board", count: 2 }],
      outputItems: [{ itemHrid: "/items/cabinet", count: 1 }],
    },
  };
  runtime.state.initData_characterItems = [];
  procurement.loadCharacterData("planning-strategies");
  const goal = planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/cabinet",
    target: 1,
    policy: "chain",
  });

  let result = planning.calculate();
  assert.ok(result.nodes.some((node) => node.itemHrid === "/items/board"));
  assert.equal(
    result.materials.find((row) => row.itemHrid === "/items/log").required,
    4,
  );

  planning.setGoalPolicy(goal.id, "single");
  result = planning.calculate();
  assert.equal(
    result.materials.find((row) => row.itemHrid === "/items/board").required,
    2,
  );
  assert.equal(
    result.steps.some((step) => step.itemHrid === "/items/board"),
    false,
  );

  planning.setGoalPolicy(goal.id, "buy");
  result = planning.calculate();
  assert.equal(result.steps.length, 0);
  assert.equal(result.nodes[0].policy, "buy");
  assert.equal(result.materials[0].itemHrid, "/items/cabinet");
});

test("shared inventory is assigned to buy branches before crafting branches", () => {
  runtime.state.initData_houseRoomDetailMap = {
    ...runtime.state.initData_houseRoomDetailMap,
    "/house_rooms/chain_room": {
      name: "Chain room",
      upgradeCostsMap: {
        1: [{ itemHrid: "/items/board", count: 3 }],
      },
    },
    "/house_rooms/buy_room": {
      name: "Buy room",
      upgradeCostsMap: {
        1: [{ itemHrid: "/items/board", count: 3 }],
      },
    },
  };
  runtime.state.initData_characterHouseRoomMap = {
    "/house_rooms/chain_room": {
      houseRoomHrid: "/house_rooms/chain_room",
      level: 0,
    },
    "/house_rooms/buy_room": {
      houseRoomHrid: "/house_rooms/buy_room",
      level: 0,
    },
  };
  runtime.state.initData_characterItems = [
    {
      id: "three-boards",
      itemHrid: "/items/board",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 3,
    },
  ];
  procurement.loadCharacterData("planning-branch-allocation");
  const chainGoal = planning.upsertGoal({
    kind: "house",
    targetHrid: "/house_rooms/chain_room",
    target: 1,
    policy: "chain",
  });
  const buyGoal = planning.upsertGoal({
    kind: "house",
    targetHrid: "/house_rooms/buy_room",
    target: 1,
    policy: "buy",
  });
  planning.setNodePolicy(chainGoal.id, "/items/board", "single");
  planning.setGoalPolicy(chainGoal.id, "chain");
  assert.equal(planning.getNodePolicy(chainGoal.id, "/items/board"), "chain");

  const result = planning.calculate();
  const board = result.nodes.find((node) => node.itemHrid === "/items/board");
  const buyBranch = board.branches.find(
    (branch) => branch.goalId === buyGoal.id,
  );
  const chainBranch = board.branches.find(
    (branch) => branch.goalId === chainGoal.id,
  );
  assert.equal(board.policy, "mixed");
  assert.equal(buyBranch.inventoryUsed, 3);
  assert.equal(chainBranch.inventoryUsed, 0);
  assert.equal(
    result.materials.find((row) => row.itemHrid === "/items/log").required,
    6,
  );
});

test("mixed shared items expand to explicit per-house policies", () => {
  runtime.state.initData_characterItems = [];
  procurement.loadCharacterData("planning-explicit-house-branches");
  const singleGoal = planning.upsertGoal({
    kind: "house",
    targetHrid: "/house_rooms/chain_room",
    target: 1,
    policy: "single",
  });
  const buyGoal = planning.upsertGoal({
    kind: "house",
    targetHrid: "/house_rooms/buy_room",
    target: 1,
    policy: "buy",
  });

  const decisions = planning.calculateDecisions();
  const board = decisions.nodes.find(
    (node) => node.itemHrid === "/items/board",
  );
  assert.equal(board.policy, "mixed");
  assert.deepEqual(
    board.branches.map((branch) => [branch.goalId, branch.policy]),
    [
      [buyGoal.id, "buy"],
      [singleGoal.id, "single"],
    ].sort(([left], [right]) => left.localeCompare(right)),
  );
  assert.equal(
    board.branches.some((branch) => branch.policy === "mixed"),
    false,
  );

  const materials = planning.calculateMaterials().materials;
  assert.equal(
    materials.find((row) => row.itemHrid === "/items/board").required,
    3,
  );
  assert.equal(
    materials.find((row) => row.itemHrid === "/items/log").required,
    6,
  );
});

test("planning expands shop exchanges and shares co-products", () => {
  runtime.state.initData_itemDetailMap = {
    ...runtime.state.initData_itemDetailMap,
    "/items/token": { name: "Token", isTradable: false },
    "/items/shop_goal": { name: "Shop Goal", isTradable: false },
    "/items/alpha": { name: "Alpha", isTradable: false },
    "/items/beta": { name: "Beta", isTradable: false },
  };
  runtime.state.initData_actionDetailMap = {
    ...runtime.state.initData_actionDetailMap,
    "/actions/crafting/pair": {
      hrid: "/actions/crafting/pair",
      name: "Pair",
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      inputItems: [{ itemHrid: "/items/log", count: 1 }],
      outputItems: [
        { itemHrid: "/items/alpha", count: 1 },
        { itemHrid: "/items/beta", count: 1 },
      ],
    },
  };
  runtime.state.initData_shopItemDetailMap = {
    "/shop_items/shop_goal": {
      hrid: "/shop_items/shop_goal",
      itemHrid: "/items/shop_goal",
      itemCount: 2,
      costs: [{ itemHrid: "/items/token", count: 3 }],
    },
  };
  runtime.state.initData_characterItems = [];
  procurement.loadCharacterData("planning-routes");
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/shop_goal",
    target: 4,
  });
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/alpha",
    target: 1,
  });
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/beta",
    target: 1,
  });

  const result = planning.calculate();
  assert.equal(
    result.steps.find((step) => step.id === "/shop_items/shop_goal")
      .actionCount,
    2,
  );
  assert.equal(
    result.materials.find((material) => material.itemHrid === "/items/token")
      .required,
    6,
  );
  assert.equal(
    result.steps.find((step) => step.id === "/actions/crafting/pair")
      .actionCount,
    1,
  );
  assert.equal(
    result.materials.find((material) => material.itemHrid === "/items/log")
      .required,
    1,
  );
});

test("planning reports recipe cycles as base materials", () => {
  runtime.state.initData_itemDetailMap = {
    ...runtime.state.initData_itemDetailMap,
    "/items/cycle_a": { name: "Cycle A", isTradable: false },
    "/items/cycle_b": { name: "Cycle B", isTradable: false },
  };
  runtime.state.initData_actionDetailMap = {
    ...runtime.state.initData_actionDetailMap,
    "/actions/crafting/cycle_a": {
      hrid: "/actions/crafting/cycle_a",
      name: "Cycle A",
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      inputItems: [{ itemHrid: "/items/cycle_b", count: 1 }],
      outputItems: [{ itemHrid: "/items/cycle_a", count: 1 }],
    },
    "/actions/crafting/cycle_b": {
      hrid: "/actions/crafting/cycle_b",
      name: "Cycle B",
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      inputItems: [{ itemHrid: "/items/cycle_a", count: 1 }],
      outputItems: [{ itemHrid: "/items/cycle_b", count: 1 }],
    },
  };
  procurement.loadCharacterData("planning-cycle");
  planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/cycle_a",
    target: 1,
  });
  const result = planning.calculate();
  assert.equal(result.warnings[0].type, "cycle");
  assert.equal(result.materials[0].reasons.includes("cycle"), true);
});

function stock(name, count) {
  return {
    id: name,
    itemHrid: "/items/" + name,
    itemLocationHrid: "/item_locations/inventory",
    enhancementLevel: 0,
    count,
  };
}

test("two separate products pool inventory with housing, remain independent of additional purchases", () => {
  procurement.loadCharacterData("shared-products", [stock("log", 100)]);
  const one = planning.addCraftGoal("/actions/crafting/project-one", 80);
  const two = planning.addCraftGoal("/actions/crafting/project-two", 70);
  assert.equal(procurement.getCartItem("/items/log").quantity, 50);
  procurement.addToCart({ itemHrid: "/items/log", quantity: 20 });
  planning.recalculate();
  planning.addShortagesToCart();
  assert.equal(procurement.getCartItem("/items/log").quantity, 70);
  const room = "/house_rooms/storage";
  runtime.state.initData_houseRoomDetailMap[room] = {
    upgradeCostsMap: {
      1: [{ itemHrid: "/items/log", count: 10 }],
      2: [{ itemHrid: "/items/log", count: 20 }],
    },
  };
  const house = planning.upsertGoal({
    kind: "house",
    targetHrid: room,
    target: 2,
  });
  assert.equal(procurement.getCartItem("/items/log").quantity, 100);
  runtime.state.initData_characterHouseRoomMap[room] = { level: 1 };
  runtime.dispatchMessage({ type: "house_rooms_updated" });
  assert.equal(procurement.getCartItem("/items/log").quantity, 90);
  planning.updateGoal(house.id, { enabled: false });
  assert.equal(procurement.getCartItem("/items/log").quantity, 70);
  planning.updateGoal(two.id, { enabled: false });
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
  planning.removeGoal(one.id);
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
});

test("explicit crafting tracks production, not holding quantity, and merges additional requests", () => {
  procurement.loadCharacterData("fresh-output", [stock("board", 3)]);
  const goal = planning.addCraftGoal("/actions/crafting/board", 10);
  assert.equal(planning.calculate().steps[0].actionCount, 10);
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
  planning.setNodePolicy(goal.id, "/items/log", "buy");
  procurement.emit("production:completed", {
    actionHrid: goal.actionHrid,
    count: 4,
  });
  assert.equal(planning.calculate().steps[0].actionCount, 6);
  planning.addCraftGoal(goal.actionHrid, 10);
  assert.equal(planning.getGoals().length, 1);
  assert.equal(planning.getGoals()[0].target, 20);
  assert.equal(planning.getGoals()[0].progress, 4);
  assert.equal(planning.getNodePolicy(goal.id, "/items/log"), "buy");
  assert.equal(planning.calculate().steps[0].actionCount, 16);
  planning.updateGoal(goal.id, { target: 12 });
  assert.equal(planning.calculate().steps[0].actionCount, 8);
  procurement.loadCharacterData("fresh-output", [stock("board", 7)]);
  assert.equal(planning.getGoals()[0].progress, 4);
  assert.equal(procurement.getCartItem("/items/log").quantity, 16);
  procurement.emit("production:completed", {
    actionHrid: goal.actionHrid,
    count: 8,
  });
  assert.equal(planning.calculate().steps.length, 0);
});

test("crafting reserves only once and consumption plus progress do not add another top-up", () => {
  procurement.loadCharacterData("goal-with-threshold", [stock("log", 100)]);
  const goal = planning.addCraftGoal("/actions/crafting/project-one", 80);
  procurement.addToCart({ itemHrid: "/items/log", quantity: 20 });
  procurement.updateCartItem("/items/log", 0, { starred: true, threshold: 50 });
  assert.equal(procurement.getCartItem("/items/log").quantity, 50);
  assert.equal(procurement.getCartAllocationSummary("/items/log").reserve, 30);
  procurement.emit("production:completed", {
    actionHrid: goal.actionHrid,
    count: 10,
  });
  procurement.applyInventoryUpdates([stock("log", 90)]);
  assert.equal(procurement.getCartItem("/items/log").quantity, 50);
  procurement.updateCartItem("/items/log", 0, { threshold: 0 });
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
});

test("default train follows upgrade inputs, puts shared pre-requisites first and honors mixed choices", () => {
  const actions = { ...runtime.state.initData_actionDetailMap };
  for (const [name, quantity] of [
    ["coat", 3],
    ["apron", 2],
  ]) {
    const hrid = "/actions/crafting/" + name;
    actions[hrid] = {
      hrid,
      type: "/action_types/crafting",
      name,
      baseTimeCost: 10_000_000_000,
      upgradeItemHrid: "/items/board",
      inputItems: [{ itemHrid: "/items/board", count: quantity - 1 }],
      outputItems: [{ itemHrid: "/items/" + name, count: 1 }],
    };
  }
  runtime.state.initData_actionDetailMap = actions;
  procurement.loadCharacterData("order", [stock("board", 10)]);
  const first = planning.addCraftGoal("/actions/crafting/coat", 10);
  const second = planning.addCraftGoal("/actions/crafting/apron", 10);
  const steps = () =>
    planning.calculate().steps.map((x) => [x.itemHrid, x.actionCount]);
  assert.deepEqual(steps(), [
    ["/items/board", 40],
    ["/items/coat", 10],
    ["/items/apron", 10],
  ]);
  assert.equal(procurement.getCartItem("/items/log").quantity, 80);
  planning.moveGoal(second.id, -1);
  assert.deepEqual(steps(), [
    ["/items/board", 40],
    ["/items/apron", 10],
    ["/items/coat", 10],
  ]);
  procurement.applyInventoryUpdates([stock("board", 0)]);
  planning.setNodePolicy(second.id, "/items/board", "buy");
  assert.deepEqual(steps(), [
    ["/items/apron", 10],
    ["/items/board", 30],
    ["/items/coat", 10],
  ]);
  assert.equal(procurement.getCartItem("/items/board").quantity, 20);
  assert.equal(procurement.getCartItem("/items/log").quantity, 60);
  assert.equal(planning.getNodePolicy(first.id, "/items/board"), "train");
});

test("finished units also satisfy a holding goal and the minimum stock", () => {
  procurement.loadCharacterData("finished-units", [stock("board", 3)]);
  procurement.addToCart({ itemHrid: "/items/board", quantity: 1 });
  procurement.updateCartItem("/items/board", 0, {
    starred: true,
    threshold: 10,
  });
  const goal = planning.addCraftGoal("/actions/crafting/board", 10);
  assert.equal(procurement.getCartItem("/items/board").quantity, 1);
  const hold = planning.upsertGoal({
    kind: "item",
    targetHrid: "/items/board",
    target: 10,
    policy: "buy",
  });
  assert.equal(procurement.getCartItem("/items/board").quantity, 1);
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
  assert.equal(
    planning.calculate().materials.find((m) => m.itemHrid === "/items/board")
      .projectedStock,
    13,
  );
  planning.updateGoal(hold.id, { target: 15 });
  assert.equal(procurement.getCartItem("/items/board").quantity, 3);
  procurement.updateCartItem("/items/board", 0, { threshold: 16 });
  assert.equal(procurement.getCartItem("/items/board").quantity, 4);
  planning.updateGoal(goal.id, { enabled: false });
  assert.equal(procurement.getCartItem("/items/board").quantity, 14);
});

test("paused goals only accept progress from actions already queued at pause", () => {
  procurement.loadCharacterData("paused-queue", [stock("log", 20)]);
  const goal = planning.addCraftGoal("/actions/crafting/board", 10);
  const previousQueue = runtime.state.currentActionsHridList;
  try {
    runtime.state.currentActionsHridList = [
      { id: 15, actionHrid: goal.actionHrid },
    ];
    planning.updateGoal(goal.id, { enabled: false });
    for (const id of [16, 15]) {
      procurement.emit("production:completed", {
        actionHrid: goal.actionHrid,
        count: 3,
        payload: { endCharacterAction: { id } },
      });
      assert.equal(planning.getGoals()[0].progress, id === 15 ? 3 : 0);
    }
    planning.updateGoal(goal.id, { enabled: true });
    assert.equal(planning.calculate().steps[0].actionCount, 7);
  } finally {
    runtime.state.currentActionsHridList = previousQueue;
  }
});

test("migration keeps a stock goal distinct from a request to craft ten more", () => {
  const id = "stock-versus-production";
  localStorage.setItem(
    "MWITools_procurement_v1:production:" + id,
    JSON.stringify({
      version: 3,
      planning: {
        goals: [
          {
            kind: "item",
            targetHrid: "/items/board",
            target: 10,
            policy: "chain",
          },
        ],
      },
    }),
  );
  procurement.loadCharacterData(id, [stock("board", 3)]);
  assert.equal(planning.calculate().steps[0].actionCount, 7);
  assert.equal(procurement.getCartItem("/items/log").quantity, 14);
  planning.addCraftGoal("/actions/crafting/board", 10);
  assert.equal(planning.calculate().steps[0].actionCount, 10);
  assert.equal(procurement.getCartItem("/items/log").quantity, 20);
});
