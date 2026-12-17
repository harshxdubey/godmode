// Headless balance simulator for Conquest (tests and tuning only — never shipped to the player as AI).
// Plays a whole attempt with a scripted player strategy against the real rules: registry damage and
// energy costs, the Conquest reducer, and the defence engine. Simplifications (documented in
// PROGRESS.md): no interaction bonuses (thermal shock / steam blast), fixed flight/arrival times, every
// hit lands where aimed. Time step 0.25 s; the player decides at most every 0.5 s.

import { CONQUEST_LEVELS, conquestReducer, energyCost, initialConquest, laserCostPerSecond, type ConquestState, type LevelId } from "./conquest";
import {
  LEVEL_DEFENCES, aliveSatellites, initialDefence, isActive, potentialDamage, registerUse, resolveHit, blackHolePull, shieldBlocks, stepDefence,
  type DefenceState,
} from "./defences";
import type { Vec3 } from "./geo";
import { METEORS_PER_INTENSITY, SANDBOX_POWERS, intensityFactor, type SandboxPowerId } from "./registry";

export interface SimView {
  t: number;
  integrity: number;
  cq: ConquestState;
  def: DefenceState | null;
  busy: { blackHole: boolean; meltdown: boolean; laser: boolean; asteroidsInFlight: number };
  last: Partial<Record<SandboxPowerId, number>>;
}

export type SimMove = { power: SandboxPowerId; intensity: number; seconds?: number } | null;
export type Strategy = (v: SimView) => SimMove;

export interface SimResult {
  won: boolean;
  seconds: number;
  energyLeft: number;
  integrity: number;
  uses: Record<string, number>;
  absorbed: number;
  intercepted: number;
  deflected: number;
  collapses: number;
  abilities: string[];
}

const DT = 0.25;
/** Seconds of simulation time between player decisions (a human or the in-browser bot at 2× speed: ~1.4 s). */
const DECIDE_EVERY = 1.4;
const TARGETS: Vec3[] = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0.7, 0.7, 0]];

export function simulate(level: LevelId, strategy: Strategy, maxSeconds = 900): SimResult {
  let cq = conquestReducer(initialConquest(level), { type: "BEGIN", at: 0 });
  let def = initialDefence(level, 0);
  let integrity = 100;
  const pending: { at: number; power: SandboxPowerId; raw: number; dir: Vec3 }[] = [];
  const sustained: { power: SandboxPowerId; until: number; perSec: number; dir: Vec3; intensity: number }[] = [];
  const uses: Record<string, number> = {};
  const last: Partial<Record<SandboxPowerId, number>> = {};
  let absorbed = 0, intercepted = 0, deflected = 0, nextDecision = 0, k = 0;
  const abilities: string[] = [];
  let seenSeq = 0;

  const hit = (power: SandboxPowerId, raw: number, dir: Vec3, t: number) => {
    if (!def) { integrity -= raw; return; }
    const r = resolveHit(def, power, dir, raw, t);
    def = r.state;
    if (r.outcome === "shield") absorbed++;
    else if (r.outcome === "intercept") intercepted++;
    else if (r.outcome === "deflect") deflected++;
    else integrity -= raw * r.scale;
  };

  for (let t = 0; t <= maxSeconds; t += DT) {
    if (def) {
      def = stepDefence(def, t);
      for (const e of def.events) if (e.seq > seenSeq && e.type === "ability") abilities.push(`${Math.round(t)}s ${e.id}`);
      seenSeq = def.seq;
    }
    // arrivals
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].at <= t) { const p = pending.splice(i, 1)[0]; hit(p.power, p.raw, p.dir, t); }
    }
    for (let i = sustained.length - 1; i >= 0; i--) {
      const s = sustained[i];
      if (s.until < t) { sustained.splice(i, 1); continue; }
      if (s.power === "laser") {
        const cost = DT * laserCostPerSecond(s.intensity);
        if (cq.energy < cost) { sustained.splice(i, 1); continue; }
        cq = conquestReducer(cq, { type: "SPEND", amount: cost });
        if (def) def = registerUse(def, "laser", s.dir, t, potentialDamage("laser", s.intensity, DT), false);
      }
      if (s.power === "black_hole" && def) def = blackHolePull(def, s.dir, t);
      hit(s.power, s.perSec * DT, s.dir, t);
    }
    if (integrity <= 0) {
      cq = conquestReducer(cq, { type: "WIN", at: t });
      return finish(true, t);
    }
    const active = pending.length > 0 || sustained.length > 0;
    if (!active && cq.energy < 2) return finish(false, t);
    if (t < nextDecision) continue;
    const view: SimView = {
      t, integrity, cq, def,
      busy: {
        blackHole: sustained.some((s) => s.power === "black_hole"),
        meltdown: sustained.some((s) => s.power === "core_meltdown"),
        laser: sustained.some((s) => s.power === "laser"),
        asteroidsInFlight: pending.filter((p) => p.power === "asteroid").length,
      },
      last,
    };
    const m = strategy(view);
    nextDecision = t + DECIDE_EVERY;
    if (!m) continue;
    const p = SANDBOX_POWERS[m.power];
    const f = intensityFactor(m.intensity);
    const dir = TARGETS[k++ % TARGETS.length];
    if (m.power === "laser") {
      if (view.busy.laser || cq.energy < laserCostPerSecond(m.intensity) * 0.25) continue;
    } else {
      const before = cq;
      cq = conquestReducer(cq, { type: "CHARGE", amount: energyCost(m.power, m.intensity) });
      if (cq === before) continue;
    }
    uses[m.power] = (uses[m.power] ?? 0) + 1;
    last[m.power] = t;
    if (def) def = registerUse(def, m.power, dir, t, m.power === "laser" ? 0 : potentialDamage(m.power, m.intensity));
    switch (m.power) {
      case "asteroid": pending.push({ at: t + 1.8, power: "asteroid", raw: p.integrityDamage * f, dir }); break;
      case "meteor_shower": {
        const n = METEORS_PER_INTENSITY[m.intensity];
        for (let i = 0; i < n; i++) pending.push({ at: t + 1 + (1.6 * i) / n, power: "meteor_shower", raw: p.integrityDamage * f, dir });
        break;
      }
      case "freeze": hit("freeze", p.integrityDamage * f, dir, t); break;
      default: {
        const secs = m.power === "laser" ? (m.seconds ?? 3) : p.duration!.default;
        sustained.push({ power: m.power, until: t + secs, perSec: p.integrityDamage * f, dir, intensity: m.intensity });
      }
    }
  }
  return finish(false, maxSeconds);

  function finish(won: boolean, t: number): SimResult {
    return {
      won, seconds: Math.round(t), energyLeft: Math.round(cq.energy), integrity: Math.round(Math.max(0, integrity) * 10) / 10, uses,
      absorbed, intercepted, deflected, collapses: def?.collapses ?? 0, abilities,
    };
  }
}

// ---------------- player strategies (scripted test players) ----------------

const busyFor = (v: SimView, p: SandboxPowerId) =>
  (p === "laser" && v.busy.laser) || (p === "black_hole" && v.busy.blackHole) || (p === "core_meltdown" && v.busy.meltdown) ||
  (p === "asteroid" && v.busy.asteroidsInFlight >= 3) || (p === "meteor_shower" && (v.last.meteor_shower ?? -99) > v.t - 1.5);

/**
 * Greedy skilled player restricted to `allowed` powers: values each (power, intensity) by the integrity
 * damage per energy it would actually deal now (resistance, heat sink, deflector, ready satellites, shield),
 * or — while the shield blocks it — by shield drain per energy (worth 0.7 of damage). Waits if nothing
 * is worth at least `minValue` per energy.
 */
export function greedy(allowed: SandboxPowerId[], minValue = 0.07): Strategy {
  return (v) => {
    let best: SimMove = null, bestV = minValue;
    for (const power of allowed) {
      if (busyFor(v, power)) continue;
      for (const intensity of [1, 2, 3]) {
        const secs = power === "laser" ? 3 : undefined;
        const raw = potentialDamage(power, intensity, secs);
        const cost = power === "laser" ? laserCostPerSecond(intensity) * 3 : energyCost(power, intensity);
        if (cost > v.cq.energy) continue;
        let value: number;
        if (!v.def) value = raw / cost;
        else {
          const d = v.def;
          const projectile = power === "asteroid" || power === "meteor_shower";
          if (projectile && isActive(d, "kinetic_deflector", v.t)) continue;
          if (power === "asteroid" && d.satellites.some((x) => x.alive && x.readyAt <= v.t + 1.8)) continue;
          const f = 1 - d.resist[power];
          const heat = (power === "laser" || power === "core_meltdown") && isActive(d, "heat_sink", v.t) ? 0.35 : 1;
          if (shieldBlocks(d, power)) value = (0.7 * raw * LEVEL_DEFENCES[d.level]!.shieldDrain[power] * f * heat) / cost;
          else value = (raw * f * heat) / cost;
          if (power === "meteor_shower" && aliveSatellites(d) > 0) value += 0.08; // clears a satellite
          if (power === "freeze" && isActive(d, "heat_sink", v.t)) value += 0.05; // ends the heat sink
        }
        if (value > bestV) { bestV = value; best = { power, intensity, seconds: secs }; }
      }
    }
    return best;
  };
}

const ALL: SandboxPowerId[] = ["asteroid", "meteor_shower", "black_hole", "laser", "freeze", "core_meltdown"];

/** Uses one power only (should FAIL on shielded, adaptive planets). */
export const spam = (power: SandboxPowerId, intensity = 2): Strategy => (v) =>
  busyFor(v, power) ? null : { power, intensity, seconds: power === "laser" ? 3 : undefined };

export const STRATEGIES = {
  /** every power, chosen well */
  adaptive: greedy(ALL),
  /** no meteors / asteroids: heat, gravity and ice */
  heatRoute: greedy(["laser", "core_meltdown", "freeze", "black_hole"]),
  /** no laser / meltdown: rocks, gravity and ice */
  kineticRoute: greedy(["asteroid", "meteor_shower", "black_hole", "freeze"]),
};

/** Energy and star thresholds the levels use (so the test report shows them next to the results). */
export function levelBudget(level: LevelId) {
  return { energy: CONQUEST_LEVELS[level].energy, defences: LEVEL_DEFENCES[level] ? Object.keys(LEVEL_DEFENCES[level]!) : [] };
}
