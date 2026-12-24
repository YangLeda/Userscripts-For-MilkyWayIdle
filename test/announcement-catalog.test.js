import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import LZString from "lz-string";

import { packAnnouncements } from "../scripts/userscript-build.mjs";
import {
  AnnouncementStore,
  createAnnouncementCatalog,
} from "../src/features/opinion-center/announcements.js";
import releases from "../src/features/opinion-center/announcement-data.json" with { type: "json" };

test("the installed archive round trips every release and unpacks each requested language once", async () => {
  const text = await readFile(
    new URL("../MWITools.js", import.meta.url),
    "utf8",
  );
  const packed = packAnnouncements(releases);
  for (const encoded of Object.values(packed.archive))
    assert.ok(text.includes(encoded));
  assert.deepEqual(packed.items.slice(0, 2), releases.slice(0, 2));
  assert.ok(packed.items.slice(2).every((item) => !item.body));
  const loads = [];
  // An inbox can sort by date. Decoding must remain tied to the release ID.
  const catalog = createAnnouncementCatalog(
    { ...packed, items: packed.items.toReversed() },
    (data) => {
      loads.push(data);
      return LZString.decompressFromBase64(data);
    },
  );
  const store = new AnnouncementStore({
    announcements: catalog,
    getValue: () => [releases[0].id],
    setValue: () => {},
  });
  assert.equal(store.unread().length, releases.length - 1);
  assert.deepEqual(catalog.at(-1).body, releases[0].body);
  assert.equal(loads.length, 0);
  for (const language of ["en", "en", "zh", "zh"]) {
    for (const entry of store.list()) {
      const expected = releases.find((item) => item.id === entry.id);
      assert.deepEqual(entry.body[language], expected.body[language]);
      assert.ok(Object.isFrozen(entry.body[language]));
    }
    assert.equal(loads.length, language === "en" ? 1 : 2);
  }
  assert.deepEqual(catalog.toReversed(), releases);
  assert.equal(store.markAllRead(), releases.length - 1);
  assert.equal(store.unread().length, 0);
  assert.throws(
    () => packAnnouncements([releases[0], ...releases]),
    /Duplicate/,
  );
});
