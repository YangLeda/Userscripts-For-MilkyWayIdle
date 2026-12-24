// Development builds embed the complete snapshot. Installed builds read the
// userscript manager's pinned, cached resource without sending character data.
import snapshot from "./snapshot.json" with { type: "json" };

let loaded;
export async function readCombatResource(expectedHash, getText) {
  try {
    const text = getText("mwiCombat");
    if (typeof text !== "string" || !text) throw Error();
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new globalThis.TextEncoder().encode(text),
    );
    if (
      globalThis.btoa(String.fromCharCode(...new Uint8Array(digest))) !==
      expectedHash
    )
      throw Error();
    const data = JSON.parse(text);
    if (!data.engine || !data.scenarios) throw Error();
    return data;
  } catch {
    throw Error("resource");
  }
}
export async function getCombatSnapshot() {
  if (!snapshot.hash) return snapshot;
  if (!loaded)
    loaded = await readCombatResource(snapshot.hash, (name) =>
      GM_getResourceText(name),
    );
  return loaded;
}
