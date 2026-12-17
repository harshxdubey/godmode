// CONQUEST — the planetary destruction campaign. Pure, deterministic rules (no React, no randomness).
//
// Conquest reuses the Free Destruction engine unchanged: same planet, powers, damage rules and
// permanent damage grid. This module only adds the campaign layer on top:
//   cosmic energy per attempt · energy cost per power · three campaign lives · win / lose ·
//   level unlocking · score · 1–3 stars.
//
// Planetary defences (levels 2–3) come from the shared registry in `sandbox/defences.ts` (shields,
// adaptive resistance, satellites, timed abilities). Level 1 has none ("minimal resistance").

import { LEVEL_DEFENCES, type DefenceId } from "./defences";
import { SANDBOX_POWERS, SANDBOX_POWER_IDS, intensityFactor, type SandboxPowerId } from "./registry";

export type LevelId = 1 | 2 | 3;

export interface LevelDef {
  id: LevelId;
  name: string;
  planet: "earth" | "mars_like" | "alien";
  /** Display name of the world (levels 2–3 are fictional). */
  planetName: string;
  /** One line shown before the attempt starts. */
  brief: string;
  /** Short tip (discovering weaknesses is part of the fun). */
  tip: string;
  /** Cosmic energy available per attempt. */
  energy: number;
  /** Fraction of the energy budget left over for 3 and 2 stars (any win = at least 1 star). */
  stars: { three: number; two: number };
  /** Playable in this build. */
  available: boolean;
  /** Defence ids from the shared registry (sandbox/defences.ts). Empty = no resistance. */
  defences: DefenceId[];
}

function defencesOf(level: 2 | 3): DefenceId[] {
  const c = LEVEL_DEFENCES[level]!;
  return [...c.passives, ...c.abilities];
}

export const CONQUEST_LEVELS: Record<LevelId, LevelDef> = {
  1: {
    id: 1,
    name: "The First Collapse",
    planet: "earth",
    planetName: "Earth",
    brief: "Destroy Earth before your cosmic energy runs out.",
    tip: "Ice and fire react. Freeze a fresh crater.",
    energy: 1080,
    stars: { three: 0.3, two: 0.12 },
    available: true,
    defences: [],
  },
  2: {
    id: 2,
    name: "The Last Defence",
    planet: "mars_like",
    planetName: "Cindra",
    brief: "A shielded red world that adapts to your attacks.",
    tip: "Ice shatters shields. The core has no shield.",
    energy: 1700,
    stars: { three: 0.2, two: 0.08 },
    available: true,
    defences: defencesOf(2),
  },
  3: {
    id: 3,
    name: "The Immortal World",
    planet: "alien",
    planetName: "Nyxara",
    brief: "Regenerating shields, orbital satellites, adaptive defences.",
    tip: "Meteors shred satellites. Never repeat yourself.",
    energy: 1950,
    stars: { three: 0.12, two: 0.05 },
    available: true,
    defences: defencesOf(3),
  },
};

export const LEVEL_IDS: LevelId[] = [1, 2, 3];
export const CAMPAIGN_LIVES = 3;

/** Energy for one use of a tap/sustained power (sustained powers: their default duration). */
export function energyCost(power: SandboxPowerId, intensity: number): number {
  const p = SANDBOX_POWERS[power];
  if (p.interaction === "hold") return laserCostPerSecond(intensity); // minimum to start: 1 s of fire
  return Math.round(p.energyCost * intensityFactor(intensity));
}

/** The laser drains energy while it fires. */
export function laserCostPerSecond(intensity: number): number {
  return Math.round(SANDBOX_POWERS.laser.energyCost * intensityFactor(intensity) * 10) / 10;
}

/** The cheapest thing the player could still do (any power, any intensity). */
export function cheapestCost(): number {
  let min = Infinity;
  for (const id of SANDBOX_POWER_IDS) {
    const p = SANDBOX_POWERS[id];
    if (!p.implemented) continue;
    min = Math.min(min, id === "laser" ? laserCostPerSecond(p.intensity.min) * 0.25 : energyCost(id, p.intensity.min));
  }
  return min;
}

// ---------------- campaign state ----------------

export type AttemptStatus = "briefing" | "playing" | "won" | "failed" | "game_over" | "campaign_complete";

export interface ConquestState {
  level: LevelId;
  lives: number;
  energy: number;
  /** Total energy spent this attempt (for the summary). */
  spent: number;
  status: AttemptStatus;
  /** Simulation time when the attempt started / ended (pauses and speed are handled by the engine). */
  startedAt: number;
  endedAt: number;
  result: AttemptResult | null;
}

export interface AttemptResult {
  level: LevelId;
  score: number;
  stars: 0 | 1 | 2 | 3;
  energyLeft: number;
  seconds: number;
}

export type ConquestAction =
  | { type: "BEGIN"; at: number }
  | { type: "SPEND"; amount: number }
  /** Atomic check-and-charge: deducts only if the full amount is affordable, otherwise returns the SAME state. */
  | { type: "CHARGE"; amount: number }
  /** Give back a charge whose attack could not launch (never above the level's energy). */
  | { type: "REFUND"; amount: number }
  | { type: "WIN"; at: number }
  | { type: "FAIL"; at: number }
  | { type: "RETRY" }
  | { type: "NEXT_LEVEL" }
  | { type: "SELECT_LEVEL"; level: LevelId }
  | { type: "RESTART_CAMPAIGN" };

export function initialConquest(level: LevelId = 1): ConquestState {
  return { level, lives: CAMPAIGN_LIVES, energy: CONQUEST_LEVELS[level].energy, spent: 0, status: "briefing", startedAt: 0, endedAt: 0, result: null };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function canAfford(s: ConquestState, cost: number): boolean {
  return s.status === "playing" && s.energy + 1e-9 >= cost;
}

/** Score for a won attempt: completion + energy saved + speed. Deterministic. */
export function scoreAttempt(level: LevelId, energyLeft: number, seconds: number): { score: number; stars: 1 | 2 | 3 } {
  const def = CONQUEST_LEVELS[level];
  const left = Math.max(0, energyLeft) / def.energy;
  const stars: 1 | 2 | 3 = left >= def.stars.three ? 3 : left >= def.stars.two ? 2 : 1;
  const score = 1000 * level + Math.round(energyLeft * 5) + Math.max(0, Math.round((300 - seconds) * 2)) + stars * 250;
  return { score, stars };
}

/** The result a WIN at simulation time `at` produces (also used to record personal bests). */
export function resultFor(s: ConquestState, at: number): AttemptResult {
  const seconds = Math.max(0, at - s.startedAt);
  const { score, stars } = scoreAttempt(s.level, s.energy, seconds);
  return { level: s.level, score, stars, energyLeft: s.energy, seconds: Math.round(seconds * 10) / 10 };
}

export function conquestReducer(s: ConquestState, a: ConquestAction): ConquestState {
  switch (a.type) {
    case "BEGIN":
      if (s.status !== "briefing") return s;
      return { ...s, status: "playing", startedAt: a.at, energy: CONQUEST_LEVELS[s.level].energy, spent: 0, result: null };
    case "SPEND": {
      if (s.status !== "playing" || !(a.amount > 0)) return s;
      const amount = Math.min(a.amount, s.energy); // never below zero
      return { ...s, energy: round1(s.energy - amount), spent: round1(s.spent + amount) };
    }
    case "CHARGE": {
      if (!(a.amount > 0) || !canAfford(s, a.amount)) return s; // unchanged object = refused
      return { ...s, energy: round1(s.energy - a.amount), spent: round1(s.spent + a.amount) };
    }
    case "REFUND": {
      if (s.status !== "playing" || !(a.amount > 0)) return s;
      const back = Math.min(a.amount, s.spent, CONQUEST_LEVELS[s.level].energy - s.energy);
      return { ...s, energy: round1(s.energy + back), spent: round1(s.spent - back) };
    }
    case "WIN":
      if (s.status !== "playing") return s; // a win is decided once
      return { ...s, status: "won", endedAt: a.at, result: resultFor(s, a.at) };
    case "FAIL": {
      if (s.status !== "playing") return s;
      const lives = s.lives - 1;
      return { ...s, lives, status: lives <= 0 ? "game_over" : "failed", endedAt: a.at, result: null };
    }
    case "RETRY":
      // restore the current planet and its initial resources (the life was already consumed by FAIL)
      if (s.status !== "failed" && s.status !== "won") return s;
      return { ...s, status: "briefing", energy: CONQUEST_LEVELS[s.level].energy, spent: 0, result: null };
    case "NEXT_LEVEL": {
      if (s.status !== "won") return s;
      const next = (s.level + 1) as LevelId;
      if (s.level === 3) return { ...s, status: "campaign_complete" };
      if (!CONQUEST_LEVELS[next].available) return s; // not built yet
      return { ...s, level: next, status: "briefing", energy: CONQUEST_LEVELS[next].energy, spent: 0, result: null };
    }
    case "SELECT_LEVEL":
      if (s.status === "playing") return s;
      if (!CONQUEST_LEVELS[a.level].available) return s;
      return { ...s, level: a.level, status: "briefing", energy: CONQUEST_LEVELS[a.level].energy, spent: 0, result: null };
    case "RESTART_CAMPAIGN":
      return initialConquest(1);
  }
}

/**
 * Lose condition: the planet is still alive, nothing is still in flight or burning, and the player
 * cannot afford even the cheapest attack. (A "give up" button also exists; it consumes a life.)
 */
export function isOutOfOptions(s: ConquestState, planetAlive: boolean, effectsActive: boolean): boolean {
  return s.status === "playing" && planetAlive && !effectsActive && s.energy + 1e-9 < cheapestCost();
}
