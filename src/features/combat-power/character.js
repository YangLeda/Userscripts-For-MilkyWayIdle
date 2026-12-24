import { runtime } from "../../core/runtime.js";

const LEVELS = [
  "stamina",
  "intelligence",
  "attack",
  "defense",
  "melee",
  "ranged",
  "magic",
];
const EQUIPMENT = new Set([
  "head",
  "body",
  "legs",
  "feet",
  "hands",
  "main_hand",
  "two_hand",
  "off_hand",
  "pouch",
  "neck",
  "earrings",
  "ring",
  "back",
  "charm",
  "belt",
  "trinket",
]);

function roleFor(weapon) {
  const stats = weapon.combatStats;
  const twoHanded = weapon.type === "/equipment_types/two_hand";
  switch (stats?.combatStyleHrids?.[0]) {
    case "/combat_styles/magic":
      if (stats.damageType === "/damage_types/water") return "water";
      if (stats.damageType === "/damage_types/fire") return "fire";
      if (stats.damageType === "/damage_types/nature") return "nature";
      break;
    case "/combat_styles/slash":
      return twoHanded ? "slasher" : "sword";
    case "/combat_styles/smash":
      return stats.primaryTraining === "/skills/defense" ? "shield" : "mace";
    case "/combat_styles/stab":
      return "spear";
    case "/combat_styles/ranged":
      return twoHanded ? "bow" : "crossbow";
  }
  return null;
}

function readGear(wearable, items) {
  if (!items) return { error: "missing" };
  const equipment = {};
  let weapon;
  for (const [location, raw] of Object.entries(wearable)) {
    const item = raw?.currentItem ?? raw;
    if (!item?.itemHrid || item.count === 0) continue;
    const key = item.itemLocationHrid ?? raw.itemLocationHrid ?? location;
    if (typeof key !== "string" || !key.startsWith("/item_locations/"))
      continue;
    const slot = key.slice("/item_locations/".length);
    if (!EQUIPMENT.has(slot)) continue;
    const isWeapon = slot === "main_hand" || slot === "two_hand";
    const detail = items[item.itemHrid]?.equipmentDetail;
    const target = isWeapon ? "weapon" : slot;
    if (
      !detail ||
      detail.type !== "/equipment_types/" + slot ||
      equipment[target]
    )
      return { error: "unsupported" };
    const enhancementLevel = Number(
      item.enhancementLevel ?? raw.enhancementLevel ?? 0,
    );
    if (!Number.isSafeInteger(enhancementLevel) || enhancementLevel < 0)
      return { error: "unsupported" };
    equipment[target] = { itemHrid: item.itemHrid, enhancementLevel };
    if (isWeapon) weapon = detail;
  }
  if (!weapon) return { error: "weapon" };
  if (weapon.type === "/equipment_types/two_hand" && equipment.off_hand)
    return { error: "unsupported" };
  const role = roleFor(weapon);
  if (!role) return { error: "unsupported" };
  return { equipment, role };
}

function readLevels(skills) {
  if (!Array.isArray(skills)) return null;
  const levels = {};
  for (const name of LEVELS) {
    const entry = skills.find((s) => s?.skillHrid === "/skills/" + name);
    const level = Number(entry?.level);
    if (!Number.isSafeInteger(level) || level < 1) return null;
    levels[name] = level;
  }
  return levels;
}

// Character abilities include learned but unequipped skills. The game sends
// slot 1 for the special, 2–5 for normal skills, and 0 for unequipped skills.
export function selfAbilities(state) {
  const learned = state.initData_characterAbilities;
  if (learned != null && !Array.isArray(learned)) return null;
  if (learned?.some((entry) => entry?.slotNumber != null))
    return learned.filter((entry) => entry?.slotNumber > 0);
  if (!Array.isArray(state.initData_combatAbilities))
    return learned?.length === 0 ? [] : null;
  return state.initData_combatAbilities.map((ability) => {
    const current = learned?.find(
      (a) => a?.abilityHrid === ability?.abilityHrid,
    );
    return current ? { ...ability, level: current.level } : ability;
  });
}

function readAbilities(equipped, details) {
  if (!Array.isArray(equipped) || (!details && equipped.length))
    return { error: "missing" };
  const abilities = Array.from({ length: 5 }, () => ({
    abilityHrid: "",
    level: 1,
  }));
  const seen = new Set();
  // Compact combatUnit snapshots may omit slotNumber. Reserve explicit slots
  // first and use the snapshot order for any remaining normal skills.
  const ordered = equipped
    .filter(Boolean)
    .sort(
      (a, b) => Number(a.slotNumber == null) - Number(b.slotNumber == null),
    );
  for (const entry of ordered) {
    const { abilityHrid } = entry;
    const level = Number(entry.level);
    if (!abilityHrid || !Number.isSafeInteger(level) || level < 1)
      return { error: "missing" };
    const detail = details[abilityHrid];
    if (!detail || seen.has(abilityHrid)) return { error: "unsupported" };
    const special = Boolean(detail.isSpecialAbility);
    const index =
      entry.slotNumber != null
        ? Number(entry.slotNumber) - 1
        : special
          ? 0
          : abilities.findIndex((a, i) => i > 0 && !a.abilityHrid);
    if (
      !Number.isInteger(index) ||
      !abilities[index] ||
      abilities[index].abilityHrid ||
      special !== (index === 0)
    )
      return { error: "unsupported" };
    abilities[index] = { abilityHrid, level };
    seen.add(abilityHrid);
  }
  return { abilities };
}

function roomLevels(rooms) {
  const result = {};
  for (const [key, room] of Object.entries(rooms ?? {})) {
    const hrid = room?.houseRoomHrid ?? room?.roomHrid ?? room?.hrid ?? key;
    const level = Number(room?.level ?? room);
    if (
      typeof hrid === "string" &&
      hrid.startsWith("/house_rooms/") &&
      Number.isSafeInteger(level) &&
      level > 0
    )
      result[hrid] = level;
  }
  return result;
}

function completedAchievements(records) {
  const result = {};
  for (const [key, record] of Object.entries(records ?? {})) {
    const hrid = record?.achievementHrid ?? record?.hrid ?? key;
    if (
      typeof hrid === "string" &&
      hrid.startsWith("/achievements/") &&
      (record === true || (record?.isCompleted ?? record?.completed) === true)
    )
      result[hrid] = true;
  }
  return result;
}

function guildLevels(source, details) {
  if (!source) return {};
  const guildId =
    source.guildId === undefined
      ? source.sharableCharacter?.guildId
      : source.guildId;
  if (guildId === null || guildId === 0) return {};
  // Profiles publish effective levels. The owner's purchased levels are
  // capped separately by the level of the corresponding guild shrine.
  const effective =
    source.guildBuffLevelMap ?? source.sharableCharacter?.guildBuffLevelMap;
  const result = {};
  for (const [key, entry] of Object.entries(
    effective ?? source.characterGuildBuffMap ?? {},
  )) {
    const hrid = entry?.guildBuffHrid ?? entry?.hrid ?? key;
    const detail = details?.[hrid];
    if (
      typeof hrid !== "string" ||
      !hrid.startsWith("/guild_buffs/") ||
      detail?.isCombat === false
    )
      continue;
    let level = Number(entry?.level ?? entry?.currentLevel ?? entry);
    if (!effective) {
      const building = source.guildBuildingLevelMap?.[detail?.shrineHrid];
      level = Math.min(level, Number(building?.level ?? building ?? 0));
    }
    if (Number.isSafeInteger(level) && level > 0) result[hrid] = level;
  }
  return result;
}

function readTalismans(raw, aggregate) {
  if (raw != null && !Array.isArray(raw)) return { error: "unsupported" };
  const characterTalismans = [];
  const slots = new Set();
  for (const item of raw ?? []) {
    if (!item || !(item.slotIndex > 0)) continue;
    const { slotIndex, talismanTypeHrid, modifiers } = item;
    if (!Number.isInteger(slotIndex) || slots.has(slotIndex))
      return { error: "unsupported" };
    slots.add(slotIndex);
    if (!talismanTypeHrid) return { error: "missing" };
    if (talismanTypeHrid !== "/talisman_types/combat") continue;
    if (
      !Array.isArray(modifiers) ||
      modifiers.some(
        (line) =>
          !line?.hrid || !Number.isSafeInteger(line.grade) || line.grade < 1,
      )
    )
      return { error: "missing" };
    if (
      modifiers.length > 4 ||
      new Set(modifiers.map((line) => line.hrid)).size !== modifiers.length
    )
      return { error: "unsupported" };
    characterTalismans.push({
      slotIndex,
      talismanTypeHrid,
      modifiers: modifiers.map(({ hrid, grade }) => ({ hrid, grade })),
    });
  }
  // The conversion layer applies belt multipliers once to the raw lines.
  if (!characterTalismans.length && aggregate && !raw?.length) {
    if (
      typeof aggregate !== "object" ||
      Array.isArray(aggregate) ||
      !Object.values(aggregate).every(Number.isFinite)
    )
      return { error: "unsupported" };
    return { talismanCombatStats: { ...aggregate } };
  }
  return { characterTalismans };
}

/** Read only the active build. Never fill a shared profile from the owner. */
export function readCombatCharacter(profile = null) {
  const state = runtime.state;
  if (typeof profile !== "object" || Array.isArray(profile))
    return { error: "missing" };
  if (
    profile &&
    (profile.hideWearableItems || profile.wearableItemMap === null)
  )
    return { error: "hidden" };
  const wearable = profile
    ? profile.wearableItemMap
    : state.currentEquipmentMap;
  if (!wearable || typeof wearable !== "object") return { error: "missing" };
  const levels = readLevels(
    profile ? profile.characterSkills : state.initData_characterSkills,
  );
  if (!levels) return { error: "missing" };
  const gear = readGear(wearable, state.initData_itemDetailMap);
  if (gear.error) return gear;
  const loadout = readAbilities(
    profile ? profile.equippedAbilities : selfAbilities(state),
    state.initData_abilityDetailMap,
  );
  if (loadout.error) return loadout;
  const talismans = readTalismans(
    profile
      ? (profile.slottedTalismans ?? profile.characterTalismans)
      : state.initData_characterTalismans,
    profile ? profile.talismanCombatStats : state.initData_talismanCombatStats,
  );
  if (talismans.error) return talismans;
  const { role, equipment } = gear;
  return {
    role,
    config: {
      id: "1",
      name: role,
      selected: true,
      levels,
      equipment,
      abilities: loadout.abilities,
      triggerMap: {},
      food: [],
      drinks: [],
      houseRooms: roomLevels(
        profile
          ? (profile.characterHouseRoomMap ?? profile.houseRooms)
          : state.initData_characterHouseRoomMap,
      ),
      achievements: completedAchievements(
        profile
          ? (profile.characterAchievements ?? profile.achievements)
          : state.initData_characterAchievements,
      ),
      guildBuffs: guildLevels(
        profile ?? state.combatGuild,
        state.initData_guildBuffDetailMap,
      ),
      ...talismans,
    },
  };
}
