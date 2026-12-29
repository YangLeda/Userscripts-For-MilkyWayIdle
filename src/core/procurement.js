import { sharedStorage } from "./shared-storage.js";
import { runtime } from "./runtime.js";
import { actionName, itemName } from "./localization.js";
import { completedActionCount } from "./message-state.js";

const DATA_VERSION = 4;
const SETTINGS_KEY = "MWITools_procurement_settings_v1";
const DATA_PREFIX = "MWITools_procurement_v1";
const PURCHASE_SUPPRESSION_MS = 30 * 1000;
const MAX_CHAIN_DEPTH = 25;

const DEFAULT_SETTINGS = Object.freeze({
  badgesEnabled: true,
  upgradeChainEnabled: true,
  createPlansByDefault: true,
  inventorySyncEnabled: true,
  autoCollapseEnabled: true,
  autoExpandOnAddEnabled: false,
  pinDrawerEnabled: false,
  locateEnabled: true,
  autoPrefillEnabled: true,
  purchaseNavEnabled: true,
  pricesEnabled: true,
  cartTotalEnabled: true,
  autoRestockEnabled: true,
  safetyLevel: "95",
  safetyThreshold: 10,
  guzzlingPouchLevel: -1,
  nextItemShortcut: null,
  edgeZoneWidth: 10,
  handleY: 180,
  drawerWidth: 360,
});

const Z_SCORES = Object.freeze({
  off: 0,
  95: 1.645,
  99: 2.326,
  99.9: 3.09,
});

const listeners = new Map();
const cart = new Map();
const plans = new Map();
const inventoryEntries = new Map();
// Market receipts and inventory updates may arrive in either order.
const purchaseSuppressions = new Map();
const unconfirmedArrivals = new Map();
const confirmedReceipts = new Set();
const anonymousReceipts = new Map();
let planningMaterialKeys = new Set();
let loadingCharacter = false;
let awaitingInventory = false;
let storageReadFailed = false;
let inventoryCountSnapshot = null;
let reservationSnapshot = null;
let planningData = {
  goals: [],
  overrides: {},
  defaults: { item: "chain", house: "chain" },
};
let activeCharacterId = "";
let activeStorageKey = "";
let ready = false;
let settings = loadSettings();
let producerActionSource = null;
let producerActionIndex = null;

function clone(value) {
  return value == null ? value : globalThis.structuredClone(value);
}

function emit(type, detail = {}) {
  for (const listener of listeners.get(type) ?? []) {
    try {
      listener(clone(detail));
    } catch (error) {
      console.error(
        runtime.config.isZH
          ? `[MWITools] 采购事件 ${type} 的监听器执行失败`
          : `[MWITools] Procurement ${type} listener failed`,
        error,
      );
    }
  }
}

function on(type, listener) {
  const registered = listeners.get(type) ?? new Set();
  registered.add(listener);
  listeners.set(type, registered);
  if (type === "ready" && ready) {
    globalThis.queueMicrotask(() =>
      listener({ characterId: activeCharacterId }),
    );
  }
  return () => registered.delete(listener);
}

function off(type, listener) {
  listeners.get(type)?.delete(listener);
}

function normalizeItemHrid(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const bare = raw.replace(/^#/, "").replace(/^\/items\//, "");
  return bare ? `/items/${bare}` : "";
}

function normalizeEnhancementLevel(value) {
  const numeric = Math.floor(Number(value) || 0);
  return Math.max(0, numeric);
}

function itemKey(itemHrid, enhancementLevel = 0) {
  const normalized = normalizeItemHrid(itemHrid);
  return normalized
    ? `${normalized}#${normalizeEnhancementLevel(enhancementLevel)}`
    : "";
}

function parseItemKey(key) {
  const index = String(key).lastIndexOf("#");
  return {
    itemHrid: index >= 0 ? key.slice(0, index) : normalizeItemHrid(key),
    enhancementLevel:
      index >= 0 ? normalizeEnhancementLevel(key.slice(index + 1)) : 0,
  };
}

function emptyAllocations() {
  return { manual: 0, planning: 0, reserve: 0, direct: 0, projects: {} };
}

function normalizeAllocations(value, fallbackQuantity = 0) {
  const projects = Object.fromEntries(
    Object.entries(value?.projects ?? {})
      .map(([id, quantity]) => [
        id,
        Math.max(0, Math.ceil(Number(quantity) || 0)),
      ])
      .filter(([, quantity]) => quantity > 0),
  );
  const normalized = {
    manual: Math.max(0, Math.ceil(Number(value?.manual) || 0)),
    planning: Math.max(0, Math.ceil(Number(value?.planning) || 0)),
    reserve: Math.max(0, Math.ceil(Number(value?.reserve) || 0)),
    direct: Math.max(0, Math.ceil(Number(value?.direct) || 0)),
    projects,
  };
  const allocated = allocationTotal(normalized);
  const fallback = Math.max(0, Math.ceil(Number(fallbackQuantity) || 0));
  if (allocated < fallback) normalized.manual += fallback - allocated;
  return normalized;
}

function allocationTotal(allocations) {
  return (
    Math.max(0, Number(allocations?.manual) || 0) +
    Math.max(0, Number(allocations?.planning) || 0) +
    Math.max(0, Number(allocations?.reserve) || 0) +
    Math.max(0, Number(allocations?.direct) || 0) +
    Object.values(allocations?.projects ?? {}).reduce(
      (sum, quantity) => sum + Math.max(0, Number(quantity) || 0),
      0,
    )
  );
}

function allocationOwner(value = {}) {
  if (value?.allocation?.kind === "planning" || value?.source === "planning") {
    return { kind: "planning", id: "planning" };
  }
  if (value?.allocation?.kind === "direct") return { kind: "direct" };
  const projectId = value?.allocation?.projectId ?? value?.projectId;
  if (value?.allocation?.kind === "project" && projectId) {
    return { kind: "project", id: String(projectId) };
  }
  return { kind: "manual", id: "manual" };
}

function getAllocationQuantity(row, owner) {
  const allocations = row?.allocations ?? emptyAllocations();
  if (owner?.kind === "planning") return allocations.planning ?? 0;
  if (owner?.kind === "reserve") return allocations.reserve ?? 0;
  if (owner?.kind === "direct") return allocations.direct ?? 0;
  if (owner?.kind === "project") {
    return allocations.projects?.[owner.id] ?? 0;
  }
  return allocations.manual ?? 0;
}

function changeAllocation(row, owner, delta) {
  row.allocations = normalizeAllocations(row.allocations);
  if (
    owner.kind === "planning" ||
    owner.kind === "reserve" ||
    owner.kind === "direct"
  ) {
    row.allocations[owner.kind] = Math.max(
      0,
      row.allocations[owner.kind] + delta,
    );
  } else if (owner.kind === "project") {
    const next = Math.max(
      0,
      (row.allocations.projects?.[owner.id] ?? 0) + delta,
    );
    if (next) row.allocations.projects[owner.id] = next;
    else delete row.allocations.projects[owner.id];
  } else {
    row.allocations.manual = Math.max(0, (row.allocations.manual ?? 0) + delta);
  }
  row.quantity = allocationTotal(row.allocations);
}

function getEnvironment() {
  return runtime.api.getMarketEnvironment?.() ?? "production";
}

function getCharacterStorageKey(characterId = activeCharacterId) {
  return `${DATA_PREFIX}:${getEnvironment()}:${characterId}`;
}

function loadSettings() {
  try {
    const stored = JSON.parse(sharedStorage.getItem(SETTINGS_KEY) || "null");
    return { ...DEFAULT_SETTINGS, ...(stored?.values ?? {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  sharedStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({ version: DATA_VERSION, values: settings }),
  );
}

function normalizeSettings(next) {
  const normalized = { ...DEFAULT_SETTINGS, ...next };
  normalized.safetyLevel = Object.hasOwn(Z_SCORES, normalized.safetyLevel)
    ? normalized.safetyLevel
    : "95";
  normalized.safetyThreshold = Math.max(
    0,
    Math.floor(Number(normalized.safetyThreshold) || 0),
  );
  normalized.guzzlingPouchLevel = Math.min(
    20,
    Math.max(-1, Math.floor(Number(normalized.guzzlingPouchLevel) || 0)),
  );
  normalized.edgeZoneWidth = Math.min(
    32,
    Math.max(0, Math.floor(Number(normalized.edgeZoneWidth) || 0)),
  );
  normalized.handleY = Math.max(8, Number(normalized.handleY) || 180);
  normalized.drawerWidth = Math.min(
    560,
    Math.max(300, Number(normalized.drawerWidth) || 360),
  );
  return normalized;
}

function getSettings() {
  return clone(settings);
}

function setSetting(id, value) {
  if (!Object.hasOwn(DEFAULT_SETTINGS, id)) return false;
  const previous = settings[id];
  settings = normalizeSettings({ ...settings, [id]: value });
  saveSettings();
  emit("settings:change", { id, value: settings[id], previous });
  if (id === "autoRestockEnabled") applyRestockThresholds();
  return true;
}

function serializeData() {
  return {
    version: DATA_VERSION,
    cart: [...cart.values()],
    plans: [...plans.values()],
    planning: planningData,
  };
}

function persistData() {
  if (
    !activeStorageKey ||
    loadingCharacter ||
    awaitingInventory ||
    storageReadFailed
  )
    return;
  sharedStorage.setItem(activeStorageKey, JSON.stringify(serializeData()));
}

function normalizePlanningData(next) {
  return {
    goals: Array.isArray(next?.goals) ? clone(next.goals) : [],
    overrides:
      next?.overrides && typeof next.overrides === "object"
        ? clone(next.overrides)
        : {},
    defaults: {
      item: String(next?.defaults?.item ?? "chain"),
      house: String(next?.defaults?.house ?? "chain"),
    },
  };
}

function migratePlanningData(value) {
  const migrated = normalizePlanningData(value);
  const legacyPolicies =
    value?.policies && typeof value.policies === "object" ? value.policies : {};
  migrated.goals = migrated.goals.map((goal) => ({
    ...goal,
    policy: String(goal?.policy ?? "chain"),
  }));
  for (const goal of migrated.goals) {
    const goalId = String(
      goal?.id ??
        `${goal?.kind === "house" ? "house" : "item"}:${goal?.targetHrid ?? goal?.hrid ?? ""}`,
    );
    if (!goalId) continue;
    const overrides = { ...(migrated.overrides[goalId] ?? {}) };
    for (const [itemHrid, policy] of Object.entries(legacyPolicies)) {
      if (policy === "acquire") overrides[itemHrid] = "buy";
    }
    if (Object.keys(overrides).length) migrated.overrides[goalId] = overrides;
  }
  return migrated;
}

function loadCharacterData(
  characterId,
  characterItems = runtime.state.initData_characterItems,
) {
  activeCharacterId = String(characterId ?? "");
  activeStorageKey = activeCharacterId
    ? getCharacterStorageKey(activeCharacterId)
    : "";
  ready = false;
  cart.clear();
  plans.clear();
  planningMaterialKeys.clear();
  purchaseSuppressions.clear();
  unconfirmedArrivals.clear();
  confirmedReceipts.clear();
  anonymousReceipts.clear();
  planningData = normalizePlanningData(null);
  storageReadFailed = false;
  awaitingInventory = !Array.isArray(characterItems);
  let migrating = false;
  let stored;
  try {
    stored = activeStorageKey
      ? JSON.parse(sharedStorage.getItem(activeStorageKey) || "null")
      : null;
    const version = Math.max(0, Number(stored?.version) || 0);
    migrating = Boolean(stored) && version < DATA_VERSION;
    for (const row of stored?.cart ?? []) {
      const key = itemKey(row.itemHrid ?? row.itemId, row.enhancementLevel);
      if (!key || (migrating && !row.starred && !row.threshold)) continue;
      // Old train purchases and manual additions share a single allocation.
      // Keep preferences, never infer a new manual quantity from the old total.
      const allocations = migrating
        ? emptyAllocations()
        : normalizeAllocations(row.allocations, row.quantity);
      cart.set(key, {
        ...row,
        ...parseItemKey(key),
        quantity: allocationTotal(allocations),
        allocations,
      });
    }
    for (const plan of stored?.plans ?? []) {
      if (!plan?.id) continue;
      if (migrating && plan.cartManaged == null) plan.cartManaged = true;
      plans.set(plan.id, plan);
    }
    planningData =
      version < 3
        ? migratePlanningData(stored?.planning)
        : normalizePlanningData(stored?.planning);
  } catch (error) {
    // A failed read must never overwrite the previous character snapshot.
    storageReadFailed = true;
    console.warn(
      runtime.config.isZH
        ? "[MWITools] 无法加载采购数据"
        : "[MWITools] Could not load procurement data",
      error,
    );
  }
  rebuildInventorySnapshot(awaitingInventory ? [] : characterItems);
  if (awaitingInventory || storageReadFailed) {
    emit("character:change", { characterId: activeCharacterId });
    return;
  }
  // Batch legacy projects, unified goals, favourites and the new schema
  // version into one write. A failure leaves the previous snapshot intact.
  loadingCharacter = true;
  try {
    refreshPlanProgress();
    // When returning after offline production, stock consumed in the meantime
    // alone does not prove that a legacy project needs to buy it again.
    reconcileProjectCartAllocations(!migrating);
    ready = Boolean(activeCharacterId);
    emit("character:change", { characterId: activeCharacterId });
    emit("plan:change", { plans: getPlans() });
    emit("planning:change", { reason: "load", planning: getPlanningData() });
    applyRestockThresholds();
  } finally {
    loadingCharacter = false;
  }
  if (stored && JSON.stringify(stored) !== JSON.stringify(serializeData()))
    persistData();
  emit("cart:change", { reason: "load", added: 0, items: getCartItems() });
  if (ready) emit("ready", { characterId: activeCharacterId });
}

function loadCharacterDataFromMessage(payload) {
  const characterId =
    payload?.character?.id ??
    payload?.character?.characterID ??
    payload?.characterID ??
    payload?.characterSkills?.[0]?.characterID ??
    runtime.state.currentCharacterId;
  // The shared state normalizes an omitted inventory to []. Only an explicit
  // snapshot may authorize recalculating this character's persisted cart.
  loadCharacterData(characterId, payload?.characterItems ?? null);
}

function getPlanningData() {
  return clone(planningData);
}

function setPlanningData(next, reason = "update") {
  planningData = normalizePlanningData(next);
  persistData();
  emit("planning:change", { reason, planning: getPlanningData() });
  return getPlanningData();
}

function resolveItemName(rawItemHrid) {
  const itemHrid = normalizeItemHrid(rawItemHrid);
  return itemName(itemHrid, { fallback: itemHrid });
}

function resolveActionName(actionHrid) {
  const normalized = String(actionHrid ?? "").trim();
  if (!normalized) return "";
  return actionName(normalized, { fallback: normalized });
}

function inventoryEntryKey(item) {
  const hash = String(item?.hash ?? "").trim();
  if (hash) return "hash:" + hash;
  const id = String(item?.id ?? "").trim();
  if (id) return "id:" + id;
  return `slot:${item?.itemLocationHrid ?? ""}:${itemKey(item?.itemHrid, item?.enhancementLevel)}`;
}

function matchesInventoryEntry(key, item, currentKey, current) {
  if (key === currentKey) return true;
  // A zero count deletes one identified stack. Only a slot-level update
  // (or an older snapshot with no identifier) needs the broader match.
  if (key.startsWith("slot:") || currentKey.startsWith("slot:"))
    return sameInventorySlot(current, item);
  // An update can omit the hash from a previously identified stack.
  if (key.startsWith("id:") || currentKey.startsWith("id:"))
    return String(item.id ?? "").trim() === String(current.id ?? "").trim();
  return false;
}

function sameInventorySlot(left, right) {
  return (
    normalizeItemHrid(left?.itemHrid) === normalizeItemHrid(right?.itemHrid) &&
    String(left?.itemLocationHrid ?? "") ===
      String(right?.itemLocationHrid ?? "") &&
    normalizeEnhancementLevel(left?.enhancementLevel) ===
      normalizeEnhancementLevel(right?.enhancementLevel)
  );
}

function rebuildInventorySnapshot(items) {
  inventoryCountSnapshot = null;
  reservationSnapshot = null;
  inventoryEntries.clear();
  for (const item of items ?? []) {
    if (!item?.itemHrid) continue;
    inventoryEntries.set(inventoryEntryKey(item), { ...item });
  }
}

function inventoryCounts() {
  if (inventoryCountSnapshot) return inventoryCountSnapshot;
  const counts = new Map();
  for (const item of inventoryEntries.values()) {
    if (
      item.itemLocationHrid &&
      item.itemLocationHrid !== "/item_locations/inventory"
    ) {
      continue;
    }
    const key = itemKey(item.itemHrid, item.enhancementLevel);
    counts.set(
      key,
      (counts.get(key) ?? 0) + Math.max(0, Number(item.count) || 0),
    );
  }
  inventoryCountSnapshot = counts;
  return inventoryCountSnapshot;
}

function getInventoryCount(itemHrid, enhancementLevel = 0) {
  return inventoryCounts().get(itemKey(itemHrid, enhancementLevel)) ?? 0;
}

function getRemainingPlanDemand(plan, amount) {
  return Math.max(
    0,
    Math.ceil(
      ((Number(amount) || 0) * (plan.targetCount - (plan.progress || 0))) /
        plan.targetCount,
    ),
  );
}

function getActivePlansInOrder() {
  // The saved array retains creation order even for plans made in one tick.
  return [...plans.values()]
    .filter((plan) => plan.status !== "completed" && plan.enabled !== false)
    .sort((left, right) =>
      String(left.createdAt ?? "").localeCompare(String(right.createdAt ?? "")),
    );
}

function getProjectReservations() {
  if (reservationSnapshot) return reservationSnapshot;
  const snapshot = new Map(
    [...inventoryCounts()].map(([key, owned]) => [
      key,
      { owned, projectInventory: 0, byPlan: [] },
    ]),
  );
  for (const plan of getActivePlansInOrder()) {
    for (const [key, amount] of Object.entries(plan.materials ?? {})) {
      if (isCoin(parseItemKey(key).itemHrid)) continue;
      const supply = snapshot.get(key);
      if (!supply) continue;
      const demand = getRemainingPlanDemand(plan, amount);
      const quantity = Math.min(demand, supply.owned - supply.projectInventory);
      if (quantity <= 0) continue;
      supply.projectInventory += quantity;
      supply.byPlan.push({
        id: plan.id,
        actionHrid: plan.actionHrid,
        name: plan.name,
        quantity,
      });
    }
  }
  reservationSnapshot = snapshot;
  return snapshot;
}

function getLockedDetails(
  itemHrid,
  enhancementLevel = 0,
  excludePlanId = null,
  excludeActionHrids = null,
) {
  const supply = getProjectReservations().get(
    itemKey(itemHrid, enhancementLevel),
  );
  const byPlan = (supply?.byPlan ?? [])
    .filter(
      (plan) =>
        plan.id !== excludePlanId && !excludeActionHrids?.has(plan.actionHrid),
    )
    .map(({ id, actionHrid, name, quantity }) => ({
      id,
      name: resolveActionName(actionHrid) || name,
      quantity,
    }));
  return {
    total: byPlan.reduce((sum, plan) => sum + plan.quantity, 0),
    byPlan,
  };
}

function getEffectiveInventory(
  itemHrid,
  enhancementLevel = 0,
  excludePlanId = null,
) {
  return Math.max(
    0,
    getInventoryCount(itemHrid, enhancementLevel) -
      getLockedDetails(itemHrid, enhancementLevel, excludePlanId).total,
  );
}
function getProjectReservedInventory(itemHrid, enhancementLevel = 0) {
  return (
    getProjectReservations().get(itemKey(itemHrid, enhancementLevel))
      ?.projectInventory ?? 0
  );
}
function getProjectedInventoryCount(itemHrid, enhancementLevel = 0) {
  const key = itemKey(itemHrid, enhancementLevel);
  const owned = getInventoryCount(itemHrid, enhancementLevel);
  const pending = getPendingPurchaseCount(key);
  if (!pending) return owned;
  // The same pending delivery cannot also cover a legacy project.
  const reserved = getProjectReservations().get(key);
  const legacy = getActivePlansInOrder()
    .filter((plan) => plan.cartManaged)
    .reduce(
      (amount, plan) => amount + getProjectShortage(plan, key, reserved),
      0,
    );
  return owned + Math.max(0, pending - legacy);
}

function getInventoryAllocationSnapshot() {
  const snapshot = new Map(
    [...getProjectReservations()].map(([key, supply]) => [
      key,
      { owned: supply.owned, projectInventory: supply.projectInventory },
    ]),
  );
  for (const key of purchaseSuppressions.keys()) {
    const { itemHrid, enhancementLevel } = parseItemKey(key);
    const projected = getProjectedInventoryCount(itemHrid, enhancementLevel);
    if (projected)
      snapshot.set(key, {
        owned: projected,
        projectInventory: snapshot.get(key)?.projectInventory ?? 0,
      });
  }
  return snapshot;
}

function isCoin(itemHrid) {
  return normalizeItemHrid(itemHrid) === "/items/coin";
}

function getSafetyScore() {
  return Z_SCORES[settings.safetyLevel] ?? 0;
}

function suggestedMaterialCount(
  baseCount,
  actionCount,
  savingsProbability,
  options = {},
) {
  const base = Math.max(0, Number(baseCount) || 0);
  const actions = Math.max(0, Math.ceil(Number(actionCount) || 0));
  const raw = base * actions;
  const probability = Math.min(1, Math.max(0, Number(savingsProbability) || 0));
  const adjustedPerAction = base * (1 - probability);
  const expected = adjustedPerAction * actions;
  const threshold = options.threshold ?? settings.safetyThreshold;
  const score =
    actions > threshold && options.bufferable !== false ? getSafetyScore() : 0;
  const fractional = adjustedPerAction - Math.floor(adjustedPerAction);
  const deviation = Math.sqrt(actions * fractional * (1 - fractional));
  const cap = actions * Math.ceil(adjustedPerAction);
  const suggested = Math.min(
    raw,
    cap,
    Math.ceil(expected + score * deviation - 1e-9),
  );
  return {
    raw,
    expected,
    buffer: score * deviation,
    suggested,
  };
}

function getGuzzlingPouchLevel() {
  if (settings.guzzlingPouchLevel >= 0) return settings.guzzlingPouchLevel;
  let level = -1;
  for (const item of inventoryEntries.values()) {
    if (normalizeItemHrid(item.itemHrid) !== "/items/guzzling_pouch") continue;
    if (item.itemLocationHrid === "/item_locations/inventory") continue;
    level = Math.max(level, normalizeEnhancementLevel(item.enhancementLevel));
  }
  return level;
}

function getProductionProfile(actionHrid) {
  const level = getGuzzlingPouchLevel();
  return runtime.api.getActionProductionProfile?.(
    actionHrid,
    level >= 0 ? { guzzlingPouchLevel: level } : {},
  );
}

function getTeaSavings(actionHrid) {
  const profile = getProductionProfile(actionHrid);
  if (profile?.status === "complete") {
    return Math.min(
      1,
      Math.max(0, Number(profile.teaEffects?.lessResource) || 0),
    );
  }
  const buffs = runtime.api.getTeaBuffsByActionHrid?.(actionHrid) ?? {};
  const level = getGuzzlingPouchLevel();
  const concentration =
    runtime.api.getDrinkConcentrationMultiplier?.(
      level >= 0 ? { guzzlingPouchLevel: level } : {},
    ) ?? 1;
  return Math.min(
    1,
    (Math.max(0, Number(buffs.lessResource) || 0) / 100) * concentration,
  );
}

function isBackEquipmentForProcurement(itemHrid) {
  const detail =
    runtime.state.initData_itemDetailMap?.[normalizeItemHrid(itemHrid)];
  const equipment = detail?.equipmentDetail;
  return [
    detail?.itemLocationHrid,
    detail?.equipmentSlotHrid,
    detail?.slotHrid,
    equipment?.itemLocationHrid,
    equipment?.equipmentSlotHrid,
    equipment?.slotHrid,
    equipment?.equipmentTypeHrid,
    equipment?.typeHrid,
    equipment?.type,
  ].some((value) => /(?:^|[/_])back(?:$|[/_])/.test(String(value ?? "")));
}

function isRefinedBackUpgrade(detail) {
  if (!normalizeItemHrid(detail?.upgradeItemHrid)) return false;
  return (runtime.api.getExpectedOutputs?.(detail) ?? []).some((output) => {
    const outputHrid = normalizeItemHrid(output?.itemHrid);
    return (
      outputHrid.endsWith("_refined") &&
      isBackEquipmentForProcurement(outputHrid)
    );
  });
}

function materialRequirement(input, actionHrid, actionCount, options = {}) {
  const itemHrid = normalizeItemHrid(input.itemHrid);
  const enhancementLevel = normalizeEnhancementLevel(input.enhancementLevel);
  const baseCount = Math.max(0, Number(input.count) || 0);
  const protectedCount = options.isUpgradeItem
    ? Math.min(baseCount, Math.max(0, Number(input.upgradeItemCount) || 1))
    : 0;
  const reducibleCount = Math.max(0, baseCount - protectedCount);
  const bufferable =
    !isCoin(itemHrid) && reducibleCount > 0 && options.bufferable !== false;
  const protectedCalculation = suggestedMaterialCount(
    protectedCount,
    actionCount,
    0,
    { bufferable: false },
  );
  const reducibleCalculation = suggestedMaterialCount(
    reducibleCount,
    actionCount,
    bufferable ? getTeaSavings(actionHrid) : 0,
    { bufferable },
  );
  const calculated = Object.fromEntries(
    ["raw", "expected", "buffer", "suggested"].map((key) => [
      key,
      protectedCalculation[key] + reducibleCalculation[key],
    ]),
  );
  const owned = getInventoryCount(itemHrid, enhancementLevel);
  const locked = getLockedDetails(
    itemHrid,
    enhancementLevel,
    options.excludePlanId,
    options.excludeActionHrids,
  );
  const effectiveOwned = Math.max(0, owned - locked.total);
  const cartQuantity = getRequirementCartCount(
    itemHrid,
    enhancementLevel,
    options.productionPreview ? options.excludeActionHrids : null,
  );
  return {
    itemHrid,
    enhancementLevel,
    name: resolveItemName(itemHrid),
    ...calculated,
    owned,
    locked: locked.total,
    lockedByPlans: locked.byPlan,
    effectiveOwned,
    cartQuantity,
    shortage: Math.max(0, calculated.suggested - effectiveOwned),
    addableShortage: Math.max(
      0,
      calculated.suggested - effectiveOwned - cartQuantity,
    ),
    purchasable: options.purchasable !== false && !isCoin(itemHrid),
  };
}

function projectionOptions(actionHrid, count, options) {
  // All stages share the root project's stock, never a predecessor's own plan.
  if (options.excludeActionHrids || "excludePlanId" in options) return options;
  // A player editing the native count is previewing the same recipe. Its
  // reservations remain usable even between exact project quantities.
  if (options.productionPreview)
    return { ...options, excludeActionHrids: new Set([actionHrid]) };
  return {
    ...options,
    excludePlanId: findMatchingPlan(actionHrid, count)?.id,
  };
}

function calculateRequirements(actionHrid, count, options = {}) {
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  const actionCount = Math.max(0, Math.ceil(Number(count) || 0));
  if (!detail || !actionCount) {
    return { status: "waiting", actionHrid, count: actionCount, materials: [] };
  }
  const inputs = runtime.api.getDirectInputs?.(detail) ?? [];
  const calculationOptions = projectionOptions(
    actionHrid,
    actionCount,
    options,
  );
  const excludedUpgradeHrid = isRefinedBackUpgrade(detail)
    ? normalizeItemHrid(detail.upgradeItemHrid)
    : "";
  const materials = inputs.map((input) =>
    materialRequirement(input, actionHrid, actionCount, {
      ...calculationOptions,
      isUpgradeItem:
        normalizeItemHrid(input.itemHrid) ===
        normalizeItemHrid(detail.upgradeItemHrid),
      purchasable: normalizeItemHrid(input.itemHrid) !== excludedUpgradeHrid,
    }),
  );
  return {
    status: "complete",
    actionHrid,
    count: actionCount,
    detail,
    materials,
    missingTypes: materials.filter(
      (material) => material.purchasable && material.shortage > 0,
    ).length,
    missingQuantity: materials.reduce(
      (sum, material) => sum + (material.purchasable ? material.shortage : 0),
      0,
    ),
  };
}

function getProducerAction(itemHrid) {
  const target = normalizeItemHrid(itemHrid);
  const actionDetails = runtime.state.initData_actionDetailMap ?? {};
  if (producerActionSource !== actionDetails || !producerActionIndex) {
    producerActionSource = actionDetails;
    producerActionIndex = new Map();
    for (const [actionHrid, detail] of Object.entries(actionDetails)) {
      for (const output of runtime.api.getExpectedOutputs?.(detail) ?? []) {
        const outputHrid = normalizeItemHrid(output.itemHrid);
        if (!outputHrid || producerActionIndex.has(outputHrid)) continue;
        producerActionIndex.set(outputHrid, {
          actionHrid,
          detail,
          outputCount: Number(output.count) || 1,
        });
      }
    }
  }
  return producerActionIndex.get(target) ?? null;
}

function getEffectiveProducerOutput(producer, itemHrid) {
  const profile = getProductionProfile(producer?.actionHrid);
  if (profile?.status !== "complete") {
    return {
      known: false,
      count: Math.max(0, Number(producer?.outputCount) || 0),
    };
  }
  const target = normalizeItemHrid(itemHrid);
  return {
    known: true,
    count: (profile.outputs ?? []).reduce(
      (total, output) =>
        normalizeItemHrid(output?.itemHrid) === target
          ? total + Math.max(0, Number(output?.count) || 0)
          : total,
      0,
    ),
  };
}

function mergeMaterial(target, material) {
  const key = itemKey(material.itemHrid, material.enhancementLevel);
  const existing = target.get(key);
  if (!existing) {
    target.set(key, { ...material });
    return;
  }
  const suggested = existing.suggested + material.suggested;
  const owned = existing.owned;
  // A reservation used by any included stop belongs to this combined demand.
  const lockedByPlans = existing.lockedByPlans.filter(({ id }) =>
    material.lockedByPlans.some((plan) => plan.id === id),
  );
  const locked = lockedByPlans.reduce((sum, plan) => sum + plan.quantity, 0);
  const effectiveOwned = Math.max(0, owned - locked);
  target.set(key, {
    ...existing,
    lockedByPlans,
    locked,
    effectiveOwned,
    raw: existing.raw + material.raw,
    expected: existing.expected + material.expected,
    buffer: existing.buffer + material.buffer,
    suggested,
    shortage: Math.max(0, suggested - effectiveOwned),
    addableShortage: Math.max(
      0,
      suggested - effectiveOwned - existing.cartQuantity,
    ),
  });
}

function calculateUpgradeChain(actionHrid, count, options = {}) {
  const stages = [];
  const leaves = new Map();
  const visited = new Set();
  let cycle = false;
  let truncated = false;
  const unavailableOutputs = new Set();
  const calculationOptions = projectionOptions(actionHrid, count, options);

  const visit = (currentHrid, currentCount, depth) => {
    if (depth >= MAX_CHAIN_DEPTH) {
      truncated = true;
      return;
    }
    if (visited.has(currentHrid)) {
      cycle = true;
      return;
    }
    const detail = runtime.state.initData_actionDetailMap?.[currentHrid];
    if (!detail) return;
    visited.add(currentHrid);
    const projection = calculateRequirements(
      currentHrid,
      currentCount,
      calculationOptions,
    );
    const stage = {
      actionHrid: currentHrid,
      name: resolveActionName(currentHrid),
      count: currentCount,
      depth,
      materials: projection.materials,
    };
    stages.push(stage);
    const upgradeHrid = normalizeItemHrid(detail.upgradeItemHrid);
    for (const material of projection.materials) {
      if (upgradeHrid && material.itemHrid === upgradeHrid) continue;
      mergeMaterial(leaves, material);
    }
    if (upgradeHrid) {
      const producer = getProducerAction(upgradeHrid);
      const upgradeMaterial = projection.materials.find(
        (material) => material.itemHrid === upgradeHrid,
      );
      if (upgradeMaterial?.purchasable !== false) {
        if (producer) {
          const effectiveOutput = getEffectiveProducerOutput(
            producer,
            upgradeHrid,
          );
          if (!effectiveOutput.known || effectiveOutput.count > 0) {
            visit(
              producer.actionHrid,
              Math.ceil(
                Math.max(0, Number(upgradeMaterial?.suggested) || 0) /
                  effectiveOutput.count,
              ),
              depth + 1,
            );
          } else {
            unavailableOutputs.add(upgradeHrid);
            mergeMaterial(leaves, upgradeMaterial);
          }
        } else if (upgradeMaterial) {
          mergeMaterial(leaves, upgradeMaterial);
        }
      }
    }
    visited.delete(currentHrid);
  };

  visit(actionHrid, Math.max(0, Math.ceil(Number(count) || 0)), 0);
  return {
    status: stages.length ? "complete" : "waiting",
    stages,
    leaves: [...leaves.values()],
    cycle,
    truncated,
    unavailableOutputs: [...unavailableOutputs],
  };
}

function selectUpgradeChainMaterials(chain, selectedActionHrids) {
  const selected = new Set(selectedActionHrids ?? []);
  const materials = new Map();
  for (const stage of chain?.stages ?? []) {
    if (!selected.has(stage.actionHrid)) continue;
    const detail = runtime.state.initData_actionDetailMap?.[stage.actionHrid];
    const upgradeHrid = normalizeItemHrid(detail?.upgradeItemHrid);
    const producer = upgradeHrid ? getProducerAction(upgradeHrid) : null;
    for (const material of stage.materials ?? []) {
      if (
        upgradeHrid &&
        material.itemHrid === upgradeHrid &&
        producer &&
        selected.has(producer.actionHrid)
      ) {
        continue;
      }
      mergeMaterial(materials, material);
    }
  }
  return [...materials.values()];
}

function getCartItems() {
  return clone(
    [...cart.values()].map((item) => ({
      ...item,
      name: resolveItemName(item.itemHrid) || item.name,
    })),
  );
}

function getRequirementCartCount(
  itemHrid,
  enhancementLevel = 0,
  previewActions = null,
) {
  const row = cart.get(itemKey(itemHrid, enhancementLevel));
  if (!row) return 0;
  if (!previewActions)
    return row.quantity - row.allocations.manual - row.allocations.reserve;
  // One-off purchases and this recipe's own pending orders cover the
  // preview. Unrelated reservations and unified goals keep their shares.
  let covered = row.allocations.direct;
  for (const [id, quantity] of Object.entries(row.allocations.projects)) {
    if (previewActions.has(plans.get(id)?.actionHrid)) covered += quantity;
  }
  return covered;
}

function getCartItem(itemHrid, enhancementLevel = 0) {
  const item = cart.get(itemKey(itemHrid, enhancementLevel));
  return clone(
    item
      ? { ...item, name: resolveItemName(item.itemHrid) || item.name }
      : null,
  );
}

function setCartOrder(keys) {
  if (!Array.isArray(keys)) return false;
  const orderedKeys = [];
  const seen = new Set();
  for (const value of keys) {
    const key = String(value ?? "");
    if (!key || seen.has(key) || !cart.has(key)) continue;
    seen.add(key);
    orderedKeys.push(key);
  }
  for (const key of cart.keys()) {
    if (seen.has(key)) continue;
    seen.add(key);
    orderedKeys.push(key);
  }
  const currentKeys = [...cart.keys()];
  if (
    currentKeys.length === orderedKeys.length &&
    currentKeys.every((key, index) => key === orderedKeys[index])
  ) {
    return false;
  }
  const reordered = orderedKeys.map((key) => [key, cart.get(key)]);
  cart.clear();
  for (const [key, item] of reordered) cart.set(key, item);
  saveCartAndEmit({ reason: "reorder" });
  return true;
}

function saveCartAndEmit({ reason = "update", added = 0 } = {}) {
  persistData();
  emit("cart:change", { reason, added, items: getCartItems() });
}

function resizeCartAllocations(row, quantity) {
  const target = Math.max(0, Math.ceil(Number(quantity) || 0));
  row.allocations = normalizeAllocations(row.allocations, row.quantity);
  let delta = target - allocationTotal(row.allocations);
  if (delta > 0) {
    changeAllocation(row, { kind: "manual" }, delta);
    return;
  }
  let remove = -delta;
  const take = (owner) => {
    if (remove <= 0) return;
    const amount = Math.min(remove, getAllocationQuantity(row, owner));
    if (!amount) return;
    changeAllocation(row, owner, -amount);
    remove -= amount;
  };
  take({ kind: "manual" });
  take({ kind: "direct" });
  take({ kind: "reserve" });
  take({ kind: "planning" });
  const newestProjects = [...plans.values()]
    .sort(
      (left, right) =>
        String(right.createdAt ?? "").localeCompare(
          String(left.createdAt ?? ""),
        ) || String(right.id).localeCompare(String(left.id)),
    )
    .map((plan) => String(plan.id));
  for (const id of newestProjects) take({ kind: "project", id });
  for (const id of Object.keys(row.allocations.projects ?? {})) {
    take({ kind: "project", id });
  }
  row.quantity = allocationTotal(row.allocations);
}

function consumeCartAllocations(row, quantity, confirmed) {
  let remaining = Math.max(0, Math.floor(Number(quantity) || 0));
  const take = (owner) => {
    if (remaining <= 0) return;
    const amount = Math.min(remaining, getAllocationQuantity(row, owner));
    if (!amount) return;
    changeAllocation(row, owner, -amount);
    remaining -= amount;
  };
  const oldestProjects = [...plans.values()]
    .sort(
      (left, right) =>
        String(left.createdAt ?? "").localeCompare(
          String(right.createdAt ?? ""),
        ) || String(left.id).localeCompare(String(right.id)),
    )
    .map((plan) => String(plan.id));
  for (const id of oldestProjects) take({ kind: "project", id });
  for (const id of Object.keys(row.allocations.projects ?? {})) {
    take({ kind: "project", id });
  }
  take({ kind: "planning" });
  // Stock will also be reflected in the next reserve calculation. Allocate
  // that share before one-off requests so a delivery cannot clear both.
  take({ kind: "reserve" });
  take({ kind: "direct" });
  if (confirmed) take({ kind: "manual" });
}

function getCartAllocationSummary(itemHrid, enhancementLevel = 0) {
  const row = cart.get(itemKey(itemHrid, enhancementLevel));
  const allocations = normalizeAllocations(row?.allocations, row?.quantity);
  return clone({
    total: allocationTotal(allocations),
    manual: allocations.manual,
    planning: allocations.planning,
    ...(allocations.direct ? { direct: allocations.direct } : {}),
    reserve: allocations.reserve,
    project: Object.values(allocations.projects).reduce(
      (sum, quantity) => sum + quantity,
      0,
    ),
    projects: allocations.projects,
  });
}

function projectIdsFromCartRow(row) {
  return Object.keys(row?.allocations?.projects ?? {});
}

function pauseUnlistedProjectShopping(candidateIds) {
  let changed = false;
  for (const id of new Set(candidateIds ?? [])) {
    const stillListed = [...cart.values()].some(
      (row) => Number(row.allocations?.projects?.[id]) > 0,
    );
    const plan = plans.get(id);
    // Removing shopping rows is not the same as completing a production goal.
    if (!stillListed && plan?.cartManaged) {
      plan.cartManaged = false;
      changed = true;
    }
  }
  if (changed) savePlansAndEmit();
  return changed;
}

function releaseCartAllocation(owner, itemHrid = null, enhancementLevel = 0) {
  let changed = false;
  const rows = itemHrid
    ? [cart.get(itemKey(itemHrid, enhancementLevel))].filter(Boolean)
    : [...cart.values()];
  for (const row of rows) {
    const quantity = getAllocationQuantity(row, owner);
    if (!quantity) continue;
    changeAllocation(row, owner, -quantity);
    if (row.quantity <= 0 && !row.starred)
      cart.delete(itemKey(row.itemHrid, row.enhancementLevel));
    changed = true;
  }
  if (changed) saveCartAndEmit({ reason: "allocation" });
  return changed;
}

function removeCartAllocation(itemHrid, enhancementLevel, owner, quantity) {
  const key = itemKey(itemHrid, enhancementLevel);
  const row = cart.get(key);
  if (!row) return 0;
  const removed = Math.min(getAllocationQuantity(row, owner), quantity);
  changeAllocation(row, owner, -removed);
  if (row.quantity <= 0 && !row.starred) cart.delete(key);
  if (removed) saveCartAndEmit({ reason: "allocation" });
  return removed;
}

function moveCartAllocationToManual(
  itemHrid,
  enhancementLevel,
  owner,
  quantity,
) {
  const row = cart.get(itemKey(itemHrid, enhancementLevel));
  if (!row) return 0;
  const moved = Math.min(
    Math.max(0, Math.ceil(Number(quantity) || 0)),
    getAllocationQuantity(row, owner),
  );
  if (!moved) return 0;
  changeAllocation(row, owner, -moved);
  changeAllocation(row, { kind: "manual" }, moved);
  saveCartAndEmit({ reason: "allocation" });
  return moved;
}

function newCartRow(itemHrid, enhancementLevel, source) {
  return {
    itemHrid,
    enhancementLevel,
    name: resolveItemName(itemHrid),
    quantity: 0,
    allocations: emptyAllocations(),
    starred: false,
    threshold: null,
    baselineStock: getInventoryCount(itemHrid, enhancementLevel),
    source,
    updatedAt: new Date().toISOString(),
  };
}

function updateAllocationRow(key, row) {
  row.quantity = allocationTotal(row.allocations);
  row.baselineStock = getInventoryCount(row.itemHrid, row.enhancementLevel);
  row.updatedAt = new Date().toISOString();
  if (row.quantity || row.starred) cart.set(key, row);
  else cart.delete(key);
}

function setManualQuantity(itemHrid, quantity, enhancementLevel = 0) {
  const key = itemKey(itemHrid, enhancementLevel);
  const amount = Math.max(0, Math.ceil(Number(quantity) || 0));
  if (!key || !Number.isFinite(amount) || isCoin(itemHrid))
    return { ok: false };
  const row = cart.get(key);
  if (!row) return addToCart({ itemHrid, enhancementLevel, quantity: amount });
  row.allocations.manual = amount;
  updateAllocationRow(key, row);
  saveCartAndEmit();
  return { ok: true };
}

function reserveShortageFor(row) {
  if (!settings.autoRestockEnabled || !row.starred || !row.threshold) return 0;
  const available =
    getProjectedInventoryCount(row.itemHrid, row.enhancementLevel) -
    getProjectReservedInventory(row.itemHrid, row.enhancementLevel);
  return Math.max(0, row.threshold - available);
}

// Replace all calculated shares in a single pass. The planner already
// deducted inventory once and includes the reserve deficit in its total.
function syncPlanningRequirements(materials = []) {
  const demand = new Map();
  for (const material of materials) {
    const key = itemKey(material.itemHrid, material.enhancementLevel);
    if (!key || material.purchasable === false || isCoin(material.itemHrid))
      continue;
    const total = Math.max(
      0,
      Math.ceil(Number(material.remainingShortage) || 0),
    );
    const reserve = Math.min(
      total,
      Math.max(0, Math.ceil(Number(material.reserveShortage) || 0)),
    );
    demand.set(key, { planning: total - reserve, reserve });
  }
  planningMaterialKeys = new Set(demand.keys());
  let added = 0;
  let changed = false;
  for (const key of new Set([...cart.keys(), ...planningMaterialKeys])) {
    const required = demand.get(key);
    const { itemHrid, enhancementLevel } = parseItemKey(key);
    const row =
      cart.get(key) ?? newCartRow(itemHrid, enhancementLevel, "planning");
    const planning = required?.planning ?? 0;
    const reserve = required?.reserve ?? reserveShortageFor(row);
    if (
      row.allocations.planning === planning &&
      row.allocations.reserve === reserve
    )
      continue;
    if (planning + reserve > row.allocations.planning + row.allocations.reserve)
      added++;
    row.allocations.planning = planning;
    row.allocations.reserve = reserve;
    updateAllocationRow(key, row);
    changed = true;
  }
  if (changed) saveCartAndEmit({ reason: added ? "add" : "allocation", added });
  return { ok: true, added, skipped: 0, changed };
}

function addToCart(input) {
  const rows = Array.isArray(input) ? input : [input];
  let added = 0;
  let skipped = 0;
  for (const value of rows) {
    const itemHrid = normalizeItemHrid(value?.itemHrid ?? value?.itemId);
    const enhancementLevel = normalizeEnhancementLevel(value?.enhancementLevel);
    const quantity = Math.ceil(Number(value?.quantity) || 0);
    if (!itemHrid || quantity <= 0 || isCoin(itemHrid)) {
      skipped += 1;
      continue;
    }
    const key = itemKey(itemHrid, enhancementLevel);
    const row =
      cart.get(key) ??
      newCartRow(itemHrid, enhancementLevel, value.source ?? "manual");
    if (value.name) row.name = value.name;
    if (value.source) row.source = value.source;
    if (value.starred) row.starred = true;
    if (row.threshold == null && value.threshold != null)
      row.threshold = Math.max(0, Math.ceil(Number(value.threshold) || 0));
    row.baselineStock = getInventoryCount(itemHrid, enhancementLevel);
    row.updatedAt = new Date().toISOString();
    changeAllocation(row, allocationOwner(value), quantity);
    if (!planningMaterialKeys.has(key)) {
      row.allocations.reserve = reserveShortageFor(row);
      row.quantity = allocationTotal(row.allocations);
    }
    cart.set(key, row);
    added += 1;
  }
  if (added) saveCartAndEmit({ reason: "add", added });
  return { ok: added > 0, added, skipped };
}

function addRequirementsToCart(
  materials,
  source = "material",
  allocation = null,
) {
  return addToCart(
    (materials ?? [])
      .filter(
        (material) => material.purchasable && material.addableShortage > 0,
      )
      .map((material) => ({
        itemHrid: material.itemHrid,
        enhancementLevel: material.enhancementLevel,
        name: material.name,
        quantity: material.addableShortage,
        source,
        // Ad hoc recipe shopping is independent of explicit extras and
        // must survive a subsequent refresh of the automatic plan.
        allocation: allocation ?? { kind: "direct" },
      })),
  );
}

function aggregateRequirements(requirementGroups) {
  const materials = new Map();
  for (const group of requirementGroups ?? []) {
    for (const material of group ?? []) mergeMaterial(materials, material);
  }
  return [...materials.values()];
}

function setCartItemQuantity(itemHrid, quantity, enhancementLevel = 0) {
  const key = itemKey(itemHrid, enhancementLevel);
  const row = cart.get(key);
  if (!row) return { ok: false };
  const affectedProjects = projectIdsFromCartRow(row);
  const normalized = Math.max(0, Math.ceil(Number(quantity) || 0));
  if (!normalized && !row.starred) cart.delete(key);
  else {
    resizeCartAllocations(row, normalized);
    row.baselineStock = getInventoryCount(row.itemHrid, row.enhancementLevel);
    row.updatedAt = new Date().toISOString();
  }
  saveCartAndEmit();
  pauseUnlistedProjectShopping(affectedProjects);
  return { ok: true };
}

function updateCartItem(itemHrid, enhancementLevel, patch) {
  const key = itemKey(itemHrid, enhancementLevel);
  if (!key || isCoin(itemHrid)) return false;
  const row =
    cart.get(key) ??
    newCartRow(
      normalizeItemHrid(itemHrid),
      normalizeEnhancementLevel(enhancementLevel),
      "manual",
    );
  const affectedProjects = projectIdsFromCartRow(row);
  if (Object.hasOwn(patch, "quantity"))
    resizeCartAllocations(row, patch.quantity);
  if (Object.hasOwn(patch, "threshold")) {
    row.threshold =
      patch.threshold == null
        ? null
        : Math.max(0, Math.ceil(Number(patch.threshold) || 0));
    if (row.threshold) row.starred = true;
  }
  if (Object.hasOwn(patch, "starred")) row.starred = Boolean(patch.starred);
  if (Object.hasOwn(patch, "starred") || Object.hasOwn(patch, "threshold")) {
    if (!planningMaterialKeys.has(key) || !row.starred)
      row.allocations.reserve = reserveShortageFor(row);
    updateAllocationRow(key, row);
    emit("settings:change", {
      id: "threshold",
      itemHrid: row.itemHrid,
      enhancementLevel: row.enhancementLevel,
      value: row.threshold,
    });
  } else updateAllocationRow(key, row);
  saveCartAndEmit();
  if (Object.hasOwn(patch, "quantity"))
    pauseUnlistedProjectShopping(affectedProjects);
  return true;
}

function clearCartRow(key, row, preservePlanning) {
  if (!preservePlanning || !row.allocations.planning) return cart.delete(key);
  const { planning, reserve } = row.allocations;
  if (row.quantity === planning + reserve) return false;
  row.allocations = { ...emptyAllocations(), planning, reserve };
  updateAllocationRow(key, row);
  return true;
}

function removeFromCart(
  itemHrid,
  enhancementLevel = 0,
  { preservePlanning = false } = {},
) {
  const key = itemKey(itemHrid, enhancementLevel);
  const row = cart.get(key);
  if (!row) return { ok: false };
  const affectedProjects = projectIdsFromCartRow(row);
  const removed = clearCartRow(key, row, preservePlanning);
  if (removed) {
    saveCartAndEmit();
    pauseUnlistedProjectShopping(affectedProjects);
  }
  return { ok: removed };
}

function clearCart({ includeStarred = false, preservePlanning = false } = {}) {
  const affectedProjects = new Set();
  for (const [key, row] of cart) {
    if (includeStarred || !row.starred) {
      projectIdsFromCartRow(row).forEach((id) => affectedProjects.add(id));
      clearCartRow(key, row, preservePlanning);
    }
  }
  saveCartAndEmit();
  pauseUnlistedProjectShopping(affectedProjects);
  return { ok: true };
}

function applyAcquisition(itemHrid, enhancementLevel, quantity, options = {}) {
  const key = itemKey(itemHrid, enhancementLevel);
  const row = cart.get(key);
  const acquired = Math.max(0, Math.floor(Number(quantity) || 0));
  if (!row || !acquired || !settings.inventorySyncEnabled) return false;
  const before = row.quantity;
  const orderedBefore = [...cart.values()].filter((item) => item.quantity > 0);
  const fulfilledIndex = orderedBefore.indexOf(row);
  if (options.arrivedFirst) {
    changeAllocation(row, { kind: "manual" }, -acquired);
  } else {
    consumeCartAllocations(
      row,
      acquired,
      options.source === "market-confirmation",
    );
  }
  if (row.quantity === before) return false;
  row.baselineStock = getInventoryCount(row.itemHrid, row.enhancementLevel);
  row.updatedAt = new Date().toISOString();
  let fulfilled = false;
  if (row.quantity <= 0) {
    fulfilled = true;
    if (row.starred) row.quantity = 0;
    else cart.delete(key);
  }
  saveCartAndEmit();
  if (fulfilled) {
    const next = [
      ...orderedBefore.slice(fulfilledIndex + 1),
      ...orderedBefore.slice(0, fulfilledIndex),
    ].find(
      (item) =>
        item.quantity > 0 &&
        cart.has(itemKey(item.itemHrid, item.enhancementLevel)),
    );
    emit("item:fulfilled", {
      item: clone(row),
      source: options.source,
      nextItemKey: next ? itemKey(next.itemHrid, next.enhancementLevel) : "",
    });
    if (![...cart.values()].some((candidate) => candidate.quantity > 0)) {
      emit("all:fulfilled", {});
    }
  }
  return row.quantity !== before || fulfilled;
}

// If items_updated arrived first it already reduced automatic allocations.
// Remember only how much of that delivery *could* count as a manual buy.
// A known action output can never be matched to a later market receipt.
function rememberArrival(key, quantity, row) {
  if (!row?.quantity || !settings.inventorySyncEnabled) return;
  const now = Date.now();
  const queue = (unconfirmedArrivals.get(key) ?? []).filter(
    (entry) => entry.until > now,
  );
  const automatic = row.quantity - row.allocations.manual;
  queue.push({
    quantity,
    extra: Math.min(row.allocations.manual, Math.max(0, quantity - automatic)),
    until: now + PURCHASE_SUPPRESSION_MS,
  });
  unconfirmedArrivals.set(key, queue.slice(-32));
}

function matchArrival(key, quantity) {
  const now = Date.now();
  const queue = (unconfirmedArrivals.get(key) ?? []).filter(
    (entry) => entry.until > now,
  );
  const index = queue.findIndex((entry) => entry.quantity === quantity);
  const arrived = index === -1 ? null : queue.splice(index, 1)[0];
  if (queue.length) unconfirmedArrivals.set(key, queue);
  else unconfirmedArrivals.delete(key);
  return arrived;
}

function confirmMarketPurchase(
  itemHrid,
  quantity,
  enhancementLevel = 0,
  receiptId = null,
  fromNotification = false,
) {
  const key = itemKey(itemHrid, enhancementLevel);
  const acquired = Math.max(0, Math.floor(Number(quantity) || 0));
  if (
    !key ||
    !acquired ||
    !Number.isFinite(acquired) ||
    !settings.inventorySyncEnabled
  )
    return false;
  // Use the identity of a fill, never its amount or its order. Two fills
  // of the same order can have identical quantities.
  if (receiptId != null) {
    const id = key + ":" + receiptId;
    if (confirmedReceipts.has(id)) return false;
    confirmedReceipts.add(id);
    if (confirmedReceipts.size > 512)
      confirmedReceipts.delete(confirmedReceipts.values().next().value);
  }
  const arrival = matchArrival(key, acquired);
  if (fromNotification && receiptId == null) {
    // Some servers omit transaction IDs. An identical second notification
    // may be a replay: settle it only with its own inventory increase.
    const previous = anonymousReceipts.get(key);
    if (
      !arrival &&
      previous?.quantity === acquired &&
      previous.until > Date.now()
    ) {
      previous.awaiting += 1;
      return false;
    }
    anonymousReceipts.set(key, {
      quantity: acquired,
      awaiting: 0,
      until: Date.now() + PURCHASE_SUPPRESSION_MS,
    });
  }
  if (arrival) {
    return applyAcquisition(itemHrid, enhancementLevel, arrival.extra, {
      source: "market-confirmation",
      arrivedFirst: true,
    });
  }
  if (!cart.get(key)?.quantity) return false;
  purchaseSuppressions.set(key, {
    quantity: getPendingPurchaseCount(key) + acquired,
    expiresAt: Date.now() + PURCHASE_SUPPRESSION_MS,
  });
  const applied = applyAcquisition(itemHrid, enhancementLevel, acquired, {
    source: "market-confirmation",
  });
  runtime.api.planning?.recalculate?.();
  return applied;
}

function consumePurchaseSuppression(key, delta) {
  const suppression = purchaseSuppressions.get(key);
  if (!suppression || Date.now() > suppression.expiresAt) {
    purchaseSuppressions.delete(key);
    return delta;
  }
  const remaining = Math.max(0, delta - suppression.quantity);
  suppression.quantity = Math.max(0, suppression.quantity - delta);
  if (!suppression.quantity) purchaseSuppressions.delete(key);
  return remaining;
}

function getPendingPurchaseCount(key) {
  const pending = purchaseSuppressions.get(key);
  if (!pending) return 0;
  if (Date.now() <= pending.expiresAt) return pending.quantity;
  purchaseSuppressions.delete(key);
  return 0;
}

function getProjectShortage(plan, key, reserved) {
  const quantity =
    reserved?.byPlan.find(({ id }) => id === plan.id)?.quantity ?? 0;
  return Math.max(
    0,
    getRemainingPlanDemand(plan, plan.materials?.[key]) - quantity,
  );
}

// Manual purchases are additional; no cart quantity covers a new goal.
function getPlanningCartCoverage() {
  return 0;
}

function reconcileProjectCartAllocations(trimOnly = false) {
  const activePlans = getActivePlansInOrder().filter(
    (plan) => plan.cartManaged,
  );
  const reserved = getProjectReservations();
  const demandsByKey = new Map();
  for (const plan of activePlans) {
    for (const key of Object.keys(plan.materials ?? {})) {
      const demand = getProjectShortage(plan, key, reserved.get(key));
      if (!demand || isCoin(parseItemKey(key).itemHrid)) continue;
      if (!demandsByKey.has(key)) demandsByKey.set(key, []);
      demandsByKey.get(key).push({ planId: String(plan.id), demand });
    }
  }
  const desiredByKey = new Map();
  for (const [key, demands] of demandsByKey) {
    let coverage = getPendingPurchaseCount(key);
    const desired = {};
    for (const { planId, demand } of demands) {
      const applied = Math.min(demand, coverage);
      if (demand > applied) desired[planId] = demand - applied;
      coverage -= applied;
    }
    desiredByKey.set(key, desired);
  }

  let changed = false;
  for (const [key, row] of [...cart]) {
    let rowChanged = false;
    const current = normalizeAllocations(
      row.allocations,
      row.quantity,
    ).projects;
    const desired = desiredByKey.get(key) ?? {};
    const projectIds = new Set([
      ...Object.keys(current),
      ...Object.keys(desired),
    ]);
    for (const id of projectIds) {
      const delta = (desired[id] ?? 0) - (current[id] ?? 0);
      if (!delta || (trimOnly && delta > 0)) continue;
      changeAllocation(row, { kind: "project", id }, delta);
      changed = true;
      rowChanged = true;
    }
    if (!rowChanged) continue;
    row.baselineStock = getInventoryCount(row.itemHrid, row.enhancementLevel);
    row.updatedAt = new Date().toISOString();
    if (row.quantity <= 0 && !row.starred) cart.delete(key);
  }

  if (trimOnly) return changed;
  const additions = [];
  for (const [key, desired] of desiredByKey) {
    if (cart.has(key)) continue;
    const parsed = parseItemKey(key);
    for (const [projectId, quantity] of Object.entries(desired)) {
      additions.push({
        itemHrid: parsed.itemHrid,
        enhancementLevel: parsed.enhancementLevel,
        name: resolveItemName(parsed.itemHrid),
        quantity,
        source: "project",
        allocation: { kind: "project", projectId },
      });
    }
  }
  if (changed) saveCartAndEmit({ reason: "allocation" });
  const added = additions.length ? addToCart(additions).added : 0;
  return changed || added > 0;
}

function applyInventoryUpdates(items, source = "inventory") {
  const before = inventoryCounts();
  for (const item of items ?? []) {
    if (!item?.itemHrid) continue;
    const key = inventoryEntryKey(item);
    for (const [currentKey, current] of inventoryEntries) {
      if (matchesInventoryEntry(key, item, currentKey, current))
        inventoryEntries.delete(currentKey);
    }
    if (Number(item.count) > 0) inventoryEntries.set(key, { ...item });
  }
  inventoryCountSnapshot = null;
  reservationSnapshot = null;
  const after = inventoryCounts();
  const keys = new Set([...before.keys(), ...after.keys()]);
  const changes = [...keys]
    .map((key) => ({
      key,
      ...parseItemKey(key),
      before: before.get(key) ?? 0,
      after: after.get(key) ?? 0,
      delta: (after.get(key) ?? 0) - (before.get(key) ?? 0),
    }))
    .filter((change) => change.delta !== 0);
  if (!changes.length) return;
  for (const {
    key,
    delta,
    itemHrid,
    enhancementLevel,
    after: owned,
  } of changes) {
    const row = cart.get(key);
    if (row) row.baselineStock = owned;
    if (delta <= 0) continue;
    let incoming =
      source === "production" ? delta : consumePurchaseSuppression(key, delta);
    if (!incoming) continue;
    if (source === "inventory") {
      const receipt = anonymousReceipts.get(key);
      if (receipt?.awaiting && receipt.until > Date.now()) {
        const fills = Math.min(
          receipt.awaiting,
          Math.floor(incoming / receipt.quantity),
        );
        if (fills) {
          const confirmed = fills * receipt.quantity;
          receipt.awaiting -= fills;
          incoming -= confirmed;
          applyAcquisition(itemHrid, enhancementLevel, confirmed, {
            source: "market-confirmation",
          });
        }
      }
      if (incoming) rememberArrival(key, incoming, row);
    }
    if (incoming)
      applyAcquisition(itemHrid, enhancementLevel, incoming, { source });
  }
  reconcileProjectCartAllocations();
  refreshPlanProgress();
  emit("inventory:change", {
    changes: changes.map(({ key: _key, ...change }) => change),
  });
  applyRestockThresholds();
  persistData();
}

function replaceInventorySnapshot(items) {
  if (!Array.isArray(items)) return null;
  const snapshot = items
    .filter((item) => item?.itemHrid && Number(item.count) > 0)
    .map((item) => ({ ...item }));
  const before = inventoryCounts();
  const removals = [...inventoryEntries.values()].map((item) => ({
    ...item,
    count: 0,
  }));
  if (awaitingInventory) loadCharacterData(activeCharacterId, snapshot);
  else applyInventoryUpdates([...removals, ...snapshot], "snapshot");
  const after = inventoryCounts();
  const keys = new Set([...before.keys(), ...after.keys()]);
  const changedItemCount = [...keys].filter(
    (key) => (before.get(key) ?? 0) !== (after.get(key) ?? 0),
  ).length;
  return {
    stackCount: snapshot.length,
    changedItemCount,
    cartItemCount: [...cart.values()].filter((row) => row.quantity > 0).length,
    projectCount: [...plans.values()].filter(
      (plan) => plan.status !== "completed",
    ).length,
  };
}

function applyRestockThresholds() {
  let changed = false;
  let added = 0;
  for (const [key, row] of cart) {
    // Plan rows use post-production availability calculated in planning.js.
    if (planningMaterialKeys.has(key)) continue;
    const required = reserveShortageFor(row);
    if (required === row.allocations.reserve) continue;
    if (required > row.allocations.reserve) added += 1;
    row.allocations.reserve = required;
    updateAllocationRow(key, row);
    changed = true;
  }
  if (changed) saveCartAndEmit({ reason: added ? "add" : "allocation", added });
}

function getPlans() {
  refreshPlanProgress();
  return clone(
    [...plans.values()].map((plan) => ({
      ...plan,
      name: resolveActionName(plan.actionHrid) || plan.name,
    })),
  );
}

function savePlansAndEmit() {
  refreshPlanProgress();
  reservationSnapshot = null;
  reconcileProjectCartAllocations();
  persistData();
  emit("plan:change", { plans: getPlans() });
  applyRestockThresholds();
}

function collectPlanMaterials(materials) {
  const totals = new Map();
  for (const material of materials) {
    if (!material.purchasable) continue;
    const key = itemKey(material.itemHrid, material.enhancementLevel);
    const demand = Math.max(0, Number(material.suggested) || 0);
    if (!key || !demand || isCoin(material.itemHrid)) continue;
    totals.set(key, (totals.get(key) ?? 0) + demand);
  }
  return Object.fromEntries(totals);
}

function findMatchingPlan(actionHrid, targetCount, lockedMaterials) {
  const keys = lockedMaterials && Object.keys(lockedMaterials);
  let resumed;
  for (const plan of plans.values()) {
    if (plan.status === "completed" || plan.actionHrid !== actionHrid) continue;
    const exact = plan.targetCount === targetCount;
    if (!exact && plan.targetCount - plan.progress !== targetCount) continue;
    if (
      keys &&
      (Object.keys(plan.materials ?? {}).length !== keys.length ||
        keys.some((key) => {
          const amount = plan.materials[key];
          return (
            (exact ? amount : getRemainingPlanDemand(plan, amount)) !==
            lockedMaterials[key]
          );
        }))
    )
      continue;
    if (exact) return plan;
    resumed ??= plan;
  }
  return resumed;
}

function createPlan(actionHrid, count, materials = null) {
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  if (!detail) return null;
  const targetCount = Math.max(1, Math.ceil(Number(count) || 1));
  const calculated =
    materials ??
    (settings.upgradeChainEnabled
      ? calculateUpgradeChain(actionHrid, targetCount).leaves
      : calculateRequirements(actionHrid, targetCount).materials);
  const lockedMaterials = collectPlanMaterials(calculated);
  const matching = findMatchingPlan(actionHrid, targetCount, lockedMaterials);
  if (matching) return clone({ ...matching, reused: true });
  const output = runtime.api.getExpectedOutputs?.(detail)?.[0] ?? null;
  const id =
    globalThis.crypto?.randomUUID?.() ?? `plan-${Date.now()}-${Math.random()}`;
  const plan = {
    id,
    actionHrid,
    name: detail.name ?? actionHrid.split("/").at(-1),
    targetCount,
    materials: lockedMaterials,
    outputItemHrid: output?.itemHrid ?? null,
    outputPerAction: Number(output?.count) || 0,
    baselineOutput: output ? getInventoryCount(output.itemHrid, 0) : 0,
    onlineProgress: 0,
    progress: 0,
    status: "active",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  plans.set(id, plan);
  savePlansAndEmit();
  return clone(plan);
}

function addProjectRequirementsToCart(planId) {
  const plan = plans.get(planId);
  if (!plan || plan.status === "completed")
    return { ok: false, added: 0, skipped: 0 };
  const before = new Map([...cart].map(([key, row]) => [key, row.quantity]));
  plan.cartManaged = true;
  savePlansAndEmit();
  const added = [...cart].filter(
    ([key, row]) => row.quantity > (before.get(key) ?? 0),
  ).length;
  return { ok: true, added, skipped: 0 };
}

function refreshPlanProgress() {
  for (const plan of plans.values()) {
    if (plan.status === "completed") continue;
    const previous = plan.progress;
    plan.progress = Math.min(
      plan.targetCount,
      Math.max(plan.progress ?? 0, plan.onlineProgress ?? 0),
    );
    if (plan.progress >= plan.targetCount) plan.status = "completed";
    if (previous !== plan.progress || plan.status === "completed")
      reservationSnapshot = null;
  }
}

function recordActionCompletion(payload) {
  const action =
    payload?.endCharacterAction ?? payload?.characterAction ?? payload;
  const actionHrid =
    action?.actionHrid ??
    action?.hrid ??
    runtime.state.currentActionsHridList?.find(
      (candidate) => String(candidate.id) === String(action?.id),
    )?.actionHrid;
  let remaining = completedActionCount(payload);
  if (!actionHrid || !remaining) return;
  let changed = false;
  for (const plan of plans.values()) {
    if (
      plan.status === "completed" ||
      plan.enabled === false ||
      plan.actionHrid !== actionHrid ||
      plan.progress >= plan.targetCount
    )
      continue;
    const applied = Math.min(remaining, plan.targetCount - plan.progress);
    plan.onlineProgress = plan.progress + applied;
    remaining -= applied;
    plan.updatedAt = new Date().toISOString();
    changed = true;
    if (!remaining) break;
  }
  if (changed) savePlansAndEmit();
  if (remaining > 0)
    emit("production:completed", {
      actionHrid,
      count: remaining,
      // A combined action frame also contains the legacy project's outputs.
      // Let the new goal use only the unclaimed count in that case.
      payload: changed ? null : payload,
    });
}

function updatePlan(id, patch) {
  const plan = plans.get(id);
  if (!plan) return false;
  if (Object.hasOwn(patch, "enabled")) plan.enabled = Boolean(patch.enabled);
  if (Object.hasOwn(patch, "targetCount")) {
    plan.targetCount = Math.max(1, Math.ceil(Number(patch.targetCount) || 1));
    const chain = settings.upgradeChainEnabled
      ? calculateUpgradeChain(plan.actionHrid, plan.targetCount).leaves
      : calculateRequirements(plan.actionHrid, plan.targetCount).materials;
    plan.materials = collectPlanMaterials(chain);
  }
  if (patch.status === "completed" || patch.status === "active") {
    if (
      patch.status === "active" &&
      plan.status === "completed" &&
      plan.progress >= plan.targetCount
    ) {
      plan.progress = 0;
      plan.onlineProgress = 0;
    }
    plan.status = patch.status;
  }
  plan.updatedAt = new Date().toISOString();
  savePlansAndEmit();
  runtime.api.planning?.reconcilePlanningCart?.();
  return true;
}

function removePlan(id) {
  const removed = plans.delete(id);
  if (removed) {
    savePlansAndEmit();
    runtime.api.planning?.reconcilePlanningCart?.();
  }
  return removed;
}

function parsePurchaseConfirmation(payload) {
  if (
    payload?.type !== "info" ||
    payload?.message !== "infoNotification.buyOrderCompleted"
  ) {
    return null;
  }
  const variables = new Map(
    (Array.isArray(payload.variables) ? payload.variables : [])
      .filter((entry) => entry?.name)
      .map((entry) => [entry.name, entry.data]),
  );
  return {
    receiptId:
      payload.transactionId ??
      payload.notificationId ??
      payload.messageId ??
      payload.eventId ??
      payload.id ??
      variables.get("transactionId") ??
      variables.get("tradeId") ??
      null,
    itemHrid: normalizeItemHrid(variables.get("itemHrid")),
    quantity: Math.max(0, Math.floor(Number(variables.get("count")) || 0)),
    enhancementLevel: normalizeEnhancementLevel(
      variables.get("enhancementLevel"),
    ),
  };
}

function installMessageHandlers() {
  runtime.onMessage("init_character_data", (payload) => {
    loadCharacterDataFromMessage(payload);
  });
  runtime.onMessage("items_updated", (payload) => {
    if (awaitingInventory) return;
    applyInventoryUpdates(payload.endCharacterItems ?? []);
  });
  runtime.onMessage("action_completed", (payload) => {
    if (awaitingInventory) return;
    recordActionCompletion(payload);
    if (payload.endCharacterItems?.length) {
      applyInventoryUpdates(payload.endCharacterItems, "production");
    }
  });
  const notified = new WeakSet();
  runtime.onMessage("info", (payload) => {
    if (awaitingInventory) return;
    const purchase = parsePurchaseConfirmation(payload);
    if (purchase?.itemHrid && purchase.quantity && !notified.has(payload)) {
      notified.add(payload);
      confirmMarketPurchase(
        purchase.itemHrid,
        purchase.quantity,
        purchase.enhancementLevel,
        purchase.receiptId,
        true,
      );
    }
  });
}

function exposePublicApi() {
  const pageWindow = globalThis.unsafeWindow ?? globalThis.window ?? globalThis;
  const root = pageWindow.MWITools ?? {};
  const publicApi = {
    version: "1.0.0",
    apiVersion: 1,
    get ready() {
      return ready;
    },
    getCartItems,
    getCartItem,
    hasCartItem: (itemHrid, enhancementLevel = 0) =>
      cart.has(itemKey(itemHrid, enhancementLevel)),
    getCartCount: () => cart.size,
    addToCart,
    setCartItemQuantity,
    removeFromCart,
    clearCart,
    resolveItemName,
    resolveActionName,
    normalizeItemId: (value) => normalizeItemHrid(value).replace("/items/", ""),
    openMarketplace: (itemHrid, enhancementLevel = 0) =>
      runtime.api.openProcurementMarketplace?.(itemHrid, enhancementLevel) ??
      false,
    on,
    off,
  };
  root.shopping = publicApi;
  pageWindow.MWITools = root;
  return publicApi;
}

installMessageHandlers();
const publicApi = exposePublicApi();

Object.assign(runtime.api, {
  procurement: {
    defaults: DEFAULT_SETTINGS,
    on,
    off,
    emit,
    get ready() {
      return ready;
    },
    get activeCharacterId() {
      return activeCharacterId;
    },
    normalizeItemHrid,
    itemKey,
    parseItemKey,
    resolveItemName,
    resolveActionName,
    getSettings,
    setSetting,
    loadCharacterData,
    getInventoryCount,
    getProjectedInventoryCount,
    getEffectiveInventory,
    getLockedDetails,
    getProjectReservedInventory,
    getInventoryAllocationSnapshot,
    suggestedMaterialCount,
    calculateRequirements,
    getProducerAction,
    calculateUpgradeChain,
    selectUpgradeChainMaterials,
    aggregateRequirements,
    getCartItems,
    getCartItem,
    getRequirementCartCount,
    setCartOrder,
    getCartAllocationSummary,
    syncPlanningRequirements,
    setManualQuantity,
    getPlanningCartCoverage,
    addToCart,
    addRequirementsToCart,
    releaseCartAllocation,
    moveCartAllocationToManual,
    removeCartAllocation,
    setCartItemQuantity,
    updateCartItem,
    removeFromCart,
    clearCart,
    getPlans,
    createPlan,
    hasMatchingPlan: (actionHrid, count, materials) =>
      Boolean(
        findMatchingPlan(actionHrid, count, collectPlanMaterials(materials)),
      ),
    addProjectRequirementsToCart,
    updatePlan,
    removePlan,
    getPlanningData,
    setPlanningData,
    confirmMarketPurchase,
    applyInventoryUpdates,
    replaceInventorySnapshot,
    applyRestockThresholds,
    recordActionCompletion,
    parsePurchaseConfirmation,
    publicApi,
  },
});

globalThis.addEventListener?.("mwitools-shared-storage", (event) => {
  if (
    !awaitingInventory &&
    event.detail?.key === activeStorageKey.replace(":china:", ":production:")
  )
    loadCharacterData(activeCharacterId);
});
