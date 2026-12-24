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
 const assets = {};
 const open = (...args) => openEngine(...args, assets);
 self.onmessage = async ({data})=>{
  const {id} = data;
  try{
    const stats=data.party
      ? await openEngine(data.engine,data.scenarios,compile,null,null,null,assets,data.party)
      : await simulate(data,percent=>self.postMessage({id,percent}),compile,open);
    self.postMessage({id,stats});
  }catch(e){
    const error=["missing","unsupported"].includes(e?.message)?e.message:"failed";
    self.postMessage({id,error});
  }
 };`;
}

// The queue below allows one job at a time. Keep the compiled module and
// read-only scenarios hot only while the player is changing gear.
let active;
let nextId = 0;
function createWorker() {
  const url = URL.createObjectURL(
    new Blob([combatWorkerSource()], { type: "text/javascript" }),
  );
  let worker;
  try {
    worker = new globalThis.Worker(url);
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  function release() {
    if (active?.worker !== worker) return;
    clearTimeout(active.idle);
    active = null;
    worker.terminate();
    URL.revokeObjectURL(url);
  }
  return { worker, release };
}
async function runWorker(input, onProgress) {
  const snapshot = active ? null : await getCombatSnapshot();
  active ??= createWorker();
  const { worker, release } = active;
  clearTimeout(active.idle);
  const id = ++nextId;
  return new Promise((resolve) => {
    let done = false;
    const fail = () => finish({ error: "failed" });
    const timer = setTimeout(fail, 120000);
    function finish(result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (result.error) {
        release();
      } else {
        worker.onmessage = null;
        worker.onerror = worker.onmessageerror = release;
        active.idle = setTimeout(release, 30000);
      }
      resolve(result);
    }
    worker.onmessage = ({ data }) => {
      if (done || data?.id !== id) return;
      if (data.percent != null) onProgress({ percent: data.percent });
      else if (data.stats) finish({ stats: data.stats });
      else finish({ error: data.error || "failed" });
    };
    worker.onerror = worker.onmessageerror = fail;
    try {
      worker.postMessage({ id, ...input, ...snapshot });
    } catch {
      fail();
    }
  });
}
const cache = new Map();
const pending = new Map();
let queue = Promise.resolve();
// Serialize party attribution with radar jobs. They share read-only assets only.
export function simulateParty(party, isCurrent = () => true) {
  const job = queue
    .then(() =>
      isCurrent() ? runWorker({ party }, () => {}) : { error: "stale" },
    )
    .catch(() => ({ error: "failed" }));
  queue = job;
  return job;
}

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
        .catch((err) => {
          active?.release();
          return { error: err?.message === "resource" ? "resource" : "failed" };
        })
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
