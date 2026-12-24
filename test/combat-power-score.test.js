import assert from "node:assert/strict";
import test from "node:test";

import { readFile } from "node:fs/promises";
import {
  getCombatSnapshot,
  readCombatResource,
} from "../src/features/combat-power/snapshot.js";
import { compileCombatPlayer } from "../src/features/combat-power/player.js";
import { references } from "../src/features/combat-power/reference.js";

import { scoreCombatPower } from "../src/features/combat-power/score.js";
import { openSimulator } from "../src/features/combat-power/simulation.js";

const { engine, scenarios } = await getCombatSnapshot();

function referenceStats(role = "water") {
  const ref = references[role];
  return {
    attack: ref.attack.map((dps) => ({ damage: dps * 2, seconds: 2 })),
    defense: ref.defense.map((capacity) => ({
      hp: capacity / 2,
      heal: capacity / 2,
      episodes: 2,
      raw: 20,
      taken: 10,
    })),
    heal: { healing: ref.healing * 4, seconds: 4 },
    assistAttack: { damage0: 100, seconds0: 10, damage1: 250, seconds1: 20 },
    assistDefense: { taken0: 800, taken1: 700 },
  };
}

test("all ten references score 100 on each personal axis, with assists measured directly", () => {
  assert.equal(Object.keys(references).length, 10);
  for (const role of Object.keys(references)) {
    const score = scoreCombatPower(role, referenceStats(role));
    assert.deepEqual(score.values, [100, 100, 100, 25, 12.5], role);
    assert.equal(score.partial, false);
  }
});

test("attack takes a single square root after weighting four planets and the temple", () => {
  const stats = referenceStats();
  // Zero on the first planet and the temple gives 3/8 of benchmark DPS.
  stats.attack[0].damage = stats.attack[4].damage = 0;
  stats.attack[0].timeouts = 1;
  stats.defense[4].heal = 0;
  const result = scoreCombatPower("water", stats);
  assert.equal(result.values[0], 100 * Math.sqrt(3 / 8));
  assert.equal(result.values[1], 75);
  assert.equal(result.partial, true);
  assert.deepEqual(result.partialMaps, [0]);
});

test("unfinished samples affect the attack label only when their DPS was used", () => {
  const stats = referenceStats();
  const baseline = scoreCombatPower("water", stats);
  stats.attack[3].timeouts = 2;
  stats.attack[4].timeouts = 1;
  stats.attack[4].damage /= 2;
  const partial = scoreCombatPower("water", stats);
  assert.equal(partial.partial, true);
  assert.deepEqual(partial.partialMaps, [3, 4]);
  assert.equal(partial.values[0], 100 * Math.sqrt(0.75));
  assert.deepEqual(partial.values.slice(1), baseline.values.slice(1));
  stats.benchmarks = { attack: true };
  const anchored = scoreCombatPower("water", stats);
  assert.equal(anchored.partial, false);
  assert.deepEqual(anchored.partialMaps, []);
  assert.deepEqual(anchored.values, baseline.values);
  assert.deepEqual(anchored.dps, references.water.attack);
});

test("only displayed negative assists are floored, and personal axes can exceed 100", () => {
  const stats = referenceStats();
  for (const row of stats.attack) row.damage *= 4;
  for (const row of stats.defense) row.raw *= 2;
  stats.heal.healing *= 2;
  stats.assistAttack.damage1 = 150;
  stats.assistDefense.taken1 = 900;
  const result = scoreCombatPower("water", stats);
  assert.deepEqual(result.raw, [200, 200, 200, -25, -12.5]);
  assert.deepEqual(result.values, [200, 200, 200, 0, 0]);
});

test("missing denominators and incomplete map samples cannot yield a score", () => {
  for (const invalidate of [
    (s) => s.attack.pop(),
    (s) => delete s.attack[4].seconds,
    (s) => (s.defense[0].episodes = 0),
    (s) => (s.defense[1].taken = 0),
    (s) => (s.heal.seconds = 0),
    (s) => (s.assistAttack.seconds1 = 0),
    (s) => (s.assistAttack.damage0 = 0),
    (s) => (s.assistDefense.taken0 = 0),
  ]) {
    const stats = referenceStats();
    invalidate(stats);
    assert.throws(() => scoreCombatPower("water", stats), /missing/);
  }
});

test("embedded combat engine repeats a fixed planet sample and disables the equipped aura for attack", async () => {
  const config = {
    levels: {
      stamina: 200,
      intelligence: 200,
      attack: 200,
      defense: 200,
      melee: 200,
      ranged: 200,
      magic: 200,
    },
    equipment: {
      weapon: {
        itemHrid: "/items/rippling_trident_refined",
        enhancementLevel: 20,
      },
    },
    abilities: ["/abilities/mystic_aura", ...references.water.skills].map(
      (abilityHrid) => ({ abilityHrid, level: 200 }),
    ),
  };
  let player;
  const run = await openSimulator(
    engine,
    scenarios,
    (...args) => {
      player = compileCombatPlayer(...args);
      return player;
    },
    0,
    config,
    references.water,
  );
  assert.equal(player.abilities[0].hrid, "/abilities/mystic_aura");
  // The engine derives both random streams from the batch index and map.
  const sample = { modes: ["attack"], maps: [0], start: 7, count: 1 };
  const withAura = run(sample).attack;
  assert.ok(withAura[0].damage > 0 && withAura[0].seconds > 0);
  assert.equal(withAura[0].timeouts, 0);
  assert.equal(withAura[0].incomplete, undefined);
  const short = run({ ...sample, attackLimit: 1 }).attack[0];
  assert.equal(short.timeouts, 1);
  assert.deepEqual(short.incomplete, [
    {
      batch: 7,
      reason: "time",
      completed: 0,
      planned: 4,
      seconds: short.seconds,
    },
  ]);
  assert.ok(short.seconds > 0 && short.seconds <= 1);
  assert.deepEqual(withAura.slice(1), [null, null, null, null]);
  assert.deepEqual(run(sample).attack, withAura);
  player.abilities[0] = null;
  assert.deepEqual(run({ ...sample, player }).attack, withAura);
  player.abilities[4] = null;
  assert.notDeepEqual(run({ ...sample, player }).attack, withAura);
});

test("cached manager asset must match the pinned snapshot before simulation", async () => {
  const text = await readFile(
    new URL("../src/features/combat-power/snapshot.json", import.meta.url),
    "utf8",
  );
  const meta = await readFile(
    new URL("../src/userscript-banner.txt", import.meta.url),
    "utf8",
  );
  const hash = meta.match(/@resource\s+mwiCombat .*#sha256-(\S+)/)?.[1];
  assert.ok(hash);
  const asset = await readCombatResource(hash, (key) =>
    key === "mwiCombat" ? text : null,
  );
  assert.equal(asset.engine === engine, true);
  assert.equal(asset.scenarios === scenarios, true);
  await assert.rejects(
    readCombatResource(hash, () => text + " "),
    /resource/,
  );
  await assert.rejects(
    readCombatResource(hash, () => undefined),
    /resource/,
  );
});
