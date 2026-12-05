import { hookWS, pauseGameMessages } from "./core/messages.js";
import {
  battleStorage,
  BATTLE_CLEANUP_INTERVAL_MS,
  isBattleGameOrigin,
} from "./core/battle-storage.js";
import { cleanupRetiredGuildStorage } from "./core/retired-guild-storage.js";

const gameOrigin = isBattleGameOrigin(globalThis.location?.origin);
if (gameOrigin) {
  pauseGameMessages();
  hookWS();
}

function maintainBattleStorage() {
  return battleStorage
    .maintain()
    .catch((error) =>
      console.warn("[MWITools] Battle storage cleanup incomplete", error),
    );
}

async function start() {
  if (globalThis.document?.readyState === "loading") {
    await new Promise((resolve) =>
      document.addEventListener("DOMContentLoaded", resolve, { once: true }),
    );
  }
  const cleanup = cleanupRetiredGuildStorage();
  const battleCleanup = gameOrigin ? maintainBattleStorage() : null;
  if (gameOrigin) {
    const timer = setInterval(() => {
      if (!globalThis.document?.hidden) void maintainBattleStorage();
    }, BATTLE_CLEANUP_INTERVAL_MS);
    timer?.unref?.();
    globalThis.addEventListener?.("pagehide", (event) => {
      if (!event.persisted) clearInterval(timer);
    });
  }
  const app = await import("./app.js");
  await app.startApp();
  await Promise.all([cleanup, battleCleanup]);
}
void start().catch((error) =>
  console.error("[MWITools] Startup failed", error),
);
