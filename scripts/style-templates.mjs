import { readFile } from "node:fs/promises";
import path from "node:path";
import { transformSync } from "esbuild";
import { parse } from "espree";

// Only these template literals contain complete style sheets. Other strings
// (HTML, snippets, runtime user styles) must not go through the CSS parser.
export const styleOwners = new Map([
  ["inventory.js", "addInventorySummaryStyles"],
  ["production-profit-panel.js", "addStyles"],
  ["settings-and-notifications.js", "addSettingsStyles"],
  ["tasks.js", "addStyles"],
  ["asset-history/30-panel.js", "addStyles"],
]);

export function findStyleTemplate(source, owner) {
  const ast = parse(source, { sourceType: "module", ecmaVersion: "latest" });
  const fn = ast.body.find(
    (node) => node.type === "FunctionDeclaration" && node.id.name === owner,
  );
  return fn?.body.body
    .map((stmt) => stmt.expression)
    .find(
      (expr) =>
        expr?.type === "AssignmentExpression" &&
        expr.operator === "=" &&
        expr.left.object?.name === "style" &&
        expr.left.property?.name === "textContent" &&
        expr.right.type === "TemplateLiteral",
    )?.right;
}

export function compactStyleTemplate(source, owner) {
  const node = findStyleTemplate(source, owner);
  if (!node) return source;
  const raw = source.slice(node.start + 1, node.end - 1);
  // Keep JavaScript escaping and all dynamic expressions byte-for-byte. A
  // future template with escapes, comments or an unsafe marker stays verbatim.
  if (raw.includes("\\") || raw.includes("/*") || raw.includes("mwistylehole"))
    return source;
  const holes = [];
  let input = node.quasis[0].value.raw;
  for (const [index, next] of node.quasis.slice(1).entries()) {
    holes.push(source.slice(node.quasis[index].end - 2, next.start + 1));
    input += "mwistylehole" + index + "x" + next.value.raw;
  }
  let result;
  try {
    result = transformSync(input, {
      loader: "css",
      minifyWhitespace: true,
      minifySyntax: false,
      legalComments: "inline",
      logLevel: "silent",
    });
  } catch {
    return source;
  }
  if (result.warnings.length || /[\\`]|\$\{/.test(result.code)) return source;
  let count = 0;
  let valid = true;
  const compact = result.code
    .trim()
    .replace(/mwistylehole(\d+)x/g, (_, index) => {
      if (+index !== count) valid = false;
      return holes[count++];
    });
  if (!valid || count !== holes.length || compact.length >= raw.length)
    return source;
  return source.slice(0, node.start + 1) + compact + source.slice(node.end - 1);
}

export function styleTemplatesPlugin(root) {
  const dir = path.join(root, "src/features");
  return {
    name: "style-templates",
    setup(context) {
      context.onLoad(
        { filter: /[\\/]features[\\/].*\.js$/ },
        async ({ path: file }) => {
          const owner = styleOwners.get(
            path.relative(dir, file).split(path.sep).join("/"),
          );
          if (!owner) return;
          return {
            loader: "js",
            contents: compactStyleTemplate(await readFile(file, "utf8"), owner),
          };
        },
      );
    },
  };
}
