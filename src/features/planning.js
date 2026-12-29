import { getGameSpriteHref } from "../core/game-assets.js";
import { planningStyles } from "./planning-styles.js";
import { itemName } from "../core/localization.js";
import { getLocalizedEntityName } from "../core/game-localization.js";
import { runtime } from "../core/runtime.js";
import {
  findCharacterManagementLoadoutTab,
  findPanelShell,
  makeCharacterTab,
  watchCharacterTabs,
} from "./character-tabs.js";

const TAB_ID = "mwitools-planning-tab";
const PANEL_ID = "mwitools-procurement-host";
const ASSET_TAB_ID = "mwitools-asset-history-tab";
const procurement = runtime.api.procurement;
const planning = runtime.api.planning;

function t(zh, en) {
  return runtime.config.isZH ? zh : en;
}

function wholeNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return new Intl.NumberFormat(runtime.config.isZH ? "zh-CN" : "en-US", {
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.ceil(numeric - 1e-9)));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function tail(value) {
  return (
    String(value ?? "")
      .split("/")
      .at(-1)
      ?.replaceAll("_", " ") ?? "—"
  );
}

function houseName(hrid) {
  const english = runtime.state.initData_houseRoomDetailMap?.[hrid]?.name;
  return getLocalizedEntityName("houseRoom", hrid, {
    fallback: english || tail(hrid),
  });
}

function currentHouseLevel(hrid) {
  const map = runtime.state.initData_characterHouseRoomMap ?? {};
  return Math.max(
    0,
    Number(
      map[hrid]?.level ??
        Object.values(map).find((house) => house?.houseRoomHrid === hrid)
          ?.level,
    ) || 0,
  );
}

function maxHouseLevel(hrid) {
  const levels = Object.keys(
    runtime.state.initData_houseRoomDetailMap?.[hrid]?.upgradeCostsMap ?? {},
  )
    .map(Number)
    .filter((level) => Number.isFinite(level));
  return levels.length ? Math.max(...levels) : 0;
}

function goalLabel(goal) {
  return goal.kind === "house"
    ? houseName(goal.targetHrid)
    : itemName(goal.targetHrid);
}

function houseCandidates() {
  return Object.entries(runtime.state.initData_houseRoomDetailMap ?? {})
    .filter(([hrid]) => maxHouseLevel(hrid) > 0)
    .map(([hrid, detail]) => ({
      hrid,
      name: houseName(hrid),
      skillHrid: detail?.skillHrid,
      sortIndex: Number(detail?.sortIndex) || Number.MAX_SAFE_INTEGER,
    }))
    .sort(
      (left, right) =>
        left.sortIndex - right.sortIndex || left.name.localeCompare(right.name),
    );
}

function icon(hrid, label, kind = "items") {
  const href = getGameSpriteHref(kind, hrid);
  if (!href)
    return `<span class="up-initial" aria-hidden="true">${escapeHtml(label[0])}</span>`;
  return `<svg class="up-icon" aria-hidden="true"><use href="${escapeHtml(href)}"></use></svg>`;
}

function goalIcon(goal) {
  return goal.kind === "house"
    ? icon(
        runtime.state.initData_houseRoomDetailMap?.[goal.targetHrid]?.skillHrid,
        goalLabel(goal),
        "skills",
      )
    : icon(goal.targetHrid, goalLabel(goal));
}

function option(value, label, current) {
  return `<option value="${escapeHtml(value)}" ${value === current ? "selected" : ""}>${escapeHtml(label)}</option>`;
}

function policyOptions(value, { material = false, craft = false } = {}) {
  const options = [
    ["train", t("火车模式", "Train mode")],
    ["chain", t("全链条制作", "Full chain")],
    ["single", t("单步制作", "One step")],
    ["buy", t("直接购买", "Buy")],
  ];
  if (material) options.unshift(["inherit", t("跟随目标", "Follow goal")]);
  return options
    .filter(([key]) => !(craft && key === "buy"))
    .map(([key, label]) => option(key, label, value))
    .join("");
}

function actionButton(action, label, text = label, disabled = false) {
  return `<button type="button" data-action="${action}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" ${disabled ? "disabled" : ""}>${escapeHtml(text)}</button>`;
}

function startEditor(host, kind, itemHrid) {
  const editor = host.querySelector(".up-editor");
  const house = kind === "house";
  const rooms = house
    ? houseCandidates().filter(
        (room) => currentHouseLevel(room.hrid) < maxHouseLevel(room.hrid),
      )
    : [];
  if (house && !rooms.length) {
    editor.textContent = t("没有可升级的房屋", "No available upgrades");
    return;
  }
  const label = house ? t("房屋升级", "Upgrade room") : itemName(itemHrid);
  editor.innerHTML = `
   <form class="up-edit">
    <div class="up-line"><strong>${house ? "" : icon(itemHrid, label)} ${escapeHtml(label)}</strong>
    ${actionButton("cancel", t("取消", "Cancel"), "×")}</div>
    <div class="up-line">
     ${
       house
         ? `<select class="up-room" aria-label="${t("房屋", "Room")}">${rooms.map((r) => option(r.hrid, r.name)).join("")}</select>`
         : `<select class="up-mode" aria-label="${t("目标类型", "Goal type")}">
     ${option("craft", t("再制作", "Make more"))}${option("item", t("持有至", "Own at least"))}</select>`
     }
     <label>${house ? t("升至", "To Lv.") : t("数量", "Quantity")}
      <input type="number" min="1" step="1" value="1" required class="up-amount">
     </label>
     <button class="up-main" type="submit">${t("加入计划", "Add to plan")}</button>
    </div>
    <div class="up-line up-default" ${house ? "" : "hidden"}>
     <label>${t("新目标默认方式", "Default for new goals")}
      <select>${policyOptions(planning.getDefaultPolicy(house ? "house" : "item"))}</select>
     </label>
    </div>
    <div role="alert"></div>
   </form>`;
  const form = editor.querySelector("form");
  const amount = form.querySelector("input");
  const room = form.querySelector(".up-room");
  const goalType = form.querySelector(".up-mode");
  const defaults = form.querySelector(".up-default");
  const policy = defaults.querySelector("select");
  if (goalType)
    goalType.onchange = () => {
      defaults.hidden = goalType.value === "craft";
    };
  function setRoom() {
    amount.min = String(currentHouseLevel(room.value) + 1);
    amount.max = String(maxHouseLevel(room.value));
    amount.value = String(
      planning
        .getGoals()
        .find((g) => g.kind === "house" && g.targetHrid === room.value)
        ?.target ?? amount.min,
    );
  }
  if (house) {
    room.onchange = setRoom;
    setRoom();
  }
  editor.querySelector('[data-action="cancel"]').onclick = () =>
    editor.replaceChildren();
  form.onsubmit = (event) => {
    event.preventDefault();
    const target = amount.valueAsNumber;
    if (!Number.isSafeInteger(target) || target <= 0) return;
    const mode = house ? "house" : goalType.value;
    if (mode !== "craft" && policy.value !== planning.getDefaultPolicy(mode)) {
      planning.setDefaultPolicy(mode, policy.value);
    }
    const result =
      mode === "craft"
        ? planning.addCraftGoal(
            runtime.api.resolveProductionActionByItemHrid(itemHrid),
            target,
            { units: true, itemHrid },
          )
        : planning.upsertGoal({
            kind: mode,
            targetHrid: house ? room.value : itemHrid,
            target,
          });
    if (!result) {
      form.querySelector('[role="alert"]').textContent = t(
        "未找到可用配方",
        "Recipe unavailable",
      );
      return;
    }
    editor.replaceChildren();
    renderUnifiedGoals(host);
  };
  amount.focus();
  amount.select();
}

function renderGoal(goal, index, all, result, overrides, open) {
  const isHouse = goal.kind === "house",
    craft = goal.kind === "craft";
  const current = isHouse
    ? currentHouseLevel(goal.targetHrid)
    : craft
      ? goal.progress
      : procurement.getInventoryCount(goal.targetHrid);
  const done = current >= goal.target;
  const caption = isHouse
    ? t("等级", "Level")
    : craft
      ? t("已制作", "Made")
      : t("持有", "Owned");
  const title = goalLabel(goal);
  const settings = result.nodes.flatMap((node) => {
    if (node.itemHrid === goal.targetHrid) return [];
    const sources = node.branches.filter((b) => b.goalId === goal.id);
    if (!sources.length) return [];
    const key = node.itemHrid,
      label = itemName(key);
    const amount = sources.reduce((total, src) => total + src.remaining, 0);
    const choices = new Set(sources.map((s) => s.policy));
    const decision =
      amount <= 0
        ? t("已备齐", "Ready")
        : choices.size > 1
          ? t("混合", "Mixed")
          : choices.has("buy")
            ? t("购买", "Buy")
            : node.recipeKind === "exchange"
              ? t("商店兑换", "Shop")
              : t("自制", "Make");
    return [
      `<label class="up-material">${icon(key, label)}<span>${escapeHtml(label)}
   <small>${decision}${amount > 0 ? " ×" + wholeNumber(amount) : ""}</small></span>
   <select data-material="${escapeHtml(key)}" aria-label="${escapeHtml(label)}">${policyOptions(overrides?.[key] ?? "inherit", { material: true })}</select></label>`,
    ];
  });
  const info = goal.enabled
    ? done
      ? t("已完成", "Done")
      : `${caption} ${wholeNumber(current)}/${wholeNumber(goal.target)}`
    : t("暂停备料", "Paused");
  const goalType = isHouse
    ? t("目标等级", "Level")
    : craft
      ? t("制作总数", "Total to make")
      : t("持有目标", "Stock target");
  return `<div class="up-goal" data-index="${index}" data-paused="${!goal.enabled}">
  <div class="up-line">
   <label class="up-caption"><input type="checkbox" data-enabled aria-label="${escapeHtml(t("本次备料", "Include") + " · " + title)}" ${goal.enabled ? "checked" : ""}>
   ${goalIcon(goal)}<span>${escapeHtml(title)}<small>${info}</small></span></label>
   <label class="up-target"><span>${goalType}</span><input type="number" data-target required step="1" min="${craft ? Math.max(1, current) : 1}" ${isHouse ? `max="${maxHouseLevel(goal.targetHrid)}"` : ""} value="${goal.target}"></label>
  </div>
  <div class="up-line up-tools">
   <select data-policy aria-label="${escapeHtml(t("制作方式", "Policy") + " · " + title)}">${policyOptions(goal.policy, { craft })}</select>
   <div class="up-buttons">
    ${actionButton("up", t("上移", "Move up"), "↑", !index)}
    ${actionButton("down", t("下移", "Move down"), "↓", index === all.length - 1)}
    ${actionButton("remove", t("删除目标", "Remove goal"), "×")}
   </div>
  </div>
  ${settings.length ? `<details ${open ? "open" : ""}><summary>${t("材料来源", "Material sources")} · ${settings.length}</summary>${settings.join("")}</details>` : ""}
 </div>`;
}

function mountGoals(host) {
  host.dataset.character = procurement.activeCharacterId;
  host.innerHTML = `<style>${planningStyles}</style>
 <div class="up-panel">
  <div class="up-line up-heading">
   <strong>${t("本次计划", "Plan")}</strong>
   <div class="up-buttons">
   ${actionButton("craft", t("＋ 制作", "＋ Craft"))}
   ${actionButton("house", t("＋ 房屋", "＋ Room"))}
   </div>
  </div>
  <div class="up-editor"></div><div class="up-list"></div><div class="up-materials"></div>
 </div>`;
  const panel = host.querySelector(".up-panel");
  const goalFor = (target) =>
    planning.getGoals()[Number(target.closest("[data-index]")?.dataset.index)];
  panel.onclick = (event) => {
    const btn = event.target.closest("button[data-action]");
    if (!btn) return;
    const op = btn.dataset.action;
    if (op === "craft")
      return runtime.api.pickUnifiedItem?.({
        filter: (id) => planning.isCraftableItem(id),
        onSelect: (id) => startEditor(host, "craft", id),
      });
    if (op === "house") return startEditor(host, "house");
    const goal = goalFor(btn);
    if (!goal) return;
    if (op === "remove") planning.removeGoal(goal.id);
    else if (op === "up" || op === "down")
      planning.moveGoal(goal.id, op === "up" ? -1 : 1);
    renderUnifiedGoals(host);
  };
  panel.onchange = (event) => {
    const el = event.target;
    const goal = goalFor(el);
    if (!goal) return;
    if (el.hasAttribute("data-enabled"))
      planning.updateGoal(goal.id, { enabled: el.checked });
    else if (el.hasAttribute("data-policy"))
      planning.setGoalPolicy(goal.id, el.value);
    else if (el.dataset.material)
      planning.setNodePolicy(goal.id, el.dataset.material, el.value);
    else if (el.hasAttribute("data-target")) {
      if (!el.validity.valid || !Number.isSafeInteger(el.valueAsNumber)) {
        el.value = goal.target;
        return;
      }
      planning.updateGoal(goal.id, { target: el.valueAsNumber });
    }
    renderUnifiedGoals(host);
  };
}

export function renderUnifiedGoals(host) {
  if (!host) return;
  if (
    !host.querySelector(".up-panel") ||
    host.dataset.character !== procurement.activeCharacterId
  )
    mountGoals(host);
  const list = host.querySelector(".up-list");
  const goals = planning.getGoals(),
    result = planning.calculate();
  const overrides = procurement.getPlanningData().overrides;
  const open = new Set(
    [...list.querySelectorAll("details[open]")].map(
      (el) => el.closest("[data-index]").dataset.index,
    ),
  );
  const html =
    goals
      .map((goal, i) =>
        renderGoal(
          goal,
          i,
          goals,
          result,
          overrides[goal.id],
          open.has(String(i)),
        ),
      )
      .join("") ||
    `<p class="up-empty">${t("添加制作或房屋目标，购物车会合并计算缺料。", "Add a craft or room to calculate shared shortages.")}</p>`;
  // Never replace a draft field when an unrelated inventory tick arrives.
  const active = host.getRootNode().activeElement;
  const draft =
    active?.matches("[data-target]") && list.contains(active) ? active : null;
  if (list.upMarkup !== html) {
    const prior = draft?.closest("[data-index]").dataset.index;
    list.innerHTML = html;
    list.upMarkup = html;
    if (draft) {
      const next = list.querySelector(`[data-index="${prior}"] [data-target]`);
      if (next && draft.defaultValue === next.defaultValue) {
        next.value = draft.value;
        next.focus({ preventScroll: true });
      }
    }
  }
  const materials = host.querySelector(".up-materials");
  const rows = result.materials;
  const text = rows
    .map((row) => {
      const label = itemName(row.itemHrid);
      const need = row.remainingShortage;
      return `<div class="up-material">${icon(row.itemHrid, label)}<span>${escapeHtml(label)}
    <small>${t("需求", "Need")} ${wholeNumber(row.required)} · ${t("可用", "Available")} ${wholeNumber(row.availableInventory)}</small></span>
    <span class="up-balance">${need > 0 ? `${row.purchasable ? t("待买", "Buy") : t("缺少", "Missing")} ${wholeNumber(need)}` : t("已备齐", "Ready")}</span></div>`;
    })
    .join("");
  const warning = result.warnings.length
    ? t(
        "部分配方不可用或存在循环，请检查材料来源。",
        "Check unavailable or cyclic recipes.",
      )
    : "";
  const summary =
    `<small role="alert">${warning}</small>` +
    (text
      ? `<details ${materials.querySelector("details")?.open ? "open" : ""}><summary>${t("全部用料", "All materials")} · ${rows.length}</summary>${text}</details>`
      : "");
  if (materials.upMarkup !== summary) {
    materials.innerHTML = summary;
    materials.upMarkup = summary;
  }
}

export function renderUnifiedTrain(host) {
  if (!host) return;
  const { steps, warnings } = planning.calculate();
  const active = runtime.api.getUnifiedTrainState?.();
  const current = active?.steps?.[active.index];
  const disabled = runtime.settings.settingsMap.semiAutoTrain?.isTrue === false;
  let buttons = "";
  if (disabled) buttons = actionButton("enable", t("启用火车", "Enable train"));
  else if (current)
    buttons =
      actionButton("resume", t("返回当前站", "Current stop")) +
      actionButton("stop", t("停止火车", "Stop train"));
  else
    buttons = actionButton(
      "start",
      t("启动火车", "Start train"),
      undefined,
      !steps.length || !!warnings.length,
    );
  const stations = steps
    .map((step, i) => {
      const queued =
        step.kind === "exchange"
          ? 0
          : Math.min(
              step.actionCount,
              runtime.api.getUnifiedQueuedCount?.(step.id) ?? 0,
            );
      const label = itemName(step.itemHrid);
      const hint =
        step.kind === "exchange"
          ? t("商店", "Shop")
          : queued
            ? t(`已入队 ${queued}`, `${queued} queued`)
            : t("制作", "Craft");
      return `<div class="up-stop" data-current="${current?.outputHrid === step.itemHrid}"><b>${i + 1}</b>${icon(step.itemHrid, label)}
   <span>${escapeHtml(label)} <strong>×${wholeNumber(step.actionCount)}</strong><small>${hint}</small></span></div>`;
    })
    .join("");
  const markup = `<style>${planningStyles}</style><div class="up-panel">
  <div class="up-line up-heading"><strong>${t("火车制作", "Train")} · ${steps.length}</strong><div class="up-buttons">${buttons}</div></div>
  <div class="up-route">${stations || `<small>${t("当前没有待制作步骤", "No pending production steps")}</small>`}</div>
 </div>`;
  if (host.upMarkup === markup) return;
  host.upMarkup = markup;
  host.innerHTML = markup;
  host.onclick = async (event) => {
    switch (event.target.closest("button")?.dataset.action) {
      case "enable":
        await runtime.settings.set("semiAutoTrain", true);
        renderUnifiedTrain(host);
        break;
      case "start":
        runtime.api.startUnifiedTrain?.(planning.calculate().steps);
        break;
      case "resume":
        runtime.api.returnToUnifiedTrain?.();
        break;
      case "stop":
        runtime.api.stopUnifiedTrain?.();
        break;
    }
  };
}

// The character tab is only a shortcut. It must never hide the game's
// character page or mount an independent copy of the planning editor.
export function createPlanningUi({ scope }) {
  let tab = null;
  const ensureMounted = () => {
    const loadout = findCharacterManagementLoadoutTab();
    const asset = document.getElementById(ASSET_TAB_ID);
    const anchor =
      asset?.parentElement === loadout?.parentElement ? asset : loadout;
    if (!anchor || !findPanelShell(anchor)) {
      tab?.remove();
      tab = null;
      return;
    }
    if (tab?.isConnected && tab.previousElementSibling === anchor) return;
    tab?.remove();
    tab = makeCharacterTab(anchor, TAB_ID, PANEL_ID, t("规划", "Planning"));
    tab.tabIndex = 0;
    tab.removeAttribute("aria-selected");
    tab.onclick = async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (
        !runtime.api.openUnifiedPanel &&
        runtime.settings.get("procurementAssistant") === false
      ) {
        if (
          !window.confirm(
            t(
              "需要启用购物车与采购才能查看计划，是否启用？",
              "Enable Shopping cart & procurement to view your plans?",
            ),
          )
        )
          return;
        await runtime.settings.set("procurementAssistant", true);
      }
      runtime.api.openUnifiedPanel?.("plans", true);
    };
    anchor.insertAdjacentElement("afterend", tab);
  };
  ensureMounted();
  watchCharacterTabs(scope, ensureMounted);
  return {
    destroy() {
      tab?.remove();
      tab = null;
    },
  };
}

Object.assign(runtime.api, { renderUnifiedGoals, renderUnifiedTrain });
runtime.features.register({
  id: "planningPage",
  setting: "planningPage",
  scope: "character",
  initialize({ scope }) {
    const ui = createPlanningUi({ scope });
    return () => ui.destroy();
  },
});
