import { battleStorage } from "../core/battle-storage.js";
import { sharedStorage } from "../core/shared-storage.js";
import { runtime } from "../core/runtime.js";

function refreshAssets(retryPartialInventory = false) {
  const settings = runtime.settings.settingsMap;
  if (settings.invWorth.isTrue || settings.invSort.isTrue) {
    runtime.api.scheduleNetworthRefresh();
  }
  if (settings.assetHistory.isTrue) {
    runtime.api.assetHistory.scheduleRefresh();
  } else if (
    retryPartialInventory &&
    settings.invWorth.isTrue &&
    runtime.api.inventoryNeedsCompleteSnapshot?.()
  ) {
    runtime.api.scheduleAssetSnapshotRefresh();
  }
}

function enableIronCowAdaptation() {
  if (
    sharedStorage.getItem("MWITools_ironCowChoice") !== null ||
    !runtime.api.isIronCowCharacter?.() ||
    runtime.settings.settingsMap.adaptIronCowMarketFeatures?.isTrue
  ) {
    return;
  }
  void runtime.settings
    .set("adaptIronCowMarketFeatures", true, { automatic: true })
    .catch((error) => {
      console.error(
        runtime.config.isZH
          ? "[MWITools] 自动开启铁牛模式适配失败。"
          : "[MWITools] Failed to enable Iron Cow adaptation automatically.",
        error,
      );
    });
}

runtime.onMessage("init_client_data", (payload, message) => {
  GM_setValue("init_client_data", message);
});

runtime.onMessage("init_character_data", (payload, message) => {
  GM_setValue("init_character_data", message);
  enableIronCowAdaptation();
  const settings = runtime.settings.settingsMap;
  refreshAssets();
  if (settings.checkEquipment.isTrue) runtime.api.checkEquipment();
});

runtime.onMessage("actions_updated", () => {
  const settings = runtime.settings.settingsMap;
  if (settings.checkEquipment.isTrue) runtime.api.checkEquipment();
  if (settings.notifiEmptyAction.isTrue)
    setTimeout(runtime.api.notificate, 1000);
});

runtime.onMessage("labyrinth_updated", () => {
  if (runtime.settings.settingsMap.checkEquipment.isTrue)
    runtime.api.checkEquipment();
});

runtime.onMessage("battle_unit_fetched", (payload) => {
  if (runtime.settings.settingsMap.battlePanel.isTrue)
    runtime.api.handleBattleSummary(payload);
});

runtime.onMessage("new_battle", (_payload, message) => {
  if (typeof message === "string") battleStorage.setItem("new_battle", message);
});

runtime.onMessage("items_updated", () => {
  if (runtime.settings.settingsMap.checkEquipment.isTrue)
    runtime.api.checkEquipment();
  refreshAssets();
});

for (const messageType of [
  "market_item_values_updated",
  "market_item_order_books_updated",
  "market_listings_updated",
  "guild_updated",
  "house_rooms_updated",
  "abilities_updated",
  "character_abilities_updated",
]) {
  runtime.onMessage(messageType, () => {
    refreshAssets(true);
  });
}

runtime.onMessage("profile_shared", (payload) => {
  let stored = GM_getValue("profile_export_list", null);
  if (stored) {
    const parsed = JSON.parse(stored);
    if (!parsed?.filter) {
      console.error(
        runtime.config.isZH
          ? "[MWITools] 已保存的资料导出列表无效，现已清空。"
          : "[MWITools] The saved profile export list was invalid and has been cleared.",
      );
      GM_setValue("profile_export_list", JSON.stringify([]));
    }
  } else {
    GM_setValue("profile_export_list", JSON.stringify([]));
  }

  payload.characterID = payload.profile.characterSkills[0].characterID;
  payload.characterName = payload.profile.sharableCharacter.name;
  payload.timestamp = Date.now();

  stored = GM_getValue("profile_export_list", null) || JSON.stringify([]);
  const profiles = JSON.parse(stored).filter(
    (item) => item.characterID !== payload.characterID,
  );
  profiles.unshift(payload);
  if (profiles.length > 20) profiles.pop();
  GM_setValue("profile_export_list", JSON.stringify(profiles));

  runtime.api.addExportButton(payload);
  if (runtime.settings.settingsMap.profileBuildScore.isTrue)
    runtime.api.showBuildScoreOnProfile(payload);
});

Object.assign(runtime.api, {
  getLatestBattleSnapshot: () =>
    JSON.parse(battleStorage.getItem("new_battle") || "null"),
  setLatestBattleSnapshot: (value) =>
    value == null
      ? battleStorage.removeItem("new_battle")
      : battleStorage.setItem("new_battle", JSON.stringify(value)),
  getBattleStorageStatus: () => battleStorage.status(),
});

// Inventory value remains a frozen price snapshot. Only the combat chart
// observes loadout changes, and it does no simulation while collapsed.
let combatRefresh;
for (const type of [
  "init_character_data",
  "items_updated",
  "abilities_updated",
  "character_abilities_updated",
  "skills_updated",
  "talismans_updated",
  "achievements_updated",
  "achievement_buffs_updated",
  "house_rooms_updated",
  "guild_buffs_updated",
  "guild_updated",
  "equipment_buffs_updated",
  "action_completed",
]) {
  runtime.onMessage(type, () => {
    if (!runtime.api.refreshCombatPower) return;
    clearTimeout(combatRefresh);
    combatRefresh = setTimeout(() => runtime.api.refreshCombatPower?.(), 180);
  });
}
