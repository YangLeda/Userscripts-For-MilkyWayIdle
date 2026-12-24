import LZString from "lz-string";
import releases from "./announcement-data.json" with { type: "json" };

const STORAGE_KEY = "MWITools_opinion_center_seen_announcements_v1";

// Source imports use the readable array. The bundler keeps recent releases
// inline and stores older bodies by language and ID, independent of sort order.
export function createAnnouncementCatalog(
  data,
  unpack = LZString.decompressFromBase64,
) {
  const cache = {};
  function read(language, id) {
    const entries = (cache[language] ??= JSON.parse(
      unpack(data.archive[language]),
    ));
    return Object.freeze(entries[id]);
  }
  const items = Array.isArray(data) ? data : data.items;
  return Object.freeze(
    items.map((item) => {
      const { id, title, body, emphasizedBodyIndexes } = item;
      if (emphasizedBodyIndexes) Object.freeze(emphasizedBodyIndexes);
      if (body) {
        Object.freeze(body.zh);
        Object.freeze(body.en);
      }
      return Object.freeze({
        ...item,
        title: Object.freeze(title),
        body: Object.freeze(
          body ?? {
            get zh() {
              return read("zh", id);
            },
            get en() {
              return read("en", id);
            },
          },
        ),
      });
    }),
  );
}

export const ANNOUNCEMENTS = createAnnouncementCatalog(releases);

function defaultGetValue(key, fallback) {
  try {
    return typeof GM_getValue === "function"
      ? GM_getValue(key, fallback)
      : fallback;
  } catch {
    return fallback;
  }
}

function defaultSetValue(key, value) {
  try {
    if (typeof GM_setValue === "function") GM_setValue(key, value);
  } catch {
    // A storage failure must not prevent the center from opening.
  }
}

function parseSeenIds(value) {
  const parsed = typeof value === "string" ? JSON.parse(value || "[]") : value;
  return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
}

export class AnnouncementStore {
  constructor({
    announcements = ANNOUNCEMENTS,
    getValue = defaultGetValue,
    setValue = defaultSetValue,
  } = {}) {
    this.announcements = [...announcements].sort(
      (left, right) =>
        String(right.publishedAt).localeCompare(String(left.publishedAt)) ||
        String(right.version).localeCompare(String(left.version), undefined, {
          numeric: true,
        }),
    );
    this.getValue = getValue;
    this.setValue = setValue;
    try {
      this.seenIds = parseSeenIds(this.getValue(STORAGE_KEY, []));
    } catch {
      this.seenIds = new Set();
    }
  }

  list() {
    return [...this.announcements];
  }

  unread() {
    return this.announcements.filter((item) => !this.seenIds.has(item.id));
  }

  markAllRead() {
    const unread = this.unread();
    if (!unread.length) return 0;
    for (const item of unread) this.seenIds.add(item.id);
    this.setValue(STORAGE_KEY, [...this.seenIds]);
    return unread.length;
  }
}

export const announcementStorageKey = STORAGE_KEY;
