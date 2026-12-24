import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { templateBuild } from "../scripts/generate-combat-templates.mjs";
import { references } from "../src/features/combat-power/reference.js";
import { combatTemplates } from "../src/features/combat-power/templates.js";

const folder = "../src/features/combat-power/";
const bytes = await readFile(
  new URL(folder + "snapshot.json", import.meta.url),
);
test("ten comparison rows use the installed combat snapshot and are independent of the scoring references", async () => {
  const content = await readFile(
    new URL(folder + "templates.js", import.meta.url),
    "utf8",
  );
  assert.ok(content.includes(createHash("sha256").update(bytes).digest("hex")));
  assert.equal(Object.keys(combatTemplates).length, 10);
  assert.deepEqual(Object.keys(combatTemplates), Object.keys(references));
  for (const row of Object.values(combatTemplates)) {
    assert.equal(row.length, 5);
    assert.ok(row.every((n) => Number.isFinite(n) && n >= 0));
  }
});

test("one top-tier loadout keeps original skills in order, including the aura, at level 100", () => {
  const skills = [
    "fierce_aura",
    "frenzy",
    "berserk",
    "precision",
    "fracturing_impact",
  ];
  const original = {
    levels: { melee: 170 },
    equipment: { weapon: { enhancementLevel: 15 }, belt: {} },
    houseRooms: { gym: 8 },
    achievements: { sample: true },
    guildBuffs: { force: 5 },
    characterTalismans: [{}],
    talismanCombatStats: { attackSpeed: 0.1 },
    abilities: skills.map((name, i) => ({
      abilityHrid: "/abilities/" + name,
      level: 70 + i,
    })),
  };
  const saved = globalThis.structuredClone(original);
  const build = templateBuild(original);
  for (const field of ["levels", "houseRooms", "achievements", "guildBuffs"])
    assert.deepEqual(build[field], original[field]);
  assert.deepEqual(build.equipment.weapon, original.equipment.weapon);
  assert.deepEqual(build.equipment.belt, {
    itemHrid: "/items/orions_belt_refined",
    enhancementLevel: 14,
  });
  assert.deepEqual(build.characterTalismans, []);
  assert.equal(build.talismanCombatStats, undefined);
  assert.deepEqual(
    build.abilities,
    original.abilities.map((a) => ({ ...a, level: 100 })),
  );
  assert.deepEqual(original, saved);
  const swapped = globalThis.structuredClone(original);
  [swapped.abilities[1], swapped.abilities[3]] = [
    swapped.abilities[3],
    swapped.abilities[1],
  ];
  assert.deepEqual(
    templateBuild(swapped).abilities,
    swapped.abilities.map((a) => ({ ...a, level: 100 })),
  );
});

test("missing and duplicate comparison skills fail instead of substituting a scoring rotation", () => {
  const abilities = references.mace.skills.map((abilityHrid) => ({
    abilityHrid,
  }));
  assert.throws(() => templateBuild({ abilities }), /four ordinary slots/);
  assert.throws(
    () => templateBuild({ abilities: [null, ...abilities] }),
    /Missing top-tier skill/,
  );
  assert.throws(
    () => templateBuild({ abilities: [abilities[0], ...abilities] }),
    /Duplicate top-tier skill/,
  );
});

test("a pure damage mace has zero comparison healing but its maximum healing reference is retained", () => {
  assert.equal(combatTemplates.mace[2], 0);
  assert.equal(references.mace.healing, 55.29228515625);
  assert.ok(combatTemplates.nature[2] > 0);
  assert.ok(combatTemplates.sword[2] > 0);
});

test("fire uses a single offensive comparison loadout and retains its healing reference", () => {
  const original = {
    name: "fire",
    abilities: [
      "mystic_aura",
      "quick_aid",
      "firestorm",
      "flame_blast",
      "fireball",
    ].map((id) => ({
      abilityHrid: "/abilities/" + id,
      level: 70,
    })),
  };
  const saved = globalThis.structuredClone(original);
  assert.deepEqual(
    templateBuild(original).abilities,
    [
      "mystic_aura",
      "elemental_affinity",
      "flame_blast",
      "firestorm",
      "fireball",
    ].map((id) => ({
      abilityHrid: "/abilities/" + id,
      level: 100,
    })),
  );
  assert.deepEqual(original, saved);
  assert.equal(combatTemplates.fire[2], 0);
  assert.ok(references.fire.healing > 0);
});
