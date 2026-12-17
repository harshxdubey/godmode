// Dev-only Conquest playtest bot (never shipped; paste into the browser console on /conquest in `npm run dev`).
// It plays the REAL game through the same validated path as a player (window.__godmodeSandbox.act) and
// reads the real defence state (window.__godmodeSandbox.defence). It is a scripted test player, not AI.
//
// Usage:  await window.__runConquestBot({ allowed: [...powers], seconds: 400, every: 700 })
//         allowed defaults to all six powers; mode "spam:<power>" repeats one power (should lose on 2–3).
// Returns { status, energy, integrity, seconds, uses, defence } when the attempt ends or time runs out.

window.__runConquestBot = async function ({ allowed, seconds = 400, every = 700, spam = null } = {}) {
  const G = window.__godmodeSandbox;
  const ALL = ["asteroid", "meteor_shower", "black_hole", "laser", "freeze", "core_meltdown"];
  allowed = allowed || ALL;
  const F = { 1: 0.6, 2: 1, 3: 1.5 };
  const COST = { asteroid: 20, meteor_shower: 30, black_hole: 40, laser: 4, freeze: 8, core_meltdown: 50 };
  const METEORS = { 1: 6, 2: 10, 3: 16 };
  const RAW = (p, i) =>
    p === "asteroid" ? (4 / 3) * F[i] : p === "meteor_shower" ? 0.4 * METEORS[i] * F[i] : p === "black_hole" ? 0.4 * F[i] * 10
    : p === "laser" ? 0.5 * F[i] * 3 : p === "freeze" ? (1 / 3) * F[i] : 0.5333 * F[i] * 12;
  const DRAIN = { asteroid: 1, meteor_shower: 0.5, black_hole: 1, laser: 1.5, freeze: 4, core_meltdown: 0 };
  const cost = (p, i) => (p === "laser" ? Math.round(COST.laser * F[i] * 10) / 10 * 3 : Math.round(COST[p] * F[i]));
  const uses = {};
  const t0 = performance.now();
  let lastMeteor = -1e9;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const integrity = () => G.sim().integrity;
  while ((performance.now() - t0) / 1000 < seconds) {
    const cq = G.conquest();
    if (cq.status !== "playing") break;
    const sc = G.scene();
    const d = G.defence();
    const active = new Set((d?.active || []).map((a) => a.id));
    const busy = (p) =>
      (p === "laser" && sc.laser) || (p === "black_hole" && sc.blackHole) || (p === "core_meltdown" && sc.meltdown) ||
      (p === "asteroid" && sc.asteroids >= 3) || (p === "meteor_shower" && performance.now() - lastMeteor < 1500);
    let best = null, bv = spam ? -1 : 0.07;
    for (const p of spam ? [spam] : allowed) {
      if (busy(p)) continue;
      for (const i of spam ? [3] : [1, 2, 3]) {
        const c = cost(p, i);
        if (c > cq.energy) continue;
        let v = RAW(p, i) / c;
        if (d) {
          const res = (d.resist[p] || 0) / 100;
          const heat = (p === "laser" || p === "core_meltdown") && active.has("heat_sink") ? 0.35 : 1;
          const rock = p === "asteroid" || p === "meteor_shower";
          if (rock && active.has("kinetic_deflector")) continue;
          if (p === "asteroid" && d.satellites > 0) continue; // a charged satellite would shoot it down
          const shieldUp = d.shield > 0 && p !== "core_meltdown";
          v = shieldUp ? (0.7 * RAW(p, i) * DRAIN[p] * (1 - res) * heat) / c : (RAW(p, i) * (1 - res) * heat) / c;
          if (p === "meteor_shower" && d.satellites > 0) v += 0.08;
          if (p === "freeze" && active.has("heat_sink")) v += 0.05;
        }
        if (spam || v > bv) { bv = v; best = { power: p, intensity: i }; }
      }
    }
    if (best) {
      const lat = Math.round(Math.random() * 50 - 25), lon = Math.round(Math.random() * 60 - 30);
      const target = G.facing(lat, lon);
      const r = G.act({ ...best, target, duration: best.power === "laser" ? 3 : undefined });
      if (r === "ok") {
        uses[best.power] = (uses[best.power] || 0) + 1;
        if (best.power === "meteor_shower") lastMeteor = performance.now();
      }
    }
    await sleep(every);
  }
  await sleep(1500);
  const cq = G.conquest();
  return {
    status: cq.status, energy: Math.round(cq.energy), integrity: Math.round(integrity() * 10) / 10,
    seconds: Math.round((performance.now() - t0) / 1000), uses, result: cq.result, defence: G.defence() && { shield: G.defence().shield, sats: G.defence().satellites },
  };
};
