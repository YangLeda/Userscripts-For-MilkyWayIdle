import test from "node:test";
import assert from "node:assert/strict";
import { runtime } from "../src/core/runtime.js";
import "../src/core/state.js";
import {
  allocateBow,
  bowRates,
  startBow,
  getBowView,
  resetBow,
} from "../src/features/dps/bow-credit.js";
import { openSimulator } from "../src/features/combat-power/simulation.js";
import { getCombatSnapshot } from "../src/features/combat-power/snapshot.js";
import { compileCombatPlayer } from "../src/features/combat-power/player.js";

const classes = { A: "bow", B: "fire", C: "sword" };
const weapon = (u) => u.weaponHrid;
const zone = { actionHrid: "/actions/combat/dragon_planet", difficultyTier: 3 };
function battle() {
  return {
    players: [
      { name: "A", weaponHrid: "/items/cursed_bow_refined" },
      { name: "B" },
      { name: "C" },
    ],
  };
}
function view(combatId) {
  return {
    current: true,
    type: "combat",
    combatId,
    elapsed: 10,
    players: [
      ["C", 650164],
      ["A", 641598],
      ["B", 609478],
    ].map(([name, damage]) => ({
      name,
      damage,
      dps: damage / 10,
      breakdown: [{ value: damage }],
    })),
  };
}
const sample = {
  stats: {
    seconds: 7200,
    damage: [200, 100, 200],
    transfers: [
      [0, 0, 0],
      [10, 0, 0],
      [5, 0, 0],
    ],
  },
};

test("dragon: two hours of actual WASM party estimates use inclusive damage and keep the view reversible", async () => {
  resetBow();
  const source = view("a");
  source.players.push({
    synthetic: "unattributed-damage",
    damage: 133,
    dps: 13.3,
  });
  const raw = globalThis.structuredClone(source);
  let calls = 0;
  const run = async (party) => {
    calls++;
    assert.equal(JSON.stringify(party).includes('"name"'), false);
    const { engine, scenarios } = await getCombatSnapshot();
    return {
      stats: await openSimulator(
        engine,
        scenarios,
        compileCombatPlayer,
        null,
        null,
        null,
        {},
        party,
      ),
    };
  };
  const a = startBow("a", battle(), classes, zone, weapon, run);
  assert.equal(getBowView(source).status, "pending");
  await startBow("a", battle(), classes, zone, weapon, run);
  await a;
  await startBow("a", battle(), classes, zone, weapon, run);
  assert.equal(calls, 1);
  const result = getBowView(source);
  assert.equal(result.status, "ready");
  assert.ok(result.template);
  assert.deepEqual(
    result.players.map((p) => p.damage),
    [650164 - 29813, 641598 + 29813 + 28972, 609478 - 28972, 133],
  );
  assert.deepEqual(result.players[1].bowLines, [
    { name: "B", amount: 28972 },
    { name: "C", amount: 29813 },
  ]);
  for (const row of result.players.slice(0, 3)) {
    assert.equal(row.dps, row.damage / 10);
    assert.equal(
      row.breakdown.reduce((a, b) => a + b.value, 0),
      row.damage,
    );
  }
  assert.deepEqual(source, raw);
  assert.equal(getBowView({ ...source, current: false }), null);
  assert.equal(getBowView({ ...source, type: "trial" }), null);
  assert.equal(getBowView(view("not-current")), null);
  assert.equal(
    getBowView({ ...source, players: source.players.slice(1) }).status,
    "missing",
  );
});
test("no assumption of curse from a class label, crossbow, other bow, or solo player", async () => {
  for (const hrid of [
    undefined,
    "/items/sundering_crossbow",
    "/items/archers_bow",
    "/items/cursed_bow_fake",
  ]) {
    resetBow();
    const b = battle();
    b.players[0].weaponHrid = hrid;
    await startBow("x", b, classes, zone, weapon, () => assert.fail());
    assert.equal(getBowView(view("x")), null);
  }
  await startBow(
    "solo",
    { players: battle().players.slice(0, 1) },
    classes,
    zone,
    weapon,
    () => assert.fail(),
  );
  assert.equal(getBowView(view("solo")), null);
});
test("live curse and T0, late results, party changes and invalid data fail closed", async () => {
  resetBow();
  let done;
  const first = startBow(
    "a",
    battle(),
    classes,
    zone,
    weapon,
    () =>
      new Promise((resolve) => {
        done = resolve;
      }),
  );
  const b = battle();
  b.players[0] = { name: "A", combatDetails: { combatStats: { curse: 0.02 } } };
  b.difficultyTier = 0;
  await startBow("b", b, classes, zone, weapon, ({ zone, members }) => {
    assert.equal(zone.difficultyTier, 0);
    assert.equal(members[0].curse, 0.02);
    return sample;
  });
  done({ error: "failed" });
  await first;
  assert.equal(getBowView(view("b")).status, "ready");
  await startBow("b", battle(), classes, zone, weapon, () => assert.fail());
  assert.equal(getBowView(view("b")).status, "missing");
  await startBow("c", battle(), classes, null, weapon, () => assert.fail());
  assert.equal(getBowView(view("c")).status, "missing");
  await startBow("d", battle(), classes, zone, weapon, () => ({
    error: "failed",
  }));
  assert.equal(getBowView(view("d")).status, "failed");
  resetBow();
  assert.equal(getBowView(view("d")), null);
  assert.ok(runtime.state);
});
test("two bows conserve whole points on tiny and large hits and reject invalid transfers", () => {
  const refs = [{ curse: 0.02 }, { curse: 0.022 }, {}];
  const rates = bowRates(
    {
      seconds: 7200,
      damage: [100, 100, 100],
      transfers: [
        [0, 3, 0],
        [2, 0, 0],
        [4, 5, 0],
      ],
    },
    refs,
  );
  for (let k = 0; k < 2000; k++) {
    const data = view("a");
    data.players[0].damage = k;
    const result = allocateBow(data, ["A", "B", "C"], rates, true);
    assert.ok(result.every((r) => r.damage >= 0));
    assert.equal(
      result.reduce((s, r) => s + r.damage, 0),
      data.players.reduce((s, r) => s + r.damage, 0),
    );
  }
  for (const row of [
    [1, 0, 0],
    [0, -1, 0],
    [0, NaN, 0],
    [0, 101, 0],
    [0, 0, 1],
    [0, 0],
  ]) {
    assert.throws(() =>
      bowRates(
        {
          seconds: 7200,
          damage: [100, 100, 100],
          transfers: [row, [0, 0, 0], [4, 5, 0]],
        },
        refs,
      ),
    );
  }
});
