import { readCombatCharacter } from "./character.js";
import { compileCombatPlayer } from "./player.js";
import { references } from "./reference.js";
import { getCombatSnapshot } from "./snapshot.js";
import { openSimulator, simulateCombat } from "./simulation.js";
import { scoreCombatPower } from "./score.js";

// All functions here have explicit dependencies. The worker receives only
// combat fields; no account details, credentials, market values or remote code.
export function combatWorkerSource() {
  return `const simulate = ${simulateCombat.toString()};
 const compile = ${compileCombatPlayer.toString()};
 const openEngine = ${openSimulator.toString()};
 self.onmessage = async ({data})=>{
  try{
    const stats=await simulate(data,percent=>self.postMessage({percent}),compile,openEngine);
    self.postMessage({stats});
  }catch(e){
    const error=["missing","unsupported"].includes(e?.message)?e.message:"failed";
    self.postMessage({error});
  }
 };`;
}
async function runWorker(input, onProgress) {
  const { engine, scenarios } = await getCombatSnapshot();
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([combatWorkerSource()], { type: "text/javascript" }),
    );
    let worker, timer;
    function finish(value, error) {
      clearTimeout(timer);
      worker?.terminate();
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve(value);
    }
    try {
      worker = new globalThis.Worker(url);
      timer = setTimeout(() => finish({ error: "failed" }), 120000);
      worker.onmessage = ({ data }) => {
        if (data.percent != null) {
          onProgress(data);
          return;
        }
        finish(data);
      };
      worker.onerror = () => finish({ error: "failed" });
      worker.onmessageerror = () => finish({ error: "failed" });
      worker.postMessage({ ...input, scenarios, engine });
    } catch (err) {
      finish(null, err);
    }
  });
}
const cache = new Map();
const pending = new Map();
let queue = Promise.resolve();
export async function getCombatPower(profile = null, onProgress) {
  try {
    const character = readCombatCharacter(profile);
    if (character.error) return character;
    const { role, config } = character;
    if (!Object.hasOwn(references, role)) return { error: "unsupported" };
    const key = JSON.stringify(character);
    if (cache.has(key)) return cache.get(key);
    let task = pending.get(key);
    if (!task) {
      const listeners = new Set();
      const input = {
        roleIndex: Object.keys(references).indexOf(role),
        config,
        ref: references[role],
      };
      const promise = queue
        .then(async () => {
          const res = await runWorker(input, (update) => {
            for (const notify of listeners) notify(update);
          });
          if (res.error) return res;
          const result = scoreCombatPower(role, res.stats);
          if (cache.size >= 12) cache.delete(cache.keys().next().value);
          cache.set(key, result);
          return result;
        })
        .catch((err) => ({
          error: err?.message === "resource" ? "resource" : "failed",
        }))
        .finally(() => pending.delete(key));
      queue = promise;
      task = { promise, listeners };
      pending.set(key, task);
    }
    if (typeof onProgress === "function") task.listeners.add(onProgress);
    return await task.promise;
  } catch {
    return { error: "failed" };
  }
}
