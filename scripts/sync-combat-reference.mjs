// Rebuild only when the research snapshot or the five benchmark runs change.
// Usage: node scripts/sync-combat-reference.mjs /path/to/simulator [path/to/engine.wasm]
import { readFile, writeFile } from "node:fs/promises";
import { URL } from "node:url";
import { Buffer } from "node:buffer";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
import { format } from "prettier";
const root = process.argv[2];
if (!root)
  throw Error("Expected a simulator checkout with the 0.4.16 benchmark runs");
const read = async (file) =>
  JSON.parse(await readFile(path.join(root, file), "utf8"));
const deck = await read("work/five26/inputs/deck.json");
const scores = await read("work/skillmax/revised.json");
const meta = await read("work/skillmax/inputs/meta.json");
const finals = await read("work/skillmax/data/finals.json");
const data = await read("resources/game-data.json");
const gameData = await read("resources/native-game-data.json");
const folder = new URL("../src/features/combat-power/", import.meta.url);
const frames = deck.frames;
const maps = [
  "golem_cave",
  "twilight_zone",
  "infernal_abyss",
  "dragon_planet",
  "constellation_temple",
];
if (Object.keys(frames).join() !== maps.join() || scores.length !== 10)
  throw Error("Scenario mismatch");
for (const scene of Object.values(frames)) scene.players = [];
const rows = (obj, fn) =>
  Object.fromEntries(
    Object.entries(obj)
      .map(([k, v]) => [k, fn(v)])
      .filter(([, v]) => v),
  );
const items = rows(data.itemDetailMap, (item) => {
  const d = item.equipmentDetail;
  if (!d) return;
  return {
    type: d.type,
    base: d.combatStats,
    bonus: d.combatEnhancementBonuses,
  };
});
const buffs = (arr) =>
  arr.map(
    ({
      uniqueHrid,
      typeHrid,
      ratioBoost,
      flatBoost,
      ratioBoostLevelBonus,
      flatBoostLevelBonus,
      duration,
    }) => ({
      uniqueHrid,
      typeHrid,
      ratioBoost,
      flatBoost,
      ratioBoostLevelBonus,
      flatBoostLevelBonus,
      duration,
    }),
  );
const modifiers = rows(
  data.talismanModifierDetailMap,
  (v) =>
    v.targetHrid === "/talisman_modifier_targets/combat_stat" && {
      keys: v.keys,
      values: v.gradeValues,
      special: v.groupHrid === "/talisman_modifier_groups/special",
    },
);
const houses = rows(data.houseRoomDetailMap, (v) =>
  buffs([...(v.actionBuffs ?? []), ...(v.globalBuffs ?? [])]),
);
const guilds = rows(
  data.guildBuffDetailMap,
  (v) =>
    v.isCombat && {
      max: Math.min(
        data.guildShrineDetailMap[v.shrineHrid].maxLevel,
        Math.max(...Object.keys(v.levelCosts).map(Number)),
      ),
      buffs: buffs(v.buffs),
    },
);
const tiers = Object.values(data.achievementTierDetailMap).map((v) => ({
  needs: Object.values(data.achievementDetailMap)
    .filter((x) => x.tierHrid === v.hrid)
    .map((x) => x.hrid),
  buff: buffs([v.buff])[0],
}));
const community = buffs(
  ["experience", "combat_drop_quantity"].map(
    (x) => data.communityBuffTypeDetailMap["/community_buff_types/" + x].buff,
  ),
);
const allies = deck.players.slice(30, 40);
// Only exact matches reuse the long native runs. Different skills are separate
// for attack, defense, healing and support, even when the equipment is identical.
const anchors = scores.map((s, i) => {
  const {
    levels,
    equipStats,
    combatStyleHrid,
    damageType,
    attackInterval,
    bulwark,
    primaryTraining,
    focusTraining,
    foodSlots,
    drinkSlots,
    permanentBuffs,
  } = deck.players[10 + i];
  const skills = (index) =>
    deck.players[index + i].abilities.map((a) => a?.hrid ?? null);
  return {
    levels,
    equipStats,
    combatStyleHrid,
    damageType,
    attackInterval,
    bulwark,
    primaryTraining,
    focusTraining,
    foodSlots,
    drinkSlots,
    permanentBuffs,
    defense: skills(10),
    healing: skills(20),
  };
});
const payload = {
  anchors,
  gameData,
  frames,
  allies,
  items,
  houses,
  guilds,
  tiers,
  community,
  modifiers,
  multipliers: data.enhancementLevelTotalBonusMultiplierTable,
  slots: data.abilitySlotsLevelRequirementList.slice(1),
};
const refs = Object.fromEntries(
  scores.map((s, i) => {
    const role = deck.roles[i];
    const job = meta.jobs[finals[i][0]];
    const ref = Object.fromEntries(
      ["a", "d", "h"].map((k) => [k, s[k].ref.map((x) => x.value)]),
    );
    if (
      s.role !== role ||
      job.role !== i ||
      job.extra ||
      ref.a.length !== 5 ||
      ref.d.length !== 5 ||
      ref.h.length !== 1 ||
      Object.values(ref)
        .flat()
        .some((x) => !(x > 0))
    )
      throw Error(role);
    return [
      role,
      { attack: ref.a, defense: ref.d, healing: ref.h[0], skills: job.skills },
    ];
  }),
);
const write = async (file, content) =>
  writeFile(new URL(file, folder), await format(content, { parser: "babel" }));
const pack = (x) => gzipSync(x, { level: 9 }).toString("base64");
const comment =
  "// Generated by scripts/sync-combat-reference.mjs. Training snapshot 0.4.16, " +
  data.gameVersion +
  ".\n";
await write(
  "reference.js",
  comment + "export const references=" + JSON.stringify(refs) + ";",
);
const wasm = process.argv[3];
const file = new URL("snapshot.json", folder);
const binary = wasm
  ? await readFile(wasm)
  : gunzipSync(
      Buffer.from(JSON.parse(await readFile(file, "utf8")).engine, "base64"),
    );
if (!globalThis.WebAssembly.validate(binary)) throw Error("Invalid wasm");
if (binary.includes("/Users/") || binary.includes("/Volumes/"))
  throw Error("Build with remapped paths before embedding the engine");
const snapshot =
  JSON.stringify({
    engine: pack(binary),
    scenarios: pack(JSON.stringify(payload)),
  }) + "\n";
await writeFile(file, snapshot);
globalThis.console.log(
  "Snapshot SHA-256",
  createHash("sha256").update(snapshot).digest("base64"),
);
