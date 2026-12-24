import assert from "node:assert/strict";
import test from "node:test";

import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><head></head><body></body>", {
  url: "https://www.milkywayidle.com/",
});
globalThis.document = dom.window.document;
globalThis.Element = dom.window.Element;
globalThis.window = dom.window;

const { runtime } = await import("../src/core/runtime.js");
runtime.config.isZH = true;
runtime.settings.get = (id) => id === "ThirdPartyLinks";

const { THIRD_PARTY_LINKS } =
  await import("../src/features/navigation-action-queue.js");

test("third-party navigation links use the requested sites and order", () => {
  document.body.innerHTML = `
    <div class="NavigationBar_minorNavigationLinks__dbxh7">
      <div data-native-link="true">原生链接</div>
    </div>
    <button class="NavigationBar_navigationLink__3eAHA">库存</button>
    <button class="NavigationBar_navigationLink__3eAHA">设置</button>
  `;
  const opened = [];
  window.open = (...args) => opened.push(args);

  runtime.api.add3rdPartyLinks();

  const links = [
    ...document.querySelectorAll('[data-mwitools-external-link="true"]'),
  ];
  assert.deepEqual(
    links.map((link) => link.textContent),
    [
      "插件合集 Q7",
      "利润网 Polokikiki（含强化模拟）",
      "战斗模拟 shykai",
      "战斗模拟器（Layu）",
      "战斗榜 socko",
      "人才市场 Shiin",
      "牛牛手册",
    ],
  );
  assert.doesNotMatch(
    links.map((link) => link.textContent).join(" "),
    /Mooneycalc|Milkonomy|Cowculator/,
  );
  assert.match(links[1].textContent, /利润网.*含强化模拟/);
  assert.equal(
    THIRD_PARTY_LINKS[1].en,
    "Profit site Polokikiki (incl. enhancement simulator)",
  );
  assert.doesNotMatch(
    links.map((link) => link.textContent).join(" "),
    /插件设置|Script settings/,
  );
  assert.deepEqual(
    THIRD_PARTY_LINKS.map(({ url }) => url),
    [
      "https://js.nainai.eu.org/",
      "https://polokikiki.github.io/Milkonomy/#/dashboard",
      "https://shykai.github.io/MWICombatSimulatorTest/dist/",
      "https://layu.love/#simulator",
      "https://sockosnewcombattracker.pages.dev/",
      "https://greasyfork.org/zh-CN/scripts/559347-mwi-talent-market",
    ],
  );

  links.slice(0, 6).forEach((link) => link.click());
  assert.deepEqual(
    opened,
    THIRD_PARTY_LINKS.map(({ url }) => [url, "_blank"]),
  );

  runtime.api.add3rdPartyLinks();
  assert.equal(
    document.querySelectorAll('[data-mwitools-external-link="true"]').length,
    links.length,
  );
});

test("the English combat simulator entry opens Layu with its simulator fragment", () => {
  runtime.config.isZH = false;
  try {
    document.body.innerHTML =
      '<div class="NavigationBar_minorNavigationLinks__dbxh7"></div>';
    const opened = [];
    window.open = (...args) => opened.push(args);
    runtime.api.add3rdPartyLinks();
    const links = document.querySelectorAll("[data-mwitools-external-link]");
    assert.equal(links[2].textContent, "Combat sim shykai");
    assert.equal(links[3].textContent, "Combat simulator (Layu)");
    links[3].click();
    assert.deepEqual(opened, [["https://layu.love/#simulator", "_blank"]]);
  } finally {
    runtime.config.isZH = true;
  }
});
