import assert from "node:assert/strict";
import test, { after } from "node:test";

import { JSDOM } from "jsdom";
import { formatQueueDuration } from "../src/core/time-format.js";

const dom = new JSDOM(
  "<!doctype html><html><head></head><body></body></html>",
  {
    url: "https://www.milkywayidle.com/",
  },
);
Object.assign(globalThis, {
  document: dom.window.document,
  localStorage: dom.window.localStorage,
  location: dom.window.location,
  MutationObserver: dom.window.MutationObserver,
  window: dom.window,
});
globalThis.GM_addStyle = (css) => {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  return style;
};

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/state.js");
await import("../src/core/action-projection.js");
await import("../src/core/message-state.js");
await import("../src/core/messages.js");
await import("../src/features/settings-and-notifications.js");
await import("../src/features/navigation-action-queue.js");
await import("../src/features/legacy-lifecycle.js");
const { clearEnhancementHoverPanelContext, setEnhancementHoverPanelContext } =
  await import("../src/features/item-tooltips.js");

after(async () => {
  for (const { id } of runtime.features.list()) {
    await runtime.features.disable(id);
  }
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
runtime.state.initData_characterItems = [];

test("market price autofill releases removed lists and reattaches to replacements", async () => {
  const originalHandler = runtime.api.handleMarketNewOrder;
  const seen = [];
  runtime.api.handleMarketNewOrder = (node) => seen.push(node);
  const list = () => {
    const node = document.createElement("div");
    node.className = "MarketplacePanel_marketListings__1GCyQ";
    return node;
  };
  const addModal = (parent) => {
    const node = document.createElement("div");
    node.className = "Modal_modalContainer__3B80m";
    parent.append(node);
    return node;
  };
  try {
    await runtime.features.handleCharacterData({ character: { id: 1 } });
    document.body.replaceChildren(list());
    await runtime.settings.set("fillMarketOrderPrice", true, {
      persist: false,
      force: true,
    });
    await runtime.features.restart("fillMarketOrderPrice");
    let current = document.body.firstElementChild;
    const first = addModal(current);
    await settle();
    assert.deepEqual(seen, [first]);
    for (let cycle = 0; cycle < 3; cycle++) {
      const detached = current;
      detached.remove();
      await settle();
      seen.length = 0;
      addModal(detached);
      await settle();
      assert.equal(seen.length, 0, "detached lists must no longer be observed");
      current = list();
      document.body.append(current);
      await settle();
      const replacement = addModal(current);
      await settle();
      assert.deepEqual(seen, [replacement], "replacement has one listener");
    }
    await runtime.features.disable("fillMarketOrderPrice");
    seen.length = 0;
    addModal(current);
    await settle();
    assert.equal(seen.length, 0);
  } finally {
    await runtime.features.disable("fillMarketOrderPrice");
    runtime.api.handleMarketNewOrder = originalHandler;
    document.body.replaceChildren();
  }
});

test("inventory lifecycle restores a summary removed beside a reused inventory node", async () => {
  const originalSchedule = runtime.api.scheduleNetworthRefresh;
  let refreshes = 0;
  runtime.api.scheduleNetworthRefresh = () => {
    refreshes += 1;
  };
  runtime.settings.settingsMap.invWorth.isTrue = true;
  await runtime.features.handleCharacterData({ character: { id: 1 } });
  await runtime.features.restart("invWorth");

  document.body.innerHTML = `
    <section>
      <div id="script_inventory_summary"></div>
      <div class="Inventory_items__fixture script_buildScore_added">
        <div class="Inventory_itemGrid__fixture"></div>
      </div>
    </section>`;
  refreshes = 0;
  document.querySelector("#script_inventory_summary").remove();
  await settle();

  assert.ok(refreshes >= 1);
  await runtime.features.disable("invWorth");
  runtime.api.scheduleNetworthRefresh = originalSchedule;
});

test("disabling queue timing disconnects observers that could recreate output", async () => {
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [],
  };
  runtime.state.initData_actionDetailMap = {
    "/actions/crafting/current": {
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      outputItems: [],
      inputItems: [],
    },
    "/actions/crafting/queued": {
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      outputItems: [],
      inputItems: [],
    },
  };
  runtime.state.currentActionsHridList = [
    {
      actionHrid: "/actions/crafting/current",
      maxCount: 2,
      currentCount: 1,
    },
    {
      actionHrid: "/actions/crafting/queued",
      maxCount: 3,
      currentCount: 0,
    },
  ];
  runtime.api.getTotalEffiPercentage = () => 0;
  runtime.api.getToolsSpeedBuffByActionHrid = () => 0;
  runtime.api.timeReadable = () => "30s";
  await runtime.features.handleCharacterData({ character: { id: 1 } });
  await runtime.settings.set("actionQueue", true, {
    persist: false,
    force: true,
  });

  document.body.innerHTML = `
    <div id="host">
      <div class="QueuedActions_queuedActionsEditMenu__3OoQH">
        <div class="QueuedActions_actions__2Lur6">
          <div class="QueuedActions_action__r3HlD">
            <div class="QueuedActions_dragHandle__3np-M"><svg aria-label="drag"></svg></div>
            <button><svg aria-label="top"></svg></button>
            <button disabled><svg aria-label="down"></svg></button>
            <div class="QueuedActions_actionText__3REPk">
              <div class="QueuedActions_text__3iRiY"><span>#2</span><svg></svg><span>Long production name</span></div>
              <div title="Game tooltip">+5</div><div>Repeat 1,234,567,890 times</div>
            </div>
            <button><svg aria-label="remove"></svg></button>
          </div>
        </div>
      </div>
    </div>`;
  const menu = document.querySelector(
    ".QueuedActions_queuedActionsEditMenu__3OoQH",
  );
  const list = menu.querySelector(".QueuedActions_actions__2Lur6");
  runtime.api.handleActionQueueMenue(menu);
  const row = list.firstElementChild;
  const time = row.querySelector(":scope > .script_actionTime");
  const remove = row.querySelector("button:last-of-type");
  const actionText = row.querySelector(".QueuedActions_actionText__3REPk");
  const name = actionText.querySelector("span:last-child");
  const count = actionText.lastElementChild;
  assert.equal(window.getComputedStyle(row).flexWrap, "nowrap");
  assert.equal(window.getComputedStyle(actionText).minWidth, "0px");
  for (const node of [name, count]) {
    assert.equal(window.getComputedStyle(node).whiteSpace, "nowrap");
    assert.equal(window.getComputedStyle(node).textOverflow, "ellipsis");
    assert.equal(node.title, node.textContent);
  }
  for (const control of row.querySelectorAll(
    "button,.QueuedActions_dragHandle__3np-M",
  )) {
    assert.equal(window.getComputedStyle(control).flexShrink, "0");
  }
  assert.equal(window.getComputedStyle(time).textOverflow, "ellipsis");
  assert.equal(time.title, time.textContent);
  assert.equal(window.getComputedStyle(time.lastElementChild).display, "block");
  assert.ok(
    Number(window.getComputedStyle(remove).order) >
      Number(window.getComputedStyle(time).order),
  );
  const total = document.querySelector("#script_queueTotalTime");
  assert.equal(total.title, total.textContent);
  assert.equal(window.getComputedStyle(total).whiteSpace, "nowrap");
  const menuStyle = window.getComputedStyle(menu);
  assert.equal(menuStyle.minWidth, "0px");
  assert.equal(menuStyle.maxWidth, "100%");
  assert.equal(menuStyle.width, "344px");
  assert.equal(window.getComputedStyle(total).width, menuStyle.width);
  count.textContent = "Repeat ∞ times";
  runtime.api.handleActionQueueMenueCalculateTime(menu);
  assert.equal(count.title, count.textContent);
  assert.equal(row.querySelectorAll(".script_actionTime").length, 1);

  await runtime.settings.set("actionQueue", false, { persist: false });
  assert.equal(name.hasAttribute("title"), false);
  assert.equal(count.hasAttribute("title"), false);
  assert.equal(actionText.children[1].title, "Game tooltip");
  assert.equal(menu.classList.contains("mwi-adaptive-queue"), false);
  assert.equal(document.querySelector(".script_actionTime"), null);
  assert.equal(document.querySelector("#script_queueTotalTime"), null);
  list.append(document.createElement("span"));
  await settle();
  assert.equal(document.querySelector(".script_actionTime"), null);
  assert.equal(document.querySelector("#script_queueTotalTime"), null);
});

test("queue timing mounts while hover prices are disabled", async () => {
  await runtime.settings.set("itemTooltip_prices", false, {
    persist: false,
    force: true,
  });
  await runtime.settings.set("actionQueue", true, {
    persist: false,
    force: true,
  });
  document.body.replaceChildren();
  const popper = document.createElement("div");
  popper.className = "MuiTooltip-popper";
  popper.innerHTML = `
    <div class="QueuedActions_queuedActionsEditMenu__3OoQH">
      <div class="QueuedActions_actions__2Lur6">
        <div class="QueuedActions_action__r3HlD"><div></div></div>
      </div>
    </div>`;
  document.body.append(popper);
  await settle();
  assert.ok(document.querySelector(".script_actionTime"));
  assert.ok(document.querySelector("#script_queueTotalTime"));
  await runtime.settings.set("actionQueue", false, { persist: false });
  await runtime.settings.set("itemTooltip_prices", true, { persist: false });
});

test("queued action timing uses community speed and total efficiency", () => {
  const originalLanguage = runtime.config.isZH;
  runtime.config.isZH = true;
  runtime.settings.settingsMap.actionQueue.isTrue = true;
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [],
  };
  runtime.state.currentEquipmentMap = {};
  runtime.state.actionTypeBuffSources = {
    communityActionTypeBuffsMap: {
      "/action_types/crafting": [
        { typeHrid: "/buff_types/action_speed", flatBoost: 0.25 },
      ],
    },
  };
  runtime.state.initData_actionDetailMap = {
    "/actions/crafting/current": {
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      outputItems: [],
    },
    "/actions/crafting/queued": {
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
      outputItems: [],
    },
  };
  runtime.state.currentActionsHridList = [
    {
      actionHrid: "/actions/crafting/current",
      maxCount: 1,
      currentCount: 0,
    },
    {
      actionHrid: "/actions/crafting/queued",
      maxCount: 4,
      currentCount: 0,
    },
  ];
  runtime.api.getTotalEffiPercentage = () => 100;
  runtime.api.timeReadable = (seconds) => `${seconds}s`;
  document.body.innerHTML = `<div class="QueuedActions_queuedActionsEditMenu__3OoQH"><div class="QueuedActions_actions__2Lur6"><div class="QueuedActions_action__r3HlD"><div></div></div></div></div>`;

  const menu = document.querySelector(
    ".QueuedActions_queuedActionsEditMenu__3OoQH",
  );
  try {
    runtime.api.handleActionQueueMenueCalculateTime(menu);
    assert.match(
      document.querySelector(".script_actionTime").textContent,
      /^16秒（\d{2}:\d{2}:\d{2}）$/,
    );
    assert.match(
      document.querySelector("#script_queueTotalTime").textContent,
      /^总时间：20秒（\d{2}:\d{2}:\d{2}）$/,
    );
  } finally {
    runtime.config.isZH = originalLanguage;
    runtime.api.disconnectActionQueueObserver();
  }
});

test("queue totals keep the finite prefix and stop at the first infinity", () => {
  runtime.config.isZH = true;
  runtime.settings.settingsMap.actionQueue.isTrue = true;
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_characterItems = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [],
  };
  runtime.state.actionTypeBuffSources = {};
  runtime.api.getTotalEffiPercentage = () => 0;
  runtime.api.getToolsSpeedBuffByActionHrid = () => 0;
  runtime.state.initData_actionDetailMap = Object.fromEntries(
    ["current", "queued", "infinite", "unreachable"].map((name) => [
      `/actions/crafting/${name}`,
      {
        type: "/action_types/crafting",
        baseTimeCost: 60_000_000_000,
        outputItems: [],
      },
    ]),
  );
  runtime.state.currentActionsHridList = [
    {
      id: "current",
      ordinal: 0,
      actionHrid: "/actions/crafting/current",
      maxCount: 90,
      currentCount: 0,
    },
    {
      id: "queued",
      ordinal: 1,
      actionHrid: "/actions/crafting/queued",
      maxCount: 10,
      currentCount: 0,
    },
    {
      id: "infinite",
      ordinal: 2,
      actionHrid: "/actions/crafting/infinite",
      maxCount: 0,
      currentCount: 0,
    },
    {
      id: "unreachable",
      ordinal: 3,
      actionHrid: "/actions/crafting/unreachable",
      maxCount: 5,
      currentCount: 0,
    },
  ];
  document.body.innerHTML = `<div><div class="QueuedActions_queuedActionsEditMenu__3OoQH"><div class="QueuedActions_actions__2Lur6">${'<div class="QueuedActions_action__r3HlD"><div></div></div>'.repeat(3)}</div></div></div>`;
  const menu = document.querySelector(
    ".QueuedActions_queuedActionsEditMenu__3OoQH",
  );
  const rows = menu.querySelectorAll(".QueuedActions_action__r3HlD");
  const stale = document.createElement("div");
  stale.className = "script_actionTime";
  stale.textContent = "stale";
  rows[2].firstElementChild.append(stale);

  runtime.api.handleActionQueueMenueCalculateTime(menu);

  assert.equal(
    document.querySelector("#script_queueTotalTime").textContent,
    "总时间：1小时40分 + ∞",
  );
  assert.match(
    rows[0].querySelector(".script_actionTime").textContent,
    /^10分/,
  );
  const infinite = rows[1].querySelector(".script_actionTime");
  assert.equal(infinite.textContent, "∞");
  assert.ok(infinite.classList.contains("mwi-queue-infinite"));
  assert.equal(infinite.childElementCount, 0);
  assert.equal(
    rows[2].querySelector(".script_actionTime span").textContent,
    "完成时间未知",
  );
  assert.match(
    rows[2].querySelector(".script_actionTime").title,
    /^5分（完成时间未知：前序动作无限）$/,
  );
  assert.equal(stale.parentElement, rows[2]);

  runtime.state.currentActionsHridList = [
    {
      id: "infinite",
      ordinal: 0,
      actionHrid: "/actions/crafting/infinite",
      maxCount: 0,
      currentCount: 0,
    },
    {
      id: "queued",
      ordinal: 1,
      actionHrid: "/actions/crafting/queued",
      maxCount: 10,
      currentCount: 0,
    },
  ];
  rows[2].remove();
  rows[1].remove();
  runtime.api.handleActionQueueMenueCalculateTime(menu);
  assert.equal(
    document.querySelector("#script_queueTotalTime").textContent,
    "总时间：∞",
  );
  assert.match(
    rows[0].querySelector(".script_actionTime").title,
    /^10分（完成时间未知：前序动作无限）$/,
  );

  runtime.state.currentActionsHridList = [
    {
      id: "unavailable",
      ordinal: 0,
      actionHrid: "/actions/crafting/unknown",
      maxCount: 1,
      currentCount: 0,
    },
    runtime.state.currentActionsHridList[1],
  ];
  runtime.api.handleActionQueueMenueCalculateTime(menu);
  assert.equal(
    document.querySelector("#script_queueTotalTime").textContent,
    "总时间：无法预计",
  );
  assert.equal(
    rows[0].querySelector(".script_actionTime").title,
    "10分（完成时间未知：前序动作无法预计）",
  );
});

test("a progressed infinite action stays infinite after a finite action moves ahead", () => {
  runtime.config.isZH = true;
  runtime.state.currentActionsHridList = [
    {
      id: "infinite",
      ordinal: 1,
      actionHrid: "/actions/crafting/infinite",
      hasMaxCount: false,
      maxCount: 0,
      currentCount: 5,
    },
    {
      id: "finite",
      actionHrid: "/actions/crafting/queued",
      hasMaxCount: true,
      maxCount: 10,
      currentCount: 0,
    },
  ];
  document.body.innerHTML = `<div><div class="QueuedActions_queuedActionsEditMenu__3OoQH"><div class="QueuedActions_actions__2Lur6"><div class="QueuedActions_action__r3HlD"><div></div></div></div></div></div>`;
  const menu = document.querySelector(
    ".QueuedActions_queuedActionsEditMenu__3OoQH",
  );

  runtime.api.handleActionQueueMenueCalculateTime(menu);

  assert.equal(menu.querySelector(".script_actionTime").textContent, "∞");
  assert.equal(
    document.querySelector("#script_queueTotalTime").textContent,
    "总时间：10分 + ∞",
  );
});

test("open queue timing refreshes after an actions_updated reorder", async () => {
  runtime.settings.settingsMap.actionQueue.isTrue = true;
  runtime.state.currentActionsHridList = [
    {
      id: 1,
      ordinal: 0,
      actionHrid: "/actions/crafting/current",
      maxCount: 1,
      currentCount: 0,
    },
    {
      id: 2,
      ordinal: 1,
      actionHrid: "/actions/crafting/queued",
      maxCount: 2,
      currentCount: 0,
    },
    {
      id: 3,
      ordinal: 2,
      actionHrid: "/actions/crafting/unreachable",
      maxCount: 3,
      currentCount: 0,
    },
  ];
  document.body.innerHTML = `<div><div class="QueuedActions_queuedActionsEditMenu__3OoQH"><div class="QueuedActions_actions__2Lur6"><div class="QueuedActions_action__r3HlD"><div></div></div><div class="QueuedActions_action__r3HlD"><div></div></div></div></div></div>`;
  const menu = document.querySelector(
    ".QueuedActions_queuedActionsEditMenu__3OoQH",
  );
  const list = menu.querySelector(".QueuedActions_actions__2Lur6");
  runtime.api.handleActionQueueMenue(menu);
  assert.match(list.children[0].textContent, /^2分/);

  list.insertBefore(list.children[1], list.children[0]);
  runtime.api.handleMessage(
    JSON.stringify({
      type: "actions_updated",
      endCharacterActions: [
        { id: "2", ordinal: 2 },
        { id: "3", ordinal: 1 },
      ],
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 130));

  assert.match(list.children[0].textContent, /^3分/);
  assert.match(list.children[1].textContent, /^2分/);
  assert.equal(runtime.state.currentActionsHridList.length, 3);
  runtime.api.disconnectActionQueueObserver();
});

test("queue durations use at most the two largest units and omit zeroes", () => {
  for (const [seconds, zh, en] of [
    [0, "0秒", "0s"],
    [45, "45秒", "45s"],
    [60, "1分", "1m"],
    [367, "6分7秒", "6m 7s"],
    [3599, "59分59秒", "59m 59s"],
    [3600, "1小时", "1h"],
    [3659, "1小时", "1h"],
    [14759, "4小时5分", "4h 5m"],
    [86399.9, "23小时59分", "23h 59m"],
    [86400, "1天", "1d"],
    [89999, "1天", "1d"],
    [187199, "2天3小时", "2d 3h"],
    [Infinity, "∞", "∞"],
    [NaN, "—", "—"],
  ]) {
    assert.equal(formatQueueDuration(seconds), zh);
    assert.equal(formatQueueDuration(seconds, false), en);
  }
});

test("the queue keeps precise finish times on hover and adds durations before compacting", () => {
  const originalNow = Date.now;
  const originalLanguage = runtime.config.isZH;
  const originalEfficiency = runtime.api.getTotalEffiPercentage;
  const originalSpeed = runtime.api.getToolsSpeedBuffByActionHrid;
  Date.now = () => new Date(2026, 7, 13, 23, 30, 0).getTime();
  runtime.config.isZH = true;
  runtime.state.actionTypeBuffSources = {};
  runtime.state.initData_actionDetailMap = {
    "/actions/crafting/current": {
      type: "/action_types/crafting",
      baseTimeCost: 3_659_000_000_000,
      outputItems: [],
    },
    "/actions/crafting/queued": {
      type: "/action_types/crafting",
      baseTimeCost: 3_735_000_000_000,
      outputItems: [],
    },
  };
  runtime.state.currentActionsHridList = [
    {
      actionHrid: "/actions/crafting/current",
      maxCount: 1,
      currentCount: 0,
    },
    {
      actionHrid: "/actions/crafting/queued",
      maxCount: 26,
      currentCount: 0,
    },
  ];
  runtime.api.getTotalEffiPercentage = () => 0;
  runtime.api.getToolsSpeedBuffByActionHrid = () => 0;
  document.body.innerHTML = `<div class="QueuedActions_queuedActionsEditMenu__3OoQH"><div class="QueuedActions_actions__2Lur6"><div class="QueuedActions_action__r3HlD"><div></div></div></div></div>`;
  try {
    runtime.api.handleActionQueueMenueCalculateTime(
      document.body.firstElementChild,
    );
    const row = document.querySelector(".script_actionTime");
    const total = document.querySelector("#script_queueTotalTime");
    assert.equal(row.textContent, "1天2小时（03:29）（+2天）");
    assert.equal(row.title, "1天2小时58分30秒（03:29:29）（+2天）");
    assert.equal(total.textContent, "总时间：1天3小时（03:29）（+2天）");
    assert.equal(total.title, "总时间：1天3小时59分29秒（03:29:29）（+2天）");

    runtime.state.currentActionsHridList[1].maxCount = 1;
    runtime.api.handleActionQueueMenueCalculateTime(
      document.body.firstElementChild,
    );
    assert.equal(row.textContent, "1小时2分（01:33）（+1天）");
    assert.equal(row.title, "1小时2分15秒（01:33:14）（+1天）");
    assert.equal(total.textContent, "总时间：2小时3分（01:33）（+1天）");
    assert.equal(total.title, "总时间：2小时3分14秒（01:33:14）（+1天）");
  } finally {
    Date.now = originalNow;
    runtime.config.isZH = originalLanguage;
    runtime.api.getTotalEffiPercentage = originalEfficiency;
    runtime.api.getToolsSpeedBuffByActionHrid = originalSpeed;
  }
});

test("replacing one hundred queue menus retains only the active observer", () => {
  runtime.settings.settingsMap.actionQueue.isTrue = true;
  for (let index = 0; index < 100; index += 1) {
    const root = document.createElement("div");
    root.innerHTML = `<div class="QueuedActions_queuedActionsEditMenu__3OoQH"><div class="QueuedActions_actions__2Lur6"><div class="QueuedActions_action__r3HlD"><div></div></div></div></div>`;
    document.body.append(root);
    const menu = root.firstElementChild;
    runtime.api.handleActionQueueMenue(menu);
    assert.equal(runtime.api.getActiveActionQueueObserverCount(), 1);
    root.remove();
    runtime.api.disconnectActionQueueObserver(root);
    assert.equal(runtime.api.getActiveActionQueueObserverCount(), 0);
  }
});

test("open queue adds the live remainder once and updates after a completed cycle", async (t) => {
  await import("../src/features/action-dashboard.js");
  let now = new Date(2026, 7, 13, 12).getTime();
  t.mock.method(Date, "now", () => now);
  runtime.config.isZH = true;
  runtime.settings.settingsMap.actionQueue.isTrue = true;
  runtime.state.initData_characterSkills = [];
  runtime.state.initData_actionTypeDrinkSlotsMap = {
    "/action_types/crafting": [],
  };
  runtime.state.actionTypeBuffSources = {};
  runtime.api.getTotalEffiPercentage = () => 0;
  runtime.api.getToolsSpeedBuffByActionHrid = () => 0;
  runtime.state.initData_actionDetailMap = {
    "/actions/crafting/current": {
      name: "Current",
      type: "/action_types/crafting",
      baseTimeCost: 10_000_000_000,
    },
    "/actions/crafting/queued": {
      type: "/action_types/crafting",
      baseTimeCost: 6_000_000_000,
    },
  };
  runtime.state.currentActionsHridList = [2, 2, 3].map((maxCount, ordinal) => ({
    id: ordinal + 1,
    ordinal,
    actionHrid: ordinal
      ? "/actions/crafting/queued"
      : "/actions/crafting/current",
    maxCount,
    currentCount: 0,
  }));
  document.body.innerHTML = `
    <div class="Header_currentAction__test">
      <div class="Header_actionName__test">Current</div>
      <div class="ProgressBar_progressBar__test" style="--duration:10">
        <div class="ProgressBar_active__test" style="transform:matrix(0.7,0,0,1,0,0)"></div>
      </div>
    </div>
    <div class="QueuedActions_queuedActionsEditMenu__3OoQH">
      <div class="QueuedActions_actions__2Lur6">
        <div class="QueuedActions_action__r3HlD" data-action-id="2"></div>
        <div class="QueuedActions_action__r3HlD" data-action-id="3"></div>
      </div>
    </div>`;
  const menu = document.body.lastElementChild;
  t.after(() => runtime.api.disconnectActionQueueObserver());
  runtime.api.handleActionQueueMenue(menu);
  const estimates = () =>
    Array.from(
      menu.querySelectorAll(".script_actionTime"),
      (row) => row.textContent,
    );
  const total = document.querySelector("#script_queueTotalTime");
  assert.deepEqual(estimates(), ["12秒（12:00:25）", "18秒（12:00:43）"]);
  assert.equal(total.textContent, "总时间：43秒（12:00:43）");

  now += 3000;
  document.querySelector(".ProgressBar_active__test").style.transform =
    "matrix(0,0,0,1,0,0)";
  runtime.api.handleMessage(
    JSON.stringify({
      type: "action_completed",
      endCharacterAction: { id: 1, currentCount: 1 },
    }),
  );
  await settle();
  assert.deepEqual(estimates(), ["12秒（12:00:25）", "18秒（12:00:43）"]);
  assert.equal(total.textContent, "总时间：40秒（12:00:43）");

  document.querySelector(".Header_actionName__test").textContent = "Other";
  document
    .querySelector(".ProgressBar_progressBar__test")
    .style.setProperty("--duration", "2");
  runtime.api.handleActionQueueMenueCalculateTime(menu);
  assert.equal(total.textContent, "总时间：40秒（12:00:43）");
});

test("tooltip observer ignores text nodes added to the page", async () => {
  const errors = [];
  const onError = (event) => {
    errors.push(event.error ?? event.message);
    event.preventDefault();
  };
  window.addEventListener("error", onError);
  await runtime.features.enable("itemTooltip_prices");
  document.body.append(document.createTextNode("plain text mutation"));
  await settle();
  await runtime.features.disable("itemTooltip_prices");
  window.removeEventListener("error", onError);
  assert.deepEqual(errors, []);
});

test("profit tooltips require the configured key in either hover order", async () => {
  const calls = [];
  const originalShow = runtime.api.showProductionProfitPanel;
  const originalDismiss = runtime.api.dismissHoverPanel;
  runtime.api.showProductionProfitPanel = (anchor, itemHrid, options) => {
    calls.push({ type: "show", anchor, itemHrid, options });
    return {};
  };
  runtime.api.dismissHoverPanel = () => calls.push({ type: "dismiss" });
  runtime.api.setTooltipProfitShortcut({ code: "Control", display: "Ctrl" });
  runtime.settings.settingsMap.itemTooltip_profitRequireKey.isTrue = true;
  runtime.settings.settingsMap.itemTooltip_profit.isTrue = true;
  runtime.state.initData_actionDetailMap = {
    "/actions/foraging/key-test": {
      hrid: "/actions/foraging/key-test",
      type: "/action_types/foraging",
    },
  };
  const card = document.createElement("div");
  card.className = "SkillAction_skillAction__fixture";
  card.__reactFiber$keyTest = {
    memoizedProps: {
      actionDetail:
        runtime.state.initData_actionDetailMap["/actions/foraging/key-test"],
    },
  };
  const input = document.createElement("input");
  document.body.replaceChildren(card, input);
  await runtime.features.enable("itemTooltip_prices");
  await runtime.features.enable("itemTooltip_profit");

  card.dispatchEvent(new dom.window.MouseEvent("mouseover", { bubbles: true }));
  assert.equal(
    calls.some((call) => call.type === "show"),
    false,
  );
  window.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );
  assert.equal(calls.filter((call) => call.type === "show").length, 1);
  window.dispatchEvent(
    new dom.window.KeyboardEvent("keyup", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );

  card.dispatchEvent(new dom.window.MouseEvent("mouseout", { bubbles: true }));
  calls.length = 0;
  window.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );
  card.dispatchEvent(new dom.window.MouseEvent("mouseover", { bubbles: true }));
  assert.equal(calls.filter((call) => call.type === "show").length, 1);
  window.dispatchEvent(
    new dom.window.KeyboardEvent("keyup", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );

  calls.length = 0;
  input.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );
  assert.equal(calls.filter((call) => call.type === "show").length, 1);
  input.dispatchEvent(
    new dom.window.KeyboardEvent("keyup", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );

  calls.length = 0;
  runtime.api.setTooltipProfitShortcut({ code: "KeyK", display: "K" });
  input.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", {
      key: "k",
      code: "KeyK",
      bubbles: true,
    }),
  );
  assert.equal(
    calls.some((call) => call.type === "show"),
    false,
  );
  runtime.api.setTooltipProfitShortcut({ code: "Control", display: "Ctrl" });

  const touchEvent = (type, x, y, pointerId = 7) => {
    const event = new dom.window.MouseEvent(type, {
      bubbles: true,
      clientX: x,
      clientY: y,
    });
    Object.defineProperties(event, {
      pointerType: { value: "touch" },
      pointerId: { value: pointerId },
    });
    return event;
  };
  calls.length = 0;
  card.dispatchEvent(touchEvent("pointerdown", 10, 10));
  await new Promise((resolve) => setTimeout(resolve, 820));
  assert.equal(calls.filter((call) => call.type === "show").length, 1);
  assert.equal(calls.find((call) => call.type === "show").options.sticky, true);
  card.dispatchEvent(touchEvent("pointerup", 10, 10));
  assert.equal(
    calls.some((call) => call.type === "dismiss"),
    false,
  );

  calls.length = 0;
  card.dispatchEvent(touchEvent("pointerdown", 10, 10));
  card.dispatchEvent(touchEvent("pointermove", 40, 40));
  await new Promise((resolve) => setTimeout(resolve, 820));
  assert.equal(
    calls.some((call) => call.type === "show"),
    false,
  );

  const secondCard = document.createElement("div");
  secondCard.className = "SkillAction_skillAction__fixture";
  secondCard.__reactFiber$keyTest = card.__reactFiber$keyTest;
  document.body.append(secondCard);
  calls.length = 0;
  secondCard.dispatchEvent(touchEvent("pointerdown", 15, 15, 8));
  runtime.api.clearTooltipProfitHoverContext(card, null, {
    preserveTouchPress: true,
  });
  secondCard.dispatchEvent(
    new dom.window.MouseEvent("mouseover", { bubbles: true }),
  );
  await new Promise((resolve) => setTimeout(resolve, 820));
  assert.equal(calls.filter((call) => call.type === "show").length, 1);
  assert.equal(calls.find((call) => call.type === "show").anchor, secondCard);
  assert.equal(calls.find((call) => call.type === "show").options.sticky, true);
  secondCard.dispatchEvent(touchEvent("pointerup", 15, 15, 8));

  await runtime.features.disable("itemTooltip_profit");
  await runtime.features.disable("itemTooltip_prices");
  runtime.api.showProductionProfitPanel = originalShow;
  runtime.api.dismissHoverPanel = originalDismiss;
});

test("enhancement costs share the tooltip key and touch long press", async () => {
  const originalShow = runtime.api.showEnhancementCostPanel;
  const originalHide = runtime.api.hideEnhancementCostPanel;
  const calls = [];
  runtime.api.showEnhancementCostPanel = (anchor, plan, options) => {
    calls.push({ type: "show", anchor, plan, options });
    return {};
  };
  runtime.api.hideEnhancementCostPanel = () => calls.push({ type: "hide" });
  runtime.api.setTooltipProfitShortcut({ code: "Control", display: "Ctrl" });
  runtime.settings.settingsMap.itemTooltip_profitRequireKey.isTrue = true;
  runtime.settings.settingsMap.enhanceSim.isTrue = true;
  const anchor = document.createElement("div");
  document.body.replaceChildren(anchor);
  await runtime.features.enable("itemTooltip_prices");

  setEnhancementHoverPanelContext(anchor, { status: "complete" });
  assert.equal(calls.filter((call) => call.type === "show").length, 0);
  window.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );
  assert.equal(calls.filter((call) => call.type === "show").length, 1);
  window.dispatchEvent(
    new dom.window.KeyboardEvent("keyup", {
      key: "Control",
      code: "ControlLeft",
      bubbles: true,
    }),
  );
  assert.equal(calls.at(-1).type, "hide");

  calls.length = 0;
  const touch = new dom.window.MouseEvent("pointerdown", {
    bubbles: true,
    clientX: 10,
    clientY: 10,
  });
  Object.defineProperties(touch, {
    pointerType: { value: "touch" },
    pointerId: { value: 19 },
  });
  anchor.dispatchEvent(touch);
  await new Promise((resolve) => setTimeout(resolve, 820));
  assert.equal(calls.filter((call) => call.type === "show").length, 1);
  assert.equal(calls.find((call) => call.type === "show").options.sticky, true);
  const touchEnd = new dom.window.MouseEvent("pointerup", {
    bubbles: true,
    clientX: 10,
    clientY: 10,
  });
  Object.defineProperties(touchEnd, {
    pointerType: { value: "touch" },
    pointerId: { value: 19 },
  });
  anchor.dispatchEvent(touchEnd);
  assert.equal(
    calls.some((call) => call.type === "hide"),
    false,
  );

  await runtime.settings.set("enhanceSim", false, { persist: false });
  assert.equal(calls.at(-1).type, "hide");
  await runtime.settings.set("enhanceSim", true, { persist: false });
  clearEnhancementHoverPanelContext(anchor);
  await runtime.features.disable("itemTooltip_prices");
  runtime.api.showEnhancementCostPanel = originalShow;
  runtime.api.hideEnhancementCostPanel = originalHide;
});
