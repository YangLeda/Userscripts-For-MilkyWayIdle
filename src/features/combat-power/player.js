// Keep this adapter in the same stat and slot order as scenarioPlayer in the simulator.
export function compileCombatPlayer(config, roleIndex, data) {
  const ally = data.allies[roleIndex];
  const { equipment = {} } = config;
  const slots = [
    "head",
    "body",
    "legs",
    "feet",
    "hands",
    "weapon",
    "off_hand",
    "pouch",
    "back",
    "neck",
    "earrings",
    "ring",
    "charm",
    "belt",
  ];
  function gearStat(slot, key) {
    const piece = equipment[slot];
    if (!piece?.itemHrid) return 0;
    const item = data.items[piece.itemHrid];
    const mult = data.multipliers[piece.enhancementLevel ?? 0];
    if (!item || !Number.isFinite(mult)) throw Error("unsupported");
    const base = item.base?.[key];
    return base ? base + mult * (item.bonus?.[key] ?? 0) : 0;
  }
  function talismanStats() {
    const stats = { ...config.talismanCombatStats };
    // Aggregates already include the belt bonus. Mixing them with raw stones
    // would count the same modifiers twice.
    if (config.characterTalismans?.length && Object.keys(stats).length)
      throw Error("unsupported");
    const beltPower = 1 + gearStat("belt", "talismanPower");
    const maxSlots = gearStat("belt", "talismanSlots");
    for (const stone of config.characterTalismans ?? []) {
      if (
        stone.talismanTypeHrid !== "/talisman_types/combat" ||
        !(stone.slotIndex >= 1 && stone.slotIndex <= maxSlots)
      )
        continue;
      for (const line of stone.modifiers) {
        const mod = data.modifiers[line.hrid];
        const amount = mod?.values[line.grade - 1] * beltPower;
        if (!Number.isFinite(amount)) throw Error("unsupported");
        for (const name of mod.keys) {
          const key = name[0].toLowerCase() + name.slice(1);
          stats[key] = mod.special
            ? Math.max(stats[key] ?? -Infinity, amount)
            : (stats[key] ?? 0) + amount;
        }
      }
    }
    // talismanAttackSpeed is an engine output slot. Both input formats use
    // attackSpeed. Reject unknown values instead of silently dropping them.
    for (const [key, value] of Object.entries(stats))
      if (
        key === "talismanAttackSpeed" ||
        !Object.hasOwn(ally.equipStats, key) ||
        !Number.isFinite(value)
      )
        throw Error("unsupported");
    return stats;
  }
  function permanentBuffs() {
    const merged = new Map();
    function add(buffs, level = 1) {
      if (!(level > 0)) return;
      for (const b of buffs ?? []) {
        const { uniqueHrid, typeHrid, duration } = b;
        const existing = merged.get(typeHrid) ?? {
          uniqueHrid,
          typeHrid,
          duration,
          flatBoost: 0,
          ratioBoost: 0,
        };
        existing.flatBoost +=
          b.flatBoost + (level - 1) * (b.flatBoostLevelBonus ?? 0);
        existing.ratioBoost +=
          b.ratioBoost + (level - 1) * (b.ratioBoostLevelBonus ?? 0);
        merged.set(typeHrid, existing);
      }
    }
    for (const [id, n] of Object.entries(config.houseRooms ?? {}))
      add(data.houses[id], n);
    for (const [id, n] of Object.entries(config.guildBuffs ?? {})) {
      const guild = data.guilds[id];
      if (guild) add(guild.buffs, Math.min(n, guild.max));
    }
    for (const { needs, buff } of data.tiers)
      if (needs.every((id) => config.achievements?.[id])) add([buff]);
    add([
      {
        uniqueHrid: "/buff_uniques/experience_moo_pass_buff",
        typeHrid: "/buff_types/wisdom",
        flatBoost: 0.05,
        ratioBoost: 0,
        duration: 0,
      },
    ]);
    add(data.community, 20);
    return [...merged.values()];
  }
  const levels = [
    "stamina",
    "intelligence",
    "attack",
    "melee",
    "defense",
    "ranged",
    "magic",
  ].map((k) => config.levels[k]);
  if (levels.some((n) => !Number.isInteger(n) || n <= 0))
    throw Error("missing");
  const weapon = equipment.weapon?.itemHrid;
  const w = data.items[weapon]?.base;
  if (!w?.combatStyleHrids?.[0]) throw Error("unsupported");
  const talismans = talismanStats();
  const equipStats = {};
  for (const key of Object.keys(ally.equipStats)) {
    equipStats[key] =
      slots.reduce((v, slot) => v + gearStat(slot, key), 0) +
      (key === "attackSpeed" ? 0 : (talismans[key] ?? 0));
  }
  equipStats.talismanAttackSpeed = talismans.attackSpeed ?? 0;
  const foodSlots = 1 + gearStat("pouch", "foodSlots");
  const drinkSlots = 1 + gearStat("pouch", "drinkSlots");
  const abilities = data.slots.map((required, i) => {
    const ability = config.abilities[i];
    const hrid = ability?.abilityHrid;
    if (!hrid || levels[1] < required) return null;
    const def = data.gameData.abilities[hrid];
    if (
      !def ||
      Boolean(def.isSpecialAbility) !== (i === 0) ||
      !Number.isInteger(ability.level) ||
      ability.level <= 0
    )
      throw Error("unsupported");
    return {
      hrid,
      level: ability.level,
      triggers: def.defaultCombatTriggers ?? [],
    };
  });
  return {
    hrid: "player1",
    levels,
    equipStats,
    combatStyleHrid: w.combatStyleHrids[0],
    damageType: w.damageType,
    attackInterval: gearStat("weapon", "attackInterval"),
    primaryTraining: w.primaryTraining ?? "",
    focusTraining:
      data.items[equipment.charm?.itemHrid]?.base?.focusTraining ?? "",
    foodSlots,
    drinkSlots,
    bulwark: weapon.includes("bulwark"),
    abilities,
    food: ally.food.map((v, i) => (i < foodSlots ? v : null)),
    drinks: ally.drinks.map((v, i) => (i < drinkSlots ? v : null)),
    permanentBuffs: permanentBuffs(),
    debuffOnLevelGap: 0,
    taskDamageEnabled: false,
  };
}
