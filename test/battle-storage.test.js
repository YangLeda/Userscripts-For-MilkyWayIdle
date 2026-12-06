import assert from "node:assert/strict";
import test from "node:test";

import {
  BATTLE_STORAGE_KEY,
  MAX_BATTLE_STORAGE_BYTES,
  battleStorageBytes,
  createBattleStorage,
} from "../src/core/battle-storage.js";

function createHost(origin, gm, entries = {}) {
  const local = new Map(Object.entries(entries));
  return {
    local,
    location: { origin, hostname: new URL(origin).hostname },
    localStorage: {
      get length() {
        return local.size;
      },
      key: (index) => [...local.keys()][index],
      getItem: (key) => local.get(key) ?? null,
      removeItem: (key) => local.delete(key),
    },
    GM_getValue: (key, fallback) =>
      gm.has(key) ? globalThis.structuredClone(gm.get(key)) : fallback,
    GM_setValue: (key, value) => gm.set(key, globalThis.structuredClone(value)),
    GM_listValues: () => [...gm.keys()],
    GM_deleteValue: (key) => gm.delete(key),
  };
}

const battle = (id, day, favorite, payload) => ({
  id,
  endedAt: `2026-11-${day}T00:00:00Z`,
  favorite,
  payload,
});
const head = (...entries) => ({ version: 1, entries, removedThrough: 0 });

test("live and test share the same UTF-8 budget and retain favorites first", () => {
  const gm = new Map();
  const live = createBattleStorage(
    createHost("https://www.milkywayidle.com", gm),
  );
  const testServer = createBattleStorage(
    createHost("https://test.milkywayidle.com", gm),
  );
  live.setHead(
    head(
      battle("favorite-live", "03", true, "牛".repeat(80_000)),
      battle("nonfavorite-live", "05", false, "x".repeat(85_000)),
    ),
  );
  testServer.setItem(
    "kikimeter:active:v2",
    JSON.stringify({ payload: "x".repeat(90_000) }),
  );
  testServer.setHead(
    head(battle("favorite-test", "04", true, "🐮".repeat(60_000))),
  );
  assert.deepEqual(
    live.getHead().entries.map(({ id }) => id),
    ["favorite-live"],
  );
  assert.equal(testServer.getItem("kikimeter:active:v2"), null);
  assert.equal(testServer.getHead().entries[0].id, "favorite-test");
  assert.ok(
    battleStorageBytes(gm.get(BATTLE_STORAGE_KEY)) <= MAX_BATTLE_STORAGE_BYTES,
  );
  assert.deepEqual([...gm.keys()], [BATTLE_STORAGE_KEY]);

  testServer.setHead(
    head(battle("larger-test", "06", true, "x".repeat(295_000))),
  );
  assert.equal(testServer.getHead().entries[0].id, "larger-test");
  assert.equal(live.getHead().entries.length, 0);
  assert.ok(live.getHead().removedThrough > 0);
  assert.equal(testServer.status().lastRemoval.favorites, 1);
});

test("lazy origin cleanup migrates legacy records without retaining duplicates", async () => {
  const gm = new Map();
  const firstHost = createHost("https://www.milkywayidle.com", gm, {
    "kikimeter:history:v1": JSON.stringify([
      { date: "2026-11-01", teamDamage: 100, durationSeconds: 9 },
    ]),
    "kikimeter:player-cache:v1": JSON.stringify([{ data: true }]),
    script_settingsMap: "untouched",
  });
  const first = createBattleStorage(firstHost);
  await first.maintain();
  const [record] = first.getHead().entries;
  assert.equal(record.fragments[0].durationMs, 9000);
  assert.equal(record.schemaVersion, 2);
  assert.deepEqual(
    [...firstHost.local.entries()],
    [["script_settingsMap", "untouched"]],
  );
  assert.ok(
    first.status().uncheckedOrigins.includes("https://www.milkywayidlecn.com"),
  );

  const laterHost = createHost("https://www.milkywayidlecn.com", gm, {
    "kikimeter:history:v2": JSON.stringify([battle("second", "02", false, "")]),
  });
  const later = createBattleStorage(laterHost);
  await later.maintain();
  assert.deepEqual(
    later.getHead().entries.map(({ id }) => id),
    ["second", record.id],
  );
  assert.equal(laterHost.local.size, 0);
  assert.ok(
    !later.status().uncheckedOrigins.includes("https://www.milkywayidlecn.com"),
  );
});

test("with no GM storage, persistent legacy data is retained and new writes stay in memory", async () => {
  const host = createHost("https://www.milkywayidle.com", new Map(), {
    "kikimeter:history:v2": JSON.stringify([battle("old", "02", false, "")]),
  });
  delete host.GM_getValue;
  delete host.GM_setValue;
  const store = createBattleStorage(host);
  await store.maintain();
  assert.equal(store.getHead().entries[0].id, "old");
  store.setHead(head(battle("new", "03", false, "")));
  assert.equal(store.getHead().entries[0].id, "new");
  assert.match(host.local.get("kikimeter:history:v2"), /"old"/);
  assert.equal(store.status().persistent, false);
});

test("simulator reads the latest battle across environments while game pages stay isolated", () => {
  const gm = new Map();
  const live = createBattleStorage(
    createHost("https://www.milkywayidle.com", gm),
  );
  const testServer = createBattleStorage(
    createHost("https://test.milkywayidle.com", gm),
  );
  const simulator = createBattleStorage(
    createHost("https://shykai.github.io", gm),
  );
  live.setItem("new_battle", '{"type":"live"}');
  testServer.setItem("new_battle", '{"type":"test"}');
  assert.equal(live.getItem("new_battle"), '{"type":"live"}');
  assert.equal(testServer.getItem("new_battle"), '{"type":"test"}');
  assert.equal(simulator.getItem("new_battle"), '{"type":"test"}');
});
