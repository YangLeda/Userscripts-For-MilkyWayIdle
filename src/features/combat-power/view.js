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

function radar(values, raw, role, isZH) {
  const labels = isZH
    ? ["攻击", "防御", "治疗", "进攻辅助", "防御辅助"]
    : [
        "Attack",
        "Defense",
        "Healing",
        "Offensive support",
        "Defensive support",
      ];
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

export function combatPowerHtml(result, isZH = true) {
  const reason = errorFor(result);
  if (reason) return statusHtml(reason, isZH);
  const role = roles[result.role][isZH ? 0 : 1];
  const personal = isZH
    ? "攻击、防御、治疗以本职业满级为 100 分。"
    : "Attack, defense and healing use 100 as the full-level reference for this class.";
  const warning = isZH
    ? "战斗达到时限，攻击按已发生伤害估算。"
    : "Time limit reached. Attack is estimated from damage dealt so far.";
  const support = isZH
    ? "队友增伤或全队减伤每 1% 计 1 分，负值按 0 分。"
    : "Each 1% gain in ally DPS or reduction in team damage taken gives 1 point, with a minimum of 0.";
  const attack = isZH
    ? "攻击分按五图相对 DPS 加权后开平方换算。"
    : "Attack uses the square root of weighted relative DPS across five maps.";
  return `<div class="mwi-power" style="display:block;box-sizing:border-box;min-width:0;width:100%;max-width:345px;margin:3px auto 6px;border:1px solid #34475e;border-radius:8px;background:radial-gradient(ellipse at 50% 45%,#192f46 0%,#101b2b 70%);padding:7px 9px;color:#eaf4ff;text-align:left;line-height:1.2;white-space:normal;overflow-wrap:anywhere">
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:3px 7px;margin-bottom:5px;font-size:.88rem;font-weight:700;color:#f2f7ff">
      ${role}
      <small style="font-size:.67rem;font-weight:600;line-height:1.3;color:#8eeee1;background:#1a3b42;border-radius:3px;padding:1px 5px">${isZH ? "模拟" : "Simulated"}</small>
    </div>
    ${radar(result.values, result.raw, role, isZH)}
    <div style="padding-top:5px;border-top:1px solid #324154;font-size:.7rem;line-height:1.4;color:#afc2d9" title="${attack}">${personal}<br>${support}</div>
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
