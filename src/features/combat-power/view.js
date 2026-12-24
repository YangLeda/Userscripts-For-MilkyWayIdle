import { combatTemplates } from "./templates.js";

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
  <polygon points="10,1 1,13 19,13" stroke="#76edda" stroke-width="1.3" fill="#69ead6" fill-opacity=".18" stroke-linejoin="round"/>
  <path d="M1 16h15" stroke="#ffc772" stroke-width="1.5"/><path d="M1 19h10" stroke="#bfaaff" stroke-width="1.5"/>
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

// Follow the score array for data, independently of visual order.
const order = [2, 1, 0];
const colors = ["#ff997c", "#80c1ff", "#67e3be", "#ffc772", "#bfaaff"];
const center = [160, 146];
const axes = [
  [0, -84],
  [108, 42],
  [-108, 42],
];
const captions = [
  [160, 17],
  [268, 209],
  [52, 209],
];
function point(i, scale) {
  return axes[i].map((x, k) => center[k] + x * scale);
}
function points(vertices) {
  return vertices
    .map((pair) => pair.map((v) => Number(v.toFixed(4))).join(","))
    .join(" ");
}
function sectors(vertices, opacity) {
  return vertices
    .map((v, i) => {
      const mid = (j) => v.map((x, k) => (x + vertices[j % 3][k]) / 2);
      return `<polygon points="${points([center, mid(i + 2), v, mid(i + 1)])}" fill="${colors[order[i]]}" fill-opacity="${opacity}"/>`;
    })
    .join("");
}
function triangle(values, template, maximum) {
  const outline = axes.map((_, i) => point(i, 1));
  const plot = (series) =>
    order.map((metric, i) => point(i, series[metric] / maximum));
  const vertices = plot(values);
  const grid = [5, 4, 3, 2, 1]
    .map(
      (step) =>
        `<polygon points="${points(axes.map((_, i) => point(i, step / 5)))}" stroke="${step === 5 ? "#68809d" : "#40566d"}" stroke-width=".8" fill="none"/>`,
    )
    .join("");
  const spokes = (ends, active) =>
    ends
      .map(
        ([x, y], i) =>
          `<line x1="${center[0]}" y1="${center[1]}" x2="${x}" y2="${y}" stroke="${active ? colors[order[i]] : "#51667b"}" stroke-width=".85"/>`,
      )
      .join("");
  return `<g stroke-linejoin="round" aria-hidden="true">
    ${sectors(outline, 0.065)}${grid}${spokes(outline, false)}
    ${sectors(vertices, 0.5)}${spokes(vertices, true)}
    <polygon class="mwi-power-outline" points="${points(vertices)}" fill="none" stroke="#baf8ee" stroke-width="1.25"/>
    <polygon class="mwi-power-ghost" visibility="hidden" points="${points(plot(template))}" stroke="#e1edff" stroke-width="1.6" stroke-dasharray="4 3" fill="#d4e7ff" fill-opacity=".09"/>
  </g>`;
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

function format(value) {
  if (value === 0) return "0";
  if (Math.abs(value) < 0.01) return value > 0 ? "&lt;0.01" : "&gt;−0.01";
  return value.toFixed(Math.abs(value) >= 1000 ? 0 : 2);
}

function estimateNote(partialMaps, isZH) {
  const maps = isZH
    ? ["石头", "暮光", "地狱", "巨龙", "星座神殿"]
    : [
        "Golem Cave",
        "Twilight Zone",
        "Infernal Abyss",
        "Dragon Planet",
        "Constellation Temple",
      ];
  const list = maps
    .filter((_, i) => partialMaps?.includes(i))
    .join(isZH ? "、" : ", ");
  const description = isZH
    ? `${list}部分攻击样本未完成。DPS = 累计伤害 ÷ 实际交战时间。其他四项独立计算。`
    : `Some attack samples${list ? " in " + list : ""} were incomplete. DPS = damage dealt ÷ time in combat. The other four scores are calculated separately.`;
  // Keep the estimate disclosure separate from the attack comparison target.
  return `<details class="mwi-power-estimate" style="display:block">
    <summary aria-label="${isZH ? "查看攻击估算说明" : "Explain estimated attack"}" title="${description}" style="position:absolute;display:block;left:0;top:0;padding:4px;color:#ffbe96;font-size:.8rem;cursor:pointer;list-style:none;outline-offset:1px">≈ ${isZH ? "估算说明" : "Estimate"}</summary>
    <div style="position:absolute;left:0;top:10%;z-index:1;box-sizing:border-box;max-width:100%;padding:7px 9px;border:1px solid #836855;border-radius:6px;background:#192739;color:#ffe4cc;font-size:.78rem;line-height:1.4">${description}</div>
  </details>`;
}

function difference(value, reference, support, isZH) {
  // Subtract the displayed hundredths to keep the comparison checkable by eye.
  const delta =
    (Math.round(Number(value.toFixed(2)) * 100) - Math.round(reference * 100)) /
    100;
  const unit = support ? (isZH ? " 个百分点" : " pp") : isZH ? " 分" : " pts";
  return (
    (delta > 0 ? "+" : delta < 0 ? "−" : "") + Math.abs(delta).toFixed(2) + unit
  );
}

function radar({ values, raw, partial, partialMaps, role: job }, role, isZH) {
  const template = combatTemplates[job];
  const labels = axisLabels(isZH);
  const maximum = Math.max(
    100,
    Math.ceil(Math.max(...values.slice(0, 3), ...template.slice(0, 3)) / 25) *
      25,
  );
  const rims = [maximum, maximum, maximum, 30, 20];
  const top = isZH ? "头部参考" : "Top reference";
  const short = isZH ? top : "Ref.";
  const display = (v, i) =>
    format(v) + (i < 3 ? "" : "%" + (v - rims[i] > 1e-9 ? " ↑" : ""));
  const scores = values.map(
    (v, i) => (i === 0 && partial ? "≈" : "") + display(v, i),
  );
  const reference = template.map(display);
  const accessible = [...order, 3, 4]
    .map((i) => labels[i] + " " + scores[i])
    .join(" · ");
  const personalScale = (isZH ? "个人 " : "Personal ") + "0 – " + maximum;
  const range = (i) => "0–" + rims[i] + "%";
  const scales = [
    personalScale,
    ...[3, 4].map((i) => labels[i] + " " + range(i)),
  ].join(" · ");
  function metric(i, x, y, box, content) {
    const delta = difference(values[i], template[i], i >= 3, isZH);
    const caption =
      labels[i] +
      " " +
      scores[i] +
      " · " +
      top +
      " " +
      reference[i] +
      " · " +
      delta;
    return `<g transform="translate(${x} ${y})" role="button" tabindex="0" aria-pressed="false" aria-label="${caption}" data-metric="${i}" data-delta="${labels[i]}  ${delta}" style="cursor:pointer;outline-offset:1px">
      <rect ${box} rx="5" fill="${colors[i]}" fill-opacity="0"/>
      ${content}
    </g>`;
  }
  const individual = captions
    .map(([x, y], slot) => {
      const i = order[slot];
      return metric(
        i,
        x,
        y,
        'x="-50" y="-14" width="100" height="55"',
        `
      <text font-size="14" font-weight="600" fill="${colors[i]}">${labels[i]}</text>
      <text y="21" font-size="18" font-weight="700" fill="#f4f9ff">${scores[i]}</text>
      <text y="37" font-size="11.5" class="mwi-power-ghost" visibility="hidden" fill="#cfdef4">${short} ${reference[i]}</text>`,
      );
    })
    .join("");
  function bar(i, y) {
    const width = (v) => Number((310 * Math.min(1, v / rims[i])).toFixed(4));
    const change = Number.isFinite(raw?.[i]) ? raw[i] : values[i];
    return metric(
      i,
      5,
      y,
      'x="-5" y="-17" width="320" height="46"',
      `
      <title>${isZH ? "实际变化" : "Actual change"} ${format(change)}%</title>
      <text font-size="${isZH ? 14 : 11.5}" font-weight="600" fill="${colors[i]}">${labels[i]}</text>
      <text x="${isZH ? 186 : 222}" text-anchor="end" font-weight="700" font-size="${isZH ? 15 : 14}" fill="#f4f9ff">${scores[i]}</text>
      <text x="${isZH ? 64 : 106}" font-size="11" fill="#b9cce1">${range(i)}</text>
      <rect y="9" width="310" height="8" rx="2" fill="#2a4056"/>
      <rect class="mwi-power-bar" y="9" width="${width(values[i])}" height="8" rx="2" fill="${colors[i]}"/>
      <g class="mwi-power-ghost" visibility="hidden">
        <text x="310" text-anchor="end" fill="#cfdef4" font-size="11">${short} ${reference[i]}</text>
        <path d="M0 22H${width(template[i])}" stroke="#cedef5" stroke-width="3.5" stroke-dasharray="6 3"/>
      </g>`,
    );
  }
  return `<div style="position:relative">
    <svg class="mwi-power-radar" role="group" aria-label="${role} · ${accessible} · ${scales}" viewBox="0 0 320 360" style="display:block;width:100%;height:auto;overflow:visible;font-family:inherit;font-variant-numeric:tabular-nums">
      <text x="315" y="15" text-anchor="end" fill="#a8bcd0" font-size="11.5">${personalScale}</text>
      <g class="mwi-power-ghost" visibility="hidden" aria-hidden="true">
        <path d="M5 39h18" stroke="#cfdef4" stroke-width="1.6" stroke-dasharray="4 3"/>
        <text x="28" y="43" fill="#cfdef4" font-size="11.5">${top}</text>
      </g>
      ${triangle(values, template, maximum)}
      <g text-anchor="middle">${individual}</g>
      <path d="M5 256H315" stroke="#354960"/>
      ${bar(3, 278)}${bar(4, 328)}
    </svg>${partial ? estimateNote(partialMaps, isZH) : ""}
  </div>`;
}

// All interaction stays local to this rendering. Replacing a panel also
// releases its event listeners. Neither comparison nor focus starts a worker.
function bindComparison(panel) {
  const metrics = [...panel.querySelectorAll("[data-metric]")];
  const ghosts = panel.querySelectorAll(".mwi-power-ghost");
  const info = panel.querySelector(".mwi-power-comparison");
  const badge = panel.querySelector("small");
  const hint = info.textContent;
  let pinned = null;
  function show(target) {
    for (const ghost of ghosts)
      ghost.setAttribute("visibility", target ? "visible" : "hidden");
    for (const item of metrics) {
      item.firstElementChild.setAttribute(
        "fill-opacity",
        item === target ? ".13" : "0",
      );
      item.setAttribute("aria-pressed", String(item === pinned));
    }
    badge.hidden = Boolean(target);
    info.textContent = target?.dataset.delta ?? hint;
    info.style.color = target
      ? colors[Number(target.dataset.metric)]
      : "#b6c9df";
  }
  function toggle(item) {
    pinned = item === pinned ? null : item;
    show(pinned);
  }
  for (const item of metrics) {
    item.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "touch") show(item);
    });
    item.addEventListener("pointerleave", () => show(pinned));
    item.addEventListener("focus", () => show(item));
    item.addEventListener("blur", () => show(pinned));
    item.addEventListener("click", () => toggle(item));
    item.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!e.repeat) toggle(item);
      }
    });
  }
  panel.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    pinned = null;
    show(null);
    e.stopPropagation();
  });
}

function methodHtml(isZH) {
  const labels = axisLabels(isZH);
  const [personal, attack, defense, hp, healing, support, offense, guard] = isZH
    ? [
        "个人参照为本职业 200 级、全身 +20。攻击和防御逐图计算比值，石头、暮光、地狱、巨龙 T3 各占 12.5%，星座神殿 T1 占 50%。",
        "100 × √（加权 DPS 比值）",
        "100 × 加权有效生命比值",
        "有效生命 =（生命上限 + 60 秒有效自疗）× 减伤前伤害 ÷ 实际承伤",
        "100 × 四人总 HPS ÷ 参照 HPS",
        "辅助以星座神殿 T1 固定十人队带木桩为参照，最低 0 分。↑ 表示超出条形刻度。",
        "100 ×（队友总 DPS ÷ 参照 DPS − 1）",
        "100 ×（1 − 全队承伤 ÷ 参照承伤）",
      ]
    : [
        "Your class reference is level 200 with +20 gear. Attack and defense use per-map ratios. Golem Cave, Twilight Zone, Infernal Abyss and Dragon Planet T3 count for 12.5% each, Constellation Temple T1 for 50%.",
        "100 × √(weighted DPS ratio)",
        "100 × weighted effective HP ratio",
        "Effective HP = (max HP + effective self-healing in 60 seconds) × pre-mitigation damage ÷ damage taken",
        "100 × HPS to four allies ÷ reference HPS",
        "Support uses ten allies and a dummy in Constellation Temple T1 as the reference. Minimum score is 0. ↑ marks values beyond the bar scale.",
        "100 × (allies’ total DPS ÷ reference DPS − 1)",
        "100 × (1 − team damage taken ÷ reference damage taken)",
      ];
  const row = (i, value) =>
    `<div style="margin-top:5px"><strong style="color:${colors[i]}">${labels[i]}</strong> ${value}</div>`;
  return `${personal}${row(0, attack)}${row(1, defense)}<div style="color:#afc3d8">${hp}</div>${row(2, healing)}
    <div style="margin-top:7px;padding-top:7px;border-top:1px solid #324154">${support}</div>${row(3, offense)}${row(4, guard)}
    <div style="margin-top:7px;color:#b9cce1">${isZH ? "悬停或聚焦任意分数可对照五项。虚线为同职业头部参考。五项共用一套实战技能，光环和普通技能均为 100 级，精炼猎户腰带 +14，无符石。差值 = 当前 − 头部参考。点按固定，再次点按或按 Esc 收起。" : "Hover or focus a score to compare all five. Dashes show the top reference for this class. All five use one combat loadout with a level 100 aura and skills, refined Orion’s Belt +14 and no talismans. Difference = current − top reference. Tap to pin, tap again or press Esc to close."}</div>`;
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
  return `<div class="mwi-power" style="display:block;container-type:inline-size;box-sizing:border-box;min-width:0;width:100%;max-width:345px;margin:3px auto 6px;border:1px solid #34475e;border-radius:8px;background:radial-gradient(ellipse at 50% 45%,#192f46 0%,#101b2b 70%);padding:7px 9px;color:#eaf4ff;text-align:left;line-height:1.2;white-space:normal;overflow-wrap:anywhere">
    <div style="display:flex;align-items:center;gap:1.8cqi;min-height:1.2rem;margin-bottom:5px;font-size:min(.88rem,4.2cqi);font-weight:700;color:#f2f7ff">
      ${role}
      <small style="font-size:min(.67rem,3.25cqi);font-weight:600;line-height:1.3;color:#8eeee1;background:#1a3b42;border-radius:3px;padding:1px 1.3cqi">${isZH ? "模拟" : "Simulated"}</small>
      <span class="mwi-power-comparison" style="margin-left:auto;color:#b6c9df;font-size:min(.75rem,3.65cqi);font-weight:600;font-variant-numeric:tabular-nums">${isZH ? "头部参考" : "Top reference"}</span>
    </div>
    ${radar(result, role, isZH)}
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
    if (request.html !== html) {
      container.innerHTML = html;
      const panel = container.querySelector(".mwi-power");
      if (panel) bindComparison(panel);
    }
    request.html = html;
    if (errorFor(result)) requests.delete(container);
  })();
  return request.promise;
}
