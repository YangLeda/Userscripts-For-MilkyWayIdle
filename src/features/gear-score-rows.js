import { runtime } from "../core/runtime.js";

// Only the two equipment-dependent rows are private. A missing shrine has
// a different placeholder from hidden gear and must not be shown as zero.
export function gearScoreRows(scores, kind, renderRow, hidden = false) {
  const combat = kind === "battle";
  const values = scores[kind];
  const zh = runtime.config.isZH;
  const format = runtime.api.formatScore;
  const visible = (value) => (hidden ? "-" : format(value));
  const secondary = combat
    ? [zh ? "技能：" : "Abilities: ", visible(values.abilities)]
    : [zh ? "工具：" : "Tools: ", visible(values.tools)];
  const shrine = combat
    ? zh
      ? "战斗神龛："
      : "Combat shrine: "
    : zh
      ? "生活神龛："
      : "Skilling shrine: ";
  return [
    [zh ? "房屋：" : "House: ", format(values.house)],
    secondary,
    [zh ? "装备：" : "Equipment: ", visible(values.equipment)],
    [shrine, Number.isFinite(values.shrine) ? format(values.shrine) : "—"],
  ]
    .map(([label, value]) => renderRow(label, value))
    .join("");
}
