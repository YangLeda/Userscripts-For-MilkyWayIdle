import assert from "node:assert/strict";
import test from "node:test";

import { runtime } from "../src/core/runtime.js";
import "../src/core/state.js";
import "../src/core/message-state.js";
import { readCombatCharacter } from "../src/features/combat-power/character.js";

const apply = runtime.api.applyGameMessage;
const main = "/item_locations/main_hand";
const two = "/item_locations/two_hand";
const force = "/guild_buffs/force_combat";
const shrine = "/guild_shrines/force";
const affinity = "/abilities/elemental_affinity";
const strike = "/abilities/water_strike";
const aura = "/abilities/mystic_aura";
const ach = "/achievements/clear_constellation_temple";
const room = "/house_rooms/gym";
const weapons = [
  ["water", "rippling_trident_refined", main, "magic", "water"],
  ["fire", "blazing_trident_refined", main, "magic", "fire"],
  ["nature", "blooming_trident_refined", main, "magic", "nature"],
  ["sword", "regal_sword_refined", main, "slash"],
  ["mace", "chaotic_flail_refined", main, "smash"],
  ["spear", "furious_spear_refined", main, "stab"],
  ["bow", "cursed_bow_refined", two, "ranged"],
  ["crossbow", "sundering_crossbow_refined", main, "ranged"],
  ["shield", "griffin_bulwark_refined", two, "smash"],
  ["slasher", "taurus_slasher_refined", two, "slash"],
];
const itemDetailMap = {};
for (const [role, name, location, style, element] of weapons) {
  itemDetailMap["/items/" + name] = {
    equipmentDetail: {
      type: location.replace("item_locations", "equipment_types"),
      combatStats: {
        combatStyleHrids: ["/combat_styles/" + style],
        damageType: "/damage_types/" + (element ?? "physical"),
        primaryTraining:
          role === "shield" ? "/skills/defense" : "/skills/melee",
      },
    },
  };
}
const belt = {
  itemLocationHrid: "/item_locations/belt",
  itemHrid: "/items/orions_belt_refined",
  enhancementLevel: 14,
};
itemDetailMap[belt.itemHrid] = {
  equipmentDetail: { type: "/equipment_types/belt" },
};
itemDetailMap["/items/bishops_codex_refined"] = {
  equipmentDetail: { type: "/equipment_types/off_hand" },
};
const talisman = {
  id: 9,
  slotIndex: 1,
  talismanTypeHrid: "/talisman_types/combat",
  modifiers: [{ hrid: "/talisman_modifiers/attack_speed", grade: 3 }],
};
const equipped = [
  { abilityHrid: strike, slotNumber: 5, level: 92 },
  { abilityHrid: aura, slotNumber: 1, level: 75 },
  { abilityHrid: affinity, slotNumber: 2, level: 110 },
];

function profile(weapon = weapons[0]) {
  const [, name, location] = weapon;
  return {
    characterSkills: [
      "stamina",
      "intelligence",
      "attack",
      "defense",
      "melee",
      "ranged",
      "magic",
    ].map((key, i) => ({ skillHrid: "/skills/" + key, level: 125 + i })),
    wearableItemMap: {
      [location]: { itemHrid: "/items/" + name, enhancementLevel: 15 },
    },
    equippedAbilities: globalThis.structuredClone(equipped),
  };
}

function reloadOwner(fields = {}) {
  apply({
    type: "init_character_data",
    character: { id: 5 },
    characterSkills: profile().characterSkills,
    characterItems: [
      { ...profile().wearableItemMap[main], itemLocationHrid: main, count: 1 },
      belt,
    ],
    characterAbilities: globalThis.structuredClone(equipped),
    ...fields,
  });
}

test.beforeEach(() => {
  apply({
    type: "init_client_data",
    itemDetailMap,
    abilityDetailMap: {
      [affinity]: {},
      [strike]: {},
      [aura]: { isSpecialAbility: true },
    },
    guildBuffDetailMap: {
      [force]: { isCombat: true, shrineHrid: shrine },
      "/guild_buffs/force_skilling": { isCombat: false },
    },
  });
  reloadOwner({
    characterAbilities: [
      ...globalThis.structuredClone(equipped),
      { abilityHrid: "/abilities/unused", slotNumber: 0, level: 200 },
    ],
    combatUnit: { combatAbilities: [] },
    characterTalismans: [
      globalThis.structuredClone(talisman),
      { id: 8, slotIndex: 0 },
    ],
    characterHouseRoomMap: { [room]: { houseRoomHrid: room, level: 6 } },
    characterAchievements: [{ achievementHrid: ach, isCompleted: false }],
    guildBuildingLevelMap: { [shrine]: 5 },
    characterGuildBuffMap: { [force]: { level: 12 } },
  });
});

test("ten roles use weapon stats, hand type and primary training, preserving refinement", () => {
  for (const weapon of weapons) {
    const { role, config } = readCombatCharacter(profile(weapon));
    assert.equal(role, weapon[0]);
    assert.deepEqual(config.equipment.weapon, {
      itemHrid: "/items/" + weapon[1],
      enhancementLevel: 15,
    });
  }
});

test("a shared profile keeps slot holes, special and public bonuses without leaking owner data", () => {
  const input = profile();
  input.wearableItemMap[belt.itemLocationHrid] = { currentItem: belt };
  input.wearableItemMap["/item_locations/foraging_tool"] = {
    itemHrid: "/items/brush",
  };
  input.slottedTalismans = [globalThis.structuredClone(talisman)];
  input.guildBuffLevelMap = { [force]: 9, "/guild_buffs/force_skilling": 13 };
  input.characterAchievements = [{ achievementHrid: ach, isCompleted: true }];
  input.characterHouseRoomMap = { [room]: { level: 4 } };
  input.abilityCombatTriggersMap = { [strike]: [{ value: 10 }] };
  const original = globalThis.structuredClone(input);
  const { config } = readCombatCharacter(input);
  assert.deepEqual(config.levels, {
    stamina: 125,
    intelligence: 126,
    attack: 127,
    defense: 128,
    melee: 129,
    ranged: 130,
    magic: 131,
  });
  assert.deepEqual(
    config.abilities.map((a) => a.abilityHrid),
    [aura, affinity, "", "", strike],
  );
  assert.equal(config.abilities[4].level, 92);
  assert.deepEqual(config.triggerMap, {});
  assert.deepEqual(config.guildBuffs, { [force]: 9 });
  assert.deepEqual(config.houseRooms, { [room]: 4 });
  assert.deepEqual(config.achievements, { [ach]: true });
  assert.deepEqual(config.equipment.belt, {
    itemHrid: belt.itemHrid,
    enhancementLevel: 14,
  });
  assert.equal(Object.keys(config.equipment).length, 2);
  assert.deepEqual(config.characterTalismans[0].modifiers, talisman.modifiers);
  config.characterTalismans[0].modifiers[0].grade = 5;
  assert.deepEqual(input, original);
  const blank = readCombatCharacter({
    ...profile(),
    equippedAbilities: [],
  }).config;
  assert.deepEqual(blank.houseRooms, {});
  assert.deepEqual(blank.guildBuffs, {});
  assert.deepEqual(blank.characterTalismans, []);
  assert.equal(blank.abilities.filter((a) => a.abilityHrid).length, 0);
});

test("self scores follow live skill, shrine, achievement, equipment, and talisman changes", () => {
  const start = readCombatCharacter().config;
  assert.deepEqual(start.guildBuffs, { [force]: 5 });
  assert.deepEqual(start.achievements, {});
  assert.deepEqual(start.houseRooms, { [room]: 6 });
  assert.deepEqual(
    start.abilities.map((a) => a.abilityHrid),
    [aura, affinity, "", "", strike],
  );
  assert.equal(start.characterTalismans.length, 1);
  apply({ type: "guild_updated", guild: { name: "Test guild" } });
  apply({ type: "guild_buffs_updated" });
  assert.deepEqual(readCombatCharacter().config.guildBuffs, { [force]: 5 });
  apply({ type: "guild_updated", guildBuildingLevelMap: { [shrine]: 7 } });
  assert.deepEqual(readCombatCharacter().config.guildBuffs, { [force]: 7 });
  apply({
    type: "guild_buffs_updated",
    characterGuildBuffMap: { [force]: { level: 3 } },
  });
  apply({
    type: "achievements_updated",
    achievements: [{ achievementHrid: ach, isCompleted: true }],
  });
  apply({
    type: "house_rooms_updated",
    characterHouseRoomMap: { [room]: { level: 8 } },
  });
  apply({
    type: "talismans_updated",
    deletedTalismanIds: [9],
    endCharacterTalismans: [{ ...talisman, id: 11, slotIndex: 2 }],
  });
  apply({
    type: "skills_updated",
    endCharacterSkills: [{ skillHrid: "/skills/magic", level: 132 }],
  });
  apply({
    type: "abilities_updated",
    endCharacterAbilities: [
      { abilityHrid: strike, level: 93, slotNumber: 3 },
      { abilityHrid: affinity, slotNumber: 0 },
    ],
  });
  const end = readCombatCharacter().config;
  assert.deepEqual(end.guildBuffs, { [force]: 3 });
  assert.deepEqual(end.achievements, { [ach]: true });
  assert.deepEqual(end.houseRooms, { [room]: 8 });
  assert.equal(end.levels.magic, 132);
  assert.deepEqual(
    end.characterTalismans.map((x) => x.slotIndex),
    [2],
  );
  assert.deepEqual(
    end.abilities.map((a) => a.abilityHrid),
    [aura, "", strike, "", ""],
  );
  assert.equal(end.abilities[2].level, 93);
  apply({
    type: "items_updated",
    endCharacterItems: [
      { ...profile().wearableItemMap[main], itemLocationHrid: main, count: 0 },
    ],
  });
  assert.deepEqual(readCombatCharacter(), { error: "weapon" });
});

test("combat snapshots without explicit slots only include equipped skills, default triggers and current levels", () => {
  const other = profile(weapons[9]);
  apply({
    type: "init_character_data",
    character: { id: 44 },
    characterItems: [{ ...other.wearableItemMap[two], itemLocationHrid: two }],
    characterSkills: other.characterSkills,
    characterAbilities: [
      { abilityHrid: affinity, level: 99 },
      { abilityHrid: strike, level: 10 },
    ],
    combatUnit: {
      combatAbilities: [
        { abilityHrid: strike, level: 4 },
        { abilityHrid: aura, level: 50 },
      ],
    },
  });
  const { role, config } = readCombatCharacter();
  assert.equal(role, "slasher");
  assert.deepEqual(
    config.abilities.map((a) => a.abilityHrid),
    [aura, strike, "", "", ""],
  );
  assert.equal(config.abilities[1].level, 10);
  assert.deepEqual(config.characterTalismans, []);
  assert.deepEqual(config.guildBuffs, {});
  assert.deepEqual(config.houseRooms, {});
  assert.deepEqual(config.achievements, {});
});

test("hidden, incomplete and inconsistent equipment or abilities are not scored", () => {
  const invalid = [
    [{ hideWearableItems: true }, "hidden"],
    [{ wearableItemMap: null }, "hidden"],
    [{ wearableItemMap: {} }, "weapon"],
    [{ characterSkills: profile().characterSkills.slice(1) }, "missing"],
    [{ equippedAbilities: undefined }, "missing"],
    [{ equippedAbilities: [equipped[1], equipped[1]] }, "unsupported"],
    [{ equippedAbilities: [{ ...equipped[0], slotNumber: 1 }] }, "unsupported"],
    [
      { wearableItemMap: { [main]: { itemHrid: "/items/new" } } },
      "unsupported",
    ],
    [
      {
        wearableItemMap: {
          ...profile(weapons[9]).wearableItemMap,
          "/item_locations/off_hand": {
            itemHrid: "/items/bishops_codex_refined",
          },
        },
      },
      "unsupported",
    ],
    [{ slottedTalismans: [talisman, talisman] }, "unsupported"],
  ];
  for (const [change, error] of invalid)
    assert.deepEqual(readCombatCharacter({ ...profile(), ...change }), {
      error,
    });
});

test("a late removal for the previous weapon does not erase the new one", () => {
  const old = profile().wearableItemMap[main];
  const next = profile(weapons[1]).wearableItemMap[main];
  apply({
    type: "items_updated",
    endCharacterItems: [
      { ...next, itemLocationHrid: main, count: 1 },
      { ...old, itemLocationHrid: main, count: 0 },
    ],
  });
  assert.equal(readCombatCharacter().role, "fire");
});

test("the same weapon swapped to another enhancement retains its new level", () => {
  const old = { ...profile().wearableItemMap[main], itemLocationHrid: main };
  apply({
    type: "items_updated",
    endCharacterItems: [
      { ...old, enhancementLevel: 18, count: 1 },
      { ...old, count: 0 },
    ],
  });
  const { config } = readCombatCharacter();
  assert.equal(config.equipment.weapon.enhancementLevel, 18);
  const wrapped = {
    ...profile(),
    wearableItemMap: {
      [main]: {
        currentItem: { itemHrid: old.itemHrid },
        enhancementLevel: 18,
      },
    },
  };
  assert.deepEqual(
    readCombatCharacter(wrapped).config.equipment.weapon,
    config.equipment.weapon,
  );
  apply({
    type: "items_updated",
    endCharacterItems: [
      { itemHrid: old.itemHrid, itemLocationHrid: main, count: 0 },
    ],
  });
  assert.deepEqual(readCombatCharacter(), { error: "weapon" });
});

test("profiles distinguish effective bonuses, purchased shrine caps and explicit guild absence", () => {
  const input = {
    ...profile(),
    characterGuildBuffMap: [{ hrid: force, level: 8 }],
    guildBuildingLevelMap: { [shrine]: { level: 6 } },
  };
  const bonuses = (change = {}) =>
    readCombatCharacter({ ...input, ...change }).config.guildBuffs;
  assert.deepEqual(bonuses(), { [force]: 6 });
  assert.deepEqual(bonuses({ guildBuildingLevelMap: null }), {});
  assert.deepEqual(bonuses({ characterGuildBuffMap: null }), {});
  const shared = { sharableCharacter: { guildBuffLevelMap: { [force]: 4 } } };
  assert.deepEqual(bonuses(shared), { [force]: 4 });
  assert.deepEqual(bonuses({ ...shared, guildId: null }), {});
  assert.deepEqual(
    bonuses({ guildId: 0, guildBuffLevelMap: { [force]: 5 } }),
    {},
  );
  assert.deepEqual(bonuses({ ...shared, guildBuffLevelMap: {} }), {});
});

test("combat ignores valuation cache entries for guildmates and previous sessions", () => {
  const bonuses = () => readCombatCharacter().config.guildBuffs;
  reloadOwner({
    guild: { id: 701, characterGuildBuffLevelMap: { [force]: 6 } },
  });
  assert.deepEqual(bonuses(), { [force]: 6 });
  apply({ type: "guild_updated", guildBuildingLevelMap: { [shrine]: 10 } });
  assert.deepEqual(bonuses(), { [force]: 6 });
  apply({ type: "guild_buffs_updated", guildBuffLevelMap: { [force]: 7 } });
  assert.deepEqual(bonuses(), { [force]: 7 });
  apply({ type: "guild_buffs_updated", guildBuffLevelMap: null });
  assert.deepEqual(bonuses(), {});
  const guildCharacters = [{ guildBuffLevelMap: { [force]: 15 } }];
  reloadOwner({ guildCharacters });
  assert.equal(runtime.state.guildBuffLevels[force], 15);
  assert.deepEqual(bonuses(), {});
  reloadOwner({ characterGuildBuffLevelMap: { [force]: { currentLevel: 9 } } });
  assert.deepEqual(bonuses(), { [force]: 9 });
  reloadOwner();
  assert.deepEqual(bonuses(), {});
});

test("guild leave and transfer invalidate both purchases and building levels", () => {
  const bonuses = () => readCombatCharacter().config.guildBuffs;
  const purchase = { characterGuildBuffMap: { [force]: { level: 12 } } };
  const building = { guildBuildingLevelMap: { [shrine]: 4 } };
  apply({ type: "guild_updated", guild: null, ...purchase, ...building });
  assert.deepEqual(bonuses(), {});
  apply({ type: "guild_buffs_updated", guildBuffLevelMap: { [force]: 20 } });
  assert.deepEqual(bonuses(), {});
  apply({ type: "guild_updated", guild: { id: 701 }, ...building });
  assert.deepEqual(bonuses(), {});
  apply({ type: "guild_buffs_updated", ...purchase });
  assert.deepEqual(bonuses(), { [force]: 4 });
  apply({ type: "guild_updated", guild: { id: 702 }, ...purchase });
  assert.deepEqual(bonuses(), {});
  apply({ type: "guild_updated", guildBuildingLevelMap: { [shrine]: 15 } });
  assert.deepEqual(bonuses(), { [force]: 12 });
  reloadOwner({
    character: { id: 5, guildId: null },
    ...purchase,
    ...building,
  });
  assert.deepEqual(bonuses(), {});
});

test("room and achievement records accept simulator maps and incremental completion flags", () => {
  const second = "/achievements/second";
  const config = readCombatCharacter({
    ...profile(),
    houseRooms: [{ roomHrid: room, level: 4 }],
    achievements: [
      { hrid: ach, completed: true },
      { hrid: second, completed: false },
    ],
  }).config;
  assert.deepEqual(config.houseRooms, { [room]: 4 });
  assert.deepEqual(config.achievements, { [ach]: true });
  apply({ type: "achievements_updated", achievements: { [ach]: true } });
  apply({
    type: "achievements_updated",
    characterAchievements: [{ hrid: second, completed: true }],
  });
  assert.deepEqual(readCombatCharacter().config.achievements, {
    [ach]: true,
    [second]: true,
  });
  apply({ type: "achievements_updated", achievements: { [ach]: false } });
  assert.deepEqual(readCombatCharacter().config.achievements, {
    [second]: true,
  });
});

test("talisman snapshots and deltas do not reuse a stale aggregate or drop an unchanged one", () => {
  const aggregate = { attackSpeed: 0.1 };
  const current = () => readCombatCharacter().config;
  assert.equal(current().characterTalismans.length, 1);
  apply({ type: "talismans_updated", talismanCombatStats: aggregate });
  apply({ type: "talismans_updated" });
  assert.deepEqual(current().talismanCombatStats, aggregate);
  apply({
    type: "talismans_updated",
    talismanCombatStats: { attackSpeed: 0.2 },
  });
  assert.deepEqual(current().talismanCombatStats, { attackSpeed: 0.2 });
  apply({
    type: "talismans_updated",
    slottedTalismans: [talisman],
    talismanCombatStats: aggregate,
  });
  assert.equal(current().talismanCombatStats, undefined);
  assert.equal(current().characterTalismans.length, 1);
  apply({ type: "talismans_updated", deletedTalismanIds: [talisman.id] });
  assert.equal(current().talismanCombatStats, undefined);
  assert.deepEqual(current().characterTalismans, []);
});

test("talisman data is supplied once, and duplicate modifier lines are rejected", () => {
  const legacy = { attackSpeed: 0.04 };
  const input = { ...profile(), talismanCombatStats: legacy };
  const { config } = readCombatCharacter(input);
  assert.deepEqual(config.talismanCombatStats, legacy);
  assert.equal(config.characterTalismans, undefined);
  const raw = readCombatCharacter({
    ...input,
    slottedTalismans: [talisman],
  }).config;
  assert.equal(raw.talismanCombatStats, undefined);
  assert.equal(raw.characterTalismans.length, 1);
  const bad = {
    ...talisman,
    modifiers: [...talisman.modifiers, ...talisman.modifiers],
  };
  assert.deepEqual(readCombatCharacter({ ...input, slottedTalismans: [bad] }), {
    error: "unsupported",
  });
});
