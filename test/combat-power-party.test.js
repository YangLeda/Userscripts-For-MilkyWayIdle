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
