import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM(
  `<!doctype html><html><body>
    <svg><use href="/static/media/items_sprite.dom.svg#coin"></use></svg>
  </body></html>`,
  { url: "https://www.milkywayidle.com/" },
);
globalThis.window = dom.window;
globalThis.document = dom.window.document;
let fetchCalls = 0;
globalThis.fetch = () => {
  fetchCalls += 1;
  throw new Error("sprite discovery must not fetch");
};
Object.defineProperty(globalThis, "performance", {
  configurable: true,
  value: {
    now: () => currentTime,
    getEntriesByType: () => resourceEntries,
  },
});

let resourceEntries = [
  {
    name: "https://cdn.example.test/assets/abilities_sprite.live.svg",
  },
];

let currentTime = 1;

const {
  getGameSpriteHref,
  loadGameSpriteManifest,
  registerGameSpriteSource,
  resetGameSpriteSources,
  scanGameSpriteSources,
} = await import("../src/core/game-assets.js");

test("sprite registry discovers DOM and resource entries without network requests", () => {
  resetGameSpriteSources();
  assert.equal(scanGameSpriteSources({ force: true }), 2);
  assert.equal(
    getGameSpriteHref("item", "/items/coin"),
    "/static/media/items_sprite.dom.svg#coin",
  );
  assert.equal(
    getGameSpriteHref("ability", "/abilities/puncture"),
    "https://cdn.example.test/assets/abilities_sprite.live.svg#puncture",
  );
  assert.equal(fetchCalls, 0);
});

test("known sprite kinds do not rescan the full document after the throttle expires", () => {
  resetGameSpriteSources();
  currentTime = 1;
  scanGameSpriteSources({ force: true });
  const originalQuerySelectorAll = document.querySelectorAll.bind(document);
  let scans = 0;
  document.querySelectorAll = (...args) => {
    scans += 1;
    return originalQuerySelectorAll(...args);
  };
  try {
    currentTime = 5_000;
    assert.equal(
      getGameSpriteHref("item", "/items/coin"),
      "/static/media/items_sprite.dom.svg#coin",
    );
    assert.equal(scans, 0);
  } finally {
    document.querySelectorAll = originalQuerySelectorAll;
  }
});

test("missing sprite kinds stay empty and accept later runtime discovery", () => {
  resetGameSpriteSources();
  assert.equal(getGameSpriteHref("skills", "/skills/attack"), "");
  assert.equal(
    registerGameSpriteSource("/static/media/skills_sprite.svg#defense"),
    true,
  );
  assert.equal(
    getGameSpriteHref("skills", "/skills/attack"),
    "/static/media/skills_sprite.svg#attack",
  );
  assert.equal(fetchCalls, 0);
});

test("loaded game resources outrank stale sprite references injected into the DOM", () => {
  resetGameSpriteSources();
  const stale = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  stale.innerHTML =
    '<use href="/static/media/items_sprite.328d6606.svg#coin"></use>';
  document.body.append(stale);
  resourceEntries = [
    ...resourceEntries,
    { name: "/static/media/items_sprite.f58c9476.svg" },
  ];
  try {
    scanGameSpriteSources({ force: true });
    assert.equal(
      getGameSpriteHref("items", "/items/lumber"),
      "/static/media/items_sprite.f58c9476.svg#lumber",
    );
  } finally {
    stale.remove();
    resourceEntries = resourceEntries.filter(
      ({ name }) => !name.includes("items_sprite.f58c9476.svg"),
    );
  }
});

test("asset manifest restores sprite kinds not loaded by the current page", async () => {
  resetGameSpriteSources();
  const previousFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (url) => {
    requested.push(url);
    return {
      ok: true,
      json: async () => ({
        files: {
          "actions.svg": "/static/media/actions_sprite.manifest.svg",
          "items.svg": "/static/media/items_sprite.manifest.svg",
          "skills.svg": "/static/media/skills_sprite.manifest.svg",
        },
      }),
    };
  };
  try {
    await loadGameSpriteManifest();
    await loadGameSpriteManifest();
    assert.deepEqual(requested, [
      "https://www.milkywayidle.com/asset-manifest.json",
    ]);
    assert.equal(
      getGameSpriteHref("actions", "/actions/combat/chimerical_den"),
      "/static/media/actions_sprite.manifest.svg#chimerical_den",
    );
    const stale = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    stale.innerHTML =
      '<use href="/static/media/items_sprite.328d6606.svg#coin"></use>';
    document.body.append(stale);
    scanGameSpriteSources({ force: true });
    assert.equal(
      getGameSpriteHref("items", "/items/lumber"),
      "/static/media/items_sprite.manifest.svg#lumber",
    );
    stale.remove();
  } finally {
    globalThis.fetch = previousFetch;
  }
});

function installStaleManifest(t) {
  resetGameSpriteSources();
  const previousResources = resourceEntries;
  resourceEntries = [
    { name: "/static/media/items_sprite.current.svg" },
    { name: "/static/media/items_sprite.stale.svg" },
  ];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      files: {
        "items.svg": "/static/media/items_sprite.stale.svg",
      },
    }),
  });
  const root = document.createElement("div");
  root.className = "GamePage_gamePage__test";
  document.body.append(root);
  t.after(() => {
    resetGameSpriteSources();
    root.remove();
    globalThis.fetch = previousFetch;
    resourceEntries = previousResources;
  });
  return root;
}

test("native item sprites beat stale manifests and mixed resource timing regardless of the requested item", async (t) => {
  const game = installStaleManifest(t);
  game.innerHTML = `<div class="Item_itemContainer__fixture">
   <div class="Item_item__fixture">
    <div class="Item_iconContainer__fixture"><svg class="Icon_icon__fixture">
      <use xlink:href="/static/media/items_sprite.current.svg#coin"></use>
    </svg></div>
   </div>
 </div>`;
  await loadGameSpriteManifest();
  scanGameSpriteSources({ force: true });
  for (const symbol of [
    "coin",
    "constellation_essence",
    "blue_guild_credit",
    "new_item",
  ]) {
    assert.equal(
      getGameSpriteHref("item", `/items/${symbol}`),
      `/static/media/items_sprite.current.svg#${symbol}`,
    );
  }
});

test("late native skill-action icons replace fallback sprites once and notify open views", async (t) => {
  const game = installStaleManifest(t);
  const events = [];
  const refresh = (event) =>
    events.push([
      event.detail.kind,
      getGameSpriteHref("items", "/items/constellation_essence"),
    ]);
  document.addEventListener("mwitools:game-sprite-change", refresh);
  t.after(() =>
    document.removeEventListener("mwitools:game-sprite-change", refresh),
  );
  await loadGameSpriteManifest();
  game.innerHTML = `<div id="mwitools-banner"><div class="Item_iconContainer__fixture"><svg class="Icon_icon__fixture"><use href="/static/media/items_sprite.injected.svg#coin"></use></svg></div></div>
 <div class="SkillAction_icon__fixture"><svg class="Icon_icon__fixture mwi-icon"><use href="/static/media/items_sprite.custom.svg#coin"></use></svg></div>
 <svg class="Icon_icon__fixture"><use href="/static/media/items_sprite.other.svg#coin"></use></svg>`;
  await Promise.resolve();
  assert.equal(
    getGameSpriteHref("item", "/items/coin"),
    "/static/media/items_sprite.stale.svg#coin",
  );
  assert.deepEqual(events, []);
  game.insertAdjacentHTML(
    "beforeend",
    `<div class="SkillAction_icon__fixture"><svg class="Icon_icon__fixture"><use href="/static/media/items_sprite.live.svg?v=4#milk"></use></svg></div>`,
  );
  await Promise.resolve();
  assert.equal(
    getGameSpriteHref("item", "/items/coin"),
    "/static/media/items_sprite.live.svg?v=4#coin",
  );
  scanGameSpriteSources({ force: true });
  assert.deepEqual(events, [
    ["items", "/static/media/items_sprite.live.svg?v=4#constellation_essence"],
  ]);
});

test("late item discovery also handles use nodes mounted into an existing icon", async (t) => {
  const game = installStaleManifest(t);
  game.innerHTML =
    '<div class="Item_iconContainer__fixture"><svg class="Icon_icon__fixture"></svg></div>';
  await loadGameSpriteManifest();
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "/static/media/items_sprite.current.svg#milk");
  game.querySelector("svg").append(use);
  await Promise.resolve();
  assert.equal(
    getGameSpriteHref("item", "/items/constellation_essence"),
    "/static/media/items_sprite.current.svg#constellation_essence",
  );
});
