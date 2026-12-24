import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { Worker } from "node:worker_threads";

import { runtime } from "../src/core/runtime.js";
import "../src/core/state.js";
import "../src/core/message-state.js";
import { readCombatCharacter } from "../src/features/combat-power/character.js";
import { compileCombatPlayer } from "../src/features/combat-power/player.js";
import { references } from "../src/features/combat-power/reference.js";
import {
  combatWorkerSource,
  simulateParty,
  getCombatPower,
} from "../src/features/combat-power/service.js";
import {
  openSimulator,
  simulateCombat,
} from "../src/features/combat-power/simulation.js";
import { getCombatSnapshot } from "../src/features/combat-power/snapshot.js";

const itemHrid = "/items/rippling_trident_refined";
const skills = ["/abilities/mystic_aura", ...references.water.skills];
runtime.api.applyGameMessage({
  type: "init_client_data",
  itemDetailMap: {
    [itemHrid]: {
      equipmentDetail: {
        type: "/equipment_types/main_hand",
        combatStats: {
          combatStyleHrids: ["/combat_styles/magic"],
          damageType: "/damage_types/water",
        },
      },
    },
  },
  abilityDetailMap: Object.fromEntries(
    skills.map((id, i) => [id, { isSpecialAbility: i === 0 }]),
  ),
});

function profile(enhancementLevel) {
  return {
    characterSkills: [
      "stamina",
      "intelligence",
      "attack",
      "defense",
      "melee",
      "ranged",
      "magic",
    ].map((name) => ({ skillHrid: "/skills/" + name, level: 200 })),
    wearableItemMap: {
      "/item_locations/main_hand": { itemHrid, enhancementLevel },
    },
    equippedAbilities: skills.map((abilityHrid, i) => ({
      abilityHrid,
      slotNumber: i + 1,
      level: 200,
    })),
  };
}

test(
  "serialized worker returns the same raw combat data as isolated WASM after a gear change",
  { timeout: 120000 },
  async (t) => {
    // Only adapt the browser messaging API. Run the actual worker code and snapshot.
    const worker = new Worker(
      `
    const {parentPort} = require("node:worker_threads");
    globalThis.self = { postMessage: (value) => parentPort.postMessage(value) };
    ${combatWorkerSource()}
    parentPort.on("message", data => self.onmessage({data}));
  `,
      { eval: true },
    );
    t.after(() => worker.terminate());
    const snapshot = await getCombatSnapshot();
    function measure(input) {
      return new Promise((resolve, reject) => {
        const progress = [];
        function receive({ id, percent, error, stats }) {
          if (id !== input.id) return reject(Error("wrong job"));
          if (percent != null) return progress.push(percent);
          worker.off("message", receive);
          worker.off("error", reject);
          if (error) reject(Error(error));
          else resolve({ progress, stats });
        }
        worker.on("message", receive);
        worker.once("error", reject);
        worker.postMessage(input);
      });
    }
    const input = (id, level) => ({
      id,
      roleIndex: 0,
      ref: references.water,
      config: readCombatCharacter(profile(level)).config,
    });
    const cold = await measure({ ...snapshot, ...input(1, 20) });
    const changed = input(2, 19);
    const hot = await measure(changed);
    assert.deepEqual(cold.progress, [6, 13, 28, 42, 57, 73, 100]);
    assert.deepEqual(hot.progress, cold.progress);
    assert.notDeepEqual(hot.stats.attack, cold.stats.attack);
    const isolated = await simulateCombat(
      { ...snapshot, ...changed },
      () => {},
      compileCombatPlayer,
      openSimulator,
    );
    assert.deepEqual(hot.stats, isolated);
  },
);

test("jobs coalesce, ignore stale replies, expire and recover without caching errors", async (t) => {
  const requests = [];
  const original = globalThis.Worker;
  t.after(() => {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.Worker = class {
    postMessage(input) {
      requests.push({ worker: this, ...input });
    }
    terminate() {
      this.stopped = true;
    }
    send(id, payload) {
      this.onmessage({ data: { id, ...payload } });
    }
  };
  const stats = {
    attack: Array(5).fill({ damage: 1, seconds: 1 }),
    defense: Array(5).fill({ hp: 10, heal: 0, episodes: 1, raw: 2, taken: 1 }),
    heal: { healing: 0, seconds: 1 },
    assistAttack: { damage0: 1, seconds0: 1, damage1: 1, seconds1: 1 },
    assistDefense: { taken0: 1, taken1: 1 },
  };
  const progress = [];
  const start = (n) =>
    getCombatPower(profile(n), ({ percent }) => progress.push([n, percent]));
  const a = start(20),
    b = start(20),
    c = start(19);
  await setImmediate();
  assert.equal(requests.length, 1);
  const { worker, id, engine } = requests[0];
  assert.ok(engine);
  worker.send(id, { percent: 6 });
  worker.send(id, { stats });
  const score = await a;
  assert.equal(score.role, "water");
  assert.equal(await b, score);
  assert.equal(await start(20), score);
  await setImmediate();
  assert.equal(requests.length, 2);
  const second = requests[1];
  assert.equal(second.worker, worker);
  assert.equal(second.engine, undefined);
  t.mock.timers.tick(30000);
  assert.ok(!worker.stopped);
  worker.send(id, { percent: 100 });
  worker.send(id, { error: "failed" });
  worker.send(second.id, { percent: 28 });
  worker.send(second.id, { stats });
  assert.deepEqual(await c, score);
  assert.deepEqual(progress, [
    [20, 6],
    [20, 6],
    [19, 28],
  ]);
  t.mock.timers.tick(29999);
  assert.ok(!worker.stopped);
  t.mock.timers.tick(1);
  assert.ok(worker.stopped);

  const pending = start(18);
  await setImmediate();
  const third = requests[2];
  assert.ok(third.engine);
  t.mock.timers.tick(119999);
  assert.ok(!third.worker.stopped);
  t.mock.timers.tick(1);
  assert.deepEqual(await pending, { error: "failed" });
  assert.ok(third.worker.stopped);

  const retry = start(18);
  await setImmediate();
  const fourth = requests[3];
  fourth.worker.onerror();
  assert.deepEqual(await retry, { error: "failed" });
  assert.ok(fourth.worker.stopped);
  const recovered = start(18);
  await setImmediate();
  const last = requests[4];
  assert.ok(last.engine);
  last.worker.send(last.id, { stats });
  assert.deepEqual(await recovered, score);
  t.mock.timers.tick(30000);
});

test("stale party requests waiting behind a radar job are skipped and idle resources released", async (t) => {
  const original = globalThis.Worker;
  t.after(() => {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const posts = [];
  globalThis.Worker = class {
    postMessage(input) {
      posts.push({ worker: this, input });
    }
    terminate() {
      this.stopped = true;
    }
  };
  const radar = getCombatPower(profile(7));
  await setImmediate();
  const pending = Array.from({ length: 30 }, (_, i) =>
    simulateParty({ i }, () => i === 29),
  );
  assert.equal(posts.length, 1);
  posts[0].worker.onmessage({
    data: { id: posts[0].input.id, error: "failed" },
  });
  assert.deepEqual(await radar, { error: "failed" });
  await setImmediate();
  assert.equal(posts.length, 2);
  assert.equal(posts[1].input.party.i, 29);
  posts[1].worker.onmessage({
    data: { id: posts[1].input.id, stats: { seconds: 7200 } },
  });
  const out = await Promise.all(pending);
  assert.equal(out.filter((x) => x.error === "stale").length, 29);
  assert.deepEqual(out[29].stats, { seconds: 7200 });
  t.mock.timers.tick(31000);
  assert.ok(posts.every((x) => x.worker.stopped));
});
