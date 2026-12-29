import { runtime } from "../core/runtime.js";
import {
  getLocalizedEntityName,
  matchesGameTranslations,
} from "../core/game-localization.js";
import { createFrameScheduler } from "../core/frame-scheduler.js";

const STYLE_ID = "mwitools-semi-auto-train-style";
const CONTROL_CLASS = "mwi-train-controls";
const DETAIL_CLASS = "mwi-train-detail-modal";
const ACTIVE_INDICATOR_ID = "mwi-train-active-indicator";
const WIDE_WINDOW_CLASS = "mwi-train-window-wide";
const INPUT_SELECTOR =
  'div[class*="SkillActionDetail_maxActionCountInput"] input';
const PANEL_SELECTOR =
  'div[class*="SkillActionDetail_regularComponent"],div[class*="SkillActionDetail_skillActionDetail"]';
const LOADOUT_SELECTOR = '[class*="SkillActionDetail_loadoutDropdown"]';
const BUTTONS_SELECTOR = '[class*="SkillActionDetail_buttonsContainer"]';
const TRAIN_TIMEOUT_MS = 60_000;
const QUEUE_CONFIRMATION_TIMEOUT_MS = 15_000;
const ACTION_NAVIGATION_HANDLERS = [
  "handleGoToActionTypeDetail",
  "handleClickActionTypeDetail",
  "handleGoToActionType",
  "handleSelectActionType",
  "handleGoToActionDetail",
  "handleSelectAction",
  "handleClickAction",
  "handleGoToAction",
];

let activeTrain = null;
let scanScheduler = createFrameScheduler(scan);
let navigationRequestId = 0;

function shouldScanTrainMutations(records) {
  return records.some((record) => {
    const target =
      record.target?.nodeType === 1
        ? record.target
        : record.target?.parentElement;
    if (target?.closest?.(`.${CONTROL_CLASS},.mwi-train-toast`)) return false;
    if (target?.closest?.(PANEL_SELECTOR)) return true;
    return [...(record.addedNodes ?? []), ...(record.removedNodes ?? [])]
      .filter((node) => node?.nodeType === 1)
      .some(
        (node) =>
          node.matches?.(PANEL_SELECTOR) ||
          node.querySelector?.(PANEL_SELECTOR),
      );
  });
}

function t(zh, en) {
  return runtime.config.isZH ? zh : en;
}

function visible(element) {
  if (!element?.isConnected || element.hidden) return false;
  const style = globalThis.getComputedStyle?.(element);
  return style?.display !== "none" && style?.visibility !== "hidden";
}

function showToast(message) {
  document
    .querySelectorAll(".mwi-train-toast")
    .forEach((node) => node.remove());
  const toast = document.createElement("div");
  toast.className = "mwi-train-toast";
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
}

function addStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .${CONTROL_CLASS}{display:flex;min-width:0;max-width:100%;align-items:center;flex-wrap:wrap;justify-content:flex-end;gap:4px;margin-left:auto}
    .mwi-train-button{height:24px;padding:0 8px;border:1px solid rgba(144,166,235,.55);border-radius:4px;background:#282844;color:#e8e8ef;font:600 11px/1 Roboto,Arial,sans-serif;cursor:pointer;white-space:nowrap}
    .mwi-train-button:hover{filter:brightness(1.16)}
    .mwi-train-button:disabled{cursor:default;filter:none;opacity:.58}
    .mwi-train-button[data-kind="cancel"]{border-color:rgba(235,144,144,.55);background:#5c2a2a}
    .mwi-train-button[data-kind="cart"]{border-color:rgba(245,180,70,.65);background:#43351f}
    .mwi-train-cart-mode{height:20px;padding:0 6px;border:1px solid rgba(144,166,235,.45);border-radius:999px;background:#202033;color:#b8bfd8;font:600 10px/1 Roboto,Arial,sans-serif;cursor:pointer;white-space:nowrap}
    .mwi-train-cart-mode[aria-pressed="true"]{border-color:rgba(245,180,70,.75);background:#49381d;color:#ffe2a0}
    .${WIDE_WINDOW_CLASS}{box-sizing:border-box!important;width:min(480px,calc(100vw - 24px))!important;max-width:calc(100vw - 24px)!important;overflow-x:hidden!important}
    .${WIDE_WINDOW_CLASS}>[class*="Modal_modalContent"]{box-sizing:border-box!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:hidden!important}
    .${WIDE_WINDOW_CLASS} [class*="SkillActionDetail_regularComponent"],.${WIDE_WINDOW_CLASS} [class*="SkillActionDetail_skillActionDetail"]{box-sizing:border-box!important;width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:hidden!important}
    .${WIDE_WINDOW_CLASS} [class*="SkillActionDetail_regularComponent"]>*{box-sizing:border-box!important;max-width:100%!important;min-width:0!important}
    .${WIDE_WINDOW_CLASS} [class*="SkillActionDetail_loadoutDropdown"]{min-width:0!important;flex-wrap:wrap!important}
    .${WIDE_WINDOW_CLASS} [class*="SkillActionDetail_buttonsContainer"]{box-sizing:border-box!important;max-width:100%!important;min-width:0!important;flex-wrap:wrap!important}
    .${WIDE_WINDOW_CLASS} .${CONTROL_CLASS}{flex:1 1 100%;width:100%;margin-left:0}
    .mwi-train-shop-target{position:relative;z-index:1;outline:3px solid #ffd257!important;outline-offset:2px;box-shadow:0 0 0 2px rgba(255,210,87,.28),0 0 18px rgba(255,188,55,.8)!important;animation:mwi-train-shop-pulse 1.1s ease-in-out infinite alternate}
    .${DETAIL_CLASS}{position:fixed;inset:0;z-index:2147483100;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.58)}
    .${DETAIL_CLASS}>section{box-sizing:border-box;width:min(470px,calc(100vw - 24px));max-height:80vh;overflow:auto;padding:16px 20px;border:1px solid #90a6eb;border-radius:8px;background:#1c1c2c;color:#e8e8ef;box-shadow:0 5px 20px rgba(0,0,0,.55);font-size:13px}
    .mwi-train-detail-title{margin-bottom:9px;padding-bottom:6px;border-bottom:1px solid #444;font-size:15px;font-weight:700}
    .mwi-train-detail-row{display:flex;align-items:center;gap:7px;padding:4px 0}.mwi-train-detail-row[data-current="true"]{color:#ffe27a}.mwi-train-detail-row>span:first-child{min-width:0;flex:1}.mwi-train-detail-count{flex:0 0 auto;color:#9fd9ff}.mwi-train-detail-terminal{color:#80df91}
    .mwi-train-detail-close{margin-top:12px}
    .mwi-train-toast{position:fixed;right:14px;top:14px;z-index:2147483200;max-width:min(380px,calc(100vw - 28px));padding:8px 11px;border:1px solid rgba(245,158,11,.55);border-radius:5px;background:rgba(15,18,28,.97);color:#eee;font-size:.75rem;box-shadow:0 8px 22px rgba(0,0,0,.4)}
    #${ACTIVE_INDICATOR_ID}{position:fixed;top:max(8px,env(safe-area-inset-top));left:50%;z-index:2147483000;max-width:calc(100vw - 24px);transform:translateX(-50%);overflow:hidden;padding:7px 13px;border:1px solid rgba(245,180,70,.78);border-radius:999px;background:rgba(42,32,18,.96);color:#ffe8a3;font:700 12px/1.15 Roboto,Arial,sans-serif;text-overflow:ellipsis;white-space:nowrap;box-shadow:0 5px 18px rgba(0,0,0,.48),0 0 8px rgba(245,180,70,.22);cursor:pointer}
    #${ACTIVE_INDICATOR_ID}:hover{filter:brightness(1.14)}
    #${ACTIVE_INDICATOR_ID}:focus-visible{outline:2px solid #ffe27a;outline-offset:2px}
    @keyframes mwi-train-shop-pulse{from{filter:brightness(1)}to{filter:brightness(1.28)}}
  `;
  (document.head ?? document.documentElement).appendChild(style);
}

function panelContext() {
  for (const input of document.querySelectorAll(INPUT_SELECTOR)) {
    if (!visible(input)) continue;
    const panel = input.closest(PANEL_SELECTOR) ?? input.parentElement;
    const actionHrid = runtime.api.resolveProductionAction?.(panel);
    if (!panel || !actionHrid) continue;
    return { panel, input, actionHrid };
  }
  return null;
}

function outputForAction(actionHrid) {
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  return runtime.api.getExpectedOutputs?.(detail)?.[0]?.itemHrid ?? "";
}

function localizedItem(itemHrid) {
  return runtime.api.procurement?.resolveItemName?.(itemHrid) ?? itemHrid;
}

function localizeStep(step, index) {
  const output = localizedItem(step.outputHrid);
  if (step.kind === "shop") {
    return `${index + 1}. ${t("商店购买", "Buy from shop")}「${output}」`;
  }
  if (step.kind === "craft") {
    return `${index + 1}. ${t("制造", "Craft")}「${output}」`;
  }
  return `${index + 1}. ${t("升级", "Upgrade")}「${localizedItem(step.inputHrid)}」→「${output}」`;
}

function createButton(text, kind, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mwi-train-button";
  button.dataset.kind = kind;
  button.textContent = text;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    handler(event);
  });
  return button;
}

function closeDetail() {
  document.querySelector(`.${DETAIL_CLASS}`)?.remove();
}

function trainWindow(panel) {
  const container = panel?.closest?.('[class*="Modal_modalContainer"]');
  return (
    container?.querySelector(
      ':scope > [class*="Modal_modal"]:not([class*="Modal_modalContainer"])',
    ) ??
    panel?.closest?.(
      '[class*="Modal_modal"]:not([class*="Modal_modalContainer"])',
    ) ??
    null
  );
}

function setTrainWindowWide(panel, wide) {
  trainWindow(panel)?.classList.toggle(WIDE_WINDOW_CLASS, Boolean(wide));
}

function renderActiveIndicator() {
  let indicator = document.getElementById(ACTIVE_INDICATOR_ID);
  if (!activeTrain) {
    indicator?.remove();
    return;
  }
  if (!indicator) {
    indicator = document.createElement("button");
    indicator.id = ACTIVE_INDICATOR_ID;
    indicator.type = "button";
    indicator.addEventListener("click", () => {
      if (!activeTrain) return;
      if (activeTrain.unified) returnToUnifiedTrain();
      else goToCurrentStep();
      if (activeTrain) showTrainDetail(activeTrain, activeTrain.index);
    });
    document.body.appendChild(indicator);
  }
  const copy = runtime.config.isZH
    ? `🚂 正在进行火车 (${activeTrain.index + 1}/${activeTrain.steps.length}) · 返回当前站`
    : `🚂 Train in progress (${activeTrain.index + 1}/${activeTrain.steps.length}) · Return to current stop`;
  if (indicator.textContent !== copy) indicator.textContent = copy;
  indicator.title = t(
    "返回当前站并查看详情",
    "Return to the current stop and view details",
  );
}

export function showTrainDetail(plan, currentIndex = null) {
  closeDetail();
  const modal = document.createElement("div");
  modal.className = DETAIL_CLASS;
  const box = document.createElement("section");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  const title = document.createElement("div");
  title.className = "mwi-train-detail-title";
  title.textContent = t("🚂 火车详情", "🚂 Train details");
  box.appendChild(title);
  plan.steps.forEach((step, index) => {
    const row = document.createElement("div");
    row.className = "mwi-train-detail-row";
    row.dataset.current = String(index === currentIndex);
    const label = document.createElement("span");
    label.textContent = `${index === currentIndex ? "▶ " : "　"}${localizeStep(step, index)}`;
    const count = document.createElement("span");
    count.className = "mwi-train-detail-count";
    count.textContent = Number.isFinite(step.count)
      ? `× ${runtime.api.formatExactNumber?.(step.count) ?? step.count}`
      : t("保持当前次数", "Keep current count");
    row.append(label, count);
    if (index === plan.steps.length - 1) {
      const terminal = document.createElement("span");
      terminal.className = "mwi-train-detail-terminal";
      terminal.textContent = t("终点", "Final");
      row.appendChild(terminal);
    }
    box.appendChild(row);
  });
  const close = createButton(t("关闭", "Close"), "detail", closeDetail);
  close.classList.add("mwi-train-detail-close");
  box.appendChild(close);
  if (activeTrain && currentIndex !== null) {
    box.appendChild(
      createButton(
        activeTrain.unified
          ? t("停止火车", "Stop train")
          : t("取消火车", "Cancel train"),
        "cancel",
        () => {
          cancelTrain(t("用户取消", "Cancelled by user"));
          closeDetail();
        },
      ),
    );
  }
  modal.appendChild(box);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeDetail();
  });
  document.body.appendChild(modal);
  return modal;
}

function fiberKey(element) {
  return Object.getOwnPropertyNames(element ?? {}).find(
    (key) =>
      key.startsWith("__reactFiber$") ||
      key.startsWith("__reactInternalInstance$"),
  );
}

function gameInstances() {
  const pageGlobal = globalThis.unsafeWindow ?? globalThis;
  const instances = [];
  if (pageGlobal.mwi?.game) instances.push(pageGlobal.mwi.game);
  const fibers = [];
  const rootElement = document.getElementById("root");
  for (const root of [
    rootElement?._reactRootContainer?.current,
    rootElement?._reactRootContainer?._internalRoot?.current,
  ]) {
    if (root) fibers.push(root);
  }
  for (const element of [
    rootElement,
    document.querySelector('[class*="GamePage_gamePage"]'),
    document.body,
  ]) {
    for (const key of Object.getOwnPropertyNames(element ?? {})) {
      if (
        key.startsWith("__reactContainer$") ||
        key.startsWith("__reactFiber$") ||
        key.startsWith("__reactInternalInstance$")
      ) {
        fibers.push(element[key]?.current ?? element[key]);
      }
    }
  }
  const visited = new Set();
  while (fibers.length && visited.size < 50_000) {
    const fiber = fibers.pop();
    if (!fiber || visited.has(fiber)) continue;
    visited.add(fiber);
    const instance = fiber.stateNode;
    if (
      instance &&
      (typeof instance.setState === "function" ||
        ACTION_NAVIGATION_HANDLERS.some(
          (handler) => typeof instance[handler] === "function",
        )) &&
      !instances.includes(instance)
    ) {
      instances.push(instance);
    }
    if (fiber.return) fibers.push(fiber.return);
    if (fiber.child) fibers.push(fiber.child);
    if (fiber.sibling) fibers.push(fiber.sibling);
  }
  return instances;
}

function nativeNavigationLink(fragment, labelPattern) {
  return [
    ...document.querySelectorAll('[class*="NavigationBar_navigationLink"]'),
  ]
    .filter((candidate) =>
      [...candidate.classList].some((name) =>
        name.startsWith("NavigationBar_navigationLink__"),
      ),
    )
    .find((candidate) => {
      const hrefs = [...candidate.querySelectorAll("use")]
        .map(
          (use) =>
            use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "",
        )
        .join(" ")
        .toLowerCase();
      return (
        (fragment && hrefs.includes(`#${fragment.toLowerCase()}`)) ||
        labelPattern?.test(candidate.textContent ?? "")
      );
    });
}

function clickActionCard(actionHrid) {
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  const outputHrid = runtime.api.getExpectedOutputs?.(detail)?.[0]?.itemHrid;
  const bare = String(outputHrid ?? "")
    .split("/")
    .at(-1);
  const names = new Set(
    [detail?.name, getLocalizedEntityName("action", actionHrid)]
      .filter(Boolean)
      .map((name) => String(name).replaceAll(/\s+/g, " ").trim()),
  );
  const card = [
    ...document.querySelectorAll('[class*="SkillAction_skillAction"]'),
  ]
    .filter(visible)
    .find((candidate) => {
      const hrefs = [...candidate.querySelectorAll("use")].map(
        (use) =>
          use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "",
      );
      const name = String(
        candidate.querySelector('[class*="SkillAction_name"]')?.textContent ??
          "",
      )
        .replaceAll(/\s+/g, " ")
        .trim();
      return (
        (bare && hrefs.some((href) => href.endsWith(`#${bare}`))) ||
        names.has(name)
      );
    });
  card?.click();
  return Boolean(card);
}

export function navigateToTrainAction(actionHrid) {
  const requestId = ++navigationRequestId;
  const invoke = () => {
    for (const game of gameInstances()) {
      for (const name of ACTION_NAVIGATION_HANDLERS) {
        if (typeof game[name] !== "function") continue;
        try {
          game[name](actionHrid);
          return true;
        } catch {
          // Try the next compatible game handler or React instance.
        }
      }
    }
    return false;
  };
  const skill = String(actionHrid).match(/^\/actions\/([^/]+)\//)?.[1];
  if (clickActionCard(actionHrid)) return true;
  const navigation = [
    ...document.querySelectorAll(
      '[class*="NavigationBar_navigationLink"],button,a,[data-target]',
    ),
  ].find((candidate) => {
    const identity = [
      candidate.getAttribute("data-target"),
      candidate.getAttribute("href"),
      candidate.getAttribute("aria-label"),
      candidate.id,
      ...[...(candidate.querySelectorAll?.("use") ?? [])].map(
        (use) =>
          use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "",
      ),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return skill && identity.includes(skill);
  });
  if (navigation) {
    navigation.click();
    const startedTrain = activeTrain;
    const deadline = Date.now() + TRAIN_TIMEOUT_MS;
    const open = () => {
      if (requestId !== navigationRequestId) return;
      if (startedTrain && activeTrain !== startedTrain) return;
      if (clickActionCard(actionHrid)) return;
      if (invoke()) return;
      if (Date.now() < deadline) setTimeout(open, 100);
    };
    setTimeout(open, 150);
    // Opening the skill page is a valid first navigation stage. Arrival is
    // verified from the mounted action panel by the normal train scanner.
    return true;
  }
  return invoke();
}

function clearTrainShopHighlight() {
  document
    .querySelectorAll(".mwi-train-shop-target")
    .forEach((node) => node.classList.remove("mwi-train-shop-target"));
}

function findTrainShopItem(panel, step) {
  const bare = String(step.outputHrid ?? "")
    .split("/")
    .at(-1);
  const itemName = localizedItem(step.outputHrid);
  return [...panel.querySelectorAll('[class*="ShopPanel_shopItem__"]')]
    .filter((candidate) =>
      [...candidate.classList].some((name) =>
        name.startsWith("ShopPanel_shopItem__"),
      ),
    )
    .filter(visible)
    .find((candidate) => {
      const hrefs = [...candidate.querySelectorAll("use")].map(
        (use) =>
          use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "",
      );
      const name = String(
        candidate.querySelector('[class*="ShopPanel_name"]')?.textContent ?? "",
      ).trim();
      return (
        (bare && hrefs.some((href) => href.endsWith(`#${bare}`))) ||
        name === itemName
      );
    });
}

export function navigateToTrainShop(step) {
  const requestId = ++navigationRequestId;
  const game = gameInstances().find(
    (instance) =>
      typeof instance.setState === "function" &&
      instance.state?.navTarget !== undefined,
  );
  if (!step?.shopHrid) return false;
  let navigationAccepted = false;
  if (game) {
    try {
      if (game.state?.navTarget !== "shop")
        game.setState({ navTarget: "shop" });
      navigationAccepted = true;
    } catch {
      // Fall back to the native shop navigation below.
    }
  }
  if (!navigationAccepted) {
    const navigation = nativeNavigationLink("shop", /^(商店|shop)$/i);
    if (!navigation) return false;
    navigation.click();
    navigationAccepted = true;
  }
  const deadline = Date.now() + TRAIN_TIMEOUT_MS;
  const open = () => {
    if (requestId !== navigationRequestId) return;
    if (!activeTrain || Date.now() >= deadline) return;
    const panel = [
      ...document.querySelectorAll('[class*="ShopPanel_shopPanel"]'),
    ].find(visible);
    if (!panel) {
      setTimeout(open, 100);
      return;
    }
    const key = fiberKey(panel);
    let fiber = key ? panel[key] : null;
    let instance = null;
    while (fiber) {
      if (fiber.stateNode?.state?.shopItemHrid !== undefined) {
        instance = fiber.stateNode;
        break;
      }
      fiber = fiber.return;
    }
    const quantity = Math.max(1, Math.ceil(Number(step.count) || 1));
    const shopItem = findTrainShopItem(panel, step);
    if (shopItem) {
      clearTrainShopHighlight();
      shopItem.classList.add("mwi-train-shop-target");
    }
    if (instance) {
      try {
        instance.setState({
          shopItemHrid: step.shopHrid,
          shopItemQuantity: quantity,
          shopItemQuantityError: null,
        });
        return;
      } catch {
        // Use the visible shop card and native quantity input instead.
      }
    }
    if (!shopItem) {
      setTimeout(open, 100);
      return;
    }
    shopItem.click();
    const fill = () => {
      if (requestId !== navigationRequestId) return;
      if (!activeTrain || Date.now() >= deadline) return;
      const input = [
        ...document.querySelectorAll(
          '[class*="ShopPanel"] input[type="number"],[class*="Modal_modal"] input[type="number"]',
        ),
      ].find(visible);
      if (input) {
        setInput(input, quantity);
        return;
      }
      setTimeout(fill, 100);
    };
    fill();
  };
  open();
  return navigationAccepted;
}

function setInput(input, value) {
  if (!input || !Number.isFinite(value) || value <= 0) return false;
  if (runtime.api.reactInputTriggerHack) {
    runtime.api.reactInputTriggerHack(input, String(value));
    return true;
  }
  const previous = input.value;
  input.value = String(value);
  input._valueTracker?.setValue(previous);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

function clearTrainStepListeners() {
  if (!activeTrain) return;
  clearTrainShopHighlight();
  activeTrain.inventoryUnsubscribe?.();
  activeTrain.inventoryUnsubscribe = null;
}

function clearTrainListeners() {
  clearTrainStepListeners();
  activeTrain?.unsubscribeRoute?.();
  document.removeEventListener("click", watchQueueSubmission, true);
}

function resetTrainTimeout() {
  if (!activeTrain) return;
  clearTimeout(activeTrain.timeout);
  if (activeTrain.index >= activeTrain.steps.length - 1) {
    activeTrain.timeout = null;
    return;
  }
  activeTrain.timeout = setTimeout(
    () =>
      cancelTrain(t("等待下一站超时", "Timed out waiting for the next stop")),
    TRAIN_TIMEOUT_MS,
  );
}

function queueSubmissionHost(panel) {
  const buttonsContainer = panel.querySelector(BUTTONS_SELECTOR);
  if (buttonsContainer) return buttonsContainer;
  return [...panel.querySelectorAll("button")].find((button) =>
    matchesGameTranslations(
      "skillActionDetail.buttons.addToQueue",
      button.textContent,
      { fallbackPatterns: [/添加到队列|add to queue/i] },
    ),
  );
}

function watchQueueSubmission(event) {
  const button = event.target?.closest?.("button");
  if (
    !button ||
    button.closest(`.${CONTROL_CLASS}`) ||
    button.disabled ||
    button.getAttribute("aria-disabled") === "true"
  ) {
    return;
  }
  const panel = button.closest(PANEL_SELECTOR);
  if (!panel || !queueSubmissionHost(panel)?.contains(button)) return;
  const input = panel.querySelector(INPUT_SELECTOR);
  if (!visible(input)) return;
  const actionHrid = runtime.api.resolveProductionAction?.(panel);
  if (actionHrid) notifyCurrentTrainStepQueued({ panel, input, actionHrid });
}

function activeStepCount(context) {
  const step = activeTrain?.steps?.[activeTrain.index];
  if (!step) return null;
  const entered = runtime.api.trainPlanning.parseTrainCount(
    context?.input?.value,
  );
  if (entered) step.count = entered;
  return Number.isFinite(step.count) && step.count > 0 ? step.count : null;
}

function plannedStepCount() {
  const step = activeTrain?.steps?.[activeTrain.index];
  return Number.isFinite(step?.count) && step.count > 0 ? step.count : null;
}

function hasPlannedProducer(itemHrid) {
  return activeTrain?.allOutputHrids?.has(itemHrid) ?? false;
}

export function addCurrentTrainStepToCart(
  context = panelContext(),
  { usePlannedCount = false } = {},
) {
  if (!activeTrain) return { ok: false, added: 0, skipped: 0 };
  const currentIndex = activeTrain.index;
  const current = activeTrain.steps[currentIndex];
  if (current.kind === "shop") {
    showToast(
      t("商店站点无需加入市场购物车", "Shop stops do not use the market cart"),
    );
    return { ok: false, added: 0, skipped: 0 };
  }
  if (activeTrain.unified) {
    // The cart already represents *all* selected goals. Reconcile that
    // projection rather than turning a stop's requirements into extras.
    runtime.api.planning.recalculate();
    activeTrain.cartStepIndexes.add(currentIndex);
    runtime.api.openUnifiedPanel?.("cart", false);
    return { ok: true, added: 0, skipped: 0 };
  }
  const count = usePlannedCount
    ? (plannedStepCount() ?? activeStepCount(context))
    : activeStepCount(context);
  if (!count) {
    showToast(t("请先填写本步次数", "Enter the action count first"));
    return { ok: false, added: 0, skipped: 0 };
  }
  current.count = count;
  activeTrain.cartStepIndexes.add(currentIndex);
  const groups = [...activeTrain.cartStepIndexes].map((index) => {
    const step = activeTrain.steps[index];
    const requirements = runtime.api.procurement.calculateRequirements(
      step.actionHrid,
      step.count,
    );
    return requirements.materials.filter(
      (material) =>
        !(
          material.itemHrid === step.inputHrid &&
          hasPlannedProducer(step.inputHrid)
        ),
    );
  });
  const materials = runtime.api.procurement.aggregateRequirements(groups);
  const result = runtime.api.procurement.addRequirementsToCart(
    materials,
    "train",
  );
  showToast(
    result.added
      ? t(
          `本步缺料已加入购物车（${result.added} 种）`,
          `Added this stop's shortages (${result.added})`,
        )
      : t("本步没有新的缺料", "No new shortages for this stop"),
  );
  scheduleScan();
  return result;
}

function maybeAutoAddCurrentStep(context = panelContext()) {
  if (!activeTrain?.autoCartEnabled) return false;
  const currentIndex = activeTrain.index;
  const step = activeTrain.steps[currentIndex];
  if (
    step?.kind === "shop" ||
    activeTrain.cartStepIndexes.has(currentIndex) ||
    activeTrain.autoCartPendingIndex === currentIndex ||
    !context ||
    context.actionHrid !== step?.actionHrid
  ) {
    return false;
  }
  activeTrain.autoCartPendingIndex = currentIndex;
  setTimeout(() => {
    if (
      !activeTrain?.autoCartEnabled ||
      activeTrain.index !== currentIndex ||
      activeTrain.cartStepIndexes.has(currentIndex)
    ) {
      return;
    }
    const latest = panelContext();
    if (latest?.actionHrid === step.actionHrid) {
      addCurrentTrainStepToCart(latest, { usePlannedCount: true });
    }
    if (activeTrain?.index === currentIndex) {
      activeTrain.autoCartPendingIndex = null;
    }
  }, 150);
  return true;
}

export function setTrainAutoCart(enabled, context = panelContext()) {
  if (!activeTrain) return false;
  activeTrain.autoCartEnabled = Boolean(enabled);
  activeTrain.autoCartPendingIndex = null;
  if (activeTrain.autoCartEnabled) maybeAutoAddCurrentStep(context);
  scheduleScan();
  return true;
}

function advanceTrain() {
  if (!activeTrain) return;
  if (activeTrain.unified) return refreshUnifiedTrain();
  clearQueueConfirmation();
  clearTrainStepListeners();
  if (activeTrain.index >= activeTrain.steps.length - 1) {
    finishTrain();
    return;
  }
  activeTrain.index += 1;
  activeTrain.readyActionHrid = "";
  activeTrain.autoCartPendingIndex = null;
  renderActiveIndicator();
  goToCurrentStep();
}

function queuedActionLimit(action) {
  return action.hasMaxCount === false
    ? Infinity
    : Number(
        action.targetCount ??
          action.maxCount ??
          action.count ??
          action.actionCount ??
          0,
      );
}

function matchingQueuedActions(actionHrid) {
  return new Map(
    (runtime.state.currentActionsHridList ?? [])
      .filter(
        (action) =>
          action?.actionHrid === actionHrid &&
          action.id != null &&
          action.isDone !== true,
      )
      .map((action) => [String(action.id), queuedActionLimit(action)]),
  );
}

function clearQueueConfirmation() {
  const confirmation = activeTrain?.queueConfirmation;
  if (!confirmation) return;
  confirmation.unsubscribe();
  clearTimeout(confirmation.timeout);
  activeTrain.queueConfirmation = null;
}

export function notifyCurrentTrainStepQueued(context = panelContext()) {
  const train = activeTrain;
  const step = train?.steps[train.index];
  if (
    !step?.actionHrid ||
    (context?.actionHrid && step.actionHrid !== context.actionHrid)
  ) {
    return false;
  }
  if (!train.unified) activeStepCount(context);
  clearQueueConfirmation();
  // The native click can open a loadout chooser or fail to create an action.
  const before = matchingQueuedActions(step.actionHrid);
  const unsubscribe = runtime.onMessage("actions_updated", (payload) => {
    if (!Array.isArray(payload.endCharacterActions)) return;
    const after = matchingQueuedActions(step.actionHrid);
    let accepted = 0;
    const updates = new Set(
      payload.endCharacterActions
        .filter((action) => action?.id != null && action.isDone !== true)
        .map((action) => String(action.id)),
    );
    for (const id of updates) {
      const limit = after.get(id);
      const previous = before.get(id) ?? 0;
      if (limit > previous) accepted += limit - previous;
      else if (after.has(id) && !before.has(id) && !limit)
        accepted += step.count;
    }
    if (!accepted) return;
    clearQueueConfirmation();
    // Unified trains reconcile the whole accepted queue once per frame.
    // A shorter submission or a change to another stop can alter the route.
    if (train.unified) return;
    setTimeout(() => {
      if (activeTrain !== train || train.steps[train.index] !== step) return;
      advanceTrain();
    }, 0);
  });
  const timeout = setTimeout(() => {
    clearQueueConfirmation();
    showToast(
      t(
        "游戏尚未确认入队，火车仍停在当前站",
        "The game did not confirm the queue action; the train is still at this stop",
      ),
    );
  }, QUEUE_CONFIRMATION_TIMEOUT_MS);
  train.queueConfirmation = { unsubscribe, timeout };
  return true;
}

function wirePanel(context) {
  if (!activeTrain) return;
  const step = activeTrain.steps[activeTrain.index];
  if (step.kind === "shop" || context.actionHrid !== step.actionHrid) return;
  if (
    activeTrain.readyActionHrid !== step.actionHrid ||
    activeTrain.readyInput !== context.input
  ) {
    activeTrain.readyActionHrid = step.actionHrid;
    activeTrain.readyInput = context.input;
    if (Number.isFinite(step.count) && step.count > 0) {
      setTimeout(() => {
        if (activeTrain?.steps?.[activeTrain.index] !== step) return;
        const latest = panelContext();
        if (
          latest?.actionHrid === step.actionHrid &&
          latest.input === context.input &&
          runtime.api.trainPlanning.parseTrainCount(latest.input.value) !==
            step.count
        )
          setInput(latest.input, step.count);
      }, 100);
    }
    if (
      activeTrain.index === activeTrain.steps.length - 1 &&
      !activeTrain.arrivalShown
    ) {
      activeTrain.arrivalShown = true;
      showToast(
        t(
          "火车已到终点，请手动加入队列",
          "Final stop reached; add it to the queue manually",
        ),
      );
    }
  }
  maybeAutoAddCurrentStep(context);
  resetTrainTimeout();
}

function watchShopStep(step) {
  if (!activeTrain || activeTrain.inventoryUnsubscribe) return;
  const owned = runtime.api.procurement.getInventoryCount(step.outputHrid, 0);
  const target =
    owned + Math.max(0, Number(step.count) || 0) * (step.outputCount ?? 1);
  if (target <= owned) {
    advanceTrain();
    return;
  }
  activeTrain.inventoryUnsubscribe = runtime.api.procurement.on(
    "inventory:change",
    () => {
      if (!activeTrain) return;
      if (
        runtime.api.procurement.getInventoryCount(step.outputHrid, 0) < target
      ) {
        return;
      }
      advanceTrain();
    },
  );
  showToast(
    t(
      `购买 ${step.count} 个「${localizedItem(step.outputHrid)}」后自动续站`,
      `Buy ${step.count} ${localizedItem(step.outputHrid)} to continue automatically`,
    ),
  );
  resetTrainTimeout();
}

function goToCurrentStep() {
  if (!activeTrain) return;
  activeTrain.readyActionHrid = "";
  const step = activeTrain.steps[activeTrain.index];
  const navigated =
    step.kind === "shop"
      ? (activeTrain.navigateShop ?? navigateToTrainShop)(step)
      : (activeTrain.navigateAction ?? navigateToTrainAction)(step.actionHrid);
  if (!navigated) {
    cancelTrain(t("无法打开下一站", "Could not open the next stop"));
    return;
  }
  if (activeTrain?.unified) runtime.api.procurement.emit("train:navigate");
  if (step.kind === "shop") watchShopStep(step);
  resetTrainTimeout();
  scheduleScan();
}

function emitTrainChange() {
  runtime.api.procurement.emit("train:change", getUnifiedTrainState());
}

export function getUnifiedTrainState() {
  return activeTrain?.unified ? getTrainState() : null;
}

export function stopUnifiedTrain() {
  return activeTrain?.unified ? cancelTrain() : false;
}

export function returnToUnifiedTrain() {
  return refreshUnifiedTrain({ returning: true });
}

export function startUnifiedTrain(
  steps = runtime.api.planning.calculate().steps,
  options = {},
) {
  if (runtime.settings.settingsMap.semiAutoTrain?.isTrue === false) {
    showToast(t("请先启用半自动火车", "Enable the semi-automatic train first"));
    return false;
  }
  const plan = runtime.api.planning?.getResult?.();
  if (steps === plan?.steps && plan.warnings?.length) {
    const warnings = plan.warnings;
    return startTrain({
      cycle: warnings.some((w) => w.type === "cycle"),
      truncated: warnings.some((w) => w.type === "truncated"),
      unavailableOutputs: warnings
        .filter((w) => w.type === "unavailable")
        .map((w) => w.itemHrid),
    });
  }
  const stops = runtime.api.trainPlanning.unifiedTrainStops(steps);
  if (!stops.length) {
    stopUnifiedTrain();
    showToast(
      steps.length
        ? t("所需制作已在游戏队列中", "All planned actions are already queued")
        : t("暂无需要制作的步骤", "There are no production steps to queue"),
    );
    return false;
  }
  return startTrain({ unified: true, steps: stops }, options);
}

function sameStop(a, b) {
  return a.actionHrid === b.actionHrid && a.shopHrid === b.shopHrid;
}

function refreshUnifiedTrain({ returning = false, edited = false } = {}) {
  const train = activeTrain;
  if (!train?.unified) return false;
  const updated = runtime.api.planning.calculate();
  const pending = runtime.api.trainPlanning.unifiedTrainStops(updated.steps);
  if (!pending.length || updated.warnings?.length) {
    if (edited || updated.warnings?.length) stopUnifiedTrain();
    else finishTrain();
    return false;
  }
  const current = train.steps[train.index];
  const next = pending[0];
  const changed = !sameStop(current, next);
  const refill = changed || current.count !== next.count;
  const resized = train.steps.length - train.index !== pending.length;
  // A canceled or shortened action can put an earlier stop back on the
  // route. Keep the visited prefix for display, never a duplicate stop.
  const visited = edited
    ? []
    : train.steps
        .slice(0, train.index + 1)
        .filter((step) => !pending.some((stop) => sameStop(step, stop)));
  if (changed) clearQueueConfirmation();
  if (refill) {
    train.readyActionHrid = "";
    train.autoCartPendingIndex = null;
  } else {
    // Preserve the current input, its delayed prefill and any manual edit.
    Object.assign(current, next);
    pending[0] = current;
  }
  train.index = visited.length;
  train.steps = [...visited, ...pending];
  if (changed || pending.length > 1) train.arrivalShown = false;
  renderActiveIndicator();
  if (returning || changed || (refill && next.kind === "shop")) {
    clearTrainStepListeners();
    goToCurrentStep();
  } else if (refill || edited || resized) {
    resetTrainTimeout();
    scheduleScan();
  }
  if (activeTrain === train) emitTrainChange();
  return activeTrain === train;
}

function watchUnifiedRoute() {
  // Progress, inventory, and queue messages may arrive in different order.
  // Read the final projection after all handlers in this frame have run.
  let edited = false;
  const scheduler = createFrameScheduler(() => {
    refreshUnifiedTrain({ edited });
    edited = false;
  });
  const subscriptions = [
    runtime.onMessage("actions_updated", scheduler.schedule),
    runtime.onMessage("action_completed", scheduler.schedule),
    runtime.api.procurement.on("inventory:change", scheduler.schedule),
    runtime.api.procurement.on("plan:change", scheduler.schedule),
    runtime.api.procurement.on("planning:change", ({ reason }) => {
      if (reason === "load") {
        stopUnifiedTrain();
        return;
      }
      if (["goal", "node-policy", "legacy-policy", "order"].includes(reason))
        edited = true;
      scheduler.schedule();
    }),
  ];
  return () => {
    scheduler.cancel();
    for (const unsubscribe of subscriptions) unsubscribe();
  };
}

function currentCraftGoal(actionHrid) {
  return runtime.api.planning
    ?.getGoals?.()
    .find(
      (goal) =>
        goal.kind === "craft" &&
        goal.actionHrid === actionHrid &&
        goal.progress < goal.target,
    );
}

function includedInRoute(actionHrid) {
  return runtime.api.planning
    ?.getResult?.()
    ?.steps?.some(
      (step) => step.kind === "production" && step.id === actionHrid,
    );
}

function startFromProduction(context) {
  const planning = runtime.api.planning;
  if (!planning?.addCraftGoal) return startTrain(idlePlan(context));
  const goal = currentCraftGoal(context.actionHrid);
  if (goal) {
    if (!goal.enabled) planning.updateGoal(goal.id, { enabled: true });
  } else if (!includedInRoute(context.actionHrid)) {
    // Returning at a shared intermediate stop must not create a new
    // top-level goal for the same amount of that ingredient.
    const count = runtime.api.trainPlanning.parseTrainCount(
      context.input.value,
    );
    if (!count || !planning.addCraftGoal(context.actionHrid, count))
      return false;
  }
  const result = planning.calculate();
  runtime.api.openUnifiedPanel?.("train", false);
  return startUnifiedTrain(result.steps);
}

export function startTrain(plan, options = {}) {
  cancelTrain("");
  if (plan?.unavailableOutputs?.length) {
    showToast(
      t(
        "当前茶饮使火车所需产物无法产出，请调整茶饮后重新规划",
        "Current drinks prevent a required train output; change drinks and replan",
      ),
    );
    return false;
  }
  if (plan?.cycle || plan?.truncated) {
    showToast(
      plan.cycle
        ? t(
            "升级链存在循环，无法启动火车",
            "The upgrade chain contains a cycle",
          )
        : t(
            "升级链过长，无法安全启动火车",
            "The upgrade chain is too long to start safely",
          ),
    );
    return false;
  }
  const allSteps = (plan?.steps ?? []).map((step) => ({ ...step }));
  const finalCount = Number(allSteps.at(-1)?.count);
  if (!Number.isFinite(finalCount) || finalCount <= 0) {
    showToast(
      t(
        "请先填写生产数量，再开始火车",
        "Enter a production count before starting the train",
      ),
    );
    return false;
  }
  const hasPlannedCounts = allSteps.some((step) => Number.isFinite(step.count));
  const firstNeeded = allSteps.findIndex(
    (step) => !Number.isFinite(step.count) || step.count > 0,
  );
  const steps = hasPlannedCounts
    ? allSteps.slice(firstNeeded < 0 ? allSteps.length : firstNeeded)
    : allSteps;
  if (!steps.length) {
    showToast(
      t("库存已经足够，无需开火车", "Inventory already covers this train"),
    );
    return false;
  }
  activeTrain = {
    ...plan,
    steps,
    index: 0,
    cartStepIndexes: new Set(),
    allOutputHrids: new Set(allSteps.map((step) => step.outputHrid)),
    inventoryUnsubscribe: null,
    timeout: null,
    readyActionHrid: "",
    arrivalShown: false,
    autoCartEnabled: false,
    autoCartPendingIndex: null,
    navigateAction: options.navigateAction,
    navigateShop: options.navigateShop,
  };
  if (activeTrain.unified) activeTrain.unsubscribeRoute = watchUnifiedRoute();
  // The native loadout selector can replace the action panel before a rescan.
  document.addEventListener("click", watchQueueSubmission, true);
  renderActiveIndicator();
  goToCurrentStep();
  if (activeTrain?.unified) emitTrainChange();
  return Boolean(activeTrain);
}

export function cancelTrain(reason = "") {
  if (!activeTrain) return false;
  const unified = activeTrain.unified;
  navigationRequestId += 1;
  clearQueueConfirmation();
  clearTrainListeners();
  clearTimeout(activeTrain.timeout);
  activeTrain = null;
  closeDetail();
  renderActiveIndicator();
  scheduleScan();
  if (unified) emitTrainChange();
  if (reason) showToast(`${t("火车已停止：", "Train stopped: ")}${reason}`);
  return true;
}

export function finishTrain() {
  if (!activeTrain) return false;
  const unified = activeTrain.unified;
  navigationRequestId += 1;
  clearQueueConfirmation();
  clearTrainListeners();
  clearTimeout(activeTrain.timeout);
  activeTrain = null;
  closeDetail();
  renderActiveIndicator();
  scheduleScan();
  if (unified) emitTrainChange();
  showToast(
    unified
      ? t(
          "火车引导结束，已入队行动将继续执行",
          "Train guidance finished. Queued actions will keep running.",
        )
      : t("火车已完成", "Train completed"),
  );
  return true;
}

export function getTrainState() {
  if (!activeTrain) return null;
  return {
    index: activeTrain.index,
    steps: activeTrain.steps.map((step) => ({ ...step })),
    cartStepIndexes: [...activeTrain.cartStepIndexes],
    autoCartEnabled: activeTrain.autoCartEnabled,
  };
}

function idlePlan(context) {
  const outputHrid = outputForAction(context.actionHrid);
  if (!outputHrid) return null;
  const count = runtime.api.trainPlanning.parseTrainCount(context.input.value);
  if (count) {
    return {
      ...runtime.api.trainPlanning.createTrainPlan(outputHrid, {
        [outputHrid]: count,
      }),
      hasExplicitCount: true,
    };
  }
  const chain = runtime.api.trainPlanning.buildTrainChain(outputHrid);
  return {
    ...chain,
    hasExplicitCount: false,
    steps: chain.steps.map((step) => ({ ...step, count: null })),
  };
}

function controlsHost(context) {
  return (
    context.panel.querySelector(LOADOUT_SELECTOR) ??
    context.panel.querySelector(BUTTONS_SELECTOR) ??
    context.input.parentElement
  );
}

function renderControls(context) {
  const host = controlsHost(context);
  if (!host) return;
  const runningStep = activeTrain?.steps?.[activeTrain.index];
  const relevantRunningPanel =
    activeTrain &&
    (runningStep?.kind === "shop" ||
      context.actionHrid === runningStep?.actionHrid);
  const plan = activeTrain ?? idlePlan(context);
  const resume =
    !activeTrain &&
    Boolean(
      currentCraftGoal(context.actionHrid) ||
      includedInRoute(context.actionHrid),
    );
  const shouldShow =
    relevantRunningPanel || (!activeTrain && plan?.steps?.length >= 1);
  let controls = host.querySelector(`:scope > .${CONTROL_CLASS}`);
  setTrainWindowWide(context.panel, shouldShow);
  if (!shouldShow) {
    controls?.remove();
    return;
  }
  const signature = JSON.stringify([
    Boolean(activeTrain),
    activeTrain?.index ?? -1,
    plan.steps.length,
    runningStep?.kind ?? "",
    activeTrain?.autoCartEnabled ?? false,
    activeTrain?.unified ?? false,
    resume,
    plan?.hasExplicitCount !== false,
    context.actionHrid,
    runtime.config.isZH,
  ]);
  if (controls?.dataset.signature === signature) return;
  controls?.remove();
  controls = document.createElement("span");
  controls.className = CONTROL_CLASS;
  controls.dataset.signature = signature;
  controls.appendChild(
    createButton(t("📋 详情", "📋 Details"), "detail", () => {
      if (resume && runtime.api.openUnifiedPanel) {
        runtime.api.openUnifiedPanel("train", true);
        return;
      }
      const detail = activeTrain ?? idlePlan(context);
      if (detail) showTrainDetail(detail, activeTrain?.index ?? null);
    }),
  );
  if (activeTrain && !activeTrain.unified) {
    const mode = document.createElement("button");
    mode.type = "button";
    mode.className = "mwi-train-cart-mode";
    mode.setAttribute("aria-pressed", String(activeTrain.autoCartEnabled));
    mode.textContent = activeTrain.autoCartEnabled
      ? t("自动加购", "Auto cart")
      : t("手动加购", "Manual cart");
    mode.title = t(
      "切换本步材料的自动或手动加购",
      "Toggle automatic or manual step shopping",
    );
    mode.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      setTrainAutoCart(!activeTrain?.autoCartEnabled, context);
    });
    controls.appendChild(mode);
  }
  if (activeTrain) {
    const cart = createButton(
      runningStep.kind === "shop"
        ? t("本步无需加购", "No cart items")
        : t("🛒 本步加购", "🛒 Add step shortages"),
      "cart",
      () => addCurrentTrainStepToCart(context),
    );
    cart.disabled = runningStep.kind === "shop";
    controls.appendChild(cart);
    controls.appendChild(
      createButton(
        `🛑 ${activeTrain.unified ? t("停止火车", "Stop train") : t("取消火车", "Cancel train")} (${activeTrain.index + 1}/${activeTrain.steps.length})`,
        "cancel",
        () => cancelTrain(t("用户取消", "Cancelled by user")),
      ),
    );
  } else {
    const start = createButton(
      resume
        ? t("🚂 继续火车", "🚂 Resume train")
        : `🚂 ${t("开始火车", "Start train")} (${plan.steps.length === 1 ? t("单站计划", "Single stop") : `${plan.steps.length}${t("步", " stops")}`})`,
      "start",
      () => startFromProduction(context),
    );
    start.disabled = !resume && plan.hasExplicitCount === false;
    if (start.disabled) {
      start.title = t("请先填写生产数量", "Enter a production count first");
    }
    controls.appendChild(start);
  }
  host.appendChild(controls);
}

function scan() {
  renderActiveIndicator();
  const context = panelContext();
  document.querySelectorAll(`.${WIDE_WINDOW_CLASS}`).forEach((window) => {
    if (!context?.panel || !window.contains(context.panel)) {
      window.classList.remove(WIDE_WINDOW_CLASS);
    }
  });
  document.querySelectorAll(`.${CONTROL_CLASS}`).forEach((controls) => {
    if (!context?.panel.contains(controls)) controls.remove();
  });
  if (!context) return;
  if (activeTrain) wirePanel(context);
  renderControls(context);
}

function scheduleScan() {
  scanScheduler?.schedule();
}

function cleanup() {
  cancelTrain("");
  document
    .querySelectorAll(`.${CONTROL_CLASS}`)
    .forEach((node) => node.remove());
  document
    .querySelectorAll(".mwi-train-toast")
    .forEach((node) => node.remove());
  document.getElementById(ACTIVE_INDICATOR_ID)?.remove();
  document
    .querySelectorAll(`.${WIDE_WINDOW_CLASS}`)
    .forEach((node) => node.classList.remove(WIDE_WINDOW_CLASS));
  clearTrainShopHighlight();
  document.getElementById(STYLE_ID)?.remove();
  closeDetail();
}

runtime.features.register({
  id: "semiAutoTrain",
  setting: "semiAutoTrain",
  scope: "character",
  dependsOn: ["procurementAssistant"],
  initialize({ scope }) {
    addStyles();
    scanScheduler?.cancel();
    const scheduler = createFrameScheduler(scan);
    scanScheduler = scheduler;
    scan();
    let observerTimer = null;
    const observer = new MutationObserver((records) => {
      if (!shouldScanTrainMutations(records) || observerTimer !== null) return;
      observerTimer = setTimeout(() => {
        observerTimer = null;
        scheduler.schedule();
      }, 200);
    });
    scope.observer(observer, document.body, { childList: true, subtree: true });
    const scheduleForProductionInput = (event) => {
      if (event.target?.matches?.(INPUT_SELECTOR)) scheduleScan();
    };
    scope.event(document, "input", scheduleForProductionInput, true);
    scope.event(document, "change", scheduleForProductionInput, true);
    scope.add(runtime.api.procurement.on("planning:change", scheduleScan));
    // Editing the game queue outside the train also changes the "queued"
    // labels. An active unified train publishes its own updated route.
    scope.add(
      runtime.onMessage("actions_updated", () => {
        if (
          !activeTrain?.unified &&
          runtime.api.planning?.getResult?.()?.steps?.length
        )
          emitTrainChange();
      }),
    );
    scope.add(() => {
      clearTimeout(observerTimer);
      observerTimer = null;
      if (scanScheduler === scheduler) scanScheduler = null;
      scheduler.cancel();
      cleanup();
    });
  },
});

Object.assign(runtime.api, {
  startUnifiedTrain,
  stopUnifiedTrain,
  getUnifiedTrainState,
  returnToUnifiedTrain,
  semiAutoTrain: {
    start: startTrain,
    cancel: cancelTrain,
    finish: finishTrain,
    getState: getTrainState,
    addCurrentStepToCart: addCurrentTrainStepToCart,
    setAutoCart: setTrainAutoCart,
    notifyQueued: notifyCurrentTrainStepQueued,
    navigateToAction: navigateToTrainAction,
    navigateToShop: navigateToTrainShop,
  },
});
