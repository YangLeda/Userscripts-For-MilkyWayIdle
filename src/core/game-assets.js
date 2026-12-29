import { runtime } from "./runtime.js";
import { subscribeTaskSurfaceMutations } from "./mutation-channel.js";

const SPRITE_PATTERN =
  /((?:https?:\/\/[^/]+)?[^?#]*\/(abilities|actions|avatars|combat_monsters|items|misc|skills)_sprite(?:\.[^/#?]+)?\.svg(?:\?[^#]*)?)/i;
const SPRITE_SOURCE_PRIORITY = Object.freeze({
  dom: 1,
  resource: 2,
  manifest: 3,
  game: 4,
});
// A rolling game update can leave asset-manifest.json one build behind the
// active client. Both versions can appear in resource timing (including our
// own requests), so only trust the game's item or skill action icon markup.
const GAME_ICON_USE =
  ':is([class*="Item_iconContainer__"],[class*="Item_itemContainer__"],[class*="SkillAction_icon__"]) > svg[class*="Icon_icon__"]:not(.mwi-icon) > use';
let stopWaitingForItems = null;
const spriteBases = new Map();
let lastScanAt = Number.NEGATIVE_INFINITY;
let spriteManifestPromise = null;

function normalizeKind(kind) {
  const value = String(kind ?? "").toLowerCase();
  if (value === "ability") return "abilities";
  if (value === "action") return "actions";
  if (value === "avatar") return "avatars";
  if (value === "monster" || value === "monsters") return "combat_monsters";
  if (value === "item") return "items";
  if (value === "skill") return "skills";
  return value;
}

export function registerGameSpriteSource(rawValue, options = {}) {
  const value = String(rawValue ?? "").split("#")[0];
  const match = value.match(SPRITE_PATTERN);
  if (!match) return false;
  const kind = normalizeKind(match[2]);
  const source = String(options.source ?? "dom");
  const priority = SPRITE_SOURCE_PRIORITY[source] ?? SPRITE_SOURCE_PRIORITY.dom;
  const existing = spriteBases.get(kind);
  if (
    !existing ||
    priority > existing.priority ||
    (priority === existing.priority && options.replaceSamePriority === true)
  ) {
    spriteBases.set(kind, { base: match[1], priority });
  }
  return true;
}

function spriteReference(node) {
  return (
    node.getAttribute?.("href") ||
    node.getAttribute?.("xlink:href") ||
    node.getAttribute?.("src") ||
    node.currentSrc ||
    node.src
  );
}

function registerGameItemIcon(node, reference) {
  if (
    !reference?.includes?.("/items_sprite") ||
    !node.matches?.(GAME_ICON_USE) ||
    node.closest('[id^="mwitools-"],[id^="mwi-"]')
  )
    return false;
  if (!registerGameSpriteSource(reference, { source: "game" })) return false;
  if (stopWaitingForItems) {
    stopWaitingForItems();
    stopWaitingForItems = null;
    const doc = node.ownerDocument;
    const EventRef = doc.defaultView?.CustomEvent ?? globalThis.CustomEvent;
    if (EventRef)
      doc.dispatchEvent(
        new EventRef("mwitools:game-sprite-change", {
          detail: { kind: "items" },
        }),
      );
  }
  return true;
}

// Initial discovery can happen on the character selection screen. Watch only
// newly mounted subtrees on the existing game mutation channel until the first
// native item icon arrives, without rescanning for each picker tile.
function waitForGameItems() {
  if (
    stopWaitingForItems ||
    spriteBases.get("items")?.priority === SPRITE_SOURCE_PRIORITY.game
  )
    return;
  const doc = globalThis.document;
  if (
    !doc?.body ||
    !(globalThis.MutationObserver ?? doc.defaultView?.MutationObserver)
  )
    return;
  stopWaitingForItems = subscribeTaskSurfaceMutations({}, (records) => {
    for (const record of records) {
      for (const root of record.addedNodes ?? []) {
        if (root.nodeType !== 1 || !root.isConnected) continue;
        if (
          root.matches(GAME_ICON_USE) &&
          registerGameItemIcon(root, spriteReference(root))
        )
          return;
        for (const node of root.querySelectorAll(GAME_ICON_USE)) {
          if (registerGameItemIcon(node, spriteReference(node))) return;
        }
      }
    }
  });
}

export function scanGameSpriteSources({ force = false } = {}) {
  const now = globalThis.performance?.now?.() ?? Date.now();
  if (!force && now - lastScanAt < 2_000) return spriteBases.size;
  lastScanAt = now;
  try {
    for (const entry of globalThis.performance?.getEntriesByType?.(
      "resource",
    ) ?? []) {
      registerGameSpriteSource(entry?.name, {
        source: "resource",
        replaceSamePriority: true,
      });
    }
  } catch {
    // Resource timing is optional in hardened browsers and unit tests.
  }
  try {
    for (const node of globalThis.document?.querySelectorAll?.(
      "svg use,img[src],link[href]",
    ) ?? []) {
      const reference = spriteReference(node);
      if (!registerGameItemIcon(node, reference))
        registerGameSpriteSource(reference);
    }
    waitForGameItems();
  } catch {
    // DOM discovery is best effort until the game surface has rendered.
  }
  return spriteBases.size;
}

export function loadGameSpriteManifest() {
  if (spriteManifestPromise) return spriteManifestPromise;
  spriteManifestPromise = (async () => {
    scanGameSpriteSources({ force: true });
    try {
      const origin =
        globalThis.location?.origin ??
        globalThis.document?.location?.origin ??
        "";
      if (!origin || typeof globalThis.fetch !== "function") {
        return spriteBases.size;
      }
      const response = await globalThis.fetch(
        new URL("/asset-manifest.json", origin).href,
      );
      if (!response.ok) return spriteBases.size;
      const manifest = await response.json();
      for (const value of Object.values(manifest?.files ?? {})) {
        registerGameSpriteSource(value, {
          source: "manifest",
          replaceSamePriority: true,
        });
      }
    } catch {
      // Already loaded DOM and performance entries remain usable as fallbacks.
    }
    return spriteBases.size;
  })();
  return spriteManifestPromise;
}

export function getGameSpriteBase(kind) {
  const normalizedKind = normalizeKind(kind);
  if (!spriteBases.has(normalizedKind)) scanGameSpriteSources();
  return spriteBases.get(normalizedKind)?.base ?? "";
}

export function getGameSpriteHref(kind, hrid) {
  const base = getGameSpriteBase(kind);
  const symbol = String(hrid ?? "")
    .split("/")
    .at(-1);
  return base && symbol ? `${base}#${symbol}` : "";
}

export function resetGameSpriteSources() {
  stopWaitingForItems?.();
  stopWaitingForItems = null;
  spriteBases.clear();
  lastScanAt = Number.NEGATIVE_INFINITY;
  spriteManifestPromise = null;
}

Object.assign(runtime.api, {
  getGameSpriteBase,
  getGameSpriteHref,
  registerGameSpriteSource,
  scanGameSpriteSources,
});
