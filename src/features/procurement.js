import {
  createItemPicker,
  editManualItem,
  pickerStyles,
} from "./procurement-picker.js";
import { panelStyles } from "./procurement-panel.css.js";
import { runtime } from "../core/runtime.js";
import { parseCompactNumber } from "../core/market.js";
import { createFrameScheduler } from "../core/frame-scheduler.js";
import { getGameSpriteHref } from "../core/game-assets.js";

const STYLE_ID = "mwitools-procurement-style";
const HOST_ID = "mwitools-procurement-host";
const MARKET_NAV_ID = "mwitools-procurement-market-nav";
const PRODUCTION_ID = "mwitools-procurement-production";
const PRODUCTION_REFRESH_ID = "mwitools-procurement-inventory-refresh";
const PROCUREMENT_SURFACE_SELECTOR =
  'div[class*="SkillActionDetail"],div[class*="MarketplacePanel"],[class*="HousePanel"],[class*="HouseRoom"]';
const OWNED_PROCUREMENT_SELECTOR = `#${HOST_ID},#${MARKET_NAV_ID},#${PRODUCTION_ID},#${PRODUCTION_REFRESH_ID},.mwi-procurement-badge,.mwi-procurement-market-target,.mwi-procurement-refresh-host`;
const procurement = runtime.api.procurement;

let shell = null;
let shadow = null;
let drawerOpen = false;
let activeTab = "cart";
let wideRequested = false;
let marketVisible = false;
let picker = null;
let currentMarketTarget = "";
let fulfilledNextKey = "";
let marketSessionDone = new Map();
let marketSessionActive = false;
let marketSessionRequiresModal = false;
let marketSessionStartedAt = 0;
let marketSessionModalSeen = false;
let marketSessionHost = null;
let marketSessionRestoreNavTarget = "";
let currentMarketLevel = 0;
let marketNavigationRevision = 0;
let lastProductionSignature = "";
let activeHoldRepeatStop = null;
let activeCartDrag = null;

const MARKET_SESSION_OPEN_GRACE_MS = 2_500;

const CART_ICON = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1.6"/><circle cx="19" cy="21" r="1.6"/><path d="M2 3h3l2.6 12.5a2 2 0 0 0 2 1.5h8.7a2 2 0 0 0 2-1.6L22 7H6"/></svg>`;
const STAR_ICON = `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>`;

function t(zh, en) {
  return runtime.config.isZH ? zh : en;
}

function marketFeaturesSuppressed() {
  return runtime.api.shouldSuppressMarketFeatures?.() ?? false;
}

function materialNoun(count) {
  if (runtime.config.isZH) return "种材料";
  return Number(count) === 1 ? "material" : "materials";
}

function formatNumber(value) {
  return runtime.api.numberFormatter?.(value) ?? String(value ?? "—");
}

function exactNumber(value) {
  return runtime.api.formatExactNumber?.(value) ?? String(value ?? "—");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function addStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .mwi-procurement-badge{position:static!important;display:inline-flex;max-width:78px;min-height:16px;align-items:center;margin-left:4px;padding:0 4px;border:1px solid rgba(255,255,255,.16);border-radius:3px;background:rgba(15,18,28,.72);font:600 calc(.6875rem * var(--mwi-ui-font-scale,1))/1.35 Roboto,Arial,sans-serif;vertical-align:middle;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:auto}
    .mwi-procurement-panel{min-width:330px!important;max-width:min(420px,calc(100vw - 24px))!important}
    .mwi-procurement-requirement-grid{width:100%!important;max-width:100%!important;grid-template-columns:max-content max-content minmax(0,1fr) max-content!important;align-items:center!important;white-space:nowrap!important}
    .mwi-procurement-requirement-cell{grid-row:var(--mwi-procurement-row)!important;min-width:0!important}
    .mwi-procurement-requirement-cell[data-mwitools-procurement-column="owned"]{grid-column:1!important}
    .mwi-procurement-requirement-cell[data-mwitools-procurement-column="required"]{grid-column:2!important}
    .mwi-procurement-requirement-cell[data-mwitools-procurement-column="item"]{grid-column:3!important}
    .mwi-procurement-requirement-cell[data-mwitools-procurement-column="badge"]{grid-column:4!important}
    .mwi-procurement-badge[data-state="missing"]{color:#ffad62;border-color:rgba(255,153,51,.45)}
    .mwi-procurement-badge[data-state="ready"]{color:#43d17f;border-color:#43c979;background:rgba(48,176,105,.12)}
    .mwi-procurement-badge[data-state="locked"]{color:#d9bd72;border-color:rgba(210,180,90,.4)}
    .mwi-procurement-refresh-position-anchor{position:relative!important}
    #${PRODUCTION_REFRESH_ID}{position:absolute;top:6px;right:48px;z-index:4;min-height:24px;padding:2px 7px;border:1px solid rgba(255,255,255,.18);border-radius:4px;background:rgba(37,43,65,.94);color:var(--color-neutral-100,#eee);font:600 calc(.6875rem * var(--mwi-ui-font-scale,1))/1.25 Roboto,Arial,sans-serif;white-space:nowrap;cursor:pointer;box-shadow:0 2px 7px rgba(0,0,0,.24)}
    #${PRODUCTION_REFRESH_ID}:hover{background:var(--color-space-700,#46547e)}
    #${PRODUCTION_REFRESH_ID}:disabled{opacity:.55;cursor:wait}
    #${PRODUCTION_ID}{min-width:0;max-width:100%;box-sizing:border-box;margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,.08);font:inherit;font-size:calc(.6875rem * var(--mwi-ui-font-scale,1))}
    #${PRODUCTION_ID}[hidden]{display:none}
    .mwi-procurement-summary-line{display:flex;min-width:0;align-items:center;gap:5px;flex-wrap:wrap}
    .mwi-procurement-summary-state{min-width:0;flex:1;color:var(--color-text-secondary,#aaa);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .mwi-procurement-summary-state strong{color:#ffad62}
    .mwi-procurement-upgrade-badge{align-self:center;flex:none}
    .mwi-procurement-chain-mode{display:inline-flex;align-items:center;gap:4px;color:var(--color-text-secondary,#aaa);font-size:inherit;white-space:nowrap;cursor:pointer}
    .mwi-procurement-chain-mode input{width:14px;height:14px;margin:0;accent-color:#8293d6;cursor:pointer}
    .mwi-procurement-inline-button{min-height:24px;padding:2px 8px;border:1px solid rgba(255,255,255,.16);border-radius:4px;background:var(--color-midnight-500,#343a54);color:var(--color-neutral-100,#eee);font:inherit;cursor:pointer}
    .mwi-procurement-inline-button:hover{background:var(--color-space-700,#46547e)}
    .mwi-procurement-chain{margin-top:4px;border-radius:4px;background:rgba(0,0,0,.12)}
    .mwi-procurement-chain>summary{padding:4px 6px;cursor:pointer;color:var(--color-text-secondary,#aaa)}
    .mwi-procurement-chain-presets{display:flex;gap:4px;padding:0 6px 5px}
    .mwi-procurement-chain-preset{min-height:22px;padding:2px 7px;border:1px solid rgba(255,255,255,.14);border-radius:4px;background:rgba(255,255,255,.04);color:var(--color-text-secondary,#aaa);font:inherit;font-size:calc(.6875rem * var(--mwi-ui-font-scale,1));cursor:pointer}
    .mwi-procurement-chain-preset[aria-pressed="true"]{border-color:#8293d6;background:rgba(82,100,154,.34);color:#fff}
    .mwi-procurement-chain-list{display:grid;gap:3px;padding:0 6px 6px}
    .mwi-procurement-chain-stage{display:flex;align-items:center;gap:6px;min-width:0}
    .mwi-procurement-chain-stage span:first-of-type{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .mwi-procurement-chain-stage span:last-child{margin-left:auto;color:#d7bb67;white-space:nowrap}
    .mwi-procurement-market-target{outline:2px solid rgba(245,158,11,.72)!important;outline-offset:1px;border-radius:4px;box-shadow:0 0 0 3px rgba(245,158,11,.12)}
    #${MARKET_NAV_ID}{position:fixed;z-index:2147482001;display:flex;box-sizing:border-box;align-items:center;gap:7px;min-height:40px;padding:5px 8px;border:1px solid var(--color-midnight-400,#505776);border-radius:0 0 5px 5px;background:var(--color-midnight-900,#151927);color:var(--color-neutral-100,#eee);box-shadow:0 7px 18px rgba(0,0,0,.38);font:inherit;font-size:calc(.6875rem * var(--mwi-ui-font-scale,1))}
    #${MARKET_NAV_ID}[data-inside="true"]{border-radius:5px 5px 0 0;box-shadow:0 -5px 16px rgba(0,0,0,.35)}
    .mwi-procurement-nav-progress{flex:0 0 auto;color:var(--color-space-300,#9da9d0);white-space:nowrap}
    .mwi-procurement-nav-items{display:flex;min-width:0;flex:1;gap:4px;overflow-x:auto;padding:1px}
    .mwi-procurement-nav-chip{position:relative;display:flex;flex:0 0 34px;width:34px;height:32px;align-items:center;justify-content:center;padding:2px;border:1px solid var(--color-midnight-400,#505776);border-radius:4px;background:var(--color-midnight-700,#272d43);color:inherit;cursor:pointer}
    .mwi-procurement-nav-chip[data-current="true"]{border-color:#8293d6;background:#394568}
    .mwi-procurement-nav-chip[data-done="true"]{opacity:.68;border-color:#4d9d68;cursor:default}
    .mwi-procurement-nav-icon{display:flex;width:27px;height:27px;align-items:center;justify-content:center;overflow:hidden}.mwi-procurement-nav-icon svg{display:block;width:27px;height:27px}.mwi-procurement-nav-icon .item-icon-fallback{font-size:11px;font-weight:700}
    .mwi-procurement-nav-chip b{position:absolute;right:-2px;bottom:-2px;min-width:13px;padding:0 2px;border-radius:5px;background:var(--color-midnight-900,#151927);color:var(--color-neutral-100,#eee);font-size:.55rem;line-height:12px;text-align:center;box-shadow:0 0 0 1px var(--color-midnight-400,#505776)}.mwi-procurement-nav-chip[data-done="true"] b{color:#62d88e}
    .mwi-procurement-nav-next,.mwi-procurement-nav-remove{flex:0 0 auto;min-height:28px;padding:3px 10px;border:0;border-radius:4px;background:var(--color-space-600,#52649a);color:#fff;cursor:pointer;white-space:nowrap}
    .mwi-procurement-nav-remove{background:rgba(184,72,84,.78)}.mwi-procurement-nav-remove:hover{background:rgba(210,82,95,.92)}
    .mwi-procurement-toast{position:fixed;right:14px;top:14px;z-index:2147483000;max-width:min(360px,calc(100vw - 28px));padding:8px 11px;border:1px solid rgba(245,158,11,.55);border-radius:5px;background:rgba(15,18,28,.96);color:#eee;font-size:.75rem;box-shadow:0 8px 22px rgba(0,0,0,.4)}
  `;
  (document.head ?? document.documentElement).appendChild(style);
}

function shellStyles() {
  const fontFamily = runtime.config.isZH
    ? '"PingFang SC","Microsoft YaHei",Roboto,system-ui,sans-serif'
    : 'ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif';
  return `
    :host{all:initial;color-scheme:dark;--panel:#171b2a;--card:#23283b;--text:#e7e9ef;--muted:#9299aa;--line:#505773;--accent:#5669ab;--gold:#e8c87f;font-family:${fontFamily}}
    :host([data-market-session="true"]){position:relative;z-index:2147482000;pointer-events:none}
    *{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
    button,input,select{border:0;background:none;color:inherit;font:inherit}
    button{cursor:pointer}.icon{display:block}
    ::-webkit-scrollbar{width:7px}::-webkit-scrollbar-thumb{border-radius:4px;background:color-mix(in srgb,var(--muted) 28%,transparent)}
    .handle{position:fixed;right:0;z-index:1002;display:flex;width:32px;height:62px;align-items:center;justify-content:center;border-radius:9px 0 0 9px;background:var(--panel);color:var(--text);box-shadow:-2px 2px 10px rgba(0,0,0,.3);cursor:pointer;opacity:.86;pointer-events:auto;touch-action:none;user-select:none;transition:opacity .15s}
    .handle:hover{opacity:1}.handle .icon{width:16px;height:16px}.handle[data-has-items="true"]{box-shadow:-2px 2px 10px rgba(0,0,0,.3),inset 2px 0 0 var(--gold)}
    .handle-badge{position:absolute;top:3px;right:3px;min-width:16px;padding-inline:3px;border-radius:9px;line-height:16px;font-size:10px;text-align:center;font-weight:700;background:var(--gold);color:var(--panel);box-shadow:0 0 0 2px var(--panel)}
    .handle-badge::after{content:"";position:absolute;inset:-3px;border:1.5px solid var(--gold);border-radius:50%;opacity:.6;animation:badge-pulse 1.6s ease-out infinite}@keyframes badge-pulse{0%{transform:scale(.7);opacity:.7}100%{transform:scale(1.9);opacity:0}}
    .drawer{position:fixed;top:56px;right:10px;z-index:1001;display:flex;width:var(--drawer-width,360px);max-width:calc(100vw - 26px);min-height:320px;max-height:calc(100vh - 96px);flex-direction:column;border-radius:10px;background:var(--panel);color:var(--text);box-shadow:0 10px 32px rgba(0,0,0,.45),0 0 0 1px color-mix(in srgb,var(--line) 70%,transparent);pointer-events:auto;transform:translateX(calc(100% + 18px));transition:transform .2s ease}
    .drawer[data-open="true"]{transform:translateX(0)}.resize{position:absolute;left:-3px;top:0;bottom:0;width:7px;border-radius:10px 0 0 10px;cursor:ew-resize;touch-action:none}.resize:hover{background:color-mix(in srgb,var(--accent) 25%,transparent)}
    .header{display:flex;flex:0 0 auto;align-items:center;gap:8px;padding:11px 14px 9px;border-bottom:1px solid color-mix(in srgb,var(--line) 55%,transparent)}
    .title{font-size:14px;font-weight:700;letter-spacing:.2px}.head-count{padding:2px 7px;border-radius:5px;background:color-mix(in srgb,var(--gold) 12%,transparent);color:color-mix(in srgb,var(--gold) 85%,white);font-size:10.5px}.head-count:empty{display:none}
    .close{margin-left:auto;width:27px;height:27px;border-radius:5px;color:var(--muted);font-size:15px}.close:hover{background:color-mix(in srgb,var(--text) 9%,transparent);color:var(--text)}
    .tabs{display:flex;flex:0 0 auto;gap:2px;margin:8px 12px 0;padding:2px;border-radius:7px;background:color-mix(in srgb,var(--text) 5%,transparent)}
    .tab{flex:1;min-width:0;padding:7px 0;border-radius:5px;color:var(--muted);font-size:12px;font-weight:600;white-space:nowrap}.tab:hover{color:var(--text)}.tab[data-active="true"]{background:var(--accent);color:#fff}
    .body{min-height:100px;flex:1 1 auto;overflow-y:auto;padding:4px 12px 6px}.empty{margin:12px 2px;padding:26px 12px;border-radius:8px;background:color-mix(in srgb,var(--text) 4%,transparent);color:var(--muted);font-size:12.5px;line-height:1.7;text-align:center}
    .plan-row:hover{background:color-mix(in srgb,var(--text) 4%,transparent)}
    .panel-footer{display:flex;flex:0 0 auto;align-items:center;gap:8px;min-height:56px;padding:10px 14px;border-top:1px solid color-mix(in srgb,var(--line) 55%,transparent);color:var(--muted);font-size:11px}.panel-footer:empty{display:none}.footer-total{font-size:10px;line-height:1.35}.footer-total strong{display:block;color:var(--gold);font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}.footer-total small{display:block;color:var(--muted);font-size:9px}.clear{margin-left:auto;padding:9px 18px;border-radius:6px;background:color-mix(in srgb,var(--text) 8%,transparent);color:var(--text);font-size:12.5px;font-weight:700}.clear:hover{background:color-mix(in srgb,#e05a64 14%,transparent);color:#ff8d96}
    .plan-row{display:flex;min-height:58px;flex-direction:column;gap:6px;padding:8px 4px;border-bottom:1px solid color-mix(in srgb,var(--line) 40%,transparent)}.row-top{display:flex;align-items:center;gap:8px;min-width:0}.plan-title{min-width:0;flex:1;overflow:hidden;color:var(--text);font-size:13px;font-weight:600;text-overflow:ellipsis;white-space:nowrap}.plan-status{color:var(--gold);font-size:10.5px}.progress{height:4px;overflow:hidden;border-radius:2px;background:color-mix(in srgb,var(--text) 7%,transparent)}.progress>span{display:block;height:100%;background:var(--accent)}.plan-meta{display:flex;justify-content:space-between;color:var(--muted);font-size:10.5px}.plan-actions{display:flex;gap:5px}.plan-actions button{padding:6px 9px;border-radius:6px;background:color-mix(in srgb,var(--text) 7%,transparent);color:var(--muted);font-size:11px;font-weight:600}.plan-actions button:hover{background:color-mix(in srgb,var(--text) 11%,transparent);color:var(--text)}
    .setting-section{margin-top:5px}.setting-section-title{padding:8px 4px 4px;color:var(--muted);font-size:10.5px;font-weight:700;letter-spacing:.4px}.setting-row{display:flex;min-height:48px;align-items:center;gap:10px;padding:5px 4px;border-bottom:1px solid color-mix(in srgb,var(--line) 32%,transparent)}.setting-label{min-width:0;flex:1;color:var(--text);font-size:13px;font-weight:600}.setting-label small{display:block;margin-top:2px;color:var(--muted);font-size:10.5px;font-weight:400}.switch-state{min-width:18px;color:var(--muted);font-size:10.5px;text-align:right}.switch-state[data-on="true"]{color:#3edd8b;font-weight:700}.switch{position:relative;width:42px;height:23px;flex:0 0 auto;border-radius:99px;background:color-mix(in srgb,var(--text) 10%,transparent);transition:background-color .15s}.switch::after{content:"";position:absolute;top:3px;left:3px;width:17px;height:17px;border-radius:50%;background:#fff;opacity:.5;transition:transform .15s,opacity .15s}.switch[data-on="true"]{background:#29c274}.switch[data-on="true"]::after{transform:translateX(19px);opacity:1}
    .setting-row input[type="number"],.setting-row select,.setting-button{flex:0 0 auto;min-height:28px;padding:5px 8px;border-radius:6px;background:color-mix(in srgb,var(--text) 7%,transparent);color:var(--text);font-size:11.5px}.setting-row input[type="number"]{width:76px;border:1px solid color-mix(in srgb,var(--text) 14%,transparent);outline:0;text-align:center}.setting-row select{max-width:116px}.setting-row select option{background:#f4f6fa;color:#172033}.setting-button{font-weight:600}.setting-button:hover{background:color-mix(in srgb,var(--text) 11%,transparent)}.shortcut{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    @media(max-width:760px){
      .drawer{left:0;right:0;top:auto;bottom:0;width:100%!important;max-width:none;height:52%;min-height:0;max-height:90%;border-radius:14px 14px 0 0;box-shadow:0 -10px 32px rgba(0,0,0,.5);transform:translateY(105%)}
      .drawer[data-open="true"]{transform:translateY(0)}
      .resize{display:none}
      .header::before{content:"";position:absolute;top:7px;left:50%;width:44px;height:4px;border-radius:2px;background:color-mix(in srgb,var(--muted) 45%,transparent);transform:translateX(-50%)}.header{position:relative;padding-top:18px}
    }
    @media(prefers-reduced-motion:reduce){.drawer{transition:none}.handle-badge::after{animation:none}}
  `;
}

function showToast(message) {
  document
    .querySelectorAll(".mwi-procurement-toast")
    .forEach((node) => node.remove());
  const toast = document.createElement("div");
  toast.className = "mwi-procurement-toast";
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2800);
}

function pendingItems() {
  return procurement.getCartItems().filter((item) => item.quantity > 0);
}

function renderItemIcon(item) {
  const itemHrid = procurement.normalizeItemHrid(item.itemHrid);
  const href = getGameSpriteHref("items", itemHrid);
  if (!href) {
    return `<span class="item-icon-fallback">${escapeHtml((item.name || "?").trim().charAt(0) || "?")}</span>`;
  }
  return `<svg viewBox="0 0 32 32" aria-label="${escapeHtml(item.name)}"><use href="${escapeHtml(href)}" xlink:href="${escapeHtml(href)}"></use></svg>`;
}

function captureCartScroll(body) {
  if (!body) return null;
  const rows = [...body.querySelectorAll(".cart-row")];
  if (!rows.length)
    return { scrollTop: body.scrollTop || 0, keys: [], offset: 0 };
  const bodyTop = body.getBoundingClientRect?.().top ?? 0;
  let anchorIndex = rows.findIndex((row) => {
    const rect = row.getBoundingClientRect?.();
    return rect && rect.bottom > bodyTop;
  });
  if (anchorIndex < 0) anchorIndex = rows.length - 1;
  const anchor = rows[anchorIndex];
  const anchorTop = anchor.getBoundingClientRect?.().top ?? bodyTop;
  return {
    scrollTop: body.scrollTop || 0,
    keys: [
      ...rows.slice(anchorIndex).map((row) => row.dataset.cartKey),
      ...rows
        .slice(0, anchorIndex)
        .reverse()
        .map((row) => row.dataset.cartKey),
    ],
    offset: anchorTop - bodyTop,
  };
}

function restoreCartScroll(body, state) {
  if (!body || !state) return;
  const anchor = state.keys
    ?.map((key) =>
      [...body.querySelectorAll(".cart-row")].find(
        (row) => row.dataset.cartKey === key,
      ),
    )
    .find(Boolean);
  if (!anchor) {
    body.scrollTop = state.scrollTop || 0;
    return;
  }
  const bodyTop = body.getBoundingClientRect?.().top ?? 0;
  const anchorTop = anchor.getBoundingClientRect?.().top ?? bodyTop;
  const delta = anchorTop - bodyTop - (state.offset || 0);
  body.scrollTop = Math.max(0, (body.scrollTop || 0) + delta);
}

function openUnifiedPanel(tab = "plans", expanded = true) {
  if (!shadow) return false;
  activeTab = tab;
  wideRequested = expanded;
  drawerOpen = true;
  renderShell();
  return true;
}

function pickManualItem() {
  picker.open({
    filter: (id) =>
      id !== "/items/coin" &&
      runtime.state.initData_itemDetailMap?.[id]?.isTradable === true,
    onSelect: (id) => {
      activeTab = "cart";
      renderShell();
      editManualItem(shadow.querySelector(".manual-mount"), id, {
        t,
        renderItemIcon,
      });
    },
  });
}

function renderShell() {
  if (!shadow) return;
  const settings = procurement.getSettings();
  shadow
    .querySelector(".pin")
    ?.setAttribute("aria-pressed", String(Boolean(settings.pinDrawerEnabled)));
  const items = procurement.getCartItems();
  const activeCount = items.filter((item) => item.quantity > 0).length;
  const handle = shadow.querySelector(".handle");
  const drawer = shadow.querySelector(".drawer");
  if (!handle || !drawer) return;
  shell.dataset.marketSession = String(marketSessionActive);
  handle.style.top = `${clampHandleY(settings.handleY)}px`;
  drawer.style.setProperty("--drawer-width", `${settings.drawerWidth}px`);
  drawer.dataset.open = String(drawerOpen);
  handle.dataset.hasItems = String(activeCount > 0);
  handle.setAttribute("aria-expanded", String(drawerOpen));
  const badge = handle.querySelector(".handle-badge");
  badge.hidden = activeCount === 0;
  badge.textContent =
    activeCount > 99 ? "99+" : activeCount ? String(activeCount) : "";
  const countLabel = activeCount
    ? t(`待买 ${activeCount} 种`, `${activeCount} pending`)
    : t("无需采购", "All set");
  shadow.querySelector(".head-count").textContent = countLabel;
  handle.title = `${t("购物车（可拖动）", "Shopping cart (drag to move)")} · ${countLabel}`;
  handle.setAttribute("aria-label", handle.title);
  const expanded = wideRequested && window.innerWidth > 760;
  const settingsMode = activeTab === "settings";
  drawer.dataset.expanded = String(expanded);
  drawer.dataset.tall = String(wideRequested);
  drawer.dataset.market = String(marketVisible || marketSessionActive);
  drawer.dataset.settings = String(settingsMode);
  drawer.inert = !drawerOpen;
  const toggle = shadow.querySelector(".expand");
  toggle.textContent = wideRequested
    ? t("收窄", "Compact")
    : t("展开", "Expand");
  toggle.setAttribute("aria-pressed", String(wideRequested));
  shadow
    .querySelector(".settings-toggle")
    .setAttribute("aria-pressed", String(settingsMode));
  shadow.querySelector(".workspace").dataset.settings = String(settingsMode);
  for (const button of shadow.querySelectorAll(".tab")) {
    button.dataset.active = String(button.dataset.tab === activeTab);
    button.setAttribute("aria-pressed", button.dataset.active);
  }
  const cart = shadow.querySelector(".cart-pane");
  cart.querySelector(".cart-toolbar span").textContent = expanded
    ? t("购物车", "Shopping cart")
    : countLabel;
  const goals = shadow.querySelector(".goal-pane");
  const train = shadow.querySelector(".train-pane");
  const options = shadow.querySelector(".settings-pane");
  cart.hidden = settingsMode || (!expanded && activeTab !== "cart");
  goals.hidden = settingsMode || (!expanded && activeTab !== "plans");
  train.hidden = settingsMode || (!expanded && activeTab !== "train");
  options.hidden = !settingsMode;
  if (cart.hidden) abandonCartDrag();
  if (settingsMode) {
    renderProcurementSettings(options);
    return;
  }
  if (options.childElementCount) options.replaceChildren();
  if (!goals.hidden) {
    if (drawerOpen)
      runtime.api.renderUnifiedGoals?.(goals.querySelector(".unified-goals"));
    renderPlans(goals.querySelector(".legacy-plans"));
  }
  if (!train.hidden && drawerOpen) runtime.api.renderUnifiedTrain?.(train);
  if (!cart.hidden) renderCart(shadow.querySelector(".body"));
  else {
    const footer = prepareFooter("summary");
    const text = footerSummary();
    if (footer.textContent !== text) footer.textContent = text;
  }
}

function footerSummary() {
  const steps = runtime.api.planning?.getResult?.()?.steps?.length ?? 0;
  const pending = pendingItems();
  const first = pending[0];
  const label = first
    ? `${first.name}${first.enhancementLevel ? ` +${first.enhancementLevel}` : ""}`
    : "";
  const buying =
    pending.length === 1
      ? `${t("待买", "Buy")} ${label} ×${exactNumber(first.quantity)}`
      : pending.length
        ? t(`待买 ${pending.length} 种`, `${pending.length} pending`)
        : t("无需采购", "All set");
  return steps
    ? `${t(`制作 ${steps} 站`, `${steps} ${steps === 1 ? "stop" : "stops"}`)} · ${buying}`
    : buying;
}

function prepareFooter(mode) {
  const footer = shadow.querySelector(".panel-footer");
  if (footer.dataset.mode !== mode) {
    footer.replaceChildren();
    footer.dataset.mode = mode;
  }
  return footer;
}

function latestCartItem(row) {
  const parsed = procurement.parseItemKey(row.dataset.cartKey);
  return procurement.getCartItem(parsed.itemHrid, parsed.enhancementLevel);
}

function abandonCartDrag() {
  const drag = activeCartDrag;
  if (!drag) return;
  activeCartDrag = null;
  drag.row.dataset.dragging = "false";
  window.removeEventListener("pointermove", moveCartDrag, true);
  window.removeEventListener("pointerup", stopCartDrag, true);
  window.removeEventListener("pointercancel", cancelCartDrag, true);
}

function finishCartDrag(cancelled = false) {
  const drag = activeCartDrag;
  if (!drag) return;
  abandonCartDrag();
  if (cancelled) {
    renderCart(shadow.querySelector(".body"));
    return;
  }
  procurement.setCartOrder(
    [...shadow.querySelectorAll(".cart-row")].map((row) => row.dataset.cartKey),
  );
}

function moveCartDrag(event) {
  if (!activeCartDrag || event.pointerId !== activeCartDrag.pointerId) return;
  event.preventDefault();
  const { row, body } = activeCartDrag;
  const others = [...body.querySelectorAll(".cart-row")].filter(
    (candidate) => candidate !== row,
  );
  const before = others.find(
    (candidate) =>
      event.clientY <
      candidate.getBoundingClientRect().top +
        candidate.getBoundingClientRect().height / 2,
  );
  if (before) body.insertBefore(row, before);
  else body.append(row);
}

function stopCartDrag(event) {
  if (!activeCartDrag || event.pointerId !== activeCartDrag.pointerId) return;
  finishCartDrag(false);
}

function cancelCartDrag(event) {
  if (!activeCartDrag || event.pointerId !== activeCartDrag.pointerId) return;
  finishCartDrag(true);
}

let cartDetailId = 0;

function createCartRow(key, body) {
  const row = document.createElement("article");
  row.className = "cart-row";
  row.dataset.cartKey = key;
  row.innerHTML = `
    <div class="cart-summary">
      <button class="cart-drag" type="button" title="${t("拖动排序", "Drag to reorder")}" aria-label="${t("拖动排序", "Drag to reorder")}"><svg viewBox="0 0 10 18" width="10" height="18" fill="currentColor" aria-hidden="true">${[3, 9, 15].map((y) => `<circle cx="2" cy="${y}" r="1.3"/><circle cx="8" cy="${y}" r="1.3"/>`).join("")}</svg></button>
      <button class="item-icon"></button>
      <div class="cart-identity">
        <button class="item-name"><span class="cart-name"></span><span class="cart-level" hidden></span></button>
        <span class="owned"></span>
      </div>
      <button class="cart-toggle" type="button" aria-expanded="false">
        <strong class="cart-total"></strong>
        <span class="price"></span>
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 4 4 4-4"/></svg>
      </button>
    </div>
    <div class="cart-details" hidden>
      <div class="detail-heading"><span class="cart-breakdown"></span><span class="unit-price"></span></div>
      <span class="projection" hidden></span>
      <div class="cart-inputs">
        <label class="threshold-wrap">${t("常备", "Min")}<input class="threshold" inputmode="numeric" placeholder="0"></label>
        <div class="row-controls"><span class="manual-label">${t("额外", "Extra")}</span><button class="step" data-step="-1" aria-label="${t("减少手动数量", "Decrease extra quantity")}">−</button><input class="qty" inputmode="numeric" aria-label="${t("手动购买量", "Extra quantity")}"><button class="step" data-step="1" aria-label="${t("增加手动数量", "Increase extra quantity")}">＋</button></div>
      </div>
      <div class="cart-actions">
        <button class="star">${STAR_ICON}<span></span></button>
        <button class="manual-done" type="button">${t("额外已买", "Mark bought")}</button>
        <button class="delete" type="button"></button>
      </div>
    </div>`;
  const toggle = row.querySelector(".cart-toggle");
  const details = row.querySelector(".cart-details");
  details.id = "cart-details-" + ++cartDetailId;
  toggle.setAttribute("aria-controls", details.id);
  toggle.onclick = () => {
    stopActiveHoldRepeat();
    details.hidden = !details.hidden;
    toggle.setAttribute("aria-expanded", String(!details.hidden));
    if (!details.hidden) {
      const bottom =
        details.getBoundingClientRect().bottom -
        body.getBoundingClientRect().bottom;
      if (bottom > 0)
        body.scrollTop += Math.min(
          bottom,
          Math.max(
            0,
            row.getBoundingClientRect().top - body.getBoundingClientRect().top,
          ),
        );
    }
  };
  const setQuantity = (quantity) => {
    const item = latestCartItem(row);
    if (item && Number.isSafeInteger(quantity) && quantity >= 0)
      procurement.setManualQuantity(
        item.itemHrid,
        quantity,
        item.enhancementLevel,
      );
  };
  row.querySelector(".star").addEventListener("click", () => {
    const item = latestCartItem(row);
    if (item)
      procurement.updateCartItem(item.itemHrid, item.enhancementLevel, {
        starred: !item.starred,
      });
  });
  for (const target of row.querySelectorAll(".item-name,.item-icon")) {
    target.addEventListener("click", () => {
      const item = latestCartItem(row);
      if (item && !marketFeaturesSuppressed())
        openMarketplace(item.itemHrid, item.enhancementLevel);
    });
  }
  row.querySelector(".delete").addEventListener("click", () => {
    stopActiveHoldRepeat();
    const item = latestCartItem(row);
    if (item) removeCartItemAndAdvance(item);
  });
  const quantityInput = row.querySelector(".qty");
  quantityInput.addEventListener("change", () => {
    setQuantity(parseCompactNumber(quantityInput.value));
    quantityInput.value = latestCartItem(row)?.allocations?.manual ?? 0;
  });
  row.querySelector(".manual-done").onclick = () => setQuantity(0);
  for (const step of row.querySelectorAll(".step")) {
    const update = () => {
      const item = latestCartItem(row);
      if (!item) return stopActiveHoldRepeat();
      setQuantity((item.allocations?.manual ?? 0) + Number(step.dataset.step));
    };
    step.addEventListener("click", update);
    installHoldRepeat(step, update);
  }
  row.querySelector(".threshold").addEventListener("change", (event) => {
    const item = latestCartItem(row);
    if (!item) return;
    const threshold = event.target.value.trim()
      ? parseCompactNumber(event.target.value)
      : 0;
    if (!Number.isSafeInteger(threshold) || threshold < 0) {
      event.target.value = item.threshold ?? "";
      return;
    }
    procurement.updateCartItem(item.itemHrid, item.enhancementLevel, {
      threshold: threshold || null,
    });
  });
  const dragHandle = row.querySelector(".cart-drag");
  dragHandle.addEventListener("pointerdown", (event) => {
    if (activeCartDrag) finishCartDrag(true);
    event.preventDefault();
    activeCartDrag = { pointerId: event.pointerId, row, body };
    row.dataset.dragging = "true";
    dragHandle.setPointerCapture?.(event.pointerId);
    window.addEventListener("pointermove", moveCartDrag, true);
    window.addEventListener("pointerup", stopCartDrag, true);
    window.addEventListener("pointercancel", cancelCartDrag, true);
  });
  return row;
}

function hasPlanningShare(item) {
  return (item.allocations?.planning ?? 0) > 0;
}

// Checked goals drive automatic purchases. They can only be removed by editing
// the plan, whereas other shares can be cleared without changing any goal.
function canRemoveCartItem(item) {
  if (!hasPlanningShare(item)) return true;
  return (
    item.quantity > item.allocations.planning + (item.allocations.reserve ?? 0)
  );
}

function updateCartRow(
  row,
  item,
  { marketEnabled, pricesEnabled, price, material },
) {
  row.dataset.cartKey = procurement.itemKey(
    item.itemHrid,
    item.enhancementLevel,
  );
  const remove = row.querySelector(".delete");
  remove.hidden = !canRemoveCartItem(item);
  remove.title = hasPlanningShare(item)
    ? t(
        "清除额外和临时采购，保留计划及补货",
        "Clear extras, keep planned purchases and reserves",
      )
    : t("删除", "Remove");
  remove.setAttribute("aria-label", remove.title);
  remove.textContent = hasPlanningShare(item)
    ? t("清除临时", "Clear extras")
    : t("删除", "Remove");
  const star = row.querySelector(".star");
  star.dataset.active = String(Boolean(item.starred));
  star.setAttribute("aria-pressed", star.dataset.active);
  row.dataset.starred = star.dataset.active;
  star.querySelector("span").textContent = item.starred
    ? t("已收藏", "Saved")
    : t("收藏", "Save");
  star.title = t(
    "收藏：买齐后保留并监控常备数量",
    "Favorite: keep and restock",
  );
  const icon = row.querySelector(".item-icon");
  icon.disabled = !marketEnabled;
  icon.title = marketEnabled ? t("在市场中打开", "Open in marketplace") : "";
  const iconMarkup = renderItemIcon(item);
  if (icon.mwitoolsIconMarkup !== iconMarkup) {
    icon.innerHTML = iconMarkup;
    icon.mwitoolsIconMarkup = iconMarkup;
  }
  const name = row.querySelector(".item-name");
  name.disabled = !marketEnabled;
  const level = item.enhancementLevel ? ` +${item.enhancementLevel}` : "";
  name.title = item.name + level;
  name.querySelector(".cart-name").textContent = item.name;
  const levelNode = name.querySelector(".cart-level");
  levelNode.textContent = level;
  levelNode.hidden = !level;
  const toggle = row.querySelector(".cart-toggle");
  toggle.title = t("查看用量和编辑采购", "View details and edit quantities");
  toggle.setAttribute(
    "aria-label",
    `${name.title} · ${t("待买", "Buy")} ${exactNumber(item.quantity)} · ${toggle.title}`,
  );
  const quantity = row.querySelector(".qty");
  const activeElement = row.getRootNode()?.activeElement;
  const manual = item.allocations?.manual ?? 0;
  const reserve = item.allocations?.reserve ?? 0;
  const shortfall = Math.max(0, item.quantity - manual - reserve);
  if (activeElement !== quantity) quantity.value = manual;
  row.querySelector(".cart-total").textContent =
    `${t("待买", "Buy")} ${exactNumber(item.quantity)}`;
  row.querySelector(".cart-breakdown").textContent = [
    shortfall ? t("备料", "Plan") + " " + exactNumber(shortfall) : "",
    reserve ? t("补货", "Reserve") + " " + exactNumber(reserve) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  row.querySelector(".cart-breakdown").title = hasPlanningShare(item)
    ? t(
        "取消勾选相应计划即可移除其备料需求",
        "Uncheck the related goal to remove its materials",
      )
    : "";
  const projection = row.querySelector(".projection");
  projection.hidden = !(
    material?.required > 0 && Number.isFinite(material.projectedStock)
  );
  if (!projection.hidden) {
    const required = Math.ceil(material.required - 1e-9);
    const remaining =
      Math.floor(material.projectedStock + 1e-9) + manual + reserve;
    projection.textContent = `${t("计划用量", "Plan needs")} ${exactNumber(required)} · ${t("预计剩余", "After production")} ${exactNumber(remaining)}`;
  }
  row.querySelector(".manual-done").hidden = !manual;
  row.querySelector('[data-step="-1"]').disabled = !manual;
  const owned = procurement.getInventoryCount(
    item.itemHrid,
    item.enhancementLevel,
  );
  const ownedNode = row.querySelector(".owned");
  ownedNode.title = exactNumber(owned);
  ownedNode.textContent = `${t("库存", "Stock")} ${formatNumber(owned)}`;
  const priceNode = row.querySelector(".price");
  priceNode.hidden = !pricesEnabled || !item.quantity;
  priceNode.title = price > 0 ? exactNumber(price * item.quantity) : "—";
  priceNode.textContent =
    price > 0
      ? t("小计 ", "Total ") + formatNumber(price * item.quantity)
      : t("暂无报价", "No quote");
  const unit = row.querySelector(".unit-price");
  unit.hidden = !pricesEnabled || !(price > 0);
  unit.textContent = t("单价 ", "Unit ") + formatNumber(price);
  unit.title = exactNumber(price);
  const thresholdWrap = row.querySelector(".threshold-wrap");
  thresholdWrap.title = t(
    "全部计划完成后保留的最低库存",
    "Minimum inventory after completing the plan",
  );
  const threshold = row.querySelector(".threshold");
  if (activeElement !== threshold) threshold.value = item.threshold ?? "";
}

function renderCartFooter({ marketEnabled, settings, total, unpriced }) {
  const footer = prepareFooter("cart");
  let summary = footer.querySelector(".footer-summary");
  if (!summary) {
    summary = document.createElement("span");
    summary.className = "footer-summary";
    footer.append(summary);
  }
  summary.textContent = footerSummary();
  let totalNode = footer.querySelector(".footer-total");
  let clear = footer.querySelector(".clear");
  if (!totalNode) {
    totalNode = document.createElement("span");
    totalNode.className = "footer-total";
    totalNode.innerHTML = `<span></span><strong></strong><small></small>`;
    footer.append(totalNode);
  }
  if (!clear) {
    clear = document.createElement("button");
    clear.className = "clear";
    clear.addEventListener("click", () => {
      stopActiveHoldRepeat();
      procurement.clearCart({ preservePlanning: true });
    });
    footer.append(clear);
  }
  totalNode.hidden = !marketEnabled;
  totalNode.querySelector("span").textContent = t("补齐合计", "Total");
  const strong = totalNode.querySelector("strong");
  strong.title = unpriced
    ? t("部分物品缺少价格", "Some items are unpriced")
    : exactNumber(total);
  strong.textContent =
    settings.cartTotalEnabled && !unpriced ? formatNumber(total) : "—";
  const small = totalNode.querySelector("small");
  small.textContent = unpriced
    ? `${unpriced} ${t("项未估价", "unpriced")}`
    : "";
  const items = procurement.getCartItems();
  clear.hidden = !items.some(
    (item) => !item.starred && canRemoveCartItem(item),
  );
  clear.textContent = items.some(hasPlanningShare)
    ? t("清除临时采购", "Clear extras")
    : t("清空未收藏", "Clear");
  clear.title = t(
    "保留已勾选计划的备料、收藏和最低备货",
    "Keep planned purchases, favorites and minimum stock",
  );
}

function renderCart(body, scrollState = captureCartScroll(body)) {
  const items = procurement.getCartItems();
  if (!items.length) {
    if (activeCartDrag) finishCartDrag(true);
    body.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = t(
      "暂无待购物品。添加物品，或从计划中汇总缺料。",
      "No pending items. Add an item or plan a production goal.",
    );
    body.append(empty);
    prepareFooter("empty").textContent = footerSummary();
    return;
  }
  body.querySelector(".empty")?.remove();
  const settings = procurement.getSettings();
  const marketEnabled = !marketFeaturesSuppressed();
  const pricesEnabled = marketEnabled && settings.pricesEnabled;
  const estimate =
    pricesEnabled || (marketEnabled && settings.cartTotalEnabled);
  const currentRows = new Map(
    [...body.querySelectorAll(".cart-row")].map((row) => [
      row.dataset.cartKey,
      row,
    ]),
  );
  const wantedKeys = new Set();
  const desiredRows = [];
  const materials = new Map(
    (runtime.api.planning?.getResult?.()?.materials ?? []).map((m) => [
      m.itemHrid,
      m,
    ]),
  );
  let total = 0;
  let unpriced = 0;
  for (const item of items) {
    const key = procurement.itemKey(item.itemHrid, item.enhancementLevel);
    wantedKeys.add(key);
    const row = currentRows.get(key) ?? createCartRow(key, body);
    const price = estimate
      ? runtime.api.getAskPrice?.(item.itemHrid, item.enhancementLevel) ||
        runtime.api.getFairValue?.(item.itemHrid, item.enhancementLevel) ||
        0
      : 0;
    if (estimate && item.quantity > 0) {
      if (price > 0) total += price * item.quantity;
      else unpriced += 1;
    }
    const material = item.enhancementLevel
      ? null
      : materials.get(item.itemHrid);
    updateCartRow(row, item, { marketEnabled, pricesEnabled, price, material });
    desiredRows.push(row);
  }
  for (const [key, row] of currentRows) {
    if (wantedKeys.has(key)) continue;
    if (activeCartDrag?.row === row) abandonCartDrag();
    row.remove();
  }
  if (!activeCartDrag) {
    desiredRows.forEach((row, index) => {
      const current = body.children[index] ?? null;
      if (current !== row) body.insertBefore(row, current);
    });
  } else {
    desiredRows
      .filter((row) => !row.isConnected)
      .forEach((row) => body.append(row));
  }
  renderCartFooter({ marketEnabled, settings, total, unpriced });
  restoreCartScroll(body, scrollState);
}

function stopActiveHoldRepeat() {
  activeHoldRepeatStop?.();
}

function installHoldRepeat(button, callback) {
  let delayTimer = null;
  let repeatTimer = null;
  let pointerId = null;
  const stop = () => {
    clearTimeout(delayTimer);
    clearInterval(repeatTimer);
    delayTimer = null;
    repeatTimer = null;
    pointerId = null;
    window.removeEventListener("pointerup", stopForPointer, true);
    window.removeEventListener("pointercancel", stopForPointer, true);
    window.removeEventListener("blur", stop, true);
    if (activeHoldRepeatStop === stop) activeHoldRepeatStop = null;
  };
  const stopForPointer = (event) => {
    if (pointerId === null || event.pointerId === pointerId) stop();
  };
  button.addEventListener("pointerdown", (event) => {
    stopActiveHoldRepeat();
    pointerId = event.pointerId;
    activeHoldRepeatStop = stop;
    window.addEventListener("pointerup", stopForPointer, true);
    window.addEventListener("pointercancel", stopForPointer, true);
    window.addEventListener("blur", stop, true);
    delayTimer = setTimeout(() => {
      repeatTimer = setInterval(callback, 90);
    }, 420);
  });
  button.addEventListener("pointerup", stopForPointer);
  button.addEventListener("pointercancel", stopForPointer);
}

export function sortProductionPlans(plans) {
  const groups = new Map();
  for (const [index, plan] of plans.entries()) {
    const output =
      plan.outputItemHrid ??
      runtime.api.getExpectedOutputs?.(
        runtime.state.initData_actionDetailMap?.[plan.actionHrid],
      )?.[0]?.itemHrid;
    const isTeaOrCoffee = /_(?:tea|coffee)$/.test(output ?? "");
    const family = isTeaOrCoffee
      ? (runtime.api.trainPlanning?.trainChainRoot(output) ?? output)
      : `other:${index}`;
    if (!groups.has(family)) groups.set(family, []);
    groups.get(family).push({
      plan,
      depth: isTeaOrCoffee
        ? (runtime.api.trainPlanning?.trainChainDepth(output) ?? 0)
        : 0,
    });
  }
  return [...groups.values()].flatMap((group) =>
    group
      .sort((left, right) => left.depth - right.depth)
      .map(({ plan }) => plan),
  );
}

const PLAN_ROW_HTML = `
        <div class="row-top"><div class="plan-title"></div><span class="plan-status"></span></div>
        <div class="progress"><span></span></div>
        <div class="plan-meta"><span></span><span></span></div>
        <div class="plan-actions"><button data-action="count"></button><button data-action="toggle"></button><button data-action="remove"></button></div>`;

const PLAN_FOOTER_HTML = '<span></span><button class="clear"></button>';

function renderPlans(body) {
  const plans = sortProductionPlans(procurement.getPlans());
  const footer = shadow.querySelector(".legacy-footer");
  footer.hidden = !plans.length;
  if (!plans.length) {
    body.replaceChildren();
    footer.replaceChildren();
    return;
  }
  // An inventory or progress update can land between pointerdown and click.
  const rows = new Map(
    [...body.children].map((row) => [row.dataset.planId, row]),
  );
  for (const [index, plan] of plans.entries()) {
    let row = rows.get(plan.id);
    if (!row) {
      row = document.createElement("article");
      row.className = "plan-row";
      row.dataset.planId = plan.id;
      row.innerHTML = PLAN_ROW_HTML;
    }
    rows.delete(plan.id);
    if (body.children[index] !== row)
      body.insertBefore(row, body.children[index] ?? null);
    const completed = plan.status === "completed";
    const materials = Object.keys(plan.materials ?? {}).length;
    const percent = plan.targetCount
      ? Math.min(100, (plan.progress / plan.targetCount) * 100)
      : 0;
    row.querySelector(".plan-title").textContent = plan.name;
    row.querySelector(".plan-status").textContent = completed
      ? t("已完成", "Completed")
      : t("进行中", "Active");
    row.querySelector(".progress span").style.width = `${percent}%`;
    const [progress, count] = row.querySelectorAll(".plan-meta span");
    progress.textContent = `${formatNumber(plan.progress)} / ${formatNumber(plan.targetCount)}`;
    count.textContent = `${materials} ${materialNoun(materials)}`;
    const [edit, toggle, remove] = row.querySelectorAll("button");
    edit.textContent = t("修改次数", "Edit count");
    toggle.textContent = completed
      ? t("重新打开", "Reopen")
      : t("完成", "Complete");
    remove.textContent = t("删除", "Delete");
    edit.onclick = () => {
      const value = globalThis.prompt?.(
        t("输入新的目标次数", "Enter a new target count"),
        String(plan.targetCount),
      );
      if (value != null)
        procurement.updatePlan(plan.id, { targetCount: value });
    };
    toggle.onclick = () =>
      procurement.updatePlan(plan.id, {
        status: completed ? "active" : "completed",
      });
    remove.onclick = () => procurement.removePlan(plan.id);
  }
  for (const row of rows.values()) row.remove();
  if (!footer.firstChild) {
    footer.innerHTML = PLAN_FOOTER_HTML;
    footer.querySelector(".clear").addEventListener("click", () => {
      for (const plan of procurement.getPlans())
        procurement.removePlan(plan.id);
    });
  }
  footer.querySelector("span").textContent =
    `${t("原有项目", "Existing projects")} ${plans.length}`;
  footer.querySelector(".clear").textContent = t("清空项目", "Clear projects");
}

const SETTING_SECTIONS = [
  {
    title: ["生产材料", "Production materials"],
    rows: [
      ["badgesEnabled", "材料缺口徽标", "Material shortage badges", "bool"],
      ["upgradeChainEnabled", "升级链材料", "Upgrade-chain materials", "bool"],
      [
        "createPlansByDefault",
        "制作页默认加入计划",
        "Add craft goals by default",
        "bool",
      ],
      ["inventorySyncEnabled", "精确库存同步", "Exact inventory sync", "bool"],
      [
        "autoRestockEnabled",
        "收藏物资自动补货",
        "Favorite item restocking",
        "bool",
      ],
    ],
  },
  {
    title: ["市场购物", "Marketplace"],
    rows: [
      ["locateEnabled", "市场材料定位", "Locate market materials", "bool"],
      [
        "autoPrefillEnabled",
        "自动填写购买数量",
        "Prefill purchase quantity",
        "bool",
      ],
      ["purchaseNavEnabled", "购物导航条", "Shopping navigation", "bool"],
      ["pricesEnabled", "显示市场价格", "Show market prices", "bool"],
      ["cartTotalEnabled", "显示购物总价", "Show cart total", "bool"],
      [
        "autoCollapseEnabled",
        "全部补齐后自动收起",
        "Collapse when fulfilled",
        "bool",
      ],
    ],
  },
  {
    title: ["安全材料", "Material safety"],
    rows: [
      ["safetyLevel", "材料安全余量", "Material safety margin", "safety"],
      [
        "safetyThreshold",
        "启用余量的最少次数",
        "Minimum count for margin",
        "number",
      ],
      [
        "guzzlingPouchLevel",
        "狂饮袋等级（-1 自动）",
        "Guzzling pouch level (-1 auto)",
        "pouch",
      ],
    ],
  },
  {
    title: ["界面与快捷键", "Interface & shortcut"],
    rows: [
      [
        "autoExpandOnAddEnabled",
        "加购后自动展开",
        "Expand after adding",
        "bool",
      ],
      ["nextItemShortcut", "下一项快捷键", "Next item shortcut", "shortcut"],
      ["resetHandle", "重置把手位置", "Reset handle position", "button"],
      ["resetDrawer", "重置抽屉宽度", "Reset drawer width", "button"],
    ],
  },
];

const SETTING_DESCRIPTIONS = {
  badgesEnabled: [
    "直接在材料旁显示缺少或余量",
    "Show shortages beside materials",
  ],
  upgradeChainEnabled: [
    "展开查看升级链各阶段材料",
    "Show materials through upgrade chains",
  ],
  createPlansByDefault: [
    "关闭后仅加购当前材料缺口",
    "When disabled, add only this recipe’s missing materials",
  ],
  inventorySyncEnabled: [
    "同步材料缺口，确认购买后才扣减手动加购",
    "Sync shortages. Only confirmed purchases reduce extras.",
  ],
  autoRestockEnabled: [
    "制作后仍需保留的库存，提前加入购物车",
    "Keep at least this much stock after production.",
  ],
  locateEnabled: [
    "从清单打开市场并定位对应物品",
    "Open and locate items in the marketplace",
  ],
  autoPrefillEnabled: [
    "只填写待买数量，不会自动下单",
    "Fill quantity without placing an order",
  ],
  purchaseNavEnabled: [
    "买完后快速切换到下一项",
    "Move through remaining shopping items",
  ],
  pricesEnabled: [
    "显示当前单价和物品小计",
    "Show current prices and subtotals",
  ],
  cartTotalEnabled: [
    "在底部显示全部补齐所需金额",
    "Show the total cost to fill the cart",
  ],
  autoCollapseEnabled: [
    "所有项目补齐后收起购物车",
    "Collapse after every item is fulfilled",
  ],
  autoExpandOnAddEnabled: [
    "任意入口成功加购后展开并显示清单",
    "Open the cart list after any successful add",
  ],
  safetyLevel: [
    "为工匠茶的随机省料准备余量",
    "Allow for Artisan's Tea material variance",
  ],
  safetyThreshold: [
    "次数较少时不额外准备材料",
    "Skip the margin for smaller batches",
  ],
  guzzlingPouchLevel: [
    "填写 -1 时自动读取当前等级",
    "Use -1 to detect the current level",
  ],
  nextItemShortcut: [
    "右键可清除已经录制的快捷键",
    "Right-click to clear the shortcut",
  ],
  resetHandle: ["恢复购物车图标的默认高度", "Restore the cart handle position"],
  resetDrawer: ["恢复悬浮购物车的默认宽度", "Restore the floating cart width"],
};

function syncProcurementSettings(body) {
  const settings = procurement.getSettings();
  for (const control of body.querySelectorAll("[data-procurement-setting]")) {
    const id = control.dataset.procurementSetting;
    const type = control.dataset.procurementSettingType;
    if (type === "bool") {
      const enabled = Boolean(settings[id]);
      control.dataset.on = String(enabled);
      control.setAttribute("aria-checked", String(enabled));
      const state = control
        .closest(".setting-row")
        ?.querySelector(".switch-state");
      if (state) {
        state.dataset.on = String(enabled);
        state.textContent = enabled ? t("开", "On") : t("关", "Off");
      }
    } else if (type === "shortcut") {
      control.textContent =
        formatShortcut(settings.nextItemShortcut) || t("录制", "Record");
    } else if (type !== "button") {
      const value = String(settings[id]);
      if (control.value !== value && !control.matches(":focus")) {
        control.value = value;
      }
    }
  }
}

function renderProcurementSettings(body) {
  prepareFooter("settings");
  if (
    body.dataset.procurementSettingsBuilt === "true" &&
    body.childElementCount
  ) {
    syncProcurementSettings(body);
    return;
  }
  body.replaceChildren();
  body.dataset.procurementSettingsBuilt = "true";
  const settings = procurement.getSettings();
  for (const sectionDefinition of SETTING_SECTIONS) {
    const section = document.createElement("section");
    section.className = "setting-section";
    const heading = document.createElement("div");
    heading.className = "setting-section-title";
    heading.textContent = t(...sectionDefinition.title);
    section.append(heading);
    for (const [id, zh, en, type] of sectionDefinition.rows) {
      const row = document.createElement("div");
      row.className = "setting-row";
      const label = document.createElement("span");
      label.className = "setting-label";
      const description = SETTING_DESCRIPTIONS[id];
      label.innerHTML = `${escapeHtml(t(zh, en))}${description ? `<small>${escapeHtml(t(...description))}</small>` : ""}`;
      row.append(label);
      let control;
      if (type === "bool") {
        const state = document.createElement("span");
        state.className = "switch-state";
        state.dataset.on = String(Boolean(settings[id]));
        state.textContent = settings[id] ? t("开", "On") : t("关", "Off");
        row.append(state);
        control = document.createElement("button");
        control.type = "button";
        control.className = "switch";
        control.dataset.on = String(Boolean(settings[id]));
        control.setAttribute("role", "switch");
        control.setAttribute("aria-checked", String(Boolean(settings[id])));
        control.setAttribute("aria-label", t(zh, en));
        control.addEventListener("click", () =>
          procurement.setSetting(id, !procurement.getSettings()[id]),
        );
      } else if (type === "safety") {
        control = document.createElement("select");
        for (const [value, text] of [
          ["off", t("关闭", "Off")],
          ["95", t("标准 95%", "Standard 95%")],
          ["99", t("充足 99%", "Ample 99%")],
          ["99.9", t("极高 99.9%", "Full 99.9%")],
        ]) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = text;
          option.selected = String(settings[id]) === value;
          control.append(option);
        }
        control.addEventListener("change", () =>
          procurement.setSetting(id, control.value),
        );
      } else if (type === "shortcut") {
        control = document.createElement("button");
        control.type = "button";
        control.className = "setting-button shortcut";
        control.textContent =
          formatShortcut(settings.nextItemShortcut) || t("录制", "Record");
        control.addEventListener("click", () => captureShortcut(control));
        control.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          procurement.setSetting("nextItemShortcut", null);
        });
      } else if (type === "button") {
        control = document.createElement("button");
        control.type = "button";
        control.className = "setting-button";
        control.textContent = t("重置", "Reset");
        control.addEventListener("click", () => {
          procurement.setSetting(
            id === "resetHandle" ? "handleY" : "drawerWidth",
            id === "resetHandle" ? 180 : 360,
          );
        });
      } else {
        control = document.createElement("input");
        control.type = "number";
        control.min = id === "guzzlingPouchLevel" ? "-1" : "0";
        if (type === "pouch") control.max = "20";
        control.value = String(settings[id]);
        control.addEventListener("change", () =>
          procurement.setSetting(id, Number(control.value)),
        );
      }
      control.dataset.procurementSetting = id;
      control.dataset.procurementSettingType = type;
      row.append(control);
      section.append(row);
    }
    body.append(section);
  }
  syncProcurementSettings(body);
}

function formatShortcut(shortcut) {
  if (!shortcut?.code) return "";
  return [
    shortcut.ctrl && "Ctrl",
    shortcut.shift && "Shift",
    shortcut.alt && "Alt",
    shortcut.meta && "Meta",
    shortcut.display || shortcut.code,
  ]
    .filter(Boolean)
    .join("+");
}

function captureShortcut(button) {
  button.textContent = t("请按快捷键…", "Press shortcut…");
  const handler = (event) => {
    if (event.key === "Escape") {
      window.removeEventListener("keydown", handler, true);
      renderShell();
      return;
    }
    if (/^(Control|Shift|Alt|Meta|OS)/.test(event.code)) return;
    event.preventDefault();
    event.stopPropagation();
    const display =
      event.code === "Space"
        ? "Space"
        : event.code.startsWith("Arrow")
          ? event.code.slice(5)
          : event.key?.length === 1
            ? event.key.toUpperCase()
            : event.key || event.code;
    procurement.setSetting("nextItemShortcut", {
      code: event.code,
      display,
      ctrl: event.ctrlKey,
      shift: event.shiftKey,
      alt: event.altKey,
      meta: event.metaKey,
    });
    window.removeEventListener("keydown", handler, true);
  };
  window.addEventListener("keydown", handler, true);
}

function clampHandleY(value) {
  return Math.min(
    Math.max(8, Number(value) || 180),
    Math.max(8, window.innerHeight - 84),
  );
}

function createShell(scope) {
  shell = document.createElement("div");
  shell.id = HOST_ID;
  shadow = shell.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = shellStyles() + panelStyles + pickerStyles;
  shadow.innerHTML = `
    <button class="handle" aria-label="${t("购物车（可拖动）", "Shopping cart (drag to move)")}" aria-expanded="false">${CART_ICON}<span class="handle-badge"></span></button>
    <aside class="drawer" data-open="false" aria-label="${t("制作与采购", "Production and shopping")}">
      <div class="resize"></div>
      <header class="header">
        <div class="title">${t("制作与采购", "Production & Shopping")}</div><span class="head-count"></span>
        <button class="expand"></button>
        <button class="settings-toggle" aria-label="${t("设置", "Settings")}" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="18" r="2"/></svg></button>
        <button class="pin" aria-label="${t("固定展开购物车", "Keep shopping cart open")}" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M6 3h12M8 3v7l-4 5h16l-4-5V3M12 15v7"/></svg></button>
        <button class="close" aria-label="${t("收起", "Collapse")}">×</button>
      </header>
      <nav class="tabs"><button class="tab" data-tab="plans">${t("计划", "Plan")}</button><button class="tab" data-tab="cart">${t("购物车", "Cart")}</button><button class="tab" data-tab="train">${t("火车制作", "Train")}</button></nav>
      <main class="workspace">
        <section class="goal-pane"><div class="unified-goals"></div><div class="legacy-footer" hidden></div><div class="legacy-plans"></div></section>
        <section class="cart-pane">
          <div class="cart-toolbar"><span>${t("购物车", "Shopping cart")}</span><button class="add-manual" type="button">＋ ${t("添加物品", "Add item")}</button></div>
          <div class="manual-mount"></div>
          <div class="body"></div>
        </section>
        <section class="train-pane"></section>
        <section class="settings-pane" hidden></section>
      </main>
      <footer class="panel-footer"></footer>
    </aside>`;
  shadow.prepend(style);
  document.body.appendChild(shell);
  const handle = shadow.querySelector(".handle");
  const drawer = shadow.querySelector(".drawer");
  drawerOpen = Boolean(procurement.getSettings().pinDrawerEnabled);
  wideRequested = false;
  activeTab = "cart";
  marketVisible = false;
  picker = createItemPicker(shadow, { t, renderItemIcon });
  runtime.api.pickUnifiedItem = picker.open;
  runtime.api.openUnifiedPanel = openUnifiedPanel;
  shadow.querySelector(".add-manual").onclick = pickManualItem;
  shadow.querySelector(".expand").onclick = () => {
    wideRequested = !wideRequested;
    renderShell();
  };
  let previousTab = "cart";
  shadow.querySelector(".settings-toggle").onclick = () => {
    if (activeTab === "settings") activeTab = previousTab;
    else {
      previousTab = activeTab;
      activeTab = "settings";
    }
    renderShell();
  };
  shadow.querySelector(".pin").addEventListener("click", () => {
    const pinned = !procurement.getSettings().pinDrawerEnabled;
    if (pinned) drawerOpen = true;
    procurement.setSetting("pinDrawerEnabled", pinned);
  });
  const closeDrawer = () => {
    stopActiveHoldRepeat();
    drawerOpen = false;
    if (procurement.getSettings().pinDrawerEnabled) {
      procurement.setSetting("pinDrawerEnabled", false);
    }
    renderShell();
  };
  let dragStart = null;
  handle.addEventListener("pointerdown", (event) => {
    dragStart = { y: event.clientY, top: handle.getBoundingClientRect().top };
    handle.setPointerCapture?.(event.pointerId);
  });
  handle.addEventListener("pointermove", (event) => {
    if (!dragStart) return;
    const next = clampHandleY(dragStart.top + event.clientY - dragStart.y);
    handle.style.top = `${next}px`;
  });
  handle.addEventListener("pointerup", (event) => {
    if (!dragStart) return;
    const moved = Math.abs(event.clientY - dragStart.y) > 5;
    dragStart = null;
    procurement.setSetting("handleY", parseFloat(handle.style.top));
    if (!moved) {
      if (drawerOpen) closeDrawer();
      else openUnifiedPanel("cart", false);
    }
  });
  handle.addEventListener("click", (event) => {
    if (event.detail !== 0) return;
    if (drawerOpen) closeDrawer();
    else openUnifiedPanel("cart", false);
  });
  shadow.querySelector(".close").addEventListener("click", closeDrawer);
  for (const tab of shadow.querySelectorAll(".tab")) {
    tab.addEventListener("click", () => {
      stopActiveHoldRepeat();
      activeTab = tab.dataset.tab;
      renderShell();
    });
  }
  const resize = shadow.querySelector(".resize");
  let resizing = false;
  resize.addEventListener("pointerdown", (event) => {
    resizing = true;
    resize.setPointerCapture?.(event.pointerId);
  });
  resize.addEventListener("pointermove", (event) => {
    if (!resizing) return;
    drawer.style.setProperty(
      "--drawer-width",
      `${Math.min(560, Math.max(300, window.innerWidth - event.clientX))}px`,
    );
  });
  resize.addEventListener("pointerup", () => {
    if (!resizing) return;
    resizing = false;
    procurement.setSetting(
      "drawerWidth",
      parseFloat(drawer.style.getPropertyValue("--drawer-width")),
    );
  });
  scope.event(window, "resize", renderShell);
  scope.event(document, "mwitools:game-sprite-change", () => {
    renderShell();
    picker?.refresh?.();
    updateMarketUi();
  });
  scope.event(document, "keydown", (event) => {
    if (event.key === "Escape" && shadow?.querySelector(".item-picker")?.open) {
      event.preventDefault();
      picker.close();
      return;
    }
    if (event.key === "Escape" && drawerOpen) {
      closeDrawer();
    }
  });
  scope.event(document, "pointerdown", (event) => {
    if (
      !drawerOpen ||
      procurement.getSettings().pinDrawerEnabled ||
      event.composedPath().includes(shell)
    )
      return;
    stopActiveHoldRepeat();
    drawerOpen = false;
    renderShell();
  });
  scope.add(() => {
    abandonCartDrag();
    picker?.close();
    picker = null;
    runtime.api.openUnifiedPanel = null;
    runtime.api.pickUnifiedItem = null;
    shell?.remove();
    shell = null;
    shadow = null;
  });
  renderShell();
}

function resolveActionPanel() {
  const shared = runtime.api.resolveActiveProductionPanelContext?.();
  if (
    shared?.panel &&
    shared?.input &&
    shared?.actionHrid &&
    !isCombatActionPanel(shared.panel)
  ) {
    return {
      panel: shared.panel,
      input: shared.input,
      actionHrid: shared.actionHrid,
      actionFunction: resolveActionFunction(shared.panel, shared.actionHrid),
      count: shared.count,
    };
  }
  const inputs = [
    ...document.querySelectorAll(
      'div[class*="SkillActionDetail_maxActionCountInput"] input',
    ),
  ]
    .filter((input) => !isHiddenActionElement(input))
    .sort(
      (left, right) =>
        Number(Boolean(right.closest('[class*="Modal_modalContainer"]'))) -
        Number(Boolean(left.closest('[class*="Modal_modalContainer"]'))),
    );
  for (const input of inputs) {
    const panel =
      input.closest('div[class*="SkillActionDetail_skillActionDetail"]') ??
      input.closest('div[class*="SkillActionDetail_regularComponent"]') ??
      input.parentElement;
    if (!panel || isHiddenActionElement(panel) || isCombatActionPanel(panel)) {
      continue;
    }
    const fiberContext = resolveActionFiberContext(panel);
    const actionHrid =
      fiberContext?.actionHrid ??
      runtime.api.resolveProductionAction?.(panel) ??
      (panel.closest?.(
        '[class*="EnhancingPanel"], [class*="EnhancementPanel"], [class*="EnhancePanel"]',
      )
        ? "/actions/enhancing/enhance"
        : null);
    const parsedCount = runtime.api.parseCompactNumber?.(input.value);
    if (!actionHrid) continue;
    const actionFunction = resolveActionFunction(
      panel,
      actionHrid,
      fiberContext?.actionFunction,
    );
    if (!isProcurementProductionAction(actionHrid, actionFunction)) continue;
    return {
      panel,
      input,
      actionHrid,
      actionFunction,
      count:
        Number.isFinite(parsedCount) && parsedCount > 0
          ? Math.ceil(parsedCount)
          : null,
    };
  }
  return null;
}

function isCombatActionPanel(panel) {
  return Boolean(
    panel?.querySelector?.('[class*="SkillActionDetail_combatMonsters"]'),
  );
}

function isProcurementProductionAction(actionHrid, actionFunction) {
  const normalizedFunction = String(actionFunction ?? "");
  if (normalizedFunction.includes("enhancing")) return true;
  if (normalizedFunction.includes("combat")) return false;
  const detail = runtime.state.initData_actionDetailMap?.[actionHrid];
  if (!detail || String(detail.type ?? "").includes("combat")) return false;
  return Boolean(runtime.api.getExpectedOutputs?.(detail)?.length);
}

function isHiddenActionElement(element) {
  for (let node = element; node?.nodeType === 1; node = node.parentElement) {
    const className = String(node.className ?? "");
    if (
      node.hidden ||
      node.getAttribute?.("aria-hidden") === "true" ||
      node.style?.display === "none" ||
      node.style?.visibility === "hidden" ||
      (/MainPanel_/.test(className) && /hidden/i.test(className))
    ) {
      return true;
    }
  }
  return false;
}

function resolveActionFiberContext(panel) {
  let fiber = findReactFiber(panel);
  for (let depth = 0; fiber && depth < 10; depth += 1) {
    const actionDetail = fiber.memoizedProps?.actionDetail;
    if (actionDetail?.hrid) {
      return {
        actionHrid: actionDetail.hrid,
        actionFunction: actionDetail.function ?? "",
      };
    }
    fiber = fiber.return;
  }
  return null;
}

function resolveActionFunction(panel, actionHrid, fiberFunction = "") {
  if (fiberFunction) return fiberFunction;
  if (
    panel.closest?.(
      '[class*="EnhancingPanel"], [class*="EnhancementPanel"], [class*="EnhancePanel"]',
    ) ||
    String(actionHrid).includes("/enhancing/")
  ) {
    return "/action_functions/enhancing";
  }
  if (String(actionHrid).includes("/alchemy/")) {
    return "/action_functions/alchemy";
  }
  return "/action_functions/production";
}

function parseRequirementNumber(text) {
  const tokens = String(text ?? "").match(
    /(?:\d(?:[\d.,\s\u00a0\u202f]*\d)?|\.\d+)\s*[kmbt]?/gi,
  );
  if (!tokens?.length) return null;
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const value = parseCompactNumber(tokens[index]);
    if (Number.isFinite(value) && value >= 0) return value;
  }
  return null;
}

function itemHridFromRequirement(element) {
  const use = element?.querySelector("svg use");
  const href =
    use?.getAttribute("href") ?? use?.getAttribute("xlink:href") ?? "";
  const fragment = href.includes("#") ? href.split("#").at(-1) : href;
  return procurement.normalizeItemHrid(fragment);
}

function calculateEnhancingRequirements(context) {
  const requirementsRoot = context.panel.querySelector(
    '[class*="SkillActionDetail_itemRequirements"]',
  );
  if (!requirementsRoot) return null;
  const itemElements = [
    ...requirementsRoot.querySelectorAll(
      ':scope > [class*="Item_itemContainer"]',
    ),
  ];
  const inputElements = [
    ...requirementsRoot.querySelectorAll(
      ':scope > [class*="SkillActionDetail_inputCount"]',
    ),
  ];
  if (!itemElements.length || inputElements.length !== itemElements.length) {
    return null;
  }
  const materials = itemElements.map((element, index) => {
    const itemHrid = itemHridFromRequirement(element);
    const perAction = parseRequirementNumber(inputElements[index].textContent);
    if (!itemHrid || perAction === null || perAction <= 0) return null;
    const enhancementLevel = 0;
    const suggested = Math.ceil(perAction * context.count - 1e-9);
    const owned = procurement.getInventoryCount(itemHrid, enhancementLevel);
    const lockedDetails = procurement.getLockedDetails(
      itemHrid,
      enhancementLevel,
    );
    const effectiveOwned = Math.max(0, owned - lockedDetails.total);
    const cartQuantity = procurement.getRequirementCartCount(
      itemHrid,
      enhancementLevel,
    );
    return {
      itemHrid,
      enhancementLevel,
      name: procurement.resolveItemName(itemHrid),
      perAction,
      suggested,
      owned,
      locked: lockedDetails.total,
      lockedByPlans: lockedDetails.byPlan,
      effectiveOwned,
      cartQuantity,
      shortage: Math.max(0, suggested - effectiveOwned),
      addableShortage: Math.max(0, suggested - effectiveOwned - cartQuantity),
      purchasable: itemHrid !== "/items/coin",
    };
  });
  if (materials.some((material) => !material)) return null;
  return {
    status: "complete",
    actionHrid: context.actionHrid,
    count: context.count,
    materials,
  };
}

function appendSunnyEnhancingCompatibility(root) {
  root.classList.add("mwi-mm-summary-panel");
  const input = document.createElement("input");
  input.className = "mwi-mm-manual-input";
  input.type = "number";
  input.inputMode = "numeric";
  input.hidden = true;
  input.setAttribute("aria-hidden", "true");
  const add = document.createElement("button");
  add.type = "button";
  add.dataset.act = "add";
  add.hidden = true;
  add.setAttribute("aria-hidden", "true");
  add.addEventListener("click", () => {
    if (!root.isConnected || document.getElementById(PRODUCTION_ID) !== root) {
      return;
    }
    const count = parseCompactNumber(input.value);
    const context = resolveActionPanel();
    if (
      !Number.isFinite(count) ||
      count <= 0 ||
      context?.actionFunction !== "/action_functions/enhancing"
    ) {
      return;
    }
    const requirements = calculateEnhancingRequirements({
      ...context,
      count: Math.ceil(count),
    });
    const result = procurement.addRequirementsToCart(
      requirements?.materials ?? [],
      "enhancing",
    );
    showToast(
      result.added
        ? t(
            `已加入 ${result.added} 种材料`,
            `Added ${result.added} ${materialNoun(result.added)}`,
          )
        : t("没有新的缺料", "No new shortages"),
    );
  });
  root.append(input, add);
}

function findMaterialHost(panel, itemHrid) {
  const normalizedItemHrid = procurement.normalizeItemHrid(itemHrid);
  for (const node of panel.querySelectorAll('[class*="Item_itemContainer"]')) {
    const href =
      node.querySelector("svg use")?.getAttribute("href") ??
      node.querySelector("svg use")?.getAttribute("xlink:href") ??
      "";
    if (itemHridFromSpriteHref(href) === normalizedItemHrid) return node;
  }
  return null;
}

function findUpgradeItemBadgeMount(panel) {
  const emptyCopy =
    /^(?:没有选择升级物品|未选择升级物品|no (?:upgrade )?item selected)$/i;
  const emptyState = [...panel.querySelectorAll("span,div,p")].find(
    (element) =>
      element.childElementCount === 0 &&
      emptyCopy.test(String(element.textContent ?? "").trim()),
  );
  if (emptyState) return { host: emptyState, mode: "after" };

  const upgradeRow = panel.querySelector(
    '[class*="SkillActionDetail_upgradeItem"],[class*="SkillActionDetail_UpgradeItem"]',
  );
  return upgradeRow ? { host: upgradeRow, mode: "append" } : null;
}

function itemHridFromSpriteHref(href) {
  const source = String(href ?? "");
  const hashIndex = source.lastIndexOf("#");
  if (hashIndex < 0) return "";
  let fragment = source.slice(hashIndex + 1).split(/[?&]/, 1)[0];
  try {
    fragment = decodeURIComponent(fragment);
  } catch {
    // Keep the original fragment when a third-party sprite URL is malformed.
  }
  return procurement.normalizeItemHrid(fragment);
}

function markRequirementCell(element, row, column) {
  if (!element) return;
  element.classList.add("mwi-procurement-requirement-cell");
  element.style.setProperty("--mwi-procurement-row", String(row));
  element.dataset.mwitoolsProcurementColumn = column;
}

function layoutMaterialBadge(panel, host, badge) {
  const root =
    host.closest('[class*="SkillActionDetail_itemRequirements"]') ??
    host.parentElement;
  if (!root) return;
  const items = [
    ...root.querySelectorAll(':scope > [class*="Item_itemContainer"]'),
  ];
  const rowIndex = items.indexOf(host);
  if (rowIndex < 0) return;
  const row = rowIndex + 1;
  const owned = [
    ...root.querySelectorAll(
      ':scope > [class*="SkillActionDetail_inventoryCount"]',
    ),
  ];
  const required = [
    ...root.querySelectorAll(
      ':scope > [class*="SkillActionDetail_inputCount"]',
    ),
  ];
  root.classList.add("mwi-procurement-requirement-grid");
  markRequirementCell(owned[rowIndex], row, "owned");
  markRequirementCell(required[rowIndex], row, "required");
  markRequirementCell(host, row, "item");
  markRequirementCell(badge, row, "badge");
  panel.classList.add("mwi-procurement-panel");
}

function removeInventoryRefreshButtons(keepHost = null) {
  for (const button of document.querySelectorAll(`#${PRODUCTION_REFRESH_ID}`)) {
    if (keepHost && button.parentElement === keepHost) continue;
    const host = button.parentElement;
    button.remove();
    host?.classList.remove("mwi-procurement-refresh-host");
    host?.classList.remove("mwi-procurement-refresh-position-anchor");
  }
  for (const host of document.querySelectorAll(
    ".mwi-procurement-refresh-host",
  )) {
    if (host !== keepHost && !host.querySelector(`#${PRODUCTION_REFRESH_ID}`)) {
      host.classList.remove("mwi-procurement-refresh-host");
      host.classList.remove("mwi-procurement-refresh-position-anchor");
    }
  }
}

function resolveInventoryRefreshHost(panel) {
  if (!panel) return null;
  const modal = panel.closest?.(
    '[class*="Modal_modal__"]:not([class*="Modal_modalContainer"])',
  );
  if (modal) return { host: modal, sourcePanel: panel };
  const existingHost = document.getElementById(
    PRODUCTION_REFRESH_ID,
  )?.parentElement;
  if (
    existingHost?.isConnected &&
    !isHiddenActionElement(existingHost) &&
    existingHost.matches?.(
      '[class*="Modal_modal__"]:not([class*="Modal_modalContainer"])',
    )
  ) {
    const sourcePanel = existingHost.querySelector(
      'div[class*="SkillActionDetail_regularComponent"],div[class*="SkillActionDetail_skillActionDetail"]',
    );
    return { host: existingHost, sourcePanel: sourcePanel ?? panel };
  }
  const modalContainer = panel.closest?.('[class*="Modal_modalContainer"]');
  const nestedModal = modalContainer?.querySelector?.(
    ':scope > [class*="Modal_modal__"]:not([class*="Modal_modalContainer"])',
  );
  if (nestedModal) return { host: nestedModal, sourcePanel: panel };
  const modalPanel = [
    ...document.querySelectorAll(
      '[class*="Modal_modalContainer"] div[class*="SkillActionDetail_regularComponent"],[class*="Modal_modalContainer"] div[class*="SkillActionDetail_skillActionDetail"]',
    ),
  ].find((candidate) => !isHiddenActionElement(candidate));
  const activeModal = modalPanel?.closest?.(
    '[class*="Modal_modal__"]:not([class*="Modal_modalContainer"])',
  );
  return activeModal ? { host: activeModal, sourcePanel: modalPanel } : null;
}

function refreshInventorySnapshot(sourcePanel, { silent = false } = {}) {
  const liveItems = resolveLiveCharacterItems(sourcePanel);
  if (liveItems === null) {
    if (!silent) {
      showToast(
        t(
          "暂时无法读取游戏当前仓库，请稍后再试",
          "Could not read the current game inventory; try again shortly",
        ),
      );
    }
    return null;
  }
  runtime.state.initData_characterItems = liveItems.map((item) => ({
    ...item,
  }));
  const result = procurement.replaceInventorySnapshot(liveItems);
  lastProductionSignature = "";
  renderShell();
  runtime.api.renderProductionPanel?.();
  renderProductionProcurement();
  if (!silent) {
    showToast(
      runtime.config.isZH
        ? `仓库已更新：${result.changedItemCount} 种库存变化；购物车 ${result.cartItemCount} 项、项目 ${result.projectCount} 个已按最新库存重算`
        : `Inventory updated: ${result.changedItemCount} item changes; ${result.cartItemCount} cart items and ${result.projectCount} projects recalculated`,
    );
  }
  return result;
}

function ensureInventoryRefreshButton(panel) {
  const resolved = resolveInventoryRefreshHost(panel);
  if (!resolved) {
    removeInventoryRefreshButtons();
    return null;
  }
  const { host, sourcePanel } = resolved;
  removeInventoryRefreshButtons(host);
  const computedPosition =
    document.defaultView?.getComputedStyle?.(host)?.position ?? "";
  const needsPositionAnchor =
    host.classList.contains("mwi-procurement-refresh-position-anchor") ||
    !computedPosition ||
    computedPosition === "static";
  host.classList.add("mwi-procurement-refresh-host");
  host.classList.toggle(
    "mwi-procurement-refresh-position-anchor",
    needsPositionAnchor,
  );
  let button = host.querySelector(`#${PRODUCTION_REFRESH_ID}`);
  if (button) {
    return button;
  }
  button = document.createElement("button");
  button.id = PRODUCTION_REFRESH_ID;
  button.type = "button";
  button.textContent = t("↻ 仓库", "↻ Stock");
  button.title = t(
    "从游戏当前状态更新仓库，并重新计算购物车、项目占用和生产余缺",
    "Update inventory from the current game state and recalculate the shopping cart, project reservations, and production shortages",
  );
  button.setAttribute("aria-label", t("更新仓库", "Refresh inventory"));
  for (const eventName of ["pointerdown", "mousedown"]) {
    button.addEventListener(eventName, (event) => event.stopPropagation());
  }
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (button.disabled) return;
    button.disabled = true;
    refreshInventorySnapshot(sourcePanel);
    if (button.isConnected) button.disabled = false;
  });
  host.append(button);
  return button;
}

function clearProductionUi() {
  document.getElementById(PRODUCTION_ID)?.remove();
  document
    .querySelectorAll(".mwi-procurement-badge")
    .forEach((node) => node.remove());
  document
    .querySelectorAll(".mwi-procurement-requirement-grid")
    .forEach((node) =>
      node.classList.remove("mwi-procurement-requirement-grid"),
    );
  document
    .querySelectorAll(".mwi-procurement-requirement-cell")
    .forEach((node) => {
      node.classList.remove("mwi-procurement-requirement-cell");
      node.style.removeProperty("--mwi-procurement-row");
      delete node.dataset.mwitoolsProcurementColumn;
    });
  document
    .querySelectorAll(".mwi-procurement-panel")
    .forEach((node) => node.classList.remove("mwi-procurement-panel"));
  lastProductionSignature = "";
}

function renderProductionProcurement() {
  // A house dialog may open over an action panel that is still mounted.
  const houseModal = findActiveHouseModal();
  if (houseModal) {
    removeInventoryRefreshButtons();
    renderHouseProcurement(houseModal);
    return;
  }
  const context = resolveActionPanel();
  if (!context) {
    removeInventoryRefreshButtons();
    clearProductionUi();
    return;
  }
  if (!procurement.ready) {
    clearProductionUi();
    ensureInventoryRefreshButton(context.panel);
    return;
  }
  if (context.count === null) {
    const signature = JSON.stringify(["waiting", runtime.config.isZH]);
    if (
      signature === lastProductionSignature &&
      context.panel.querySelector(`#${PRODUCTION_ID}`)
    ) {
      ensureInventoryRefreshButton(context.panel);
      return;
    }
    clearProductionUi();
    lastProductionSignature = signature;
    const root = document.createElement("section");
    root.id = PRODUCTION_ID;
    root.dataset.mwitoolsProductionExtension = "true";
    root.dataset.state = "waiting";
    const summary = document.createElement("div");
    summary.className = "mwi-procurement-summary-line";
    const state = document.createElement("span");
    state.className = "mwi-procurement-summary-state";
    state.textContent = t("请选择生产数量", "Enter a production quantity");
    summary.append(state);
    root.append(summary);
    if (runtime.api.mountProductionModule) {
      runtime.api.mountProductionModule(context.panel, root, "shortage");
    } else {
      const anchor =
        context.panel.querySelector(
          'div[class*="SkillActionDetail_actionContainer"]',
        ) ?? context.input.parentElement;
      anchor.insertAdjacentElement("afterend", root);
    }
    ensureInventoryRefreshButton(context.panel);
    return;
  }
  const settings = procurement.getSettings();
  const isEnhancing = context.actionFunction === "/action_functions/enhancing";
  const productionOptions = { productionPreview: true };
  const direct = isEnhancing
    ? calculateEnhancingRequirements(context)
    : procurement.calculateRequirements(
        context.actionHrid,
        context.count,
        productionOptions,
      );
  if (!direct?.materials?.length) {
    clearProductionUi();
    ensureInventoryRefreshButton(context.panel);
    return;
  }
  const chain =
    !isEnhancing &&
    settings.upgradeChainEnabled &&
    direct.detail?.upgradeItemHrid
      ? procurement.calculateUpgradeChain(
          context.actionHrid,
          context.count,
          productionOptions,
        )
      : null;
  const materials = chain?.leaves?.length ? chain.leaves : direct.materials;
  const signature = JSON.stringify([
    isEnhancing ? "enhancing" : "production",
    runtime.config.isZH,
    context.actionHrid,
    context.count,
    settings.badgesEnabled,
    settings.upgradeChainEnabled,
    // Predecessor stock can change while the chain's base materials stay the same.
    chain?.stages ?? materials,
  ]);
  if (
    signature === lastProductionSignature &&
    document.getElementById(PRODUCTION_ID)
  ) {
    ensureInventoryRefreshButton(context.panel);
    return;
  }
  clearProductionUi();
  lastProductionSignature = signature;
  const upgradeItemHrid = procurement.normalizeItemHrid(
    direct.detail?.upgradeItemHrid,
  );
  if (settings.badgesEnabled) {
    for (const material of direct.materials) {
      const itemHrid = procurement.normalizeItemHrid(material.itemHrid);
      const isUpgradeItem = Boolean(
        upgradeItemHrid && itemHrid === upgradeItemHrid,
      );
      const upgradeMount = isUpgradeItem
        ? findUpgradeItemBadgeMount(context.panel)
        : null;
      const host = upgradeMount
        ? null
        : findMaterialHost(context.panel, material.itemHrid);
      if (!host && !upgradeMount) continue;
      const badge = document.createElement("span");
      badge.className = "mwi-procurement-badge";
      if (isUpgradeItem) badge.classList.add("mwi-procurement-upgrade-badge");
      badge.dataset.state = material.shortage ? "missing" : "ready";
      badge.textContent = material.shortage
        ? `${t("缺", "Need")} ${formatNumber(material.shortage)}`
        : `${t("余", "Spare")} ${formatNumber(material.effectiveOwned - material.suggested)}`;
      const locks = material.lockedByPlans
        .map((entry) => `${entry.name}: ${exactNumber(entry.quantity)}`)
        .join("\n");
      badge.title = `${t("建议准备", "Suggested")}: ${exactNumber(material.suggested)}\n${t("当前拥有", "Owned")}: ${exactNumber(material.owned)}${material.locked ? `\n${t("计划锁定", "Locked")}: ${exactNumber(material.locked)}\n${locks}` : ""}`;
      if (upgradeMount?.mode === "append") upgradeMount.host.append(badge);
      else
        (upgradeMount?.host ?? host).insertAdjacentElement("afterend", badge);
      if (host?.closest('[class*="SkillActionDetail_itemRequirements"]')) {
        layoutMaterialBadge(context.panel, host, badge);
      }
    }
  }
  const root = document.createElement("section");
  root.id = PRODUCTION_ID;
  root.dataset.mwitoolsProductionExtension = "true";
  const hasSelectableChain = (chain?.stages?.length ?? 0) > 1;
  const createGoal =
    !isEnhancing &&
    settings.createPlansByDefault &&
    Boolean(
      runtime.api.planning?.addCraftGoal &&
      runtime.api.getExpectedOutputs?.(direct.detail)?.length,
    );
  let stageInputs = [];
  const summary = document.createElement("div");
  summary.className = "mwi-procurement-summary-line";
  const summaryState = document.createElement("span");
  summaryState.className = "mwi-procurement-summary-state";
  let chainModeInput = null;
  if (hasSelectableChain) {
    const chainMode = document.createElement("label");
    chainMode.className = "mwi-procurement-chain-mode";
    chainModeInput = document.createElement("input");
    chainModeInput.type = "checkbox";
    chainModeInput.setAttribute("role", "switch");
    chainModeInput.setAttribute("aria-label", t("所选链条", "Selected chain"));
    const chainModeLabel = document.createElement("span");
    chainModeLabel.textContent = t("所选链条", "Selected chain");
    chainMode.append(chainModeInput, chainModeLabel);
    summary.append(summaryState, chainMode);
  } else {
    summary.append(summaryState);
  }
  const add = document.createElement("button");
  add.className = "mwi-procurement-inline-button";
  add.type = "button";
  const selectedMaterials = () => {
    if (!hasSelectableChain || !chainModeInput?.checked) {
      return materials;
    }
    return procurement.selectUpgradeChainMaterials(
      chain,
      stageInputs
        .filter((input) => input.checked)
        .map((input) => input.dataset.action),
    );
  };
  const updateSummary = () => {
    const scopedMaterials = selectedMaterials();
    const missing = scopedMaterials.filter(
      (material) => material.purchasable && material.shortage > 0,
    );
    const addable = scopedMaterials.filter(
      (material) => material.purchasable && material.addableShortage > 0,
    );
    summaryState.innerHTML = missing.length
      ? `${t("缺少", "Missing")} <strong>${missing.length}</strong> ${materialNoun(missing.length)} · ${t("建议准备已包含安全余量", "Suggested amounts include a safety margin")}`
      : t("材料充足", "Materials ready");
    root.hidden = Boolean(
      !missing.length && runtime.settings.get("hideReadyProductionShortage"),
    );
    if (createGoal) {
      add.disabled = Boolean(
        chainModeInput?.checked && !stageInputs.some((input) => input.checked),
      );
      add.textContent = t("加入计划", "Add to plan");
    } else {
      add.disabled = !addable.length;
      add.textContent = addable.length
        ? t("加入购物清单", "Add to shopping list")
        : t("已在清单中", "Already listed");
    }
  };
  chainModeInput?.addEventListener("change", updateSummary);
  add.addEventListener("click", () => {
    const scopedMaterials = selectedMaterials();
    if (createGoal) {
      const first = chainModeInput?.checked
        ? stageInputs.findIndex((input) => input.checked)
        : 0;
      if (first < 0) return;
      const stage = chain?.stages?.[first];
      const goal = runtime.api.planning.addCraftGoal(
        stage?.actionHrid ?? context.actionHrid,
        stage?.count ?? context.count,
      );
      if (!goal) {
        showToast(
          t("暂时无法建立制作目标", "Could not create a production goal"),
        );
        return;
      }
      if (chainModeInput?.checked) {
        for (const input of stageInputs.slice(first + 1)) {
          const detail =
            runtime.state.initData_actionDetailMap?.[input.dataset.action];
          const id = runtime.api.getExpectedOutputs?.(detail)?.[0]?.itemHrid;
          if (id)
            runtime.api.planning.setNodePolicy(
              goal.id,
              id,
              input.checked ? "train" : "buy",
            );
        }
      }
      openUnifiedPanel("plans", true);
      return;
    }
    const result = procurement.addRequirementsToCart(
      scopedMaterials,
      isEnhancing ? "enhancing" : "production",
    );
    showToast(
      result.added
        ? t(
            `已加入 ${result.added} 种材料`,
            `Added ${result.added} ${materialNoun(result.added)}`,
          )
        : t("没有新的缺料", "No new shortages"),
    );
  });
  summary.append(add);
  root.append(summary);
  if (isEnhancing) appendSunnyEnhancingCompatibility(root);
  if (hasSelectableChain) {
    const details = document.createElement("details");
    details.className = "mwi-procurement-chain";
    const heading = document.createElement("summary");
    heading.textContent = `${t("升级链", "Upgrade chain")} · ${chain.stages.length} ${t("阶段", "stages")}${chain.cycle ? ` · ${t("检测到循环", "cycle detected")}` : ""}${chain.truncated ? ` · ${t("已达到 25 层", "25-level limit")}` : ""}`;
    const list = document.createElement("div");
    list.className = "mwi-procurement-chain-list";
    for (const stage of chain.stages) {
      const row = document.createElement("label");
      row.className = "mwi-procurement-chain-stage";
      row.innerHTML = `<input type="checkbox" checked data-action="${escapeHtml(stage.actionHrid)}"><span>${escapeHtml(stage.name)}</span><span>×${formatNumber(stage.count)}</span>`;
      list.append(row);
    }
    const presets = document.createElement("div");
    presets.className = "mwi-procurement-chain-presets";
    const allButton = document.createElement("button");
    allButton.type = "button";
    allButton.className = "mwi-procurement-chain-preset";
    allButton.textContent = t("全链条", "Full chain");
    stageInputs = [...list.querySelectorAll("input[type=checkbox]")];
    const updatePresetState = () => {
      const checked = stageInputs.map((input) => input.checked);
      allButton.setAttribute("aria-pressed", String(checked.every(Boolean)));
      updateSummary();
    };
    allButton.addEventListener("click", () => {
      stageInputs.forEach((input) => {
        input.checked = true;
      });
      updatePresetState();
    });
    stageInputs.forEach((input) =>
      input.addEventListener("change", updatePresetState),
    );
    presets.append(allButton);
    updatePresetState();
    details.append(heading, presets, list);
    root.append(details);
  }
  updateSummary();
  const enhancingInfo = isEnhancing
    ? context.panel.querySelector('[class*="SkillActionDetail_info"]')
    : null;
  if (enhancingInfo) enhancingInfo.append(root);
  else {
    if (runtime.api.mountProductionModule) {
      runtime.api.mountProductionModule(context.panel, root, "shortage");
    } else {
      const anchor =
        context.panel.querySelector(
          '[class*="SkillActionDetail_actionContainer"]',
        ) ?? context.input.parentElement;
      anchor.insertAdjacentElement("afterend", root);
    }
  }
  ensureInventoryRefreshButton(context.panel);
}

function findReactFiber(element) {
  if (!element) return null;
  const key = Object.getOwnPropertyNames(element).find(
    (candidate) =>
      candidate.startsWith("__reactFiber") ||
      candidate.startsWith("__reactInternalInstance"),
  );
  return key ? element[key] : null;
}

function liveItemsFromStateHost(host) {
  const state = host?.state;
  if (!state || state.characterItemMap == null) return null;
  const characterId =
    state.character?.id ??
    state.character?.characterID ??
    state.currentCharacter?.id ??
    state.characterId ??
    state.characterID ??
    null;
  if (
    characterId != null &&
    procurement.activeCharacterId != null &&
    String(characterId) !== String(procurement.activeCharacterId)
  ) {
    return null;
  }
  const source = state.characterItemMap;
  let values;
  if (Array.isArray(source)) values = source;
  else if (typeof source?.values === "function") values = [...source.values()];
  else values = Object.values(source ?? {});
  return values
    .filter((item) => item?.itemHrid && Number(item.count) > 0)
    .map((item) => ({ ...item }));
}

function resolveLiveCharacterItems(panel) {
  let fiber = findReactFiber(panel);
  let depth = 0;
  while (fiber && depth < 250) {
    const items = liveItemsFromStateHost(fiber.stateNode);
    if (items !== null) return items;
    fiber = fiber.return;
    depth += 1;
  }

  const root = document.getElementById("root");
  const fibers = [];
  const pushFiber = (value) => {
    const candidate = value?.current ?? value;
    if (candidate && typeof candidate === "object") fibers.push(candidate);
  };
  pushFiber(root?._reactRootContainer?.current);
  pushFiber(root?._reactRootContainer?._internalRoot?.current);
  for (const element of [root, document.body]) {
    for (const key of Object.getOwnPropertyNames(element ?? {})) {
      if (
        key.startsWith("__reactContainer") ||
        key.startsWith("__reactFiber") ||
        key.startsWith("__reactInternalInstance")
      ) {
        pushFiber(element[key]);
      }
    }
  }
  const seen = new Set();
  while (fibers.length && seen.size < 50_000) {
    const candidate = fibers.pop();
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    const items = liveItemsFromStateHost(candidate.stateNode);
    if (items !== null) return items;
    if (candidate.child) fibers.push(candidate.child);
    if (candidate.sibling) fibers.push(candidate.sibling);
  }
  return null;
}

function findObjectWithItemRequirements(value, depth = 0, seen = new Set()) {
  if (!value || typeof value !== "object" || depth > 5 || seen.has(value)) {
    return null;
  }
  seen.add(value);
  for (const candidate of Object.values(value)) {
    if (
      Array.isArray(candidate) &&
      candidate.some((entry) => entry?.itemHrid && Number(entry?.count) > 0)
    ) {
      return candidate;
    }
  }
  for (const candidate of Object.values(value)) {
    const found = findObjectWithItemRequirements(candidate, depth + 1, seen);
    if (found) return found;
  }
  return null;
}

function findActiveHouseModal() {
  return [
    ...document.querySelectorAll('[class*="HousePanel_modalContent"]'),
  ].find(
    (candidate) =>
      candidate.getClientRects().length &&
      candidate.querySelector('[class*="HousePanel_itemRequirements"]'),
  );
}

function parseHouseCount(value) {
  const normalized = String(value ?? "").trim();
  const compact = parseRequirementNumber(normalized);
  if (Number.isFinite(compact) && compact >= 0) return compact;
  const match = normalized.match(/-?\d+(?:\.\d+)?/);
  const number = Number(match?.[0]);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function extractHouseRequirementsFromDom(modal) {
  const requirementsRoot = modal.querySelector(
    '[class*="HousePanel_itemRequirements"]',
  );
  if (!requirementsRoot) return null;
  // Old dialogs list item icons directly. In the new cost grid each row
  // contains owned quantity, required quantity and the icon, in that order.
  const itemElements = requirementsRoot.querySelectorAll(
    ':scope > [class*="Item_itemContainer"], [class*="HousePanel_itemRequirementCell"] [class*="Item_itemContainer"]',
  );
  const inputElements = requirementsRoot.querySelectorAll(
    '[class*="HousePanel_inputCount"]',
  );
  if (!itemElements.length || inputElements.length !== itemElements.length) {
    return null;
  }
  const requirements = Array.from(itemElements, (element, index) => ({
    itemHrid: itemHridFromRequirement(element),
    enhancementLevel: 0,
    count: parseHouseCount(inputElements[index]?.textContent),
  }));
  return requirements.every(
    (requirement) => requirement.itemHrid && requirement.count > 0,
  )
    ? requirements
    : null;
}

function extractHouseRequirementsFromFiber(modal) {
  let fiber = findReactFiber(modal);
  let requirements = null;
  for (let depth = 0; fiber && depth < 12 && !requirements; depth += 1) {
    requirements = findObjectWithItemRequirements({
      props: fiber.memoizedProps,
      state: fiber.memoizedState,
    });
    fiber = fiber.return;
  }
  return requirements?.length &&
    requirements.every(
      (requirement) =>
        procurement.normalizeItemHrid(requirement?.itemHrid) &&
        Number(requirement?.count) > 0,
    )
    ? requirements
    : null;
}

function resolveHouseTarget(modal, requirements) {
  const rooms = runtime.state.initData_houseRoomDetailMap;
  if (!rooms) return null;
  const owned = runtime.state.initData_characterHouseRoomMap ?? {};
  const levelFor = (id) =>
    Number(
      owned[id]?.level ??
        Object.values(owned).find((room) => room.houseRoomHrid === id)?.level ??
        0,
    ) + 1;
  // Match the actual next upgrade cost, not just the shared icon or material.
  const candidates = Object.keys(rooms).filter((id) => {
    const costs = rooms[id]?.upgradeCostsMap?.[levelFor(id)];
    if (!costs) return false;
    const entries = Object.values(costs);
    return (
      entries.length === requirements.length &&
      requirements.every((input) =>
        entries.some(
          (cost) =>
            cost.itemHrid === input.itemHrid &&
            Number(cost.count) === Number(input.count),
        ),
      )
    );
  });
  let targetHrid = candidates.length === 1 ? candidates[0] : null;
  if (!targetHrid) {
    let fiber = findReactFiber(modal);
    for (
      let depth = 0;
      fiber && depth < 12 && !targetHrid;
      depth++, fiber = fiber.return
    ) {
      const props = fiber.memoizedProps;
      const id =
        props?.houseRoomHrid ??
        props?.houseRoomDetail?.hrid ??
        fiber.memoizedState?.houseRoomHrid;
      if (candidates.includes(id)) targetHrid = id;
    }
  }
  return targetHrid
    ? { kind: "house", targetHrid, target: levelFor(targetHrid) }
    : null;
}

function renderHouseProcurement(modal = findActiveHouseModal()) {
  if (!modal) return;
  const requirements =
    extractHouseRequirementsFromDom(modal) ??
    extractHouseRequirementsFromFiber(modal);
  if (!requirements?.length) {
    modal.querySelector(`#${PRODUCTION_ID}`)?.remove();
    lastProductionSignature = "";
    return;
  }
  const materials = requirements.map((input) => {
    const owned = procurement.getEffectiveInventory(
      input.itemHrid,
      input.enhancementLevel,
    );
    const suggested = Math.ceil(Number(input.count) || 0);
    const cartQuantity = procurement.getRequirementCartCount(
      input.itemHrid,
      input.enhancementLevel,
    );
    return {
      itemHrid: procurement.normalizeItemHrid(input.itemHrid),
      enhancementLevel: Number(input.enhancementLevel) || 0,
      name: procurement.resolveItemName(input.itemHrid),
      suggested,
      owned,
      shortage: Math.max(0, suggested - owned),
      addableShortage: Math.max(0, suggested - owned - cartQuantity),
      purchasable:
        procurement.normalizeItemHrid(input.itemHrid) !== "/items/coin",
    };
  });
  const houseGoal = resolveHouseTarget(modal, requirements);
  const existingGoal =
    houseGoal &&
    runtime.api.planning
      ?.getGoals()
      .find(
        (goal) =>
          goal.kind === "house" && goal.targetHrid === houseGoal.targetHrid,
      );
  const signature = JSON.stringify([
    "housing",
    houseGoal,
    existingGoal?.enabled,
    existingGoal?.target,
    runtime.config.isZH,
    materials.map((material) => [
      material.itemHrid,
      material.suggested,
      material.owned,
      material.shortage,
      material.addableShortage,
    ]),
  ]);
  if (
    signature === lastProductionSignature &&
    modal.querySelector(`#${PRODUCTION_ID}`)
  ) {
    return;
  }
  document.getElementById(PRODUCTION_ID)?.remove();
  lastProductionSignature = signature;
  const root = document.createElement("section");
  root.id = PRODUCTION_ID;
  root.className = "mwi-procurement-summary-line";
  const missing = materials.filter(
    (material) => material.purchasable && material.shortage > 0,
  );
  root.innerHTML = `<span class="mwi-procurement-summary-state">${missing.length ? (runtime.config.isZH ? `房屋升级缺少 <strong>${missing.length}</strong> 种材料` : `Missing <strong>${missing.length}</strong> ${materialNoun(missing.length)} for the house upgrade`) : t("房屋升级材料充足", "House materials ready")}</span>`;
  const add = document.createElement("button");
  add.className = "mwi-procurement-inline-button";
  add.type = "button";
  const addable = materials.filter(
    (material) => material.purchasable && material.addableShortage > 0,
  );
  add.textContent = addable.length
    ? t("加入购物清单", "Add to shopping list")
    : t("已在清单中", "Already listed");
  add.disabled = addable.length === 0;
  if (houseGoal && runtime.api.planning) {
    add.disabled = false;
    add.textContent =
      existingGoal?.enabled && existingGoal.target >= houseGoal.target
        ? t("查看计划", "View plan")
        : t("加入计划", "Add to plan");
  }
  add.addEventListener("click", () => {
    if (houseGoal && runtime.api.planning) {
      if (existingGoal)
        runtime.api.planning.updateGoal(existingGoal.id, {
          target: Math.max(existingGoal.target, houseGoal.target),
          enabled: true,
        });
      else runtime.api.planning.upsertGoal({ ...houseGoal, policy: "buy" });
      openUnifiedPanel("plans", true);
      return;
    }
    const result = procurement.addRequirementsToCart(materials, "housing");
    showToast(
      result.added
        ? t(
            `已加入 ${result.added} 种材料`,
            `Added ${result.added} ${materialNoun(result.added)}`,
          )
        : t("没有新的缺料", "No new shortages"),
    );
    lastProductionSignature = "";
    globalThis.queueMicrotask(() => renderHouseProcurement(modal));
  });
  root.append(add);
  const anchor =
    modal.querySelector('[class*="HousePanel_buttonContainer"]') ??
    modal.querySelector('[class*="HousePanel_upgradeButton"]') ??
    modal.lastElementChild;
  anchor?.insertAdjacentElement("beforebegin", root);
}

function resolveMarketplaceHandler() {
  const root = document.getElementById("root");
  const fibers = [];
  const pushFiber = (value) => {
    const fiber = value?.current ?? value;
    if (fiber && typeof fiber === "object" && !fibers.includes(fiber)) {
      fibers.push(fiber);
    }
  };
  pushFiber(root?._reactRootContainer?.current);
  pushFiber(root?._reactRootContainer?._internalRoot?.current);
  for (const element of [root, document.body]) {
    for (const key of Object.getOwnPropertyNames(element ?? {})) {
      if (
        key.startsWith("__reactContainer") ||
        key.startsWith("__reactFiber") ||
        key.startsWith("__reactInternalInstance")
      ) {
        pushFiber(element[key]);
      }
    }
  }
  const seen = new Set();
  let fallback = null;
  while (fibers.length && seen.size < 50_000) {
    const fiber = fibers.pop();
    if (!fiber || seen.has(fiber)) continue;
    seen.add(fiber);
    const host = fiber.stateNode;
    if (
      typeof host?.handleGoToMarketplace === "function" &&
      typeof host?.handleCloseMarketplaceModal === "function" &&
      typeof host?.setState === "function"
    ) {
      return { host, fn: host.handleGoToMarketplace, floating: true };
    }
    const fn =
      host?.handleGoToMarketplace ??
      host?.goToMarketplace ??
      host?.openMarketplace;
    if (!fallback && typeof fn === "function") fallback = { host, fn };
    if (fiber.child) fibers.push(fiber.child);
    if (fiber.sibling) fibers.push(fiber.sibling);
  }
  return fallback;
}

function beginMarketSession(
  resolved,
  { requiresModal, restoreNavTarget = "" },
) {
  const continuing =
    marketSessionActive &&
    marketSessionRequiresModal === requiresModal &&
    (!requiresModal || marketSessionHost === resolved.host);
  if (!continuing) {
    marketSessionDone = new Map();
    marketSessionRestoreNavTarget = restoreNavTarget;
  } else if (!marketSessionRestoreNavTarget && restoreNavTarget) {
    marketSessionRestoreNavTarget = restoreNavTarget;
  }
  wideRequested = false;
  activeTab = "cart";
  marketSessionActive = true;
  renderShell();
  marketSessionRequiresModal = requiresModal;
  marketSessionStartedAt = Date.now();
  marketSessionModalSeen = false;
  marketSessionHost = requiresModal ? resolved.host : null;
  if (shell) shell.dataset.marketSession = "true";
  return continuing;
}

function scheduleMarketUiUpdates(revision) {
  for (const delay of [80, 240, 600, 1_200]) {
    setTimeout(() => {
      if (revision === marketNavigationRevision && marketSessionActive) {
        updateMarketUi(true);
      }
    }, delay);
  }
}

function openMarketplace(
  itemHrid,
  enhancementLevel = 0,
  { preferCurrentPage = false } = {},
) {
  if (marketFeaturesSuppressed()) return false;
  const resolved = resolveMarketplaceHandler();
  if (!resolved) {
    showToast(
      t(
        "暂时无法打开市场，请先手动打开市场",
        "Could not open the market; open it manually first",
      ),
    );
    return false;
  }
  const target = procurement.normalizeItemHrid(itemHrid);
  const bareItemId = target.replace(/^\/items\//, "");
  const level = Number(enhancementLevel) || 0;
  const argumentSets = [
    [target, level],
    [target],
    [bareItemId, level],
    [bareItemId],
  ];
  const revision = ++marketNavigationRevision;
  let lastError = null;
  if (preferCurrentPage && resolved.host.state?.navTarget === "marketplace") {
    // Inventory navigation should use the market page already being viewed.
    // The cart continues to use its separate floating-market session.
    clearMarketUi({ closeModal: false });
    try {
      resolved.fn.call(resolved.host, target, level);
      return true;
    } catch (error) {
      console.warn("[MWITools] Current market-page navigation failed", error);
      showToast(t("市场跳转失败", "Marketplace navigation failed"));
      return false;
    }
  }
  if (resolved.floating) {
    try {
      const newSession =
        !marketSessionActive ||
        !marketSessionRequiresModal ||
        marketSessionHost !== resolved.host;
      const restoreNavTarget =
        newSession && resolved.host.state?.navTarget === "marketplace"
          ? "marketplace"
          : "";
      const continuingSession = beginMarketSession(resolved, {
        requiresModal: true,
        restoreNavTarget,
      });
      fulfilledNextKey = "";
      currentMarketTarget = target;
      currentMarketLevel = level;
      const showFloatingModal = () => {
        if (revision !== marketNavigationRevision || !marketSessionActive) {
          return;
        }
        resolved.host.setState({
          showMarketplaceModal: true,
          marketViewOverrideData: {
            itemHrid: target,
            enhancementLevel: level,
          },
        });
      };
      if (restoreNavTarget) {
        resolved.host.setState(
          { navTarget: "milking", showMarketplaceModal: false },
          showFloatingModal,
        );
        setTimeout(() => {
          if (
            marketSessionActive &&
            revision === marketNavigationRevision &&
            currentMarketTarget === target &&
            resolved.host.state?.navTarget !== "marketplace"
          ) {
            resolved.fn.call(resolved.host, target, level);
          }
        }, 240);
      } else if (
        resolved.host.state?.showMarketplaceModal ||
        continuingSession
      ) {
        resolved.host.setState(
          { showMarketplaceModal: false },
          showFloatingModal,
        );
      } else {
        showFloatingModal();
      }
      if (
        window.matchMedia?.("(max-width:760px)").matches &&
        !procurement.getSettings().pinDrawerEnabled
      ) {
        drawerOpen = false;
        renderShell();
      }
      scheduleMarketUiUpdates(revision);
      return true;
    } catch (error) {
      lastError = error;
    }
  }
  for (const args of argumentSets) {
    try {
      resolved.fn.call(resolved.host, ...args);
      beginMarketSession(resolved, { requiresModal: false });
      fulfilledNextKey = "";
      currentMarketTarget = target;
      currentMarketLevel = level;
      if (
        window.matchMedia?.("(max-width:760px)").matches &&
        !procurement.getSettings().pinDrawerEnabled
      ) {
        drawerOpen = false;
        renderShell();
      }
      scheduleMarketUiUpdates(revision);
      return true;
    } catch (error) {
      lastError = error;
    }
  }
  console.warn(
    runtime.config.isZH
      ? "[MWITools] 无法在市场中打开购物清单物品。"
      : "[MWITools] Failed to open the shopping-list item in the marketplace.",
    lastError,
  );
  showToast(t("市场跳转失败", "Marketplace navigation failed"));
  return false;
}

runtime.api.openProcurementMarketplace = openMarketplace;

function findMarketPanel() {
  const visible = [
    ...document.querySelectorAll(
      '[class*="MarketplacePanel_marketplacePanel"]',
    ),
  ].filter((candidate) => candidate.getClientRects().length);
  return (
    visible.find((candidate) =>
      candidate.closest('[class*="MainPanel_marketplaceModal__"]'),
    ) ?? visible.at(0)
  );
}

function detectMarketItem(panel) {
  const current = panel?.querySelector(
    '[class*="MarketplacePanel_currentItem"] svg use, [class*="MarketplacePanel_itemContainer"] svg use',
  );
  const href =
    current?.getAttribute("href") ?? current?.getAttribute("xlink:href") ?? "";
  const fragment = href.split("#").at(-1);
  return fragment ? procurement.normalizeItemHrid(fragment) : "";
}

function isCurrentMarketItem(item) {
  return Boolean(
    marketSessionActive &&
    procurement.normalizeItemHrid(item?.itemHrid) === currentMarketTarget &&
    (Number(item?.enhancementLevel) || 0) === currentMarketLevel,
  );
}

function removeCartItemAndAdvance(item) {
  if (!item || !canRemoveCartItem(item)) return false;
  const ordered = pendingItems();
  const key = procurement.itemKey(item.itemHrid, item.enhancementLevel);
  const currentIndex = ordered.findIndex(
    (candidate) =>
      procurement.itemKey(candidate.itemHrid, candidate.enhancementLevel) ===
      key,
  );
  const shouldAdvance = isCurrentMarketItem(item);
  const removed = procurement.removeFromCart(
    item.itemHrid,
    item.enhancementLevel,
    { preservePlanning: true },
  );
  if (!removed.ok || !shouldAdvance || hasPlanningShare(item))
    return removed.ok;
  const remaining = pendingItems();
  if (!remaining.length) {
    clearMarketUi({ closeModal: true });
    return true;
  }
  const next = remaining[Math.max(0, currentIndex) % remaining.length];
  openMarketplace(next.itemHrid, next.enhancementLevel);
  return true;
}

function clearMarketUi({ preserveSession = false, closeModal = false } = {}) {
  document.getElementById(MARKET_NAV_ID)?.remove();
  document
    .querySelectorAll(".mwi-procurement-market-target")
    .forEach((node) => node.classList.remove("mwi-procurement-market-target"));
  if (!preserveSession) {
    const restoreHost = marketSessionHost;
    const restoreNavTarget = marketSessionRestoreNavTarget;
    marketNavigationRevision += 1;
    marketSessionActive = false;
    marketSessionRequiresModal = false;
    marketSessionStartedAt = 0;
    marketSessionModalSeen = false;
    marketSessionHost = null;
    marketSessionRestoreNavTarget = "";
    currentMarketTarget = "";
    fulfilledNextKey = "";
    currentMarketLevel = 0;
    marketSessionDone = new Map();
    if (shell) shell.dataset.marketSession = "false";
    if (closeModal && restoreHost) {
      try {
        if (typeof restoreHost.handleCloseMarketplaceModal === "function") {
          restoreHost.handleCloseMarketplaceModal();
        } else if (typeof restoreHost.setState === "function") {
          restoreHost.setState({ showMarketplaceModal: false });
        }
      } catch (error) {
        console.info("[MWITools] Marketplace modal close unavailable", error);
      }
    }
    if (
      restoreNavTarget &&
      typeof restoreHost?.setState === "function" &&
      restoreHost.state?.navTarget !== restoreNavTarget
    ) {
      restoreHost.setState({ navTarget: restoreNavTarget });
    }
  }
}

function highlightMarketItems(panel, scroll = false) {
  document
    .querySelectorAll(".mwi-procurement-market-target")
    .forEach((node) => node.classList.remove("mwi-procurement-market-target"));
  if (marketFeaturesSuppressed() || !procurement.getSettings().locateEnabled) {
    return;
  }
  const pending = new Set(
    pendingItems().map((item) => procurement.normalizeItemHrid(item.itemHrid)),
  );
  let scrollTarget = null;
  for (const use of panel.querySelectorAll("svg use")) {
    const href =
      use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "";
    const matched = itemHridFromSpriteHref(href);
    if (!pending.has(matched)) continue;
    const host =
      use.closest('[class*="Item_itemContainer"]') ?? use.parentElement;
    host.classList.add("mwi-procurement-market-target");
    if (
      currentMarketTarget &&
      procurement.normalizeItemHrid(currentMarketTarget) === matched &&
      !scrollTarget
    ) {
      scrollTarget = host;
    }
  }
  if (scroll && scrollTarget) {
    scrollTarget.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function prefillPurchaseModal() {
  if (
    marketFeaturesSuppressed() ||
    !procurement.getSettings().autoPrefillEnabled
  ) {
    return;
  }
  for (const modal of document.querySelectorAll(
    '[class*="MarketplacePanel_modalContent"]',
  )) {
    const header =
      modal.querySelector('[class*="MarketplacePanel_header"]')?.textContent ??
      "";
    if (!/立即购买|购买挂牌|购买订单|buy|purchase/i.test(header)) continue;
    const use =
      modal.querySelector('[class*="Item_itemContainer"] svg use') ??
      modal.querySelector("svg use");
    const href =
      use?.getAttribute("href") ?? use?.getAttribute("xlink:href") ?? "";
    const itemHrid = itemHridFromSpriteHref(href);
    if (!itemHrid) continue;
    const levelText = modal.querySelector(
      '[class*="enhancementLevel"],[class*="EnhancementLevel"]',
    )?.textContent;
    const shownLevel =
      levelText?.match(/\d+/)?.[0] ?? header.match(/\+(\d+)\b/)?.[1];
    const level =
      shownLevel !== undefined
        ? Number(shownLevel)
        : currentMarketTarget === itemHrid
          ? currentMarketLevel
          : 0;
    const item = procurement.getCartItem(itemHrid, level);
    const input = modal.querySelector(
      '[class*="MarketplacePanel_quantityInputs"] input',
    );
    if (!item?.quantity || !input) continue;
    const key = procurement.itemKey(itemHrid, level);
    // Reused market dialogs can display another item/level. For the same target
    // preserve player edits instead of writing on every inventory tick.
    if (input.dataset.mwitoolsProcurementPrefilled === key) continue;
    input.dataset.mwitoolsProcurementPrefilled = key;
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(input, String(item.quantity));
    if (!setter) input.value = String(item.quantity);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

function nextMarketItem(detectedCurrent) {
  const items = pendingItems();
  if (!items.length) return null;
  const key = procurement.itemKey(
    currentMarketTarget || detectedCurrent,
    currentMarketLevel,
  );
  const indexOf = (target) =>
    items.findIndex(
      (item) =>
        procurement.itemKey(item.itemHrid, item.enhancementLevel) === target,
    );
  const current = indexOf(key);
  if (current < 0) return items[indexOf(fulfilledNextKey)] ?? items[0];
  return items.length > 1 ? items[(current + 1) % items.length] : null;
}

function renderMarketNav(panel) {
  if (
    marketFeaturesSuppressed() ||
    !marketSessionActive ||
    !procurement.getSettings().purchaseNavEnabled
  ) {
    document.getElementById(MARKET_NAV_ID)?.remove();
    return;
  }
  const items = pendingItems();
  if (!items.length) {
    document.getElementById(MARKET_NAV_ID)?.remove();
    return;
  }
  const detectedCurrent = detectMarketItem(panel);
  const current = currentMarketTarget || detectedCurrent;
  const currentKey = procurement.itemKey(current, currentMarketLevel);
  const rows = [
    ...items.map((item) => ({ ...item, done: false })),
    ...[...marketSessionDone.values()].filter(
      (done) =>
        !items.some(
          (item) =>
            procurement.itemKey(item.itemHrid, item.enhancementLevel) ===
            procurement.itemKey(done.itemHrid, done.enhancementLevel),
        ),
    ),
  ];
  let nav = document.getElementById(MARKET_NAV_ID);
  if (!nav) {
    nav = document.createElement("div");
    nav.id = MARKET_NAV_ID;
    document.body.appendChild(nav);
  }
  const progressText = t(`待购 ${items.length}`, `${items.length} pending`);
  const rowModels = rows.map((item) => {
    const baseName = procurement.resolveItemName(item.itemHrid) || item.name;
    const itemName = item.enhancementLevel
      ? `${baseName} +${item.enhancementLevel}`
      : baseName;
    const quantity = item.done
      ? t("已完成", "Completed")
      : exactNumber(item.quantity);
    return {
      item,
      itemName,
      quantity,
      current:
        !item.done &&
        procurement.itemKey(item.itemHrid, item.enhancementLevel) ===
          currentKey,
      iconMarkup: renderItemIcon({ ...item, name: itemName }),
      badge: item.done ? "✓" : formatNumber(item.quantity),
    };
  });
  const next = nextMarketItem(detectedCurrent);
  const currentItem = items.find(
    (item) =>
      procurement.itemKey(item.itemHrid, item.enhancementLevel) === currentKey,
  );
  const nextText = t("下一项 ›", "Next ›");
  const removeText =
    !currentItem || !canRemoveCartItem(currentItem)
      ? ""
      : hasPlanningShare(currentItem)
        ? t("清除额外采购", "Clear extras")
        : t("删除当前", "Remove");
  const renderSignature = JSON.stringify({
    progressText,
    nextText,
    removeText,
    currentKey: currentItem ? currentKey : "",
    next: next ? procurement.itemKey(next.itemHrid, next.enhancementLevel) : "",
    rows: rowModels.map(
      ({
        item,
        itemName,
        quantity,
        current: isCurrent,
        iconMarkup,
        badge,
      }) => ({
        key: procurement.itemKey(item.itemHrid, item.enhancementLevel),
        done: Boolean(item.done),
        itemName,
        quantity,
        current: isCurrent,
        iconMarkup,
        badge,
      }),
    ),
  });
  if (nav.mwitoolsRenderSignature !== renderSignature) {
    nav.replaceChildren();
    const progress = document.createElement("span");
    progress.className = "mwi-procurement-nav-progress";
    progress.textContent = progressText;
    const list = document.createElement("div");
    list.className = "mwi-procurement-nav-items";
    for (const model of rowModels) {
      const { item } = model;
      const chip = document.createElement("button");
      chip.className = "mwi-procurement-nav-chip";
      chip.dataset.current = String(model.current);
      chip.dataset.done = String(Boolean(item.done));
      chip.title = `${model.itemName} · ${model.quantity}`;
      chip.setAttribute("aria-label", chip.title);
      chip.innerHTML = `<span class="mwi-procurement-nav-icon">${model.iconMarkup}</span><b>${model.badge}</b>`;
      if (!item.done) {
        chip.addEventListener("click", () =>
          openMarketplace(item.itemHrid, item.enhancementLevel),
        );
      }
      list.append(chip);
    }
    const nextButton = document.createElement("button");
    nextButton.className = "mwi-procurement-nav-next";
    nextButton.textContent = nextText;
    nextButton.disabled = !next;
    nextButton.addEventListener("click", () => {
      const target = nextMarketItem(detectedCurrent);
      if (target) openMarketplace(target.itemHrid, target.enhancementLevel);
    });
    const removeButton = document.createElement("button");
    removeButton.className = "mwi-procurement-nav-remove";
    removeButton.textContent = removeText;
    removeButton.hidden = !removeText;
    removeButton.addEventListener("click", () => {
      if (currentItem) removeCartItemAndAdvance(currentItem);
    });
    nav.append(progress, list, removeButton, nextButton);
    nav.mwitoolsRenderSignature = renderSignature;
  }
  const modal =
    panel.closest('[class*="MainPanel_marketplaceModal__"]') ??
    panel.closest('[class*="Modal_modalContainer"]') ??
    panel;
  const rect = modal.getBoundingClientRect();
  const height = nav.offsetHeight || 40;
  const below = window.innerHeight - rect.bottom;
  nav.style.left = `${rect.left}px`;
  nav.style.width = `${rect.width}px`;
  nav.style.top = `${below >= height ? rect.bottom : Math.max(0, rect.bottom - height)}px`;
  nav.dataset.inside = String(below < height);
}

function updateMarketUi(scroll = false) {
  const panel = findMarketPanel();
  if (Boolean(panel) !== marketVisible) {
    marketVisible = Boolean(panel);
    if (marketVisible) {
      activeTab = "cart";
      wideRequested = false;
    }
    renderShell();
  }
  if (!panel) {
    const waitingForModal =
      marketSessionActive &&
      !marketSessionModalSeen &&
      Date.now() - marketSessionStartedAt < MARKET_SESSION_OPEN_GRACE_MS;
    clearMarketUi({ preserveSession: waitingForModal });
    return;
  }
  if (
    marketSessionActive &&
    marketSessionRequiresModal &&
    !panel.closest('[class*="MainPanel_marketplaceModal__"]')
  ) {
    const waitingForModal =
      !marketSessionModalSeen &&
      Date.now() - marketSessionStartedAt < MARKET_SESSION_OPEN_GRACE_MS;
    clearMarketUi({ preserveSession: waitingForModal });
    if (waitingForModal) return;
  }
  if (panel.closest('[class*="MainPanel_marketplaceModal__"]')) {
    marketSessionModalSeen = true;
  }
  highlightMarketItems(panel, scroll);
  prefillPurchaseModal();
  renderMarketNav(panel);
}

function shortcutMatches(event, shortcut) {
  return (
    event.code === shortcut?.code &&
    event.ctrlKey === Boolean(shortcut.ctrl) &&
    event.shiftKey === Boolean(shortcut.shift) &&
    event.altKey === Boolean(shortcut.alt) &&
    event.metaKey === Boolean(shortcut.meta)
  );
}

function handleShortcut(event) {
  if (
    !marketSessionActive ||
    event.repeat ||
    event.isComposing ||
    marketFeaturesSuppressed()
  )
    return;
  const shortcut = procurement.getSettings().nextItemShortcut;
  if (!shortcut || !shortcutMatches(event, shortcut)) return;
  const active =
    document.activeElement?.shadowRoot?.activeElement ?? document.activeElement;
  if (active?.matches?.("input,textarea,select") || active?.isContentEditable)
    return;
  const panel = findMarketPanel();
  if (!panel) return;
  const next = nextMarketItem(currentMarketTarget || detectMarketItem(panel));
  if (!next) return;
  event.preventDefault();
  event.stopPropagation();
  openMarketplace(next.itemHrid, next.enhancementLevel);
}

function subscribeProcurement(scope) {
  const rerender = ({ reason, added, plans } = {}) => {
    if (
      !drawerOpen &&
      reason === "add" &&
      Number(added) > 0 &&
      procurement.getSettings().autoExpandOnAddEnabled
    ) {
      drawerOpen = true;
      activeTab = "cart";
    }
    renderShell();
    // A matching project changes the button even with unchanged stock.
    if (plans) lastProductionSignature = "";
    renderProductionProcurement();
    updateMarketUi();
  };
  scope.add(procurement.on("cart:change", rerender));
  scope.add(procurement.on("plan:change", rerender));
  scope.add(procurement.on("planning:change", rerender));
  scope.add(procurement.on("planning:refresh", renderShell));
  scope.add(procurement.on("train:change", renderShell));
  scope.add(
    procurement.on("train:navigate", () => {
      if (!drawerOpen) return;
      // Leave the centered game dialog accessible, including the queue and
      // shop confirmation buttons. Temporarily hiding must not unpin the cart.
      wideRequested = false;
      activeTab = "train";
      const sideSpace = (window.innerWidth - 760) / 2;
      if (sideSpace < procurement.getSettings().drawerWidth + 16)
        drawerOpen = false;
      renderShell();
    }),
  );
  scope.add(procurement.on("inventory:change", rerender));
  scope.add(
    procurement.on("settings:change", ({ id, value }) => {
      if (id === "pinDrawerEnabled" && value) drawerOpen = true;
      if (id === "badgesEnabled" && !value) clearProductionUi();
      if (id === "locateEnabled" && !value) {
        document
          .querySelectorAll(".mwi-procurement-market-target")
          .forEach((node) =>
            node.classList.remove("mwi-procurement-market-target"),
          );
      }
      if (id === "purchaseNavEnabled" && !value) {
        document.getElementById(MARKET_NAV_ID)?.remove();
      }
      renderShell();
      lastProductionSignature = "";
      if (id === "createPlansByDefault") renderProductionProcurement();
    }),
  );
  scope.add(
    procurement.on("item:fulfilled", ({ item, nextItemKey }) => {
      marketSessionDone.set(
        procurement.itemKey(item.itemHrid, item.enhancementLevel),
        {
          ...item,
          done: true,
        },
      );
      if (isCurrentMarketItem(item)) fulfilledNextKey = nextItemKey || "";
      const next =
        pendingItems().find(
          (candidate) =>
            procurement.itemKey(
              candidate.itemHrid,
              candidate.enhancementLevel,
            ) === nextItemKey,
        ) ?? pendingItems().at(0);
      showToast(
        next
          ? t(
              `${procurement.resolveItemName(item.itemHrid)} 已补齐，下一项：${next.name}`,
              `${procurement.resolveItemName(item.itemHrid)} fulfilled. Next: ${next.name}`,
            )
          : t("购物清单已全部补齐", "Shopping list fulfilled"),
      );
      updateMarketUi();
    }),
  );
  scope.add(
    procurement.on("all:fulfilled", () => {
      clearMarketUi();
      if (
        procurement.getSettings().autoCollapseEnabled &&
        !procurement.getSettings().pinDrawerEnabled
      ) {
        drawerOpen = false;
        renderShell();
      }
    }),
  );
}

runtime.features.register({
  id: "procurementAssistant",
  setting: "procurementAssistant",
  scope: "character",
  initialize({ scope, characterId }) {
    runtime.api.openProcurementMarketplace = openMarketplace;
    addStyles();
    if (procurement.activeCharacterId !== characterId) {
      procurement.loadCharacterData(characterId);
    }
    createShell(scope);
    subscribeProcurement(scope);
    scope.add(
      runtime.settings.onChange?.("adaptIronCowMarketFeatures", () => {
        clearMarketUi();
        renderShell();
      }),
    );
    scope.add(
      runtime.settings.onChange?.("hideReadyProductionShortage", () => {
        lastProductionSignature = "";
        renderProductionProcurement();
      }),
    );
    renderProductionProcurement();
    updateMarketUi();
    const renderScheduler = createFrameScheduler(() => {
      renderShell();
      renderProductionProcurement();
      updateMarketUi();
    });
    const scheduleRender = () => renderScheduler.schedule();
    const pendingRetryDelays = new Set();
    const MutationObserverRef =
      globalThis.MutationObserver ?? document.defaultView?.MutationObserver;
    const observer = new MutationObserverRef((records) => {
      const relevant = records.some((record) => {
        const target =
          record.target?.nodeType === 1
            ? record.target
            : record.target?.parentElement;
        const changed = [...record.addedNodes, ...record.removedNodes].filter(
          (node) => node?.nodeType === 1,
        );
        const removedProductionModule = [...record.removedNodes].some(
          (node) =>
            node?.nodeType === 1 &&
            (node.matches?.(
              `#${PRODUCTION_ID},.mwi-production-quick-inputs,#mwi-production-summary,#mwi-level-progress`,
            ) ||
              node.querySelector?.(
                `#${PRODUCTION_ID},.mwi-production-quick-inputs,#mwi-production-summary,#mwi-level-progress`,
              )),
        );
        if (removedProductionModule) return true;
        const replacedProductionMount = changed.some(
          (node) =>
            node.matches?.(
              '.mwi-production-extensions,div[class*="SkillActionDetail_regularComponent"],div[class*="SkillActionDetail_skillActionDetail"]',
            ) ||
            node.querySelector?.(
              '.mwi-production-extensions,div[class*="SkillActionDetail_regularComponent"],div[class*="SkillActionDetail_skillActionDetail"]',
            ),
        );
        if (replacedProductionMount) return true;
        if (
          target?.closest?.(OWNED_PROCUREMENT_SELECTOR) ||
          (changed.length &&
            changed.every(
              (node) =>
                node.matches?.(OWNED_PROCUREMENT_SELECTOR) ||
                node.closest?.(OWNED_PROCUREMENT_SELECTOR),
            ))
        ) {
          return false;
        }
        if (target?.closest?.(PROCUREMENT_SURFACE_SELECTOR)) return true;
        return changed.some(
          (node) =>
            node.matches?.(PROCUREMENT_SURFACE_SELECTOR) ||
            node.querySelector?.(PROCUREMENT_SURFACE_SELECTOR),
        );
      });
      if (relevant) {
        runtime.api.scheduleProductionUiRecovery?.();
        scheduleRender();
        // A pending retry will render the latest DOM even if it changed again.
        for (const delay of [80, 220, 450]) {
          if (pendingRetryDelays.has(delay)) continue;
          pendingRetryDelays.add(delay);
          scope.timeout(() => {
            pendingRetryDelays.delete(delay);
            scheduleRender();
          }, delay);
        }
      }
    });
    scope.observer(observer, document.body, {
      childList: true,
      subtree: true,
    });
    const scheduleFromInput = (event) => {
      if (event.target?.closest?.(PROCUREMENT_SURFACE_SELECTOR)) {
        scheduleRender();
      }
    };
    scope.event(document, "input", scheduleFromInput, true);
    scope.event(document, "change", scheduleFromInput, true);
    for (const messageType of [
      "items_updated",
      "skills_updated",
      "house_rooms_updated",
      "achievement_buffs_updated",
      "moo_pass_buffs_updated",
      "community_buffs_updated",
      "consumable_buffs_updated",
      "action_type_consumable_slots_updated",
      "equipment_buffs_updated",
      "personal_buffs_updated",
      "guild_buffs_updated",
      "market_item_values_updated",
      "market_item_order_books_updated",
      "init_character_data",
    ]) {
      scope.add(runtime.onMessage(messageType, scheduleRender));
    }
    scope.event(document, "keydown", handleShortcut, true);
    scope.add(() => {
      renderScheduler.cancel();
      stopActiveHoldRepeat();
      removeInventoryRefreshButtons();
      clearProductionUi();
      clearMarketUi();
      document.getElementById(STYLE_ID)?.remove();
      runtime.api.openProcurementMarketplace = null;
    });
  },
});

Object.assign(runtime.api, {
  renderProcurementShell: renderShell,
  renderProductionProcurement,
  updateProcurementMarketUi: updateMarketUi,
  openProcurementMarketplace: openMarketplace,
});
