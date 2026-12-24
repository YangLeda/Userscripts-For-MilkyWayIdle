import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { transformSync } from "esbuild";
import {
  compactStyleTemplate,
  findStyleTemplate,
  styleOwners,
} from "../scripts/style-templates.mjs";

function renderTemplate(source, node, color) {
  // Use realistic ID, selector, literal and numeric placeholders, retaining
  // all expression boundaries. No JavaScript from the source is evaluated.
  const values = {
    "runtime.config.SCRIPT_COLOR_MAIN": color,
    "TASK_FILTER_LOCK_HOLD_MS - TASK_FILTER_LOCK_FEEDBACK_DELAY_MS": "500",
    REROLL_OPTIONS_SELECTOR: '[class*="RandomTask_rerollOptionsContainer"]',
    TASK_SELECTOR:
      'div[class*="RandomTask_randomTask"]:not([data-mwitools-task-mirror="true"])',
  };
  const rendered = node.quasis.map((q) => q.value.cooked);
  for (const [i, expr] of node.expressions.entries()) {
    const key = source.slice(expr.start, expr.end);
    rendered[i] += values[key] ?? "mwi-" + key.toLowerCase();
  }
  const result = transformSync(rendered.join(""), {
    loader: "css",
    minifyWhitespace: true,
    minifySyntax: false,
    logLevel: "silent",
  });
  assert.deepEqual(result.warnings, []);
  return result.code;
}

test("five shipped style sheets keep selectors, variables and expressions in both colors", async () => {
  const bundle = await readFile(
    new URL("../MWITools.js", import.meta.url),
    "utf8",
  );
  assert.equal(styleOwners.size, 5);
  for (const [name, owner] of styleOwners) {
    const before = await readFile(
      new URL("../src/features/" + name, import.meta.url),
      "utf8",
    );
    const after = compactStyleTemplate(before, owner);
    assert.ok(after.length < before.length, name);
    const a = findStyleTemplate(before, owner);
    const b = findStyleTemplate(after, owner);
    assert.equal(before.slice(0, a.start), after.slice(0, b.start));
    assert.equal(before.slice(a.end), after.slice(b.end));
    assert.deepEqual(
      b.expressions.map((x) => after.slice(x.start, x.end)),
      a.expressions.map((x) => before.slice(x.start, x.end)),
    );
    for (const color of ["green", "orange"]) {
      assert.equal(
        renderTemplate(before, a, color),
        renderTemplate(after, b, color),
        name,
      );
    }
    const longest = b.quasis
      .map((x) => x.value.raw)
      .sort((a, b) => b.length - a.length)[0];
    assert.ok(bundle.includes(longest), name);
  }
});
test("unrecognized or ambiguous templates stay readable and unchanged", () => {
  for (const css of [
    "/* license */ .x {display:block}",
    ".x { color:mwistylehole0x }",
    '.x::after{content:"\\\\a"}',
  ]) {
    const template =
      "function addStyles(){style.textContent=\u0060" + css + "\u0060}";
    assert.equal(compactStyleTemplate(template, "addStyles"), template);
  }
  const html =
    "function addStyles(){el.innerHTML=\u0060<span> Hello </span>\u0060}";
  assert.equal(compactStyleTemplate(html, "addStyles"), html);
});
