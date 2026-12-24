import { createFrameScheduler } from "../core/frame-scheduler.js";
import { getGameTranslation } from "../core/game-localization.js";
import { subscribeMutationChannel } from "../core/mutation-channel.js";

const MANAGEMENT = '[class*="CharacterManagement_characterManagement"]';
const OWNED =
  "[data-mwitools-character-tab],#mwitools-asset-history-panel,#mwitools-planning-panel,#mwitools-asset-center-modal";
const NATIVE = 'button[role="tab"]';

function tabLabel(button) {
  return String(
    button.getAttribute("script_translatedfrom") ||
      button.getAttribute("aria-label") ||
      button.textContent.trim() ||
      button.title,
  )
    .trim()
    .replace(/\s*\d+\+?$/, "")
    .toLowerCase();
}

function findAnchor(buttons, inManagement) {
  const tabs = buttons.filter((button) => button.matches(NATIVE));
  const group = tabs.length >= 4 ? tabs : buttons;
  if (group.length < 4) return null;
  const labels = group.map(tabLabel);
  let index = labels.findIndex((label) =>
    /^(配装|配裝|loadouts?)$/.test(label),
  );
  if (index < 0 && inManagement && tabs.length >= 4) {
    const nativeName = getGameTranslation("characterManagement.loadouts")
      .trim()
      .toLowerCase();
    if (nativeName) index = labels.indexOf(nativeName);
  }
  // A translated or badged Loadouts tab can move. Use its name before order.
  // Outside the game's character panel keep the original text-based fallback.
  if (index >= 0) {
    if (inManagement && tabs.length >= 4) return group[index];
    return labels.some((s) => /^(库存|庫存|inventory)$/.test(s)) &&
      labels.some((s) => /^(装备|裝備|equipment)$/.test(s)) &&
      labels.some((s) => /^(技能|skills?|abilities)$/.test(s))
      ? group[index]
      : null;
  }
  // Icon-only and untranslated layouts end in Loadouts. The optional tab
  // before it can be House or Talismans. Never attach to either during a redraw.
  if (
    !inManagement ||
    ![4, 5].includes(tabs.length) ||
    /^(房屋|house|符石|護身符|护身符|talismans?)$/.test(labels.at(-1))
  )
    return null;
  return tabs.at(-1);
}

function hiddenTab(tab) {
  if (tab.closest('[hidden],[aria-hidden="true"]')) return true;
  if (tab.checkVisibility)
    return !tab.checkVisibility({ checkVisibilityCSS: true });
  for (let node = tab; node; node = node.parentElement) {
    if (node.style.display === "none" || node.style.visibility === "hidden")
      return true;
  }
  return false;
}

export function findCharacterManagementLoadoutTab() {
  const groups = new Map();
  const selector = document.querySelector(MANAGEMENT)
    ? MANAGEMENT + " button"
    : "button";
  for (const button of document.querySelectorAll(selector)) {
    if (button.closest(OWNED)) continue;
    const parent = button.parentElement;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(button);
  }
  let fallback = null;
  for (const [parent, buttons] of groups) {
    const loadout = findAnchor(buttons, Boolean(parent.closest(MANAGEMENT)));
    if (!loadout || hiddenTab(loadout)) continue;
    const rect = parent.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return loadout;
    fallback ??= loadout;
  }
  return fallback;
}

function looksLikeContent(node) {
  if (!(node instanceof Element)) return false;
  const className = String(node.className ?? "");
  return Boolean(
    node.querySelector("input,canvas") ||
    /(Inventory|Equipment|Ability|Abilities|House|Talismans?|Loadout|Panel)_/i.test(
      className,
    ) ||
    node.querySelector(
      '[class*="Inventory_"],[class*="Equipment_"],[class*="Ability"],[class*="House_"],[class*="Talisman"],[class*="Loadout"]',
    ),
  );
}

export function findPanelShell(tab) {
  let navigationBranch = tab.parentElement;
  for (
    let depth = 0;
    navigationBranch?.parentElement && depth < 8;
    depth += 1
  ) {
    const shell = navigationBranch.parentElement;
    const siblings = [...shell.children].filter(
      (node) => node !== navigationBranch && !node.matches(OWNED),
    );
    if (siblings.some(looksLikeContent)) {
      return { shell, navigationBranch };
    }
    if (shell.matches(MANAGEMENT)) break;
    navigationBranch = shell;
  }
  return null;
}

export function makeCharacterTab(anchor, id, panelId, label) {
  const tab = anchor.cloneNode(true);
  tab.id = id;
  tab.dataset.mwitoolsCharacterTab = "true";
  tab.type = "button";
  const badge = tab.querySelector(
    '[class*="TabsComponent_badge"],.MuiBadge-root',
  );
  (badge ?? tab).textContent = label;
  for (const key of ["aria-labelledby", "title", "script_translatedfrom"])
    tab.removeAttribute(key);
  tab.setAttribute("aria-label", label);
  tab.setAttribute("aria-controls", panelId);
  for (const className of [...tab.classList]) {
    if (/(?:^|[_-])(?:active|selected)(?:[_-]|$)/i.test(className)) {
      tab.classList.remove(className);
    }
  }
  tab.dataset.active = "false";
  if (tab.hasAttribute("data-selected")) tab.dataset.selected = "false";
  if (tab.hasAttribute("data-state")) tab.dataset.state = "inactive";
  tab.setAttribute("aria-selected", "false");
  tab.setAttribute("tabindex", "-1");
  return tab;
}

// Both features must reattach when just the tab strip is replaced, including
// when Planning is enabled without P/L or visibility changes at a breakpoint.
export function watchCharacterTabs(scope, ensureMounted) {
  const scheduler = createFrameScheduler(ensureMounted);
  subscribeMutationChannel(
    {
      name: "character-management-mount",
      target: document.body,
      options: {
        attributes: true,
        attributeFilter: [
          "aria-selected",
          "aria-hidden",
          "class",
          "data-active",
          "hidden",
        ],
        childList: true,
        subtree: true,
      },
      scope,
    },
    (records) => {
      for (const record of records) {
        const target = record.target;
        if (target.closest?.(OWNED)) continue;
        if (
          target.closest?.(MANAGEMENT) ||
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node.matches?.(MANAGEMENT) || node.querySelector?.(MANAGEMENT),
          )
        ) {
          scheduler.schedule();
          return;
        }
      }
    },
  );
  scope.event(window, "resize", scheduler.schedule);
  scope.add(() => scheduler.cancel());
}
