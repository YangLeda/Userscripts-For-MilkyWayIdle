import { runtime } from "../core/runtime.js";
import {
  formatRemainingDuration,
  formatRemainingTiming,
} from "../core/time-format.js";
import { orderCharacterActions } from "../core/message-state.js";

export const THIRD_PARTY_LINKS = [
  {
    zh: "插件合集 Q7",
    en: "Plugin collection Q7",
    url: "https://js.nainai.eu.org/",
  },
  {
    zh: "利润网 Polokikiki（含强化模拟）",
    en: "Profit site Polokikiki (incl. enhancement simulator)",
    url: "https://polokikiki.github.io/Milkonomy/#/dashboard",
  },
  {
    zh: "战斗模拟 shykai",
    en: "Combat sim shykai",
    url: "https://shykai.github.io/MWICombatSimulatorTest/dist/",
  },
  {
    zh: "新战斗模拟 Stella",
    en: "New combat sim Stella",
    url: "https://mwisim.org/combat/setup",
  },
  {
    zh: "战斗榜 socko",
    en: "Combat Tracker socko",
    url: "https://sockosnewcombattracker.pages.dev/",
  },
  {
    zh: "人才市场 Shiin",
    en: "Talent market Shiin",
    url: "https://greasyfork.org/zh-CN/scripts/559347-mwi-talent-market",
  },
];

function createMinorNavigationLink(label, onClick) {
  const div = document.createElement("div");
  div.setAttribute("class", "NavigationBar_minorNavigationLink__31K7Y");
  div.dataset.mwitoolsExternalLink = "true";
  div.style.color = runtime.config.SCRIPT_COLOR_MAIN;
  div.textContent = label;
  div.addEventListener("click", onClick);
  return div;
}

function add3rdPartyLinks() {
  if (!runtime.settings.get("ThirdPartyLinks")) return;
  const targetNode = document.querySelector(
    "div.NavigationBar_minorNavigationLinks__dbxh7",
  );
  if (
    !targetNode ||
    targetNode.querySelector('[data-mwitools-external-link="true"]')
  ) {
    return;
  }
  const links = THIRD_PARTY_LINKS.map((link) =>
    createMinorNavigationLink(runtime.config.isZH ? link.zh : link.en, () =>
      window.open(link.url, "_blank"),
    ),
  );
  if (runtime.config.isZH) {
    links.push(
      createMinorNavigationLink("牛牛手册", () => {
        window.open(
          "https://test-ctmd6jnzo6t9.feishu.cn/docx/KG9ddER6Eo2uPoxJFkicsvbEnCe",
          "_blank",
        );
      }),
    );
  }
  const fragment = document.createDocumentFragment();
  links.forEach((link) => fragment.append(link));
  targetNode.insertBefore(fragment, targetNode.firstChild);
}

let activeQueue = null;
const ACTION_QUEUE_MENU_SELECTOR =
  "div.QueuedActions_queuedActionsEditMenu__3OoQH";

function disconnectActionQueueObserver(root = null) {
  if (!activeQueue) return false;
  if (root && activeQueue.menu !== root && !root.contains?.(activeQueue.menu)) {
    return false;
  }
  if (activeQueue.frameId !== null) {
    (globalThis.cancelAnimationFrame ?? clearTimeout)(activeQueue.frameId);
  }
  clearTimeout(activeQueue.retryId);
  activeQueue.observer.disconnect();
  activeQueue.menu.classList.remove("mwi-adaptive-queue");
  activeQueue = null;
  return true;
}

function scheduleActionQueueRefresh() {
  const active = activeQueue;
  if (!active) return;
  const { menu } = active;
  if (active.frameId !== null) {
    (globalThis.cancelAnimationFrame ?? clearTimeout)(active.frameId);
  }
  clearTimeout(active.retryId);
  const requestFrame =
    globalThis.requestAnimationFrame ?? ((callback) => setTimeout(callback, 0));
  active.frameId = requestFrame(() => {
    if (activeQueue !== active) return;
    active.frameId = null;
    if (!runtime.settings.get("actionQueue") || !menu.isConnected) {
      disconnectActionQueueObserver(menu);
      return;
    }
    if (handleActionQueueMenueCalculateTime(menu)) {
      active.retryCount = 0;
    } else if (active.retryCount < 4) {
      active.retryId = setTimeout(
        scheduleActionQueueRefresh,
        [50, 100, 200, 350][active.retryCount++],
      );
    }
  });
}

function handleActionQueueMenue(added) {
  if (!runtime.settings.get("actionQueue")) return;
  const listDiv = added.querySelector(".QueuedActions_actions__2Lur6");
  if (!listDiv) return;
  if (activeQueue?.menu === added) {
    activeQueue.retryCount = 0;
    scheduleActionQueueRefresh();
    return;
  }
  disconnectActionQueueObserver();
  const observer = new MutationObserver(scheduleActionQueueRefresh);
  activeQueue = {
    menu: added,
    observer,
    frameId: null,
    retryId: null,
    retryCount: 0,
  };
  observer.observe(listDiv, { childList: true });
  if (!handleActionQueueMenueCalculateTime(added)) scheduleActionQueueRefresh();
}

function handleActionQueueMenueCalculateTime(added) {
  added.classList.add("mwi-adaptive-queue");
  // The popover is positioned after mount. Track its inner width as it moves.
  if (!document.getElementById("mwi-adaptive-queue-style")) {
    const style = document.createElement("style");
    style.id = "mwi-adaptive-queue-style";
    style.textContent = `
      .mwi-adaptive-queue{width:max-content!important;min-width:min(280px,100%)!important;max-width:min(100%,calc(100vw - 24px))!important;box-sizing:border-box}
      .mwi-adaptive-queue .QueuedActions_action__r3HlD{min-width:0;flex-wrap:nowrap}
      .mwi-adaptive-queue .QueuedActions_action__r3HlD>button:last-of-type{order:1}
      .mwi-adaptive-queue .script_actionTime{max-width:50%;font-size:.875em}
      .mwi-adaptive-queue .script_actionTime,.mwi-adaptive-queue [class*=QueuedActions_text]>span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    `;
    document.head.append(style);
  }
  added
    .querySelectorAll("[class*=QueuedActions_text]>span:last-child")
    .forEach((node) => {
      node.title = node.textContent;
    });
  const rows = added.querySelectorAll("div.QueuedActions_action__r3HlD");
  const actions = orderCharacterActions(runtime.state.currentActionsHridList);
  const { isZH } = runtime.config;
  // React may not have rendered the latest websocket update yet.
  if (rows.length !== Math.max(0, actions.length - 1)) return false;

  let prefixSeconds = 0;
  let blockedBy = "";
  const now = Date.now();
  for (const [index, actionObj] of actions.entries()) {
    const queuedRow = index > 0 ? rows[index - 1] : null;
    const priorBlock = blockedBy;
    const actionHrid = String(actionObj.actionHrid ?? "");
    const count = runtime.api.getActionRemainingCount(actionObj);
    const isInfinite =
      !Number.isFinite(count) || actionHrid.includes("/combat/");
    const timing = runtime.api.projectActionTiming?.(
      actionObj,
      isInfinite ? Infinity : count,
      index === 0 && !isInfinite
        ? runtime.api.getLiveActionTiming?.(
            document.querySelector('div[class*="Header_actionName"]'),
            actionObj,
          )
        : undefined,
    );
    const totalTimeSec = timing?.totalSeconds;
    const unavailable = !Number.isFinite(totalTimeSec);
    if (!priorBlock) {
      if (isInfinite || unavailable) {
        blockedBy = isInfinite ? "infinite" : "unavailable";
      } else {
        prefixSeconds += totalTimeSec;
      }
    }

    if (queuedRow) {
      const current = queuedRow.querySelector("div.script_actionTime");
      const output = current ?? document.createElement("div");
      output.className = "script_actionTime";
      output.style.color = runtime.config.SCRIPT_COLOR_MAIN;
      let estimate;
      if (isInfinite) {
        estimate = "∞";
      } else if (unavailable) {
        estimate = isZH ? "无法预计" : "Unavailable";
      } else if (priorBlock) {
        const duration = formatRemainingDuration(totalTimeSec, isZH);
        const reason =
          priorBlock === "infinite"
            ? isZH
              ? "前序动作无限"
              : "an earlier action is infinite"
            : isZH
              ? "前序动作无法预计"
              : "an earlier estimate is unavailable";
        estimate = isZH
          ? `${duration}（完成时间未知：${reason}）`
          : `${duration} (finish time unknown: ${reason})`;
      } else {
        estimate = formatRemainingTiming(
          totalTimeSec,
          now + prefixSeconds * 1000,
          { isZH, now },
        );
      }
      if (output.textContent !== estimate)
        output.textContent = output.title = estimate;
      if (output.parentElement !== queuedRow) queuedRow.append(output);
    }
  }

  const currentTotal = added.parentElement?.querySelector(
    ":scope > div#script_queueTotalTime",
  );
  const total = currentTotal ?? document.createElement("div");
  total.id = "script_queueTotalTime";
  total.style.color = runtime.config.SCRIPT_COLOR_MAIN;
  const blockedText =
    blockedBy === "infinite" ? "∞" : isZH ? "无法预计" : "Unavailable";
  const totalText = blockedBy
    ? prefixSeconds > 0
      ? `${formatRemainingDuration(prefixSeconds, isZH)} + ${blockedText}`
      : blockedText
    : formatRemainingTiming(prefixSeconds, now + prefixSeconds * 1000, {
        isZH,
        now,
      });
  total.textContent = `${isZH ? "总时间：" : "Total time: "}${totalText}`;
  if (!currentTotal) added.insertAdjacentElement("afterend", total);
  return true;
}

function actionQueueMenuFromNode(node) {
  if (node?.nodeType !== 1) return null;
  if (node.matches?.(ACTION_QUEUE_MENU_SELECTOR)) return node;
  return node.querySelector?.(ACTION_QUEUE_MENU_SELECTOR) ?? null;
}

function observeActionQueueMenus(scope) {
  const attach = () => {
    if (!document.body) return false;
    const existing = document.querySelector(ACTION_QUEUE_MENU_SELECTOR);
    if (existing) handleActionQueueMenue(existing);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const removed of record.removedNodes ?? []) {
          disconnectActionQueueObserver(removed);
        }
        for (const added of record.addedNodes ?? []) {
          const menu = actionQueueMenuFromNode(added);
          if (menu) handleActionQueueMenue(menu);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    scope.add(() => observer.disconnect());
    return true;
  };
  if (!attach())
    scope.event(document, "DOMContentLoaded", attach, { once: true });
}

runtime.onMessage("actions_updated", scheduleActionQueueRefresh);
runtime.onMessage("action_completed", scheduleActionQueueRefresh);

function getOriTextFromElement(element) {
  if (!element) {
    console.error(
      runtime.config.isZH
        ? "[MWITools] 无法读取空元素的文字。"
        : "[MWITools] Cannot read text from a missing element.",
    );
    return "";
  }
  return element.getAttribute("script_translatedfrom") || element.textContent;
}

Object.assign(runtime.api, {
  add3rdPartyLinks,
  disconnectActionQueueObserver,
  disconnectActionQueueObservers: disconnectActionQueueObserver,
  getActiveActionQueueObserverCount: () => (activeQueue === null ? 0 : 1),
  getOriTextFromElement,
  handleActionQueueMenue,
  handleActionQueueMenueCalculateTime,
  observeActionQueueMenus,
});
