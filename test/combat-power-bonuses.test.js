import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { gunzipSync } from "node:zlib";

import { compileCombatPlayer } from "../src/features/combat-power/player.js";
import { openSimulator } from "../src/features/combat-power/simulation.js";
import { getCombatSnapshot } from "../src/features/combat-power/snapshot.js";

const { engine, scenarios } = await getCombatSnapshot();
const data = JSON.parse(gunzipSync(Buffer.from(scenarios, "base64")));
const piece = (name, enhancementLevel = 0) => ({
  itemHrid: "/items/" + name,
  enhancementLevel,
});
const weapon = piece("rippling_trident_refined", 15);
const levels = {
  stamina: 150,
  intelligence: 150,
  attack: 150,
  defense: 150,
  melee: 125,
  ranged: 125,
  magic: 170,
};
const base = { levels, equipment: { weapon }, abilities: [] };
const player = (extra, role = 0) =>
  compileCombatPlayer({ ...base, ...extra }, role, data);
const close = (a, b, label) =>
  assert.ok(
    Math.abs(a - b) < 1e-10,
    (label ?? "") + " expected " + b + ", got " + a,
  );

test("combat equipment uses each item's enhancement coefficients and excludes task badges", () => {
  // Probe each slot on its own so that a lost stat cannot be masked by another item.
  const bare = player().equipStats;
  const multipliers = [
    0, 1, 2.1, 3.3, 4.6, 6, 7.5, 9.1, 10.8, 12.6, 14.5, 16.7, 19.2, 22, 25.1,
    28.5, 32.2, 36.2, 40.5, 45.1, 50,
  ];
  for (const [itemHrid, { type, base, bonus }] of Object.entries(data.items)) {
    if (type.endsWith("_tool")) continue;
    const name = type.split("/").at(-1);
    const slot = ["main_hand", "two_hand"].includes(name) ? "weapon" : name;
    for (const [enhancementLevel, multiplier] of multipliers.entries()) {
      const equipment = { weapon, [slot]: { itemHrid, enhancementLevel } };
      const actual = player({ equipment });
      if (slot === "trinket") {
        assert.deepEqual(actual.equipStats, bare);
        assert.equal(actual.taskDamageEnabled, false);
        continue;
      }
      if (slot === "weapon") {
        assert.equal(actual.combatStyleHrid, base.combatStyleHrids[0]);
        assert.equal(actual.damageType, base.damageType);
        assert.equal(actual.attackInterval, base.attackInterval);
        assert.equal(actual.bulwark, itemHrid.includes("bulwark"));
      }
      if (slot === "charm")
        assert.equal(actual.focusTraining, base.focusTraining ?? "");
      for (const [key, value] of Object.entries(base)) {
        if (
          typeof value !== "number" ||
          [
            "attackInterval",
            "talismanPower",
            "talismanSlots",
            "foodSlots",
            "drinkSlots",
          ].includes(key)
        )
          continue;
        const initial = slot === "weapon" ? 0 : bare[key];
        close(
          actual.equipStats[key] - initial,
          value + (bonus[key] ?? 0) * multiplier,
          itemHrid + " " + key,
        );
      }
    }
  }
  const slash = (name) =>
    player({ equipment: { weapon: piece(name, 14) } }).equipStats;
  close(slash("taurus_slasher").slashDamage, 3.004);
  close(slash("taurus_slasher_refined").slashDamage, 3.24432);
  close(slash("taurus_slasher_refined").finisher, 0.32);
  close(
    player({ equipment: { weapon, neck: piece("philosophers_necklace", 14) } })
      .equipStats.attackSpeed,
    0.1053,
  );
});

const stone = (slotIndex, hrid, grade) => ({
  slotIndex,
  talismanTypeHrid: "/talisman_types/combat",
  modifiers: [{ hrid, grade }],
});
const belt = piece("orions_belt_refined", 14);
test("all combat rune grades respect belt power, slot count, stacking and attack speed separation", () => {
  const original = player().equipStats;
  const power = 1.324432;
  for (const [hrid, { keys, values, special }] of Object.entries(
    data.modifiers,
  )) {
    for (const [i, value] of values.entries()) {
      const { equipStats } = player({
        equipment: { weapon, belt },
        characterTalismans: [
          stone(1, hrid, i + 1),
          stone(3, hrid, 1),
          stone(4, hrid, 6),
        ],
      });
      const expected = { ...original };
      for (const name of keys) {
        const key =
          name === "AttackSpeed"
            ? "talismanAttackSpeed"
            : name[0].toLowerCase() + name.slice(1);
        expected[key] +=
          (special ? Math.max(value, values[0]) : value + values[0]) * power;
      }
      for (const [k, v] of Object.entries(expected))
        close(equipStats[k], v, hrid + " " + k);
    }
  }
  const characterTalismans = [stone(1, "/talisman_modifiers/attack_speed", 6)];
  assert.deepEqual(player({ characterTalismans }).equipStats, original);
  const stats = player({
    equipment: { weapon, belt },
    talismanCombatStats: { attackSpeed: 0.04 },
  }).equipStats;
  assert.equal(stats.talismanAttackSpeed, 0.04);
  assert.equal(stats.attackSpeed, original.attackSpeed);
  for (const invalid of [
    { talismanCombatStats: { attackSpeed: 0.04 }, characterTalismans },
    { talismanCombatStats: { talismanAttackSpeed: 0.04 } },
    { talismanCombatStats: { typo: 1 } },
    { talismanCombatStats: { armor: NaN } },
    { characterTalismans: [stone(1, "/talisman_modifiers/armor", 7)] },
  ])
    assert.throws(
      () => player({ equipment: { weapon, belt }, ...invalid }),
      /unsupported/,
    );
});

test("houses, guild shrines and completed achievement tiers stack once per buff type", () => {
  const all = (obj, n) =>
    Object.fromEntries(Object.keys(obj).map((id) => [id, n]));
  const houseRooms = all(data.houses, 8),
    guildBuffs = all(data.guilds, 5);
  const achievements = Object.fromEntries(
    data.tiers.flatMap((t) => t.needs).map((id) => [id, true]),
  );
  const buffs = player({ houseRooms, guildBuffs, achievements }).permanentBuffs;
  const byType = Object.fromEntries(
    buffs.map((b) => [b.typeHrid.split("/").at(-1), b]),
  );
  assert.equal(buffs.length, Object.keys(byType).length);
  for (const key of Object.keys(levels))
    assert.equal(byType[key + "_level"].flatBoost, 8);
  close(byType.hp_regen.flatBoost, 0.0024);
  close(byType.mp_regen.flatBoost, 0.0024);
  close(byType.attack_speed.ratioBoost, 0.06);
  close(byType.cast_speed.flatBoost, 0.06);
  close(byType.damage.ratioBoost, 0.035);
  close(byType.max_hitpoints.ratioBoost, 0.05);
  close(byType.max_manapoints.ratioBoost, 0.05);
  close(byType.wisdom.flatBoost, 0.458);
  close(byType.rare_find.flatBoost, 0.367);
  close(byType.combat_drop_quantity.flatBoost, 0.295);
  assert.deepEqual(
    player({ guildBuffs: all(data.guilds, 99) }),
    player({ guildBuffs: all(data.guilds, 20) }),
  );
  for (const { needs, buff } of data.tiers) {
    const unlocked = player({ achievements }).permanentBuffs;
    assert.ok(unlocked.some((b) => b.uniqueHrid === buff.uniqueHrid));
    for (const id of needs) {
      const partial = player({
        achievements: { ...achievements, [id]: false },
      });
      assert.ok(
        !partial.permanentBuffs.some((b) => b.uniqueHrid === buff.uniqueHrid),
        id,
      );
    }
  }
});

test("ability gates use base intelligence, and unlocked skills retain their levels and default triggers", () => {
  const abilities = [
    "mystic_aura",
    "elemental_affinity",
    "frost_surge",
    "smoke_burst",
    "water_strike",
  ].map((name, i) => ({ abilityHrid: "/abilities/" + name, level: 90 + i }));
  for (const [intelligence, n] of [
    [1, 2],
    [19, 2],
    [20, 3],
    [49, 3],
    [50, 4],
    [89, 4],
    [90, 5],
  ]) {
    const result = player({
      levels: { ...levels, intelligence },
      houseRooms: { "/house_rooms/library": 8 },
      abilities,
    });
    assert.deepEqual(result.levels, [
      150,
      intelligence,
      150,
      125,
      150,
      125,
      170,
    ]);
    assert.deepEqual(
      result.abilities,
      abilities.map(({ abilityHrid, level }, i) =>
        i < n
          ? {
              hrid: abilityHrid,
              level,
              triggers:
                data.gameData.abilities[abilityHrid].defaultCombatTriggers,
            }
          : null,
      ),
    );
  }
});

test("each role uses its own supplies, limited independently by food and drink slots", () => {
  for (const [role, ally] of data.allies.entries()) {
    for (const [pouch, foods, drinks] of [
      [undefined, 1, 1],
      [piece("small_pouch"), 2, 1],
      [piece("medium_pouch"), 2, 2],
      [piece("large_pouch"), 3, 2],
      [piece("giant_pouch"), 3, 3],
      [piece("guzzling_pouch"), 3, 3],
      [piece("gluttonous_pouch"), 3, 3],
    ]) {
      const result = player({ equipment: { weapon, pouch } }, role);
      assert.equal(result.foodSlots, foods);
      assert.equal(result.drinkSlots, drinks);
      assert.deepEqual(
        result.food,
        ally.food.map((x, i) => (i < foods ? x : null)),
      );
      assert.deepEqual(
        result.drinks,
        ally.drinks.map((x, i) => (i < drinks ? x : null)),
      );
    }
  }
});

test("the embedded engine applies room levels before the spirit shrine and keeps XP out of combat", async () => {
  const config = {
    ...base,
    abilities: [null, { abilityHrid: "/abilities/quick_aid", level: 100 }],
  };
  const run = await openSimulator(
    engine,
    scenarios,
    compileCombatPlayer,
    0,
    config,
  );
  const sample = (extra) =>
    run({
      modes: ["defense", "heal"],
      maps: [0],
      count: 2,
      player: player({ ...config, ...extra }),
    });
  const hp = (row) => row.defense[0].hp / row.defense[0].episodes;
  const original = sample({});
  assert.equal(hp(original), 1600);
  const houseRooms = { "/house_rooms/dining_room": 8 };
  assert.equal(hp(sample({ houseRooms })), 1680);
  assert.equal(
    hp(sample({ houseRooms, guildBuffs: { "/guild_buffs/spirit_combat": 5 } })),
    1764,
  );
  assert.deepEqual(
    sample({
      equipment: { weapon, charm: piece("grandmaster_magic_charm", 20), belt },
    }),
    original,
  );
  const boosted = sample({
    equipment: { weapon, belt },
    characterTalismans: [stone(1, "/talisman_modifiers/healing_amplify", 6)],
  });
  assert.ok(boosted.heal.healing > original.heal.healing);
});
