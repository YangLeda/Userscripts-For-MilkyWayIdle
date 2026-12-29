import { runtime } from "../core/runtime.js";
import { sharedStorage } from "../core/shared-storage.js";
import { parseCompactNumber } from "../core/market.js";

export const pickerStyles = `
  .item-picker{position:fixed;inset:0;margin:auto;width:min(604px,calc(100vw - 20px));height:min(548px,calc(100dvh - 36px));max-width:none;max-height:none;padding:16px;border:1px solid var(--line);border-radius:12px;color:var(--text);background:var(--panel);box-shadow:0 12px 48px #0007;pointer-events:auto}
  .item-picker[open]{display:flex;flex-direction:column;gap:10px}
  .item-picker::backdrop{background:#070c19a8}
  .picker-header,.picker-label{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .picker-header{font-weight:650;font-size:16px}.picker-header button{width:30px;height:30px;font-size:20px}
  .picker-search,.manual-entry input,.manual-entry select{padding:8px 10px;min-width:0;border:1px solid var(--line);border-radius:6px;color:var(--text);background:var(--card)}
  .picker-search{width:100%;font-size:14px}
  .picker-items{min-height:0;overflow-y:auto;overscroll-behavior:contain}
  .picker-label{color:var(--muted);font-size:12px;margin:4px 0 9px}
  .picker-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(48px,1fr));gap:5px}
  .picker-favorites{padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid var(--line)}
  .picker-item{position:relative;display:grid;place-items:center;min-height:48px;padding:5px;border-radius:6px;background:var(--card);border:1px solid transparent;touch-action:pan-y;user-select:none;-webkit-touch-callout:none}
  .picker-item:hover,.picker-item:focus-visible{border-color:#aabfff;background:#303e61}
  .picker-item svg{height:36px;width:36px;pointer-events:none}
  .picker-item[data-favorite=true]::after{content:"★";font-size:15px;position:absolute;bottom:0;right:3px;color:var(--gold);text-shadow:0 1px 3px #000}
  .picker-caption{font-size:12px;min-height:18px;color:var(--muted)}
  .manual-entry{margin:0 10px 6px;padding:10px;background:var(--card);border:1px solid var(--line);border-radius:8px;font-size:12px}
  .manual-meta,.manual-fields,.manual-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .manual-meta{font-weight:600;overflow-wrap:anywhere}.manual-meta svg{width:25px;height:25px}
  .manual-fields{margin:8px 0;align-items:end}.manual-fields label{flex:1;min-width:64px;color:var(--muted)}
  .manual-entry input,.manual-entry select{display:block;width:100%;background:var(--panel);margin-top:4px;padding:6px;font-size:13px}
  .manual-actions{justify-content:end}
  .manual-actions button{padding:6px 12px;border-radius:5px;font-weight:600;background:var(--panel)}
  .manual-actions .confirm{background:var(--accent);color:#fff}
  .manual-entry .error{color:#fca5a5;margin-bottom:6px}
  @media(pointer:coarse){.picker-search,.manual-entry input,.manual-entry select{font-size:16px}.manual-actions button{min-height:40px}}
`;

function favoritesFor(key) {
  try {
    const ids = JSON.parse(sharedStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(ids) ? ids : []);
  } catch {
    return new Set();
  }
}

// The selector's starred shortcuts must not change cart quantities or restock settings.
export function createItemPicker(shadow, { t, renderItemIcon }) {
  const api = runtime.api.procurement;
  const dialog = document.createElement("dialog");
  dialog.className = "item-picker";
  dialog.setAttribute("aria-label", t("选择物品", "Choose an item"));
  dialog.innerHTML = `
    <div class="picker-header">${t("选择物品", "Choose an item")}<button type="button" aria-label="${t("关闭", "Close")}">×</button></div>
    <input type="search" class="picker-search" autocomplete="off" aria-label="${t("搜索物品", "Search items")}" placeholder="${t("搜索物品名称", "Search items by name")}">
    <div class="picker-items">
      <div class="picker-favorites"><div class="picker-label">${t("收藏", "Favorites")}</div><div class="picker-grid"></div></div>
      <div class="picker-label"><span class="picker-result-count"></span><span>${t("右键或长按切换收藏", "Right-click or hold to favorite")}</span></div>
      <div class="picker-grid picker-all"></div>
    </div>
    <div class="picker-caption" aria-live="polite"></div>`;
  shadow.append(dialog);
  const search = dialog.querySelector(".picker-search");
  const list = dialog.querySelector(".picker-items");
  const top = list.querySelector(".picker-favorites");
  const grid = list.querySelector(".picker-all");
  const caption = dialog.querySelector(".picker-caption");
  const key = `MWITools_itemPicker_v1:${runtime.api.getMarketEnvironment?.() ?? "production"}:${api.activeCharacterId}`;
  const favorites = favoritesFor(key);
  let candidates = [];
  let select;
  let timer = null;
  let held = null;
  function cancelHold() {
    clearTimeout(timer);
    timer = null;
  }
  function close() {
    cancelHold();
    if (dialog.close) dialog.close();
    else dialog.removeAttribute("open");
    top.querySelector(".picker-grid").replaceChildren();
    grid.replaceChildren();
    candidates = [];
    select = null;
  }
  function tile(item) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "picker-item";
    button.dataset.itemHrid = item.itemHrid;
    button.dataset.favorite = String(favorites.has(item.itemHrid));
    button.title = item.name;
    button.setAttribute("aria-label", item.name);
    button.innerHTML = renderItemIcon(item);
    return button;
  }
  function renderFavorites() {
    const pinned = search.value.trim()
      ? []
      : candidates.filter((x) => favorites.has(x.itemHrid));
    top.hidden = !pinned.length;
    top.querySelector(".picker-grid").replaceChildren(...pinned.map(tile));
  }
  function render() {
    const term = search.value.trim().toLocaleLowerCase();
    renderFavorites();
    const items = candidates.filter((x) => x.search.includes(term));
    list.querySelector(".picker-result-count").textContent = term
      ? t(`匹配 ${items.length} 项`, `${items.length} matches`)
      : t(`全部物品 · ${items.length}`, `All items · ${items.length}`);
    grid.replaceChildren(...items.map(tile));
    list.scrollTop = 0;
    caption.textContent = items.length
      ? ""
      : t("没有匹配的物品", "No matching items");
  }
  function toggle(button) {
    const id = button.dataset.itemHrid;
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    sharedStorage.setItem(key, JSON.stringify([...favorites]));
    for (const node of grid.children)
      if (node.dataset.itemHrid === id)
        node.dataset.favorite = String(favorites.has(id));
    renderFavorites();
    caption.textContent =
      button.title +
      " · " +
      (favorites.has(id)
        ? t("已收藏", "Favorited")
        : t("已取消收藏", "Removed from favorites"));
  }
  search.oninput = render;
  search.onkeydown = (event) => {
    if (
      event.key === "Enter" &&
      !event.isComposing &&
      grid.childElementCount === 1
    ) {
      event.preventDefault();
      grid.firstElementChild.click();
    }
  };
  dialog.querySelector(".picker-header button").onclick = close;
  dialog.oncancel = (event) => {
    event.preventDefault();
    close();
  };
  dialog.onclick = (event) => {
    if (event.target === dialog) {
      const r = dialog.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        close();
    }
  };
  const target = (event) => event.target.closest(".picker-item");
  list.onfocusin = list.onpointerover = (event) => {
    const button = target(event);
    if (button) caption.textContent = button.title;
  };
  list.oncontextmenu = (event) => {
    const button = target(event);
    if (!button) return;
    event.preventDefault();
    cancelHold();
    if (held !== button) toggle(button);
  };
  list.onpointerdown = (event) => {
    cancelHold();
    held = null;
    const button = target(event);
    if (!button || event.button !== 0) return;
    timer = setTimeout(() => {
      held = button;
      toggle(button);
    }, 500);
  };
  list.onpointerup =
    list.onpointercancel =
    list.onpointerleave =
    list.onscroll =
      cancelHold;
  list.onpointerout = (event) => {
    if (target(event) && !target(event).contains(event.relatedTarget))
      cancelHold();
  };
  list.onclick = (event) => {
    const button = target(event);
    if (!button || held === button) {
      held = null;
      return;
    }
    const callback = select;
    close();
    callback?.(button.dataset.itemHrid);
  };
  function open({ filter = () => true, onSelect } = {}) {
    select = onSelect;
    held = null;
    search.value = "";
    candidates = Object.entries(runtime.state.initData_itemDetailMap ?? {})
      .filter(([itemHrid]) => filter(itemHrid))
      .map(([itemHrid, detail]) => {
        const name = api.resolveItemName(itemHrid);
        return {
          itemHrid,
          name,
          sortIndex: detail?.sortIndex ?? Infinity,
          search:
            `${name} ${detail?.name ?? ""} ${itemHrid}`.toLocaleLowerCase(),
        };
      })
      .sort((a, b) => a.sortIndex - b.sortIndex);
    render();
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    search.focus();
  }
  function refresh() {
    if (!dialog.open) return;
    for (const button of list.querySelectorAll(".picker-item")) {
      button.innerHTML = renderItemIcon({
        itemHrid: button.dataset.itemHrid,
        name: button.title,
      });
    }
  }
  return { open, close, refresh };
}

export function editManualItem(container, itemHrid, { t, renderItemIcon }) {
  const api = runtime.api.procurement;
  const detail = runtime.state.initData_itemDetailMap?.[itemHrid];
  const item = { itemHrid, name: api.resolveItemName(itemHrid) };
  const form = document.createElement("form");
  form.className = "manual-entry";
  form.innerHTML = `
    <div class="manual-meta">${renderItemIcon(item)}<span></span></div>
    <div class="manual-fields">
      <label>${t("额外购买", "Extra quantity")}<input class="manual-count" inputmode="numeric" value="1" autocomplete="off"></label>
      <label class="manual-level">${t("强化等级", "Upgrade")}<select></select></label>
      <label>${t("最低备货", "Min. stock")}<input class="manual-stock" inputmode="numeric" placeholder="0" autocomplete="off"></label>
    </div>
    <div class="error" role="alert" hidden></div>
    <div class="manual-actions"><button type="button">${t("取消", "Cancel")}</button><button class="confirm" type="submit">${t("加入购物车", "Add to cart")}</button></div>`;
  form.querySelector(".manual-meta > span:last-child").textContent = item.name;
  const level = form.querySelector("select");
  const count = form.querySelector(".manual-count");
  const stock = form.querySelector(".manual-stock");
  const error = form.querySelector(".error");
  const maximum = detail?.enhancementCosts?.length
    ? Math.max(
        0,
        ...Object.keys(
          runtime.state.initData_enhancementLevelTotalBonusMultiplierTable ?? {
            20: 0,
          },
        ).map(Number),
      )
    : 0;
  for (let i = 0; i <= maximum; i++) {
    const option = document.createElement("option");
    option.value = String(i);
    option.textContent = `+${i}`;
    level.append(option);
  }
  form.querySelector(".manual-level").hidden = !maximum;
  function updateStock() {
    stock.value =
      api.getCartItem(itemHrid, Number(level.value))?.threshold ?? "";
  }
  level.onchange = updateStock;
  updateStock();
  form.querySelector('button[type="button"]').onclick = () => form.remove();
  form.onsubmit = (event) => {
    event.preventDefault();
    const quantity = count.value.trim() ? parseCompactNumber(count.value) : 0;
    const threshold = stock.value.trim() ? parseCompactNumber(stock.value) : 0;
    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 0 ||
      !Number.isSafeInteger(threshold) ||
      threshold < 0 ||
      !(quantity || threshold)
    ) {
      error.hidden = false;
      error.textContent = t(
        "请输入有效的购买量或最低备货量",
        "Enter an extra quantity or minimum stock",
      );
      return;
    }
    const enhancementLevel = Number(level.value);
    const before = api.getCartItem(itemHrid, enhancementLevel);
    if (quantity)
      api.addToCart({ ...item, enhancementLevel, quantity, source: "manual" });
    if (threshold !== (before?.threshold ?? 0))
      api.updateCartItem(itemHrid, enhancementLevel, {
        threshold: threshold || null,
      });
    form.remove();
  };
  container.replaceChildren(form);
  count.focus();
  count.select();
}
