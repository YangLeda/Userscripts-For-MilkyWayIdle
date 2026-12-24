import { boundDpsHistory, DPS_HISTORY_KEY } from "./bounded-dps-history.js";
import { runtime } from "./runtime.js";

export const BATTLE_STORAGE_KEY = "MWITools_battle_store_v1";
export const MAX_BATTLE_STORAGE_BYTES = 500_000;
export const BATTLE_CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const ORIGINS = [
  "https://www.milkywayidle.com",
  "https://test.milkywayidle.com",
  "https://www.milkywayidlecn.com",
  "https://milkywayidlecn.com",
];
export const isBattleGameOrigin = (origin) => ORIGINS.includes(origin);
const LEGACY_HISTORY_KEY = "kikimeter:history:v1";
const clone = (value) => JSON.parse(JSON.stringify(value));
const parse = (value) => {
  try {
    return typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    return null;
  }
};
const time = (entry) =>
  Date.parse(entry?.endedAt ?? entry?.date ?? entry?.startedAt) || 0;
const entryId = (entry) =>
  String(
    entry?.id || entry?.combatKey || entry?.date || entry?.startedAt || "",
  );

function upgradeLegacyHistory(entries) {
  return entries
    .filter((entry) => entry && typeof entry === "object")
    .map((entry, index) => ({
      ...entry,
      schemaVersion: 2,
      id: "legacy-" + (entry.date || index),
      type: entry.type || "combat",
      characterId: "legacy",
      combatKey: "legacy-" + index,
      startedAt: entry.date,
      endedAt: entry.date,
      durationMs: (entry.durationSeconds || 0) * 1000,
      fragments: [
        {
          reason: "旧版记录",
          startedAt: entry.date,
          endedAt: entry.date,
          durationMs: (entry.durationSeconds || 0) * 1000,
          teamDamage: entry.teamDamage || 0,
        },
      ],
    }));
}
export const isBattleDataKey = (key) =>
  key === "new_battle" ||
  /^kikimeter:(history|active|player-cache|class-debug|class-probe):/.test(key);
// The GM key, quotes and braces are part of the shared UTF-8 budget.
const serialize = (value) => JSON.stringify({ [BATTLE_STORAGE_KEY]: value });
const byteLength = (text) => new globalThis.TextEncoder().encode(text).length;
export function battleStorageBytes(value) {
  return byteLength(serialize(value));
}

// Active-session updates only replace data keys and top-level metadata. Keep
// the history read-only until the candidate has been serialized and detached.
// Never let a rejected write mutate a GM object or the in-memory fallback.
function dataDraft(value) {
  const record = (v) =>
    v && typeof v === "object" && !Array.isArray(v) && !v.toJSON;
  if (
    !record(value) ||
    !record(value.environments) ||
    !Number.isSafeInteger(value.revision ?? 0)
  )
    return clone(value);
  const environments = { ...value.environments };
  for (const [name, state] of Object.entries(environments)) {
    if (!record(state) || !record(state.data)) return clone(value);
    environments[name] = { ...state, data: { ...state.data } };
  }
  return { ...value, environments };
}

// One script-profile GM value owns both servers. No local or compatibility copy
// is written: otherwise a limit on the history array would not limit storage.
export function createBattleStorage(host = globalThis) {
  let memory = null;
  let cleanup = null;
  let lastRemoval = null;
  const environment = () =>
    String(host.location?.hostname ?? "").startsWith("test.") ? "test" : "live";
  const available = () =>
    typeof host.GM_getValue === "function" &&
    typeof host.GM_setValue === "function";
  const empty = () => ({
    version: 1,
    revision: 0,
    environments: {},
    checkedOrigins: [],
  });
  const source = () => {
    const value = available()
      ? host.GM_getValue(BATTLE_STORAGE_KEY, null)
      : memory;
    if (value && (value.version !== 1 || !value.environments))
      throw new TypeError("Invalid battle storage snapshot");
    return value || empty();
  };
  const read = () => clone(source());
  const part = (value, env) =>
    (value.environments[env] ??= { head: null, data: {} });
  const report = (removed) => {
    if (!removed.history && !removed.favorites) return;
    lastRemoval = removed;
    host.console?.warn?.(
      "[MWITools] Battle storage limit: removed records",
      removed,
    );
    if (typeof host.CustomEvent === "function")
      host.dispatchEvent?.(
        new host.CustomEvent("mwitools-battle-storage-cleaned", {
          detail: removed,
        }),
      );
  };
  function bound(value, checkHistory, draft) {
    const removed = { history: 0, favorites: 0 };
    const candidates = [];
    for (const state of Object.values(value.environments)) {
      state.data ??= {};
      if (checkHistory && state.head) {
        const original = state.head.entries;
        state.head.entries = boundDpsHistory(original);
        const kept = new Set(state.head.entries.map(entryId));
        for (const entry of original) {
          if (!kept.has(entryId(entry))) {
            state.head.removedThrough = Math.max(
              state.head.removedThrough || 0,
              time(entry),
            );
            removed[entry?.favorite ? "favorites" : "history"]++;
          }
        }
      }
    }
    let encoded = serialize(value);
    // Complete the JSON copy here rather than encoding the previous snapshot
    // separately. Eviction, if needed, must operate on a private snapshot.
    if (draft) value = JSON.parse(encoded)[BATTLE_STORAGE_KEY];
    if (byteLength(encoded) <= MAX_BATTLE_STORAGE_BYTES)
      return { value, encoded, removed };
    // Derived caches and recoverable active sessions yield to saved histories.
    for (const state of Object.values(value.environments)) {
      for (const key of Object.keys(state.data).sort(
        (a, b) => Number(a.includes("active")) - Number(b.includes("active")),
      )) {
        delete state.data[key];
        encoded = serialize(value);
        if (byteLength(encoded) <= MAX_BATTLE_STORAGE_BYTES)
          return { value, encoded, removed };
      }
    }
    for (const [env, state] of Object.entries(value.environments))
      for (const entry of state.head?.entries ?? [])
        candidates.push({ env, entry });
    candidates.sort(
      (a, b) =>
        Number(a.entry.favorite === true) - Number(b.entry.favorite === true) ||
        time(a.entry) - time(b.entry),
    );
    for (const { env, entry } of candidates) {
      const head = value.environments[env].head;
      head.entries = head.entries.filter((candidate) => candidate !== entry);
      head.removedThrough = Math.max(head.removedThrough || 0, time(entry));
      removed[entry.favorite ? "favorites" : "history"]++;
      encoded = serialize(value);
      if (byteLength(encoded) <= MAX_BATTLE_STORAGE_BYTES)
        return { value, encoded, removed };
    }
    throw new RangeError("Battle storage metadata exceeds its budget");
  }
  function write(candidate, { checkHistory, before, draft }) {
    const { value, encoded, removed } = bound(candidate, checkHistory, draft);
    if (available()) {
      if (
        before !== null &&
        (host.GM_getValue(BATTLE_STORAGE_KEY, null)?.revision ?? 0) !== before
      )
        return null;
      host.GM_setValue(BATTLE_STORAGE_KEY, value);
      if (serialize(host.GM_getValue(BATTLE_STORAGE_KEY, null)) !== encoded)
        return null;
    } else memory = draft ? value : JSON.parse(encoded)[BATTLE_STORAGE_KEY];
    report(removed);
    return value;
  }

  function mutate(update, { checkHistory = true, jsonData = true } = {}) {
    // History callbacks can mutate arbitrary nested records. Only defer the
    // deep copy for data operations with an already serialized input.
    const draft = !checkHistory && jsonData;
    for (let attempt = 0; attempt < 3; attempt++) {
      const value = draft ? dataDraft(source()) : read();
      const before = value.revision ?? 0;
      const result = update(value);
      // Read again immediately before storing to catch cross-tab changes while
      // preparing an update; synchronous GM has no atomic compare-and-swap.
      value.revision = before + 1;
      const committed = write(value, { before, checkHistory, draft });
      if (committed) return { committed, result };
    }
    throw new Error(
      runtime.config.isZH
        ? "战斗存储写入校验失败。"
        : "Battle storage snapshot verification failed",
    );
  }
  function inflate(records, path = [], childrenByPath = null) {
    if (!childrenByPath) {
      childrenByPath = new Map();
      for (const encoded of records.keys()) {
        const path = parse(encoded);
        if (!Array.isArray(path) || !path.length) continue;
        const parent = JSON.stringify(path.slice(0, -1));
        if (!childrenByPath.has(parent)) childrenByPath.set(parent, new Set());
        childrenByPath.get(parent).add(path.at(-1));
      }
    }
    const node = records.get(JSON.stringify(path));
    if (!node || node.deleted) return undefined;
    if (node.type === "value") return node.value;
    const children = childrenByPath.get(JSON.stringify(path)) ?? new Set();
    const result = {};
    for (const child of children) {
      if (["__proto__", "constructor", "prototype"].includes(child)) continue;
      const value = inflate(records, [...path, child], childrenByPath);
      if (value !== undefined) result[child] = value;
    }
    return node.type === "records"
      ? [...new Set([...(node.order ?? []), ...children])]
          .filter((key) => Object.hasOwn(result, key))
          .map((key) => result[key])
      : result;
  }
  function importLegacy(value) {
    const deletes = [];
    const names =
      typeof host.GM_listValues === "function" ? host.GM_listValues() : [];
    value.checkedLegacyEnvironments ??= [];
    for (const env of ["live", "test"]) {
      const state = part(value, env);
      const root = `MWITools_shared_v1:${env}:`;
      const prefix = `${root}record:${encodeURIComponent(DPS_HISTORY_KEY)}:`;
      const oldPrefix = `${root}record:${encodeURIComponent(LEGACY_HISTORY_KEY)}:`;
      const headKey = `${root}bounded:dps-history:v1`;
      const legacy = available() ? host.GM_getValue(headKey, null) : null;
      const fields = names.filter((key) => key.startsWith(prefix));
      const oldFields = names.filter((key) => key.startsWith(oldPrefix));
      const checked = value.checkedLegacyEnvironments.includes(env);
      if (!checked && !state.head && legacy?.entries) state.head = legacy;
      if (!checked && !state.head && fields.length) {
        const entries = inflate(
          new Map(
            fields.map((key) => [
              decodeURIComponent(key.slice(prefix.length)),
              host.GM_getValue(key),
            ]),
          ),
        );
        if (Array.isArray(entries))
          state.head = {
            version: 1,
            entries,
            removedThrough: 0,
            updatedAt: Date.now(),
          };
      }
      if (!checked && !state.head && oldFields.length) {
        const entries = inflate(
          new Map(
            oldFields.map((key) => [
              decodeURIComponent(key.slice(oldPrefix.length)),
              host.GM_getValue(key),
            ]),
          ),
        );
        if (Array.isArray(entries))
          state.head = {
            version: 1,
            entries: upgradeLegacyHistory(entries),
            removedThrough: 0,
            updatedAt: Date.now(),
          };
      }
      if (available() && typeof host.GM_listValues === "function" && !checked)
        value.checkedLegacyEnvironments.push(env);
      if (checked || state.head)
        deletes.push(
          headKey,
          ...fields,
          ...oldFields,
          ...names.filter(
            (key) =>
              key.startsWith(`${root}recovery:`) &&
              [DPS_HISTORY_KEY, LEGACY_HISTORY_KEY].some((candidate) =>
                key.includes(encodeURIComponent(candidate)),
              ),
          ),
        );
    }
    const origin = host.location?.origin;
    const local = ORIGINS.includes(origin) ? host.localStorage : null;
    const localDeletes = [];
    const keys = Array.from({ length: local?.length ?? 0 }, (_, index) =>
      local.key(index),
    );
    // Prefer the v2 snapshot when old and current aliases coexist.
    keys.sort(
      (a, b) => Number(b === DPS_HISTORY_KEY) - Number(a === DPS_HISTORY_KEY),
    );
    for (const key of keys) {
      if (!isBattleDataKey(key)) continue;
      const state = part(value, environment());
      if (!value.checkedOrigins.includes(origin)) {
        const legacy = parse(local.getItem(key));
        if (key === DPS_HISTORY_KEY && Array.isArray(legacy)) {
          const previous = state.head?.entries ?? [];
          const seen = new Set(previous.map(entryId));
          const floor = state.head?.removedThrough || 0;
          const additions = legacy.filter(
            (entry) =>
              entryId(entry) &&
              !seen.has(entryId(entry)) &&
              (!floor || time(entry) > floor),
          );
          state.head ??= {
            version: 1,
            entries: [],
            removedThrough: 0,
            updatedAt: Date.now(),
          };
          state.head.entries.push(...additions);
        } else if (key === LEGACY_HISTORY_KEY) {
          if (Array.isArray(legacy) && !state.head) {
            state.head = {
              version: 1,
              entries: upgradeLegacyHistory(legacy),
              removedThrough: 0,
              updatedAt: Date.now(),
            };
          }
        } else if (
          legacy &&
          !key.includes("player-cache") &&
          !key.includes("class-")
        )
          state.data[key] ??= legacy;
      }
      localDeletes.push(key);
    }
    if (ORIGINS.includes(origin) && !value.checkedOrigins.includes(origin))
      value.checkedOrigins.push(origin);
    if (available() && names.includes("new_battle")) {
      const state = part(value, environment());
      if (!value.legacyBattleImported && !value.lastBattleEnvironment) {
        state.data.new_battle ??= parse(host.GM_getValue("new_battle", null));
        value.lastBattleEnvironment = environment();
      }
      value.legacyBattleImported = true;
      deletes.push("new_battle");
    }
    for (const key of names) {
      if (!/^MWITools_shared_v1:(live|test):/.test(key)) continue;
      let decoded;
      try {
        decoded = decodeURIComponent(key);
      } catch {
        continue;
      }
      if (
        /record:kikimeter:settings:v[34]:\["(?:classCache|weaponCache)"/.test(
          decoded,
        )
      )
        deletes.push(key);
      if (decoded.includes(":recovery:")) {
        const recovery = host.GM_getValue(key, null);
        if (/^kikimeter:settings:v[34]$/.test(recovery?.key)) {
          const raw = parse(recovery.raw);
          if (
            raw &&
            (Object.hasOwn(raw, "classCache") ||
              Object.hasOwn(raw, "weaponCache"))
          ) {
            delete raw.classCache;
            delete raw.weaponCache;
            host.GM_setValue(key, { ...recovery, raw: JSON.stringify(raw) });
          }
        }
      }
    }
    return { deletes: [...new Set(deletes)], localDeletes };
  }
  const getHead = (env = environment()) => {
    const value = read();
    if (
      !value.environments[env]?.head &&
      !(available() ? host.GM_getValue(BATTLE_STORAGE_KEY, null) : memory)
    ) {
      const { committed, result } = mutate(importLegacy);
      void removeLegacy(result).catch((error) =>
        host.console?.warn?.(
          "[MWITools] Legacy battle cleanup incomplete",
          error,
        ),
      );
      return clone(committed.environments[env]?.head ?? null);
    }
    return clone(value.environments[env]?.head ?? null);
  };
  async function removeLegacy({ deletes, localDeletes }) {
    if (!available()) return; // Never erase the only durable copy in session-only mode.
    if (
      deletes.length &&
      typeof host.GM_deleteValue !== "function" &&
      typeof host.GM_deleteValues !== "function"
    )
      return;
    for (let i = 0; i < deletes.length; i += 128) {
      await new Promise((resolve) =>
        (host.setTimeout ?? setTimeout)(resolve, 0),
      );
      const batch = deletes.slice(i, i + 128);
      if (typeof host.GM_deleteValues === "function")
        await host.GM_deleteValues(batch);
      else for (const key of batch) await host.GM_deleteValue(key);
    }
    for (const key of localDeletes) host.localStorage?.removeItem?.(key);
  }
  return {
    getHead,
    setHead(head, env = environment()) {
      const { committed } = mutate((value) => {
        const state = part(value, env);
        state.head = clone(
          typeof head === "function" ? head(state.head) : head,
        );
      });
      return clone(committed.environments[env].head);
    },
    getItem(key) {
      const store = read();
      const env =
        key === "new_battle" && !ORIGINS.includes(host.location?.origin)
          ? (store.lastBattleEnvironment ?? environment())
          : environment();
      const value = store.environments[env]?.data[key];
      return value == null ? null : JSON.stringify(value);
    },
    setItem(key, raw) {
      const env = environment();
      mutate(
        (value) => {
          part(value, env).data[key] = parse(raw);
          if (key === "new_battle") value.lastBattleEnvironment = env;
        },
        { checkHistory: false, jsonData: typeof raw === "string" },
      );
    },
    removeItem(key) {
      mutate(
        (value) => {
          delete part(value, environment()).data[key];
        },
        { checkHistory: false },
      );
    },
    snapshot: read,
    restore(snapshot) {
      return mutate((value) => {
        const revision = value.revision;
        for (const key of Object.keys(value)) delete value[key];
        Object.assign(value, clone(snapshot), { revision });
      }).committed;
    },
    status() {
      const value = read();
      return {
        persistent: available(),
        bytes: battleStorageBytes(value),
        limit: MAX_BATTLE_STORAGE_BYTES,
        legacyCleanupAvailable:
          available() &&
          typeof host.GM_listValues === "function" &&
          (typeof host.GM_deleteValue === "function" ||
            typeof host.GM_deleteValues === "function"),
        uncheckedOrigins: ORIGINS.filter(
          (origin) => !value.checkedOrigins.includes(origin),
        ),
        lastRemoval,
      };
    },
    maintain() {
      if (cleanup) return cleanup;
      cleanup = (async () => {
        const { result } = mutate(importLegacy);
        await removeLegacy(result);
      })().finally(() => {
        cleanup = null;
      });
      return cleanup;
    },
  };
}

export const battleStorage = createBattleStorage();
