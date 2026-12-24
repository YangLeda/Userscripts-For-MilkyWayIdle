import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

import {
  attachCombatPowerHelp,
  clearCombatPower,
  combatPowerHtml,
  mountCombatPower,
} from "../src/features/combat-power/view.js";

const result = {
  role: "crossbow",
  values: [110.2, 72.47, 0, 14.05, 0],
  raw: [110.2, 72.47, 0, 14.05, -3.85],
};
const panel = () =>
  new JSDOM('<div id="radar"></div>').window.document.getElementById("radar");

test("radar shows individual scores, extends the scale above 100, and localizes notes", () => {
  const root = panel();
  root.innerHTML = combatPowerHtml(result);
  const chart = root.querySelector("svg[role=group]");
  assert.match(
    chart.getAttribute("aria-label"),
    /弩 · 治疗 0 · 防御 72.47 · 攻击 110.20 · 进攻辅助 14.05% · 防御辅助 0%/,
  );
  assert.equal(chart.querySelectorAll("circle").length, 0);
  assert.match(root.textContent, /头部参考/);
  assert.doesNotMatch(root.innerHTML, /模板/);
  assert.equal(
    chart.querySelectorAll('[data-metric][aria-label*="头部参考"]').length,
    5,
  );
  assert.equal(root.querySelector("details"), null);
  assert.doesNotMatch(chart.textContent, /≈/);
  assert.match(chart.textContent, /0 – 125/);
  assert.match(chart.textContent, /-3.85%/);
  assert.doesNotMatch(root.textContent, /本职业满级为 100 分|每 1% 计 1 分/);
  assert.doesNotMatch(root.textContent, /总分|达到时限|NaN|Infinity/);
  root.innerHTML = combatPowerHtml(
    { ...result, partial: true, values: [100, 72.47, 0, 14.05, 0] },
    false,
  );
  assert.match(root.textContent, /0 – 100/);
  assert.match(root.textContent, /Crossbow/);
  assert.match(root.textContent, /Top reference/);
  assert.doesNotMatch(root.innerHTML, /Top build|template value/i);
  assert.match(root.textContent, /Simulated/);
  assert.match(root.textContent, /Offensive support/);
  assert.doesNotMatch(root.textContent, /Time limit reached/);
  assert.match(root.textContent, /≈100.00/);
  assert.doesNotMatch(root.textContent, /Each 1%|full-level/);

  assert.doesNotMatch(root.textContent, /[\u4E00-\u9FFF]/);
});

test("only attack gets a tappable estimate and only affected maps are listed", () => {
  const root = panel();
  for (const zh of [true, false]) {
    root.innerHTML = combatPowerHtml(
      { ...result, partial: true, partialMaps: [3, 4] },
      zh,
    );
    const chart = root.querySelector(".mwi-power-radar");
    const note = root.querySelector("details.mwi-power-estimate");
    const toggle = note.querySelector("summary");
    assert.ok(toggle.getAttribute("aria-label"));
    assert.equal(note.open, false);
    assert.equal(chart.textContent.match(/≈/g).length, 1);
    assert.match(
      chart.getAttribute("aria-label"),
      zh ? /攻击 ≈110.20/ : /Attack ≈110.20/,
    );
    assert.doesNotMatch(root.textContent, /达到时限|Time limit reached/);
    toggle.click();
    assert.equal(note.open, true);
    assert.match(
      note.textContent,
      zh
        ? /巨龙、星座神殿.*累计伤害 ÷ 实际交战时间/
        : /Dragon Planet, Constellation Temple.*damage dealt ÷ time in combat/,
    );
    assert.doesNotMatch(note.textContent, /石头|Golem Cave/);
    assert.equal(toggle.title, note.querySelector("div").textContent);
    toggle.click();
    assert.equal(note.open, false);
  }
});

function coordinates(polygon) {
  return polygon
    .getAttribute("points")
    .split(" ")
    .map((p) => p.split(",").map(Number));
}

test("zero vertices meet at the center without markers and tiny positive scores remain distinct", () => {
  const root = panel();
  const values = [0, 0, 0, 0, 0];
  root.innerHTML = combatPowerHtml({ ...result, values, raw: values });
  const center = [160, 146];
  assert.deepEqual(
    coordinates(root.querySelector(".mwi-power-outline")),
    Array(3).fill(center),
  );
  assert.equal(root.querySelector("circle"), null);
  values[2] = 0.001;
  values[0] = 126;
  root.innerHTML = combatPowerHtml({ ...result, values, raw: values });
  const vertices = coordinates(root.querySelector(".mwi-power-outline"));
  assert.match(
    root.querySelector("svg").getAttribute("aria-label"),
    /治疗 <0.01 · 防御 0/,
  );
  assert.match(root.textContent, /0 – 150/);
  assert.ok(vertices[0][1] < 146);
  assert.deepEqual(vertices[1], center);
  assert.ok(Math.abs((160 - vertices[2][0]) / 108 - 126 / 150) < 0.00001);
});

test("independent radar help has localized formulas and returns focus on Escape", () => {
  for (const isZH of [true, false]) {
    const root = panel();
    root.innerHTML = '<button id="toggle"></button>';
    const toggle = root.firstChild;
    attachCombatPowerHelp(toggle, isZH);
    const help = root.querySelector(".mwi-power-help-toggle");
    const method = root.querySelector("#" + help.getAttribute("aria-controls"));
    assert.equal(toggle.contains(help), false);
    assert.equal(help.type, "button");
    assert.equal(method.hidden, true);
    assert.equal(method.childElementCount, 0);
    help.click();
    assert.match(
      method.textContent,
      isZH ? /当前 − 头部参考/ : /current − top reference/i,
    );
    assert.match(
      method.textContent,
      isZH ? /五项共用一套实战技能.*100 级/ : /one combat loadout.*level 100/,
    );
    assert.doesNotMatch(method.textContent, /模板|top build/i);

    assert.equal(help.getAttribute("aria-expanded"), "true");
    assert.equal(method.hidden, false);
    const words = isZH
      ? [
          "攻击",
          "防御",
          "治疗",
          "进攻辅助",
          "防御辅助",
          "60 秒",
          "最低 0 分",
          "四人总 HPS",
          "固定十人队带木桩",
        ]
      : [
          "Attack",
          "Defense",
          "Healing",
          "Offensive support",
          "Defensive support",
          "60 seconds",
          "Minimum score is 0",
          "HPS to four allies",
          "ten allies and a dummy",
        ];
    for (const word of [...words, "12.5%", "50%", "√", "DPS", "HPS"])
      assert.ok(method.textContent.includes(word), word);
    assert.equal(method.querySelectorAll("strong").length, 5);
    assert.equal(method.textContent.match(/100 ×/g).length, 5);
    assert.doesNotMatch(
      method.textContent,
      /伤害和治疗归零|damage and healing disabled|关闭特殊技能|Special abilities are off/,
    );
    method.focus();
    method.dispatchEvent(
      new root.ownerDocument.defaultView.KeyboardEvent("keydown", {
        key: "Escape",
      }),
    );
    assert.equal(root.ownerDocument.activeElement, help);
    assert.equal(method.hidden, true);
    assert.equal(help.getAttribute("aria-expanded"), "false");
  }
});

test("triangle keeps three colors and a thin continuous line from healing to defense to attack", () => {
  const root = panel();
  for (const zh of [true, false]) {
    const values = [92, 76, 63, 38, 21];
    root.innerHTML = combatPowerHtml(
      { ...result, values, raw: [92, 76, 63, 38, -21] },
      zh,
    );
    const chart = root.querySelector("svg");
    const labels = zh
      ? ["治疗", "防御", "攻击", "进攻辅助", "防御辅助"]
      : [
          "Healing",
          "Defense",
          "Attack",
          "Offensive support",
          "Defensive support",
        ];
    const metrics = [...chart.querySelectorAll("[data-metric]")];
    const outline = chart.querySelector("polygon.mwi-power-outline");
    const vertices = coordinates(outline);
    const fills = [
      ...chart.querySelectorAll("polygon[fill-opacity]:not(.mwi-power-ghost)"),
    ].slice(-3);
    assert.equal(new Set(fills.map((p) => p.getAttribute("fill"))).size, 3);
    assert.equal(chart.querySelector("circle"), null);
    assert.ok(Number(outline.getAttribute("stroke-width")) < 1.5);
    assert.equal(vertices.length, 3);
    for (const [i, expected] of [63, 76, 92, 38, 21].entries()) {
      const [label, score] = metrics[i].querySelectorAll("text");
      assert.equal(label.textContent, labels[i]);
      assert.equal(parseFloat(score.textContent), expected);
      if (i >= 3) {
        assert.match(score.textContent, /% ↑$/);
        continue;
      }
      const region = coordinates(fills[i]);
      assert.equal(fills[i].getAttribute("fill"), label.getAttribute("fill"));
      assert.deepEqual(region[0], [160, 146]);
      assert.deepEqual(region[2], vertices[i]);
      assert.deepEqual(region[3], coordinates(fills[(i + 1) % 3])[1]);
      assert.deepEqual(
        vertices[i],
        [
          [160, 93.08],
          [242.08, 177.92],
          [60.64, 184.64],
        ][i],
      );
    }
    assert.match(metrics[4].querySelector("title").textContent, /-21.00%/);
    assert.match(metrics[3].querySelector("title").textContent, /38.00%/);
    assert.equal(chart.querySelectorAll("title").length, 2);
  }
});

test("support bars keep 30% and 20% scales even if the personal scale expands", () => {
  const root = panel();
  for (const zh of [true, false])
    for (const fraction of [0, 0.2, 0.5, 1, 1.4]) {
      const values = [
        130,
        97,
        20,
        100 * (130 / 100 - 1) * fraction,
        100 * (1 - 80 / 100) * fraction,
      ];
      root.innerHTML = combatPowerHtml(
        { role: "shield", values, raw: values },
        zh,
      );
      const chart = root.querySelector("svg");
      for (const text of ["0–30%", "0–20%", "0 – 150"]) {
        assert.ok(chart.textContent.includes(text));
        assert.ok(chart.getAttribute("aria-label").includes(text));
      }
      for (const i of [3, 4]) {
        const item = chart.querySelector('[data-metric="' + i + '"]');
        const width = Number(
          item.querySelector(".mwi-power-bar").getAttribute("width"),
        );
        assert.equal(width, 310 * Math.min(1, fraction));
        const displayed = item.querySelectorAll("text")[1].textContent;
        assert.equal(parseFloat(displayed), Number(values[i].toFixed(2)));
        assert.equal(displayed.includes("↑"), fraction > 1);
      }
      assert.match(
        chart.querySelector('[data-metric="3"] .mwi-power-ghost').textContent,
        /30.24% ↑/,
      );
    }
});

test("hover shows all five comparisons and the signed difference without loading again", async () => {
  for (const zh of [true, false]) {
    const root = panel();
    let calls = 0;
    const load = async () => {
      calls++;
      return { ...result, role: "sword", values: [63.2, 38.5, 18.3, 12.6, 15] };
    };
    await mountCombatPower(root, null, { load, isZH: zh });
    const info = root.querySelector(".mwi-power-comparison");
    const ghosts = [...root.querySelectorAll(".mwi-power-ghost")];
    const items = [...root.querySelectorAll("[data-metric]")];
    const { Event } = root.ownerDocument.defaultView;
    assert.equal(ghosts.length, 7);
    assert.equal(items.length, 5);
    const visible = (state) =>
      assert.ok(
        ghosts.every(
          (el) =>
            el.getAttribute("visibility") === (state ? "visible" : "hidden"),
        ),
      );
    visible(false);
    const delta = ["+7.76", "−4.16", "+10.95", "−2.80", "−3.37"];
    for (const item of items) {
      item.dispatchEvent(new Event("pointerenter"));
      visible(true);
      const id = Number(item.dataset.metric);
      assert.ok(info.textContent.includes(delta[id]));
      assert.ok(
        info.textContent.endsWith(
          id >= 3 ? (zh ? "个百分点" : "pp") : zh ? "分" : "pts",
        ),
      );
      for (const number of ["55.44", "42.66", "7.35", "15.40%", "18.37%"])
        assert.ok(ghosts.some((g) => g.textContent.includes(number)));
      item.dispatchEvent(new Event("pointerleave"));
      visible(false);
    }
    assert.equal(calls, 1);
  }
});

test("mace compares actual healing to zero, even if the player equips a heal", () => {
  const root = panel();
  for (const h of [0, 19.17]) {
    const values = [54.52, 40.66, h, 17.43, 0];
    root.innerHTML = combatPowerHtml({ role: "mace", values, raw: values });
    const metric = root.querySelector('[data-metric="2"]');
    assert.equal(
      metric.querySelector(".mwi-power-ghost").textContent,
      "头部参考 0",
    );
    assert.ok(metric.dataset.delta.endsWith(h ? "+19.17 分" : "0.00 分"));
    assert.deepEqual(
      coordinates(root.querySelector("polygon.mwi-power-ghost"))[0],
      [160, 146],
    );
  }
});

test("tap, keyboard, Escape and pinning stay scoped to one score panel", async () => {
  const root = panel();
  const other = root.ownerDocument.createElement("div");
  root.after(other);
  const { KeyboardEvent, Event } = root.ownerDocument.defaultView;
  for (const target of [root, other])
    await mountCombatPower(target, null, { load: async () => result });
  const [a, b] = root.querySelectorAll("[data-metric]");
  const ghost = root.querySelector(".mwi-power-ghost");
  const press = (item, key) =>
    item.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const tap = () => a.dispatchEvent(new Event("click", { bubbles: true }));
  a.focus();
  assert.equal(ghost.getAttribute("visibility"), "visible");
  press(a, "Enter");
  assert.equal(a.getAttribute("aria-pressed"), "true");
  b.focus();
  assert.match(root.querySelector(".mwi-power-comparison").textContent, /防御/);
  b.blur();
  assert.match(root.querySelector(".mwi-power-comparison").textContent, /治疗/);
  press(b, "Escape");
  assert.equal(ghost.getAttribute("visibility"), "hidden");
  assert.equal(a.getAttribute("aria-pressed"), "false");
  tap();
  a.dispatchEvent(new Event("pointerleave"));
  assert.equal(ghost.getAttribute("visibility"), "visible");
  assert.equal(
    other.querySelector(".mwi-power-ghost").getAttribute("visibility"),
    "hidden",
  );
  tap();
  assert.equal(ghost.getAttribute("visibility"), "hidden");
  press(b, " ");
  assert.equal(b.getAttribute("aria-pressed"), "true");
});

test("a refreshed loadout keeps every class comparison while a class switch replaces all five", async () => {
  const root = panel();
  const render = (role, values) =>
    mountCombatPower(root, null, {
      refresh: true,
      load: async () => ({ role, values }),
    });
  const ghost = () =>
    [...root.querySelectorAll(".mwi-power-ghost")]
      .slice(1)
      .map((x) => x.outerHTML);
  await render("sword", result.values);
  const initial = ghost();
  const player = root
    .querySelector(".mwi-power-outline")
    .getAttribute("points");
  await render("sword", [119, 31, 0, 0, 20]);
  assert.deepEqual(ghost(), initial);
  assert.notEqual(
    root.querySelector(".mwi-power-outline").getAttribute("points"),
    player,
  );
  await render("sword", [79, 31, 0, 0, 20]);
  // Scale changes reposition the outline without changing the five numbers.
  assert.deepEqual(ghost().slice(1), initial.slice(1));
  assert.notEqual(ghost()[0], initial[0]);
  await render("bow", result.values);
  assert.ok(ghost().every((el, i) => el !== initial[i]));
  assert.match(root.textContent, /32.61% ↑/);
});

test("hidden or incomplete builds cannot produce a chart or placeholder scores", async () => {
  const root = panel();
  for (const response of [
    undefined,
    { error: "hidden" },
    { error: "weapon" },
    { error: "unsupported" },
    { error: "missing" },
    { error: "failed" },
    { ...result, role: "<img>" },
    { ...result, values: [1, 2, NaN, 4, 5] },
    { ...result, values: [1, 2, null, 4, 5] },
    { ...result, values: [1, 2, 3, 4] },
    { ...result, values: [1, 2, Infinity, 4, 5] },
  ]) {
    root.innerHTML = combatPowerHtml(response);
    assert.equal(root.querySelector("svg, img"), null);
    assert.ok(root.querySelector('[role="status"]').textContent);
  }
  let called = 0;
  await mountCombatPower(
    root,
    { hideWearableItems: true },
    { load: () => called++ },
  );
  assert.equal(called, 0);
  assert.match(root.textContent, /装备已隐藏/);
});

test("reopening shares pending and complete results, progress updates only the status", async () => {
  const root = panel();
  const profile = { id: 1 };
  const task = Promise.withResolvers();
  let calls = 0;
  const load = (source, progress) => {
    calls++;
    assert.equal(source, profile);
    progress({ percent: 65.4 });
    return task.promise;
  };
  const first = mountCombatPower(root, profile, { load });
  assert.equal(root.getAttribute("aria-busy"), "true");
  assert.match(root.textContent, /正在模拟战斗… 65%/);
  assert.equal(first, mountCombatPower(root, profile, { load }));
  task.resolve(result);
  await first;
  assert.equal(root.hasAttribute("aria-busy"), false);
  const chart = root.querySelector("svg");
  assert.ok(chart);
  await mountCombatPower(root, profile, { load });
  assert.equal(calls, 1);
  const second = mountCombatPower(root, profile, { load, refresh: true });
  assert.equal(root.querySelector("svg"), chart);
  await second;
  assert.equal(calls, 2);
  assert.equal(root.querySelector("svg"), chart);
  const changed = mountCombatPower(root, profile, {
    load: async () => ({ ...result, role: "sword" }),
    refresh: true,
  });
  assert.equal(root.querySelector("svg"), chart);
  await changed;
  assert.match(root.textContent, /剑/);
});

test("profile and character switches ignore stale loads and stale progress", async () => {
  const root = panel();
  const first = Promise.withResolvers();
  let progress;
  const pending = mountCombatPower(root, null, {
    load: (_profile, report) => {
      progress = report;
      return first.promise;
    },
    key: "a",
  });
  const next = mountCombatPower(root, null, {
    load: async () => ({ ...result, role: "mace" }),
    key: "b",
  });
  progress({ percent: 95 });
  assert.doesNotMatch(root.textContent, /95%/);
  await next;
  first.resolve(result);
  await pending;
  assert.match(root.textContent, /锤/);
  const replacing = mountCombatPower(root, null, {
    load: async () => result,
    key: "c",
    refresh: true,
  });
  assert.equal(root.querySelector("svg"), null);
  clearCombatPower(root);
  await replacing;
  assert.equal(root.childElementCount, 0);
});

test("disconnected panels discard completed loads and failed loads can be retried", async () => {
  const root = panel();
  const props = { load: async () => result, isZH: false };
  const first = mountCombatPower(root, null, props);
  root.remove();
  await first;
  assert.equal(root.querySelector("svg"), null);
  root.ownerDocument.body.append(root);
  await mountCombatPower(root, null, {
    isZH: false,
    load: () => {
      throw new Error("bad");
    },
  });
  assert.match(root.textContent, /Simulation failed/);
  await mountCombatPower(root, null, props);
  assert.match(root.textContent, /Crossbow/);
  assert.match(root.textContent, /Top reference/);
  assert.doesNotMatch(root.innerHTML, /Top build|template value/i);
});
