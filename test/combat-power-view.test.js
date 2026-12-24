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
  const chart = root.querySelector("svg[role=img]");
  assert.match(
    chart.getAttribute("aria-label"),
    /弩 · 治疗 0 · 防御 72.47 · 防御辅助 0% · 进攻辅助 14.05% · 攻击 110.20/,
  );
  assert.equal(chart.querySelectorAll("circle").length, 0);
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
  const center = [153, 119];
  assert.deepEqual(
    coordinates(root.querySelector(".mwi-power-outline")),
    Array(5).fill(center),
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
  assert.ok(vertices[0][1] < 119);
  assert.deepEqual(vertices.slice(1, 4), [center, center, center]);
  assert.ok(
    Math.abs(
      Math.hypot(vertices[4][0] - 153, vertices[4][1] - 119) / 76 - 126 / 150,
    ) < 0.00001,
  );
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

test("personal offense and defense sit above the matching support axes in both languages", () => {
  const root = panel();
  for (const isZH of [true, false]) {
    const values = [92, 76, 63, 38, 21];
    root.innerHTML = combatPowerHtml(
      { ...result, values, raw: [92, 76, 63, 38, -21] },
      isZH,
    );
    const chart = root.querySelector("svg");
    const labels = isZH
      ? ["治疗", "防御", "防御辅助", "进攻辅助", "攻击"]
      : [
          "Healing",
          "Defense",
          "Defensive support",
          "Offensive support",
          "Attack",
        ];
    const captions = [...chart.querySelectorAll("g[transform]")];
    const outline = chart.querySelector("polygon.mwi-power-outline");
    const vertices = coordinates(outline);
    const fills = [...chart.querySelectorAll("polygon[fill-opacity]")].slice(
      -5,
    );
    assert.equal(new Set(fills.map((p) => p.getAttribute("fill"))).size, 5);
    assert.equal(chart.querySelector("circle"), null);
    assert.ok(Number(outline.getAttribute("stroke-width")) < 1.5);
    for (const [i, expected] of [63, 76, 21, 38, 92].entries()) {
      const [label, score] = captions[i].querySelectorAll("text");
      assert.equal(label.textContent, labels[i]);
      assert.equal(parseFloat(score.textContent), expected);
      if (i === 2 || i === 3) assert.match(score.textContent, /% ↑$/);
      const region = coordinates(fills[i]);
      assert.equal(fills[i].getAttribute("fill"), label.getAttribute("fill"));
      assert.deepEqual(region[0], [153, 119]);
      assert.deepEqual(region[2], vertices[i]);
      assert.deepEqual(region[3], coordinates(fills[(i + 1) % 5])[1]);
      const x = vertices[i][0] - 153;
      const y = vertices[i][1] - 119;
      assert.equal(
        Math.round((Math.hypot(x, y) * 100) / 76),
        i === 2 || i === 3 ? 100 : expected,
      );
      assert.equal(Math.sign(x), [0, 1, 1, -1, -1][i]);
      assert.equal(Math.sign(y), [-1, -1, 1, 1, -1][i]);
    }
    assert.match(captions[2].querySelector("title").textContent, /-21.00%/);
    assert.match(captions[3].querySelector("title").textContent, /38.00%/);
    assert.equal(chart.querySelectorAll("title").length, 2);
  }
});

test("support axes use fixed 30% and 20% rims even when a personal score exceeds 100", () => {
  const root = panel();
  for (const zh of [true, false]) {
    for (const fraction of [0, 0.2, 0.5, 1, 1.4]) {
      // Real DPS ratios can represent a gain of exactly 30% as 30.000000000000004.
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
      const vertices = coordinates(chart.querySelector(".mwi-power-outline"));
      for (const [i, m] of [
        [2, 4],
        [3, 3],
      ]) {
        const [x, y] = vertices[i];
        const expected = Math.min(1, fraction);
        assert.ok(
          Math.abs(Math.hypot(x - 153, y - 119) / 76 - expected) < 1e-5,
        );
        const caption = chart.querySelectorAll("g[transform]")[i];
        const displayed = caption.querySelectorAll("text")[1].textContent;
        assert.equal(parseFloat(displayed), Number(values[m].toFixed(2)));
        assert.equal(displayed.includes("↑"), fraction > 1);
      }
    }
  }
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
});
