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

// Score indices are attack, defense, healing, offensive and defensive support.
// The chart goes clockwise from healing. Keep each color tied to its score.
const order = [2, 1, 4, 3, 0];
const colors = ["#ff9284", "#75b8ff", "#67e3be", "#ffc772", "#b9a5ff"];
const offenseRim = 30,
  defenseRim = 20;
const positions = [
  [153, 14],
  [266, 89],
  [218, 201],
  [88, 201],
  [40, 89],
];
const axes = order.map((_, i) => {
  const angle = (i * 2 * Math.PI) / 5;
  return [Math.sin(angle), -Math.cos(angle)];
});
const center = [153, 119];
function point(index, scale) {
  return axes[index].map((v, k) => center[k] + v * 76 * scale);
}
function points(vertices) {
  return vertices
    .map((pair) => pair.map((v) => Number(v.toFixed(4))).join(","))
    .join(" ");
}

// Split each edge at its midpoint. The five regions paint exactly the area
// enclosed by the score outline, including when vertices meet at zero.
function sectors(vertices, opacity) {
  return vertices
    .map((v, i) => {
      const midpoint = (j) => v.map((x, k) => (x + vertices[j % 5][k]) / 2);
      const region = [center, midpoint(i + 4), v, midpoint(i + 1)];
      return `<polygon points="${points(region)}" fill="${colors[order[i]]}" fill-opacity="${opacity}"/>`;
    })
    .join("");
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
  // Overlay the attack caption with a native disclosure. It follows the
  // SVG viewBox at every width and works on touch and keyboard without hover.
  return `<details class="mwi-power-estimate" style="display:block">
    <summary aria-label="${isZH ? "查看攻击估算说明" : "Explain estimated attack"}" title="${description}" style="position:absolute;display:block;left:0;top:32%;width:26%;height:18%;min-height:30px;cursor:pointer;list-style:none;outline-offset:1px"></summary>
    <div style="position:absolute;left:0;top:52%;z-index:1;box-sizing:border-box;max-width:100%;padding:7px 9px;border:1px solid #836855;border-radius:6px;background:#192739;color:#ffe4cc;font-size:.78rem;line-height:1.4">${description}</div>
  </details>`;
}

function radar({ values, raw, partial, partialMaps }, role, isZH) {
  const labels = axisLabels(isZH);
  // The personal axes compare to a class reference, but support values are
  // percentages of team DPS and mitigation. Only clamp the drawn radius.
  const maximum = Math.max(
    100,
    Math.ceil(Math.max(...values.slice(0, 3)) / 25) * 25,
  );
  const rims = [maximum, maximum, maximum, offenseRim, defenseRim];
  const outline = axes.map((_, i) => point(i, 1));
  const vertices = order.map((metric, i) =>
    point(i, Math.min(1, values[metric] / rims[metric])),
  );
  const scores = values.map((v, i) =>
    i < 3
      ? (partial && i === 0 ? "≈" : "") + format(v)
      : format(v) + "%" + (v - rims[i] > 1e-9 ? " ↑" : ""),
  );
  const accessible = order
    .map((metric) => labels[metric] + " " + scores[metric])
    .join(" · ");
  const personalScale = (isZH ? "个人 " : "Personal ") + "0 – " + maximum;
  const range = (i) => "0–" + rims[i] + "%";
  const scales =
    personalScale +
    " · " +
    labels[3] +
    " " +
    range(3) +
    " · " +
    labels[4] +
    " " +
    range(4);
  const layers = [5, 4, 3, 2, 1]
    .map(
      (i) =>
        `<polygon points="${points(axes.map((_, k) => point(k, i / 5)))}" stroke="${i === 5 ? "#68809d" : "#40566d"}" stroke-width="${i === 5 ? 1 : 0.7}" fill="none"/>`,
    )
    .join("");
  function spokes(vertices, active) {
    return vertices
      .map(
        ([x, y], i) =>
          `<line x1="153" y1="119" x2="${x.toFixed(4)}" y2="${y.toFixed(4)}" stroke="${active ? colors[order[i]] : "#51667b"}" stroke-width="${active ? 0.95 : 0.75}"/>`,
      )
      .join("");
  }
  const captions = positions
    .map(([x, y], slot) => {
      const i = order[slot];
      const details =
        i < 3
          ? ""
          : `<title>${isZH ? "实际变化" : "Actual change"} ${format(Number.isFinite(raw?.[i]) ? raw[i] : values[i])}%</title>`;
      return `<g transform="translate(${x} ${y})">${details}
      <text font-size="${isZH ? 13 : 12.5}" font-weight="600" fill="${colors[i]}">${labels[i]}</text>
      <text y="18" font-size="16" font-weight="700" fill="#f4f9ff">${scores[i]}</text>
    </g>`;
    })
    .join("");
  return `<div style="position:relative"><svg class="mwi-power-radar" role="img" aria-label="${role} · ${accessible} · ${scales}" viewBox="0 0 306 228" style="display:block;width:100%;height:auto;overflow:visible;font-family:inherit;font-variant-numeric:tabular-nums">
    <g stroke-linejoin="round" aria-hidden="true">
      ${sectors(outline, 0.065)}${layers}${spokes(outline, false)}
      ${sectors(vertices, 0.48)}${spokes(vertices, true)}
      <polygon class="mwi-power-outline" points="${points(vertices)}" fill="none" stroke="#e2f3ff" stroke-width="1.25"/>
    </g>
    <g text-anchor="middle" aria-hidden="true">${captions}</g>
    <text x="302" y="14" text-anchor="end" fill="#a8bcd0" font-size="10.5">${personalScale}</text>
    <g font-size="10.5" fill="#b6c6db" aria-hidden="true">
      <text x="98" y="182" text-anchor="end">${range(3)}</text>
      <text x="208" y="182">${range(4)}</text>
    </g>
  </svg>${partial ? estimateNote(partialMaps, isZH) : ""}</div>`;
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
        "辅助以星座神殿 T1 固定十人队带木桩为参照，最低 0 分。↑ 表示超出外圈。",
        "100 ×（队友总 DPS ÷ 参照 DPS − 1）",
        "100 ×（1 − 全队承伤 ÷ 参照承伤）",
      ]
    : [
        "Your class reference is level 200 with +20 gear. Attack and defense use per-map ratios. Golem Cave, Twilight Zone, Infernal Abyss and Dragon Planet T3 count for 12.5% each, Constellation Temple T1 for 50%.",
        "100 × √(weighted DPS ratio)",
        "100 × weighted effective HP ratio",
        "Effective HP = (max HP + effective self-healing in 60 seconds) × pre-mitigation damage ÷ damage taken",
        "100 × HPS to four allies ÷ reference HPS",
        "Support uses ten allies and a dummy in Constellation Temple T1 as the reference. Minimum score is 0. ↑ marks values beyond the rim.",
        "100 × (allies’ total DPS ÷ reference DPS − 1)",
        "100 × (1 − team damage taken ÷ reference damage taken)",
      ];
  const row = (i, value) =>
    `<div style="margin-top:5px"><strong style="color:${colors[i]}">${labels[i]}</strong> ${value}</div>`;
  return `${personal}${row(0, attack)}${row(1, defense)}<div style="color:#afc3d8">${hp}</div>${row(2, healing)}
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
  return `<div class="mwi-power" style="display:block;box-sizing:border-box;min-width:0;width:100%;max-width:345px;margin:3px auto 6px;border:1px solid #34475e;border-radius:8px;background:radial-gradient(ellipse at 50% 45%,#192f46 0%,#101b2b 70%);padding:7px 9px;color:#eaf4ff;text-align:left;line-height:1.2;white-space:normal;overflow-wrap:anywhere">
    <div style="display:flex;flex-wrap:wrap;align-items:center;gap:3px 7px;margin-bottom:5px;font-size:.88rem;font-weight:700;color:#f2f7ff">
      ${role}
      <small style="font-size:.67rem;font-weight:600;line-height:1.3;color:#8eeee1;background:#1a3b42;border-radius:3px;padding:1px 5px">${isZH ? "模拟" : "Simulated"}</small>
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
    if (request.html !== html) container.innerHTML = html;
    request.html = html;
    if (errorFor(result)) requests.delete(container);
  })();
  return request.promise;
}
