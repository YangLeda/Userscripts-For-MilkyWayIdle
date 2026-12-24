import { runtime } from "../../core/runtime.js";
import { readCombatCharacter } from "../combat-power/character.js";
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

function member(unit, name, cls, weaponOf) {
  const self = name === runtime.state.currentCharacterName;
  const { role, config } = readCombatCharacter(self ? null : unit);
  const live = weaponOf(unit);
  const weapon = live || config?.equipment.weapon.itemHrid;
  const build =
    weapon === config?.equipment.weapon.itemHrid ? config : undefined;
  const stats = unit.combatDetails?.combatStats ?? unit.combatStats;
  const item = runtime.state.initData_itemDetailMap?.[weapon]?.equipmentDetail;
  const cursed =
    weapon === "/items/cursed_bow" || weapon === "/items/cursed_bow_refined";
  // A cached class, a bow icon or an attack interval cannot prove curse ownership.
  const curse = cursed
    ? (item?.combatStats?.curse ?? (weapon.endsWith("_refined") ? 0.022 : 0.02))
    : !weapon && Number(stats?.curse) > 0 && Number(stats.curse) <= 1
      ? Number(stats.curse)
      : 0;
  const slasher = cls === "sword" && item?.type === "/equipment_types/two_hand";
  const id = curse ? "bow" : build ? role : slasher ? "slasher" : cls;
  return {
    role: roles.indexOf(id),
    build: role === id ? build : undefined,
    curse,
  };
}

// Convert the simulated part of each dealer's *inclusive* damage into shares.
// dotBonus is already in transfers. The diagonal is never redistributed.
export function bowRates({ seconds, damage, transfers }, members) {
  const n = members.length;
  if (seconds !== 7200 || damage?.length !== n || transfers?.length !== n)
    throw Error();
  return transfers.map((row, i) => {
    const d = damage[i];
    if (
      !Number.isFinite(d) ||
      d <= 0 ||
      row.length !== n ||
      row.reduce((s, x) => s + x, 0) > d
    )
      throw Error();
    return row.map((v, j) => {
      if (!Number.isFinite(v) || v < 0 || (v && (i === j || !members[j].curse)))
        throw Error();
      return v / d;
    });
  });
}

// Work on expendable view rows. Session counters, exports and history remain raw.
export function allocateBow(view, names, rates, zh) {
  const players = view.players.map((p) => ({
    ...p,
    rawDamage: p.damage,
    bowGiven: 0,
    bowAdded: 0,
    bowLines: [],
  }));
  const rows = names.map((name) =>
    players.find((p) => !p.synthetic && p.name === name),
  );
  if (rows.some((p) => !p)) return null;
  rows.forEach((from, i) => {
    // Round cumulative amounts so double bows cannot round up the same point.
    let sum = 0;
    rates[i].forEach((rate, j) => {
      if (!rate) return;
      sum += from.rawDamage * rate;
      const amount = Math.min(from.rawDamage, Math.round(sum)) - from.bowGiven;
      if (amount <= 0) return;
      from.bowGiven += amount;
      rows[j].bowAdded += amount;
      rows[j].bowLines.push({ name: from.name, amount });
    });
  });
  for (const p of rows) {
    if (!p.bowAdded && !p.bowGiven) continue;
    const own = p.rawDamage - p.bowGiven;
    p.damage = own + p.bowAdded;
    p.dps = view.elapsed >= 1 ? p.damage / view.elapsed : 0;
    const parts = (p.breakdown || []).map((b) => ({
      ...b,
      value: p.rawDamage ? (b.value * own) / p.rawDamage : 0,
    }));
    if (p.bowAdded)
      parts.push({
        source: "bow-curse",
        label: zh ? "弓诅咒增伤（估算）" : "Bow curse (est.)",
        value: p.bowAdded,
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
export function resetBow() {
  active = null;
}

export async function startBow(
  id,
  battle,
  classes,
  party,
  weaponOf,
  run = simulateParty,
) {
  if (!id) return;
  try {
    const units = battle.players ?? [];
    const names = units.map((u) => u.character?.name || u.name);
    const zone = zoneFor(battle, party);
    const members = units.map((u, i) =>
      member(u, names[i], classes[names[i]], weaponOf),
    );
    const key = JSON.stringify([
      names,
      zone?.hrid,
      zone?.difficultyTier,
      members,
    ]);
    // A session's counters span waves. Don't apply a changed party's rates
    // retrospectively to earlier damage, or re-run simulation on each wave.
    if (active?.id === id) {
      if (active.key === key || active.blocked) return;
      active = {
        id,
        blocked: true,
        status:
          active.status || members.some((m) => m.curse) ? "missing" : null,
      };
      return;
    }
    const task = (active = {
      id,
      key,
      names,
      template: members.some((m) => !m.build),
    });
    if (units.length < 2 || !members.some((m) => m.curse)) return;
    if (
      !zone ||
      units.length > 5 ||
      names.some((n) => !n) ||
      new Set(names).size !== names.length ||
      members.some((m) => m.role < 0)
    ) {
      task.status = "missing";
      return;
    }
    task.status = "pending";
    const result = await run({ members, zone });
    if (active !== task) return;
    task.rates = bowRates(result.stats, members);
    task.status = "ready";
  } catch {
    if (active?.id === id) active = { id, status: "failed", blocked: true };
  }
}

export function getBowView(view, zh = runtime.config.isZH) {
  if (
    !view.current ||
    view.type !== "combat" ||
    !active?.status ||
    active.id !== view.combatId
  )
    return null;
  const { status, template, names, rates } = active;
  if (status !== "ready") return { status, template };
  const players = allocateBow(view, names, rates, zh);
  return { status: players ? "ready" : "missing", players, template };
}
