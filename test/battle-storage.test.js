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

const activeKey = "kikimeter:active:v2";
const liveOrigin = "https://www.milkywayidle.com";

test("the exact UTF-8 GM envelope is checked before evicting the active session", () => {
  for (const delta of [-1, 0, 1]) {
    const gm = new Map();
    const store = createBattleStorage(createHost(liveOrigin, gm));
    const active = { label: '牛🐮\n"\\\ud800', padding: "" };
    const expected = {
      version: 1,
      revision: 1,
      checkedOrigins: [],
      environments: { live: { head: null, data: { [activeKey]: active } } },
    };
    const envelope = () =>
      new globalThis.TextEncoder().encode(
        JSON.stringify({ [BATTLE_STORAGE_KEY]: expected }),
      ).length;
    active.padding = "x".repeat(MAX_BATTLE_STORAGE_BYTES + delta - envelope());
    assert.equal(envelope(), MAX_BATTLE_STORAGE_BYTES + delta);
    const raw = JSON.stringify(active);
    store.setItem(activeKey, raw);
    if (delta > 0) delete expected.environments.live.data[activeKey];
    assert.deepEqual(gm.get(BATTLE_STORAGE_KEY), expected);
    assert.equal(store.status().bytes, envelope());
    assert.equal(store.getItem(activeKey), delta > 0 ? null : raw);
  }
});

test("a normal active save uses two whole serializations, retaining the preflight and verified readback", (t) => {
  const host = createHost(liveOrigin, new Map());
  const store = createBattleStorage(host);
  store.setHead(head(battle("saved", "03", false, "some prior history")));
  const read = t.mock.method(host, "GM_getValue");
  const write = t.mock.method(host, "GM_setValue");
  const stringify = JSON.stringify;
  let count = 0;
  t.mock.method(JSON, "stringify", (arg, ...rest) => {
    if (arg?.environments || arg?.[BATTLE_STORAGE_KEY]) count++;
    return stringify(arg, ...rest);
  });
  store.setItem(activeKey, '{"damage":20}');
  assert.equal(count, 2);
  assert.equal(read.mock.callCount(), 3);
  assert.equal(write.mock.callCount(), 1);
});

test("a stale draft retries with the other tab's update and leaves the original object intact", () => {
  const initial = {
    version: 1,
    revision: 3,
    checkedOrigins: [],
    environments: {
      live: { head: null, data: { [activeKey]: { damage: 10 } } },
    },
  };
  const before = globalThis.structuredClone(initial);
  let stored = initial,
    reads = 0,
    writes = 0;
  const store = createBattleStorage({
    GM_getValue() {
      if (++reads === 2)
        stored = { ...stored, revision: 4, checkedOrigins: [liveOrigin] };
      return stored;
    },
    GM_setValue(key, next) {
      writes++;
      stored = next;
    },
  });
  store.setItem(activeKey, '{"damage":20}');
  assert.equal(reads, 5);
  assert.equal(writes, 1);
  assert.deepEqual(initial, before);
  assert.deepEqual(stored.checkedOrigins, [liveOrigin]);
  assert.equal(stored.revision, 5);
  assert.equal(stored.environments.live.data[activeKey].damage, 20);
});

test("eviction detaches both environments, retries failed writes and notifies only after verification", () => {
  const initial = {
    version: 1,
    revision: 2,
    checkedOrigins: [],
    environments: {
      live: {
        data: {},
        head: head(battle("old favorite", "01", true, "x".repeat(280000))),
      },
      test: {
        data: {},
        head: head(battle("newer", "02", false, "x".repeat(240000))),
      },
    },
  };
  const before = globalThis.structuredClone(initial);
  let stored = initial,
    writes = 0,
    reads = 0;
  const reports = [];
  const store = createBattleStorage({
    GM_getValue() {
      reads++;
      return stored;
    },
    GM_setValue(key, value) {
      if (++writes === 2) stored = value;
    },
    console: { warn: (_, removed) => reports.push(removed) },
  });
  store.setItem(activeKey, '{"damage":20}');
  assert.equal(reads, 6);
  assert.equal(writes, 2);
  assert.deepEqual(initial, before);
  assert.deepEqual(reports, [{ history: 1, favorites: 0 }]);
  assert.deepEqual(stored.environments.live.data, {});
  assert.deepEqual(
    stored.environments.live.head,
    initial.environments.live.head,
  );
  assert.deepEqual(stored.environments.test.head.entries, []);
  assert.equal(
    stored.environments.test.head.removedThrough,
    Date.parse("2026-11-02T00:00:00Z"),
  );
});

test("a mismatched readback at the correct revision exhausts three attempts", () => {
  let reads = 0,
    writes = 0,
    stored;
  const store = createBattleStorage({
    GM_getValue(key, fallback) {
      reads++;
      return stored ?? fallback;
    },
    GM_setValue(key, value) {
      writes++;
      stored = globalThis.structuredClone(value);
      delete stored.environments.live.data[activeKey];
    },
  });
  assert.throws(
    () => store.setItem(activeKey, '{"heal":10}'),
    /verification failed|写入校验失败/,
  );
  assert.equal(reads, 9);
  assert.equal(writes, 3);
});

test("bad data cannot bypass the budget or corrupt the previous in-memory snapshot", () => {
  const store = createBattleStorage({});
  store.setItem(activeKey, '{"count":1}');
  const before = store.snapshot();
  const circular = {};
  circular.self = circular;
  assert.throws(() => store.setItem(activeKey, circular), TypeError);
  assert.throws(
    () => store.restore({ ...before, extra: "牛".repeat(200000) }),
    RangeError,
  );
  assert.deepEqual(store.snapshot(), before);
  store.setItem(activeKey, "invalid-json");
  assert.equal(store.getItem(activeKey), null);
  assert.equal(battleStorageBytes(undefined), 2);
});
