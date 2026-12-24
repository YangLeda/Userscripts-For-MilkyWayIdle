import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><head></head><body></body>", {
  url: "https://www.milkywayidle.com/",
});
globalThis.document = dom.window.document;
globalThis.Element = dom.window.Element;
globalThis.localStorage = dom.window.localStorage;
globalThis.location = dom.window.location;
globalThis.window = dom.window;
localStorage.setItem("i18nextLng", "zh-CN");
const intervals = new Map();
let nextInterval = 1;
globalThis.setInterval = (callback) => {
  const id = nextInterval++;
  intervals.set(id, callback);
  return id;
};
globalThis.clearInterval = (id) => intervals.delete(id);
const settleDom = () => new Promise((resolve) => setTimeout(resolve, 30));

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/game-data.js");
await import("../src/core/state.js");
await import("../src/core/market.js");
await import("../src/core/action-projection.js");
await import("../src/core/procurement.js");
await import("../src/core/planning.js");
const { registerGameLocaleResources } =
  await import("../src/core/game-localization.js");
registerGameLocaleResources("zh", {
  itemNames: { "/items/nail": "钉子" },
  actionNames: { "/actions/crafting/nail": "制作钉子" },
  monsterNames: { "/monsters/rat": "老鼠" },
  abilityNames: { "/abilities/strike": "猛击" },
  houseRoomNames: { "/house_rooms/workshop": "工作室" },
});
runtime.config.isZH = true;
runtime.api.numberFormatter = (value) => {
  const number = Number(value);
  if (Math.abs(number) >= 1_000_000)
    return `${Number((number / 1_000_000).toFixed(2))}M`;
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: 2,
  }).format(number);
};
runtime.api.formatExactNumber = (value) =>
  new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 20 }).format(value);
runtime.api.getLatestAssetSnapshot = () => null;
runtime.api.getSelfBuildScores = async () => ({
  assets: { allHouses: 0, allAbilities: 0 },
});
runtime.api.getGuildShrineValue = () => 0;
const { AssetHistoryStore, getUtc8DayKey } =
  await import("../src/features/asset-history/10-store.js");
const { AssetCenter } =
  await import("../src/features/asset-history/25-center.js");
const {
  ASSET_COMPONENT_SHARE_TEMPLATE_COUNT,
  ASSET_SHARE_TEMPLATE_COUNT,
  buildAssetComponentShareMessage,
  buildAssetShareMessage,
  createAssetHistoryUi,
  findCharacterManagementLoadoutTab,
  pasteAssetShareToChat,
} = await import("../src/features/asset-history/30-panel.js");
const { createPlanningUi } = await import("../src/features/planning.js");

function gameShell(labels = ["库存", "装备", "技能", "房屋", "配装"]) {
  const shell = document.createElement("main");
  shell.className = "CharacterManagement_characterManagement__test";
  shell.innerHTML = `
    <nav class="MuiTabs-flexContainer"><button role="tab" type="button" class="NavigationTabs_selected__test" aria-selected="true" data-active="true">${labels[0]}</button><button role="tab" type="button" aria-selected="false">${labels[1]}</button><button role="tab" type="button" aria-selected="false">${labels[2]}</button><button role="tab" type="button" id="house" aria-selected="false">${labels[3]}</button><button role="tab" type="button" id="loadout" aria-selected="false">${labels[4]} <span>0</span></button></nav>
    <section class="Inventory_panel__test"><input placeholder="物品搜索"></section>
  `;
  const nativeTabs = [...shell.querySelectorAll('button[role="tab"]')];
  for (const button of nativeTabs) {
    button.addEventListener("click", () => {
      for (const candidate of nativeTabs) {
        const selected = candidate === button;
        candidate.setAttribute("aria-selected", String(selected));
        candidate.dataset.active = String(selected);
        candidate.classList.toggle("NavigationTabs_selected__test", selected);
      }
    });
  }
  document.body.appendChild(shell);
  return shell;
}

test("P/L summary separates liquid and non-current changes on the next row", () => {
  document.body.replaceChildren();
  intervals.clear();
  gameShell();
  const scope = runtime.createCleanupScope();
  const store = new AssetHistoryStore(localStorage);
  const scopeKey = "production:pl-cards";
  const today = getUtc8DayKey();
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  store.insertDay(
    yesterday,
    {
      equipment: 100,
      inventory: 200,
      marketListings: 300,
      houses: 400,
      abilities: 500,
      nonTradableTokens: 600,
      guildTokenValue: 20,
      shrine: 700,
    },
    scopeKey,
  );
  const ui = createAssetHistoryUi({ scope, store, scopeKey });
  document.querySelector("#mwitools-asset-history-tab").click();
  ui.update({
    values: {
      total: 3_100,
      liquid: 750,
      fixed: 2_350,
      equipment: 150,
      inventory: 250,
      marketListings: 350,
      houses: 450,
      abilities: 550,
      nonTradableTokens: 650,
      guildTokenValue: 90,
      shrine: 700,
    },
  });
  assert.equal(
    document.querySelector("#mwi-asset-liquid-change").textContent,
    "+150",
  );
  assert.equal(
    document.querySelector("#mwi-asset-fixed-change").textContent,
    "+80",
  );
  assert.deepEqual(
    [...document.querySelectorAll(".mwi-asset-summary .mwi-asset-card")].map(
      (card) => card.querySelector(".mwi-asset-card-label").textContent,
    ),
    [
      "当前总资产",
      "总盈亏",
      "流动资产盈亏",
      "非流动资产盈亏",
      "盈亏比例",
      "近 7 日平均",
    ],
  );
  ui.destroy();
  scope.cleanup();
});

test("P/L mounts beside character tabs in non-English game languages", () => {
  document.body.replaceChildren();
  intervals.clear();
  const shell = gameShell([
    "Inventario",
    "Equipo",
    "Habilidades",
    "Casa",
    "Configuraciones",
  ]);
  const scope = runtime.createCleanupScope();
  const ui = createAssetHistoryUi({
    scope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:7",
  });

  const tab = document.querySelector("#mwitools-asset-history-tab");
  assert.ok(tab);
  assert.equal(tab.previousElementSibling, shell.querySelector("#loadout"));
  assert.equal(tab.parentElement, shell.querySelector("nav"));

  ui.destroy();
  scope.cleanup();
});

test("Loadouts survives both native fifth-tab layouts, four tabs and reordered badges", () => {
  for (const labels of [
    ["库存", "装备", "技能", "房屋", "配装"],
    ["Inventory", "Equipment", "Abilities", "Talismans", "Loadouts"],
    ["庫存", "裝備", "技能", "符石", "配裝"],
    ["Inventario", "Equipo", "Habilidades", "Talismanes", "Configuraciones"],
    ["", "", "", "", ""],
  ]) {
    document.body.replaceChildren();
    const shell = gameShell(labels);
    const loadout = shell.querySelector("#loadout");
    const fourth = shell.querySelector("#house");
    assert.equal(findCharacterManagementLoadoutTab(), loadout);
    fourth.remove();
    assert.equal(findCharacterManagementLoadoutTab(), loadout);
    loadout.setAttribute("aria-label", "Loadouts 12");
    loadout.innerHTML = '<span class="MuiBadge-root">12</span>';
    loadout.after(fourth);
    assert.equal(findCharacterManagementLoadoutTab(), loadout);
  }
  document.body.replaceChildren();
  const shell = gameShell();
  shell.querySelector("#loadout").remove();
  assert.equal(findCharacterManagementLoadoutTab(), null);
  shell.querySelector("#house").textContent = "Talismans";
  assert.equal(findCharacterManagementLoadoutTab(), null);
});

test("visible four-tab character bar wins over hidden five-tab bars and remounts P/L and Planning together", async (t) => {
  document.body.replaceChildren();
  const desktop = gameShell();
  const mobile = gameShell([
    "Inventory",
    "Equipment",
    "Abilities",
    "Talismans",
    "Loadouts",
  ]);
  mobile.querySelector("#house").remove();
  mobile.querySelector("nav").getBoundingClientRect = () => ({
    width: 320,
    height: 24,
  });
  const scope = runtime.createCleanupScope();
  const assets = createAssetHistoryUi({
    scope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:layout",
  });
  const planning = createPlanningUi({ scope });
  t.after(() => {
    scope.cleanup();
    planning.destroy();
    assets.destroy();
  });
  function check(shell) {
    const tabs = [
      ...document.querySelectorAll("[data-mwitools-character-tab]"),
    ];
    assert.deepEqual(
      tabs.map((tab) => tab.id),
      ["mwitools-asset-history-tab", "mwitools-planning-tab"],
    );
    assert.equal(
      tabs[0].previousElementSibling,
      shell.querySelector("#loadout"),
    );
    assert.equal(tabs[1].previousElementSibling, tabs[0]);
    for (const tab of tabs) {
      const panel = document.getElementById(tab.getAttribute("aria-controls"));
      assert.equal(panel.parentElement, shell);
      assert.equal(document.querySelectorAll("#" + panel.id).length, 1);
    }
  }
  check(mobile);
  mobile.setAttribute("aria-hidden", "true");
  desktop.querySelector("#house").textContent = "符石";
  const content = desktop.querySelector("section");
  content.className = "Talismans_talismans__test";
  content.replaceChildren();
  await settleDom();
  check(desktop);
  desktop.querySelector("#mwitools-asset-history-tab").click();
  assert.equal(content.hidden, true);
  desktop.querySelector("#house").click();
  assert.equal(content.hidden, false);
  desktop.hidden = true;
  mobile.removeAttribute("aria-hidden");
  await settleDom();
  check(mobile);
});

test("Planning alone recovers after a partial tab redraw and changing the visible breakpoint", async (t) => {
  document.body.replaceChildren();
  const first = gameShell();
  const second = gameShell();
  for (const shell of [first, second]) shell.querySelector("#house").remove();
  first.querySelector("nav").replaceChildren();
  second.style.display = "none";
  const scope = runtime.createCleanupScope();
  const planning = createPlanningUi({ scope });
  t.after(() => {
    scope.cleanup();
    planning.destroy();
  });
  const selector = "#mwitools-planning-tab";
  assert.equal(document.querySelector(selector), null);
  first.querySelector("nav").innerHTML = second.querySelector("nav").innerHTML;
  await settleDom();
  const tab = document.querySelector(selector);
  assert.equal(tab?.previousElementSibling, first.querySelector("#loadout"));
  first.style.display = "none";
  second.style.display = "";
  window.dispatchEvent(new window.Event("resize"));
  await settleDom();
  assert.equal(tab.isConnected, false);
  assert.equal(document.querySelectorAll(selector).length, 1);
  assert.equal(
    document.querySelector(selector).previousElementSibling,
    second.querySelector("#loadout"),
  );
  assert.equal(document.querySelector("#mwitools-asset-history-tab"), null);
});

test("规划 mounts beside P/L and keeps icon pickers stable during updates", async () => {
  document.body.replaceChildren();
  intervals.clear();
  const shell = gameShell();
  shell
    .querySelector("section")
    .insertAdjacentHTML(
      "beforeend",
      '<svg><use href="/static/media/items_sprite.test.svg#nail"></use></svg><svg><use href="/static/media/skills_sprite.test.svg#carpentry"></use></svg>',
    );
  runtime.state.initData_itemDetailMap = {
    "/items/nail": { name: "Nail", isTradable: true, sortIndex: 1 },
    "/items/board": { name: "Board", isTradable: true, sortIndex: 2 },
  };
  runtime.state.initData_actionDetailMap = {
    "/actions/crafting/nail": {
      hrid: "/actions/crafting/nail",
      name: "Nail",
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      inputItems: [{ itemHrid: "/items/board", count: 1 }],
      outputItems: [{ itemHrid: "/items/nail", count: 1 }],
    },
  };
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {};
  runtime.state.currentEquipmentMap = {};
  runtime.state.actionTypeBuffSources = {};
  runtime.state.initData_shopItemDetailMap = {};
  runtime.state.initData_characterItems = [];
  runtime.state.initData_houseRoomDetailMap = {
    "/house_rooms/workshop": {
      hrid: "/house_rooms/workshop",
      name: "Workshop",
      skillHrid: "/skills/carpentry",
      sortIndex: 1,
      upgradeCostsMap: {
        6: [{ itemHrid: "/items/nail", count: 10_000 }],
        7: [{ itemHrid: "/items/nail", count: 2_345 }],
        8: [{ itemHrid: "/items/nail", count: 30 }],
      },
    },
  };
  runtime.state.initData_characterHouseRoomMap = {
    "/house_rooms/workshop": {
      houseRoomHrid: "/house_rooms/workshop",
      level: 5,
    },
  };
  runtime.api.procurement.loadCharacterData("planning-ui");
  const assetScope = runtime.createCleanupScope();
  const assetUi = createAssetHistoryUi({
    scope: assetScope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:planning-ui",
  });
  const planningScope = runtime.createCleanupScope();
  const planningUi = createPlanningUi({ scope: planningScope });

  const assetTab = document.querySelector("#mwitools-asset-history-tab");
  const planningTab = document.querySelector("#mwitools-planning-tab");
  assert.ok(assetTab);
  assert.ok(planningTab);
  assert.equal(planningTab.previousElementSibling, assetTab);
  planningTab.click();
  await settleDom();
  const panel = document.querySelector("#mwitools-planning-panel");
  assert.equal(document.querySelector("#mwitools-planning-tab"), planningTab);
  assert.equal(panel.hidden, false);
  const search = panel.querySelector(".planning-search-input");
  search.focus();
  search.dispatchEvent(new window.Event("input", { bubbles: true }));
  const results = panel.querySelector(
    ".planning-search-wrap .planning-results",
  );
  assert.equal(results.dataset.open, "true");
  assert.match(
    results.querySelector(".planning-option-icon").innerHTML,
    /items_sprite/,
  );
  assert.equal(results.querySelectorAll(".planning-option").length, 1);
  assert.match(results.textContent, /钉子/);
  assert.doesNotMatch(results.textContent, /Board/);

  runtime.api.procurement.emit("inventory:change", {});
  await settleDom();
  assert.equal(panel.querySelector(".planning-search-input"), search);
  assert.equal(results.dataset.open, "true");

  panel.querySelector(".planning-picker-button").click();
  const houseResults = panel.querySelector(
    ".planning-house-wrap .planning-results",
  );
  assert.equal(houseResults.dataset.open, "true");
  assert.match(
    houseResults.querySelector(".planning-option-icon").innerHTML,
    /skills_sprite/,
  );
  assert.match(houseResults.textContent, /工作室/);
  houseResults.querySelector(".planning-option").click();
  const level = panel.querySelector(".planning-level-select");
  level.value = "8";
  runtime.api.procurement.emit("inventory:change", {});
  await settleDom();
  assert.equal(level.value, "8");
  panel
    .querySelector(".planning-house-wrap")
    .closest(".planning-add-card")
    .querySelector(".planning-primary")
    .click();
  await settleDom();
  assert.equal(
    panel.querySelector(".planning-goal input[type=number]").value,
    "8",
  );
  assert.equal(panel.querySelector(".planning-goal-name"), null);
  assert.equal(panel.querySelector(".planning-goal-icon").title, "工作室");

  const targets = panel.querySelector('[data-page="targets"]');
  const list = panel.querySelector('[data-page="list"]');
  assert.equal(targets.hidden, false);
  assert.equal(list.hidden, true);
  const beforeCalculation =
    runtime.api.planning.getDiagnostics().calculationCount;
  const goalTarget = panel.querySelector(".planning-goal input[type=number]");
  goalTarget.value = "7";
  goalTarget.dispatchEvent(new window.Event("change", { bubbles: true }));
  await settleDom();
  assert.equal(
    runtime.api.planning.getDiagnostics().calculationCount,
    beforeCalculation,
  );
  const decisionStage = targets.querySelector(".planning-stage");
  let pageScrollCalls = 0;
  decisionStage.scrollIntoView = () => {
    pageScrollCalls += 1;
  };
  panel.scrollTop = 40;
  shell.scrollTop = 87;
  panel.getBoundingClientRect = () => ({ top: 100 });
  decisionStage.getBoundingClientRect = () => ({ top: 300 });
  targets.querySelector(".planning-calculate-bar .planning-primary").click();
  assert.equal(targets.hidden, false);
  assert.equal(list.hidden, true);
  assert.equal(pageScrollCalls, 0);
  assert.equal(panel.scrollTop, 232);
  assert.equal(shell.scrollTop, 87);
  assert.equal(
    runtime.api.planning.getDiagnostics().calculationCount,
    beforeCalculation + 1,
  );
  assert.equal(decisionStage.hidden, false);
  assert.match(decisionStage.textContent, /第 2 步：选择制作方式/);
  assert.doesNotMatch(decisionStage.textContent, /预计次数|单次/);
  const decisionSection = decisionStage.querySelector(".planning-section");
  runtime.api.procurement.emit("inventory:change", {});
  runtime.api.procurement.emit("plan:change", {});
  await settleDom();
  assert.equal(decisionStage.hidden, false);
  assert.equal(
    decisionStage.querySelector(".planning-section"),
    decisionSection,
  );

  panel.scrollTop = 410;
  shell.scrollTop = 93;
  const stepThreeButton = decisionStage.querySelector(
    ".planning-calculate-bar .planning-primary",
  );
  stepThreeButton.focus();
  stepThreeButton.click();
  assert.equal(targets.hidden, true);
  assert.equal(list.hidden, false);
  assert.equal(panel.scrollTop, 0);
  assert.equal(shell.scrollTop, 93);
  assert.notEqual(document.activeElement, stepThreeButton);
  assert.equal(
    runtime.api.planning.getDiagnostics().calculationCount,
    beforeCalculation + 2,
  );
  assert.ok(list.querySelector(".planning-section"));
  assert.equal(list.querySelector(".planning-step"), null);
  assert.match(
    list.querySelector(".planning-material summary strong").textContent,
    /12,345/,
  );
  assert.doesNotMatch(
    list.querySelector(".planning-material summary strong").textContent,
    /[KMB]/,
  );

  panel.querySelector('[data-route="targets"]').click();
  assert.equal(decisionStage.hidden, false);
  const updatesBeforeIdleMutations = planningUi.getDiagnostics().updateCount;
  const nativeContent = shell.querySelector("section");
  nativeContent.classList.add("game-frame-tick");
  nativeContent.classList.remove("game-frame-tick");
  runtime.dispatchMessage({ type: "items_updated", endCharacterItems: [] });
  await settleDom();
  assert.equal(decisionStage.hidden, false);
  assert.equal(
    planningUi.getDiagnostics().updateCount,
    updatesBeforeIdleMutations,
  );
  const materialSnapshot = list.querySelector(".planning-section");
  goalTarget.value = "6";
  goalTarget.dispatchEvent(new window.Event("change", { bubbles: true }));
  await settleDom();
  assert.equal(decisionStage.hidden, true);
  assert.equal(list.querySelector(".planning-section"), materialSnapshot);
  assert.equal(
    runtime.api.planning.getDiagnostics().calculationCount,
    beforeCalculation + 2,
  );

  planningUi.destroy();
  planningScope.cleanup();

  runtime.config.isZH = false;
  const englishScope = runtime.createCleanupScope();
  const englishUi = createPlanningUi({ scope: englishScope });
  document.querySelector("#mwitools-planning-tab").click();
  await settleDom();
  const englishPanel = document.querySelector("#mwitools-planning-panel");
  assert.match(
    englishPanel.querySelector(".planning-picker-copy").textContent,
    /工作室/,
  );
  assert.deepEqual(
    [...englishPanel.querySelectorAll(".planning-policy-switch button")]
      .slice(0, 3)
      .map((button) => button.textContent),
    ["Full chain", "One step", "Buy"],
  );
  assert.match(
    document.querySelector("#mwitools-planning-style").textContent,
    /white-space:nowrap/,
  );
  assert.doesNotMatch(
    document.querySelector("#mwitools-planning-style").textContent,
    /\.planning-add-title\{align-items:flex-start;flex-direction:column\}/,
  );
  assert.match(
    document.querySelector("#mwitools-planning-style").textContent,
    /@media\(max-width:420px\).*\.planning-add-title\{display:grid/,
  );
  englishUi.destroy();
  englishScope.cleanup();
  runtime.config.isZH = true;
  assetUi.destroy();
  assetScope.cleanup();
});

test("asset sharing provides separate Chinese and English profit/loss phrases", () => {
  assert.ok(ASSET_SHARE_TEMPLATE_COUNT >= 10);
  const pools = [];
  for (const isZH of [true, false]) {
    runtime.config.isZH = isZH;
    const profitMessages = new Set(
      Array.from({ length: ASSET_SHARE_TEMPLATE_COUNT }, (_, index) =>
        buildAssetShareMessage(
          { change: 234_567, percent: 12.5, gapDays: 1 },
          index,
        ),
      ),
    );
    const lossMessages = new Set(
      Array.from({ length: ASSET_SHARE_TEMPLATE_COUNT }, (_, index) =>
        buildAssetShareMessage(
          { change: -234_567, percent: -12.5, gapDays: 1 },
          index,
        ),
      ),
    );
    assert.equal(profitMessages.size, ASSET_SHARE_TEMPLATE_COUNT);
    assert.equal(lossMessages.size, ASSET_SHARE_TEMPLATE_COUNT);
    assert.equal(
      [...profitMessages].some((message) => lossMessages.has(message)),
      false,
    );
    for (const message of [...profitMessages, ...lossMessages]) {
      assert.match(message, /234,567/);
      assert.match(message, /12\.50%/);
    }
    pools.push(profitMessages);
  }
  runtime.config.isZH = true;

  document.body.replaceChildren();
  const input = document.createElement("input");
  input.className = "Chat_chatInput__test";
  input.value = "old draft";
  document.body.append(input);
  const observedValues = [];
  input.addEventListener("input", () => observedValues.push(input.value));
  const message = [...pools[0]][0];
  assert.equal(pasteAssetShareToChat(message), input);
  assert.deepEqual(observedValues, ["", message]);
  assert.equal(input.value, message);
  assert.equal(document.activeElement, input);
});

test("rise, fall, and flat sharing pools use distinct recent meme styles", () => {
  const memePatterns = {
    zh: {
      profit:
        /含金量|来财|助我破鼎|千百次练习|敬.+一杯|水灵灵|硬控|很曼妙|肥嘟嘟|好茶摇一摇|中式 DNA|神人也/,
      loss: /验牌|奥德赛|精神已经下班|绷住|草台班子|班味|偷感|浪浪山|富婆哦|参考文献|低山臭水|野生狗奶/,
      neutral:
        /松弛感|那咋了|如何呢|不基础|进城办事|豆包型人格|做完你的|我们不说|牌没有问题|城巴佬|情绪价值|村咖/,
    },
    en: {
      profit:
        /\bPOV\b|big W|understood the assignment|ate .*crumbs|aura farming|locked in|rent was due|let .+ cook|main-character|in my .+ era|chef's kiss|we love to see/i,
      loss: /canon event|is cooked|not mathing|in 4K|skill issue|villain-origin|plot twist nobody ordered|side quest had microtransactions|aura loss|crash-out|task failed successfully|chat, is this real/i,
      neutral:
        /very demure|NPC idle|loading screen|just vibes|standing on business|zero lore|buffering|touch grass|low-key|no thoughts|flat-chart allegations|it's giving/i,
    },
  };
  for (const isZH of [true, false]) {
    runtime.config.isZH = isZH;
    const languagePatterns = isZH ? memePatterns.zh : memePatterns.en;
    for (const [state, change] of [
      ["profit", 250],
      ["loss", -250],
      ["neutral", 0],
    ]) {
      const percent = change === 0 ? 0 : change / 10;
      for (let index = 0; index < ASSET_SHARE_TEMPLATE_COUNT; index += 1) {
        const message = buildAssetShareMessage(
          { change, percent, gapDays: 3 },
          index,
        );
        assert.match(message, languagePatterns[state]);
        for (const [otherState, otherPattern] of Object.entries(
          languagePatterns,
        )) {
          if (otherState !== state) assert.doesNotMatch(message, otherPattern);
        }
        assert.doesNotMatch(message, /三代不准|心理委员/);
      }
      for (
        let index = 0;
        index < ASSET_COMPONENT_SHARE_TEMPLATE_COUNT;
        index += 1
      ) {
        const message = buildAssetComponentShareMessage(
          {
            key: "equipment",
            current: 1_000,
            change,
            percent,
            gapDays: 3,
          },
          index,
        );
        assert.match(message, languagePatterns[state]);
        for (const [otherState, otherPattern] of Object.entries(
          languagePatterns,
        )) {
          if (otherState !== state) assert.doesNotMatch(message, otherPattern);
        }
        assert.doesNotMatch(message, /三代不准|心理委员/);
      }
    }
  }
  runtime.config.isZH = true;
});

test("cash sharing keeps the amount when a zero baseline has no percentage", () => {
  runtime.config.isZH = true;
  const stats = { change: 250, percent: null, mode: "cash" };
  assert.equal(buildAssetShareMessage(stats), "");
  const message = buildAssetShareMessage({ ...stats, zeroBaseline: true });
  assert.match(message, /现金变化 \+250/);
  assert.doesNotMatch(message, /总资产|Infinity|NaN/);
});

test("component asset sharing has bilingual rise, fall, and flat phrase pools", () => {
  assert.ok(ASSET_COMPONENT_SHARE_TEMPLATE_COUNT >= 10);
  const components = [
    ["equipment", "装备", "Equipment"],
    ["inventory", "库存", "Inventory"],
    ["marketListings", "订单", "Market listings"],
    ["houses", "房屋", "Houses"],
    ["abilities", "技能", "Abilities"],
    ["nonTradableTokens", "不可交易代币", "Non-tradable tokens"],
    ["shrine", "神龛", "Shrine"],
  ];
  for (const isZH of [true, false]) {
    runtime.config.isZH = isZH;
    for (const [key, zh, en] of components) {
      for (const [change, percent] of [
        [250, 25],
        [-250, -20],
        [0, 0],
      ]) {
        const messages = new Set(
          Array.from(
            { length: ASSET_COMPONENT_SHARE_TEMPLATE_COUNT },
            (_, index) =>
              buildAssetComponentShareMessage(
                {
                  key,
                  current: 1_000,
                  change,
                  percent,
                  gapDays: 3,
                },
                index,
              ),
          ),
        );
        assert.equal(messages.size, ASSET_COMPONENT_SHARE_TEMPLATE_COUNT);
        for (const message of messages) {
          assert.match(message, new RegExp(isZH ? zh : en, "i"));
          assert.match(message, /1,000/);
          assert.match(message, isZH ? /相比 3 天前/ : /vs 3 days ago/i);
          assert.match(message, new RegExp(`${Math.abs(change)}`));
          assert.match(message, new RegExp(`${Math.abs(percent).toFixed(2)}%`));
        }
      }
    }
  }
  runtime.config.isZH = true;
  assert.match(
    buildAssetComponentShareMessage({
      key: "equipment",
      current: 500,
      change: 500,
      percent: null,
      gapDays: 1,
    }),
    /由 0 起步（无可比百分比）/,
  );
  assert.equal(
    buildAssetComponentShareMessage({
      key: "total",
      current: 500,
      change: 100,
      percent: 25,
    }),
    "",
  );
});

test("component asset rows paste their own comparison report into chat", () => {
  document.body.replaceChildren();
  intervals.clear();
  const shell = gameShell();
  const scope = runtime.createCleanupScope();
  const scopeKey = "production:component-share";
  const store = new AssetHistoryStore(localStorage);
  const dayKey = getUtc8DayKey();
  const previousDate = new Date(`${dayKey}T00:00:00Z`);
  previousDate.setUTCDate(previousDate.getUTCDate() - 1);
  const previousDayKey = previousDate.toISOString().slice(0, 10);
  const previous = {
    equipment: 800,
    inventory: 200,
    marketListings: 300,
    houses: 400,
    abilities: 500,
    nonTradableTokens: 600,
    shrine: 700,
  };
  store.updateDay(previousDayKey, previous, scopeKey);
  const ui = createAssetHistoryUi({ scope, store, scopeKey });
  document.querySelector("#mwitools-asset-history-tab").click();
  ui.update({
    values: {
      ...previous,
      equipment: 1_000,
    },
  });
  const input = document.createElement("input");
  input.className = "Chat_chatInput__test";
  document.body.append(input);
  const equipmentButton = document.querySelector(
    '[data-component-share="equipment"]',
  );
  assert.equal(equipmentButton.disabled, false);
  assert.equal(
    document.querySelector('[data-component-share="inventory"]').disabled,
    false,
  );
  equipmentButton.click();
  assert.match(input.value, /装备/);
  assert.match(input.value, /相比 1 天前/);
  assert.match(input.value, /200/);
  assert.match(input.value, /25\.00%/);
  assert.match(
    document.querySelector(".mwi-asset-share-status").textContent,
    /已放入聊天框/,
  );
  ui.destroy();
  scope.cleanup();
  shell.remove();
});

test("盈亏 visually suppresses native selection without mutating React tab state", async () => {
  document.body.replaceChildren();
  intervals.clear();
  const shell = gameShell();
  const nativeContent = shell.querySelector("section");
  const scope = runtime.createCleanupScope();
  const store = new AssetHistoryStore(localStorage);
  const ui = createAssetHistoryUi({
    scope,
    store,
    scopeKey: "production:7",
  });

  const tab = document.querySelector("#mwitools-asset-history-tab");
  assert.ok(tab);
  assert.equal(tab.previousElementSibling.id, "loadout");
  assert.equal(
    document.querySelectorAll("#mwitools-asset-history-tab").length,
    1,
  );
  assert.equal(
    document.querySelectorAll("#mwitools-asset-history-panel").length,
    1,
  );
  const assetStyles = document.querySelector(
    "#mwitools-asset-history-style",
  ).textContent;
  assert.match(assetStyles, /color:#00c6ff!important; font-weight:700/);
  assert.doesNotMatch(
    assetStyles,
    /#mwitools-asset-history-tab\[data-active="true"\][^}]*background/,
  );
  assert.match(
    assetStyles,
    /--mwi-asset-idle-background,rgba\(255,255,255,\.08\)/,
  );
  assert.equal(document.querySelector("#mwi-asset-share-chat"), null);
  assert.match(
    document.querySelector("#mwitools-asset-history-style").textContent,
    /overflow-y:auto/,
  );
  assert.doesNotMatch(
    document.querySelector("#mwitools-asset-history-style").textContent,
    /min-width:470px/,
  );

  tab.click();
  const inventoryTab = shell.querySelector("nav button");
  assert.equal(tab.getAttribute("aria-selected"), "true");
  assert.equal(tab.classList.contains("Mui-selected"), true);
  assert.equal(inventoryTab.getAttribute("aria-selected"), "true");
  assert.equal(inventoryTab.dataset.active, "true");
  assert.equal(
    inventoryTab.classList.contains("NavigationTabs_selected__test"),
    true,
  );
  assert.equal(shell.querySelector("nav").dataset.mwitoolsAssetActive, "true");
  assert.equal(nativeContent.hidden, true);
  assert.equal(
    document.querySelector("#mwitools-asset-history-panel").hidden,
    false,
  );
  tab.click();
  assert.equal(tab.getAttribute("aria-selected"), "false");
  assert.equal(tab.classList.contains("Mui-selected"), false);
  assert.equal(nativeContent.hidden, false);
  tab.click();
  ui.update({
    values: {
      total: 1_234_567,
      equipment: 1_000_000,
      inventory: 234_567,
    },
  });
  const currentTotal = document.querySelector("#mwi-asset-current-total");
  assert.equal(currentTotal.textContent, "1.23M");
  assert.equal(currentTotal.title, "1,234,567");
  const houseTab = shell.querySelector("#house");
  houseTab.click();
  assert.equal(houseTab.getAttribute("aria-selected"), "true");
  assert.equal(inventoryTab.getAttribute("aria-selected"), "false");
  assert.equal(
    houseTab.classList.contains("NavigationTabs_selected__test"),
    true,
  );
  assert.equal(
    shell.querySelector("nav").dataset.mwitoolsAssetActive,
    undefined,
  );
  assert.equal(tab.dataset.active, "false");
  assert.equal(nativeContent.hidden, false);
  assert.equal(
    document.querySelector("#mwitools-asset-history-panel").hidden,
    true,
  );

  tab.click();
  houseTab.setAttribute("aria-selected", "false");
  inventoryTab.setAttribute("aria-selected", "true");
  await settleDom();
  assert.equal(tab.dataset.active, "false");
  assert.equal(nativeContent.hidden, false);

  ui.destroy();
  scope.cleanup();
  assert.equal(document.querySelector("#mwitools-asset-history-tab"), null);
  assert.equal(document.querySelector("#mwitools-asset-history-panel"), null);
});

test("盈亏 settles after activation and does not rebuild its chart every frame", async () => {
  document.body.replaceChildren();
  intervals.clear();
  const shell = gameShell();
  const nativeContent = shell.querySelector("section");
  const scope = runtime.createCleanupScope();
  const store = new AssetHistoryStore(localStorage);
  const frames = [];
  const previousAnimationFrame = globalThis.requestAnimationFrame;
  const previousCancelAnimationFrame = globalThis.cancelAnimationFrame;
  const previousChart = globalThis.Chart;
  const canvasPrototype = window.HTMLCanvasElement.prototype;
  const previousGetContext = canvasPrototype.getContext;
  let chartCreates = 0;
  let chartDestroys = 0;
  globalThis.requestAnimationFrame = (callback) => {
    frames.push(callback);
    return frames.length;
  };
  globalThis.cancelAnimationFrame = () => {};
  canvasPrototype.getContext = () => ({});
  globalThis.Chart = class {
    constructor() {
      chartCreates += 1;
    }
    destroy() {
      chartDestroys += 1;
    }
  };
  let ui = null;
  const flushMutations = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };
  const runFrame = async () => {
    await flushMutations();
    const queued = frames.splice(0);
    queued.forEach((callback) => callback(performance.now()));
    return queued.length;
  };

  try {
    ui = createAssetHistoryUi({
      scope,
      store,
      scopeKey: "production:quiescence",
    });
    document.querySelector("#mwitools-asset-history-tab").click();
    assert.equal(chartCreates, 1);
    assert.equal(await runFrame(), 1);
    assert.equal(await runFrame(), 0);
    assert.equal(await runFrame(), 0);
    assert.equal(chartCreates, 1);
    assert.equal(chartDestroys, 0);

    nativeContent.hidden = false;
    assert.equal(await runFrame(), 1);
    assert.equal(nativeContent.hidden, true);
    assert.equal(await runFrame(), 1);
    assert.equal(await runFrame(), 0);
    assert.equal(chartCreates, 1);
    assert.equal(chartDestroys, 0);
  } finally {
    ui?.destroy();
    scope.cleanup();
    canvasPrototype.getContext = previousGetContext;
    if (previousAnimationFrame === undefined) {
      delete globalThis.requestAnimationFrame;
    } else {
      globalThis.requestAnimationFrame = previousAnimationFrame;
    }
    if (previousCancelAnimationFrame === undefined) {
      delete globalThis.cancelAnimationFrame;
    } else {
      globalThis.cancelAnimationFrame = previousCancelAnimationFrame;
    }
    if (previousChart === undefined) delete globalThis.Chart;
    else globalThis.Chart = previousChart;
  }
});

test("mobile mounts P/L beside the visible character-management tabs", () => {
  document.body.replaceChildren();
  intervals.clear();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 390,
  });
  const decoy = document.createElement("div");
  decoy.innerHTML = `<nav><button role="tab">库存</button><button role="tab">装备</button><button role="tab">技能</button><button role="tab">房屋</button><button role="tab" id="decoy-loadout">配装</button></nav><section class="Loadout_panel__test"></section>`;
  document.body.appendChild(decoy);
  const shell = gameShell();
  const scope = runtime.createCleanupScope();
  const ui = createAssetHistoryUi({
    scope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:7",
  });

  const tab = document.querySelector("#mwitools-asset-history-tab");
  const panel = document.querySelector("#mwitools-asset-history-panel");
  assert.ok(tab);
  assert.equal(tab.parentElement, shell.querySelector("nav"));
  assert.equal(tab.previousElementSibling, shell.querySelector("#loadout"));
  assert.notEqual(
    tab.previousElementSibling,
    decoy.querySelector("#decoy-loadout"),
  );
  assert.equal(
    document.querySelector("#mwitools-asset-history-mobile-button"),
    null,
  );
  assert.equal(panel.hidden, true);

  tab.click();
  assert.equal(panel.hidden, false);
  assert.match(panel.style.height, /100dvh/);
  assert.match(
    document.querySelector("#mwitools-asset-history-style").textContent,
    /touch-action:pan-y/,
  );
  document.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape" }),
  );
  assert.equal(panel.hidden, true);

  ui.destroy();
  scope.cleanup();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1024,
  });
});

test("mobile remounts P/L when a different character-management panel becomes visible", async () => {
  document.body.replaceChildren();
  intervals.clear();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 390,
  });
  const hiddenDesktopShell = gameShell();
  const scope = runtime.createCleanupScope();
  const ui = createAssetHistoryUi({
    scope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:7",
  });

  assert.equal(
    document.querySelector("#mwitools-asset-history-tab").parentElement,
    hiddenDesktopShell.querySelector("nav"),
  );

  const visibleMobileShell = gameShell();
  visibleMobileShell.querySelector("nav").getBoundingClientRect = () => ({
    width: 356,
    height: 24,
  });
  await settleDom();

  const tab = document.querySelector("#mwitools-asset-history-tab");
  assert.equal(tab.parentElement, visibleMobileShell.querySelector("nav"));
  assert.equal(
    tab.previousElementSibling,
    visibleMobileShell.querySelector("#loadout"),
  );
  assert.equal(
    hiddenDesktopShell.querySelector("#mwitools-asset-history-tab"),
    null,
  );
  assert.equal(
    document.querySelectorAll("#mwitools-asset-history-tab").length,
    1,
  );

  ui.destroy();
  scope.cleanup();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1024,
  });
});

test("mobile Planning defers its editor through responsive layout churn", async () => {
  document.body.replaceChildren();
  intervals.clear();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 390,
  });
  const shell = gameShell();
  const navigation = shell.querySelector("nav");
  const originalIsCraftableItem = runtime.api.planning.isCraftableItem;
  let craftableChecks = 0;
  runtime.api.planning.isCraftableItem = (...args) => {
    craftableChecks += 1;
    return originalIsCraftableItem(...args);
  };
  const planningScope = runtime.createCleanupScope();
  let planningUi = null;
  try {
    planningUi = createPlanningUi({ scope: planningScope });
    const planningTab = document.querySelector("#mwitools-planning-tab");
    const planningPanel = document.querySelector("#mwitools-planning-panel");
    assert.ok(planningTab);
    assert.equal(planningUi.getDiagnostics().panelMounted, false);
    assert.equal(planningPanel.childElementCount, 0);
    assert.equal(craftableChecks, 0);

    for (let index = 0; index < 50; index += 1) {
      navigation.classList.toggle("responsive-pass", index % 2 === 0);
    }
    await settleDom();
    assert.equal(document.querySelectorAll("#mwitools-planning-tab").length, 1);
    assert.equal(planningUi.getDiagnostics().panelMounted, false);
    assert.equal(craftableChecks, 0);

    planningTab.click();
    assert.equal(planningUi.getDiagnostics().panelMounted, true);
    assert.ok(planningPanel.childElementCount > 0);
    assert.ok(craftableChecks > 0);
  } finally {
    planningUi?.destroy();
    planningScope.cleanup();
    runtime.api.planning.isCraftableItem = originalIsCraftableItem;
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1024,
    });
  }
});

test("mobile remounts Planning when responsive character branches switch visibility", async () => {
  document.body.replaceChildren();
  intervals.clear();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 390,
  });
  let mobileVisible = false;
  const wrapShell = (shell, visibleWhenMobile) => {
    const branch = document.createElement("div");
    branch.className = "CharacterManagement_responsiveBranch__test";
    branch.append(...shell.children);
    shell.append(branch);
    const navigation = branch.querySelector("nav");
    navigation.getBoundingClientRect = () => ({
      width: mobileVisible === visibleWhenMobile ? 356 : 0,
      height: mobileVisible === visibleWhenMobile ? 24 : 0,
    });
    branch.hidden = mobileVisible !== visibleWhenMobile;
    return branch;
  };
  const desktopShell = gameShell();
  const desktopBranch = wrapShell(desktopShell, false);
  const mobileShell = gameShell();
  const mobileBranch = wrapShell(mobileShell, true);
  const assetScope = runtime.createCleanupScope();
  const assetUi = createAssetHistoryUi({
    scope: assetScope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:mobile-planning",
  });
  const planningScope = runtime.createCleanupScope();
  const planningUi = createPlanningUi({ scope: planningScope });

  assert.equal(
    document.querySelector("#mwitools-planning-tab").parentElement,
    desktopBranch.querySelector("nav"),
  );
  mobileVisible = true;
  desktopBranch.hidden = true;
  mobileBranch.hidden = false;
  await settleDom();

  const planningTab = document.querySelector("#mwitools-planning-tab");
  assert.equal(planningTab.parentElement, mobileBranch.querySelector("nav"));
  assert.equal(
    planningTab.previousElementSibling,
    mobileBranch.querySelector("#mwitools-asset-history-tab"),
  );
  assert.equal(desktopBranch.querySelector("#mwitools-planning-tab"), null);

  planningUi.destroy();
  planningScope.cleanup();
  assetUi.destroy();
  assetScope.cleanup();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1024,
  });
});

test("DOM rebuilds and repeated mounts never leave duplicate asset-history UI", async () => {
  document.body.replaceChildren();
  intervals.clear();
  let shell = gameShell();
  const scope = runtime.createCleanupScope();
  const ui = createAssetHistoryUi({
    scope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:7",
  });
  shell.remove();
  shell = gameShell();
  await settleDom();
  assert.equal(
    document.querySelectorAll("#mwitools-asset-history-tab").length,
    1,
  );
  assert.equal(
    document.querySelectorAll("#mwitools-asset-history-panel").length,
    1,
  );
  assert.equal(
    document.querySelector("#mwitools-asset-history-tab")
      .previousElementSibling,
    shell.querySelector("#loadout"),
  );
  ui.destroy();
  scope.cleanup();
});

test("assetHistory feature survives repeated character-scoped enable and disable", async () => {
  document.body.replaceChildren();
  intervals.clear();
  gameShell();
  runtime.settings.get = (id) => id === "assetHistory";
  await import("../src/features/asset-history/index.js");
  assert.equal(typeof runtime.api.assetHistory.insertDay, "function");
  await runtime.features.handleCharacterData({ character: { id: "7" } });
  assert.equal(runtime.features.getStatus("assetHistory").status, "active");
  assert.equal(
    document.querySelectorAll("#mwitools-asset-history-tab").length,
    1,
  );

  for (let cycle = 0; cycle < 2; cycle += 1) {
    await runtime.features.disable("assetHistory");
    assert.equal(document.querySelector("#mwitools-asset-history-tab"), null);
    assert.equal(document.querySelector("#mwitools-asset-history-panel"), null);
    await runtime.features.enable("assetHistory");
    assert.equal(
      document.querySelectorAll("#mwitools-asset-history-tab").length,
      1,
    );
    assert.equal(
      document.querySelectorAll("#mwitools-asset-history-panel").length,
      1,
    );
  }
  await runtime.features.disable("assetHistory");
});

test("asset center opens from the native P/L tab and cleans up its modal", () => {
  document.body.replaceChildren();
  intervals.clear();
  const shell = gameShell();
  const scope = runtime.createCleanupScope();
  const store = new AssetHistoryStore(localStorage);
  store.setPreferences({ windowSize: { w: 980, h: 700 } });
  const ui = createAssetHistoryUi({ scope, store, scopeKey: "production:7" });

  document.querySelector("#mwitools-asset-history-tab").click();
  const openButton = document.querySelector("#mwi-asset-open-center");
  assert.equal(openButton.textContent, "打开资产中心");
  openButton.focus();
  openButton.click();
  let modal = document.querySelector("#mwitools-asset-center-modal");
  assert.equal(modal.hidden, false);
  assert.equal(document.body.dataset.mwitoolsAssetCenterOpen, "true");
  assert.equal(modal.querySelector(".ep-shell").style.width, "980px");
  assert.equal(modal.querySelector(".ep-shell").style.height, "700px");
  assert.ok(modal.querySelector('[data-route="analysis"]'));
  assert.ok(modal.querySelector('[data-route="achievements"]'));

  modal.querySelector('[data-route="stats"]').click();
  assert.match(modal.querySelector(".ep-top-title").textContent, /统计报表/);
  modal.querySelector('[data-report-mode="week"]').click();
  assert.equal(
    modal
      .querySelector('[data-report-mode="week"]')
      .classList.contains("active"),
    true,
  );
  modal.querySelector('[data-route="settings"]').click();
  const theme = modal.querySelector('[data-setting="themeMode"]');
  theme.value = "light";
  theme.dispatchEvent(new window.Event("change"));
  assert.equal(modal.classList.contains("ep-light"), true);

  modal.querySelector("[data-language]").click();
  modal = document.querySelector("#mwitools-asset-center-modal");
  assert.equal(
    document.querySelectorAll("#mwitools-asset-center-modal").length,
    1,
  );
  document.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape" }),
  );
  assert.equal(modal.hidden, true);
  assert.equal(document.body.dataset.mwitoolsAssetCenterOpen, undefined);
  assert.equal(document.activeElement, openButton);

  ui.destroy();
  scope.cleanup();
  assert.equal(document.querySelector("#mwitools-asset-center-modal"), null);
  shell.remove();
});

test("asset charts only stay alive while their mobile surface is visible", () => {
  document.body.replaceChildren();
  localStorage.clear();
  const previousChart = globalThis.Chart;
  const canvasPrototype = window.HTMLCanvasElement.prototype;
  const previousGetContext = canvasPrototype.getContext;
  const chartInstances = [];
  canvasPrototype.getContext = () => ({});
  globalThis.Chart = class {
    constructor() {
      this.destroyed = false;
      chartInstances.push(this);
    }
    destroy() {
      this.destroyed = true;
    }
  };

  const shell = gameShell();
  const scope = runtime.createCleanupScope();
  const ui = createAssetHistoryUi({
    scope,
    store: new AssetHistoryStore(localStorage),
    scopeKey: "production:7",
  });
  const activeCharts = () =>
    chartInstances.filter((instance) => !instance.destroyed);

  try {
    ui.update({ values: { total: 1_000 } });
    assert.equal(chartInstances.length, 0);

    document.querySelector("#mwitools-asset-history-tab").click();
    assert.equal(activeCharts().length, 1);

    document.querySelector("#mwi-asset-open-center").click();
    assert.equal(activeCharts().length, 1);
    assert.equal(
      document.querySelector("#mwitools-asset-center-modal").hidden,
      false,
    );

    document.querySelector("#mwitools-asset-center-modal [data-close]").click();
    assert.equal(activeCharts().length, 1);

    shell.querySelector("#house").click();
    assert.equal(activeCharts().length, 0);
    const createdBeforeHiddenUpdate = chartInstances.length;
    ui.update({ values: { total: 2_000 } });
    assert.equal(chartInstances.length, createdBeforeHiddenUpdate);

    document.querySelector("#mwitools-asset-history-tab").click();
    assert.equal(activeCharts().length, 1);
    const createdBeforeDetach = chartInstances.length;
    shell.remove();
    ui.update({ values: { total: 3_000 } });
    assert.equal(activeCharts().length, 0);
    assert.equal(chartInstances.length, createdBeforeDetach);
  } finally {
    ui.destroy();
    scope.cleanup();
    canvasPrototype.getContext = previousGetContext;
    if (previousChart === undefined) delete globalThis.Chart;
    else globalThis.Chart = previousChart;
  }
});

test("asset center keeps hidden component lines through live refreshes until close", () => {
  document.body.replaceChildren();
  localStorage.clear();
  const previousChart = globalThis.Chart;
  const canvasPrototype = window.HTMLCanvasElement.prototype;
  const previousGetContext = canvasPrototype.getContext;
  const chartInstances = [];
  canvasPrototype.getContext = () => ({});
  globalThis.Chart = class {
    constructor(_context, config) {
      this.data = config.data;
      this.options = config.options;
      this.visibility = config.data.datasets.map(
        (dataset) => dataset.hidden !== true,
      );
      chartInstances.push(this);
    }
    destroy() {}
    update() {}
    resetZoom() {}
    isDatasetVisible(index) {
      return this.visibility[index] ?? true;
    }
    setDatasetVisibility(index, visible) {
      this.visibility[index] = visible;
      this.data.datasets[index].hidden = !visible;
    }
  };

  const store = new AssetHistoryStore(localStorage);
  const scopeKey = "production:7";
  const values = (equipment) => ({
    equipment,
    inventory: 200,
    marketListings: 300,
    houses: 400,
    abilities: 500,
    nonTradableTokens: 600,
    shrine: 700,
  });
  store.updateDay("2026-08-12", values(1_200), scopeKey);
  store.updateDay("2026-08-13", values(800), scopeKey);
  const center = new AssetCenter({ store, scopeKey });

  try {
    center.open();
    center.chartMode = "breakdown";
    center.drawCenterChart();
    const chartButton = center.root.querySelector('[data-chart-mode="total"]');
    const chartCanvas = center.root.querySelector("[data-center-chart]");
    let activeChart = chartInstances.at(-1);
    activeChart.options.plugins.legend.onClick(
      null,
      { datasetIndex: 0 },
      { chart: activeChart },
    );
    assert.equal(activeChart.isDatasetVisible(0), false);

    center.update({ values: { ...values(750), total: 3_450 } });
    assert.equal(
      center.root.querySelector('[data-chart-mode="total"]'),
      chartButton,
    );
    assert.equal(center.root.querySelector("[data-center-chart]"), chartCanvas);
    assert.equal(chartInstances.at(-1), activeChart);
    assert.equal(activeChart.data.datasets[0].hidden, true);
    assert.equal(
      center.root.querySelector('[data-live-metric="current"]').textContent,
      "3,450",
    );
    const currentMetricText = center.root.querySelector(
      '[data-live-metric="current"]',
    ).firstChild;
    center.update({ values: { ...values(750), total: 3_450 } });
    assert.equal(
      center.root.querySelector('[data-live-metric="current"]').firstChild,
      currentMetricText,
    );

    center.close();
    center.open();
    activeChart = chartInstances.at(-1);
    assert.equal(activeChart.data.datasets[0].hidden, false);
  } finally {
    center.destroy();
    canvasPrototype.getContext = previousGetContext;
    if (previousChart === undefined) delete globalThis.Chart;
    else globalThis.Chart = previousChart;
  }
});

test("asset center preserves management controls during live snapshot updates", () => {
  document.body.replaceChildren();
  localStorage.clear();
  const store = new AssetHistoryStore(localStorage);
  const center = new AssetCenter({ store, scopeKey: "production:7" });

  try {
    center.open();
    center.root.querySelector('[data-route="tags"]').click();
    const date = center.root.querySelector("[data-tag-date]");
    const text = center.root.querySelector("[data-tag-text]");
    date.value = "2026-08-01";
    text.value = "尚未提交的标签";

    center.update({ values: { total: 12345 } });

    assert.equal(center.root.querySelector("[data-tag-date]"), date);
    assert.equal(center.root.querySelector("[data-tag-text]"), text);
    assert.equal(date.value, "2026-08-01");
    assert.equal(text.value, "尚未提交的标签");
    assert.equal(center.root.hidden, false);

    center.root.querySelector('[data-route="settings"]').click();
    const theme = center.root.querySelector('[data-setting="themeMode"]');
    theme.value = "light";
    theme.focus();
    center.update({ values: { total: 23456 } });
    assert.equal(
      center.root.querySelector('[data-setting="themeMode"]'),
      theme,
    );
    assert.equal(theme.value, "light");
    assert.equal(document.activeElement, theme);

    center.root.querySelector('[data-route="data"]').click();
    const importMode = center.root.querySelector("[data-import-mode]");
    importMode.value = "replace";
    importMode.focus();
    center.update({ values: { total: 34567 } });
    assert.equal(center.root.querySelector("[data-import-mode]"), importMode);
    assert.equal(importMode.value, "replace");
    assert.equal(document.activeElement, importMode);
  } finally {
    center.destroy();
  }
});

test("asset center keeps analysis controls mounted during live snapshot updates", () => {
  document.body.replaceChildren();
  localStorage.clear();
  const store = new AssetHistoryStore(localStorage);
  const center = new AssetCenter({ store, scopeKey: "production:7" });

  try {
    center.open();
    for (const route of ["analysis", "stats", "achievements"]) {
      center.root.querySelector(`[data-route="${route}"]`).click();
      const page = center.root.querySelector(".ep-page");
      const content = page.firstElementChild;
      const firstControl = page.querySelector("button");
      center.update({ values: { total: 12_345 } });
      assert.equal(center.root.querySelector(".ep-page"), page);
      assert.equal(page.firstElementChild, content);
      assert.equal(page.querySelector("button"), firstControl);
    }
  } finally {
    center.destroy();
  }
});

test("asset center inserts one editable record into a historical date gap", () => {
  document.body.replaceChildren();
  localStorage.clear();
  intervals.clear();
  const shell = gameShell();
  const scope = runtime.createCleanupScope();
  const store = new AssetHistoryStore(localStorage);
  const scopeKey = "production:7";
  const values = (equipment) => ({
    equipment,
    inventory: 200,
    marketListings: 300,
    houses: 400,
    abilities: 500,
    nonTradableTokens: 600,
    shrine: 700,
  });
  store.updateDay("2026-08-01", values(100), scopeKey);
  store.updateDay("2026-08-05", values(500), scopeKey);
  const ui = createAssetHistoryUi({ scope, store, scopeKey });

  document.querySelector("#mwitools-asset-history-tab").click();
  document.querySelector("#mwi-asset-open-center").click();
  const modal = document.querySelector("#mwitools-asset-center-modal");
  modal.querySelector('[data-route="data"]').click();
  let insertButtons = modal.querySelectorAll("[data-insert-after]");
  assert.equal(insertButtons.length, 1);
  assert.equal(insertButtons[0].dataset.insertAfter, "2026-08-01");
  assert.equal(insertButtons[0].dataset.insertBefore, "2026-08-05");
  assert.ok(insertButtons[0].nextElementSibling.matches("[data-edit-day]"));

  const dialog = modal.querySelector("[data-edit-dialog]");
  dialog.showModal = () => dialog.setAttribute("open", "");
  dialog.close = () => dialog.removeAttribute("open");
  insertButtons[0].click();
  const dateWrap = dialog.querySelector("[data-insert-date-wrap]");
  const dateInput = dialog.querySelector("[data-insert-date]");
  assert.equal(dateWrap.hidden, false);
  assert.equal(dateInput.min, "2026-08-02");
  assert.equal(dateInput.max, "2026-08-04");
  assert.equal(dateInput.value, "2026-08-02");
  assert.equal(
    dialog.querySelector('[data-edit-component="equipment"]').value,
    "100",
  );

  const alerts = [];
  const previousAlert = globalThis.alert;
  globalThis.alert = (message) => alerts.push(message);
  dateInput.value = "2026-08-05";
  dialog.querySelector("[data-edit-save]").click();
  assert.equal(store.getRole(scopeKey).days["2026-08-05"].inserted, undefined);
  assert.equal(dialog.hasAttribute("open"), true);
  assert.match(alerts.at(-1), /缺失日期/);

  dateInput.value = "2026-08-03";
  dialog.querySelector('[data-edit-component="equipment"]').value = "150";
  dialog.querySelector("[data-edit-save]").click();
  const inserted = store.getRole(scopeKey).days["2026-08-03"];
  assert.equal(inserted.values.equipment, 150);
  assert.equal(inserted.values.total, 2_850);
  assert.equal(inserted.inserted, true);
  insertButtons = modal.querySelectorAll("[data-insert-after]");
  assert.equal(insertButtons.length, 2);

  modal.querySelector('[data-edit-day="2026-08-03"]').click();
  assert.equal(dialog.dataset.mode, "edit");
  assert.equal(dateWrap.hidden, true);
  globalThis.alert = previousAlert;

  ui.destroy();
  scope.cleanup();
  shell.remove();
});

test("manual asset edits survive automatic snapshots and storage reloads", () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
  };
  const store = new AssetHistoryStore(storage);
  const scopeKey = "production:manual-edit";
  const dayKey = getUtc8DayKey();
  const editedValues = {
    equipment: 100,
    inventory: 200,
    marketListings: 300,
    houses: 400,
    abilities: 500,
    nonTradableTokens: 600,
    shrine: 700,
  };
  let changes = 0;
  store.subscribe(() => {
    changes += 1;
  });
  store.updateDay(dayKey, editedValues, scopeKey);

  assert.equal(
    store.record(
      {
        complete: true,
        recordedAt: new Date().toISOString(),
        server: "production",
        characterId: "manual-edit",
        values: { ...editedValues, equipment: 9_999 },
      },
      scopeKey,
    ),
    false,
  );

  const reloaded = new AssetHistoryStore(storage);
  assert.equal(reloaded.getRole(scopeKey).days[dayKey].values.equipment, 100);
  assert.equal(reloaded.getRole(scopeKey).days[dayKey].edited, true);
  assert.equal(changes, 1);
});

test("asset day writes merge stale instances and roll back failed persistence", () => {
  const data = new Map();
  let failWrites = false;
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      if (failWrites) throw new Error("quota");
      data.set(key, String(value));
    },
  };
  const first = new AssetHistoryStore(storage);
  const stale = new AssetHistoryStore(storage);
  const scopeKey = "production:multi-tab";
  const values = (equipment) => ({
    equipment,
    inventory: 2,
    marketListings: 3,
    houses: 4,
    abilities: 5,
    nonTradableTokens: 6,
    shrine: 7,
  });
  first.updateDay("2026-08-18", values(10), scopeKey);
  stale.updateDay("2026-08-19", values(20), scopeKey);
  assert.deepEqual(
    new AssetHistoryStore(storage).list(scopeKey).map(([dayKey]) => dayKey),
    ["2026-08-18", "2026-08-19"],
  );

  failWrites = true;
  assert.throws(
    () => stale.updateDay("2026-08-19", values(999), scopeKey),
    /quota/,
  );
  failWrites = false;
  assert.equal(stale.getRole(scopeKey).days["2026-08-19"].values.equipment, 20);
  assert.equal(
    new AssetHistoryStore(storage).getRole(scopeKey).days["2026-08-19"].values
      .equipment,
    20,
  );
});
