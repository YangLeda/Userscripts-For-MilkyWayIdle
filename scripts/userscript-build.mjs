import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { build } from "esbuild";
import LZString from "lz-string";
import { format } from "prettier";
import { styleTemplatesPlugin } from "./style-templates.mjs";

export const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export async function getProductionBanner() {
  return (
    await readFile(path.join(projectRoot, "src/userscript-banner.txt"), "utf8")
  ).trimEnd();
}

export async function getDevelopmentBanner() {
  return (await getProductionBanner())
    .replace(/^\/\/ @resource\s+mwiCombat .*\n/m, "")
    .replace(/^\/\/ @grant\s+GM_getResourceText\n/m, "")
    .replace(/^\/\/ @name\s+MWITools$/m, "// @name         MWITools (dev)")
    .replace(
      /^\/\/ @namespace\s+.*$/m,
      "// @namespace    https://fishingidle.com/mwitools-dev",
    );
}

export function compressMarketBackup(source) {
  const normalized = JSON.stringify(JSON.parse(source));
  const compressed = LZString.compressToBase64(normalized);
  if (!compressed) throw new Error("Failed to compress the market backup");
  return compressed;
}

// The source stays readable. Never include the old bodies a second time.
export function packAnnouncements(releases) {
  if (new Set(releases.map((item) => item.id)).size !== releases.length) {
    throw Error("Duplicate announcement ID");
  }
  const history = releases.slice(2);
  const items = releases.map((item, index) => {
    if (index < 2) return item;
    const { body, ...summary } = item;
    if (Object.keys(body).sort().join() !== "en,zh") {
      throw Error("Unexpected announcement language for " + item.id);
    }
    return summary;
  });
  const archive = {};
  for (const language of ["zh", "en"]) {
    const byId = Object.fromEntries(
      history.map((item) => [item.id, item.body[language]]),
    );
    archive[language] = LZString.compressToBase64(JSON.stringify(byId));
  }
  return { items, archive };
}

function compressedDataPlugin() {
  return {
    name: "compressed-data",
    setup(buildContext) {
      buildContext.onLoad(
        { filter: /[\\/]opinion-center[\\/]announcement-data\.json$/ },
        async ({ path: file }) => ({
          contents: JSON.stringify(
            packAnnouncements(JSON.parse(await readFile(file, "utf8"))),
          ),
          loader: "json",
        }),
      );
      buildContext.onLoad(
        { filter: /[\\/]market-backup\.json$/ },
        async ({ path: filePath }) => ({
          contents: `export default ${JSON.stringify(
            compressMarketBackup(await readFile(filePath, "utf8")),
          )};`,
          loader: "js",
        }),
      );
    },
  };
}

// Avoid putting the engine in the size-limited installer. Only replace the
// local JSON if the metadata pins the exact same content and revision.
function combatSnapshotPlugin(banner) {
  return {
    name: "combat-snapshot",
    setup(context) {
      const asset = banner.match(
        /^\/\/ @resource\s+mwiCombat (\S+)#sha256-(\S+)$/m,
      );
      if (!asset) return;
      context.onLoad(
        { filter: /[\\/]combat-power[\\/]snapshot\.json$/ },
        async ({ path: file }) => {
          const hash = createHash("sha256")
            .update(await readFile(file))
            .digest("base64");
          if (
            hash !== asset[2] ||
            !/\/[0-9a-f]{40}\/src\/features\/combat-power\/snapshot\.json$/.test(
              asset[1],
            )
          )
            throw Error(
              "Pin the current mwiCombat snapshot revision and SHA-256 in userscript-banner.txt",
            );
          return { contents: JSON.stringify({ hash }), loader: "json" };
        },
      );
    },
  };
}

export async function buildUserscript({ banner, outfile }) {
  await build({
    absWorkingDir: projectRoot,
    entryPoints: ["src/main.js"],
    outfile,
    bundle: true,
    format: "iife",
    target: ["chrome100"],
    charset: "utf8",
    minify: false,
    minifySyntax: true,
    keepNames: false,
    sourcemap: false,
    legalComments: "inline",
    treeShaking: true,
    plugins: [
      compressedDataPlugin(),
      combatSnapshotPlugin(banner),
      styleTemplatesPlugin(projectRoot),
    ],
    loader: { ".png": "dataurl" },
    banner: { js: banner },
  });
  // Tabs keep the standalone source readable while leaving room below the
  // hosting size limit. Parse-aware formatting preserves literals and licenses.
  await writeFile(
    outfile,
    await format(await readFile(outfile, "utf8"), {
      parser: "babel",
      useTabs: true,
      printWidth: banner.includes("@resource") ? 240 : 120,
    }),
  );
}
