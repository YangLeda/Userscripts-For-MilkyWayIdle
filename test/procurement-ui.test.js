import assert from "node:assert/strict";
import test, { after } from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM(
  "<!doctype html><html><head></head><body></body></html>",
  {
    url: "https://www.milkywayidle.com/",
    pretendToBeVisual: true,
  },
);
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.location = dom.window.location;
globalThis.window = dom.window;
globalThis.Event = dom.window.Event;
localStorage.setItem("i18nextLng", "en-US");

const { runtime } = await import("../src/core/runtime.js");
await import("../src/core/config.js");
await import("../src/core/game-data.js");
await import("../src/core/state.js");
await import("../src/core/market.js");
await import("../src/core/action-projection.js");
await import("../src/core/procurement.js");
await import("../src/core/planning.js");
await import("../src/core/train-planning.js");
await import("../src/features/planning.js");
await import("../src/features/action-dashboard.js");
const { sortProductionPlans } = await import("../src/features/procurement.js");
const { registerGameLocaleResources } =
  await import("../src/core/game-localization.js");
registerGameLocaleResources("zh", {
  itemNames: {
    "/items/cotton": "棉花",
    "/items/cotton_fabric": "棉布",
  },
  actionNames: {
    "/actions/tailoring/cotton_fabric": "棉花布料",
  },
  monsterNames: { "/monsters/rat": "老鼠" },
  abilityNames: { "/abilities/strike": "猛击" },
});

// The shopping module follows the MWITools-wide language flag.
runtime.config.isZH = false;

runtime.state.initData_itemDetailMap = {
  "/items/nail": { name: "Nail", isTradable: true },
  "/items/board": { name: "Board", isTradable: true },
  "/items/astral_enhancer": { name: "Astral Enhancer" },
  "/items/protection_mirror": { name: "Protection Mirror" },
  "/items/coin": { name: "Coin" },
};
runtime.state.initData_actionDetailMap = {
  "/actions/crafting/board": {
    hrid: "/actions/crafting/board",
    name: "Board",
    type: "/action_types/crafting",
    inputItems: [{ itemHrid: "/items/nail", count: 2 }],
    outputItems: [{ itemHrid: "/items/board", count: 1 }],
  },
};
runtime.state.initData_characterItems = [];
runtime.state.initData_characterSkills = [];
runtime.state.initData_actionTypeDrinkSlotsMap = {};
runtime.state.currentEquipmentMap = {};
runtime.state.actionTypeBuffSources = {};
runtime.state.initData_shopItemDetailMap = {};
runtime.api.getTeaBuffsByActionHrid = () => ({ lessResource: 0 });
runtime.api.resolveProductionAction = () => "/actions/crafting/board";
runtime.api.procurement.loadCharacterData("ui-character");

after(async () => {
  await runtime.features.disable("procurementAssistant");
});

test("procurement shares the plan, cart and train tabs with settings in the header", async () => {
  await runtime.features.handleCharacterData({ characterID: "ui-character" });
  const host = document.querySelector("#mwitools-procurement-host");
  assert.ok(host?.shadowRoot);
  assert.deepEqual(
    [...host.shadowRoot.querySelectorAll(".tab")].map((tab) => tab.dataset.tab),
    ["plans", "cart", "train"],
  );
  assert.ok(host.shadowRoot.querySelector(".handle svg"));
  assert.equal(host.shadowRoot.querySelector(".handle").textContent.trim(), "");
  assert.equal(
    host.shadowRoot.querySelector(".title").textContent,
    "Production & Shopping",
  );
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.procurement.addToCart({
    itemHrid: "/items/nail",
    name: "Nail",
    quantity: 1,
  });
  host.shadowRoot.querySelector(".settings-toggle").click();
  assert.ok(host.shadowRoot.querySelector(".setting-section"));
  const safetySelect = host.shadowRoot.querySelector(
    '[data-procurement-setting="safetyLevel"]',
  );
  runtime.api.renderProcurementShell();
  assert.equal(
    host.shadowRoot.querySelector('[data-procurement-setting="safetyLevel"]'),
    safetySelect,
  );
  assert.match(safetySelect.querySelector("option").textContent, /Off/);
  assert.match(
    host.shadowRoot.querySelector("style").textContent,
    /select option\{background:#f4f6fa;color:#172033\}/,
  );
  assert.doesNotMatch(host.shadowRoot.textContent, /[\u3400-\u9fff]/);
  assert.match(host.shadowRoot.textContent, /Expand after adding/);
  const threshold = host.shadowRoot.querySelector(
    '[data-procurement-setting="safetyThreshold"]',
  );
  const previousThreshold =
    runtime.api.procurement.getSettings().safetyThreshold;
  threshold.focus();
  threshold.value = "17";
  for (let i = 0; i < 4; i++) runtime.api.renderProcurementShell();
  assert.equal(host.shadowRoot.activeElement, threshold);
  assert.equal(threshold.value, "17");
  threshold.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  assert.equal(runtime.api.procurement.getSettings().safetyThreshold, 17);
  runtime.api.procurement.setSetting("safetyThreshold", previousThreshold);
  host.shadowRoot.querySelector('.tab[data-tab="cart"]').click();
  assert.equal(host.shadowRoot.querySelector(".setting-section"), null);
  assert.equal(host.shadowRoot.querySelectorAll(".cart-row").length, 1);
  assert.equal(
    Object.values(runtime.settings.catalog).some((setting) =>
      setting.id?.toLowerCase().includes("procurement"),
    ),
    true,
  );
  runtime.api.procurement.clearCart({ includeStarred: true });
});

test("the global shopping-cart switch removes and restores every procurement entry", async () => {
  assert.ok(document.querySelector("#mwitools-procurement-host"));
  await runtime.settings.set("procurementAssistant", false);
  assert.equal(document.querySelector("#mwitools-procurement-host"), null);
  assert.equal(
    document.querySelector("#mwitools-procurement-production"),
    null,
  );
  assert.equal(
    document.querySelector("#mwitools-procurement-market-nav"),
    null,
  );
  assert.equal(
    runtime.features.getStatus("procurementAssistant").status,
    "disabled",
  );

  await runtime.settings.set("procurementAssistant", true);
  assert.ok(document.querySelector("#mwitools-procurement-host"));
  assert.equal(
    runtime.features.getStatus("procurementAssistant").status,
    "active",
  );
});

test("shopping drawer opens only from an explicit cart-handle click", () => {
  const host = document.querySelector("#mwitools-procurement-host");
  const handle = host.shadowRoot.querySelector(".handle");
  const drawer = host.shadowRoot.querySelector(".drawer");

  document.dispatchEvent(
    new dom.window.MouseEvent("pointermove", {
      bubbles: true,
      clientX: window.innerWidth,
    }),
  );
  assert.equal(drawer.dataset.open, "false");

  handle.dispatchEvent(
    new dom.window.MouseEvent("pointerdown", { bubbles: true, clientY: 180 }),
  );
  handle.dispatchEvent(
    new dom.window.MouseEvent("pointerup", { bubbles: true, clientY: 180 }),
  );
  assert.equal(drawer.dataset.open, "true");

  host.shadowRoot.querySelector(".close").click();
  assert.equal(drawer.dataset.open, "false");
});

test("optional auto-expand opens the cart only after successful additions", () => {
  const host = document.querySelector("#mwitools-procurement-host");
  const drawer = host.shadowRoot.querySelector(".drawer");
  const close = host.shadowRoot.querySelector(".close");
  runtime.api.procurement.clearCart({ includeStarred: true });

  assert.equal(
    runtime.api.procurement.getSettings().autoExpandOnAddEnabled,
    false,
  );
  runtime.api.procurement.addToCart({
    itemHrid: "/items/nail",
    quantity: 1,
  });
  assert.equal(drawer.dataset.open, "false");
  runtime.api.procurement.removeFromCart("/items/nail");

  runtime.api.procurement.setSetting("autoExpandOnAddEnabled", true);
  runtime.api.procurement.addToCart({
    itemHrid: "/items/coin",
    quantity: 1,
  });
  assert.equal(drawer.dataset.open, "false");

  runtime.api.procurement.addToCart([
    { itemHrid: "/items/nail", quantity: 2 },
    { itemHrid: "/items/board", quantity: 1 },
  ]);
  assert.equal(drawer.dataset.open, "true");
  assert.equal(
    host.shadowRoot.querySelector('.tab[data-tab="cart"]').dataset.active,
    "true",
  );

  close.click();
  runtime.api.procurement.setCartItemQuantity("/items/nail", 3);
  assert.equal(drawer.dataset.open, "false");
  runtime.api.procurement.removeFromCart("/items/nail");
  assert.equal(drawer.dataset.open, "false");

  runtime.api.procurement.removeFromCart("/items/board");
  runtime.api.procurement.setSetting("autoExpandOnAddEnabled", false);
});

test("project controls survive inventory redraws between pointer down and click", () => {
  const procurement = runtime.api.procurement;
  const root = document.querySelector("#mwitools-procurement-host").shadowRoot;
  const plans = [3, 4].map((count) =>
    procurement.createPlan("/actions/crafting/board", count, [
      { itemHrid: "/items/nail", suggested: count * 2, purchasable: true },
    ]),
  );
  const originalPrompt = globalThis.prompt;
  const press = (button, duringPress = () => {}) => {
    button.dispatchEvent(
      new dom.window.MouseEvent("pointerdown", { bubbles: true }),
    );
    procurement.emit("inventory:change", { changes: [] });
    duringPress();
    assert.equal(button.isConnected, true, "redraw lost the pressed control");
    button.dispatchEvent(
      new dom.window.MouseEvent("pointerup", { bubbles: true }),
    );
    button.click();
  };
  try {
    root.querySelector('.tab[data-tab="plans"]').click();
    globalThis.prompt = () => "5";
    press(root.querySelector('.plan-row [data-action="count"]'), () =>
      procurement.recordActionCompletion({
        actionHrid: "/actions/crafting/board",
      }),
    );
    assert.equal(procurement.getPlans()[0].targetCount, 5);
    assert.equal(procurement.getPlans()[0].progress, 1);
    const toggle = root.querySelector('.plan-row [data-action="toggle"]');
    press(toggle);
    assert.equal(procurement.getPlans()[0].status, "completed");
    press(toggle);
    assert.equal(procurement.getPlans()[0].status, "active");
    press(root.querySelector('.plan-row [data-action="remove"]'));
    assert.deepEqual(
      procurement.getPlans().map((plan) => plan.id),
      [plans[1].id],
    );
    press(root.querySelector(".legacy-footer .clear"));
    assert.equal(procurement.getPlans().length, 0);
    assert.equal(root.querySelector(".legacy-footer .clear"), null);
  } finally {
    if (originalPrompt === undefined) delete globalThis.prompt;
    else globalThis.prompt = originalPrompt;
    for (const plan of plans) procurement.removePlan(plan.id);
    root.querySelector('.tab[data-tab="cart"]').click();
  }
});

test("cart rows and footer stay stable while pointer drag persists order", () => {
  const procurement = runtime.api.procurement;
  procurement.clearCart({ includeStarred: true });
  procurement.addToCart({ itemHrid: "/items/nail", name: "Nail", quantity: 1 });
  procurement.addToCart({
    itemHrid: "/items/board",
    name: "Board",
    quantity: 1,
  });
  procurement.addToCart({
    itemHrid: "/items/astral_enhancer",
    name: "Astral Enhancer",
    quantity: 1,
  });
  runtime.api.renderProcurementShell();

  const host = document.querySelector("#mwitools-procurement-host");
  const root = host.shadowRoot;
  root.querySelector('.tab[data-tab="cart"]').click();
  const firstRow = root.querySelector(".cart-row");
  const firstIcon = firstRow.querySelector(".item-icon").firstElementChild;
  const clearButton = root.querySelector(".panel-footer .clear");
  runtime.api.renderProcurementShell();
  assert.equal(root.querySelector(".cart-row"), firstRow);
  assert.equal(
    root.querySelector(".cart-row .item-icon").firstElementChild,
    firstIcon,
    "unchanged cart icons must remain mounted across external redraws",
  );
  assert.equal(root.querySelector(".panel-footer .clear"), clearButton);

  let pageScrolled = false;
  const originalScrollTo = window.scrollTo;
  const originalScrollIntoView = window.Element.prototype.scrollIntoView;
  window.scrollTo = () => {
    pageScrolled = true;
  };
  window.Element.prototype.scrollIntoView = () => {
    pageScrolled = true;
  };
  try {
    [...root.querySelectorAll(".cart-row")].forEach((row, index) => {
      row.getBoundingClientRect = () => ({
        top: index * 60,
        height: 50,
      });
    });
    firstRow.querySelector(".cart-drag").dispatchEvent(
      new dom.window.MouseEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        clientY: 5,
      }),
    );
    window.dispatchEvent(
      new dom.window.MouseEvent("pointermove", {
        bubbles: true,
        cancelable: true,
        clientY: 999,
      }),
    );
    window.dispatchEvent(
      new dom.window.MouseEvent("pointerup", { bubbles: true, clientY: 999 }),
    );
  } finally {
    window.scrollTo = originalScrollTo;
    window.Element.prototype.scrollIntoView = originalScrollIntoView;
  }

  assert.equal(pageScrolled, false);
  assert.deepEqual(
    procurement.getCartItems().map((item) => item.itemHrid),
    ["/items/board", "/items/astral_enhancer", "/items/nail"],
  );
  runtime.api.renderProcurementShell();
  assert.deepEqual(
    [...root.querySelectorAll(".cart-row")].map(
      (row) => procurement.parseItemKey(row.dataset.cartKey).itemHrid,
    ),
    ["/items/board", "/items/astral_enhancer", "/items/nail"],
  );
  assert.equal(root.querySelector(".panel-footer .clear"), clearButton);
  procurement.clearCart({ includeStarred: true });
});

test("cart redraws and deletion preserve the visible scroll anchor", () => {
  const procurement = runtime.api.procurement;
  procurement.clearCart({ includeStarred: true });
  const items = Array.from({ length: 6 }, (_, index) => ({
    itemHrid: `/items/scroll_${index}`,
    name: `Scroll ${index}`,
    quantity: index + 1,
  }));
  items.forEach((item) => procurement.addToCart(item));
  runtime.api.renderProcurementShell();

  const root = document.querySelector("#mwitools-procurement-host").shadowRoot;
  root.querySelector('.tab[data-tab="cart"]').click();
  const body = root.querySelector(".body");
  body.getBoundingClientRect = () => ({ top: 0, bottom: 180, height: 180 });
  const installRects = () => {
    [...body.querySelectorAll(".cart-row")].forEach((row) => {
      row.getBoundingClientRect = () => {
        const index = [...body.querySelectorAll(".cart-row")].indexOf(row);
        const top = index * 60 - body.scrollTop;
        return { top, bottom: top + 56, height: 56 };
      };
    });
  };
  installRects();
  body.scrollTop = 70;
  const anchor = body.querySelectorAll(".cart-row")[1];
  const successor = body.querySelectorAll(".cart-row")[2];

  runtime.api.renderProcurementShell();
  assert.equal(body.scrollTop, 70);
  assert.equal(body.querySelectorAll(".cart-row")[1], anchor);

  anchor.querySelector(".cart-toggle").click();
  anchor.querySelector('.step[data-step="1"]').click();
  assert.equal(body.scrollTop, 70);
  assert.equal(body.querySelectorAll(".cart-row")[1], anchor);

  anchor.querySelector(".delete").click();
  installRects();
  assert.equal(body.scrollTop, 70);
  assert.equal(body.querySelectorAll(".cart-row")[1], successor);
  procurement.clearCart({ includeStarred: true });
});

test("cart quantity hold-repeat stops after redraw, release, and clear", async () => {
  const host = document.querySelector("#mwitools-procurement-host");
  const drawer = host.shadowRoot.querySelector(".drawer");
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.procurement.addToCart({
    itemHrid: "/items/nail",
    quantity: 10,
  });
  if (drawer.dataset.open !== "true") {
    const handle = host.shadowRoot.querySelector(".handle");
    handle.dispatchEvent(
      new dom.window.MouseEvent("pointerdown", {
        bubbles: true,
        clientY: 180,
      }),
    );
    handle.dispatchEvent(
      new dom.window.MouseEvent("pointerup", {
        bubbles: true,
        clientY: 180,
      }),
    );
  }

  host.shadowRoot.querySelector(".cart-toggle").click();
  host.shadowRoot
    .querySelector('.step[data-step="1"]')
    .dispatchEvent(new dom.window.MouseEvent("pointerdown", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 620));
  const repeated = runtime.api.procurement.getCartItem("/items/nail").quantity;
  assert.ok(repeated > 10);
  window.dispatchEvent(
    new dom.window.MouseEvent("pointerup", { bubbles: true }),
  );
  await new Promise((resolve) => setTimeout(resolve, 260));
  assert.equal(
    runtime.api.procurement.getCartItem("/items/nail").quantity,
    repeated,
    "the repeat timer must stop even though its original button was redrawn",
  );

  host.shadowRoot
    .querySelector('.step[data-step="1"]')
    .dispatchEvent(new dom.window.MouseEvent("pointerdown", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 540));
  host.shadowRoot.querySelector(".panel-footer .clear").click();
  assert.equal(runtime.api.procurement.getCartItem("/items/nail"), null);
  await new Promise((resolve) => setTimeout(resolve, 220));
  assert.equal(
    runtime.api.procurement.getCartItem("/items/nail"),
    null,
    "clearing the cart must also cancel an active repeat",
  );
});

test("production procurement uses its stable sibling slot beside the summary", () => {
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div class="Modal_modalContainer__fixture">
      <div class="Modal_modal__fixture">
        <div class="Modal_modalContent__fixture">
          <div class="SkillActionDetail_regularComponent__fixture">
            <div class="SkillActionDetail_itemRequirements__fixture">
              <div class="Item_itemContainer__fixture"><svg><use href="#nail"></use></svg></div>
            </div>
            <div class="SkillActionDetail_maxActionCountInput__fixture"><input value="3"></div>
            <div class="SkillActionDetail_actionContainer__fixture"></div>
            <div class="mwi-production-extensions"><section id="mwi-production-summary" data-mwitools-production-slot="summary"></section></div>
          </div>
        </div>
      </div>
    </div>`,
  );
  runtime.api.renderProductionProcurement();
  const existingSummary = document.querySelector("#mwi-production-summary");
  const productionShortage = document.querySelector(
    "#mwitools-procurement-production",
  );
  assert.equal(existingSummary.contains(productionShortage), false);
  assert.equal(
    productionShortage.closest(".mwi-production-extensions"),
    existingSummary.closest(".mwi-production-extensions"),
  );
  assert.equal(existingSummary.querySelector(".mwi-mm-summary-panel"), null);
  assert.equal(document.querySelectorAll("#mwi-production-summary").length, 1);
  const badge = document.querySelector(".mwi-procurement-badge");
  const material = document.querySelector('[class*="Item_itemContainer"]');
  assert.ok(badge);
  assert.equal(material.contains(badge), false);
  assert.equal(material.nextElementSibling, badge);
  assert.equal(
    material.parentElement.classList.contains(
      "mwi-procurement-requirement-grid",
    ),
    true,
  );
  assert.equal(material.dataset.mwitoolsProcurementColumn, "item");
  assert.equal(badge.dataset.mwitoolsProcurementColumn, "badge");
  assert.equal(
    material.style.getPropertyValue("--mwi-procurement-row"),
    badge.style.getPropertyValue("--mwi-procurement-row"),
  );
  assert.equal(
    material
      .closest('[class*="SkillActionDetail_regularComponent"]')
      .classList.contains("mwi-procurement-panel"),
    true,
  );
  assert.match(badge.textContent, /^(缺|Need) /);
  const visualModal = document.querySelector(
    '[class*="Modal_modal__"]:not([class*="Modal_modalContainer"])',
  );
  const modalContainer = document.querySelector(
    '[class*="Modal_modalContainer"]',
  );
  const refresh = document.querySelector(
    "#mwitools-procurement-inventory-refresh",
  );
  assert.equal(refresh.parentElement, visualModal);
  assert.equal(
    visualModal.classList.contains("mwi-procurement-refresh-position-anchor"),
    true,
  );
  assert.equal(
    modalContainer.classList.contains("mwi-procurement-refresh-host"),
    false,
  );

  const productionPanel = document.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  productionPanel.style.display = "none";
  const pagePanel = document.createElement("div");
  pagePanel.className = "SkillActionDetail_regularComponent__page-fixture";
  pagePanel.innerHTML = `<div class="SkillActionDetail_maxActionCountInput__fixture"><input value="3"></div><div class="SkillActionDetail_actionContainer__fixture"></div>`;
  document.body.append(pagePanel);
  runtime.api.renderProductionProcurement();
  assert.equal(
    document.querySelector("#mwitools-procurement-inventory-refresh"),
    refresh,
    "a page-level production detail must not steal the modal refresh button",
  );
  assert.equal(refresh.parentElement, visualModal);
  assert.equal(
    visualModal.classList.contains("mwi-procurement-refresh-position-anchor"),
    true,
    "repeated renders must preserve the modal positioning anchor",
  );
  productionPanel.style.display = "";
  pagePanel.remove();
  runtime.api.renderProductionProcurement();

  document.querySelector(".mwi-production-extensions").remove();
  runtime.api.renderProductionProcurement();
  const standalone = document.querySelector("#mwitools-procurement-production");
  assert.equal(
    standalone.parentElement.classList.contains("mwi-production-extensions"),
    true,
  );
  assert.equal(
    standalone.dataset.mwitoolsProductionSlot,
    "shortage",
    "procurement must remain available without the optional production summary",
  );
});

test("combat action dialogs never show inventory refresh with stale enhancing context", () => {
  const productionModal = document.querySelector(
    '[class*="Modal_modalContainer"]',
  );
  productionModal.style.display = "none";
  const combatModal = document.createElement("div");
  combatModal.className = "Modal_modalContainer__combat-fixture";
  combatModal.innerHTML = `<div class="Modal_modal__combat-fixture"><div class="SkillActionDetail_regularComponent__combat-fixture"><div class="SkillActionDetail_combatMonsters__combat-fixture"></div><div class="SkillActionDetail_maxActionCountInput__combat-fixture"><input value="58"></div><div class="SkillActionDetail_actionContainer__combat-fixture"></div></div></div>`;
  const combatPanel = combatModal.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  combatPanel.__reactFiber$combatFixture = {
    memoizedProps: {
      actionDetail: {
        hrid: "/actions/enhancing/enhance",
        function: "/action_functions/enhancing",
      },
    },
    return: null,
  };
  document.body.append(combatModal);

  runtime.api.renderProductionProcurement();
  assert.equal(
    document.querySelector("#mwitools-procurement-inventory-refresh"),
    null,
  );
  assert.equal(
    document.querySelector("#mwitools-procurement-production"),
    null,
  );

  combatModal.remove();
  productionModal.style.display = "";
  runtime.api.renderProductionProcurement();
  assert.ok(document.querySelector("#mwitools-procurement-inventory-refresh"));
});

test("production shortage keeps waiting and ready states stable and optionally hides ready", async () => {
  const input = document.querySelector(
    'div[class*="SkillActionDetail_maxActionCountInput"] input',
  );
  input.value = "";
  runtime.api.renderProductionProcurement();
  let shortage = document.querySelector("#mwitools-procurement-production");
  assert.equal(shortage.dataset.state, "waiting");
  assert.match(shortage.textContent, /Enter a production quantity/);
  assert.equal(shortage.hidden, false);
  runtime.api.renderProductionProcurement();
  assert.equal(
    document.querySelector("#mwitools-procurement-production") === shortage,
    true,
    "subsequent renders must not replace the waiting state and trigger recovery",
  );
  shortage.remove();
  runtime.api.renderProductionProcurement();
  assert.equal(
    document.querySelector("#mwitools-procurement-production").dataset.state,
    "waiting",
  );

  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/nail",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 100,
    },
  ];
  runtime.api.procurement.loadCharacterData("ui-character");
  input.value = "3";
  runtime.api.renderProductionProcurement();
  shortage = document.querySelector("#mwitools-procurement-production");
  assert.match(shortage.textContent, /Materials ready/);
  assert.equal(shortage.hidden, false);

  await runtime.settings.set("hideReadyProductionShortage", true);
  shortage = document.querySelector("#mwitools-procurement-production");
  assert.equal(shortage.hidden, true);
  input.value = "";
  runtime.api.renderProductionProcurement();
  assert.equal(
    document.querySelector("#mwitools-procurement-production").hidden,
    false,
  );
  await runtime.settings.set("hideReadyProductionShortage", false);
  input.value = "3";
});

test("sufficient materials keep their remaining quantity", () => {
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/nail",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 100,
    },
  ];
  runtime.api.procurement.loadCharacterData("ui-character");
  document.querySelector(
    'div[class*="SkillActionDetail_maxActionCountInput"] input',
  ).value = "3";
  runtime.api.renderProductionProcurement();
  const badge = document.querySelector(".mwi-procurement-badge");
  assert.equal(badge.dataset.state, "ready");
  assert.match(badge.textContent, /^(余|Spare) /);
});

test("editing a native production count keeps the same recipe's stock in the visible shortage badge", () => {
  const { procurement } = runtime.api;
  const input = document.querySelector(
    'div[class*="SkillActionDetail_maxActionCountInput"] input',
  );
  procurement.loadCharacterData("badge-reservation", [
    {
      id: "nails",
      itemHrid: "/items/nail",
      itemLocationHrid: "/item_locations/inventory",
      count: 9,
    },
  ]);
  const old = procurement.createPlan("/actions/crafting/board", 10);
  const previous = input.value;
  try {
    for (const [value, label] of [
      [5, "Need 1"],
      [4, "Spare 1"],
      [10, "Need 11"],
    ]) {
      input.value = String(value);
      runtime.api.renderProductionProcurement();
      const badge = document.querySelector(".mwi-procurement-badge");
      assert.equal(badge.textContent, label);
      assert.match(badge.title, /Owned: 9/);
      assert.doesNotMatch(badge.title, /Locked/);
    }
    assert.equal(procurement.getPlans()[0].targetCount, 10);
  } finally {
    procurement.removePlan(old.id);
    input.value = previous;
    procurement.loadCharacterData("ui-character");
  }
});

test("adding a craft goal updates shopping and permits an explicit repeat", () => {
  const procurement = runtime.api.procurement;
  const previous = procurement.getSettings().createPlansByDefault;
  const input = document.querySelector(
    'div[class*="SkillActionDetail_maxActionCountInput"] input',
  );
  const stack = {
    id: "project-stock",
    itemHrid: "/items/nail",
    itemLocationHrid: "/item_locations/inventory",
    enhancementLevel: 0,
    count: 10,
  };
  runtime.state.initData_characterItems = [stack];
  procurement.loadCharacterData("ui-character");
  procurement.clearCart({ includeStarred: true });
  procurement.setSetting("createPlansByDefault", true);
  const badge = () => document.querySelector(".mwi-procurement-badge");
  const button = () =>
    document.querySelector(
      "#mwitools-procurement-production .mwi-procurement-inline-button",
    );
  try {
    input.value = "6";
    runtime.api.renderProductionProcurement();
    const add = button();
    add.dispatchEvent(
      new dom.window.MouseEvent("pointerdown", { bubbles: true }),
    );
    procurement.applyInventoryUpdates([
      { ...stack, id: "other-stock", itemHrid: "/items/coin", count: 20 },
    ]);
    assert.equal(
      add.isConnected,
      true,
      "unrelated inventory update lost the add button",
    );
    add.dispatchEvent(
      new dom.window.MouseEvent("pointerup", { bubbles: true }),
    );
    add.click();
    const goals = runtime.api.planning.getGoals();
    assert.equal(goals.length, 1);
    assert.equal(goals[0].kind, "craft");
    assert.equal(goals[0].target, 6);
    assert.equal(procurement.getCartItem("/items/nail").quantity, 2);
    procurement.applyInventoryUpdates([{ ...stack, count: 12 }]);
    runtime.api.renderProductionProcurement();
    assert.equal(procurement.getCartItems().length, 0);
    assert.equal(badge().dataset.state, "ready");
    assert.equal(button().disabled, false);
    input.value = "3";
    runtime.api.renderProductionProcurement();
    assert.equal(button().disabled, false);
    button().click();
    assert.equal(runtime.api.planning.getGoals().length, 1);
    assert.equal(runtime.api.planning.getGoals()[0].target, 9);
    assert.equal(procurement.getCartItem("/items/nail").quantity, 6);
  } finally {
    for (const goal of runtime.api.planning.getGoals())
      runtime.api.planning.removeGoal(goal.id);
    for (const plan of procurement.getPlans()) procurement.removePlan(plan.id);
    procurement.clearCart({ includeStarred: true });
    procurement.setSetting("createPlansByDefault", previous);
    input.value = "3";
  }
});

test("production refresh reads live inventory and recalculates cart projects", () => {
  const procurement = runtime.api.procurement;
  runtime.state.initData_characterItems = [
    {
      id: "refresh-nail-stack",
      itemHrid: "/items/nail",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 10,
    },
  ];
  procurement.loadCharacterData("ui-character");
  procurement.clearCart({ includeStarred: true });
  for (const existing of procurement.getPlans()) {
    procurement.removePlan(existing.id);
  }
  const plan = procurement.createPlan("/actions/crafting/board", 6, [
    {
      itemHrid: "/items/nail",
      enhancementLevel: 0,
      suggested: 12,
      purchasable: true,
    },
  ]);
  procurement.addProjectRequirementsToCart(plan.id);
  procurement.addToCart({ itemHrid: "/items/nail", quantity: 4 });

  const panel = document.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  panel.__reactFiber$inventoryRefreshFixture = {
    return: {
      stateNode: {
        state: {
          character: { id: "ui-character" },
          characterItemMap: new Map([
            [
              "refresh-nail-stack",
              {
                id: "refresh-nail-stack",
                itemHrid: "/items/nail",
                itemLocationHrid: "/item_locations/inventory",
                enhancementLevel: 0,
                count: 3,
              },
            ],
          ]),
        },
      },
      return: null,
    },
  };
  runtime.api.renderProductionProcurement();
  runtime.api.renderProductionProcurement();
  assert.equal(procurement.getInventoryCount("/items/nail"), 10);
  const refresh = document.querySelector(
    "#mwitools-procurement-inventory-refresh",
  );
  assert.ok(refresh);
  assert.match(refresh.title, /shopping cart.*project reservations/i);
  refresh.click();

  assert.equal(runtime.state.initData_characterItems[0].count, 3);
  assert.equal(procurement.getInventoryCount("/items/nail"), 3);
  assert.deepEqual(procurement.getCartAllocationSummary("/items/nail"), {
    total: 13,
    manual: 4,
    planning: 0,
    reserve: 0,
    project: 9,
    projects: { [plan.id]: 9 },
  });
  const badge = document.querySelector(".mwi-procurement-badge");
  assert.equal(badge.dataset.state, "missing");
  assert.match(badge.textContent, /^(缺|Need) /);

  delete panel.__reactFiber$inventoryRefreshFixture;
  procurement.removePlan(plan.id);
  procurement.clearCart({ includeStarred: true });
});

test("pinning the drawer keeps it open through outside clicks and fulfilment", () => {
  const procurement = runtime.api.procurement;
  const shadow = document.querySelector(
    "#mwitools-procurement-host",
  ).shadowRoot;
  const pin = shadow.querySelector(".pin");
  pin.click();
  try {
    assert.equal(pin.getAttribute("aria-pressed"), "true");
    assert.equal(shadow.querySelector(".drawer").dataset.open, "true");
    document.body.dispatchEvent(
      new dom.window.Event("pointerdown", {
        bubbles: true,
        composed: true,
      }),
    );
    procurement.emit("all:fulfilled");
    assert.equal(shadow.querySelector(".drawer").dataset.open, "true");
    shadow.querySelector(".close").click();
    assert.equal(procurement.getSettings().pinDrawerEnabled, false);
    assert.equal(shadow.querySelector(".drawer").dataset.open, "false");
  } finally {
    procurement.setSetting("pinDrawerEnabled", false);
  }
});

test("project rows group each tea and coffee family by chain depth", () => {
  const previous = runtime.api.trainPlanning;
  runtime.api.trainPlanning = {
    trainChainRoot: (hrid) => hrid.replace(/\/(?:strong|super)_/, "/"),
    trainChainDepth: (hrid) =>
      /\/super_/.test(hrid) ? 2 : Number(/\/strong_/.test(hrid)),
  };
  try {
    const itemHrids = [
      "super_crafting_tea",
      "board",
      "strong_crafting_coffee",
      "crafting_tea",
      "nail",
      "crafting_coffee",
      "strong_crafting_tea",
    ];
    const plans = itemHrids.map((item) => ({
      id: item,
      outputItemHrid: `/items/${item}`,
    }));
    assert.deepEqual(
      sortProductionPlans(plans).map(({ id }) => id),
      [
        "crafting_tea",
        "strong_crafting_tea",
        "super_crafting_tea",
        "board",
        "crafting_coffee",
        "strong_crafting_coffee",
        "nail",
      ],
    );
    assert.deepEqual(
      plans.map(({ id }) => id),
      itemHrids,
    );
  } finally {
    runtime.api.trainPlanning = previous;
  }
});

test("enhancing procurement uses the visible panel, live count, and net shortages", async () => {
  const productionPanel = document.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  productionPanel.hidden = true;
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/protection_mirror",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 3,
    },
    {
      itemHrid: "/items/coin",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1_000,
    },
  ];
  runtime.api.procurement.loadCharacterData("ui-character");
  localStorage.setItem("i18nextLng", "pt");
  runtime.state.initData_actionDetailMap["/actions/crafting/reserve"] = {
    hrid: "/actions/crafting/reserve",
    name: "Reserve fixture",
    inputItems: [],
    outputItems: [],
  };
  const reservePlan = runtime.api.procurement.createPlan(
    "/actions/crafting/reserve",
    1,
    [
      {
        itemHrid: "/items/protection_mirror",
        enhancementLevel: 0,
        suggested: 1,
        purchasable: true,
      },
    ],
  );
  runtime.api.procurement.addToCart({
    itemHrid: "/items/protection_mirror",
    name: "Protection Mirror",
    quantity: 1,
    source: "manual",
  });

  const wrapper = document.createElement("section");
  wrapper.className = "EnhancingPanel_panel__fixture";
  wrapper.innerHTML = `
    <div class="SkillActionDetail_skillActionDetail__fixture">
      <div class="SkillActionDetail_info__fixture">
        <div class="SkillActionDetail_itemRequirements__fixture">
          <div class="Item_itemContainer__fixture"><svg><use href="/static/items.svg#protection_mirror"></use></svg></div>
          <div class="Item_itemContainer__fixture"><svg><use href="/static/items.svg#astral_enhancer"></use></svg></div>
          <div class="Item_itemContainer__fixture"><svg><use href="/static/items.svg#coin"></use></svg></div>
          <span class="SkillActionDetail_inputCount__fixture">3 / 2,5</span>
          <span class="SkillActionDetail_inputCount__fixture">0 / 1</span>
          <span class="SkillActionDetail_inputCount__fixture">1000 / 100</span>
        </div>
      </div>
      <div class="SkillActionDetail_maxActionCountInput__fixture"><input value="3"></div>
      <div class="SkillActionDetail_actionContainer__fixture"></div>
    </div>`;
  const panel = wrapper.firstElementChild;
  Object.defineProperty(panel, "__reactFiber$fixture", {
    value: {
      memoizedProps: {
        actionDetail: {
          hrid: "/actions/enhancing/enhance",
          function: "/action_functions/enhancing",
        },
      },
    },
  });
  document.body.append(wrapper);

  runtime.api.renderProductionProcurement();
  let summary = panel.querySelector("#mwitools-procurement-production");
  assert.ok(summary, "the summary must be mounted on the visible panel");
  assert.equal(
    productionPanel.querySelector("#mwitools-procurement-production"),
    null,
  );
  assert.equal(
    summary.parentElement.classList.contains("SkillActionDetail_info__fixture"),
    true,
    "the enhancement action belongs at the bottom of the right-hand info column",
  );
  assert.match(summary.textContent, /Missing 2 materials/);
  const requirementRoot = panel.querySelector(
    '[class*="SkillActionDetail_itemRequirements"]',
  );
  const requirementItems = [
    ...requirementRoot.querySelectorAll(
      ':scope > [class*="Item_itemContainer"]',
    ),
  ];
  const requirementBadges = [
    ...requirementRoot.querySelectorAll(":scope > .mwi-procurement-badge"),
  ];
  assert.equal(
    requirementRoot.classList.contains("mwi-procurement-requirement-grid"),
    true,
  );
  assert.equal(requirementBadges.length, 3);
  requirementItems.forEach((item, index) => {
    assert.equal(item.dataset.mwitoolsProcurementColumn, "item");
    assert.equal(
      item.style.getPropertyValue("--mwi-procurement-row"),
      String(index + 1),
    );
    assert.equal(
      requirementBadges[index].style.getPropertyValue("--mwi-procurement-row"),
      String(index + 1),
    );
  });

  summary.querySelector("button").click();
  await Promise.resolve();
  assert.equal(
    runtime.api.procurement.getCartItem("/items/protection_mirror").quantity,
    7,
    "ceil(2.5 × 3) required - (3 owned - 1 locked) + 1 manual extra",
  );
  assert.equal(
    runtime.api.procurement.getCartItem("/items/protection_mirror").source,
    "enhancing",
  );
  assert.equal(
    runtime.api.procurement.getCartItem("/items/astral_enhancer").quantity,
    3,
  );
  assert.equal(runtime.api.procurement.getCartItem("/items/coin"), null);

  summary = panel.querySelector("#mwitools-procurement-production");
  assert.equal(summary.querySelector("button").disabled, true);
  assert.match(summary.querySelector("button").textContent, /Already listed/);
  summary.querySelector("button").click();
  assert.equal(
    runtime.api.procurement.getCartItem("/items/protection_mirror").quantity,
    7,
  );

  summary.remove();
  runtime.api.renderProductionProcurement();
  assert.ok(
    panel.querySelector("#mwitools-procurement-production"),
    "the enhancement summary must be restored after a panel redraw",
  );

  runtime.config.isZH = true;
  runtime.api.renderProductionProcurement();
  assert.match(
    panel.querySelector("#mwitools-procurement-production").textContent,
    /已在清单中/,
  );
  runtime.config.isZH = false;

  summary = panel.querySelector("#mwitools-procurement-production");
  assert.equal(summary.classList.contains("mwi-mm-summary-panel"), true);
  const sunnyInput = summary.querySelector(".mwi-mm-manual-input");
  const sunnyAdd = summary.querySelector('[data-act="add"]');
  assert.ok(sunnyInput?.hidden);
  assert.ok(sunnyAdd?.hidden);
  const inputSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  inputSetter.call(sunnyInput, "5");
  sunnyInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  sunnyInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  sunnyAdd.click();
  assert.equal(
    runtime.api.procurement.getCartItem("/items/protection_mirror").quantity,
    12,
    "Sunny's expected count uses the compatibility input and live net shortage",
  );
  assert.equal(
    runtime.api.procurement.getCartItem("/items/astral_enhancer").quantity,
    5,
  );
  assert.equal(runtime.api.procurement.getCartItem("/items/coin"), null);
  const repeatedSummary = panel.querySelector(
    "#mwitools-procurement-production",
  );
  const repeatedInput = repeatedSummary.querySelector(".mwi-mm-manual-input");
  inputSetter.call(repeatedInput, "5");
  repeatedInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  repeatedInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  repeatedSummary.querySelector('[data-act="add"]').click();
  assert.equal(
    runtime.api.procurement.getCartItem("/items/protection_mirror").quantity,
    12,
    "repeating the same expected count must not duplicate cart quantities",
  );

  await runtime.settings.set("procurementAssistant", false);
  assert.equal(document.querySelector(".mwi-mm-summary-panel"), null);
  await runtime.settings.set("procurementAssistant", true);
  runtime.api.renderProductionProcurement();
  assert.ok(panel.querySelector(".mwi-mm-summary-panel .mwi-mm-manual-input"));

  panel.querySelector('[class*="SkillActionDetail_inputCount"]').remove();
  runtime.api.renderProductionProcurement();
  assert.equal(panel.querySelector("#mwitools-procurement-production"), null);

  wrapper.remove();
  productionPanel.hidden = false;
  localStorage.setItem("i18nextLng", "en-US");
  runtime.api.procurement.removePlan(reservePlan.id);
  runtime.api.procurement.clearCart({ includeStarred: true });
});

test("four production materials keep item and shortage badges on matching rows", (t) => {
  const action =
    runtime.state.initData_actionDetailMap["/actions/crafting/board"];
  const previousInputs = action.inputItems;
  t.after(() => {
    action.inputItems = previousInputs;
  });
  const panel = document.querySelector(
    '[class*="SkillActionDetail_regularComponent"]',
  );
  const requirementRoot = panel.querySelector(
    '[class*="SkillActionDetail_itemRequirements"]',
  );
  runtime.state.initData_actionDetailMap["/actions/crafting/board"].inputItems =
    [
      { itemHrid: "/items/nail", count: 2 },
      { itemHrid: "/items/board", count: 1 },
      { itemHrid: "/items/astral_enhancer", count: 1 },
      { itemHrid: "/items/coin", count: 10 },
    ];
  requirementRoot.innerHTML = `
    <div class="Item_itemContainer__fixture"><svg><use href="#nail"></use></svg></div>
    <div class="Item_itemContainer__fixture"><svg><use href="#board"></use></svg></div>
    <div class="Item_itemContainer__fixture"><svg><use href="#astral_enhancer"></use></svg></div>
    <div class="Item_itemContainer__fixture"><svg><use href="#coin"></use></svg></div>`;

  runtime.api.renderProductionProcurement();

  const items = [
    ...requirementRoot.querySelectorAll(
      ':scope > [class*="Item_itemContainer"]',
    ),
  ];
  const badges = [
    ...requirementRoot.querySelectorAll(":scope > .mwi-procurement-badge"),
  ];
  assert.equal(items.length, 4);
  assert.equal(badges.length, 4);
  items.forEach((item, index) => {
    const row = String(index + 1);
    assert.equal(item.style.getPropertyValue("--mwi-procurement-row"), row);
    assert.equal(
      badges[index].style.getPropertyValue("--mwi-procurement-row"),
      row,
    );
    assert.equal(badges[index].dataset.mwitoolsProcurementColumn, "badge");
  });
});

test("house materials use DOM requirements and add only net shortages", async () => {
  document
    .querySelector('[class*="SkillActionDetail_regularComponent"]')
    ?.remove();
  runtime.api.procurement.removeFromCart("/items/board");
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/board",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 3,
    },
  ];
  runtime.api.procurement.loadCharacterData("ui-character");
  runtime.state.initData_actionDetailMap["/actions/crafting/house_lock"] = {
    hrid: "/actions/crafting/house_lock",
    name: "House lock fixture",
    inputItems: [],
    outputItems: [],
  };
  const lockPlan = runtime.api.procurement.createPlan(
    "/actions/crafting/house_lock",
    1,
    [
      {
        itemHrid: "/items/board",
        enhancementLevel: 0,
        suggested: 2,
        purchasable: true,
      },
    ],
  );

  const createHouse = () => {
    const modal = document.createElement("section");
    modal.className = "HousePanel_modalContent__fixture";
    modal.innerHTML = `
      <div class="HousePanel_itemRequirements__fixture">
        <div class="Item_itemContainer__fixture"><svg><use href="/static/items.svg#board"></use></svg></div>
        <div class="Item_itemContainer__fixture"><svg><use href="/static/items.svg#coin"></use></svg></div>
        <span class="HousePanel_inventoryCount__fixture">3</span>
        <span class="HousePanel_inventoryCount__fixture">999</span>
        <span class="HousePanel_inputCount__fixture">10</span>
        <span class="HousePanel_inputCount__fixture">500</span>
      </div>
      <button class="HousePanel_upgradeButton__fixture">Upgrade</button>`;
    modal.getClientRects = () => [{}];
    document.body.append(modal);
    return modal;
  };

  let modal = createHouse();
  runtime.api.renderProductionProcurement();
  let summary = modal.querySelector("#mwitools-procurement-production");
  assert.match(summary.textContent, /Missing 1 material/);
  assert.equal(summary.querySelector("button").disabled, false);
  assert.equal(
    summary.nextElementSibling.matches('[class*="HousePanel_upgradeButton"]'),
    true,
  );

  summary.querySelector("button").click();
  await Promise.resolve();
  assert.equal(runtime.api.procurement.getCartItem("/items/board").quantity, 9);
  assert.equal(
    runtime.api.procurement.getCartItem("/items/board").source,
    "housing",
  );
  assert.equal(runtime.api.procurement.getCartItem("/items/coin"), null);
  summary = modal.querySelector("#mwitools-procurement-production");
  assert.equal(summary.querySelector("button").disabled, true);
  assert.match(summary.querySelector("button").textContent, /Already listed/);
  runtime.api.renderProductionProcurement();
  assert.equal(
    modal.querySelectorAll("#mwitools-procurement-production").length,
    1,
  );

  modal.remove();
  modal = createHouse();
  runtime.api.renderProductionProcurement();
  assert.ok(modal.querySelector("#mwitools-procurement-production"));

  runtime.config.isZH = true;
  runtime.api.renderProductionProcurement();
  assert.match(
    modal.querySelector("#mwitools-procurement-production").textContent,
    /房屋升级缺少 1 种材料/,
  );
  runtime.config.isZH = false;

  runtime.api.procurement.removePlan(lockPlan.id);
  runtime.api.procurement.removeFromCart("/items/board");
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/board",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 10,
    },
  ];
  runtime.api.procurement.loadCharacterData("ui-character");
  runtime.api.renderProductionProcurement();
  summary = modal.querySelector("#mwitools-procurement-production");
  assert.match(summary.textContent, /House materials ready/);
  assert.equal(summary.querySelector("button").disabled, true);
  modal.remove();
});

test("house cost cells still use the upgrade dialog without a House tab", async (t) => {
  const { procurement } = runtime.api;
  const action = document.createElement("div");
  action.className = "SkillActionDetail_regularComponent__fixture";
  document.body.append(action);
  t.mock.method(runtime.api, "resolveActiveProductionPanelContext", () => ({
    panel: action,
    input: document.createElement("input"),
    actionHrid: "/actions/crafting/board",
    count: 1,
  }));
  const modal = document.createElement("div");
  modal.className = "HousePanel_modalContent__fixture";
  modal.getClientRects = () => [{}];
  const row = (hrid, owned, required) => `
    <span class="HousePanel_itemRequirementCell__test HousePanel_inventoryCount__test">${owned}</span>
    <span class="HousePanel_itemRequirementCell__test HousePanel_inputCount__test">&nbsp;/ ${required}&nbsp;</span>
    <div class="HousePanel_itemRequirementCell__test"><div class="Item_itemContainer__fixture"><svg><use href="/static/items.svg#${hrid}"></use></svg></div></div>`;
  modal.innerHTML = `
    <div class="HousePanel_costs__test"><div class="HousePanel_itemRequirements__fixture">
      ${row("coin", "2M", "500")}${row("board", "10", "1.2K")}
    </div></div>
    <div class="HousePanel_buttonContainer__fixture"><button>Upgrade</button></div>
    <div class="footer"></div>`;
  document.body.append(modal);
  t.after(() => {
    modal.remove();
    action.remove();
    procurement.removeFromCart("/items/board");
  });
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/board",
      enhancementLevel: 0,
      count: 10,
      itemLocationHrid: "/item_locations/inventory",
    },
  ];
  procurement.loadCharacterData("ui-character");
  procurement.removeFromCart("/items/board");
  runtime.api.renderProductionProcurement();
  const summary = modal.querySelector("#mwitools-procurement-production");
  assert.ok(summary);
  assert.equal(
    summary.nextElementSibling,
    modal.querySelector('[class*="HousePanel_buttonContainer"]'),
  );
  summary.querySelector("button").click();
  await Promise.resolve();
  assert.equal(procurement.getCartItem("/items/board").quantity, 1190);
  assert.equal(procurement.getCartItem("/items/coin"), null);
  assert.equal(
    modal.querySelectorAll("#mwitools-procurement-production").length,
    1,
  );
  assert.equal(
    modal.querySelector("#mwitools-procurement-production button").disabled,
    true,
  );
});

test("repeated house dialog DOM updates share the outstanding procurement retries", async (t) => {
  await runtime.features.handleCharacterData({ characterID: "ui-character" });
  await runtime.features.restart("procurementAssistant");
  const modal = document.createElement("div");
  modal.className = "HousePanel_modalContent__fixture";
  const retries = [];
  const realSetTimeout = globalThis.setTimeout;
  // Measure the cart's own recovery timers, independently of the production
  // dashboard's separate recovery schedule.
  t.mock.method(runtime.api, "scheduleProductionUiRecovery", () => {});
  t.mock.method(globalThis, "setTimeout", (callback, delay, ...args) => {
    if (![80, 220, 450].includes(delay)) {
      return realSetTimeout(callback, delay, ...args);
    }
    retries.push({ delay, callback });
    return {};
  });
  document.body.append(modal);
  try {
    for (let i = 0; i < 24; i++) {
      modal.replaceChildren(document.createElement("span"));
      // Model separate observer deliveries before any retry timer fires.
      await Promise.resolve();
    }
    assert.deepEqual(
      retries.map(({ delay }) => delay),
      [80, 220, 450],
    );

    retries.shift().callback();
    modal.replaceChildren(document.createElement("span"));
    await Promise.resolve();
    assert.deepEqual(
      retries.map(({ delay }) => delay),
      [220, 450, 80],
    );
  } finally {
    modal.remove();
    for (const { callback } of retries) callback();
  }
});

test("a manually opened marketplace does not show the shopping navigation bar", () => {
  runtime.api.procurement.addToCart({
    itemHrid: "/items/nail",
    name: "Nail",
    quantity: 2,
  });
  const panel = document.createElement("section");
  panel.className = "MarketplacePanel_marketplacePanel__fixture";
  panel.getClientRects = () => [{}];
  document.body.append(panel);

  runtime.api.updateProcurementMarketUi();
  assert.equal(
    document.querySelector("#mwitools-procurement-market-nav"),
    null,
  );

  panel.remove();
  runtime.api.procurement.removeFromCart("/items/nail");
});

test("shopping item clicks resolve the game's legacy React root", () => {
  const calls = [];
  const gameRoot = document.createElement("div");
  gameRoot.id = "root";
  gameRoot._reactRootContainer = {
    current: {
      stateNode: null,
      child: {
        stateNode: {
          handleGoToMarketplace(...args) {
            calls.push(args);
          },
        },
      },
    },
  };
  document.body.append(gameRoot);
  assert.equal(runtime.api.openProcurementMarketplace("/items/nail", 2), true);
  assert.deepEqual(calls, [["/items/nail", 2]]);
  gameRoot.remove();
});

test("shopping item clicks prefer and force the game's floating market modal", () => {
  const stateUpdates = [];
  let misleadingCalls = 0;
  const modalHost = {
    state: { navTarget: "marketplace" },
    handleGoToMarketplace() {},
    handleCloseMarketplaceModal() {},
    setState(update, callback) {
      stateUpdates.push(update);
      Object.assign(this.state, update);
      callback?.();
    },
  };
  const gameRoot = document.createElement("div");
  gameRoot.id = "root";
  gameRoot._reactRootContainer = {
    current: {
      stateNode: modalHost,
      child: {
        stateNode: {
          openMarketplace() {
            misleadingCalls += 1;
          },
        },
      },
    },
  };
  document.body.append(gameRoot);

  assert.equal(runtime.api.openProcurementMarketplace("/items/board", 3), true);
  assert.deepEqual(stateUpdates, [
    {
      navTarget: "milking",
      showMarketplaceModal: false,
    },
    {
      showMarketplaceModal: true,
      marketViewOverrideData: {
        itemHrid: "/items/board",
        enhancementLevel: 3,
      },
    },
  ]);
  assert.equal(misleadingCalls, 0);

  stateUpdates.length = 0;
  assert.equal(runtime.api.openProcurementMarketplace("/items/nail", 1), true);
  assert.deepEqual(stateUpdates, [
    { showMarketplaceModal: false },
    {
      showMarketplaceModal: true,
      marketViewOverrideData: {
        itemHrid: "/items/nail",
        enhancementLevel: 1,
      },
    },
  ]);
  gameRoot.remove();
});

test("inventory market opening stays on the current market page", () => {
  const calls = [];
  const host = {
    state: { navTarget: "marketplace" },
    handleGoToMarketplace(itemHrid, enhancementLevel) {
      calls.push({ itemHrid, enhancementLevel });
    },
    handleCloseMarketplaceModal() {},
    setState(update) {
      calls.push(update);
      Object.assign(this.state, update);
    },
  };
  const gameRoot = document.createElement("div");
  gameRoot.id = "root";
  gameRoot._reactRootContainer = { current: { stateNode: host } };
  document.body.append(gameRoot);
  try {
    for (const enhancementLevel of [0, 7]) {
      assert.equal(
        runtime.api.openProcurementMarketplace(
          "/items/board",
          enhancementLevel,
          {
            preferCurrentPage: true,
          },
        ),
        true,
      );
    }
    assert.deepEqual(calls, [
      { itemHrid: "/items/board", enhancementLevel: 0 },
      { itemHrid: "/items/board", enhancementLevel: 7 },
    ]);
    assert.equal(host.state.navTarget, "marketplace");
  } finally {
    gameRoot.remove();
  }
});

test("rapid shopping-item switches ignore stale floating-modal callbacks", () => {
  const stateUpdates = [];
  const callbacks = [];
  let deferCallbacks = false;
  const modalHost = {
    state: { navTarget: "milking", showMarketplaceModal: false },
    handleGoToMarketplace() {},
    handleCloseMarketplaceModal() {},
    setState(update, callback) {
      stateUpdates.push(update);
      Object.assign(this.state, update);
      if (!callback) return;
      if (deferCallbacks) callbacks.push(callback);
      else callback();
    },
  };
  const gameRoot = document.createElement("div");
  gameRoot.id = "root";
  gameRoot._reactRootContainer = { current: { stateNode: modalHost } };
  document.body.append(gameRoot);

  assert.equal(runtime.api.openProcurementMarketplace("/items/board"), true);
  deferCallbacks = true;
  stateUpdates.length = 0;
  assert.equal(runtime.api.openProcurementMarketplace("/items/nail"), true);
  assert.equal(
    runtime.api.openProcurementMarketplace("/items/astral_enhancer"),
    true,
  );
  callbacks.shift()?.();
  callbacks.shift()?.();

  assert.deepEqual(stateUpdates.at(-1), {
    showMarketplaceModal: true,
    marketViewOverrideData: {
      itemHrid: "/items/astral_enhancer",
      enhancementLevel: 0,
    },
  });
  assert.equal(
    stateUpdates.filter((update) => update.showMarketplaceModal === true)
      .length,
    1,
  );
  gameRoot.remove();
});

test("shopping data follows the MWITools language at render time", () => {
  localStorage.setItem("i18nextLng", "zh-CN");
  runtime.config.isZH = true;
  runtime.state.initData_itemDetailMap["/items/cotton"] = { name: "Cotton" };
  runtime.state.initData_actionDetailMap["/actions/tailoring/cotton_fabric"] = {
    hrid: "/actions/tailoring/cotton_fabric",
    name: "Cotton Fabric",
    type: "/action_types/tailoring",
    inputItems: [{ itemHrid: "/items/cotton", count: 2 }],
    outputItems: [{ itemHrid: "/items/cotton_fabric", count: 1 }],
  };
  runtime.api.procurement.addToCart({
    itemHrid: "/items/cotton",
    name: "Cotton",
    quantity: 3,
  });
  const plan = runtime.api.procurement.createPlan(
    "/actions/tailoring/cotton_fabric",
    2,
  );

  assert.equal(
    runtime.api.procurement.getCartItem("/items/cotton").name,
    "棉花",
  );
  assert.equal(
    runtime.api.procurement.getPlans().find((entry) => entry.id === plan.id)
      .name,
    "棉花布料",
  );

  runtime.api.renderProcurementShell();
  const host = document.querySelector("#mwitools-procurement-host");
  host.shadowRoot.querySelector('.tab[data-tab="cart"]').click();
  assert.equal(host.shadowRoot.querySelector(".item-name").textContent, "棉花");
  host.shadowRoot.querySelector('.tab[data-tab="plans"]').click();
  assert.equal(
    host.shadowRoot.querySelector(".plan-title").textContent,
    "棉花布料",
  );

  runtime.api.procurement.removePlan(plan.id);
  runtime.api.procurement.removeFromCart("/items/cotton");
  localStorage.setItem("i18nextLng", "en-US");
  runtime.config.isZH = false;
});

test("market shopping navigation renders item icons instead of name pills", () => {
  runtime.api.procurement.addToCart({
    itemHrid: "/items/cotton",
    name: "Cotton",
    quantity: 12,
  });
  const modal = document.createElement("div");
  modal.className = "MainPanel_marketplaceModal__fixture";
  const panel = document.createElement("section");
  panel.className = "MarketplacePanel_marketplacePanel__fixture";
  panel.innerHTML = `<div class="MarketplacePanel_currentItem__fixture"><svg><use href="/static/media/items_sprite.test.svg#cotton"></use></svg></div>`;
  panel.getClientRects = () => [{}];
  panel.getBoundingClientRect = () => ({
    left: 20,
    right: 420,
    top: 40,
    bottom: 500,
    width: 400,
    height: 460,
  });
  modal.append(panel);
  document.body.append(modal);
  runtime.api.scanGameSpriteSources({ force: true });

  runtime.api.updateProcurementMarketUi();
  const chip = document.querySelector(
    "#mwitools-procurement-market-nav .mwi-procurement-nav-chip",
  );
  const chipIcon = chip.querySelector(".mwi-procurement-nav-icon svg");
  assert.ok(chip.querySelector(".mwi-procurement-nav-icon svg use"));
  assert.match(chip.querySelector("svg use").getAttribute("href"), /#cotton$/);
  assert.doesNotMatch(chip.textContent, /Cotton|棉花/);
  assert.match(chip.title, /Cotton/);

  runtime.api.updateProcurementMarketUi();
  assert.equal(
    document.querySelector(
      "#mwitools-procurement-market-nav .mwi-procurement-nav-chip",
    ),
    chip,
    "unchanged third-party market mutations must not replace nav buttons",
  );
  assert.equal(
    chip.querySelector(".mwi-procurement-nav-icon svg"),
    chipIcon,
    "unchanged third-party market mutations must not replace nav icons",
  );

  modal.remove();
  const realNow = Date.now;
  Date.now = () => realNow() + 3_000;
  runtime.api.updateProcurementMarketUi();
  Date.now = realNow;
  assert.equal(
    document.querySelector("#mwitools-procurement-market-nav"),
    null,
  );
  runtime.api.procurement.removeFromCart("/items/cotton");
});

test("market highlighting matches exact item sprite fragments", () => {
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.procurement.addToCart({
    itemHrid: "/items/stamina_coffee",
    name: "Stamina Coffee",
    quantity: 1,
  });
  const modal = document.createElement("div");
  modal.className = "MainPanel_marketplaceModal__exact-fixture";
  const panel = document.createElement("section");
  panel.className = "MarketplacePanel_marketplacePanel__exact-fixture";
  panel.innerHTML = `
    <div class="Item_itemContainer__exact" data-item="base"><svg><use href="/static/media/items_sprite.test.svg#stamina_coffee"></use></svg></div>
    <div class="Item_itemContainer__exact" data-item="prefixed"><svg><use href="/static/media/items_sprite.test.svg#super_stamina_coffee"></use></svg></div>`;
  panel.getClientRects = () => [{}];
  modal.append(panel);
  document.body.append(modal);

  runtime.api.updateProcurementMarketUi();

  assert.equal(
    panel
      .querySelector('[data-item="base"]')
      .classList.contains("mwi-procurement-market-target"),
    true,
  );
  assert.equal(
    panel
      .querySelector('[data-item="prefixed"]')
      .classList.contains("mwi-procurement-market-target"),
    false,
  );

  modal.remove();
  runtime.api.procurement.clearCart({ includeStarred: true });
});

test("next item follows four rows through two cycles, enhancement levels and reorder", () => {
  const procurement = runtime.api.procurement;
  procurement.clearCart({ includeStarred: true });
  const rows = [
    ["/items/nail", 0],
    ["/items/board", 0],
    ["/items/nail", 5],
    ["/items/astral_enhancer", 0],
  ];
  for (const [itemHrid, enhancementLevel] of rows)
    procurement.addToCart({ itemHrid, enhancementLevel, quantity: 1 });
  const host = {
    state: { navTarget: "milking", showMarketplaceModal: false },
    handleGoToMarketplace() {},
    handleCloseMarketplaceModal() {
      this.state.showMarketplaceModal = false;
    },
    setState(update, callback) {
      Object.assign(this.state, update);
      callback?.();
    },
  };
  const root = document.createElement("div");
  root.id = "root";
  root._reactRootContainer = { current: { stateNode: host } };
  document.body.append(root);
  const modal = document.createElement("div");
  modal.className = "MainPanel_marketplaceModal__rotation";
  const panel = document.createElement("section");
  panel.className = "MarketplacePanel_marketplacePanel__rotation";
  panel.innerHTML =
    '<div class="MarketplacePanel_currentItem__fixture"><svg><use href="/items_sprite.svg#nail"></use></svg></div>';
  panel.getClientRects = () => [{}];
  modal.append(panel);
  document.body.append(modal);
  runtime.api.openProcurementMarketplace(...rows[0]);
  runtime.api.updateProcurementMarketUi();
  // Reuse the same event handler while React still displays the old item.
  const next = document.querySelector(".mwi-procurement-nav-next");
  for (let i = 1; i <= 8; i++) {
    next.click();
    const target = host.state.marketViewOverrideData;
    assert.deepEqual([target.itemHrid, target.enhancementLevel], rows[i % 4]);
  }
  runtime.api.openProcurementMarketplace(...rows[2]);
  runtime.api.updateProcurementMarketUi();
  procurement.confirmMarketPurchase(rows[2][0], 1, rows[2][1]);
  runtime.api.updateProcurementMarketUi();
  document.querySelector(".mwi-procurement-nav-next").click();
  assert.equal(
    host.state.marketViewOverrideData.itemHrid,
    rows[3][0],
    "fulfilled current row advances to its successor",
  );
  procurement.addToCart({
    itemHrid: rows[2][0],
    enhancementLevel: rows[2][1],
    quantity: 1,
  });
  runtime.api.openProcurementMarketplace(...rows[0]);
  procurement.setCartOrder(
    [rows[0], rows[3], rows[2], rows[1]].map(([item, level]) =>
      procurement.itemKey(item, level),
    ),
  );
  runtime.api.updateProcurementMarketUi();
  document.querySelector(".mwi-procurement-nav-next").click();
  assert.equal(host.state.marketViewOverrideData.itemHrid, rows[3][0]);
  for (const [item, level] of rows.slice(0, 3))
    procurement.removeFromCart(item, level);
  runtime.api.updateProcurementMarketUi();
  assert.equal(
    document.querySelector(".mwi-procurement-nav-next").disabled,
    true,
  );
  // The only pending row is still a valid destination after a purchase.
  procurement.addToCart({ itemHrid: rows[1][0], quantity: 1 });
  procurement.confirmMarketPurchase(rows[3][0], 1, rows[3][1]);
  runtime.api.updateProcurementMarketUi();
  const last = document.querySelector(".mwi-procurement-nav-next");
  assert.equal(
    last.disabled,
    false,
    "advance from the fulfilled row to the last material",
  );
  last.click();
  assert.equal(host.state.marketViewOverrideData.itemHrid, rows[1][0]);
  runtime.api.updateProcurementMarketUi();
  assert.equal(
    document.querySelector(".mwi-procurement-nav-next").disabled,
    true,
  );
  procurement.addToCart({ itemHrid: rows[3][0], quantity: 1 });
  procurement.setSetting("nextItemShortcut", { code: "KeyN", display: "N" });
  runtime.api.updateProcurementMarketUi();
  const shortcut = () =>
    document.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        code: "KeyN",
        bubbles: true,
        cancelable: true,
      }),
    );
  const input = document.createElement("input");
  panel.append(input);
  input.focus();
  assert.equal(shortcut(), true);
  assert.equal(host.state.marketViewOverrideData.itemHrid, rows[1][0]);
  input.remove();
  assert.equal(shortcut(), false);
  assert.equal(host.state.marketViewOverrideData.itemHrid, rows[3][0]);
  runtime.api.updateProcurementMarketUi();
  assert.equal(shortcut(), false);
  assert.equal(host.state.marketViewOverrideData.itemHrid, rows[1][0]);
  procurement.setSetting("nextItemShortcut", null);
  procurement.clearCart({ includeStarred: true });
  modal.remove();
  root.remove();
  runtime.api.updateProcurementMarketUi();
});

test("market-session deletion works from both the drawer and product navigation", () => {
  const procurement = runtime.api.procurement;
  procurement.clearCart({ includeStarred: true });
  procurement.addToCart({ itemHrid: "/items/nail", name: "Nail", quantity: 1 });
  procurement.addToCart({
    itemHrid: "/items/board",
    name: "Board",
    quantity: 1,
  });
  procurement.addToCart({
    itemHrid: "/items/astral_enhancer",
    name: "Astral Enhancer",
    quantity: 1,
  });
  let closeCalls = 0;
  const modalHost = {
    state: { navTarget: "milking", showMarketplaceModal: false },
    handleGoToMarketplace() {},
    handleCloseMarketplaceModal() {
      closeCalls += 1;
      this.state.showMarketplaceModal = false;
    },
    setState(update, callback) {
      Object.assign(this.state, update);
      callback?.();
    },
  };
  const gameRoot = document.createElement("div");
  gameRoot.id = "root";
  gameRoot._reactRootContainer = { current: { stateNode: modalHost } };
  document.body.append(gameRoot);
  assert.equal(runtime.api.openProcurementMarketplace("/items/nail"), true);

  const modal = document.createElement("div");
  modal.className = "MainPanel_marketplaceModal__delete-fixture";
  const panel = document.createElement("section");
  panel.className = "MarketplacePanel_marketplacePanel__delete-fixture";
  panel.innerHTML = `<div class="MarketplacePanel_currentItem__fixture"><svg><use href="/static/media/items_sprite.test.svg#nail"></use></svg></div>`;
  panel.getClientRects = () => [{}];
  panel.getBoundingClientRect = () => ({
    left: 20,
    right: 420,
    top: 40,
    bottom: 500,
    width: 400,
    height: 460,
  });
  modal.append(panel);
  document.body.append(modal);
  runtime.api.updateProcurementMarketUi();

  const cartHost = document.querySelector("#mwitools-procurement-host");
  assert.equal(cartHost.dataset.marketSession, "true");
  cartHost.shadowRoot.querySelector('.tab[data-tab="cart"]').click();
  const boardRow = [...cartHost.shadowRoot.querySelectorAll(".cart-row")].find(
    (row) =>
      procurement.parseItemKey(row.dataset.cartKey).itemHrid === "/items/board",
  );
  boardRow.querySelector(".cart-toggle").click();
  boardRow.querySelector(".delete").click();
  assert.equal(procurement.getCartItem("/items/board"), null);
  assert.equal(modalHost.state.marketViewOverrideData.itemHrid, "/items/nail");

  document
    .querySelector(
      "#mwitools-procurement-market-nav .mwi-procurement-nav-remove",
    )
    .click();
  assert.equal(procurement.getCartItem("/items/nail"), null);
  assert.equal(
    modalHost.state.marketViewOverrideData.itemHrid,
    "/items/astral_enhancer",
  );

  runtime.api.updateProcurementMarketUi();
  document
    .querySelector(
      "#mwitools-procurement-market-nav .mwi-procurement-nav-remove",
    )
    .click();
  assert.equal(procurement.getCartItems().length, 0);
  assert.equal(closeCalls, 1);
  assert.equal(
    document.querySelector("#mwitools-procurement-market-nav"),
    null,
  );
  assert.equal(cartHost.dataset.marketSession, "false");

  modal.remove();
  gameRoot.remove();
});

test("iron-cow adaptation keeps shortages while suppressing market shopping UI", async () => {
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.procurement.addToCart({
    itemHrid: "/items/board",
    name: "Board",
    quantity: 4,
  });
  runtime.state.currentCharacterGameMode = "ironcow";
  await runtime.settings.set("adaptIronCowMarketFeatures", true);
  runtime.api.renderProcurementShell();

  const host = document.querySelector("#mwitools-procurement-host");
  host.shadowRoot.querySelector('.tab[data-tab="cart"]').click();
  assert.match(
    host.shadowRoot.querySelector(".item-name").textContent,
    /Board/,
  );
  assert.equal(host.shadowRoot.querySelector(".price").hidden, true);
  assert.equal(host.shadowRoot.querySelector(".footer-total").hidden, true);
  assert.equal(host.shadowRoot.querySelector(".item-name").disabled, true);
  assert.equal(
    runtime.api.openProcurementMarketplace("/items/board", 0),
    false,
  );

  runtime.state.currentCharacterGameMode = "standard";
  await runtime.settings.set("adaptIronCowMarketFeatures", false);
  runtime.api.procurement.clearCart({ includeStarred: true });
});

test("upgrade-chain shopping defaults to train materials and supports selected stages", () => {
  const panel = document.createElement("div");
  panel.className = "SkillActionDetail_regularComponent__chain-fixture";
  panel.innerHTML = `
    <div class="SkillActionDetail_upgradeItemContainer__fixture">
      <div class="Item_itemContainer__fixture"><svg><use href="#empty"></use></svg></div>
      <span class="SkillActionDetail_noUpgradeItem__fixture">No upgrade item selected</span>
    </div>
    <div class="SkillActionDetail_maxActionCountInput__fixture"><input value="2"></div>
    <div class="SkillActionDetail_actionContainer__fixture"></div>
    <section id="mwi-production-summary"></section>`;
  document.body.append(panel);
  const previousResolver = runtime.api.resolveProductionAction;
  const previousCreatePlans =
    runtime.api.procurement.getSettings().createPlansByDefault;
  const previousItems = runtime.state.initData_characterItems;
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.procurement.setSetting("createPlansByDefault", true);
  Object.assign(runtime.state.initData_itemDetailMap, {
    "/items/shadow_pants": { name: "Shadow Pants", isTradable: true },
    "/items/beast_pants": { name: "Beast Pants", isTradable: true },
    "/items/shadow_leather": { name: "Shadow Leather", isTradable: true },
    "/items/beast_leather": { name: "Beast Leather", isTradable: true },
  });
  Object.assign(runtime.state.initData_actionDetailMap, {
    "/actions/tailoring/shadow_pants": {
      hrid: "/actions/tailoring/shadow_pants",
      name: "Shadow Pants",
      type: "/action_types/tailoring",
      upgradeItemHrid: "/items/beast_pants",
      inputItems: [
        { itemHrid: "/items/beast_pants", count: 1 },
        { itemHrid: "/items/shadow_leather", count: 2 },
      ],
      outputItems: [{ itemHrid: "/items/shadow_pants", count: 1 }],
    },
    "/actions/tailoring/beast_pants": {
      hrid: "/actions/tailoring/beast_pants",
      name: "Beast Pants",
      type: "/action_types/tailoring",
      inputItems: [{ itemHrid: "/items/beast_leather", count: 3 }],
      outputItems: [{ itemHrid: "/items/beast_pants", count: 1 }],
    },
  });
  runtime.state.initData_actionDetailMap = {
    ...runtime.state.initData_actionDetailMap,
  };
  runtime.api.resolveProductionAction = () => "/actions/tailoring/shadow_pants";
  runtime.state.initData_characterItems = [
    {
      itemHrid: "/items/beast_pants",
      itemLocationHrid: "/item_locations/inventory",
      enhancementLevel: 0,
      count: 1,
    },
  ];
  runtime.api.procurement.loadCharacterData("ui-character");
  panel.querySelector('input[type="text"],input').value = "2";

  runtime.api.renderProductionProcurement();
  let root = document.querySelector("#mwitools-procurement-production");
  let chainMode = root.querySelector(".mwi-procurement-chain-mode input");
  let allButton = root.querySelector(".mwi-procurement-chain-preset");
  const checkedState = () =>
    [...root.querySelectorAll(".mwi-procurement-chain-stage input")].map(
      (input) => input.checked,
    );
  assert.equal(chainMode.checked, false);
  assert.equal(chainMode.getAttribute("role"), "switch");
  assert.equal(chainMode.getAttribute("aria-label"), "Selected chain");
  assert.equal(
    root.querySelectorAll(".mwi-procurement-chain-preset").length,
    1,
  );
  assert.doesNotMatch(root.textContent, /Start from previous/);
  let upgradeBadge = panel.querySelector(".mwi-procurement-upgrade-badge");
  const emptyUpgradeState = panel.querySelector(
    ".SkillActionDetail_noUpgradeItem__fixture",
  );
  assert.equal(emptyUpgradeState.nextElementSibling, upgradeBadge);
  assert.equal(upgradeBadge.dataset.state, "missing");
  assert.match(upgradeBadge.textContent, /Need 3/);
  assert.equal(root.querySelector(".mwi-procurement-upgrade-item-state"), null);
  runtime.state.initData_characterItems[0].count = 5;
  runtime.api.procurement.applyInventoryUpdates(
    runtime.state.initData_characterItems,
  );
  runtime.api.renderProductionProcurement();
  root = document.querySelector("#mwitools-procurement-production");
  upgradeBadge = panel.querySelector(".mwi-procurement-upgrade-badge");
  assert.equal(emptyUpgradeState.nextElementSibling, upgradeBadge);
  assert.equal(upgradeBadge.dataset.state, "ready");
  assert.match(upgradeBadge.textContent, /Spare 1/);
  runtime.state.initData_characterItems[0].count = 1;
  runtime.api.procurement.loadCharacterData("ui-character");
  runtime.api.renderProductionProcurement();
  root = document.querySelector("#mwitools-procurement-production");
  assert.deepEqual(checkedState(), [true, true]);
  root.querySelector(".mwi-procurement-inline-button").click();

  let itemHrids = runtime.api.procurement
    .getCartItems()
    .map((item) => item.itemHrid);
  assert.equal(itemHrids.includes("/items/beast_pants"), false);
  assert.equal(itemHrids.includes("/items/shadow_leather"), true);
  assert.equal(itemHrids.includes("/items/beast_leather"), true);
  assert.equal(runtime.api.planning.getGoals()[0].policy, "train");
  for (const goal of runtime.api.planning.getGoals())
    runtime.api.planning.removeGoal(goal.id);
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.state.initData_characterItems = previousItems;
  runtime.api.procurement.loadCharacterData("ui-character");
  runtime.api.renderProductionProcurement();
  root = document.querySelector("#mwitools-procurement-production");
  chainMode = root.querySelector(".mwi-procurement-chain-mode input");
  allButton = root.querySelector(".mwi-procurement-chain-preset");
  chainMode.checked = true;
  chainMode.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  const stageInputs = [
    ...root.querySelectorAll(".mwi-procurement-chain-stage input"),
  ];
  stageInputs.forEach((input) => {
    input.checked = false;
    input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  assert.equal(
    root.querySelector(".mwi-procurement-inline-button").disabled,
    true,
  );
  assert.match(root.textContent, /Materials ready/);
  allButton.click();
  assert.deepEqual(checkedState(), [true, true]);
  assert.equal(
    root.querySelector(".mwi-procurement-inline-button").disabled,
    false,
  );
  root.querySelector(".mwi-procurement-inline-button").click();

  itemHrids = runtime.api.procurement
    .getCartItems()
    .map((item) => item.itemHrid);
  assert.equal(itemHrids.includes("/items/beast_pants"), false);
  assert.equal(itemHrids.includes("/items/shadow_leather"), true);
  assert.equal(itemHrids.includes("/items/beast_leather"), true);
  assert.equal(runtime.api.planning.getGoals().length, 1);
  runtime.api.resolveProductionAction = previousResolver;
  for (const goal of runtime.api.planning.getGoals())
    runtime.api.planning.removeGoal(goal.id);
  runtime.api.procurement.setSetting(
    "createPlansByDefault",
    previousCreatePlans,
  );
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.renderProductionProcurement();
  panel.remove();
});

test("single-stage refined back recipes procure only refinement materials", () => {
  const panel = document.createElement("div");
  panel.className = "SkillActionDetail_regularComponent__refined-back";
  panel.innerHTML = `
    <div class="SkillActionDetail_maxActionCountInput__fixture"><input value="1"></div>
    <div class="SkillActionDetail_actionContainer__fixture"></div>
    <section id="mwi-production-summary"></section>`;
  document.body.append(panel);
  const previousResolver = runtime.api.resolveProductionAction;
  const previousSafety = runtime.api.procurement.getSettings().safetyLevel;
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.procurement.setSetting("safetyLevel", "off");
  Object.assign(runtime.state.initData_itemDetailMap, {
    "/items/gatherer_cape": { name: "Gatherer Cape", isTradable: true },
    "/items/gatherer_cape_refined": {
      name: "Gatherer Cape ★",
      equipmentDetail: { type: "/equipment_types/back" },
    },
    "/items/labyrinth_refinement_shard": {
      name: "Labyrinth Refinement Shard",
      isTradable: true,
    },
  });
  runtime.state.initData_actionDetailMap[
    "/actions/tailoring/gatherer_cape_refined"
  ] = {
    hrid: "/actions/tailoring/gatherer_cape_refined",
    name: "Gatherer Cape ★",
    type: "/action_types/tailoring",
    upgradeItemHrid: "/items/gatherer_cape",
    inputItems: [{ itemHrid: "/items/labyrinth_refinement_shard", count: 89 }],
    outputItems: [{ itemHrid: "/items/gatherer_cape_refined", count: 1 }],
  };
  runtime.state.initData_characterItems = [];
  runtime.api.procurement.loadCharacterData("ui-character");
  runtime.api.resolveProductionAction = () =>
    "/actions/tailoring/gatherer_cape_refined";
  runtime.api.renderProductionProcurement();
  const root = panel.querySelector("#mwitools-procurement-production");
  assert.ok(root);
  assert.equal(
    root.querySelectorAll(".mwi-procurement-chain-stage input").length,
    0,
  );
  root.querySelector(".mwi-procurement-inline-button").click();
  assert.equal(
    runtime.api.procurement.getCartItem("/items/gatherer_cape"),
    null,
  );
  assert.equal(
    runtime.api.procurement.getCartItem("/items/labyrinth_refinement_shard")
      ?.quantity,
    89,
  );
  const createdPlan = runtime.api.planning
    .getGoals()
    .find((goal) => goal.targetHrid === "/items/gatherer_cape_refined");
  assert.ok(createdPlan);
  assert.equal(runtime.api.planning.getResult().steps.length, 1);
  runtime.api.resolveProductionAction = previousResolver;
  runtime.api.procurement.setSetting("safetyLevel", previousSafety);
  runtime.api.planning.removeGoal(createdPlan.id);
  runtime.api.procurement.clearCart({ includeStarred: true });
  runtime.api.renderProductionProcurement();
  panel.remove();
});

test("the shared picker keeps ordered favorites, filters tradeable items, and adds extra purchases by enhancement level", async (t) => {
  const { procurement } = runtime.api;
  const host = document.querySelector("#mwitools-procurement-host");
  const root = host.shadowRoot;
  const previous = runtime.state.initData_itemDetailMap;
  runtime.state.initData_itemDetailMap = {
    ...previous,
    "/items/cloth": { name: "Cloth", isTradable: true, sortIndex: 1 },
    "/items/orb": {
      name: "Orb",
      isTradable: true,
      sortIndex: 0,
      enhancementCosts: [{ itemHrid: "/items/cloth", count: 2 }],
    },
    "/items/quest": { name: "Quest", isTradable: false, sortIndex: 2 },
  };
  t.after(() => {
    procurement.clearCart({ includeStarred: true });
    runtime.state.initData_itemDetailMap = previous;
    root.querySelector(".close").click();
  });
  procurement.clearCart({ includeStarred: true });
  runtime.api.openUnifiedPanel("cart", false);
  root.querySelector(".add-manual").click();
  const dialog = root.querySelector(".item-picker");
  assert.ok(dialog.open);
  const tiles = () => [...dialog.querySelectorAll(".picker-all .picker-item")];
  assert.deepEqual(
    tiles()
      .slice(0, 2)
      .map((el) => el.dataset.itemHrid),
    ["/items/orb", "/items/cloth"],
  );
  assert.equal(
    tiles().some((el) => el.dataset.itemHrid === "/items/quest"),
    false,
  );
  tiles()[0].dispatchEvent(
    new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
  );
  assert.equal(dialog.querySelector(".picker-favorites button").title, "Orb");
  assert.equal(procurement.getCartItems().length, 0);
  const search = dialog.querySelector(".picker-search");
  search.value = "cLoTh";
  search.dispatchEvent(new Event("input"));
  assert.equal(dialog.querySelector(".picker-favorites").hidden, true);
  assert.deepEqual(
    tiles().map((el) => el.dataset.itemHrid),
    ["/items/cloth"],
  );
  tiles()[0].click();
  assert.equal(dialog.open, false);
  const input = root.querySelector(".manual-count");
  assert.equal(root.activeElement, input);
  input.value = "20";
  root.querySelector(".manual-stock").value = "50";
  runtime.api.renderProcurementShell();
  assert.equal(root.activeElement, input);
  assert.equal(input.value, "20");
  root.querySelector(".manual-entry .confirm").click();
  assert.equal(procurement.getCartItem("/items/cloth").quantity, 70);
  assert.equal(procurement.getCartItem("/items/cloth").allocations.manual, 20);
  assert.equal(root.querySelector(".qty").value, "20");
  root.querySelector(".cart-toggle").click();
  root.querySelector(".manual-done").click();
  assert.equal(procurement.getCartItem("/items/cloth").quantity, 50);
  root.querySelector(".add-manual").click();
  dialog.querySelector(".picker-favorites button").click();
  const level = root.querySelector(".manual-level select");
  level.value = "5";
  level.dispatchEvent(new Event("change"));
  root.querySelector(".manual-count").value = "2";
  root.querySelector(".manual-entry .confirm").click();
  assert.equal(procurement.getCartItem("/items/orb", 5)?.quantity, 2);
  assert.equal(procurement.getCartItem("/items/orb", 0), null);
  root.querySelector(".add-manual").click();
  const favorite = dialog.querySelector(".picker-favorites button");
  favorite.dispatchEvent(
    new window.MouseEvent("pointerdown", { bubbles: true, button: 0 }),
  );
  await new Promise((resolve) => setTimeout(resolve, 540));
  favorite.dispatchEvent(new window.MouseEvent("pointerup", { bubbles: true }));
  assert.ok(dialog.open);
  assert.equal(dialog.querySelector(".picker-favorites").hidden, true);
  dialog.querySelector(".picker-header button").click();
});

test("plan, cart and train share one panel across widths and preserve drafts", (t) => {
  const { procurement, planning } = runtime.api;
  const root = document.querySelector("#mwitools-procurement-host").shadowRoot;
  const drawer = root.querySelector(".drawer");
  const width = window.innerWidth;
  const makeVisible = (width) => {
    window.innerWidth = width;
    window.dispatchEvent(new Event("resize"));
  };
  t.after(() => {
    makeVisible(width);
    for (const goal of planning.getGoals()) planning.removeGoal(goal.id);
    procurement.clearCart({ includeStarred: true });
    root.querySelector(".close").click();
  });
  procurement.clearCart({ includeStarred: true });
  makeVisible(1024);
  runtime.api.openUnifiedPanel("plans", true);
  assert.equal(drawer.dataset.expanded, "true");
  root.querySelector(".unified-goals [data-action=craft]").click();
  root.querySelector('.picker-all [data-item-hrid="/items/board"]').click();
  const draft = root.querySelector(".up-edit input");
  draft.value = "10";
  root.querySelector(".expand").click();
  root.querySelector('[data-tab="cart"]').click();
  root.querySelector('[data-tab="plans"]').click();
  assert.equal(root.querySelector(".up-edit input"), draft);
  assert.equal(draft.value, "10");
  root.querySelector(".up-edit button[type=submit]").click();
  assert.equal(planning.getGoals()[0].target, 10);
  root.querySelector(".expand").click();
  assert.equal(root.querySelectorAll(".up-goal").length, 1);
  assert.equal(root.querySelectorAll(".up-stop").length, 1);
  assert.equal(root.querySelector(".cart-total").textContent, "Buy 20");
  assert.equal(
    root.querySelector(".projection").textContent,
    "Plan needs 20 · After production 0",
  );
  assert.equal(root.querySelector(".handle-badge").textContent, "1");
  assert.equal(root.querySelector(".cart-row .delete").hidden, true);
  assert.equal(root.querySelector(".panel-footer .clear").hidden, true);
  procurement.setManualQuantity("/items/nail", 50);
  assert.equal(root.querySelector(".cart-total").textContent, "Buy 70");
  assert.equal(
    root.querySelector(".projection").textContent,
    "Plan needs 20 · After production 50",
  );
  root.querySelector(".cart-toggle").click();
  root.querySelector(".cart-row .delete").click();
  assert.equal(procurement.getCartItem("/items/nail").quantity, 20);
  procurement.setManualQuantity("/items/nail", 50);
  procurement.setManualQuantity("/items/board", 3);
  assert.equal(root.querySelector(".handle-badge").textContent, "2");
  root.querySelector(".panel-footer .clear").click();
  assert.equal(procurement.getCartItem("/items/nail").quantity, 20);
  assert.equal(procurement.getCartItem("/items/board"), null);
  assert.equal(root.querySelector(".handle-badge").textContent, "1");
  makeVisible(320);
  assert.equal(drawer.dataset.expanded, "false");
  assert.match(root.querySelector(".panel-footer").textContent, /Nail ×20/);
  root.querySelector('[data-tab="train"]').click();
  assert.equal(root.querySelector(".train-pane").hidden, false);
  assert.equal(root.querySelector(".goal-pane").hidden, true);
  procurement.emit("train:navigate");
  assert.equal(drawer.dataset.open, "false");
  makeVisible(1920);
  runtime.api.openUnifiedPanel("plans", true);
  procurement.emit("train:navigate");
  assert.equal(drawer.dataset.open, "true");
  assert.equal(drawer.dataset.expanded, "false");
  assert.equal(root.querySelector(".train-pane").hidden, false);
  runtime.api.openUnifiedPanel("plans", true);
  makeVisible(1024);
  assert.equal(drawer.dataset.expanded, "true");
  root.querySelector(".up-goal [data-enabled]").click();
  assert.equal(root.querySelectorAll(".cart-row").length, 0);
  assert.equal(root.querySelectorAll(".up-stop").length, 0);
  assert.equal(root.querySelectorAll(".up-goal").length, 1);
  assert.equal(
    document.querySelectorAll("#mwitools-procurement-host").length,
    1,
  );
});

test("native room upgrades join the plan once and retain an existing higher target", (t) => {
  const { procurement, planning } = runtime.api;
  const rooms = runtime.state.initData_houseRoomDetailMap;
  runtime.state.initData_houseRoomDetailMap = {
    "/house_rooms/lab": {
      name: "Lab",
      upgradeCostsMap: {
        1: [{ itemHrid: "/items/nail", count: 2 }],
        2: [{ itemHrid: "/items/nail", count: 3 }],
      },
    },
  };
  const modal = document.createElement("div");
  modal.className = "HousePanel_modalContent__unified";
  modal.getClientRects = () => [{}];
  modal.innerHTML =
    '<div class="HousePanel_itemRequirements__sample"><div class="Item_itemContainer__sample"><svg><use href="#nail"></use></svg></div><span class="HousePanel_inputCount__sample">2</span></div><button class="HousePanel_upgradeButton__fixture">Upgrade</button>';
  document.body.append(modal);
  t.after(() => {
    modal.remove();
    for (const goal of planning.getGoals()) planning.removeGoal(goal.id);
    procurement.clearCart({ includeStarred: true });
    runtime.state.initData_houseRoomDetailMap = rooms;
  });
  runtime.api.renderProductionProcurement();
  modal.querySelector(".mwi-procurement-inline-button").click();
  assert.equal(planning.getGoals()[0].kind, "house");
  assert.equal(procurement.getCartItem("/items/nail").quantity, 2);
  planning.updateGoal(planning.getGoals()[0].id, { target: 2 });
  modal.querySelector(".mwi-procurement-inline-button").click();
  assert.equal(planning.getGoals().length, 1);
  assert.equal(planning.getGoals()[0].target, 2);
  assert.equal(procurement.getCartItem("/items/nail").quantity, 5);
});

test("market shrinks the panel, prefills the exact level and leaves manual edits and confirmation to the player", (t) => {
  const { procurement } = runtime.api;
  const root = document.querySelector("#mwitools-procurement-host").shadowRoot;
  procurement.clearCart({ includeStarred: true });
  procurement.addToCart([
    { itemHrid: "/items/board", quantity: 70 },
    { itemHrid: "/items/board", enhancementLevel: 7, quantity: 4 },
  ]);
  runtime.api.openUnifiedPanel("plans", true);
  const panel = document.createElement("div");
  panel.className = "MarketplacePanel_marketplacePanel__test";
  panel.getClientRects = () => [{}];
  panel.innerHTML =
    '<div class="MarketplacePanel_modalContent__test"><div class="MarketplacePanel_header__test">Buy</div><div class="Item_itemContainer__test"><svg><use href="#board"></use></svg><span class="Item_enhancementLevel__test">+7</span></div><label class="MarketplacePanel_quantityInputs__test"><input></label><button>Buy</button></div>';
  document.body.append(panel);
  t.after(() => {
    panel.remove();
    runtime.api.updateProcurementMarketUi();
    procurement.clearCart({ includeStarred: true });
    root.querySelector(".close").click();
  });
  let orders = 0;
  panel.querySelector("button").onclick = () => orders++;
  runtime.api.updateProcurementMarketUi();
  assert.equal(root.querySelector(".drawer").dataset.expanded, "false");
  assert.equal(root.querySelector(".cart-pane").hidden, false);
  const input = panel.querySelector("input");
  assert.equal(input.value, "4");
  input.value = "2";
  runtime.api.updateProcurementMarketUi();
  assert.equal(input.value, "2");
  panel.querySelector("span").textContent = "+0";
  runtime.api.updateProcurementMarketUi();
  assert.equal(input.value, "70");
  procurement.setManualQuantity("/items/board", 30);
  const reopened = document.createElement("input");
  input.replaceWith(reopened);
  runtime.api.updateProcurementMarketUi();
  assert.equal(reopened.value, "30");
  assert.equal(orders, 0);
});

test("compact cart keeps each detail panel, favorite and pending input attached to its own item", (t) => {
  const { procurement } = runtime.api;
  const root = document.getElementById("mwitools-procurement-host").shadowRoot;
  const previous = procurement.getSettings().pricesEnabled;
  t.after(() => {
    root.querySelector(".close").click();
    procurement.clearCart({ includeStarred: true });
    procurement.setSetting("pricesEnabled", previous);
  });
  procurement.clearCart({ includeStarred: true });
  procurement.addToCart([
    { itemHrid: "/items/nail", quantity: 49854 },
    { itemHrid: "/items/nail", enhancementLevel: 7, quantity: 27044 },
  ]);
  runtime.api.openUnifiedPanel("cart", false);
  const [row, other] = root.querySelectorAll(".cart-row");
  const toggle = row.querySelector(".cart-toggle");
  const details = row.querySelector(".cart-details");
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(toggle.getAttribute("aria-controls"), details.id);
  assert.equal(details.hidden, true);
  assert.equal(other.querySelector(".cart-level").textContent.trim(), "+7");
  assert.equal(row.querySelector(".cart-breakdown").textContent, "");
  toggle.click();
  assert.equal(details.hidden, false);
  assert.equal(other.querySelector(".cart-details").hidden, true);
  row.querySelector(".star").click();
  assert.equal(row.dataset.starred, "true");
  const qty = row.querySelector(".qty");
  qty.focus();
  qty.value = "61";
  runtime.api.renderProcurementShell();
  assert.equal(qty.value, "61");
  qty.dispatchEvent(new window.Event("change"));
  assert.equal(procurement.getCartItem("/items/nail").quantity, 61);
  assert.equal(procurement.getCartItem("/items/nail", 7).quantity, 27044);
  root.querySelector(".expand").click();
  assert.equal(row.querySelector(".cart-details"), details);
  assert.equal(details.hidden, false);
  procurement.setSetting("pricesEnabled", false);
  assert.equal(row.querySelector(".price").hidden, true);
  assert.equal(row.querySelector(".unit-price").hidden, true);
  toggle.click();
  assert.equal(details.hidden, true);
});

test("native icons arriving late update the open cart and filtered picker without resetting search", (t) => {
  const { procurement } = runtime.api;
  const root = document.getElementById("mwitools-procurement-host").shadowRoot;
  t.after(() => {
    root.querySelector(".picker-header button").click();
    root.querySelector(".close").click();
    procurement.clearCart({ includeStarred: true });
  });
  procurement.addToCart({ itemHrid: "/items/board", quantity: 2 });
  runtime.api.openUnifiedPanel("cart", false);
  root.querySelector(".add-manual").click();
  const search = root.querySelector(".picker-search");
  search.value = "Board";
  search.dispatchEvent(new window.Event("input"));
  const tile = root.querySelector(
    '.picker-all [data-item-hrid="/items/board"]',
  );
  runtime.api.registerGameSpriteSource(
    "/static/media/items_sprite.current.svg",
    { source: "game", replaceSamePriority: true },
  );
  document.dispatchEvent(
    new window.CustomEvent("mwitools:game-sprite-change", {
      detail: { kind: "items" },
    }),
  );
  assert.equal(search.value, "Board");
  for (const node of [tile, root.querySelector(".cart-row .item-icon")]) {
    assert.equal(
      node.querySelector("use").getAttribute("href"),
      "/static/media/items_sprite.current.svg#board",
    );
  }
});
