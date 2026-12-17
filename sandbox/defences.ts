// PLANETARY DEFENCES — the shared, AI-ready defence registry and engine for Conquest levels 2–3.
// Pure and deterministic: no React, no randomness, no rendering. Time is simulation seconds.
//
// What a defence can do (and nothing else):
//   • an energy shield absorbs surface damage while it is up (and is drained by what it absorbs);
//   • adaptive resistance lowers the damage of a power the player keeps repeating (bounded, decays);
//   • temporary abilities (registry below) with a duration, a cooldown and a per-attempt use limit;
//   • orbital satellites intercept asteroids and feed shield regeneration (they can be destroyed).
// What a defence can NEVER do: heal permanent damage (there is no heal action anywhere), raise the
// shield above its maximum, regenerate beyond the level's regeneration budget, use an ability outside
// its cooldown/limit, or block every power: the core meltdown always bypasses the shield and every
// resistance is capped below 100 %, so each level stays winnable.
//
// The choice of WHICH ability to use is separated from the rules: `legalDefenceChoices()` lists what is
// allowed right now and `applyDefenceChoice()` validates and applies one. Today a clearly-labelled
// scripted director (`scriptedDefenceChoice`) picks; later Gemini may propose an id from the same list.

import { arcDistance, type Vec3 } from "./geo";
import { METEORS_PER_INTENSITY, SANDBOX_POWERS, SANDBOX_POWER_IDS, intensityFactor, type SandboxPowerId } from "./registry";

export type LevelNumber = 1 | 2 | 3;

export type DefenceId =
  | "energy_shield"
  | "adaptive_resistance"
  | "orbital_satellites"
  | "shield_regeneration"
  | "shield_recharge"
  | "heat_sink"
  | "kinetic_deflector";

export interface DefenceDef {
  id: DefenceId;
  name: string;
  /** passive = always on for the level; ability = chosen (by the director / AI) for a limited time. */
  kind: "passive" | "ability";
  /** What it does to gameplay (numbers live in LEVEL_DEFENCES). */
  effect: string;
  /** What the player sees in 3D. */
  visual: string;
  /** How the player beats it. */
  counter: string;
  /** Seconds active (abilities; 0 = instant). */
  duration: number;
  /** Seconds before it can be used again (abilities). */
  cooldown: number;
  /** Uses per attempt (abilities). */
  maxUses: number;
  /** May a future AI choose it (abilities only). */
  aiSelectable: boolean;
}

export const DEFENCES: Record<DefenceId, DefenceDef> = {
  energy_shield: {
    id: "energy_shield", name: "Energy shield", kind: "passive",
    effect: "Absorbs all surface damage while charged; each absorbed hit drains it. Collapses at zero.",
    visual: "Translucent hex-lattice bubble; ripples where hit, cracks as it weakens, shatters on collapse.",
    counter: "Freeze makes it brittle (×4 drain), the laser cuts it (×1.5). The core meltdown bypasses it.",
    duration: 0, cooldown: 0, maxUses: 0, aiSelectable: false,
  },
  adaptive_resistance: {
    id: "adaptive_resistance", name: "Adaptive resistance", kind: "passive",
    effect: "Each use of a power raises resistance to that power (capped); it fades while unused.",
    visual: "The shield and toolbar icon take on the resisted power's colour.",
    counter: "Change powers. Resistance decays over time.",
    duration: 0, cooldown: 0, maxUses: 0, aiSelectable: false,
  },
  orbital_satellites: {
    id: "orbital_satellites", name: "Orbital defence satellites", kind: "passive",
    effect: "Each charged satellite shoots down one incoming asteroid (recharges); alive satellites speed up shield regeneration.",
    visual: "Satellites orbit the planet; a beam hits the asteroid mid-air; a destroyed satellite explodes.",
    counter: "A meteor shower shreds the satellite nearest its target; a black hole swallows satellites that pass near it.",
    duration: 0, cooldown: 0, maxUses: 0, aiSelectable: false,
  },
  shield_regeneration: {
    id: "shield_regeneration", name: "Regenerating shield", kind: "passive",
    effect: "After a few quiet seconds the shield regrows (faster with satellites), up to a per-attempt budget.",
    visual: "The lattice re-forms from the poles.",
    counter: "Keep pressure on it, destroy the satellites, exhaust its budget.",
    duration: 0, cooldown: 0, maxUses: 0, aiSelectable: false,
  },
  shield_recharge: {
    id: "shield_recharge", name: "Emergency recharge", kind: "ability",
    effect: "Restores part of a collapsed or weak shield at once.",
    visual: "A bright pulse re-forms the bubble.",
    counter: "Freeze and laser bring it down again; it has a long cooldown and few uses.",
    duration: 0, cooldown: 25, maxUses: 2, aiSelectable: true,
  },
  heat_sink: {
    id: "heat_sink", name: "Heat sink", kind: "ability",
    effect: "For a few seconds laser and core-meltdown damage is cut to 35 %.",
    visual: "Blue coolant glow over the planet.",
    counter: "Freeze ends it instantly (thermal shock). Use non-heat powers meanwhile.",
    duration: 8, cooldown: 22, maxUses: 4, aiSelectable: true,
  },
  kinetic_deflector: {
    id: "kinetic_deflector", name: "Kinetic deflector", kind: "ability",
    effect: "For a few seconds asteroids and meteors are deflected at the shield line, even if the shield is down.",
    visual: "Gold hex plates flare on the bubble; rocks burst against it.",
    counter: "Use the laser, black hole, freeze or meltdown until it fades.",
    duration: 6, cooldown: 22, maxUses: 4, aiSelectable: true,
  },
};

export const ABILITY_IDS: DefenceId[] = (Object.keys(DEFENCES) as DefenceId[]).filter((id) => DEFENCES[id].kind === "ability");

/** Per-level numbers. Shield points use the same unit as planet integrity damage. */
export interface LevelDefenceConfig {
  passives: DefenceId[];
  abilities: DefenceId[];
  shieldMax: number;
  /** Powers whose surface damage the shield never blocks. */
  shieldBypass: SandboxPowerId[];
  /** Shield drain per point of damage absorbed, per power. */
  shieldDrain: Record<SandboxPowerId, number>;
  /** Resistance gained per point of (potential) integrity damage a power delivers. */
  resistPerDamage: number;
  resistCap: number;
  /** Per-power caps (the meltdown bypasses the shield, so the planet adapts to it harder — still below 100 %). */
  resistCapFor: Partial<Record<SandboxPowerId, number>>;
  /** Resistance lost per second. */
  resistDecay: number;
  regen: { delay: number; base: number; perSatellite: number; budget: number; downtime: number } | null;
  satellites: number;
  /** Seconds a satellite needs to recharge after an intercept. */
  satelliteRecharge: number;
  /** Shield fraction an emergency recharge restores. */
  rechargeFraction: number;
  /** Per-level overrides of ability cooldown / uses. */
  abilityTuning: Partial<Record<DefenceId, { cooldown?: number; maxUses?: number; duration?: number }>>;
}

const DRAIN: Record<SandboxPowerId, number> = { asteroid: 1, meteor_shower: 0.5, black_hole: 1, laser: 1.5, freeze: 4, core_meltdown: 0 };

export const LEVEL_DEFENCES: Record<LevelNumber, LevelDefenceConfig | null> = {
  1: null,
  2: {
    passives: ["energy_shield", "adaptive_resistance"],
    abilities: ["shield_recharge", "heat_sink"],
    shieldMax: 14,
    shieldBypass: ["core_meltdown"],
    shieldDrain: DRAIN,
    resistPerDamage: 0.06,
    resistCap: 0.6,
    resistCapFor: { core_meltdown: 0.8 },
    resistDecay: 0.02,
    regen: null,
    satellites: 0,
    satelliteRecharge: 0,
    rechargeFraction: 0.6,
    abilityTuning: { shield_recharge: { cooldown: 30, maxUses: 2 }, heat_sink: { maxUses: 3 } },
  },
  3: {
    passives: ["energy_shield", "adaptive_resistance", "orbital_satellites", "shield_regeneration"],
    abilities: ["shield_recharge", "heat_sink", "kinetic_deflector"],
    shieldMax: 18,
    shieldBypass: ["core_meltdown"],
    shieldDrain: DRAIN,
    resistPerDamage: 0.07,
    resistCap: 0.7,
    resistCapFor: { core_meltdown: 0.85 },
    resistDecay: 0.016,
    regen: { delay: 5, base: 0.35, perSatellite: 0.2, budget: 30, downtime: 9 },
    satellites: 4,
    satelliteRecharge: 9,
    rechargeFraction: 0.5,
    abilityTuning: { shield_recharge: { cooldown: 35, maxUses: 1 } },
  },
};

export function abilityParams(level: LevelNumber, id: DefenceId) {
  const d = DEFENCES[id];
  const t = LEVEL_DEFENCES[level]?.abilityTuning[id] ?? {};
  return { duration: t.duration ?? d.duration, cooldown: t.cooldown ?? d.cooldown, maxUses: t.maxUses ?? d.maxUses };
}

/**
 * Integrity damage one use of a power can deliver with no defences (sustained powers: `seconds` of
 * effect, default duration). Adaptive resistance grows in proportion to it, so a big power adapts faster.
 */
export function potentialDamage(power: SandboxPowerId, intensity: number, seconds?: number): number {
  const p = SANDBOX_POWERS[power];
  const d = p.integrityDamage * intensityFactor(intensity);
  if (power === "meteor_shower") return d * (METEORS_PER_INTENSITY[intensity] ?? 10);
  if (p.duration) return d * (seconds ?? p.duration.default);
  return d;
}

// ---------------- orbital satellites (planet-local frame) ----------------

export const SATELLITE_ORBIT = 1.42; // planet radii
const SAT_SPEED = 0.11; // rad/s
const SAT_ORBITS: { inc: number; node: number; phase: number }[] = [
  { inc: 0.35, node: 0, phase: 0 },
  { inc: -0.5, node: 1.6, phase: 1.7 },
  { inc: 0.9, node: 3.1, phase: 3.3 },
  { inc: -1.1, node: 4.6, phase: 4.9 },
];

/** Planet-local unit direction of satellite `i` at simulation time `t` (pure; the renderer uses it too). */
export function satelliteDir(i: number, t: number): Vec3 {
  const o = SAT_ORBITS[i % SAT_ORBITS.length];
  const th = o.phase + SAT_SPEED * t * (i % 2 ? -1 : 1);
  // circle in the x–z plane, tilted about x by inc, then turned about y by node
  const x0 = Math.cos(th), z0 = Math.sin(th);
  const y1 = z0 * Math.sin(o.inc), z1 = z0 * Math.cos(o.inc);
  const cn = Math.cos(o.node), sn = Math.sin(o.node);
  return [x0 * cn + z1 * sn, y1, -x0 * sn + z1 * cn];
}

// ---------------- state ----------------

export type DefenceEvent =
  | { type: "shield_hit"; at: number; dir: Vec3; power: SandboxPowerId }
  | { type: "shield_collapse"; at: number }
  | { type: "shield_restore"; at: number; source: "recharge" | "regen" }
  | { type: "intercept"; at: number; dir: Vec3; satellite: number }
  | { type: "deflect"; at: number; dir: Vec3 }
  | { type: "satellite_destroyed"; at: number; satellite: number; by: SandboxPowerId }
  | { type: "ability"; at: number; id: DefenceId; by: "scripted" | "ai" }
  | { type: "ability_end"; at: number; id: DefenceId }
  | { type: "countered"; at: number; id: DefenceId; by: SandboxPowerId }
  | { type: "resisted"; at: number; power: SandboxPowerId; amount: number };

export interface DefenceState {
  level: LevelNumber;
  /** Last simulation time the state was advanced to. */
  t: number;
  shield: number;
  shieldMax: number;
  /** When the shield last reached zero (null while up). */
  downSince: number | null;
  collapses: number;
  lastShieldHitAt: number;
  regenUsed: number;
  resist: Record<SandboxPowerId, number>;
  satellites: { alive: boolean; readyAt: number }[];
  /** Ability id → simulation time it ends. */
  active: Partial<Record<DefenceId, number>>;
  cooldownUntil: Partial<Record<DefenceId, number>>;
  uses: Partial<Record<DefenceId, number>>;
  /** Satellite kills scheduled by a meteor shower crossing the orbit. */
  pendingKills: { satellite: number; at: number; by: SandboxPowerId }[];
  /** Recent player actions (for the director / a future AI): power, time, target. */
  recent: { power: SandboxPowerId; at: number; dir: Vec3 }[];
  /** Recent damage dealt to the planet surface per power (for the director / AI), bounded. */
  recentDamage: { power: SandboxPowerId; at: number; amount: number }[];
  /** Bounded event log the 3D layer and HUD read. `seq` increases with every event. */
  events: (DefenceEvent & { seq: number })[];
  seq: number;
}

const zeroResist = () => Object.fromEntries(SANDBOX_POWER_IDS.map((p) => [p, 0])) as Record<SandboxPowerId, number>;
const MAX_EVENTS = 24;
const MAX_RECENT = 20;

export function initialDefence(level: LevelNumber, at = 0): DefenceState | null {
  const cfg = LEVEL_DEFENCES[level];
  if (!cfg) return null;
  return {
    level, t: at, shield: cfg.shieldMax, shieldMax: cfg.shieldMax, downSince: null, collapses: 0, lastShieldHitAt: -Infinity,
    regenUsed: 0, resist: zeroResist(),
    satellites: Array.from({ length: cfg.satellites }, () => ({ alive: true, readyAt: at })),
    active: {}, cooldownUntil: {}, uses: {}, pendingKills: [], recent: [], recentDamage: [], events: [], seq: 0,
  };
}

function push(s: DefenceState, e: DefenceEvent): DefenceState {
  const seq = s.seq + 1;
  return { ...s, seq, events: [...s.events, { ...e, seq }].slice(-MAX_EVENTS) };
}

export const isActive = (s: DefenceState, id: DefenceId, at = s.t) => (s.active[id] ?? -Infinity) > at;
export const aliveSatellites = (s: DefenceState) => s.satellites.filter((x) => x.alive).length;

// ---------------- time ----------------

/** Advance the defences to simulation time `t`: resistance decay, ability expiry, satellite kills, regeneration. */
export function tickDefence(s0: DefenceState, t: number): DefenceState {
  const cfg = LEVEL_DEFENCES[s0.level]!;
  const dt = Math.max(0, t - s0.t);
  if (dt === 0 && s0.pendingKills.length === 0) return s0;
  let s: DefenceState = { ...s0, t };
  // resistance fades
  if (dt > 0) {
    const resist = { ...s.resist };
    for (const p of SANDBOX_POWER_IDS) resist[p] = Math.max(0, resist[p] - cfg.resistDecay * dt);
    s.resist = resist;
  }
  // abilities that ran out
  for (const id of Object.keys(s.active) as DefenceId[]) {
    if ((s.active[id] ?? 0) <= t) {
      const active = { ...s.active };
      delete active[id];
      s = push({ ...s, active }, { type: "ability_end", at: t, id });
    }
  }
  // satellites shredded by a meteor shower crossing their orbit
  if (s.pendingKills.length) {
    const due = s.pendingKills.filter((k) => k.at <= t);
    if (due.length) {
      s = { ...s, pendingKills: s.pendingKills.filter((k) => k.at > t) };
      for (const k of due) s = killSatellite(s, k.satellite, k.by, k.at);
    }
  }
  // regeneration (bounded by the level's budget; waits after a hit and after a collapse)
  if (cfg.regen && dt > 0 && s.shield < s.shieldMax && s.regenUsed < cfg.regen.budget) {
    const quiet = t - s.lastShieldHitAt >= cfg.regen.delay;
    const back = s.downSince === null || t - s.downSince >= cfg.regen.downtime;
    if (quiet && back) {
      const rate = cfg.regen.base + cfg.regen.perSatellite * aliveSatellites(s);
      const add = Math.min(rate * dt, s.shieldMax - s.shield, cfg.regen.budget - s.regenUsed);
      if (add > 0) {
        const wasDown = s.shield <= 0;
        s = { ...s, shield: s.shield + add, regenUsed: s.regenUsed + add, downSince: null };
        if (wasDown) s = push(s, { type: "shield_restore", at: t, source: "regen" });
      }
    }
  }
  return s;
}

function killSatellite(s: DefenceState, i: number, by: SandboxPowerId, at: number): DefenceState {
  if (!s.satellites[i]?.alive) return s;
  const satellites = s.satellites.map((x, k) => (k === i ? { ...x, alive: false } : x));
  return push({ ...s, satellites }, { type: "satellite_destroyed", at, satellite: i, by });
}

// ---------------- player actions ----------------

/**
 * A power was launched (the energy is already paid). Raises adaptive resistance to it, records it for
 * the director, and applies direct counters: freeze ends a heat sink, a meteor shower shreds the
 * satellite nearest its target (as the meteors cross the orbit), a black hole swallows nearby satellites.
 * `potential` is the damage this use can deliver (potentialDamage); `launch` is false for the laser's
 * per-second registration while it keeps firing (resistance only, no counters).
 */
export function registerUse(s0: DefenceState, power: SandboxPowerId, dir: Vec3, at: number, potential: number, launch = true): DefenceState {
  const cfg = LEVEL_DEFENCES[s0.level]!;
  let s = tickDefence(s0, Math.max(s0.t, at));
  const gain = cfg.resistPerDamage * Math.max(0, potential);
  const cap = cfg.resistCapFor[power] ?? cfg.resistCap;
  const resist = { ...s.resist, [power]: Math.min(cap, s.resist[power] + gain) };
  s = { ...s, resist };
  if (!launch) return s;
  s = { ...s, recent: [...s.recent, { power, at, dir }].slice(-MAX_RECENT) };
  if (power === "freeze" && isActive(s, "heat_sink", at)) {
    const active = { ...s.active };
    delete active.heat_sink;
    s = push({ ...s, active }, { type: "countered", at, id: "heat_sink", by: "freeze" });
  }
  if (power === "meteor_shower" && aliveSatellites(s) > 0) {
    let best = -1, bd = Infinity;
    s.satellites.forEach((x, i) => {
      if (!x.alive || s.pendingKills.some((k) => k.satellite === i)) return;
      const d = arcDistance(satelliteDir(i, at + 1.2), dir);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) s = { ...s, pendingKills: [...s.pendingKills, { satellite: best, at: at + 1.2, by: power }] };
  }
  return s;
}

/** Black hole pull, once per sustain tick: satellites passing within ~75° of it are swallowed. */
export function blackHolePull(s0: DefenceState, dir: Vec3, at: number): DefenceState {
  let s = tickDefence(s0, Math.max(s0.t, at));
  s.satellites.forEach((x, i) => {
    if (x.alive && arcDistance(satelliteDir(i, at), dir) < 1.3) s = killSatellite(s, i, "black_hole", at);
  });
  return s;
}

export type HitOutcome = "surface" | "shield" | "intercept" | "deflect";

export interface HitResult {
  state: DefenceState;
  outcome: HitOutcome;
  /** Multiplier for the surface (integrity) damage of this hit: 0 when absorbed. */
  scale: number;
}

/** Surface damage multiplier from resistance and heat sink (before the shield). */
export function damageFactor(s: DefenceState, power: SandboxPowerId, at = s.t): number {
  let f = 1 - s.resist[power];
  if ((power === "laser" || power === "core_meltdown") && isActive(s, "heat_sink", at)) f *= 0.35;
  return f;
}

/** Would the shield block this power right now? (also used by the renderer to stop surface stamping) */
export function shieldBlocks(s: DefenceState, power: SandboxPowerId): boolean {
  const cfg = LEVEL_DEFENCES[s.level]!;
  return s.shield > 0 && !cfg.shieldBypass.includes(power);
}

/**
 * Resolve one hit of `raw` integrity damage (the registry value the planet reducer would apply).
 * Projectiles (asteroid, meteors) may be deflected or intercepted first. Returns the new state, what
 * happened, and the multiplier the planet reducer must apply.
 */
export function resolveHit(s0: DefenceState, power: SandboxPowerId, dir: Vec3, raw: number, at: number): HitResult {
  const cfg = LEVEL_DEFENCES[s0.level]!;
  let s = tickDefence(s0, Math.max(s0.t, at));
  const projectile = power === "asteroid" || power === "meteor_shower";
  if (projectile && isActive(s, "kinetic_deflector", at)) {
    return { state: push(s, { type: "deflect", at, dir }), outcome: "deflect", scale: 0 };
  }
  if (power === "asteroid") {
    const sat = s.satellites.findIndex((x) => x.alive && x.readyAt <= at);
    if (sat >= 0) {
      const satellites = s.satellites.map((x, k) => (k === sat ? { ...x, readyAt: at + cfg.satelliteRecharge } : x));
      return { state: push({ ...s, satellites }, { type: "intercept", at, dir, satellite: sat }), outcome: "intercept", scale: 0 };
    }
  }
  const f = damageFactor(s, power, at);
  if (shieldBlocks(s, power)) {
    const drain = raw * cfg.shieldDrain[power] * f;
    const shield = Math.max(0, s.shield - drain);
    s = push({ ...s, shield, lastShieldHitAt: at }, { type: "shield_hit", at, dir, power });
    if (shield <= 0) s = push({ ...s, downSince: at, collapses: s.collapses + 1 }, { type: "shield_collapse", at });
    return { state: s, outcome: "shield", scale: 0 };
  }
  s = { ...s, recentDamage: [...s.recentDamage, { power, at, amount: raw * f }].slice(-MAX_RECENT) };
  if (f < 0.75) s = push(s, { type: "resisted", at, power, amount: 1 - f });
  return { state: s, outcome: "surface", scale: f };
}

// ---------------- ability choice (scripted now, AI later) ----------------

/** Abilities that may legally be used right now (the only ids a director or AI may pick). */
export function legalDefenceChoices(s: DefenceState, at = s.t): DefenceId[] {
  const cfg = LEVEL_DEFENCES[s.level]!;
  return cfg.abilities.filter((id) => {
    const p = abilityParams(s.level, id);
    if (isActive(s, id, at)) return false;
    if ((s.cooldownUntil[id] ?? -Infinity) > at) return false;
    if ((s.uses[id] ?? 0) >= p.maxUses) return false;
    if (id === "shield_recharge" && s.shield >= s.shieldMax * 0.5) return false; // nothing to recharge
    return true;
  });
}

export type ChoiceCheck = { ok: true; state: DefenceState } | { ok: false; error: string };

/** Validate and apply one ability choice. Anything not in legalDefenceChoices() is refused. */
export function applyDefenceChoice(s0: DefenceState, id: unknown, at: number, by: "scripted" | "ai" = "scripted"): ChoiceCheck {
  if (typeof id !== "string" || !(id in DEFENCES)) return { ok: false, error: "Unknown defence." };
  const did = id as DefenceId;
  const s1 = tickDefence(s0, Math.max(s0.t, at));
  if (!legalDefenceChoices(s1, at).includes(did)) return { ok: false, error: `${DEFENCES[did].name} is not available now.` };
  const cfg = LEVEL_DEFENCES[s1.level]!;
  const p = abilityParams(s1.level, did);
  let s: DefenceState = {
    ...s1,
    uses: { ...s1.uses, [did]: (s1.uses[did] ?? 0) + 1 },
    cooldownUntil: { ...s1.cooldownUntil, [did]: at + p.cooldown },
  };
  if (p.duration > 0) s = { ...s, active: { ...s.active, [did]: at + p.duration } };
  s = push(s, { type: "ability", at, id: did, by });
  if (did === "shield_recharge") {
    const shield = Math.min(s.shieldMax, s.shield + s.shieldMax * cfg.rechargeFraction);
    const wasDown = s.shield <= 0;
    s = { ...s, shield, downSince: null };
    if (wasDown) s = push(s, { type: "shield_restore", at, source: "recharge" });
  }
  return { ok: true, state: s };
}

/**
 * SCRIPTED (deterministic, not AI) director: reacts to what the player just did.
 * - recharge a shield that has been down for a few seconds (or nearly gone);
 * - a heat sink when most recent surface damage came from laser / meltdown;
 * - a kinetic deflector after a burst of asteroids / meteors.
 */
export function scriptedDefenceChoice(s: DefenceState, at = s.t): DefenceId | null {
  const legal = legalDefenceChoices(s, at);
  if (!legal.length) return null;
  if (legal.includes("shield_recharge") && s.downSince !== null && at - s.downSince >= 6) return "shield_recharge";
  const win = (sec: number) => s.recentDamage.filter((d) => at - d.at <= sec);
  const dmg = win(8);
  const total = dmg.reduce((a, d) => a + d.amount, 0);
  const heat = dmg.filter((d) => d.power === "laser" || d.power === "core_meltdown").reduce((a, d) => a + d.amount, 0);
  if (legal.includes("heat_sink") && total >= 1.5 && heat / total >= 0.5) return "heat_sink";
  const kinetic = s.recent.filter((r) => at - r.at <= 6 && (r.power === "asteroid" || r.power === "meteor_shower")).length;
  if (legal.includes("kinetic_deflector") && kinetic >= 3) return "kinetic_deflector";
  return null;
}

/** Convenience: advance time and let the scripted director act (what the game calls every tick). */
export function stepDefence(s0: DefenceState, at: number): DefenceState {
  const s = tickDefence(s0, Math.max(s0.t, at));
  const choice = scriptedDefenceChoice(s, at);
  if (!choice) return s;
  const r = applyDefenceChoice(s, choice, at, "scripted");
  return r.ok ? r.state : s;
}

/** Compact, serialisable summary (HUD, developer panel, future AI prompt). */
export function defenceSummary(s: DefenceState) {
  return {
    level: s.level,
    shield: Math.round((s.shield / s.shieldMax) * 1000) / 10,
    satellites: aliveSatellites(s),
    active: (Object.keys(s.active) as DefenceId[]).map((id) => ({ id, left: Math.max(0, Math.round(((s.active[id] ?? 0) - s.t) * 10) / 10) })),
    resist: Object.fromEntries(SANDBOX_POWER_IDS.filter((p) => s.resist[p] > 0.01).map((p) => [p, Math.round(s.resist[p] * 100)])),
    regenLeft: LEVEL_DEFENCES[s.level]?.regen ? Math.max(0, Math.round((LEVEL_DEFENCES[s.level]!.regen!.budget - s.regenUsed) * 10) / 10) : 0,
    legal: legalDefenceChoices(s),
  };
}
