// Only fixed, localized labels and validated numbers are interpolated into markup.
const roles = {
  water: ["水法", "Water mage"],
  fire: ["火法", "Fire mage"],
  nature: ["自然", "Nature mage"],
  sword: ["剑", "Sword"],
  mace: ["锤", "Mace"],
  spear: ["枪", "Spear"],
  bow: ["弓", "Bow"],
  crossbow: ["弩", "Crossbow"],
  shield: ["盾", "Shield"],
  slasher: ["双手刀", "Two-handed blade"],
};
const messages = {
  hidden: [
    "装备已隐藏，无法模拟。",
    "Equipment is hidden. Simulation unavailable.",
  ],
  weapon: ["未找到可用的战斗武器。", "No combat weapon equipped."],
  missing: [
    "缺少战斗数据，暂时无法模拟。",
    "Missing combat data. Simulation unavailable.",
  ],
  unsupported: ["暂不支持这套配置。", "Simulation unavailable for this setup."],
  resource: [
    "战斗模拟资源缺失或校验失败，请重新安装脚本。",
    "Missing or invalid combat data. Reinstall the userscript.",
  ],
  failed: [
    "模拟失败，请收起后重试。",
    "Simulation failed. Close and reopen to retry.",
  ],
  loading: ["正在模拟战斗…", "Simulating combat…"],
};

export const combatPowerIcon = `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" style="flex:none;vertical-align:middle;float:none">
  <polygon points="10,1 19,7.5 15.5,18 4.5,18 1,7.5" stroke="#76edda" stroke-width="1.3" fill="#69ead6" fill-opacity=".12" stroke-linejoin="round"/>
  <polygon points="10,5 15,9 13,14.5 7,14.5 5,9" fill="#76edda" fill-opacity=".8"/>
</svg>`;

function statusHtml(reason, isZH) {
  const message = Object.hasOwn(messages, reason)
    ? messages[reason]
    : messages.failed;
  return `<div class="mwi-power-status" role="status" style="font-size:.8rem;line-height:1.45;padding:5px 3px 8px;color:#b8c7dc;white-space:normal;overflow-wrap:anywhere">${message[isZH ? 0 : 1]}</div>`;
}

function errorFor(result) {
  if (result?.error) return result.error;
  if (!Object.hasOwn(roles, result?.role)) return "unsupported";
  const values = result.values;
  if (
    !Array.isArray(values) ||
    values.length !== 5 ||
    !Array.from(values).every((v) => Number.isFinite(v) && v >= 0)
  )
    return "missing";
  return null;
}

const axes = Array.from({ length: 5 }, (_, i) => {
  const angle = (i * 2 * Math.PI) / 5;
  return [Math.sin(angle), -Math.cos(angle)];
});
function point(index, scale) {
  return axes[index].map((v, k) =>
    ((k ? 119 : 153) + v * 76 * scale).toFixed(2),
  );
}
function polygon(scale) {
  return axes.map((_, i) => point(i, scale).join(",")).join(" ");
}

function axisLabels(isZH) {
  return isZH
    ? ["攻击", "防御", "治疗", "进攻辅助", "防御辅助"]
    : [
        "Attack",
        "Defense",
        "Healing",
        "Offensive support",
        "Defensive support",
      ];
}

function radar(values, raw, role, isZH) {
  const labels = axisLabels(isZH);
  // Clockwise from healing. Keep offense on the left and defense on the right,
  // with each personal score above its team counterpart.
  const order = [2, 1, 4, 3, 0];
  const positions = [
    [153, 14],
    [266, 89],
    [218, 201],
    [88, 201],
    [40, 89],
  ];
  const maximum = Math.max(100, Math.ceil(Math.max(...values) / 25) * 25);
  const vertices = order.map((metric, i) => point(i, values[metric] / maximum));
  const format = (value) =>
    value === 0 ? "0" : value.toFixed(Math.abs(value) >= 1000 ? 0 : 2);
  const accessible = order
    .map((metric) => labels[metric] + " " + format(values[metric]))
    .join(" · ");
  const layers = [5, 4, 3, 2, 1]
    .map(
      (i) =>
        `<polygon points="${polygon(i / 5)}" stroke="${i === 5 ? "#657b96" : "#41516a"}" stroke-width="${i === 5 ? 1.25 : 1}" fill="#5889ae" fill-opacity=".045" />`,
    )
    .join("");
  const spokes = axes
    .map((_, i) => {
      const [x, y] = point(i, 1);
      return `<line x1="153" y1="119" x2="${x}" y2="${y}" stroke="#4d627b"/>`;
    })
    .join("");
  const ticks = [1, 2, 3, 4]
    .map(
      (i) =>
        `<text x="148" y="${122 - (76 * i) / 5}">${(maximum * i) / 5}</text>`,
    )
    .join("");
  const points = vertices
    .map(
      ([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="3.1" fill="#ffdaa3" stroke="#1d2a3c" stroke-width="1.35"/>`,
    )
    .join("");
  const captions = positions
    .map(([x, y], slot) => {
      const i = order[slot];
      const label = labels[i];
      const details =
        i < 3
          ? ""
          : `<title>${isZH ? "实际变化" : "Actual change"} ${format(Number.isFinite(raw?.[i]) ? raw[i] : values[i])}%</title>`;
      return `<g transform="translate(${x} ${y})">${details}
      <text font-size="${isZH ? 13 : 12.5}" font-weight="600" fill="#b7c9df">${label}</text>
      <text y="18" font-size="17" font-weight="750" fill="#f4f9ff">${format(values[i])}</text>
    </g>`;
    })
    .join("");
  return `<svg class="mwi-power-radar" role="img" aria-label="${role} · ${accessible}" viewBox="0 0 306 228" style="display:block;width:100%;height:auto;overflow:visible;font-family:inherit;font-variant-numeric:tabular-nums">
    <g stroke-linejoin="round" aria-hidden="true">${layers}${spokes}
      <polygon points="${vertices.map((p) => p.join(",")).join(" ")}" fill="#54e4ce" fill-opacity=".28" stroke="#69ead6" stroke-width="2.35"/>
      <g font-size="9.5" fill="#a8bcd0" text-anchor="end" stroke="#162437" stroke-width="2" paint-order="stroke">${ticks}</g>${points}
    </g>
    <g text-anchor="middle" aria-hidden="true">${captions}</g>
    <text x="302" y="14" text-anchor="end" fill="#a8bcd0" font-size="11.5">0 – ${maximum}</text>
  </svg>`;
}

function methodHtml(isZH) {
  const labels = axisLabels(isZH);
  const [personal, maps, attack, defense, healing, support, offense, guard] =
    isZH
      ? [
          "前三项各以本职业 200 级、装备 +20 的参照为 100 分，可超过 100 分。",
          "攻击和防御先逐图除以本职业同图参照，再加权。石头、暮光、地狱、巨龙 T3 各占 12.5%，星座神殿 T1 占 50%。",
          "关闭特殊技能。攻击分 = 100 × √(加权 DPS 比值)。",
          "有效承伤 =（生命值 + 60 秒有效自疗）× 减免前伤害 ÷ 实际承伤。加权比值乘 100。",
          "对四名持续缺血队友的总 HPS ÷ 参照 HPS × 100。",
          "辅助只测星座神殿 T1。你替换木桩加入固定的十人队，直接伤害和治疗归零。每 1% 计 1 分，负值按 0 分。",
          "十名队友总 DPS 的提升幅度。",
          "全队承伤的降幅，包含你自己。",
        ]
      : [
          "The first three scores can exceed 100. Each uses a level 200 build with +20 gear for your class as its 100-point reference.",
          "Attack and defense use ratios to your class reference on each map. Golem Cave, Twilight Zone, Infernal Abyss and Dragon Planet T3 count for 12.5% each, Constellation Temple T1 for 50%.",
          "Special abilities are off. Score = 100 × √(weighted DPS ratio).",
          "Effective HP = (HP + effective self-healing in 60 seconds) × incoming damage before mitigation ÷ damage taken. Multiply the weighted ratio by 100.",
          "Total HPS delivered to four injured allies ÷ reference HPS × 100.",
          "Support uses Constellation Temple T1. You replace a dummy alongside ten fixed allies, with your direct damage and healing disabled. Each 1% earns 1 point, with a minimum of 0.",
          "Increase in the ten allies’ combined DPS.",
          "Reduction in damage taken by the entire team, including you.",
        ];
  const row = (i, value) =>
    `<div style="margin-top:5px"><strong style="color:#8eeee1">${labels[i]}</strong> ${value}</div>`;
  return `${personal}<div style="margin-top:5px">${maps}</div>${row(0, attack)}${row(1, defense)}${row(2, healing)}
    <div style="margin-top:7px;padding-top:7px;border-top:1px solid #324154">${support}</div>${row(3, offense)}${row(4, guard)}`;
}

// Keep the native help button outside the lazy simulation toggle.
export function attachCombatPowerHelp(toggle, isZH = true, open = false) {
  const title = isZH ? "五维评分方法" : "How combat scores work";
  const doc = toggle.ownerDocument;
  const heading = doc.createElement("div");
  heading.style.cssText = "display:flex;align-items:center;gap:3px;min-width:0";
  const method = doc.createElement("section");
  method.id = toggle.id + "Help";
  method.tabIndex = 0;
  method.setAttribute("aria-label", title);
  method.style.cssText =
    "box-sizing:border-box;width:345px;max-width:100%;max-height:min(52vh,26rem);overflow:auto;white-space:normal;overflow-wrap:anywhere;text-align:left;background:#111f30;color:#cbdced;margin:3px auto 6px;border:1px solid #34475e;border-radius:8px;padding:9px 11px;font-size:.8rem;line-height:1.5";
  const help = doc.createElement("button");
  help.type = "button";
  help.className = "mwi-power-help-toggle";
  help.style.cssText =
    "display:grid;place-items:center;flex:none;box-sizing:border-box;padding:0;width:20px;height:20px;min-width:0;min-height:0;border-radius:50%;border:1px solid #529996;color:#8eeee1;background:#163740;font:bold 13px/1 sans-serif;cursor:pointer;outline-offset:1px";
  help.title = title;
  help.setAttribute("aria-label", title);
  help.setAttribute("aria-controls", method.id);
  help.textContent = "?";
  toggle.before(heading, method);
  toggle.style.setProperty("width", "fit-content", "important");
  toggle.style.minWidth = "0";
  heading.append(toggle, help);
  function show(visible) {
    method.hidden = !visible;
    method.style.display = visible ? "block" : "none";
    help.setAttribute("aria-expanded", String(visible));
    if (visible && !method.hasChildNodes()) method.innerHTML = methodHtml(isZH);
  }
  show(open);
  help.addEventListener("click", (event) => {
    event.stopPropagation();
    show(method.hidden);
  });
  const close = (event) => {
    if (event.key !== "Escape" || method.hidden) return;
    event.stopPropagation();
    show(false);
    help.focus();
  };
  method.addEventListener("keydown", close);
  help.addEventListener("keydown", close);
}

export function combatPowerHtml(result, isZH = true) {
  const reason = errorFor(result);
  if (reason) return statusHtml(reason, isZH);
  const role = roles[result.role][isZH ? 0 : 1];
  const warning = isZH
    ? "战斗达到时限，攻击按已发生伤害估算。"
    : "Time limit reached. Attack is estimated from damage dealt so far.";
  return `<div class="mwi-power" style="display:block;box-sizing:border-box;min-width:0;width:100%;max-width:345px;margin:3px auto 6px;border:1px solid #34475e;border-radius:8px;background:radial-gradient(ellipse at 50% 45%,#192f46 0%,#101b2b 70%);padding:7px 9px;color:#eaf4ff;text-align:left;line-height:1.2;white-space:normal;overflow-wrap:anywhere">
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:3px 7px;margin-bottom:5px;font-size:.88rem;font-weight:700;color:#f2f7ff">
      ${role}
      <small style="font-size:.67rem;font-weight:600;line-height:1.3;color:#8eeee1;background:#1a3b42;border-radius:3px;padding:1px 5px">${isZH ? "模拟" : "Simulated"}</small>
    </div>
    ${radar(result.values, result.raw, role, isZH)}
    ${result.partial === true ? `<div style="font-size:.73rem;line-height:1.4;color:#ffcf8c;padding-top:4px">${warning}</div>` : ""}
  </div>`;
}

// A panel owns only its most recent request. Costs stay deferred until opened.
const requests = new WeakMap();
export function clearCombatPower(container) {
  requests.delete(container);
  container.removeAttribute("aria-busy");
  container.replaceChildren();
}

export function mountCombatPower(
  container,
  profile = null,
  { load, isZH = true, key = profile, refresh = false } = {},
) {
  const current = requests.get(container);
  if (profile?.hideWearableItems) {
    clearCombatPower(container);
    container.innerHTML = statusHtml("hidden", isZH);
    return Promise.resolve();
  }
  const same = current && current.key === key && current.isZH === isZH;
  if (same && !refresh) return current.promise;
  const request = { key, isZH, html: same ? current.html : null };
  requests.set(container, request);
  container.setAttribute("aria-busy", "true");
  if (!request.html) container.innerHTML = statusHtml("loading", isZH);
  const status = container.querySelector(".mwi-power-status");
  const progress = ({ percent } = {}) => {
    if (
      !status ||
      requests.get(container) !== request ||
      !Number.isFinite(percent)
    )
      return;
    const value = Math.round(Math.max(0, Math.min(100, percent)));
    if (request.percent === value) return;
    request.percent = value;
    status.textContent = `${messages.loading[isZH ? 0 : 1]} ${value}%`;
  };
  request.promise = (async () => {
    let result;
    try {
      result = await load(profile, progress);
    } catch {
      result = { error: "failed" };
    }
    if (requests.get(container) !== request) return;
    container.removeAttribute("aria-busy");
    if (!container.isConnected) {
      requests.delete(container);
      return;
    }
    const html = combatPowerHtml(result, isZH);
    if (request.html !== html) container.innerHTML = html;
    request.html = html;
    if (errorFor(result)) requests.delete(container);
  })();
  return request.promise;
}
