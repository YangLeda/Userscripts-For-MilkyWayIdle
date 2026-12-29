import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const { window } = new JSDOM("<!doctype html><body></body>", {
  url: "https://test.milkywayidle.com/",
  pretendToBeVisual: true,
});
Object.assign(globalThis, {
  window,
  document: window.document,
  localStorage: window.localStorage,
  location: window.location,
  Event: window.Event,
  MutationObserver: window.MutationObserver,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
});

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/game-data.js");
await import("../src/core/state.js");
await import("../src/core/market.js");
await import("../src/core/action-projection.js");
await import("../src/core/message-state.js");
await import("../src/core/procurement.js");
await import("../src/core/planning.js");
await import("../src/core/train-planning.js");
await import("../src/features/semi-auto-train.js");

const { api, state } = runtime;
const { planning, procurement, semiAutoTrain } = api;
const base = "/actions/crafting/base";
const first = "/actions/crafting/first";
const second = "/actions/crafting/second";
const raw = "/items/log";
const frame = () =>
  new Promise((resolve) => globalThis.requestAnimationFrame(resolve));

function updateQueue(...endCharacterActions) {
  const payload = { type: "actions_updated", endCharacterActions };
  api.applyGameMessage(payload);
  runtime.dispatchMessage(payload);
}

function stack(name, count) {
  return {
    id: name,
    itemHrid: "/items/" + name,
    itemLocationHrid: "/item_locations/inventory",
    count,
  };
}

test.beforeEach((t) => {
  runtime.config.isZH = false;
  Object.assign(state, {
    initData_characterItems: [],
    initData_characterSkills: [],
    initData_actionTypeDrinkSlotsMap: {},
    currentEquipmentMap: {},
    actionTypeBuffSources: {},
    currentActionsHridList: [],
    initData_shopItemDetailMap: {},
    initData_itemDetailMap: Object.fromEntries(
      ["base", "first", "second", "log"].map((name) => [
        "/items/" + name,
        { name, isTradable: true },
      ]),
    ),
    initData_actionDetailMap: Object.fromEntries(
      [base, first, second].map((hrid) => [
        hrid,
        {
          hrid,
          type: "/action_types/crafting",
          name: hrid.split("/").at(-1),
          baseTimeCost: 10_000_000_000,
          upgradeItemHrid: hrid === base ? null : "/items/base",
          inputItems: [{ itemHrid: raw, count: 1 }],
          outputItems: [
            { itemHrid: "/items/" + hrid.split("/").at(-1), count: 1 },
          ],
        },
      ]),
    ),
  });
  api.getTeaBuffsByActionHrid = () => ({ lessResource: 0 });
  api.getToolsSpeedBuffByActionHrid = () => 0;
  api.getTotalEffiPercentage = () => 0;
  procurement.setSetting("safetyLevel", "off");
  procurement.loadCharacterData(t.name, []);
});

test.afterEach(() => {
  semiAutoTrain.cancel();
  document.body.replaceChildren();
});

test("two independent goals share one base stop, one stock pool and one reconciled cart", async () => {
  procurement.applyInventoryUpdates([stack("base", 4)]);
  planning.addCraftGoal(first, 10);
  const last = planning.addCraftGoal(second, 10);
  procurement.addToCart({ itemHrid: raw, quantity: 3 });
  const route = [];
  const actions = {
    navigateAction(hrid) {
      route.push(hrid);
      return true;
    },
  };
  assert.equal(
    api.startUnifiedTrain(planning.calculate().steps, actions),
    true,
  );
  const snapshot = api.getUnifiedTrainState();
  assert.deepEqual(
    snapshot.steps.map((s) => [s.actionHrid, s.count]),
    [
      [base, 16],
      [first, 10],
      [second, 10],
    ],
  );
  assert.equal(snapshot.steps[0].sourceIds.length, 2);
  assert.equal(procurement.getCartItem(raw).quantity, 39);
  semiAutoTrain.addCurrentStepToCart();
  semiAutoTrain.addCurrentStepToCart();
  assert.equal(procurement.getCartItem(raw).quantity, 39);
  assert.equal(procurement.getCartAllocationSummary(raw).manual, 3);
  planning.moveGoal(last.id, -1);
  await frame();
  assert.deepEqual(
    api.getUnifiedTrainState().steps.map((s) => s.actionHrid),
    [base, second, first],
  );
  assert.deepEqual(route, [base]);
  planning.updateGoal(last.id, { enabled: false });
  await frame();
  assert.deepEqual(
    api.getUnifiedTrainState().steps.map((s) => [s.actionHrid, s.count]),
    [
      [base, 6],
      [first, 10],
    ],
  );
  assert.equal(api.stopUnifiedTrain(), true);
  assert.equal(api.getUnifiedTrainState(), null);
  assert.equal(planning.getGoals().length, 2);
  assert.equal(procurement.getCartItem(raw).quantity, 19);
});

test("queue confirmation handles a shorter submission and resumes only missing actions", async () => {
  planning.addCraftGoal(first, 10);
  const route = [];
  const actions = {
    navigateAction(hrid) {
      route.push(hrid);
      return true;
    },
  };
  const steps = planning.calculate().steps;
  updateQueue({ id: "old", actionHrid: base, maxCount: 6, currentCount: 2 });
  assert.equal(api.getUnifiedQueuedCount(base), 4);
  assert.equal(api.startUnifiedTrain(steps, actions), true);
  assert.equal(api.getUnifiedTrainState().steps[0].count, 6);
  assert.equal(
    semiAutoTrain.notifyQueued({ actionHrid: base, input: { value: "2" } }),
    true,
  );
  updateQueue({
    id: "other",
    actionHrid: "/actions/crafting/other",
    maxCount: 7,
  });
  await frame();
  assert.equal(api.getUnifiedTrainState().index, 0);
  updateQueue({ id: "old", maxCount: 8 });
  await frame();
  assert.equal(api.getUnifiedTrainState().steps[0].count, 4);
  assert.equal(api.getUnifiedTrainState().index, 0);
  semiAutoTrain.notifyQueued({ actionHrid: base, input: { value: "4" } });
  updateQueue({ id: "new", actionHrid: base, maxCount: 4, currentCount: 0 });
  await frame();
  assert.equal(api.getUnifiedTrainState().index, 1);
  assert.deepEqual(route, [base, first]);
  assert.equal(api.stopUnifiedTrain(), true);
  assert.equal(api.getUnifiedQueuedCount(base), 10);
  assert.equal(api.startUnifiedTrain(steps, actions), true);
  assert.deepEqual(
    api.getUnifiedTrainState().steps.map((s) => s.actionHrid),
    [first],
  );
  assert.equal(api.returnToUnifiedTrain(), true);
  assert.deepEqual(route, [base, first, first, first]);
  semiAutoTrain.notifyQueued({ actionHrid: first, input: { value: "10" } });
  updateQueue({
    id: "final",
    actionHrid: first,
    maxCount: 10,
    currentCount: 0,
  });
  await frame();
  assert.equal(api.getUnifiedTrainState(), null);
  assert.equal(api.startUnifiedTrain(steps, actions), false);
  assert.equal(planning.getGoals()[0].progress, 0);
  assert.equal(steps[0].actionCount, 10);
  updateQueue({ id: "new", isDone: true });
  assert.equal(api.startUnifiedTrain(steps, actions), true);
  assert.equal(api.getUnifiedTrainState().steps[0].count, 4);
});

test("external queue edits resize a later station, restore a removed prerequisite and deduplicate return", async () => {
  planning.addCraftGoal(first, 10);
  const route = [];
  api.startUnifiedTrain(planning.calculate().steps, {
    navigateAction(hrid) {
      route.push(hrid);
      return true;
    },
  });
  const pending = () => {
    const train = api.getUnifiedTrainState();
    return train.steps.slice(train.index).map((s) => [s.actionHrid, s.count]);
  };
  semiAutoTrain.notifyQueued({ actionHrid: base, input: { value: "10" } });
  updateQueue({ id: "later", actionHrid: first, maxCount: 6 });
  await frame();
  assert.deepEqual(pending(), [
    [base, 10],
    [first, 4],
  ]);
  updateQueue({ id: "early", actionHrid: base, maxCount: 10 });
  await frame();
  assert.deepEqual(pending(), [[first, 4]]);
  updateQueue({ id: "later", maxCount: 8 });
  // Returning before the next animation frame must read the new count.
  assert.equal(api.returnToUnifiedTrain(), true);
  assert.deepEqual(pending(), [[first, 2]]);
  updateQueue({ id: "early", isDone: true });
  await frame();
  assert.deepEqual(pending(), [
    [base, 10],
    [first, 2],
  ]);
  assert.equal(api.getUnifiedTrainState().steps.length, 2);
  updateQueue({ id: "later", maxCount: 10 });
  await frame();
  assert.deepEqual(pending(), [[base, 10]]);
  updateQueue({ id: "replacement", actionHrid: base, maxCount: 10 });
  await frame();
  assert.equal(api.getUnifiedTrainState(), null);
  assert.deepEqual(route, [base, first, first, base]);
  assert.equal(planning.getGoals()[0].progress, 0);
});

function completeAction(endCharacterAction, endCharacterItems) {
  const payload = {
    type: "action_completed",
    endCharacterAction,
    endCharacterItems,
  };
  api.applyGameMessage(payload);
  runtime.dispatchMessage(payload);
}

test("legacy projects claim matching runs first in both the queue and completed output", async () => {
  const legacy = procurement.createPlan(base, 6);
  const disabled = procurement.createPlan(base, 2);
  procurement.updatePlan(disabled.id, { enabled: false });
  planning.addCraftGoal(base, 10);
  updateQueue({ id: "run", actionHrid: base, maxCount: 6, currentCount: 0 });
  assert.equal(api.getUnifiedQueuedCount(base), 0);
  api.startUnifiedTrain(planning.calculate().steps, {
    navigateAction: () => true,
  });
  assert.equal(api.getUnifiedTrainState().steps[0].count, 10);
  semiAutoTrain.notifyQueued({ actionHrid: base, input: { value: "4" } });
  updateQueue({ id: "run", maxCount: 10 });
  await frame();
  assert.equal(api.getUnifiedQueuedCount(base), 4);
  assert.equal(api.getUnifiedTrainState().steps[0].count, 6);
  completeAction({ id: "run", actionHrid: base, currentCount: 3 }, [
    stack("base", 3),
  ]);
  await frame();
  assert.equal(api.getUnifiedQueuedCount(base), 4);
  assert.equal(planning.getGoals()[0].progress, 0);
  completeAction({ id: "run", actionHrid: base, currentCount: 8 }, [
    stack("base", 8),
  ]);
  await frame();
  assert.equal(
    procurement.getPlans().find((p) => p.id === legacy.id).progress,
    6,
  );
  assert.equal(planning.getGoals()[0].progress, 2);
  assert.equal(api.getUnifiedQueuedCount(base), 2);
  assert.equal(api.getUnifiedTrainState().steps[0].count, 6);
  updateQueue({ id: "run", maxCount: 16 });
  await frame();
  assert.equal(api.getUnifiedTrainState(), null);
  assert.equal(api.startUnifiedTrain(planning.calculate().steps), false);
});

test("a prerequisite completing alongside its queue removal never reopens the stop", async () => {
  planning.addCraftGoal(first, 10);
  updateQueue({ id: "run", actionHrid: base, maxCount: 10, currentCount: 0 });
  const route = [];
  api.startUnifiedTrain(planning.calculate().steps, {
    navigateAction(hrid) {
      route.push(hrid);
      return true;
    },
  });
  completeAction({ id: "run", actionHrid: base, currentCount: 3 }, [
    stack("base", 3),
  ]);
  await frame();
  assert.deepEqual(route, [first]);
  updateQueue({ id: "run", isDone: true });
  completeAction({ id: "run", actionHrid: base, currentCount: 10 }, [
    stack("base", 10),
  ]);
  await frame();
  assert.deepEqual(route, [first]);
  assert.equal(api.getUnifiedTrainState().steps[0].actionHrid, first);
});

test("a shop bundle waits for all its units and changing characters ends only the old guidance", () => {
  state.initData_shopItemDetailMap = {
    packs: {
      hrid: "/shop_items/pack",
      itemHrid: "/items/base",
      outputCount: 3,
      costs: [{ itemHrid: "/items/coin", count: 1 }],
    },
  };
  planning.addCraftGoal(first, 6);
  const visited = [];
  assert.equal(
    api.startUnifiedTrain(planning.calculate().steps, {
      navigateShop(step) {
        visited.push([step.shopHrid, step.count]);
        return true;
      },
      navigateAction(hrid) {
        visited.push(hrid);
        return true;
      },
    }),
    true,
  );
  assert.deepEqual(visited, [["/shop_items/pack", 2]]);
  procurement.applyInventoryUpdates([stack("base", 3)]);
  assert.equal(api.getUnifiedTrainState().index, 0);
  procurement.applyInventoryUpdates([stack("base", 6)]);
  assert.equal(api.getUnifiedTrainState().index, 1);
  assert.equal(visited[1], first);
  procurement.loadCharacterData("next-character", []);
  assert.equal(api.getUnifiedTrainState(), null);
});

test("starting in the native panel creates a goal once and resuming never appends a second batch", async (t) => {
  const opened = [];
  api.openUnifiedPanel = (...args) => opened.push(args);
  api.resolveProductionAction = () => base;
  runtime.features.register({ id: "procurementAssistant", initialize() {} });
  t.after(async () => {
    await runtime.features.disable("semiAutoTrain");
    delete api.openUnifiedPanel;
    delete api.resolveProductionAction;
  });
  document.body.innerHTML = `
    <div class="GamePage_gamePage__test"></div>
    <div class="SkillActionDetail_regularComponent__test">
      <div class="SkillActionDetail_maxActionCountInput__test"><input value="7"></div>
      <div class="SkillActionDetail_buttonsContainer__test"><button>Add to queue</button></div>
    </div>`;
  document.querySelector(".GamePage_gamePage__test").__reactFiber$test = {
    stateNode: { handleGoToActionTypeDetail() {} },
  };
  await runtime.features.handleCharacterData({
    character: { id: "train-user" },
  });
  document.querySelector(".mwi-train-button[data-kind=start]").click();
  await frame();
  assert.deepEqual(opened, [["train", false]]);
  assert.equal(api.getUnifiedTrainState().steps[0].count, 7);
  document.querySelector(".mwi-train-button[data-kind=cancel]").click();
  await frame();
  const resume = document.querySelector(".mwi-train-button[data-kind=start]");
  assert.match(resume.textContent, /Resume train/);
  resume.click();
  assert.equal(planning.getGoals()[0].target, 7);
  assert.equal(api.getUnifiedTrainState().steps[0].count, 7);
  api.stopUnifiedTrain();
  planning.removeGoal(planning.getGoals()[0].id);
  planning.addCraftGoal(first, 5);
  await frame();
  document.querySelector(".mwi-train-button[data-kind=start]").click();
  assert.deepEqual(
    planning.getGoals().map((goal) => goal.actionHrid),
    [first],
  );
  assert.equal(api.getUnifiedTrainState().steps[0].count, 5);
  const notifications = [];
  t.after(
    procurement.on("train:change", (value) => notifications.push(value?.index)),
  );
  // A native loadout selection replaces the controls before the server
  // acknowledges the request. One queue confirmation must move just once.
  const panel = document.querySelector(
    ".SkillActionDetail_regularComponent__test",
  );
  const replacement = panel.cloneNode(true);
  panel.replaceWith(replacement);
  replacement
    .querySelector(".SkillActionDetail_buttonsContainer__test > button")
    .click();
  assert.equal(api.getUnifiedTrainState().index, 0);
  updateQueue({
    id: "base-count",
    actionHrid: base,
    currentCount: 0,
    maxCount: 5,
  });
  await frame();
  assert.deepEqual(notifications, [1]);
  assert.equal(api.getUnifiedQueuedCount(base), 5);
  assert.equal(api.getUnifiedTrainState().steps[1].actionHrid, first);
  updateQueue({ id: "base-count", maxCount: 5 });
  await frame();
  assert.equal(api.getUnifiedTrainState().index, 1);
  assert.equal(planning.getGoals()[0].target, 5);
  assert.equal(planning.getGoals()[0].progress, 0);
  api.stopUnifiedTrain();
  updateQueue({ id: "base-count", isDone: true });
  assert.equal(api.getUnifiedQueuedCount(base), 0);
  assert.equal(notifications.at(-1), undefined);
});

test("stopping at four of ten preserves supplies and only resumes unqueued work", async () => {
  const nav = { navigateAction: () => true };
  planning.addCraftGoal(base, 10);
  const start = () => api.startUnifiedTrain(planning.calculate().steps, nav);
  assert.equal(start(), true);
  updateQueue({ id: 614, actionHrid: base, maxCount: 6, currentCount: 0 });
  const completed = {
    type: "action_completed",
    endCharacterAction: { id: 614, actionHrid: base, currentCount: 4 },
    endCharacterItems: [stack("base", 4)],
  };
  api.applyGameMessage(completed);
  runtime.dispatchMessage(completed);
  await frame();
  assert.equal(api.stopUnifiedTrain(), true);
  const goal = planning.getGoals()[0];
  assert.deepEqual([goal.enabled, goal.progress, goal.target], [true, 4, 10]);
  assert.equal(procurement.getCartItem(raw).quantity, 6);
  assert.equal(api.getUnifiedQueuedCount(base), 2);
  assert.equal(start(), true);
  assert.equal(api.getUnifiedTrainState().steps[0].count, 4);
  assert.equal(planning.getGoals()[0].target, 10);
});
