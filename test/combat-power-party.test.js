import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { getCombatSnapshot } from "../src/features/combat-power/snapshot.js";

const { engine, scenarios } = await getCombatSnapshot();
const unpack = (b64) => gunzipSync(Buffer.from(b64, "base64"));
const data = JSON.parse(unpack(scenarios));
const { instance } = await globalThis.WebAssembly.instantiate(unpack(engine));
const wasm = instance.exports;

function call(name, payload) {
  const input = Buffer.from(JSON.stringify(payload));
  const ptr = wasm.alloc(input.length);
  assert.ok(ptr);
  let out;
  try {
    new Uint8Array(wasm.memory.buffer, ptr, input.length).set(input);
    out = wasm[name](ptr, input.length);
    assert.ok(out);
    const size = new DataView(wasm.memory.buffer, out, 4).getUint32(0, true);
    return JSON.parse(
      Buffer.from(wasm.memory.buffer, out + 4, size).toString(),
    );
  } finally {
    wasm.free(ptr);
    if (out) wasm.free(out);
  }
}

function makeFrame(map, roles) {
  const players = roles.map((index) => {
    const p = globalThis.structuredClone(data.allies[index]);
    // Give the standard bow the refined cursed bow's stat in this fixture.
    if (index === 6) p.equipStats.curse = 0.022;
    return p;
  });
  return { ...data.frames[map], players, simulationTimeLimit: 1 };
}

function party(frame) {
  return call("sim_party", { gameData: data.gameData, frame });
}

test("party: fixed two-hour dragon sample includes curse on direct and periodic hits exactly once", () => {
  // Independent native run, including fire's 24,686 direct and 4,286 DoT bonus.
  const frame = makeFrame("dragon_planet", [6, 1, 3]);
  assert.deepEqual(party(frame), {
    seconds: 7200,
    damage: [641598, 609478, 650164],
    transfers: [
      [0, 0, 0],
      [24686 + 4286, 0, 0],
      [28175 + 1638, 0, 0],
    ],
    dotBonus: [0, 4286, 1638],
  });
});

test("party: two curse owners in the temple share credit, conserve damage and never credit themselves", () => {
  const { seconds, damage, transfers, dotBonus } = party(
    makeFrame("constellation_temple", [6, 1, 2, 6, 4]),
  );
  assert.equal(seconds, 7200);
  // The next event at 7200.016617 s would add 1063 damage for player 3.
  assert.deepEqual(damage, [2910541, 2566726, 2866546, 2710477, 3002991]);
  assert.equal(dotBonus[1], 15525);
  const adjusted = damage.slice();
  for (const [dealer, row] of transfers.entries()) {
    assert.equal(row.length, 5);
    assert.equal(row[dealer], 0);
    assert.ok(row.reduce((a, b) => a + b) <= damage[dealer]);
    for (const [owner, amount] of row.entries()) {
      if (dealer !== owner && (owner === 0 || owner === 3))
        assert.ok(amount > 0);
      else assert.equal(amount, 0);
      adjusted[dealer] -= amount;
      adjusted[owner] += amount;
    }
  }
  assert.ok(
    Math.abs(transfers[1][0] + transfers[1][3] - (142025 + 15525)) < 1e-6,
  );
  assert.ok(
    Math.abs(
      adjusted.reduce((a, b) => a + b) - damage.reduce((a, b) => a + b),
    ) < 1e-6,
  );
});

test("party: no curse means zero transfer and successive reports leave the personal simulator unchanged", () => {
  const { gameData, frames, allies } = data;
  assert.deepEqual(
    call("init", { gameData, frames, allies, player: allies[1] }),
    { ok: true },
  );
  const sample = { modes: ["attack"], maps: [0], start: 7, count: 1 };
  const before = call("run", sample);
  assert.ok(before.attack[0].damage > 0);
  const frame = makeFrame("golem_cave", [6, 1]);
  const first = party(frame);
  assert.deepEqual(first.transfers, [
    [0, 0],
    [62761, 0],
  ]);
  frame.players[0].equipStats.curse = 0;
  const blank = party(frame);
  assert.deepEqual(blank.transfers, [
    [0, 0],
    [0, 0],
  ]);
  assert.deepEqual(blank.dotBonus, [0, 0]);
  frame.players[0].equipStats.curse = 0.022;
  assert.deepEqual(party(frame), first);
  assert.deepEqual(call("run", sample), before);
});

test("party: malformed parties and unsupported modes return errors", () => {
  const frame = makeFrame("dragon_planet", [6, 1]);
  for (const invalid of [
    { ...frame, players: [frame.players[0]] },
    { ...frame, players: Array(6).fill(frame.players[0]) },
    { ...frame, players: [frame.players[0], {}] },
    { ...frame, zone: {} },
    { ...frame, labyrinth: {} },
    { ...frame, trial: {} },
  ])
    assert.ok(party(invalid).error);
  assert.ok(call("sim_party", { frame }).error);
});

const fierce = "/abilities/fierce_aura";
const mystic = "/abilities/mystic_aura";
const maim = "/abilities/maim";
const fracture = "/abilities/fracturing_impact";
const effects = ["curse", fierce, mystic, maim, fracture];
const skill = (hrid, level = 100) => ({ hrid, level, triggers: [] });
const sum = (list) => list.reduce((a, b) => a + b, 0);
function report(frame, creditSources, attribution = true) {
  return call("sim_party", {
    gameData: data.gameData,
    frame,
    creditSources,
    attribution,
    // Only the separate regression binary accepts a custom horizon.
    seconds: 172800,
  });
}

function checkConservation(result, sources) {
  assert.equal(result.error, undefined);
  const { damage, transfers, dotBonus, bySource } = result;
  assert.deepEqual(Object.keys(bySource).sort(), effects.slice().sort());
  const adjusted = damage.slice();
  for (const [dealer, row] of transfers.entries()) {
    assert.ok(sum(row) <= damage[dealer] + 1e-6);
    assert.ok(dotBonus[dealer] <= sum(row) + 1e-6);
    for (const [owner, amount] of row.entries()) {
      let total = 0;
      for (const key of effects) {
        const value = bySource[key][dealer][owner];
        if (owner === dealer || !sources[owner].includes(key))
          assert.equal(value, 0);
        assert.ok(value >= 0);
        total += value;
      }
      assert.ok(Math.abs(total - amount) < 1e-6);
      adjusted[dealer] -= amount;
      adjusted[owner] += amount;
    }
  }
  assert.ok(Math.abs(sum(adjusted) - sum(damage)) < 1e-6);
}

test("party: five sources, one pass and the same actual damage with attribution disabled", () => {
  const frame = makeFrame("dragon_planet", [6, 1, 3, 4, 8]);
  frame.players[0].abilities[0] = skill(fierce);
  frame.players[3].abilities[0] = skill(mystic);
  const sources = [[fierce, "curse"], [], [maim], [mystic, fracture], []];
  const result = report(frame, sources);
  checkConservation(result, sources);
  assert.equal(result.seconds, 7200);
  for (const key of effects)
    assert.ok(sum(result.bySource[key].flat()) > 0, key);
  // Native same-seed fixture. Clamping D0 to D1 instead of D2 would
  // wrongly transfer another 483 damage in this run.
  assert.ok(Math.abs(sum(result.transfers.flat()) - 2629611) < 1e-6);
  assert.deepEqual(result.dotBonus, [0, 87007, 27332, 0, 0]);
  assert.equal(sum(result.bySource[fierce].flat()), 880006);
  assert.equal(sum(result.bySource[mystic].flat()), 336112);
  // The shield has no elemental attacks. This is reflected elemental damage.
  assert.equal(result.bySource[mystic][4][3], 31020);
  const off = report(frame, sources, false);
  checkConservation(off, sources);
  assert.deepEqual(off.damage, result.damage);
  assert.equal(sum(off.transfers.flat()), 0);
  assert.deepEqual(report(frame, sources), result);
});

test("party: unconfirmed sources cannot cast, suppress observed winners or gain credit", () => {
  const frame = makeFrame("golem_cave", [6, 3, 8]);
  frame.players[0].abilities[0] = skill(fierce, 200);
  frame.players[1].abilities[0] = skill(fierce, 1);
  const sources = [[], [fierce], []];
  const masked = report(frame, sources);
  checkConservation(masked, sources);
  assert.ok(masked.transfers[0][1] > 0);
  assert.ok(masked.transfers[2][1] > 0);
  frame.players[0].equipStats.curse = 0;
  frame.players[0].abilities[0] = null;
  frame.players[1].abilities[3] = null;
  frame.players[2].abilities[2] = null;
  assert.deepEqual(report(frame, sources), masked);
  assert.deepEqual(party(frame).damage, masked.damage);
});

test("party: matching damage types only, no own-aura transfer", () => {
  const frame = makeFrame("twilight_zone", [1, 1, 6, 6]);
  frame.players[0].abilities[0] = skill(fierce);
  frame.players[2].abilities[0] = skill(mystic);
  const sources = [[fierce], [], [mystic], []];
  const result = report(frame, sources);
  checkConservation(result, sources);
  assert.ok(result.bySource[mystic][1][2] > 0);
  assert.ok(result.bySource[fierce][3][0] > 0);
  assert.equal(result.bySource[fierce][1][0], 0);
  assert.equal(result.bySource[mystic][3][2], 0);
});

test("party: validation rejects mismatched sources, missing skills and indirect effects", () => {
  const frame = makeFrame("dragon_planet", [6, 1]);
  for (const invalid of [
    [],
    [[], "curse"],
    [[], ["curse"]],
    [[maim], []],
    [["/abilities/speed_aura"], []],
  ])
    assert.ok(report(frame, invalid).error);
});

test("party: only the effective aura earns credit and a lethal baseline leaves no bonus", () => {
  const frame = makeFrame("dragon_planet", [6, 6, 6]);
  for (const p of frame.players) p.abilities.fill(null);
  frame.players[0].abilities[0] = skill(fierce, 100);
  frame.players[1].abilities[0] = skill(fierce, 1);
  const sources = [[fierce], [fierce], []];
  const result = report(frame, sources);
  checkConservation(result, sources);
  assert.ok(result.transfers[2][0] > 0);
  assert.equal(result.transfers[2][1], 0);
  assert.equal(result.transfers[0][1], 0);

  frame.players.pop();
  frame.players[1].abilities[0] = null;
  for (const p of frame.players) {
    p.equipStats.rangedDamage = 1e6;
    p.equipStats.criticalRate = 1;
  }
  const lethal = report(frame, [[fierce], []]);
  assert.ok(lethal.damage[1] > 0);
  assert.equal(sum(lethal.transfers.flat()), 0);
});

test("party: simultaneous vulnerabilities split 8:5 and periodic damage retains expired sources", () => {
  const frame = makeFrame("dragon_planet", [3, 3]);
  const gameData = globalThis.structuredClone(data.gameData);
  const abilities = gameData.abilities;
  // Force the two real status definitions to share precisely the same
  // application and expiry. The second ability cannot cast independently.
  const buffs = abilities[maim].abilityEffects[0].buffs;
  buffs.push(abilities[fracture].abilityEffects[0].buffs[0]);
  for (const buff of buffs) buff.duration = 2e9;
  for (const p of frame.players) p.abilities.fill(null);
  const [caster, dealer] = frame.players;
  caster.abilities[1] = skill(maim);
  caster.abilities[2] = {
    ...skill(fracture),
    triggers: [
      {
        dependencyHrid: "/combat_trigger_dependencies/targeted_enemy",
        conditionHrid: "/combat_trigger_conditions/current_hp",
        comparatorHrid: "/combat_trigger_comparators/greater_than_equal",
        value: 1e12,
      },
    ],
  };
  const slash = "/abilities/crippling_slash";
  dealer.abilities[1] = skill(slash, 1);
  Object.assign(abilities[slash].abilityEffects[0], {
    damageOverTimeRatio: 1,
    damageOverTimeDuration: 9e9,
  });
  const creditSources = [[maim, fracture], []];
  const result = call("sim_party", { gameData, frame, creditSources });
  checkConservation(result, creditSources);
  const paid = result.transfers[1][0];
  assert.ok(paid > 0);
  // First tick occurs at 3 s, after the 2 s effects have expired.
  assert.ok(result.dotBonus[1] > 0);
  assert.ok(Math.abs(result.bySource[maim][1][0] - (paid * 8) / 13) < 1e-6);
  assert.ok(Math.abs(result.bySource[fracture][1][0] - (paid * 5) / 13) < 1e-6);
});

test("party: two bows retain their own stacks and split the other dealers' vulnerability once", () => {
  const frame = makeFrame("constellation_temple", [6, 1, 2, 6]);
  const sources = [["curse"], [], [], ["curse"]];
  const result = report(frame, sources);
  checkConservation(result, sources);
  const legacy = party(frame);
  assert.deepEqual(result.damage, legacy.damage);
  for (const i of [1, 2]) {
    // A non-provider's curse-only pool matches the independent old observer.
    assert.ok(
      Math.abs(sum(result.transfers[i]) - sum(legacy.transfers[i])) < 1e-6,
    );
    assert.equal(result.dotBonus[i], legacy.dotBonus[i]);
    assert.ok(result.transfers[i][0] > 0 && result.transfers[i][3] > 0);
  }
  assert.ok(result.transfers[0][3] > 0 && result.transfers[3][0] > 0);
});
