import { references } from "./reference.js";
export function scoreCombatPower(role, stats) {
  const ref = references[role];
  function ratio(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y <= 0)
      throw Error("missing");
    return x / y;
  }
  function weighted(values, base) {
    if (values.length !== 5) throw Error("missing");
    return base.reduce(
      (v, n, i) => v + ratio(values[i], n) * (i === 4 ? 0.5 : 0.125),
      0,
    );
  }
  const { attack, defense, heal, assistAttack: a, assistDefense: d } = stats;
  // A matched long-run reference replaces every attack sample, including
  // any incomplete ones. Only mark samples actually used in the score.
  const referenceAttack = stats.benchmarks?.attack;
  const partialMaps = referenceAttack
    ? []
    : attack.flatMap((row, map) => (row.timeouts > 0 ? [map] : []));
  const dps = referenceAttack
    ? ref.attack
    : attack.map((x) => ratio(x.damage, x.seconds));
  const capacity = stats.benchmarks?.defense
    ? ref.defense
    : defense.map(
        (x) => ratio(x.hp + x.heal, x.episodes) * ratio(x.raw, x.taken),
      );
  const hps = stats.benchmarks?.healing
    ? ref.healing
    : ratio(heal.healing, heal.seconds);
  const baseline = ratio(a.damage0, a.seconds0),
    candidate = ratio(a.damage1, a.seconds1);
  const raw = [
    100 * Math.sqrt(weighted(dps, ref.attack)),
    100 * weighted(capacity, ref.defense),
    100 * ratio(hps, ref.healing),
    100 * (ratio(candidate, baseline) - 1),
    100 * (1 - ratio(d.taken1, d.taken0)),
  ];
  if (!raw.every(Number.isFinite)) throw Error("missing");
  return {
    role,
    raw,
    values: raw.map((x) => Math.max(0, x)),
    dps,
    capacity,
    hps,
    baseline,
    candidate,
    taken0: d.taken0,
    taken1: d.taken1,
    partial: partialMaps.length > 0,
    partialMaps,
  };
}
