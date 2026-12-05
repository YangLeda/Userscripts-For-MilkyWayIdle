import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM(
  `<!doctype html><html><body>
    <div id="battle-summary"><div class="BattlePanel_gainedExp__3SaCa"></div></div>
    <div class="BattlePanel_combatInfo__sHGCe">Combat Duration: 1h 0s Battles: 11 Deaths: 0</div>
  </body></html>`,
  { url: "https://www.milkywayidle.com/" },
);
Object.assign(globalThis, {
  document: dom.window.document,
  localStorage: dom.window.localStorage,
  location: dom.window.location,
  window: dom.window,
});

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/state.js");
const { parseLocalizedBattleInfo } =
  await import("../src/features/game-widgets.js");
const { registerGameLocaleResources } =
  await import("../src/core/game-localization.js");

runtime.config.isZH = false;
runtime.config.SCRIPT_COLOR_MAIN = "green";
runtime.api.numberFormatter = (value) => String(Math.round(value));
let marketFetches = 0;
runtime.api.fetchMarketJSON = async () => {
  marketFetches += 1;
  return {
    marketData: {
      "/items/coin": [{ a: 1 }],
      "/items/loot": [{ a: 10 }],
    },
  };
};
runtime.api.getNetSellPrice = (itemHrid) =>
  itemHrid === "/items/loot" ? 9 : 1;

const message = {
  unit: {
    totalLootMap: {
      coin: { itemHrid: "/items/coin", count: 100 },
      loot: { itemHrid: "/items/loot", count: 2 },
    },
    totalSkillExperienceMap: { "/skills/attack": 3_600 },
  },
};

test("battle summary keeps encounters and XP while hiding iron-cow revenue", async () => {
  runtime.state.currentCharacterGameMode = "standard";
  runtime.settings.settingsMap.adaptIronCowMarketFeatures.isTrue = true;
  await runtime.api.handleBattleSummary(message);
  const summary = document.querySelector("#battle-summary");
  assert.match(summary.textContent, /Encounters\/hour/);
  assert.match(summary.textContent, /Total revenue/);
  assert.match(summary.textContent, /Raw coins\/hour: 100/);
  assert.match(summary.textContent, /Total exp/);
  assert.equal(marketFetches, 1);

  runtime.state.currentCharacterGameMode = "legacy_ironcow";
  await runtime.api.handleBattleSummary(message);
  assert.match(summary.textContent, /Encounters\/hour/);
  assert.match(summary.textContent, /Total exp/);
  assert.doesNotMatch(summary.textContent, /revenue|Raw coins/i);
  assert.equal(marketFetches, 1, "iron mode must not request market data");
});

test("battle summaries parse official non-English templates", async () => {
  registerGameLocaleResources("es", {
    battlePanel: {
      combatDuration: "Duración del combate: {{duration}}",
      battles: "Batallas: {{battleId}}",
      deaths: "Muertes: {{deathCount}}",
    },
    itemNames: { "/items/coin": "Moneda" },
    actionNames: { "/actions/milking/cow": "Vaca" },
    monsterNames: { "/monsters/rat": "Rata" },
    abilityNames: { "/abilities/strike": "Golpe" },
  });
  localStorage.setItem("i18nextLng", "es");
  const info = document.querySelector(".BattlePanel_combatInfo__sHGCe");
  info.textContent = "Duración del combate: 1h 30m 0s Batallas: 10 Muertes: 2";
  assert.deepEqual(parseLocalizedBattleInfo(info.textContent), {
    battleDurationSec: 5_400,
    battleCount: 10,
    deathCount: 2,
  });

  runtime.state.currentCharacterGameMode = "standard";
  runtime.settings.settingsMap.adaptIronCowMarketFeatures.isTrue = false;
  await runtime.api.handleBattleSummary(message);
  const summary = document.querySelector("#battle-summary");
  assert.match(summary.textContent, /Encounters\/hour/);
  assert.match(summary.textContent, /Revenue\/hour/);
  assert.match(summary.textContent, /Total exp\/hour/);

  localStorage.setItem("i18nextLng", "en");
  info.textContent = "Combat Duration: 1h 0s Battles: 11 Deaths: 0";
});

test("map decorations scan on interaction without a background poll", async () => {
  const tab = (label) =>
    `<button class="MuiButtonBase-root MuiTab-root MuiTab-textColorPrimary css-1q2h7u5"><span class="MuiBadge-root TabsComponent_badge__1Du26 css-1rzb3uu">${label}</span></button>`;
  document.body.innerHTML = `<div class="MainPanel_subPanelContainer__1i-H9"><div class="CombatPanel_tabsComponentContainer__GsQlg"><div class="MuiTabs-root MuiTabs-vertical css-6x4ics" id="tabs">${tab("A")}</div></div></div>`;
  const tabs = document.querySelector("#tabs");
  await runtime.features.enable("mapIndex");
  assert.equal(tabs.querySelectorAll(".script_mapIndex").length, 1);

  tabs.insertAdjacentHTML("beforeend", tab("B"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(tabs.querySelectorAll(".script_mapIndex").length, 1);
  document.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(tabs.querySelectorAll(".script_mapIndex").length, 2);

  await runtime.features.disable("mapIndex");
  assert.equal(document.querySelectorAll(".script_mapIndex").length, 0);
});

test("task map labels reuse the task page classification without name lookup", () => {
  document.body.innerHTML = `
    <div class="RandomTask_randomTask__newHash" data-mwitools-map-index="7">
      <div class="RandomTask_name__newHash">Crafting - Not a monster</div>
    </div>
    <div class="RandomTask_randomTask__newHash" data-mwitools-map-index="">
      <div class="RandomTask_name__newHash">Tailoring - Still not a monster</div>
    </div>`;
  runtime.api.handleTaskCard();
  const labels = document.querySelectorAll(".script_taskMapIndex");
  assert.equal(labels.length, 1);
  assert.equal(labels[0].textContent.trim(), "Z7");
});

test("task map lookup continues past actions without fight data", () => {
  document.body.innerHTML = `
    <div class="RandomTask_randomTask__test">
      <div class="RandomTask_name__test">Combat - Rat</div>
    </div>
    <div class="RandomTask_randomTask__test">
      <div class="RandomTask_name__test">Combat - Captain</div>
    </div>`;
  registerGameLocaleResources("en", {
    itemNames: { "/items/coin": "Coin" },
    actionNames: { "/actions/milking/cow": "Cow" },
    monsterNames: { "/monsters/rat": "Rat", "/monsters/captain": "Captain" },
    abilityNames: { "/abilities/strike": "Strike" },
  });
  runtime.api.getOriTextFromElement = (element) => element.textContent;
  runtime.state.initData_actionDetailMap = {
    dungeon: { hrid: "/actions/combat/dungeon", name: "Dungeon" },
    rat: { hrid: "/actions/combat/rat", name: "Rat", category: "zone3" },
    captain: {
      hrid: "/actions/combat/pirates",
      name: "Pirates",
      category: "zone7",
      combatZoneInfo: {
        fightInfo: {
          battlesPerBoss: 10,
          bossSpawns: [{ combatMonsterHrid: "/monsters/captain" }],
        },
      },
    },
  };
  runtime.state.initData_actionCategoryDetailMap = {
    zone3: { sortIndex: 3 },
    zone7: { sortIndex: 7 },
  };
  runtime.api.handleTaskCard();
  assert.deepEqual(
    [...document.querySelectorAll(".script_taskMapIndex")].map((label) =>
      label.textContent.trim(),
    ),
    ["Z3", "Z7"],
  );
});

test("item badges follow equip requirements when an inventory icon is reused", () => {
  document.body.innerHTML = `
    <div class="Item_itemContainer__test">
      <div class="Item_item__test Item_clickable__test">
        <svg><use href="#refined_cape"></use></svg>
      </div>
    </div>`;
  runtime.state.initData_itemDetailMap = {
    "/items/refined_cape": {
      itemLevel: 150,
      equipmentDetail: {
        levelRequirements: [{ skillHrid: "/skills/melee", level: 60 }],
      },
    },
    "/items/accessory": {
      itemLevel: 125,
      equipmentDetail: {
        levelRequirements: [{ skillHrid: "/skills/attack", level: 20 }],
      },
    },
    "/items/book": { abilityBookDetail: { levelRequirements: [{ level: 7 }] } },
  };
  runtime.api.addItemLevels();
  const badge = document.querySelector(".script_itemLevel");
  assert.equal(badge.textContent, "60");
  assert.match(badge.title, /60/);
  const sprite = document.querySelector("use");
  sprite.setAttribute("href", "#accessory");
  runtime.api.addItemLevels();
  assert.equal(badge.textContent, "20");
  assert.match(badge.title, /20/);
  sprite.setAttribute("href", "#book");
  runtime.api.addItemLevels();
  assert.equal(badge.textContent, "7");
  assert.equal(badge.title, "");
  sprite.setAttribute("href", "#material");
  runtime.api.addItemLevels();
  assert.equal(badge.isConnected, false);
});
