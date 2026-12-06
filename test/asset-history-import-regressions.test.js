import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

import {
  ASSET_HISTORY_STORAGE_KEY,
  AssetHistoryStore,
} from "../src/features/asset-history/10-store.js";

function storageFor(hostname) {
  return new JSDOM("", { url: `https://${hostname}/` }).window.localStorage;
}

function components(inventory) {
  return {
    equipment: 0,
    inventory,
    marketListings: 0,
    houses: 0,
    abilities: 0,
    nonTradableTokens: 0,
    shrine: 0,
  };
}

function snapshot(day, inventory) {
  return {
    characterId: "7",
    server: "production",
    complete: true,
    recordedAt: `${day}T12:00:00Z`,
    values: components(inventory),
  };
}

test("an old CN export merges into the same character on production", () => {
  const cn = new AssetHistoryStore(storageFor("milkywayidlecn.com"));
  const original = new AssetHistoryStore(storageFor("www.milkywayidle.com"));
  cn.record(snapshot("2026-11-25", 200), "china:7");
  original.record(snapshot("2026-11-24", 100), "production:7");
  assert.equal(
    original.importBackup(cn.exportBackup(), {
      scopeKey: "production:7",
    }),
    1,
  );
  assert.deepEqual(
    original.list("production:7").map(([day]) => day),
    ["2026-11-24", "2026-11-25"],
  );
  assert.throws(
    () =>
      original.importBackup(cn.exportBackup(), {
        mode: "replace",
        scopeKey: "test:7",
      }),
    /does not contain|没有当前角色/,
  );
});

test("missing role in replacement backup leaves current history intact", () => {
  const current = new AssetHistoryStore(storageFor("www.milkywayidle.com"));
  const other = new AssetHistoryStore(storageFor("milkywayidlecn.com"));
  current.record(snapshot("2026-11-25", 100), "production:7");
  other.record(snapshot("2026-11-25", 200), "china:8");
  assert.throws(
    () =>
      current.importBackup(other.exportBackup(), {
        mode: "replace",
        scopeKey: "production:7",
      }),
    /does not contain|没有当前角色/,
  );
  assert.equal(current.list("production:7")[0][1].values.total, 100);
});

test("merging a complete MWITools backup reads asset history without applying other settings", () => {
  const originalStorage = storageFor("www.milkywayidle.com");
  const original = new AssetHistoryStore(originalStorage);
  const cn = new AssetHistoryStore(storageFor("milkywayidlecn.com"));
  originalStorage.setItem("MWITools_settings_v2", "current settings");
  original.record(snapshot("2026-11-24", 100), "production:7");
  cn.record(snapshot("2026-11-25", 200), "china:7");
  const imported = original.importBackup(
    {
      __mwitools_backup__: true,
      version: 1,
      environment: "live",
      data: {
        [`record:${encodeURIComponent(ASSET_HISTORY_STORAGE_KEY)}:%5B%5D`]: {
          type: "value",
          value: cn.exportBackup().data,
        },
        "local:MWITools_settings_v2": '"old settings"',
      },
    },
    { mode: "merge", scopeKey: "production:7" },
  );
  assert.equal(imported, 1);
  assert.equal(original.list("production:7").length, 2);
  assert.equal(
    originalStorage.getItem("MWITools_settings_v2"),
    "current settings",
  );
});

test("a manual asset edit remains after a second tab records and reloads", () => {
  const storage = storageFor("www.milkywayidle.com");
  const first = new AssetHistoryStore(storage);
  const second = new AssetHistoryStore(storage);
  const scope = "production:7";
  first.record(snapshot("2026-11-25", 100), scope);
  first.updateDay("2026-11-25", components(350), scope);
  assert.equal(second.record(snapshot("2026-11-25", 110), scope), false);
  const reloaded = new AssetHistoryStore(storage);
  assert.equal(reloaded.list(scope)[0][1].values.total, 350);
});
