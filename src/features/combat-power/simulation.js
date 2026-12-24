// These functions are also the entry points in the dedicated combat worker.
// Keep dependencies explicit. Neither the worker nor the engine needs network access.
export async function openSimulator(
  compressed,
  scenarios,
  compile,
  roleIndex,
  config,
  ref,
  assets = {},
  party,
) {
  async function inflate(base64) {
    const bytes = Uint8Array.from(globalThis.atob(base64), (c) =>
      c.charCodeAt(0),
    );
    return new globalThis.Response(
      new Blob([bytes])
        .stream()
        .pipeThrough(new globalThis.DecompressionStream("gzip")),
    ).arrayBuffer();
  }
  const encoder = new globalThis.TextEncoder(),
    decoder = new globalThis.TextDecoder();
  // The worker owns a single pinned snapshot. Never reuse a player's instance,
  // linear memory or mutable combat state between configurations.
  assets.ready ??= Promise.all([
    inflate(compressed).then((b) => globalThis.WebAssembly.compile(b)),
    inflate(scenarios).then((b) => JSON.parse(decoder.decode(b))),
  ]);
  const [module, data] = await assets.ready;
  const wasm = (await globalThis.WebAssembly.instantiate(module)).exports;
  function call(name, request) {
    const bytes = encoder.encode(JSON.stringify(request));
    const ptr = wasm.alloc(bytes.length);
    if (!ptr) throw Error("failed");
    let result;
    try {
      new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
      result = wasm[name](ptr, bytes.length);
      if (!result) throw Error("failed");
      const size = new DataView(wasm.memory.buffer, result, 4).getUint32(
        0,
        true,
      );
      const response = JSON.parse(
        decoder.decode(new Uint8Array(wasm.memory.buffer, result + 4, size)),
      );
      if (response.error) throw Error(response.error);
      return response;
    } finally {
      wasm.free(ptr);
      if (result) wasm.free(result);
    }
  }
  const { gameData, frames, allies } = data;
  if (party) {
    const { hrid, difficultyTier, combatZoneInfo } = party.zone;
    const preset = Object.values(frames).find(
      (frame) => frame.zone.hrid === hrid,
    );
    const zone = {
      hrid,
      difficultyTier,
      combatZoneInfo: combatZoneInfo ?? preset?.zone.combatZoneInfo,
    };
    const creditSources = [];
    const players = party.members.map(
      ({ role, build, curse, skills = [] }, i) => {
        const source = build ? compile(build, role, data) : allies[role];
        const allowed = skills.map((x) => x.hrid);
        if (curse) allowed.push("curse");
        creditSources.push(allowed);
        let abilities = source.abilities;
        if (!build) {
          // Fill gaps with the normal rotation, never its unverified team effects.
          // Do not mutate the shared template used by the next radar or party.
          abilities = abilities.map((a) =>
            a && party.directSkills.includes(a.hrid) ? null : a,
          );
          const used = new Set();
          for (const { hrid, level, slot } of skills) {
            const def = gameData.abilities[hrid];
            if (!def) throw Error("unsupported");
            let index = def.isSpecialAbility ? 0 : slot;
            if (index == null) {
              index = source.abilities.findIndex(
                (a, j) => a?.hrid === hrid && !used.has(j),
              );
              if (index < 1) index = abilities.findIndex((a, j) => j > 0 && !a);
              if (index < 1) index = [4, 3, 2, 1].find((j) => !used.has(j));
            }
            if (
              !Number.isInteger(index) ||
              index < 0 ||
              index >= abilities.length ||
              used.has(index) ||
              Boolean(def.isSpecialAbility) !== (index === 0)
            )
              throw Error("unsupported");
            used.add(index);
            abilities[index] = {
              hrid,
              level,
              triggers: def.defaultCombatTriggers ?? [],
            };
          }
        }
        return {
          ...source,
          abilities,
          hrid: "player" + (i + 1),
          equipStats: { ...source.equipStats, curse },
        };
      },
    );
    return call("sim_party", {
      gameData,
      creditSources,
      attribution: true,
      frame: { ...frames.golem_cave, zone, players },
    });
  }
  const player = compile(config, roleIndex, data);
  call("init", { gameData, frames, allies, player });
  const run = (request) => call("run", request);
  // Compare the complete combat inputs before reusing any measured reference.
  // In particular, a different special skill must invalidate defense and healing.
  const anchor = data.anchors[roleIndex];
  function stable(v) {
    if (Array.isArray(v)) return v.map(stable);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, stable(v[k])]),
      );
    return typeof v === "number" ? Number(v.toPrecision(13)) : v;
  }
  function sameField(key) {
    function normalized(source) {
      const value = source[key];
      return JSON.stringify(
        stable(
          key === "permanentBuffs"
            ? [...value].sort((a, b) => a.typeHrid.localeCompare(b.typeHrid))
            : value,
        ),
      );
    }
    return normalized(anchor) === normalized(player);
  }
  if (
    ref &&
    Object.keys(anchor)
      .filter((k) => k !== "defense" && k !== "healing")
      .every(sameField)
  ) {
    const matches = (s, i) =>
      player.abilities[i]?.hrid === s && player.abilities[i]?.level === 200;
    run.benchmarks = {
      attack: ref.skills.every((s, i) => matches(s, i + 1)),
      defense: anchor.defense.every(matches),
      healing: anchor.healing.every(matches),
    };
  }
  return run;
}

// A deterministic sample keeps ratings stable on repeated opens. Each planet
// cycle has 10 encounters, each temple run 50 waves. The player is never re-geared.
export async function simulateCombat(input, progress, compile, open) {
  const { engine, scenarios, roleIndex, config, ref } = input;
  const run = await open(engine, scenarios, compile, roleIndex, config, ref);
  progress(6);
  const base = run({
    modes: ["attack"],
    maps: [0, 1, 2, 3],
    count: 5,
    attackLimit: [1200, 1200, 1200, 3600, 36000],
  });
  progress(13);
  const temple = run({ modes: ["attack"], maps: [4], count: 1 });
  base.attack[4] = temple.attack[4];
  progress(28);
  const healing = run({ modes: ["heal"], count: 32 });
  const defense = run({
    modes: ["defense"],
    maps: [0, 1, 2, 3],
    count: 10,
  }).defense;
  progress(42);
  defense[4] = run({ modes: ["defense"], maps: [4], count: 2 }).defense[4];
  progress(57);
  const offense = run({ modes: ["assistAttack"], count: 1 });
  progress(73);
  const guard = run({ modes: ["assistDefense"], count: 1 });
  progress(100);
  return {
    attack: base.attack,
    heal: healing.heal,
    defense,
    assistAttack: offense.assistAttack,
    assistDefense: guard.assistDefense,
    benchmarks: run.benchmarks,
  };
}
