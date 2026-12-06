import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM(
  `<!doctype html><html><head></head><body>
    <div class="SkillActionDetail_regularComponent__test">
      <div class="SkillActionDetail_name__test">木板</div>
      <div class="SkillActionDetail_expGain__test">8.5</div>
      <div class="SkillActionDetail_info__test">
        <div class="SkillActionDetail_label__test">持续时间</div>
        <div class="SkillActionDetail_value__test">6.11s</div>
      </div>
      <div class="SkillActionDetail_actionContainer__test">
        <div class="SkillActionDetail_maxActionCountInput__test">
          <input class="Input_input__native" value="300">
          <button class="Button_button__native Button_small__native">∞</button>
        </div>
      </div>
      <div class="SkillActionDetail_dropTable__test"></div>
    </div>
  </body></html>`,
  { url: "https://test.milkywayidle.com/" },
);
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.location = dom.window.location;
globalThis.MutationObserver = dom.window.MutationObserver;
globalThis.window = dom.window;
localStorage.setItem("i18nextLng", "zh-CN");

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/game-data.js");
await import("../src/core/state.js");
await import("../src/core/market.js");
await import("../src/core/action-projection.js");
await import("../src/features/action-dashboard.js");
await import("../src/features/action-panel.js");
const { registerGameLocaleResources } =
  await import("../src/core/game-localization.js");

registerGameLocaleResources("zh", {
  itemNames: { "/items/lumber": "木板" },
  actionNames: { "/actions/crafting/lumber": "木板" },
  monsterNames: { "/monsters/rat": "老鼠" },
  abilityNames: { "/abilities/strike": "猛击" },
});

runtime.state.initData_actionDetailMap = {
  "/actions/crafting/lumber": {
    hrid: "/actions/crafting/lumber",
    name: "Lumber",
    type: "/action_types/crafting",
    baseTimeCost: 10_000_000_000,
    levelRequirement: { skillHrid: "/skills/crafting", level: 1 },
    experienceGain: { skillHrid: "/skills/crafting" },
    inputItems: [],
    outputItems: [{ itemHrid: "/items/lumber", count: 1 }],
  },
};
runtime.state.initData_characterSkills = [
  { skillHrid: "/skills/crafting", level: 100, experience: 1_000 },
];
runtime.state.initData_characterItems = [];
runtime.state.initData_actionTypeDrinkSlotsMap = {};
runtime.state.initData_levelExperienceTable = Array.from(
  { length: 201 },
  (_, level) => level * 1_000,
);
runtime.api.getOriTextFromElement = (element) => element?.textContent ?? "";
runtime.api.getHousesEffBuffByActionHrid = () => 0;
runtime.api.getTeaBuffsByActionHrid = () => ({ efficiency: 0 });
runtime.api.getItemEffiBuffByActionHrid = () => 0;
runtime.api.timeReadable = (seconds) => `${Math.round(seconds)}s`;

test("reused action panels refresh experience and duration without slot multipliers", async () => {
  const panel = document.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  const exp = panel.querySelector('[class*="SkillActionDetail_expGain"]');
  const duration = panel.querySelector('[class*="SkillActionDetail_value"]');
  await runtime.api.handleActionPanel(panel);
  const first = panel.querySelector("#expPerHour").textContent;
  exp.textContent = "17";
  duration.textContent = "12.22s";
  await runtime.api.handleActionPanel(panel);
  assert.equal(panel.querySelector("#expPerHour").textContent, first);
  duration.textContent = "6.11s";
  await runtime.api.handleActionPanel(panel);
  assert.notEqual(panel.querySelector("#expPerHour").textContent, first);
  assert.equal(panel.querySelectorAll(".mwi-native-level-stat").length, 4);
  exp.textContent = "8.5";
  await runtime.api.handleActionPanel(panel);
});

test("switching to Holy Gauntlets replaces the previous recipe XP rate", async () => {
  const panel = document.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  const name = panel.querySelector('[class*="SkillActionDetail_name"]');
  const exp = panel.querySelector('[class*="SkillActionDetail_expGain"]');
  const duration = panel.querySelector('[class*="SkillActionDetail_value"]');
  const previous = {
    name: name.textContent,
    exp: exp.textContent,
    duration: duration.textContent,
    actions: runtime.state.initData_actionDetailMap,
    skills: runtime.state.initData_characterSkills,
  };
  const gauntletHrid = "/actions/cheesesmithing/holy_gauntlets";
  const bootsHrid = "/actions/cheesesmithing/holy_boots";
  const smithingAction = {
    type: "/action_types/cheesesmithing",
    levelRequirement: { skillHrid: "/skills/cheesesmithing", level: 80 },
    experienceGain: { skillHrid: "/skills/cheesesmithing" },
  };
  runtime.state.initData_actionDetailMap = {
    ...previous.actions,
    [gauntletHrid]: {
      ...smithingAction,
      hrid: gauntletHrid,
      name: "Holy Gauntlets",
    },
    [bootsHrid]: { ...smithingAction, hrid: bootsHrid, name: "Holy Boots" },
  };
  runtime.state.initData_characterSkills = [
    ...previous.skills,
    { skillHrid: "/skills/cheesesmithing", level: 80, experience: 80_000 },
  ];
  try {
    name.textContent = "Holy Boots";
    exp.textContent = "108";
    duration.textContent = "57.75s";
    assert.equal(await runtime.api.handleActionPanel(panel), true);
    assert.equal(panel.querySelector("#expPerHour").textContent, "6.73K");

    name.textContent = "Holy Gauntlets";
    exp.textContent = "1,302.7";
    assert.equal(await runtime.api.handleActionPanel(panel), true);
    assert.equal(panel.querySelector("#expPerHour").textContent, "81.21K");
  } finally {
    name.textContent = previous.name;
    exp.textContent = previous.exp;
    duration.textContent = previous.duration;
    runtime.state.initData_actionDetailMap = previous.actions;
    runtime.state.initData_characterSkills = previous.skills;
    await runtime.api.handleActionPanel(panel);
  }
});

test("Arcane Tree's decimal-comma XP is not tenfold in hourly or target estimates", async () => {
  const panel = document.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  const name = panel.querySelector('[class*="SkillActionDetail_name"]');
  const exp = panel.querySelector('[class*="SkillActionDetail_expGain"]');
  const duration = panel.querySelector('[class*="SkillActionDetail_value"]');
  const previous = {
    name: name.textContent,
    exp: exp.textContent,
    duration: duration.textContent,
    actions: runtime.state.initData_actionDetailMap,
    skills: runtime.state.initData_characterSkills,
    buffs: runtime.state.actionTypeBuffSources,
    levels: runtime.state.initData_levelExperienceTable,
  };
  const hrid = "/actions/woodcutting/arcane_tree";
  runtime.state.initData_actionDetailMap = {
    ...previous.actions,
    [hrid]: {
      hrid,
      name: "Arcane Tree",
      type: "/action_types/woodcutting",
      function: "/action_functions/gathering",
      levelRequirement: { skillHrid: "/skills/woodcutting", level: 103 },
      experienceGain: { skillHrid: "/skills/woodcutting" },
    },
  };
  runtime.state.initData_characterSkills = [
    ...previous.skills,
    { skillHrid: "/skills/woodcutting", level: 103, experience: 15_237_607 },
  ];
  runtime.state.initData_levelExperienceTable = [...previous.levels];
  runtime.state.initData_levelExperienceTable[103] = 14_514_400;
  runtime.state.initData_levelExperienceTable[104] = 16_242_080;
  runtime.state.initData_levelExperienceTable[105] = 18_095_702;
  runtime.state.actionTypeBuffSources = {
    equipmentActionTypeBuffsMap: {
      "/action_types/woodcutting": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.54 },
      ],
    },
  };
  try {
    name.textContent = "Arcane Tree";
    exp.textContent = "90,3";
    duration.textContent = "13,39s";
    assert.equal(await runtime.api.handleActionPanel(panel), true);
    assert.equal(panel.querySelector("#expPerHour").textContent, "37.39K");
    const target = panel.querySelector("#tillLevelInput");
    target.value = "105";
    target.dispatchEvent(new window.Event("input", { bubbles: true }));
    assert.match(
      panel.querySelector("#tillLevelNumber").textContent,
      /31\.65K/,
    );
  } finally {
    name.textContent = previous.name;
    exp.textContent = previous.exp;
    duration.textContent = previous.duration;
    runtime.state.initData_actionDetailMap = previous.actions;
    runtime.state.initData_characterSkills = previous.skills;
    runtime.state.actionTypeBuffSources = previous.buffs;
    runtime.state.initData_levelExperienceTable = previous.levels;
    const input = panel.querySelector(
      '[class*="SkillActionDetail_maxActionCountInput"] input',
    );
    input.value = "300";
    await runtime.api.handleActionPanel(panel);
  }
});

test("coinification uses selected item level for bulk action efficiency and ETA", () => {
  const previous = {
    actions: runtime.state.initData_actionDetailMap,
    skills: runtime.state.initData_characterSkills,
    items: runtime.state.initData_itemDetailMap,
    inventory: runtime.state.initData_characterItems,
    buffs: runtime.state.actionTypeBuffSources,
  };
  const actionHrid = "/actions/alchemy/coinify";
  const itemHrid = "/items/pirate_essence";
  runtime.state.initData_actionDetailMap = {
    [actionHrid]: {
      hrid: actionHrid,
      type: "/action_types/alchemy",
      function: "/action_functions/alchemy",
      baseTimeCost: 20_000_000_000,
      levelRequirement: { skillHrid: "/skills/alchemy", level: 1 },
    },
  };
  runtime.state.initData_characterSkills = [
    { skillHrid: "/skills/alchemy", level: 150 },
  ];
  runtime.state.initData_itemDetailMap = {
    [itemHrid]: { itemLevel: 95, alchemyDetail: { bulkMultiplier: 5 } },
  };
  runtime.state.initData_characterItems = [
    {
      itemHrid,
      hash: "pirate-essence",
      itemLocationHrid: "/item_locations/inventory",
      count: 550_000,
    },
  ];
  runtime.state.actionTypeBuffSources = {
    equipmentActionTypeBuffsMap: {
      "/action_types/alchemy": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.9052 },
        { typeHrid: "/buff_types/alchemy_level", flatBoost: 6.46 },
      ],
    },
  };
  try {
    const details = runtime.api.getActionEfficiencyDetails(actionHrid, {
      primaryItemHrid: itemHrid,
    });
    assert.equal(details.requiredLevel, 95);
    assert.ok(Math.abs(details.levelEfficiency - 61.46) < 1e-9);
    const timing = runtime.api.projectAction(
      { actionHrid, hasMaxCount: false, primaryItemHash: "pirate-essence" },
      undefined,
      { durationPerAction: 7.88 },
    );
    assert.equal(timing.effectiveCount, 110_000);
    assert.ok(Math.abs(timing.efficiencyPercent - 151.98) < 1e-9);
    assert.ok(Math.abs(timing.totalSeconds - 343_993.52) < 1e-7);
    assert.equal(
      runtime.api.getActionEfficiencyDetails(actionHrid).levelEfficiency,
      0,
    );
  } finally {
    runtime.state.initData_actionDetailMap = previous.actions;
    runtime.state.initData_characterSkills = previous.skills;
    runtime.state.initData_itemDetailMap = previous.items;
    runtime.state.initData_characterItems = previous.inventory;
    runtime.state.actionTypeBuffSources = previous.buffs;
  }
});

test("production details add target-level and working quick-input controls", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  await runtime.api.handleActionPanel(panel);
  await runtime.api.handleActionPanel(panel);
  runtime.api.renderProductionQuickInputs();
  runtime.api.renderProductionQuickInputs();

  assert.equal(document.querySelectorAll("#mwi-level-progress").length, 1);
  assert.equal(document.querySelector("#showTotalTime"), null);
  assert.equal(document.querySelectorAll("#quickInputHourButtons").length, 1);
  assert.equal(document.querySelectorAll("#quickInputCountButtons").length, 1);
  assert.equal(
    document.querySelectorAll("#quickInputHourButtons button").length,
    10,
  );
  assert.equal(
    document.querySelectorAll("#quickInputCountButtons button").length,
    6,
  );
  const quickInputs = document.querySelector(".mwi-production-quick-inputs");
  const actionContainer = document.querySelector(
    'div[class*="SkillActionDetail_actionContainer"]',
  );
  assert.equal(
    quickInputs.parentElement.classList.contains("mwi-production-extensions"),
    true,
  );
  assert.equal(quickInputs.parentElement.parentElement, panel);
  assert.equal(
    quickInputs.parentElement.previousElementSibling,
    actionContainer,
  );
  assert.equal(quickInputs.dataset.mwitoolsProductionSlot, "quickInputs");
  assert.equal(
    document.querySelector("#mwi-level-progress").dataset
      .mwitoolsProductionSlot,
    "targetLevel",
  );

  const levelInput = document.querySelector("#tillLevelInput");
  assert.ok(levelInput.classList.contains("Input_input__native"));
  assert.match(
    document.querySelector("#mwi-level-progress").textContent,
    /目标等级.*还需.*预计/s,
  );
  assert.equal(document.querySelectorAll(".mwi-native-level-stat").length, 4);
  assert.equal(document.querySelector("#expPerHour").textContent, "9.97K");
  assert.equal(
    document.querySelector("#currentEfficiency").textContent,
    "+99.0%",
  );

  assert.equal(
    document.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
    "300",
  );

  document
    .querySelector('#quickInputHourButtons button[data-quick-value="0.5"]')
    .click();
  assert.equal(
    document.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
    "587",
  );
  const durationButton = document.querySelector(
    '#quickInputHourButtons button[data-quick-value="24"]',
  );
  assert.match(durationButton.title, /99\.0%.*不少于/);
  durationButton.click();
  const durationCount = Number(
    document.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
  );
  assert.equal(durationCount, 28140);
  const durationProjection = runtime.api.projectAction(
    "/actions/crafting/lumber",
    durationCount,
    { durationPerAction: 6.11 },
  );
  assert.ok(durationProjection.totalSeconds >= 24 * 3_600);
  assert.ok(durationProjection.totalSeconds < 24 * 3_600 + 6.11);

  const getTotalEfficiency = runtime.api.getTotalEffiPercentage;
  runtime.api.getTotalEffiPercentage = () => Number.NaN;
  runtime.api.renderProductionQuickInputs();
  document
    .querySelector('#quickInputHourButtons button[data-quick-value="0.5"]')
    .click();
  assert.equal(
    document.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
    "295",
  );
  runtime.api.getTotalEffiPercentage = getTotalEfficiency;

  const durationValue = panel.querySelector(
    'div[class*="SkillActionDetail_value"]',
  );
  durationValue.textContent = "—";
  runtime.api.renderProductionQuickInputs();
  assert.equal(
    [...document.querySelectorAll("#quickInputHourButtons button")].every(
      (button) => button.disabled,
    ),
    true,
  );
  durationValue.textContent = "6.11s";
  runtime.api.renderProductionQuickInputs();
  document
    .querySelector('#quickInputCountButtons button[data-quick-value="1000"]')
    .click();
  assert.equal(
    document.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
    "1000",
  );
  runtime.api.removeProductionQuickInputs();
  assert.equal(document.querySelector(".mwi-production-quick-inputs"), null);
  levelInput.value = "102";
  levelInput.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  assert.equal(
    document.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
    "11883",
  );

  document.querySelector("#mwi-level-progress").remove();
  document
    .querySelectorAll(".mwi-native-level-stat")
    .forEach((element) => element.remove());
  await runtime.api.handleActionPanel(panel);
  assert.equal(document.querySelectorAll("#mwi-level-progress").length, 1);
  assert.equal(document.querySelectorAll(".mwi-native-level-stat").length, 4);

  panel
    .querySelector('div[class*="SkillActionDetail_maxActionCountInput"]')
    .remove();
  runtime.api.renderProductionQuickInputs();
  assert.equal(document.querySelector(".mwi-production-quick-inputs"), null);
});

test("target-level XP accepts a decimal comma in an English game panel", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  runtime.config.isZH = false;
  localStorage.setItem("i18nextLng", "en-US");
  runtime.state.initData_characterSkills = [
    { skillHrid: "/skills/crafting", level: 103, experience: 103_000 },
  ];
  panel.innerHTML = `<div class="SkillActionDetail_name__test">Lumber</div>
    <div class="SkillActionDetail_expGain__test">90,3 XP</div>
    <div class="SkillActionDetail_info__test">
      <div class="SkillActionDetail_label__test">Duration</div>
      <div class="SkillActionDetail_value__test">13,39s</div>
    </div>
    <div class="SkillActionDetail_actionContainer__test">
      <div class="SkillActionDetail_maxActionCountInput__test">
        <input class="Input_input__native" value="300">
      </div>
    </div>
    <div class="SkillActionDetail_dropTable__test"></div>`;
  delete panel.dataset.mwitoolsActionPanel;

  assert.equal(await runtime.api.handleActionPanel(panel), true);
  const target = panel.querySelector("#tillLevelInput");
  target.value = "105";
  target.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  assert.match(
    panel.querySelector("#mwi-level-progress").textContent,
    /24 actions/,
  );
  assert.equal(
    panel.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
    "24",
  );

  runtime.config.isZH = true;
  localStorage.setItem("i18nextLng", "zh-CN");
  runtime.state.initData_characterSkills = [
    { skillHrid: "/skills/crafting", level: 100, experience: 1_000 },
  ];
});

test("target-level estimate retries cleanly after a partially mounted panel", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  panel.innerHTML = `<div class="SkillActionDetail_name__test">木板</div>
    <div class="SkillActionDetail_expGain__test">8.5</div>`;
  delete panel.dataset.mwitoolsActionPanel;

  assert.equal(await runtime.api.handleActionPanel(panel), false);
  assert.equal(panel.dataset.mwitoolsActionPanel, undefined);
  assert.equal(panel.querySelector("#mwi-level-progress"), null);

  panel.insertAdjacentHTML(
    "beforeend",
    `<div class="SkillActionDetail_info__test">
      <div class="SkillActionDetail_label__test">持续时间</div>
      <div class="SkillActionDetail_value__test">6.11s</div>
    </div>
    <div class="SkillActionDetail_actionContainer__test">
      <div class="SkillActionDetail_maxActionCountInput__test">
        <input class="Input_input__native" value="300">
      </div>
    </div>
    <div class="SkillActionDetail_dropTable__test"></div>`,
  );

  assert.equal(await runtime.api.handleActionPanel(panel), true);
  assert.equal(await runtime.api.handleActionPanel(panel), true);
  assert.equal(panel.dataset.mwitoolsActionPanel, "true");
  assert.equal(panel.querySelectorAll("#mwi-level-progress").length, 1);
  assert.equal(panel.querySelectorAll(".mwi-native-level-stat").length, 4);
  assert.match(
    panel.querySelector("#mwi-level-progress").textContent,
    /还需.*预计/,
  );
});

test("target level survives the production panel refresh caused by autofill", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  runtime.state.initData_characterSkills = [
    { skillHrid: "/skills/crafting", level: 130, experience: 130_000 },
  ];
  panel.innerHTML = `<div class="SkillActionDetail_name__test">木板</div>
    <div class="SkillActionDetail_expGain__test">8.5</div>
    <div class="SkillActionDetail_info__test">
      <div class="SkillActionDetail_label__test">持续时间</div>
      <div class="SkillActionDetail_value__test">6.11s</div>
    </div>
    <div class="SkillActionDetail_actionContainer__test">
      <div class="SkillActionDetail_maxActionCountInput__test">
        <input class="Input_input__native" value="300">
      </div>
    </div>
    <div class="SkillActionDetail_dropTable__test"></div>`;
  delete panel.dataset.mwitoolsActionPanel;

  assert.equal(await runtime.api.handleActionPanel(panel), true);
  const target = panel.querySelector("#tillLevelInput");
  assert.equal(target.value, "131");

  target.value = "135";
  target.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  const autofilledCount = panel.querySelector(
    'div[class*="SkillActionDetail_maxActionCountInput"] input',
  ).value;
  assert.notEqual(autofilledCount, "300");

  panel.querySelector("#mwi-level-progress").remove();
  panel
    .querySelectorAll(".mwi-native-level-stat")
    .forEach((element) => element.remove());
  delete panel.dataset.mwitoolsActionPanel;
  assert.equal(await runtime.api.handleActionPanel(panel), true);

  assert.equal(panel.querySelector("#tillLevelInput").value, "135");
  assert.equal(
    panel.querySelector(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ).value,
    autofilledCount,
  );

  runtime.state.initData_characterSkills = [
    { skillHrid: "/skills/crafting", level: 100, experience: 1_000 },
  ];
});

test("nested production wrappers use the innermost actionable panel", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  const outer = document.createElement("div");
  outer.className = "SkillActionDetail_skillActionDetail__outer";
  panel.replaceWith(outer);
  outer.append(panel);
  delete panel.dataset.mwitoolsActionPanel;

  const context = runtime.api.resolveActiveProductionPanelContext();
  assert.equal(context.panel, panel);
  assert.equal(await runtime.api.handleActionPanel(panel), true);
  runtime.api.renderProductionQuickInputs();
  assert.equal(panel.querySelectorAll("#mwi-level-progress").length, 1);
  assert.equal(panel.querySelectorAll("#quickInputCountButtons").length, 1);
  assert.equal(
    outer.querySelector(":scope > .mwi-production-extensions"),
    null,
  );

  outer.replaceWith(panel);
});

test("removed production extension mounts are restored automatically", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  runtime.settings.settingsMap.actionPanel_totalTime.isTrue = true;
  runtime.settings.settingsMap.actionPanel_totalTime_quickInputs.isTrue = true;
  await runtime.features.handleCharacterData({ character: { id: 1 } });
  await runtime.features.restart("actionPanel_totalTime_quickInputs");
  runtime.api.renderProductionQuickInputs();
  assert.ok(panel.querySelector("#quickInputCountButtons"));

  panel.querySelector(".mwi-production-extensions").remove();
  await new Promise((resolve) => setTimeout(resolve, 40));

  assert.ok(panel.querySelector("#quickInputCountButtons"));
  await runtime.features.disable("actionPanel_totalTime_quickInputs");
});

test("ability switches restore production controls after a delayed portal rebuild", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  runtime.settings.settingsMap.actionPanel_totalTime.isTrue = true;
  runtime.settings.settingsMap.actionPanel_totalTime_quickInputs.isTrue = true;
  await runtime.features.restart("actionPanel_totalTime");
  await runtime.features.restart("actionPanel_totalTime_quickInputs");
  await runtime.api.handleActionPanel(panel);
  runtime.api.renderProductionQuickInputs();

  runtime.dispatchMessage({ type: "abilities_updated" });
  setTimeout(() => {
    panel.querySelector(".mwi-production-extensions")?.remove();
    delete panel.dataset.mwitoolsActionPanel;
  }, 20);
  await new Promise((resolve) => setTimeout(resolve, 380));

  assert.ok(panel.querySelector("#mwi-level-progress"));
  assert.ok(panel.querySelector("#quickInputCountButtons"));
  await runtime.features.disable("actionPanel_totalTime_quickInputs");
  await runtime.features.disable("actionPanel_totalTime");
});

test("legacy gathering profit renders the shared conservative projection", async () => {
  const panel = document.querySelector(
    'div[class*="SkillActionDetail_regularComponent"]',
  );
  const drops = panel.querySelector(
    'div[class*="SkillActionDetail_dropTable"]',
  );
  drops.replaceChildren(
    document.createElement("span"),
    document.createElement("span"),
  );
  const originalProjection = runtime.api.projectAction;
  const originalSetting =
    runtime.settings.settingsMap.actionPanel_foragingTotal.isTrue;
  runtime.settings.settingsMap.actionPanel_foragingTotal.isTrue = true;
  runtime.api.projectAction = () => ({
    valuations: { conservative: { profitPerHour: 123 } },
  });
  delete panel.dataset.mwitoolsActionPanel;

  assert.equal(await runtime.api.handleActionPanel(panel), true);
  assert.match(panel.querySelector("#totalProfit").textContent, /123.*2\.95K/);

  runtime.api.projectAction = originalProjection;
  runtime.settings.settingsMap.actionPanel_foragingTotal.isTrue =
    originalSetting;
});

test("efficiency follows the game's authoritative buff maps", () => {
  runtime.state.initData_characterSkills = [
    { skillHrid: "/skills/crafting", level: 136, experience: 1_000 },
  ];
  runtime.state.actionTypeBuffSources = {
    communityActionTypeBuffsMap: {
      "/action_types/crafting": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.167 },
      ],
    },
    houseActionTypeBuffsMap: {
      "/action_types/crafting": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.075 },
      ],
    },
    guildActionTypeBuffsMap: {
      "/action_types/crafting": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.01 },
      ],
    },
    achievementActionTypeBuffsMap: {
      "/action_types/crafting": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.02 },
      ],
    },
    consumableActionTypeBuffsMap: {
      "/action_types/crafting": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.1129 },
        { typeHrid: "/buff_types/action_level", flatBoost: 5.645 },
      ],
    },
    equipmentActionTypeBuffsMap: {
      "/action_types/crafting": [
        { typeHrid: "/buff_types/efficiency", flatBoost: 0.178 },
        { typeHrid: "/buff_types/crafting_level", flatBoost: 3.6 },
      ],
    },
  };

  const details = runtime.api.getActionEfficiencyDetails(
    "/actions/crafting/lumber",
  );
  assert.equal(details.source, "game");
  assert.equal(Number(details.directEfficiency.toFixed(2)), 56.29);
  assert.equal(Number(details.levelEfficiency.toFixed(3)), 132.955);
  assert.equal(
    Number(
      runtime.api.getTotalEffiPercentage("/actions/crafting/lumber").toFixed(3),
    ),
    189.245,
  );
});
