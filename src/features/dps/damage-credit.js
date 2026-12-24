import { runtime } from "../../core/runtime.js";
import {
  readCombatCharacter,
  selfAbilities,
} from "../combat-power/character.js";
import { references } from "../combat-power/reference.js";
import { simulateParty } from "../combat-power/service.js";

const roles = Object.keys(references);
function zoneFor(battle, party) {
  const current = runtime.state.currentActionsHridList?.[0];
  const sources = [battle, battle.partyInfo?.party, party, current];
  const hrid = sources.find((x) =>
    x?.actionHrid?.startsWith("/actions/combat/"),
  )?.actionHrid;
  const difficultyTier =
    battle.difficultyTier ??
    sources.find((x) => x?.actionHrid === hrid && x?.difficultyTier != null)
      ?.difficultyTier;
  const action = runtime.state.initData_actionDetailMap?.[hrid];
  const combatZoneInfo = action?.combatZoneInfo;
  if (
    !hrid ||
    !Number.isInteger(difficultyTier) ||
    difficultyTier < 0 ||
    difficultyTier >
      (action?.maxDifficulty ?? (combatZoneInfo?.isDungeon ? 2 : 5))
  )
    return null;
  return { hrid, difficultyTier, combatZoneInfo };
}

const labels = {
  curse: ["诅咒", "Curse"],
  "/abilities/fracturing_impact": ["碎裂冲击", "Fracturing Impact"],
  "/abilities/maim": ["血刃斩", "Maim"],
};
// Keep observed auras in the fight and validate their report entries. Only
// the sources with labels above can trigger an estimate or move damage.
const auras = ["/abilities/fierce_aura", "/abilities/mystic_aura"];
const directSkills = [
  ...auras,
  ...Object.keys(labels).filter((key) => key !== "curse"),
];

function slotIndex(hrid, slotNumber) {
  if (slotNumber == null) return auras.includes(hrid) ? 0 : undefined;
  return Number(slotNumber) - 1;
}

function validSlot(hrid, slot) {
  // Compact equipped lists and confirmed casts can omit the slot. Explicit
  // game slots are converted to 0 (aura) or 1–4 (ordinary) before this check.
  if (slot == null) return true;
  return auras.includes(hrid)
    ? slot === 0
    : Number.isInteger(slot) && slot >= 1 && slot <= 4;
}

function knownSkills(list) {
  if (!Array.isArray(list)) return;
  const result = [];
  for (const item of list) {
    const hrid = item?.abilityHrid ?? item?.hrid;
    if (!directSkills.includes(hrid)) continue;
    const level = Number(item.level);
    if (!Number.isSafeInteger(level) || level < 1) continue;
    if (result.some((x) => x.hrid === hrid)) continue;
    const slot = slotIndex(hrid, item.slotNumber);
    if (!validSlot(hrid, slot)) continue;
    result.push({ hrid, level, slot });
  }
  return result.sort(
    (a, b) => (a.slot ?? 5) - (b.slot ?? 5) || a.hrid.localeCompare(b.hrid),
  );
}

// Retain only combat fields, never the profile or a captured socket packet.
function member(unit, name, cls, weaponOf, previous) {
  const self = name && name === runtime.state.currentCharacterName;
  const live = weaponOf(unit);
  const equipped = unit.equippedAbilities ?? unit.combatAbilities;
  const { role, config } = readCombatCharacter(
    self
      ? null
      : unit.equippedAbilities || !equipped
        ? unit
        : { ...unit, equippedAbilities: equipped },
  );
  const weapon = live || config?.equipment.weapon.itemHrid;
  const stats = unit.combatDetails?.combatStats ?? unit.combatStats;
  const item = runtime.state.initData_itemDetailMap?.[weapon]?.equipmentDetail;
  const cursed =
    weapon === "/items/cursed_bow" || weapon === "/items/cursed_bow_refined";
  const curse = cursed
    ? (item?.combatStats?.curse ?? (weapon.endsWith("_refined") ? 0.022 : 0.02))
    : !weapon && Number(stats?.curse) > 0 && Number(stats.curse) <= 1
      ? Number(stats.curse)
      : !weapon && stats?.curse == null
        ? (previous?.curse ?? 0)
        : 0;
  const slasher = cls === "sword" && item?.type === "/equipment_types/two_hand";
  const weaponChanged =
    weapon && previous?.weapon && weapon !== previous.weapon;
  const skills =
    knownSkills(
      equipped ??
        config?.abilities ??
        (self ? selfAbilities(runtime.state) : null),
    ) ??
    (weaponChanged ? [] : previous?.skills) ??
    [];
  const sameGear =
    !weapon || weapon === previous?.build?.equipment.weapon.itemHrid;
  let build =
    config && config.equipment.weapon.itemHrid === weapon
      ? config
      : sameGear
        ? previous?.build
        : undefined;
  if (build) {
    const compiled = knownSkills(build.abilities);
    if (
      compiled.length !== skills.length ||
      skills.some(
        (s) => !compiled.some((a) => a.hrid === s.hrid && a.level === s.level),
      )
    )
      build = undefined;
  }
  const id = curse
    ? "bow"
    : build
      ? (role ?? roles[previous?.role])
      : slasher
        ? "slasher"
        : cls;
  const index = roles.indexOf(id);
  return {
    role: index < 0 && !weapon ? (previous?.role ?? -1) : index,
    weapon: weapon || previous?.weapon,
    build,
    curse,
    skills,
  };
}

function owns(member, source) {
  return source === "curse"
    ? member.curse > 0
    : member.skills?.some(
        (a) => a.hrid === source && validSlot(source, a.slot),
      );
}

// The denominator includes the extra damage. Periodic credits are already
// represented in bySource and transfers, never add dotBonus a second time.
export function creditRates({ seconds, damage, transfers, bySource }, members) {
  const n = members.length;
  const valid = (x) => Number.isFinite(x) && x >= 0;
  const square = (a) =>
    Array.isArray(a) &&
    a.length === n &&
    a.every(
      (row) => Array.isArray(row) && row.length === n && row.every(valid),
    );
  const entries = Object.entries(bySource ?? {});
  if (
    seconds !== 7200 ||
    !Array.isArray(damage) ||
    damage.length !== n ||
    !damage.every(valid) ||
    !square(transfers) ||
    !entries.length ||
    entries.some(
      ([k, v]) => (k !== "curse" && !directSkills.includes(k)) || !square(v),
    )
  )
    throw Error("invalid report");
  return transfers.map((row, i) => {
    const d = damage[i],
      rates = [];
    if (row.reduce((sum, v) => sum + v, 0) > d + 1e-6)
      throw Error("invalid total");
    row.forEach((v, j) => {
      let total = 0;
      for (const [source, matrix] of entries) {
        const value = matrix[i][j];
        if (!value) continue;
        if (!d || i === j || !owns(members[j], source))
          throw Error("invalid source");
        total += value;
        // The full matrix includes aura damage, but it stays with the dealer.
        // Do not renormalize the remaining sources to that larger total.
        if (Object.hasOwn(labels, source))
          rates.push({ j, source, rate: value / d });
      }
      if (Math.abs(total - v) > 1e-6 || (v && (!d || i === j)))
        throw Error("invalid transfer");
    });
    return rates;
  });
}

// Retain only the accumulated amounts per player pair and effect when
// configurations change. Do not apply the next estimate to an earlier wave.
function transfersFor(task, damage) {
  const amounts = new Map(task.saved);
  if (!task.rates) {
    for (const [name, offset] of task.offsets)
      if (damage(name) < offset) throw Error("counter reset");
    return amounts;
  }
  task.rates.forEach((rates, i) => {
    const from = task.names[i];
    const delta = damage(from) - (task.offsets.get(from) ?? 0);
    if (!Number.isFinite(delta) || delta < 0) throw Error("counter reset");
    let cumulative = 0,
      given = 0;
    for (const { j, source, rate } of rates) {
      const to = task.names[j];
      cumulative += delta * rate;
      // Rounding cumulative shares prevents two providers taking the same point.
      const amount = Math.min(delta, Math.round(cumulative)) - given;
      if (amount <= 0) continue;
      given += amount;
      const key = JSON.stringify([from, to, source]);
      amounts.set(key, {
        from,
        to,
        source,
        amount: amount + (amounts.get(key)?.amount ?? 0),
      });
    }
  });
  return amounts;
}

export function allocateCredit(view, task, zh) {
  const players = view.players.map((p) => ({
    ...p,
    rawDamage: p.damage,
    rawDps: p.dps,
    creditGiven: 0,
    creditAdded: 0,
    creditLines: [],
  }));
  const rows = new Map(
    players.filter((p) => !p.synthetic).map((p) => [p.name, p]),
  );
  if (task.names.some((name) => !rows.has(name))) return null;
  const amounts = transfersFor(task, (name) => rows.get(name)?.rawDamage);
  for (const { from, to, source, amount } of amounts.values()) {
    const dealer = rows.get(from),
      provider = rows.get(to);
    if (!dealer || !provider) return null;
    const label = labels[source][zh ? 0 : 1];
    dealer.creditGiven += amount;
    provider.creditAdded += amount;
    dealer.creditLines.push({ name: to, label, amount: -amount });
    provider.creditLines.push({ name: from, label, amount });
  }
  for (const p of rows.values()) {
    if (!p.creditAdded && !p.creditGiven) continue;
    const own = p.rawDamage - p.creditGiven;
    if (own < 0) return null;
    p.damage = own + p.creditAdded;
    p.dps = view.elapsed >= 1 ? p.damage / view.elapsed : 0;
    const parts = (p.breakdown || []).map((b) => ({
      ...b,
      value: p.rawDamage ? (b.value * own) / p.rawDamage : 0,
    }));
    if (p.creditAdded)
      parts.push({
        source: "damage-credit",
        label: zh ? "增伤部分（估算）" : "Damage boost (est.)",
        value: p.creditAdded,
      });
    p.breakdown = parts
      .map((b) => ({
        ...b,
        ps: view.elapsed >= 1 ? b.value / view.elapsed : 0,
        pct: p.damage ? (100 * b.value) / p.damage : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }
  return players;
}

let active;
export function resetCredit() {
  active = null;
}

async function schedule(input) {
  const { names, members, zone, id, damage, run } = input;
  const old = active?.id === id ? active : null;
  const key = JSON.stringify([
    zone?.hrid,
    zone?.difficultyTier,
    names
      .map((name, i) => [name, members[i]])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  ]);
  if (old?.key === key) return;
  const task = {
    ...input,
    key,
    template: members.some((m) => !m.build),
    saved: new Map(),
    offsets: new Map(),
  };
  active = task;
  try {
    const enabled = members.some(
      (m) => m.curse > 0 || m.skills.some((s) => Object.hasOwn(labels, s.hrid)),
    );
    if (!names.length || (names.length < 2 && !old)) return;
    if (
      names.length > 5 ||
      names.some((n) => !n) ||
      new Set(names).size !== names.length ||
      !zone ||
      members.some((m) => m.role < 0)
    ) {
      task.status = enabled ? "missing" : null;
      return;
    }
    if (old && !damage) {
      task.status = enabled || old.status ? "missing" : null;
      return;
    }
    if (damage) {
      if (old) {
        task.saved = transfersFor(old, damage);
        if (task.saved.size && old.template) task.template = true;
      }
      task.offsets = new Map(names.map((n) => [n, damage(n)]));
    }
    if (!enabled || names.length < 2) {
      if (task.saved.size) task.status = "ready";
      return;
    }
    task.status = "pending";
    const result = await run(
      { members, zone, directSkills },
      () => active === task,
    );
    if (active !== task) return;
    task.rates = creditRates(result.stats, members);
    task.status = "ready";
  } catch {
    task.status = "failed";
  }
}

export function startCredit(
  id,
  battle,
  classes,
  party,
  weaponOf,
  run = simulateParty,
  damage,
) {
  if (!id) return;
  try {
    const units = battle.players ?? [];
    const names = units.map((u) => u.character?.name || u.name);
    const previous = active?.id === id ? active : null;
    const members = units.map((unit, i) => {
      const name = names[i];
      return member(
        unit,
        name,
        classes[name],
        weaponOf,
        previous?.members[previous.names.indexOf(name)],
      );
    });
    return schedule({
      id,
      names,
      members,
      zone: zoneFor(battle, party),
      weaponOf,
      run,
      damage,
    });
  } catch {
    resetCredit();
  }
}

// Only updates associated with a current party member are eligible. The
// preparation field in battle_updated is the NEXT action, not a completed cast.
export function updateCredit(id, name, unit, cls) {
  if (!active || active.id !== id || !name) return;
  const i = active.names.indexOf(name);
  if (i < 0 || !unit || unit.hideWearableItems) return;
  const members = active.members.slice();
  const old = members[i];
  members[i] = member(unit, name, cls ?? roles[old.role], active.weaponOf, old);
  return schedule({ ...active, members, status: null, rates: null });
}

export function confirmCreditSkill(id, name, hrid, level, slotNumber) {
  if (
    !active ||
    active.id !== id ||
    !directSkills.includes(hrid) ||
    !Number.isSafeInteger(level) ||
    level < 1
  )
    return;
  const i = active.names.indexOf(name);
  if (i < 0) return;
  const members = active.members.slice(),
    old = members[i];
  const was = old.skills.find((s) => s.hrid === hrid);
  const slot = slotIndex(hrid, slotNumber) ?? was?.slot;
  if (!validSlot(hrid, slot) || (was?.level === level && was.slot === slot))
    return;
  const skills = old.skills.filter(
    (s) => s.hrid !== hrid && (slot == null || s.slot !== slot),
  );
  skills.push({ hrid, level, slot });
  members[i] = { ...old, build: undefined, skills };
  return schedule({ ...active, members, status: null, rates: null });
}

export function getCreditView(view, zh = runtime.config.isZH) {
  if (
    !view.current ||
    view.type !== "combat" ||
    !active?.status ||
    active.id !== view.combatId
  )
    return null;
  const { status, template } = active;
  if (status !== "ready") return { status, template };
  try {
    const players = allocateCredit(view, active, zh);
    return { status: players ? "ready" : "missing", players, template };
  } catch {
    return { status: "missing", template };
  }
}
