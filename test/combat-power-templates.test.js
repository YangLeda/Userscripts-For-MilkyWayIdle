import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { gunzipSync } from "node:zlib";

import { templateBuilds } from "../scripts/generate-combat-templates.mjs";
import { references } from "../src/features/combat-power/reference.js";
import { combatTemplates } from "../src/features/combat-power/templates.js";

const folder = "../src/features/combat-power/";
const bytes = await readFile(
  new URL(folder + "snapshot.json", import.meta.url),
);
const { anchors } = JSON.parse(
  gunzipSync(Buffer.from(JSON.parse(bytes).scenarios, "base64")),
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

test("comparison builds preserve the top tier, empty all rune slots and use the three correct level 100 rotations", () => {
  const original = {
    levels: { melee: 170 },
    equipment: { weapon: { enhancementLevel: 15 }, belt: {} },
    houseRooms: { gym: 8 },
    achievements: { sample: true },
    guildBuffs: { force: 5 },
    characterTalismans: [{}],
    talismanCombatStats: { attackSpeed: 0.1 },
  };
  const saved = globalThis.structuredClone(original);
  for (const [index, role] of Object.keys(references).entries()) {
    const ref = references[role],
      anchor = anchors[index];
    const builds = templateBuilds(original, ref, anchor);
    for (const build of Object.values(builds)) {
      for (const field of [
        "levels",
        "houseRooms",
        "achievements",
        "guildBuffs",
      ])
        assert.deepEqual(build[field], original[field]);
      assert.deepEqual(build.equipment.weapon, original.equipment.weapon);
      assert.deepEqual(build.equipment.belt, {
        itemHrid: "/items/orions_belt_refined",
        enhancementLevel: 14,
      });
      assert.deepEqual(build.characterTalismans, []);
      assert.equal(build.talismanCombatStats, undefined);
      assert.ok(build.abilities.every((a) => a === null || a.level === 100));
    }
    const skills = (build) =>
      build.abilities.map((a) => a?.abilityHrid ?? null);
    assert.deepEqual(skills(builds.attack), [null, ...ref.skills]);
    assert.deepEqual(skills(builds.defense), anchor.defense);
    assert.deepEqual(skills(builds.healing), anchor.healing);
    if (role === "shield")
      assert.ok(
        skills(builds.defense).includes("/abilities/fracturing_impact"),
      );
  }
  assert.deepEqual(original, saved);
});
