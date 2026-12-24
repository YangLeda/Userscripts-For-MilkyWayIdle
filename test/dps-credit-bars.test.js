import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { after, test } from "node:test";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<main style="width:260px"></main>', {
  url: "https://www.milkywayidle.com/",
});
const { window } = dom;
const { document } = window;
Object.assign(globalThis, {
  document,
  window,
  localStorage: window.localStorage,
  unsafeWindow: window,
});
const bundled = await build({
  bundle: true,
  format: "esm",
  platform: "node",
  loader: { ".png": "dataurl" },
  write: false,
  stdin: {
    resolveDir: import.meta.dirname,
    contents: `
    export { renderDetailsRows, DamageBreakdownTooltip } from "../src/features/dps/50-graph-components.js";
    export { Settings } from "../src/features/dps/00-bootstrap.js";
  `,
  },
});
const { renderDetailsRows, DamageBreakdownTooltip, Settings } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundled.outputFiles[0].text).toString("base64")
);
const panel = document.querySelector("main");
after(() => {
  DamageBreakdownTooltip.close();
  window.close();
});

function row(name, rawDamage, creditAdded, creditGiven, creditLines = []) {
  const elapsed = 10;
  const value = rawDamage + creditAdded - creditGiven;
  return {
    name,
    value,
    elapsed,
    ps: value / elapsed,
    pct: 10,
    credit: {
      creditAdded,
      creditGiven,
      rawDamage,
      rawDps: rawDamage / elapsed,
      creditLines,
    },
  };
}
function hover(target) {
  target.dispatchEvent(new window.MouseEvent("mouseenter"));
  return document.querySelector('[data-kikimeter="true"]');
}
test("raw and effective damage share one scale, with the shaded loss ending at raw damage", () => {
  renderDetailsRows(panel, [row("bow", 100, 40, 0), row("mage", 160, 0, 40)]);
  const [bow, mage] = panel.children;
  assert.equal(bow.firstElementChild.style.width, "87.5%");
  assert.equal(bow.querySelector("[data-credit-added]").style.width, "28.57%");
  assert.equal(bow.querySelector("[data-credit-given]"), null);
  assert.equal(mage.firstElementChild.style.width, "75%");
  const tail = mage.querySelector("[data-credit-given]");
  assert.equal(tail.dataset.creditGiven, "40");
  assert.match(tail.style.background, /repeating-linear-gradient/);
  assert.equal(tail.style.left, "75%");
  assert.equal(tail.style.width, "25%");
  assert.equal(tail.style.height, "100%");
  assert.match(mage.textContent, /120.*12\.0 DPS/);
  renderDetailsRows(panel, [row("bow", 100, 80, 0), row("mage", 160, 0, 80)]);
  assert.equal(panel.firstChild.firstChild.style.width, "100%");
  assert.equal(
    panel.lastChild.querySelector("[data-credit-given]").style.left,
    "44.44%",
  );
});
test("bidirectional transfers have separate lanes and per-source damage and DPS on hover", () => {
  const sources = [
    { name: "Sword", label: "血刃斩", amount: -5 },
    { name: "Mage", label: "诅咒", amount: 30 },
    { name: "B", label: "诅咒", amount: -15 },
  ];
  const mixed = row("A", 90, 30, 20, sources);
  Settings.setLanguage("zh");
  window.innerWidth = 280;
  renderDetailsRows(panel, [
    mixed,
    row("Mage", 90, 0, 30),
    row("B", 70, 15, 0),
    row("Sword", 50, 5, 0),
  ]);
  const line = panel.firstChild,
    bar = line.firstChild,
    tail = line.querySelector("[data-credit-given]");
  assert.equal(bar.style.bottom, tail.style.height);
  assert.equal(tail.style.height, "5px");
  assert.equal(tail.style.left, "70%");
  assert.equal(tail.style.width, "20%");
  assert.equal(bar.querySelector("[data-credit-added]").style.width, "30%");
  assert.equal(bar.contains(tail), false);
  const popup = hover(line);
  assert.equal(popup.style.width, "268px");
  for (const text of [
    "原始伤害 90 9 DPS",
    "增伤部分 +30 +3 DPS",
    "转出增伤 −20 −2 DPS",
    "有效伤害 100 10 DPS",
    "来自 Mage · 诅咒 +30 +3 DPS",
    "转给 B · 诅咒 −15 −1.5 DPS",
    "转给 Sword · 血刃斩 −5 −0.5 DPS",
  ])
    assert.ok(popup.textContent.includes(text), text);
  assert.equal(sources[0].name, "Sword");
  DamageBreakdownTooltip.close();
});
test("zero, low-rate and uncredited rows keep valid dimensions without stale segments", () => {
  Settings.setLanguage("en");
  const only = row("Mage", 1, 0, 1, [
    { name: "Bow", label: "Curse", amount: -1 },
  ]);
  only.elapsed = 7200;
  only.credit.rawDps = 1 / 7200;
  renderDetailsRows(panel, [only]);
  assert.equal(panel.firstChild.firstChild.style.width, "0%");
  assert.equal(panel.querySelector("[data-credit-given]").style.width, "100%");
  assert.match(
    hover(panel.firstChild).textContent,
    /To Bow · Curse −1 −<0.01 DPS/,
  );
  DamageBreakdownTooltip.close();
  renderDetailsRows(panel, [
    { name: "Mage", ps: 1, value: 10, pct: 100, rateLabel: "HPS" },
  ]);
  assert.equal(
    panel.querySelector("[data-credit-given],[data-credit-added]"),
    null,
  );
  assert.match(panel.textContent, /10.*1\.0 HPS/);
  assert.equal(document.querySelector("[data-kikimeter]"), null);
});
