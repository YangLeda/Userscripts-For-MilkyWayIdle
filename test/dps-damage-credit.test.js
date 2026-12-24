import test from "node:test";
import assert from "node:assert/strict";
import { runtime } from "../src/core/runtime.js";
import "../src/core/state.js";
import {
  allocateCredit,
  creditRates,
  startCredit,
  getCreditView,
  resetCredit,
  updateCredit,
  confirmCreditSkill,
} from "../src/features/dps/damage-credit.js";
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

sample.stats.bySource = { curse: sample.stats.transfers };
test("dragon: two hours of actual WASM party estimates use inclusive damage and keep the view reversible", async () => {
  resetCredit();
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
  const a = startCredit("a", battle(), classes, zone, weapon, run);
  assert.equal(getCreditView(source).status, "pending");
  await startCredit("a", battle(), classes, zone, weapon, run);
  await a;
  await startCredit("a", battle(), classes, zone, weapon, run);
  assert.equal(calls, 1);
  const result = getCreditView(source, true);
  assert.equal(result.status, "ready");
  assert.ok(result.template);
  assert.deepEqual(
    result.players.map((p) => p.damage),
    // Independent native control without the unconfirmed Maim from the sword
    // template. Dealer ratios are 7575 / 284986 and 15494 / 410056.
    [650164 - 17282, 641598 + 17282 + 23029, 609478 - 23029, 133],
  );
  assert.deepEqual(result.players[1].creditLines, [
    { name: "B", label: "诅咒", amount: 23029 },
    { name: "C", label: "诅咒", amount: 17282 },
  ]);
  for (const row of result.players.slice(0, 3)) {
    assert.equal(row.dps, row.damage / 10);
    assert.equal(
      row.breakdown.reduce((a, b) => a + b.value, 0),
      row.damage,
    );
  }
  assert.deepEqual(source, raw);
  assert.equal(getCreditView({ ...source, current: false }), null);
  assert.equal(getCreditView({ ...source, type: "trial" }), null);
  assert.equal(getCreditView(view("not-current")), null);
  assert.equal(
    getCreditView({ ...source, players: source.players.slice(1) }).status,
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
    resetCredit();
    const b = battle();
    b.players[0].weaponHrid = hrid;
    await startCredit("x", b, classes, zone, weapon, () => assert.fail());
    assert.equal(getCreditView(view("x")), null);
  }
  await startCredit(
    "solo",
    { players: battle().players.slice(0, 1) },
    classes,
    zone,
    weapon,
    () => assert.fail(),
  );
  assert.equal(getCreditView(view("solo")), null);
});
test("live curse and T0, late results, party changes and invalid data fail closed", async () => {
  resetCredit();
  let done;
  const first = startCredit(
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
  await startCredit("b", b, classes, zone, weapon, ({ zone, members }) => {
    assert.equal(zone.difficultyTier, 0);
    assert.equal(members[0].curse, 0.02);
    return sample;
  });
  done({ error: "failed" });
  await first;
  assert.equal(getCreditView(view("b")).status, "ready");
  await startCredit("b", battle(), classes, zone, weapon, () => assert.fail());
  assert.equal(getCreditView(view("b")).status, "missing");
  await startCredit("c", battle(), classes, null, weapon, () => assert.fail());
  assert.equal(getCreditView(view("c")).status, "missing");
  await startCredit("d", battle(), classes, zone, weapon, () => ({
    error: "failed",
  }));
  assert.equal(getCreditView(view("d")).status, "failed");
  resetCredit();
  assert.equal(getCreditView(view("d")), null);
  assert.ok(runtime.state);
});
test("two bows conserve whole points on tiny and large hits and reject invalid transfers", () => {
  const refs = [{ curse: 0.02 }, { curse: 0.022 }, {}];
  const fixture = {
    seconds: 7200,
    damage: [100, 100, 100],
    transfers: [
      [0, 3, 0],
      [2, 0, 0],
      [4, 5, 0],
    ],
  };
  const rates = creditRates(
    { ...fixture, bySource: { curse: fixture.transfers } },
    refs,
  );
  for (let k = 0; k < 2000; k++) {
    const data = view("a");
    data.players[0].damage = k;
    const result = allocateCredit(
      data,
      { names: ["A", "B", "C"], rates, offsets: new Map() },
      true,
    );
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
      creditRates(
        {
          seconds: 7200,
          damage: [100, 100, 100],
          transfers: [row, [0, 0, 0], [4, 5, 0]],
          bySource: { curse: [row, [0, 0, 0], [4, 5, 0]] },
        },
        refs,
      ),
    );
  }
});
const aura = "/abilities/fierce_aura",
  mystic = "/abilities/mystic_aura",
  maim = "/abilities/maim",
  impact = "/abilities/fracturing_impact";
function withoutBow(hrid, level = 50) {
  const b = battle();
  b.players[0] = {
    name: "A",
    combatAbilities: hrid ? [{ abilityHrid: hrid, level }] : [],
  };
  return b;
}
function singleSource(hrid) {
  return {
    stats: { ...sample.stats, bySource: { [hrid]: sample.stats.transfers } },
  };
}

test("only direct effects with a confirmed level trigger estimates, and waves/reordering do not duplicate them", async () => {
  for (const hrid of [
    "/abilities/speed_aura",
    "/abilities/critical_aura",
    "/abilities/precision",
    "/abilities/weaken",
    "/abilities/berserk",
    null,
    ...[aura, mystic, maim, impact],
  ]) {
    resetCredit();
    let calls = 0;
    const b = withoutBow(hrid);
    const run = ({ members }) => {
      calls++;
      assert.equal(members[0].skills[0].hrid, hrid);
      return singleSource(hrid);
    };
    for (let i = 0; i < 100; i++) {
      if (i) b.players.reverse();
      await startCredit("a", b, classes, zone, weapon, run, () => 0);
    }
    const direct = [aura, mystic, maim, impact].includes(hrid);
    assert.equal(calls, direct ? 1 : 0);
    assert.equal(
      getCreditView(view("a"))?.status,
      direct ? "ready" : undefined,
    );
  }
  for (const level of [0, -1, NaN, null, 1.5]) {
    resetCredit();
    let calls = 0;
    await startCredit(
      "x",
      withoutBow(aura, level),
      classes,
      zone,
      weapon,
      () => calls++,
    );
    assert.equal(calls, 0);
  }
});

test("late loadout and changed skills affect only subsequent damage, one transfer per source and pair", async () => {
  resetCredit();
  const data = view("a");
  let calls = 0;
  const value = (n) => data.players.find((x) => x.name === n).damage;
  const run = ({ members }) => {
    calls++;
    return singleSource(members[0].skills[0].hrid);
  };
  const b = withoutBow(null);
  b.players[0].preparingAbilityHrid = maim;
  await startCredit("a", b, classes, zone, weapon, run, value);
  assert.equal(calls, 0);
  await confirmCreditSkill("a", "A", maim, undefined);
  await confirmCreditSkill("a", "Other", maim, 20);
  assert.equal(calls, 0);
  await confirmCreditSkill("a", "A", maim, 20);
  assert.equal(calls, 1);
  data.players[2].damage += 100;
  assert.equal(getCreditView(data, true).players[1].creditAdded, 10);
  await updateCredit("a", "A", {
    equippedAbilities: [{ abilityHrid: aura, level: 42 }],
  });
  assert.equal(calls, 2);
  data.players[2].damage += 200;
  const out = getCreditView(data, true);
  assert.equal(out.players[1].creditAdded, 30);
  assert.deepEqual(out.players[1].creditLines, [
    { name: "B", label: "血刃斩", amount: 10 },
    { name: "B", label: "物理光环", amount: 20 },
  ]);
  assert.equal(out.players[2].creditGiven, 30);
  await updateCredit("a", "A", { equippedAbilities: [] });
  data.players[2].damage += 100;
  assert.equal(getCreditView(data, true).players[1].creditAdded, 30);
  assert.equal(getCreditView(view("a")).status, "missing");
});

test("validated provider matrix conserves each dealer, handles zero damage and ignores historical DoT bonus", () => {
  const members = [
    { skills: [{ hrid: aura }] },
    { skills: [{ hrid: maim }] },
    {},
  ];
  const base = [
    [0, 0, 0],
    [0, 0, 0],
    [100, 88, 0],
  ];
  const stats = {
    seconds: 7200,
    damage: [0, 0, 1188],
    transfers: base,
    dotBonus: [0, 0, 50],
    bySource: {
      [aura]: [
        [0, 0, 0],
        [0, 0, 0],
        [100, 0, 0],
      ],
      [maim]: [
        [0, 0, 0],
        [0, 0, 0],
        [0, 88, 0],
      ],
    },
  };
  const rates = creditRates(stats, members);
  const data = view("a");
  data.players[0].damage = 1188;
  const result = allocateCredit(
    data,
    { rates, names: ["A", "B", "C"], offsets: new Map() },
    true,
  );
  assert.deepEqual(
    result.map((x) => [x.creditGiven, x.creditAdded]),
    [
      [188, 0],
      [0, 100],
      [0, 88],
    ],
  );
  assert.equal(result[0].damage, 1000);
  for (const change of [
    { bySource: {} },
    { bySource: { curse: base } },
    { bySource: { "/abilities/speed_aura": base } },
    { seconds: 7199 },
    { damage: [0, 0, 0] },
    { bySource: { [aura]: base } },
    { transfers: base.map((r) => r.map(() => 0)) },
  ]) {
    assert.throws(() => creditRates({ ...stats, ...change }, members));
  }
});

test("late simulated result cannot overwrite the next configuration or a reset", async () => {
  resetCredit();
  let resolve, guard;
  const first = startCredit(
    "a",
    withoutBow(aura),
    classes,
    zone,
    weapon,
    (_, live) => {
      guard = live;
      return new Promise((r) => (resolve = r));
    },
    () => 0,
  );
  await startCredit(
    "a",
    withoutBow(maim),
    classes,
    zone,
    weapon,
    () => singleSource(maim),
    () => 0,
  );
  assert.equal(guard(), false);
  resolve(singleSource(aura));
  await first;
  assert.equal(
    getCreditView(view("a"), true).players[1].creditLines[0].label,
    "血刃斩",
  );
  resetCredit();
  assert.equal(getCreditView(view("a")), null);
});
test("without a bow, actual worker input keeps matching confirmed abilities and removes template effects", async () => {
  resetCredit();
  const b = withoutBow(mystic, 91);
  b.players[2].combatAbilities = [
    { abilityHrid: maim, level: 134, slotNumber: 4 },
  ];
  const { engine, scenarios } = await getCombatSnapshot();
  let report;
  await startCredit("a", b, classes, zone, weapon, async (party) => {
    report = await openSimulator(
      engine,
      scenarios,
      compileCombatPlayer,
      null,
      null,
      null,
      {},
      party,
    );
    return { stats: report };
  });
  const result = getCreditView(view("a"), true);
  assert.equal(result?.status, "ready");
  assert.ok(report.bySource[mystic][1][0] > 0);
  assert.equal(report.bySource[mystic][2][0], 0);
  assert.ok(report.bySource[maim][0][2] > 0);
  assert.ok(report.bySource.curse.flat().every((x) => x === 0));
  const raw = view("a").players.reduce((s, p) => s + p.damage, 0);
  assert.equal(
    result.players.reduce((s, p) => s + p.damage, 0),
    raw,
  );
});
test("owner's unequipped and indirect skills do not schedule a worker, including after roster change", async () => {
  const state = runtime.state;
  const oldName = state.currentCharacterName,
    learned = state.initData_characterAbilities;
  try {
    state.currentCharacterName = "A";
    state.initData_characterAbilities = [
      { abilityHrid: aura, level: 145, slotNumber: 0 },
      { abilityHrid: "/abilities/speed_aura", level: 90, slotNumber: 1 },
    ];
    const b = withoutBow(null);
    delete b.players[0].combatAbilities;
    let calls = 0;
    const run = ({ members }) => {
      calls++;
      assert.equal(members[0].skills[0].level, 145);
      return singleSource(aura);
    };
    resetCredit();
    await startCredit("a", b, classes, zone, weapon, run, () => 0);
    assert.equal(calls, 0);
    state.initData_characterAbilities = [
      { abilityHrid: aura, level: 145, slotNumber: 1 },
    ];
    await startCredit("a", b, classes, zone, weapon, run, () => 0);
    assert.equal(calls, 1);
    assert.equal(getCreditView(view("a")).status, "ready");
    b.players.shift();
    await startCredit("a", b, classes, zone, weapon, run, () => 0);
    assert.equal(calls, 1);
    assert.equal(getCreditView(view("a")), null);
  } finally {
    state.currentCharacterName = oldName;
    state.initData_characterAbilities = learned;
    resetCredit();
  }
});
