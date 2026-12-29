import { runtime } from "./runtime.js";
import { itemName } from "./localization.js";

const MAX_DEPTH = 40;
const EPSILON = 1e-9;
const POLICIES = new Set(["train", "chain", "single", "buy"]);
const procurement = runtime.api.procurement;

let calculationRevision = 0;
let calculationCount = 0;
let cachedRevision = -1;
let cachedResult = null;
let lastResult = null;
let lastCalculatedAt = null;
let publishing = false;
let recipeCache = new Map();

function positiveInteger(value, fallback = 1) {
  const number = Math.ceil(Number(value) || 0);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function normalizePolicy(value, fallback = "chain") {
  if (value === "produce") return "chain";
  if (value === "acquire") return "buy";
  return POLICIES.has(value) ? value : fallback;
}

function maxHouseLevel(houseRoomHrid) {
  const levels = Object.keys(
    runtime.state.initData_houseRoomDetailMap?.[houseRoomHrid]
      ?.upgradeCostsMap ?? {},
  )
    .map(Number)
    .filter((level) => Number.isFinite(level));
  return levels.length ? Math.max(...levels) : 0;
}

function normalizeGoal(value) {
  const kind = ["house", "craft"].includes(value?.kind) ? value.kind : "item";
  const targetHrid = String(value?.targetHrid ?? value?.hrid ?? "").trim();
  if (!targetHrid) return null;
  const maximum = kind === "house" ? maxHouseLevel(targetHrid) : Infinity;
  // Do not drop saved rooms before the game has finished sending its catalogue.
  if (
    kind === "house" &&
    maximum <= 0 &&
    runtime.state.initData_houseRoomDetailMap?.[targetHrid]
  )
    return null;
  const target = Math.min(positiveInteger(value?.target), maximum || Infinity);
  return {
    id: value?.id ?? `${kind}:${targetHrid}`,
    kind,
    targetHrid,
    target,
    ...(kind === "craft"
      ? {
          actionHrid: value.actionHrid,
          progress: Math.max(0, Number(value.progress) || 0),
          ...(value.enabled === false && Array.isArray(value.queuedIds)
            ? { queuedIds: value.queuedIds.map(String) }
            : {}),
        }
      : {}),
    policy: normalizePolicy(
      value?.policy,
      kind === "craft" ? "train" : "chain",
    ),
    enabled: value?.enabled !== false,
    createdAt: value?.createdAt ?? new Date().toISOString(),
    updatedAt: value?.updatedAt ?? new Date().toISOString(),
  };
}

function normalizeOverrides(value) {
  const result = {};
  for (const [goalId, entries] of Object.entries(value ?? {})) {
    if (!entries || typeof entries !== "object") continue;
    const normalized = {};
    for (const [itemHrid, policy] of Object.entries(entries)) {
      const item = procurement.normalizeItemHrid(itemHrid);
      if (item) normalized[item] = normalizePolicy(policy);
    }
    if (Object.keys(normalized).length) result[goalId] = normalized;
  }
  return result;
}

function getState() {
  const value = procurement.getPlanningData();
  return {
    goals: (value.goals ?? []).map(normalizeGoal).filter(Boolean),
    overrides: normalizeOverrides(value.overrides),
    defaults: {
      item: normalizePolicy(value.defaults?.item),
      house: normalizePolicy(value.defaults?.house),
    },
  };
}

function invalidate() {
  calculationRevision += 1;
  cachedResult = null;
  recipeCache = new Map();
}

function saveState(state, reason) {
  return procurement.setPlanningData(state, reason);
}

function getGoals() {
  return getState().goals;
}

// A native production input counts actions. The planner's item picker counts
// finished units. Keep both entry points in units once the goal has been saved.
function addCraftGoal(actionHrid, count, { units = false, itemHrid } = {}) {
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  const output = runtime.api
    .getExpectedOutputs?.(detail)
    ?.find((row) => !itemHrid || row.itemHrid === itemHrid);
  const targetHrid = procurement.normalizeItemHrid(output?.itemHrid);
  const amount = positiveInteger(count, 0);
  if (!detail || !targetHrid || !amount || !(output.count > 0)) return null;
  const state = getState();
  const previous = state.goals.find(
    (g) => g.kind === "craft" && g.targetHrid === targetHrid,
  );
  const add = units ? amount : Math.ceil(amount * output.count - EPSILON);
  const total = (previous?.target ?? 0) + add;
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  const goal = normalizeGoal({
    kind: "craft",
    actionHrid,
    targetHrid,
    policy: "train",
    ...previous,
    target: total,
    enabled: true,
    updatedAt: new Date().toISOString(),
  });
  if (previous) state.goals[state.goals.indexOf(previous)] = goal;
  else state.goals.push(goal);
  saveState(state, "goal");
  return goal;
}

function recordCraftProgress({ actionHrid, count, payload }) {
  if (!(count > 0)) return;
  const state = getState();
  const completedId =
    payload?.endCharacterAction?.id ??
    payload?.characterAction?.id ??
    payload?.id;
  const goal = state.goals.find(
    (g) =>
      g.kind === "craft" &&
      (g.enabled ||
        (completedId != null && g.queuedIds?.includes(String(completedId)))) &&
      g.actionHrid === actionHrid &&
      g.progress < g.target,
  );
  if (!goal) return;
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  const output = runtime.api
    .getExpectedOutputs?.(detail)
    ?.find((row) => row.itemHrid === goal.targetHrid);
  if (!output) return;
  const received = payload?.endCharacterItems?.find(
    (row) =>
      row.itemHrid === goal.targetHrid &&
      row.itemLocationHrid === "/item_locations/inventory" &&
      !Number(row.enhancementLevel),
  );
  const delta =
    Number(received?.count) - procurement.getInventoryCount(goal.targetHrid, 0);
  const produced =
    delta > 0 ? delta : Math.max(1, Math.round(count * output.count));
  goal.progress = Math.min(goal.target, goal.progress + produced);
  goal.updatedAt = new Date().toISOString();
  saveState(state, "progress");
}

function moveGoal(id, direction) {
  const state = getState();
  const index = state.goals.findIndex((g) => g.id === id);
  const to = index + Math.sign(direction);
  if (index < 0 || to < 0 || to >= state.goals.length || index === to)
    return false;
  state.goals.splice(to, 0, ...state.goals.splice(index, 1));
  saveState(state, "order");
  return true;
}

function upsertGoal(value) {
  if (value?.kind === "craft")
    return addCraftGoal(value.actionHrid, value.target, {
      units: true,
      itemHrid: value.targetHrid,
    });
  const state = getState();
  const goal = normalizeGoal({
    ...value,
    policy:
      value?.policy ??
      state.defaults[value?.kind === "house" ? "house" : "item"],
  });
  if (!goal) return null;
  const index = state.goals.findIndex(
    (entry) => entry.kind === goal.kind && entry.targetHrid === goal.targetHrid,
  );
  if (index >= 0) {
    const previous = state.goals[index];
    goal.id = previous.id;
    goal.createdAt = previous.createdAt;
    if (value.policy == null) goal.policy = previous.policy;
    if (goal.policy !== previous.policy) delete state.overrides[goal.id];
    state.goals[index] = goal;
  } else {
    state.goals.push(goal);
  }
  saveState(state, "goal");
  return goal;
}

function updateGoal(id, patch) {
  const state = getState();
  const index = state.goals.findIndex((goal) => goal.id === id);
  if (index < 0) return false;
  const previous = state.goals[index];
  const next = normalizeGoal({
    ...previous,
    ...patch,
    id,
    updatedAt: new Date().toISOString(),
  });
  if (!next) return false;
  // Pausing supplies leaves accepted game actions running. Credit those IDs
  // only, so unrelated crafts made while paused do not advance this goal.
  if (previous.kind === "craft" && previous.enabled && !next.enabled) {
    next.queuedIds = (runtime.state.currentActionsHridList ?? [])
      .filter(
        (action) =>
          action.id != null &&
          action.actionHrid === previous.actionHrid &&
          !action.isDone,
      )
      .map((action) => String(action.id));
  }
  state.goals[index] = next;
  if (Object.hasOwn(patch ?? {}, "policy")) {
    delete state.overrides[id];
  }
  saveState(state, "goal");
  return true;
}

function removeGoal(id) {
  const state = getState();
  const next = state.goals.filter((goal) => goal.id !== id);
  if (next.length === state.goals.length) return false;
  state.goals = next;
  delete state.overrides[id];
  saveState(state, "goal");
  return true;
}

function getDefaultPolicy(kind) {
  return getState().defaults[kind === "house" ? "house" : "item"];
}

function setDefaultPolicy(kind, policy) {
  const normalizedKind = kind === "house" ? "house" : "item";
  const state = getState();
  state.defaults[normalizedKind] = normalizePolicy(policy);
  saveState(state, "default-policy");
  return true;
}

function getGoalPolicy(goalId) {
  return getState().goals.find((goal) => goal.id === goalId)?.policy ?? "chain";
}

function setGoalPolicy(goalId, policy) {
  return updateGoal(goalId, { policy: normalizePolicy(policy) });
}

function getNodePolicy(goalId, itemHrid) {
  const state = getState();
  const item = procurement.normalizeItemHrid(itemHrid);
  return (
    state.overrides[goalId]?.[item] ??
    state.goals.find((goal) => goal.id === goalId)?.policy ??
    "chain"
  );
}

function setNodePolicy(goalId, itemHrid, policy) {
  const item = procurement.normalizeItemHrid(itemHrid);
  const state = getState();
  if (!item || !state.goals.some((goal) => goal.id === goalId)) return false;
  state.overrides[goalId] = { ...(state.overrides[goalId] ?? {}) };
  if (policy == null || policy === "inherit") {
    delete state.overrides[goalId][item];
    if (!Object.keys(state.overrides[goalId]).length) {
      delete state.overrides[goalId];
    }
  } else {
    state.overrides[goalId][item] = normalizePolicy(policy);
  }
  saveState(state, "node-policy");
  return true;
}

function rows(value) {
  if (Array.isArray(value)) return value;
  if (value?.itemHrid || value?.hrid) return [value];
  return Object.entries(value ?? {}).map(([itemHrid, count]) => ({
    itemHrid,
    count: count?.count ?? count,
  }));
}

function shopRewards(detail) {
  const explicit =
    detail?.itemRewards ?? detail?.rewards ?? detail?.rewardItems;
  if (explicit) return rows(explicit);
  const itemHrid =
    detail?.itemHrid ?? detail?.rewardItemHrid ?? detail?.item?.itemHrid;
  return itemHrid
    ? [
        {
          itemHrid,
          count:
            detail?.outputCount ??
            detail?.itemCount ??
            detail?.rewardCount ??
            1,
        },
      ]
    : [];
}

function findShopRecipe(itemHrid) {
  const target = procurement.normalizeItemHrid(itemHrid);
  const matches = [];
  for (const [fallbackHrid, detail] of Object.entries(
    runtime.state.initData_shopItemDetailMap ?? {},
  )) {
    const outputCount = shopRewards(detail).reduce((sum, reward) => {
      const hrid = procurement.normalizeItemHrid(
        reward?.itemHrid ?? reward?.hrid,
      );
      return hrid === target
        ? sum + Math.max(0, Number(reward?.count) || 0)
        : sum;
    }, 0);
    const costs = rows(detail?.costs ?? detail?.costItems ?? detail?.cost)
      .map((cost) => ({
        itemHrid: procurement.normalizeItemHrid(cost?.itemHrid ?? cost?.hrid),
        count: Math.max(0, Number(cost?.count) || 0),
      }))
      .filter((cost) => cost.itemHrid && cost.count > 0);
    if (outputCount > 0 && costs.length) {
      matches.push({
        kind: "exchange",
        id: detail?.hrid ?? detail?.shopItemHrid ?? fallbackHrid,
        outputCount,
        costs,
      });
    }
  }
  matches.sort((left, right) => left.id.localeCompare(right.id));
  return matches[0] ?? null;
}

function findProductionRecipe(itemHrid, preferredAction) {
  const actionHrid =
    preferredAction ??
    runtime.api.resolveProductionActionByItemHrid?.(itemHrid);
  if (!actionHrid) return null;
  const profile = runtime.api.getActionProductionProfile?.(actionHrid);
  if (profile?.status !== "complete") return null;
  const target = procurement.normalizeItemHrid(itemHrid);
  const outputCount = (profile.outputs ?? []).reduce(
    (sum, output) =>
      procurement.normalizeItemHrid(output?.itemHrid) === target
        ? sum + Math.max(0, Number(output?.count) || 0)
        : sum,
    0,
  );
  if (outputCount <= 0) return null;
  const requirements = procurement.calculateRequirements(actionHrid, 1);
  return requirements.materials?.length
    ? {
        kind: "production",
        id: actionHrid,
        outputCount,
        profile,
      }
    : null;
}

function recipeFor(itemHrid, preferredAction) {
  if (preferredAction) return findProductionRecipe(itemHrid, preferredAction);
  const item = procurement.normalizeItemHrid(itemHrid);
  if (!recipeCache.has(item)) {
    recipeCache.set(item, findProductionRecipe(item) ?? findShopRecipe(item));
  }
  return recipeCache.get(item) ?? null;
}

function isCraftableItem(itemHrid) {
  const item = procurement.normalizeItemHrid(itemHrid);
  const actionHrid = runtime.api.resolveProductionActionByItemHrid?.(item);
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  return Boolean(actionHrid && runtime.api.getDirectInputs?.(detail)?.length);
}

function currentHouseLevel(houseRoomHrid) {
  const map = runtime.state.initData_characterHouseRoomMap ?? {};
  const direct = map[houseRoomHrid];
  if (direct) return Math.max(0, Number(direct.level) || 0);
  return Math.max(
    0,
    Number(
      Object.values(map).find((house) => house?.houseRoomHrid === houseRoomHrid)
        ?.level,
    ) || 0,
  );
}

function allocateProportionally(entries, available, field) {
  const total = entries.reduce((sum, entry) => sum + entry.remaining, 0);
  const used = Math.min(Math.max(0, available), total);
  if (used <= EPSILON || total <= EPSILON) return 0;
  let distributed = 0;
  entries.forEach((entry, index) => {
    const share =
      index === entries.length - 1
        ? used - distributed
        : Math.min(entry.remaining, (used * entry.remaining) / total);
    const applied = Math.max(0, Math.min(entry.remaining, share));
    entry[field] += applied;
    entry.remaining -= applied;
    distributed += applied;
  });
  return distributed;
}

function allocatePool(entries, available, field) {
  const buy = entries.filter(
    (entry) => entry.policy === "buy" && entry.remaining > EPSILON,
  );
  const other = entries.filter(
    (entry) => entry.policy !== "buy" && entry.remaining > EPSILON,
  );
  const buyUsed = allocateProportionally(buy, available, field);
  const otherUsed = allocateProportionally(other, available - buyUsed, field);
  return buyUsed + otherUsed;
}

function trainRecipe(itemHrid, recipe) {
  const train = runtime.api.trainPlanning;
  const upgrade = train?.findUpgradeActionToItem(itemHrid);
  if (upgrade)
    return findProductionRecipe(itemHrid, upgrade.actionHrid) ?? recipe;
  const offer = train?.findCoinShopOffer(itemHrid);
  const ask = Number(runtime.api.getAskPrice?.(itemHrid, 0));
  if (!offer || (ask > 0 && offer.unitPrice > ask)) return recipe;
  return {
    kind: "exchange",
    id: offer.shopHrid,
    outputCount: offer.rewardCount,
    costs: [
      { itemHrid: "/items/coin", count: offer.unitPrice * offer.rewardCount },
    ],
  };
}

// Traverse the actual recipe dependencies, then preserve player order among
// independent targets. The same produced item may feed several later steps.
function orderSteps(steps, goals) {
  const producers = new Map(steps.map((step) => [step.itemHrid, step]));
  const sorted = [],
    seen = new Set();
  function visit(step) {
    if (!step || seen.has(step.key)) return;
    seen.add(step.key);
    for (const input of step.inputs) {
      const producer = producers.get(input);
      if (
        producer &&
        [...producer.sourceIds].some((id) => step.sourceIds.has(id))
      )
        visit(producer);
    }
    sorted.push({
      ...step,
      inputs: [...step.inputs],
      sourceIds: [...step.sourceIds],
    });
  }
  for (const goal of goals) {
    for (const step of steps) if (step.sourceIds.has(goal.id)) visit(step);
  }
  return sorted;
}

function calculateFresh() {
  calculationCount += 1;
  const state = getState();
  const goals = state.goals.filter((goal) => goal.enabled);
  const craftActions = new Map(
    goals
      .filter((g) => g.kind === "craft")
      .map((g) => [g.targetHrid, g.actionHrid]),
  );
  const reserved = new Map();
  if (procurement.getSettings().autoRestockEnabled) {
    for (const row of procurement.getCartItems()) {
      if (row.starred && row.threshold > 0 && !row.enhancementLevel)
        reserved.set(row.itemHrid, row.threshold);
    }
  }
  const inventoryPool = new Map();
  const virtualPool = new Map();
  const retained = new Map();
  const decisions = new Map();
  const steps = new Map();
  const materials = new Map();
  const warnings = [];
  let pending = [];

  const supplyFor = (itemHrid) => {
    const owned =
      procurement.getProjectedInventoryCount?.(itemHrid, 0) ??
      procurement.getInventoryCount(itemHrid, 0);
    return {
      owned,
      projectInventory: procurement.getProjectReservedInventory(itemHrid, 0),
    };
  };

  const inventoryFor = (itemHrid) => {
    const key = procurement.itemKey(itemHrid, 0);
    if (!inventoryPool.has(key)) {
      const supply = supplyFor(itemHrid);
      inventoryPool.set(
        key,
        Math.max(0, supply.owned - supply.projectInventory),
      );
    }
    return inventoryPool.get(key) ?? 0;
  };

  const addPending = ({
    itemHrid,
    amount,
    goalId,
    inheritedPolicy,
    lineage,
    depth,
    fresh = false,
  }) => {
    const item = procurement.normalizeItemHrid(itemHrid);
    const count = Math.max(0, Number(amount) || 0);
    if (!item || count <= EPSILON) return;
    pending.push({
      itemHrid: item,
      amount: count,
      fresh,
      goalId,
      inheritedPolicy: normalizePolicy(inheritedPolicy),
      lineage: [...(lineage ?? [])],
      depth: Math.max(0, Number(depth) || 0),
    });
  };

  const recordDecision = (entry, recipe) => {
    if (!recipe) return;
    const decision = decisions.get(entry.itemHrid) ?? {
      itemHrid: entry.itemHrid,
      recipeKind: recipe.kind,
      outputCount: recipe.outputCount,
      policies: new Set(),
      branches: new Map(),
    };
    const branchKey = `${entry.goalId}\u0000${entry.policy}`;
    const branch = decision.branches.get(branchKey) ?? {
      goalId: entry.goalId,
      policy: entry.policy,
      requiredOutput: 0,
      inventoryUsed: 0,
      virtualUsed: 0,
      remaining: 0,
    };
    branch.requiredOutput += entry.amount;
    branch.inventoryUsed += entry.inventoryUsed;
    branch.virtualUsed += entry.virtualUsed;
    branch.remaining += entry.remaining;
    decision.policies.add(entry.policy);
    decision.branches.set(branchKey, branch);
    decisions.set(entry.itemHrid, decision);
  };

  const recordLeaf = (entry, reason) => {
    const material = materials.get(entry.itemHrid) ?? {
      itemHrid: entry.itemHrid,
      required: 0,
      inventoryUsed: 0,
      virtualUsed: 0,
      sourceIds: new Set(),
      lineages: new Set(),
      reasons: new Set(),
      branches: new Map(),
    };
    material.required += entry.amount;
    material.inventoryUsed += entry.inventoryUsed;
    material.virtualUsed += entry.virtualUsed;
    material.sourceIds.add(entry.goalId);
    material.lineages.add([...entry.lineage, entry.itemHrid].join(" > "));
    material.reasons.add(reason);
    const branch = material.branches.get(entry.goalId) ?? {
      goalId: entry.goalId,
      required: 0,
      inventoryUsed: 0,
      virtualUsed: 0,
      requiredAfterSupply: 0,
      policies: new Set(),
    };
    branch.required += entry.amount;
    branch.inventoryUsed += entry.inventoryUsed;
    branch.virtualUsed += entry.virtualUsed;
    branch.requiredAfterSupply += entry.remaining;
    branch.policies.add(entry.policy);
    material.branches.set(entry.goalId, branch);
    materials.set(entry.itemHrid, material);
  };

  const addStep = (recipe, itemHrid, amount, actionCount, entries) => {
    const key = `${recipe.kind}:${recipe.id}`;
    const step = steps.get(key) ?? {
      key,
      kind: recipe.kind,
      id: recipe.id,
      itemHrid,
      requiredOutput: 0,
      inputs: new Set(),
      actionCount: 0,
      outputCount: recipe.outputCount,
      sourceIds: new Set(),
    };
    step.requiredOutput += amount;
    step.actionCount += actionCount;
    entries.forEach((entry) => step.sourceIds.add(entry.goalId));
    steps.set(key, step);
    return step;
  };

  for (const goal of goals) {
    if (goal.kind !== "house") {
      addPending({
        itemHrid: goal.targetHrid,
        amount: goal.target - (goal.progress ?? 0),
        fresh: goal.kind === "craft",
        goalId: goal.id,
        inheritedPolicy: goal.policy,
        lineage: [],
        depth: 0,
      });
      continue;
    }
    const detail = runtime.state.initData_houseRoomDetailMap?.[goal.targetHrid];
    const current = currentHouseLevel(goal.targetHrid);
    for (let level = current + 1; level <= goal.target; level += 1) {
      for (const cost of rows(detail?.upgradeCostsMap?.[level])) {
        addPending({
          itemHrid: cost.itemHrid,
          amount: cost.count,
          goalId: goal.id,
          inheritedPolicy: goal.policy,
          lineage: [goal.targetHrid],
          depth: 0,
        });
      }
    }
  }

  while (pending.length) {
    const grouped = new Map();
    for (const entry of pending) {
      const entries = grouped.get(entry.itemHrid) ?? [];
      entries.push(entry);
      grouped.set(entry.itemHrid, entries);
    }
    pending = [];
    for (const itemHrid of [...grouped.keys()].sort()) {
      const entries = grouped.get(itemHrid);
      for (const entry of entries) {
        entry.policy = normalizePolicy(
          state.overrides[entry.goalId]?.[itemHrid] ?? entry.inheritedPolicy,
        );
        entry.remaining = entry.amount;
        entry.inventoryUsed = 0;
        entry.virtualUsed = 0;
        entry.forcedLeaf =
          entry.depth >= MAX_DEPTH || entry.lineage.includes(itemHrid);
        if (entry.forcedLeaf) {
          warnings.push({
            type: entry.depth >= MAX_DEPTH ? "truncated" : "cycle",
            itemHrid,
            goalId: entry.goalId,
            lineage: [...entry.lineage, itemHrid],
          });
        }
      }
      const preferred = entries.some((e) => e.fresh)
        ? craftActions.get(itemHrid)
        : undefined;
      let recipe = recipeFor(itemHrid, preferred);
      if (!preferred && entries.some((entry) => entry.policy === "train"))
        recipe = trainRecipe(itemHrid, recipe);
      if (preferred && !recipe)
        warnings.push({ type: "unavailable", itemHrid });
      // A holding target and a stock minimum describe units that stay in
      // inventory. The same finished units satisfy both after production.
      const finished = recipe
        ? (entries.find((entry) => entry.fresh)?.amount ?? 0)
        : 0;
      const holding = entries.find(
        (entry) => !entry.fresh && !entry.lineage.length,
      );
      if (holding && finished) {
        holding.virtualUsed = Math.min(holding.amount, finished);
        holding.remaining -= holding.virtualUsed;
      }
      if (holding || finished)
        retained.set(itemHrid, Math.max(holding?.amount ?? 0, finished));
      const key = procurement.itemKey(itemHrid, 0);
      // Own finished products never replace a request to make additional units.
      const reusable = entries.filter((entry) => !entry.fresh);
      const inventoryUsed = allocatePool(
        reusable,
        inventoryFor(itemHrid),
        "inventoryUsed",
      );
      inventoryPool.set(
        key,
        Math.max(0, inventoryFor(itemHrid) - inventoryUsed),
      );
      const virtualUsed = allocatePool(
        reusable,
        Math.max(0, virtualPool.get(itemHrid) ?? 0),
        "virtualUsed",
      );
      virtualPool.set(
        itemHrid,
        Math.max(0, (virtualPool.get(itemHrid) ?? 0) - virtualUsed),
      );

      entries.forEach((entry) => recordDecision(entry, recipe));
      const produced = entries.filter(
        (entry) =>
          !entry.forcedLeaf &&
          entry.policy !== "buy" &&
          recipe &&
          entry.remaining > EPSILON,
      );
      for (const entry of entries) {
        if (entry.forcedLeaf) recordLeaf(entry, "cycle");
        else if (entry.fresh && !recipe) continue;
        else if (entry.policy === "buy") recordLeaf(entry, "buy");
        else if (!recipe) recordLeaf(entry, "leaf");
      }
      if (!produced.length) continue;
      const totalRemaining = produced.reduce(
        (sum, entry) => sum + entry.remaining,
        0,
      );
      const actionCount = Math.max(
        1,
        Math.ceil(totalRemaining / recipe.outputCount - EPSILON),
      );
      const step = addStep(
        recipe,
        itemHrid,
        totalRemaining,
        actionCount,
        produced,
      );
      const producedTarget = actionCount * recipe.outputCount;
      virtualPool.set(
        itemHrid,
        (virtualPool.get(itemHrid) ?? 0) +
          Math.max(0, producedTarget - totalRemaining),
      );
      const requirements =
        recipe.kind === "exchange"
          ? recipe.costs.map((cost) => ({
              itemHrid: cost.itemHrid,
              suggested: cost.count * actionCount,
            }))
          : procurement.calculateRequirements(recipe.id, actionCount).materials;
      if (recipe.kind === "production") {
        for (const output of recipe.profile.outputs ?? []) {
          const outputHrid = procurement.normalizeItemHrid(output.itemHrid);
          if (!outputHrid || outputHrid === itemHrid) continue;
          virtualPool.set(
            outputHrid,
            (virtualPool.get(outputHrid) ?? 0) +
              Math.max(0, Number(output.count) || 0) * actionCount,
          );
        }
      }
      const upgradeInput =
        runtime.state.initData_actionDetailMap?.[recipe.id]?.upgradeItemHrid;
      for (const material of requirements ?? []) {
        // Refining consumes the player's selected cape, never procure a second one.
        if (
          material.itemHrid === upgradeInput &&
          material.purchasable === false
        )
          continue;
        step.inputs.add(material.itemHrid);
        for (const entry of produced) {
          addPending({
            itemHrid: material.itemHrid,
            amount:
              Math.max(0, Number(material.suggested) || 0) *
              (entry.remaining / totalRemaining),
            goalId: entry.goalId,
            inheritedPolicy:
              entry.policy === "train"
                ? upgradeInput === material.itemHrid
                  ? "train"
                  : "buy"
                : entry.policy === "single"
                  ? "buy"
                  : "chain",
            lineage: [...entry.lineage, itemHrid],
            depth: entry.depth + 1,
          });
        }
      }
    }
  }

  const resultSteps = orderSteps([...steps.values()], goals);
  // Keep the minimum quantity after all enabled goals have consumed stock.
  // This also covers inventory consumed entirely by a self-produced branch.
  const projectedStock = (itemHrid) =>
    inventoryFor(itemHrid) +
    (virtualPool.get(itemHrid) ?? 0) +
    (retained.get(itemHrid) ?? 0);
  for (const [itemHrid, threshold] of reserved) {
    if (!inventoryPool.has(procurement.itemKey(itemHrid, 0))) continue;
    const deficit = Math.max(
      0,
      Math.ceil(threshold - projectedStock(itemHrid) - EPSILON),
    );
    if (!materials.has(itemHrid))
      materials.set(itemHrid, {
        itemHrid,
        required: 0,
        inventoryUsed: 0,
        virtualUsed: 0,
        sourceIds: new Set(),
        lineages: new Set(),
        reasons: new Set(["reserve"]),
        branches: new Map(),
      });
    materials.get(itemHrid).reserveShortage = deficit;
  }
  const actionsByItem = new Map();
  for (const step of resultSteps) {
    actionsByItem.set(
      step.itemHrid,
      (actionsByItem.get(step.itemHrid) ?? 0) + step.actionCount,
    );
  }
  const nodes = [...decisions.values()]
    .map((decision) => {
      const branches = [...decision.branches.values()]
        .map((branch) => ({
          ...branch,
          policies: [branch.policy],
        }))
        .sort(
          (left, right) =>
            left.goalId.localeCompare(right.goalId) ||
            left.policy.localeCompare(right.policy),
        );
      return {
        itemHrid: decision.itemHrid,
        recipeKind: decision.recipeKind,
        name: itemName(decision.itemHrid),
        requiredOutput: branches.reduce(
          (sum, branch) => sum + branch.requiredOutput,
          0,
        ),
        requiredAfterSupply: branches.reduce(
          (sum, branch) => sum + branch.remaining,
          0,
        ),
        outputCount: decision.outputCount,
        actionCount: actionsByItem.get(decision.itemHrid) ?? null,
        sourceIds: branches.map((branch) => branch.goalId),
        policies: [...decision.policies],
        policy:
          decision.policies.size === 1 ? [...decision.policies][0] : "mixed",
        branches,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
  const resultMaterials = [...materials.values()]
    .map((entry) => {
      const { owned, projectInventory } = supplyFor(entry.itemHrid);
      const cart = procurement.getCartAllocationSummary(entry.itemHrid, 0);
      const branches = [...entry.branches.values()]
        .map((branch) => ({
          ...branch,
          policies: [...branch.policies],
          policy:
            branch.policies.size === 1 ? [...branch.policies][0] : "mixed",
        }))
        .sort((left, right) => left.goalId.localeCompare(right.goalId));
      const requiredAfterSupply = branches.reduce(
        (sum, branch) => sum + branch.requiredAfterSupply,
        0,
      );
      const remainingShortage = Math.max(
        0,
        Math.ceil(requiredAfterSupply - EPSILON) + (entry.reserveShortage ?? 0),
      );
      const addableShortage = Math.max(
        0,
        remainingShortage - cart.planning - (cart.reserve ?? 0),
      );
      const detail = runtime.state.initData_itemDetailMap?.[entry.itemHrid];
      return {
        ...entry,
        sourceIds: [...entry.sourceIds],
        lineages: [...entry.lineages].filter(Boolean),
        reasons: [...entry.reasons],
        branches,
        name: itemName(entry.itemHrid),
        owned,
        projectInventory,
        availableInventory: Math.max(0, owned - projectInventory),
        projectedStock: projectedStock(entry.itemHrid),
        requiredAfterSupply,
        remainingShortage,
        cart,
        addableShortage,
        purchasable:
          detail?.isTradable === true && entry.itemHrid !== "/items/coin",
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
  return {
    status: goals.length ? "complete" : "empty",
    goals,
    nodes,
    steps: resultSteps,
    materials: resultMaterials,
    warnings,
  };
}

function calculate() {
  if (cachedResult && cachedRevision === calculationRevision) {
    return cachedResult;
  }
  cachedResult = calculateFresh();
  cachedRevision = calculationRevision;
  lastResult = cachedResult;
  lastCalculatedAt = new Date().toISOString();
  return cachedResult;
}

function getResult() {
  return lastResult;
}

function isDirty() {
  return !lastResult || cachedRevision !== calculationRevision;
}

function getPolicy(itemHrid) {
  const item = procurement.normalizeItemHrid(itemHrid);
  const state = getState();
  return state.goals.length > 0 &&
    state.goals.every(
      (goal) => (state.overrides[goal.id]?.[item] ?? goal.policy) === "buy",
    )
    ? "acquire"
    : "produce";
}

function setPolicy(itemHrid, policy) {
  const item = procurement.normalizeItemHrid(itemHrid);
  const state = getState();
  if (!item || !state.goals.length) return false;
  const mapped = normalizePolicy(policy);
  for (const goal of state.goals) {
    state.overrides[goal.id] = { ...(state.overrides[goal.id] ?? {}) };
    state.overrides[goal.id][item] = mapped;
  }
  saveState(state, "legacy-policy");
  return true;
}

function refreshAllocationSummary(result) {
  for (const material of result?.materials ?? []) {
    const allocation = procurement.getCartAllocationSummary(
      material.itemHrid,
      0,
    );
    material.cart = allocation;
    material.addableShortage = Math.max(
      0,
      material.remainingShortage -
        allocation.planning -
        (allocation.reserve ?? 0),
    );
  }
}

function reconcilePlanningCart(result) {
  if (publishing || !procurement.ready) return result;
  publishing = true;
  try {
    const current = result ?? calculate();
    procurement.syncPlanningRequirements?.(current.materials);
    refreshAllocationSummary(current);
    return current;
  } finally {
    publishing = false;
  }
}

function recalculate() {
  invalidate();
  return reconcilePlanningCart(calculate());
}

function addShortagesToCart() {
  const current = calculate();
  const added = current.materials.filter(
    (m) => m.purchasable && m.addableShortage > 0,
  ).length;
  reconcilePlanningCart(current);
  return { ok: added > 0, added, skipped: 0 };
}

procurement.on("production:completed", recordCraftProgress);
procurement.on("cart:change", () => refreshAllocationSummary(cachedResult));
procurement.on("character:change", () => {
  invalidate();
  lastResult = null;
  lastCalculatedAt = null;
});
for (const event of [
  "planning:change",
  "plan:change",
  "inventory:change",
  "settings:change",
]) {
  procurement.on(event, () => {
    if (!publishing) recalculate();
  });
}
for (const message of [
  "init_client_data",
  "house_rooms_updated",
  "community_buffs_updated",
  "consumable_buffs_updated",
  "action_type_consumable_slots_updated",
  "equipment_buffs_updated",
  "personal_buffs_updated",
  "guild_buffs_updated",
  "init_character_data",
]) {
  runtime.onMessage(message, () => {
    if (!procurement.ready) return;
    recalculate();
    procurement.emit("planning:refresh");
  });
}

runtime.api.planning = {
  getGoals,
  addCraftGoal,
  moveGoal,
  upsertGoal,
  updateGoal,
  removeGoal,
  getDefaultPolicy,
  setDefaultPolicy,
  getGoalPolicy,
  setGoalPolicy,
  getNodePolicy,
  setNodePolicy,
  getPolicy,
  setPolicy,
  isCraftableItem,
  calculateDecisions: calculate,
  getDecisionResult: getResult,
  calculateMaterials: calculate,
  calculate,
  recalculate,
  getResult,
  isDirty,
  invalidate,
  getDiagnostics: () => ({
    revision: calculationRevision,
    calculationCount,
    dirty: isDirty(),
    lastCalculatedAt,
  }),
  reconcilePlanningCart,
  addShortagesToCart,
  on(listener) {
    return procurement.on("planning:change", listener);
  },
};
