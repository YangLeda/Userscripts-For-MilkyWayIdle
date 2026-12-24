import { runtime } from "../core/runtime.js";
import { waitForProfilePanel } from "./profile-panel.js";
import { getCombatPower } from "./combat-power/service.js";
import { combatPowerIcon, mountCombatPower } from "./combat-power/view.js";

const SCORE_UNIT = 1000000;

function hasStats(stats) {
  return Boolean(stats && Object.keys(stats).length);
}

function classifyEquippedItem(item) {
  const locationDetail =
    runtime.state.initData_itemLocationDetailMap?.[item.itemLocationHrid];
  const equipmentDetail =
    runtime.state.initData_itemDetailMap?.[item.itemHrid]?.equipmentDetail;
  const isTool = locationDetail?.isTool === true;

  return {
    isTool,
    isCombat:
      !isTool &&
      (hasStats(equipmentDetail?.combatStats) ||
        hasStats(equipmentDetail?.combatEnhancementBonuses)),
    isSkilling:
      isTool ||
      hasStats(equipmentDetail?.noncombatStats) ||
      hasStats(equipmentDetail?.noncombatEnhancementBonuses),
  };
}

function isCombatHouse(house) {
  return Boolean(
    runtime.state.initData_houseRoomDetailMap?.[house.houseRoomHrid]
      ?.usableInActionTypeMap?.["/action_types/combat"],
  );
}

function isSkillingHouse(house) {
  const usableInActionTypeMap =
    runtime.state.initData_houseRoomDetailMap?.[house.houseRoomHrid]
      ?.usableInActionTypeMap;
  return Object.entries(usableInActionTypeMap ?? {}).some(
    ([actionTypeHrid, isUsable]) =>
      actionTypeHrid !== "/action_types/combat" && Boolean(isUsable),
  );
}

function createEmptyGearScores() {
  return {
    combatEquipment: 0,
    skillingTools: 0,
    skillingEquipment: 0,
  };
}

function calculateGearScores(items) {
  const scores = createEmptyGearScores();

  for (const item of items ?? []) {
    if (item.itemLocationHrid === "/item_locations/inventory") continue;

    const classification = classifyEquippedItem(item);
    if (
      !classification.isTool &&
      !classification.isCombat &&
      !classification.isSkilling
    ) {
      continue;
    }

    const fairValue = runtime.api.getAssetValue
      ? runtime.api.getAssetValue(item.itemHrid, item.enhancementLevel, {
          itemLocationHrid: item.itemLocationHrid,
        })
      : runtime.api.getFairValue(item.itemHrid, item.enhancementLevel);
    if (!(fairValue > 0)) {
      continue;
    }

    const value = Number(item.count ?? 1) * fairValue;
    if (classification.isCombat) scores.combatEquipment += value;
    if (classification.isTool) scores.skillingTools += value;
    else if (classification.isSkilling) scores.skillingEquipment += value;
  }

  for (const key of Object.keys(scores)) scores[key] /= SCORE_UNIT;
  return scores;
}

async function calculateHouseScores(characterHouseRoomMap) {
  let combat = 0;
  let skilling = 0;
  let all = 0;

  for (const house of Object.values(characterHouseRoomMap ?? {})) {
    const value = (await getHouseFullBuildPrice(house)) / SCORE_UNIT;
    all += value;
    if (isCombatHouse(house)) combat += value;
    if (isSkillingHouse(house)) skilling += value;
  }

  return { combat, skilling, all };
}

function createEmptyShrineScores() {
  return { battle: null, skilling: null };
}

function calculateGuildShrineScores(guildBuffLevels) {
  if (typeof runtime.api.getGuildShrineValues !== "function") {
    return createEmptyShrineScores();
  }
  const values =
    guildBuffLevels === undefined
      ? runtime.api.getGuildShrineValues()
      : runtime.api.getGuildShrineValues(guildBuffLevels);
  return {
    battle: Number.isFinite(values?.battle) ? values.battle / SCORE_UNIT : null,
    skilling: Number.isFinite(values?.skilling)
      ? values.skilling / SCORE_UNIT
      : null,
  };
}

function createScoreResult({
  houseScores,
  abilityScore,
  allAbilityScore,
  gearScores,
  shrineScores = createEmptyShrineScores(),
  equipmentHidden = false,
}) {
  const battle = {
    house: houseScores.combat,
    abilities: abilityScore,
    equipment: gearScores.combatEquipment,
    shrine: shrineScores.battle,
  };
  battle.total =
    battle.house +
    battle.abilities +
    battle.equipment +
    (Number.isFinite(battle.shrine) ? battle.shrine : 0);

  const skilling = {
    house: houseScores.skilling,
    tools: gearScores.skillingTools,
    equipment: gearScores.skillingEquipment,
    shrine: shrineScores.skilling,
    available: !equipmentHidden,
  };
  skilling.total =
    skilling.house +
    skilling.tools +
    skilling.equipment +
    (Number.isFinite(skilling.shrine) ? skilling.shrine : 0);

  return {
    battle,
    skilling,
    assets: {
      allHouses: houseScores.all,
      allAbilities: allAbilityScore,
    },
    equipmentHidden,
  };
}

/* 计算着装评分 */
// BuildScore algorithm by Ratatatata (https://greasyfork.org/zh-CN/scripts/511240)
async function getSelfBuildScores() {
  const houseScores = await calculateHouseScores(
    runtime.state.initData_characterHouseRoomMap,
  );
  const gearScores = calculateGearScores(runtime.state.initData_characterItems);
  const guildBuffLevels = runtime.state.guildBuffLevels;
  const hasGuildBuffLevels = Array.isArray(guildBuffLevels)
    ? guildBuffLevels.length > 0
    : Object.keys(guildBuffLevels ?? {}).length > 0;
  const shrineScores =
    runtime.state.guildDataLoaded &&
    (Boolean(runtime.state.guild) || hasGuildBuffLevels)
      ? calculateGuildShrineScores()
      : createEmptyShrineScores();

  // 技能分：当前使用的战斗技能所需技能书总价，单位M
  let abilityScore = 0;
  try {
    abilityScore = await calculateAbilityScore();
  } catch (error) {
    console.error(
      runtime.config.isZH
        ? "[MWITools] 计算已装备技能评分失败。"
        : "[MWITools] Failed to calculate equipped ability score.",
      error,
    );
  }
  // console.log("abilityScore " + abilityScore);

  // 总技能分：全部已学技能所需技能书总价，单位M
  let allAbilityScore = 0;
  try {
    allAbilityScore = await calculateAbilityScore(true);
  } catch (error) {
    console.error(
      runtime.config.isZH
        ? "[MWITools] 计算全部技能评分失败。"
        : "[MWITools] Failed to calculate total ability score.",
      error,
    );
  }
  // console.log("allAbilityScore " + allAbilityScore);

  return createScoreResult({
    houseScores,
    abilityScore,
    allAbilityScore,
    gearScores,
    shrineScores,
  });
}

// 计算单个房子完整造价
async function getHouseFullBuildPrice(house) {
  if (!(await runtime.api.ensureMarketValueSource())) return 0;
  let houseDetail =
    runtime.state.initData_houseRoomDetailMap?.[house.houseRoomHrid];
  if (!houseDetail) {
    try {
      houseDetail = JSON.parse(GM_getValue("init_client_data", "{}"))
        .houseRoomDetailMap?.[house.houseRoomHrid];
    } catch {
      return 0;
    }
  }
  const upgradeCostsMap = houseDetail?.upgradeCostsMap;
  if (!upgradeCostsMap) return 0;
  const level = house.level;

  let cost = 0;
  for (let i = 1; i <= level; i++) {
    for (const item of upgradeCostsMap[i] ?? []) {
      const fairValue = runtime.api.getFairValue(item.itemHrid, 0);
      if (fairValue > 0) {
        cost += item.count * fairValue;
      }
    }
  }
  return cost;
}

function getWeightedMarketPrice(marketPrices, ratio = 0.5) {
  let ask = marketPrices[0].a;
  let bid = marketPrices[0].b;
  if (ask > 0 && bid < 0) {
    bid = ask;
  }
  if (bid > 0 && ask < 0) {
    ask = bid;
  }
  const weightedPrice = ask * ratio + bid * (1 - ratio);
  return weightedPrice;
}

// 技能价格计算
async function calculateAbilityScore(isAll = false) {
  const levelExperienceTable = runtime.state.initData_levelExperienceTable;
  const abilities = isAll
    ? runtime.state.initData_characterAbilities
    : runtime.state.initData_combatAbilities;
  if (!levelExperienceTable || !Array.isArray(abilities)) return 0;

  if (!(await runtime.api.ensureMarketValueSource())) return 0;
  let exp_50_skill = [
    "poke",
    "scratch",
    "smack",
    "quick_shot",
    "water_strike",
    "fireball",
    "entangle",
    "minor_heal",
  ];
  const getNeedBooksToLevel = (targetLevel, abilityPerBookExp) => {
    const needExp = levelExperienceTable[targetLevel];
    if (!Number.isFinite(needExp)) return 0;
    let needBooks = needExp / abilityPerBookExp;
    needBooks += 1;
    return needBooks.toFixed(1);
  };
  // 技能净值
  let price = 0;
  abilities.forEach((item) => {
    if (!item?.abilityHrid) return;
    let numBooks = 0;
    if (exp_50_skill.some((skill) => item.abilityHrid.includes(skill))) {
      numBooks = getNeedBooksToLevel(item.level, 50);
    } else {
      numBooks = getNeedBooksToLevel(item.level, 500);
    }
    const itemHrid = item.abilityHrid.replace("/abilities/", "/items/");
    const fairValue = runtime.api.getFairValue(itemHrid, 0);
    if (fairValue > 0) {
      price += numBooks * fairValue;
    }
    // console.log(`技能:${itemHrid},价值${numBooks * (marketPrices[0].b > 0 ? marketPrices[0].b : 0)}`)
  });

  return (price /= 1000000);
}

/* 查看人物面板显示打造分 */
// by Ratatatata (https://greasyfork.org/zh-CN/scripts/511240)
const getInfoPanel = waitForProfilePanel;
let profileScoreRequest = 0;

async function showBuildScoreOnProfile(profile_shared_obj) {
  const request = ++profileScoreRequest;
  // Never leave a previous character's chart visible while a new profile loads.
  document.getElementById("script_profile_gear_scores")?.remove();
  if (!profile_shared_obj?.profile) return;
  const scores = await getBuildScoreByProfile(profile_shared_obj);
  if (request !== profileScoreRequest) return;
  const hiddenText = scores.equipmentHidden
    ? runtime.config.isZH
      ? "（装备隐藏）"
      : " (Equipment hidden)"
    : "";
  const hiddenValue = scores.equipmentHidden ? "-" : null;
  const optionalScore = (value) =>
    Number.isFinite(value) ? runtime.api.formatScore(value) : "—";

  const panel = await getInfoPanel();
  if (!panel?.isConnected || request !== profileScoreRequest) return;
  panel.style.height = "auto";
  panel.querySelector("#script_profile_gear_scores")?.remove();
  panel.insertAdjacentHTML(
    "beforeend",
    `<section id="script_profile_gear_scores" style="display: block !important; box-sizing: border-box !important; min-width: 0 !important; width: fit-content !important; max-width: 100% !important; text-align: left !important; color: ${runtime.config.SCRIPT_COLOR_MAIN} !important; font-size: 0.8125rem !important; margin-top: 8px !important; border-left: 2px solid ${runtime.config.SCRIPT_COLOR_MAIN} !important; padding-left: 8px !important;">
            <button type="button" id="toggleCombatPower_profile" aria-expanded="false" aria-controls="combatPower_profile" style="display: flex !important; align-items: center; gap: 4px; margin: 4px 0 !important; padding: 4px 0 !important; cursor: pointer !important; font: inherit; font-weight: 650 !important; background: transparent; color: inherit; border: 0; max-width: 100% !important; white-space: normal !important; overflow-wrap: anywhere; text-align: left !important; width: fit-content !important; float: none !important;">
                    <span class="mwi-profile-toggle-icon" aria-hidden="true" style="font-weight:bold;float:none !important">+</span>
                    ${runtime.config.isZH ? "五维战力" : "Combat radar"}${hiddenText}
                    ${combatPowerIcon}
            </button>
            <section id="combatPower_profile" aria-live="polite" style="display:none; width:345px !important; max-width:100% !important; box-sizing:border-box; text-align:left !important;"></section>
            <p id="toggleScores_profile" style="display: block !important; margin: 4px 0 !important; padding: 4px 0 !important; cursor: pointer !important; font-weight: 650 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                    <span class="mwi-profile-toggle-icon" style="display: inline !important; font-weight: bold !important; margin-right: 4px !important; float: none !important;">+</span>
                    <span style="display: inline !important; float: none !important;">${runtime.config.isZH ? "战斗着装评分：" : "Combat Gear Score: "}</span>
                    <span style="display: inline !important; font-weight: 700 !important; color: #ffffff !important; margin-left: 2px !important; float: none !important;">${runtime.api.formatScore(scores.battle.total)}${hiddenText}</span>
            </p>
            <section id="buildScores_profile" style="display: none; width: fit-content !important; text-align: left !important; margin-left: 18px !important; margin-top: 3px !important; margin-bottom: 6px !important; font-size: 0.75rem !important;">
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "房屋：" : "House: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${runtime.api.formatScore(scores.battle.house)}</span>
                    </p>
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "技能：" : "Abilities: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${hiddenValue ?? runtime.api.formatScore(scores.battle.abilities)}</span>
                    </p>
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "装备：" : "Equipment: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${hiddenValue ?? runtime.api.formatScore(scores.battle.equipment)}</span>
                    </p>
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "战斗神龛：" : "Combat shrine: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${optionalScore(scores.battle.shrine)}</span>
                    </p>
            </section>
            <p id="toggleSkillingScores_profile" style="display: block !important; margin: 4px 0 !important; padding: 4px 0 !important; cursor: pointer !important; font-weight: 650 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                    <span class="mwi-profile-toggle-icon" style="display: inline !important; font-weight: bold !important; margin-right: 4px !important; float: none !important;">+</span>
                    <span style="display: inline !important; float: none !important;">${runtime.config.isZH ? "生活着装评分：" : "Skilling Gear Score: "}</span>
                    <span style="display: inline !important; font-weight: 700 !important; color: #ffffff !important; margin-left: 2px !important; float: none !important;">${hiddenValue ?? runtime.api.formatScore(scores.skilling.total)}${hiddenText}</span>
            </p>
            <section id="skillingScores_profile" style="display: none; width: fit-content !important; text-align: left !important; margin-left: 18px !important; margin-top: 3px !important; margin-bottom: 6px !important; font-size: 0.75rem !important;">
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "房屋：" : "House: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${runtime.api.formatScore(scores.skilling.house)}</span>
                    </p>
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "工具：" : "Tools: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${hiddenValue ?? runtime.api.formatScore(scores.skilling.tools)}</span>
                    </p>
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "装备：" : "Equipment: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${hiddenValue ?? runtime.api.formatScore(scores.skilling.equipment)}</span>
                    </p>
                    <p style="display: block !important; margin: 2px 0 !important; padding: 3px 0 !important; text-align: left !important; width: fit-content !important; float: none !important;">
                            <span style="display: inline !important; color: var(--color-text-secondary, #9da6b2) !important; float: none !important;">${runtime.config.isZH ? "生活神龛：" : "Skilling shrine: "}</span>
                            <span style="display: inline !important; font-weight: 600 !important; color: #f3f5f7 !important; margin-left: 2px !important; float: none !important;">${optionalScore(scores.skilling.shrine)}</span>
                    </p>
            </section>
        </section>`,
  );

  const bindToggle = (toggleId, detailsId, onOpen) => {
    const toggle = panel.querySelector(`#${toggleId}`);
    const details = panel.querySelector(`#${detailsId}`);
    if (!toggle || !details) return;
    const icon = toggle.querySelector(".mwi-profile-toggle-icon");
    toggle.addEventListener("click", () => {
      const isCollapsed = details.style.display === "none";
      details.style.display = isCollapsed ? "block" : "none";
      toggle.setAttribute("aria-expanded", String(isCollapsed));
      if (isCollapsed) onOpen?.(details);
      if (icon) {
        icon.textContent = isCollapsed ? "↓" : "+";
      }
    });
  };
  bindToggle("toggleCombatPower_profile", "combatPower_profile", (details) =>
    mountCombatPower(details, profile_shared_obj.profile, {
      load: getCombatPower,
      isZH: runtime.config.isZH,
    }),
  );
  bindToggle("toggleScores_profile", "buildScores_profile");
  bindToggle("toggleSkillingScores_profile", "skillingScores_profile");
}

// 计算他人资料着装评分
async function getBuildScoreByProfile(profile_shared_obj) {
  const profile = profile_shared_obj.profile;
  const houseScores = await calculateHouseScores(profile.characterHouseRoomMap);
  const shrineScores =
    profile.guildId &&
    profile.guildBuffLevelMap &&
    typeof profile.guildBuffLevelMap === "object"
      ? calculateGuildShrineScores(profile.guildBuffLevelMap)
      : createEmptyShrineScores();
  const equipmentHidden = profile.hideWearableItems === true;
  const emptyGearScores = createEmptyGearScores();
  if (equipmentHidden) {
    return createScoreResult({
      houseScores,
      abilityScore: 0,
      allAbilityScore: 0,
      gearScores: emptyGearScores,
      shrineScores,
      equipmentHidden: true,
    });
  }

  let abilityScore = 0;
  try {
    abilityScore = await calculateSkill(profile_shared_obj);
  } catch (error) {
    console.error(
      runtime.config.isZH
        ? "[MWITools] 计算资料技能评分失败。"
        : "[MWITools] Failed to calculate profile ability score.",
      error,
    );
  }

  let gearScores = emptyGearScores;
  try {
    gearScores = await calculateEquipment(profile_shared_obj);
  } catch (error) {
    console.error(
      runtime.config.isZH
        ? "[MWITools] 计算资料装备评分失败。"
        : "[MWITools] Failed to calculate profile equipment score.",
      error,
    );
  }

  return createScoreResult({
    houseScores,
    abilityScore,
    allAbilityScore: 0,
    gearScores,
    shrineScores,
  });
}

// 技能价格计算
async function calculateSkill(profile_shared_obj) {
  if (!(await runtime.api.ensureMarketValueSource())) return 0;
  let obj = profile_shared_obj.profile;
  let exp_50_skill = [
    "poke",
    "scratch",
    "smack",
    "quick_shot",
    "water_strike",
    "fireball",
    "entangle",
    "minor_heal",
  ];
  const getNeedBooksToLevel = (targetLevel, abilityPerBookExp) => {
    const needExp = runtime.state.initData_levelExperienceTable[targetLevel];
    let needBooks = needExp / abilityPerBookExp;
    needBooks += 1;
    return needBooks.toFixed(1);
  };
  // 技能净值
  let price = 0;
  obj.equippedAbilities.forEach((item) => {
    let numBooks = 0;
    if (exp_50_skill.some((skill) => item.abilityHrid.includes(skill))) {
      numBooks = getNeedBooksToLevel(item.level, 50);
    } else {
      numBooks = getNeedBooksToLevel(item.level, 500);
    }
    const itemHrid = item.abilityHrid.replace("/abilities/", "/items/");
    const fairValue = runtime.api.getFairValue(itemHrid, 0);
    if (fairValue > 0) {
      price += numBooks * fairValue;
    }
    // console.log(`技能:${itemHrid},价值${numBooks * (marketPrices[0].b > 0 ? marketPrices[0].b : 0)}`)
  });

  return (price /= 1000000);
}

// 装备价格和战斗/生活分类计算
async function calculateEquipment(profile_shared_obj) {
  if (!(await runtime.api.ensureMarketValueSource()))
    return createEmptyGearScores();
  return calculateGearScores(
    Object.values(profile_shared_obj.profile.wearableItemMap ?? {}),
  );
}

Object.assign(runtime.api, {
  getSelfBuildScores,
  getHouseFullBuildPrice,
  getWeightedMarketPrice,
  classifyEquippedItem,
  isCombatHouse,
  isSkillingHouse,
  calculateGearScores,
  calculateHouseScores,
  calculateGuildShrineScores,
  calculateAbilityScore,
  getInfoPanel,
  showBuildScoreOnProfile,
  getBuildScoreByProfile,
  calculateSkill,
  calculateEquipment,
});
