import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const storage = new Map();

globalThis.GM_getValue = (key, fallback) =>
  storage.has(key) ? storage.get(key) : fallback;
globalThis.GM_setValue = (key, value) => {
  storage.set(key, value);
};
globalThis.GM_deleteValue = (key) => storage.delete(key);
globalThis.GM_listValues = () => [...storage.keys()];

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/message-state.js");
await import("../src/core/messages.js");
await import("../src/features/external-tools.js");
await import("../src/features/message-effects.js");

test("new profile exports replace older pending requests and keep one button", async (t) => {
  const dom = new JSDOM(
    '<div class="SharableProfile_overviewTab__W4dCV"></div>',
  );
  const previous = globalThis.document;
  globalThis.document = dom.window.document;
  t.after(() => {
    globalThis.document = previous;
    dom.window.close();
  });
  await Promise.all([
    runtime.api.addExportButton({
      profile: { characterSkills: [{ characterID: "old" }] },
    }),
    runtime.api.addExportButton({
      profile: { characterSkills: [{ characterID: "new" }] },
    }),
  ]);
  assert.equal(
    document.querySelectorAll("[data-mwitools-profile-export]").length,
    1,
  );
  await runtime.api.addExportButton({
    profile: { characterSkills: [{ characterID: "latest" }] },
  });
  assert.equal(
    document.querySelectorAll("[data-mwitools-profile-export]").length,
    1,
  );
});

function setGroupFixtures(battle) {
  const character = {
    character: { id: "self", name: "Self" },
    characterSkills: [],
    characterItems: [],
    characterActions: [],
    actionTypeFoodSlotsMap: { "/action_types/combat": [] },
    actionTypeDrinkSlotsMap: { "/action_types/combat": [] },
    combatUnit: { combatAbilities: [] },
    abilityCombatTriggersMap: {},
    consumableCombatTriggersMap: {},
    characterHouseRoomMap: {},
    characterAchievements: {},
    characterGuildBuffLevelMap: {
      "/guild_buffs/force_combat": { currentLevel: 7 },
    },
    partyInfo: {
      partySlotMap: {
        1: { characterID: "self" },
        2: { characterID: "ally" },
      },
      party: {
        actionHrid: "/actions/combat/fly",
        difficultyTier: 0,
      },
    },
  };
  const client = {
    actionDetailMap: {
      "/actions/combat/fly": { combatZoneInfo: { isDungeon: false } },
    },
    abilityDetailMap: {},
    guildBuffDetailMap: {
      "/guild_buffs/force_combat": { isCombat: true },
      "/guild_buffs/force_skilling": { isCombat: false },
    },
  };
  const profile = {
    characterID: "ally",
    characterName: "Ally",
    profile: {
      characterSkills: [],
      wearableItemMap: {
        "/item_locations/main_hand": {
          itemLocationHrid: "/item_locations/main_hand",
          itemHrid: "/items/enchanted_bow",
          enhancementLevel: 8,
        },
      },
      equippedAbilities: [],
      abilityCombatTriggersMap: {},
      consumableCombatTriggersMap: {},
      characterHouseRoomMap: {},
      characterAchievements: {},
      guildBuffLevelMap: {
        "/guild_buffs/force_combat": 3,
        "/guild_buffs/force_skilling": 12,
      },
    },
  };

  storage.set("init_character_data", JSON.stringify(character));
  storage.set("init_client_data", JSON.stringify(client));
  storage.set("profile_export_list", JSON.stringify([profile]));
  runtime.api.setLatestBattleSnapshot(battle);
}

function exportedAlly() {
  const [players] = runtime.api.constructGroupExportObj();
  return JSON.parse(players[2]);
}

test("new battle persistence replaces the previous snapshot in the battle store", () => {
  storage.clear();
  const first = JSON.stringify({
    type: "new_battle",
    players: [{ character: { id: "first" } }],
  });
  const second = JSON.stringify({
    type: "new_battle",
    players: [{ character: { id: "second" } }],
  });

  runtime.api.handleMessage(first);
  runtime.api.handleMessage(second);

  assert.equal(storage.has("new_battle"), false);
  assert.deepEqual(runtime.api.getLatestBattleSnapshot(), JSON.parse(second));
});

test("simulator shrine levels use each exported character's own combat buffs", () => {
  storage.clear();
  setGroupFixtures(null);
  const [players] = runtime.api.constructGroupExportObj();
  assert.deepEqual(JSON.parse(players[1]).guildBuffs, {
    "/guild_buffs/force_combat": 7,
  });
  assert.deepEqual(JSON.parse(players[2]).guildBuffs, {
    "/guild_buffs/force_combat": 3,
  });
});

test("group export uses teammate food and coffee from the latest battle", () => {
  storage.clear();
  setGroupFixtures({
    type: "new_battle",
    players: [
      {
        character: { id: "ally" },
        combatConsumables: [
          { itemHrid: "/items/channeling_coffee" },
          { itemHrid: "/items/star_fruit_yogurt" },
        ],
      },
    ],
  });

  const ally = exportedAlly();

  assert.deepEqual(ally.drinks["/action_types/combat"], [
    { itemHrid: "/items/channeling_coffee" },
  ]);
  assert.deepEqual(ally.food["/action_types/combat"], [
    { itemHrid: "/items/star_fruit_yogurt" },
  ]);
});

for (const [name, battle] of [
  ["no battle snapshot", null],
  [
    "a snapshot without the teammate",
    {
      type: "new_battle",
      players: [{ character: { id: "self" }, combatConsumables: [] }],
    },
  ],
]) {
  test(`group export falls back safely with ${name}`, () => {
    storage.clear();
    setGroupFixtures(battle);

    let ally;
    assert.doesNotThrow(() => {
      ally = exportedAlly();
    });

    assert.deepEqual(ally.drinks["/action_types/combat"], [
      { itemHrid: "/items/wisdom_coffee" },
      { itemHrid: "/items/super_ranged_coffee" },
      { itemHrid: "/items/critical_coffee" },
    ]);
  });
}
