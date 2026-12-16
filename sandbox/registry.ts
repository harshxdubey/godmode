// Destruction Sandbox ACTION REGISTRY — the single source of truth for every sandbox power.
// Used by both game modes: Free Destruction (no energy) and Conquest (energy, lives, levels).
//
// Every power is plain data: id, targeting, allowed intensity, duration limits, deterministic damage
// rules, the visual effect it maps to, and its Conquest energy cost. The UI, the
// simulation, the tests and the future AI agent all read from here. The AI may only produce
// { power, target, intensity, duration } objects that are validated against this table — it can
// never generate or run code.

import { WORLD_POPULATION } from "./geo/worldGrid";

export type SandboxPowerId = "asteroid" | "meteor_shower" | "laser" | "freeze" | "black_hole" | "core_meltdown";

export type PowerCategory = "cosmic" | "energy" | "destructive" | "defensive" | "ai";

/** tap = one tap fires it; hold = active while the pointer is held (laser). */
export type Interaction = "tap" | "hold";

/**
 * How the power changes the simulation:
 *  - impact: discrete events (each asteroid / meteor / freeze lands once)
 *  - sustained: damage proportional to elapsed SIMULATION time (laser, black hole, meltdown)
 */
export type Delivery = "impact" | "sustained";

/** Visual systems in the effects engine. */
export type EffectKind = "projectile" | "projectile_swarm" | "beam" | "ice" | "singularity" | "core_heat";

export interface IntensityRange {
  min: number;
  max: number;
  default: number;
}

export interface DurationLimits {
  /** seconds of simulation time */
  min: number;
  max: number;
  default: number;
}

export interface SandboxPowerDef {
  id: SandboxPowerId;
  name: string;
  category: PowerCategory;
  interaction: Interaction;
  delivery: Delivery;
  effect: EffectKind;
  /** Built and playable in the current release. */
  implemented: boolean;
  phase: "3A" | "3B";
  description: string;
  /** Short targeting instruction shown in the HUD. */
  hint: string;
  /** Every current power targets one point on the planet surface. */
  targeting: "surface_point";
  intensity: IntensityRange;
  /** Only for sustained powers (and the laser's maximum single hold). */
  duration: DurationLimits | null;
  /**
   * Deterministic damage. Impact powers: per event. Sustained powers: per simulation second.
   * Both are multiplied by intensityFactor(intensity).
   */
  integrityDamage: number; // percentage points
  populationLoss: { land: number; ocean: number }; // fraction of current population (per event / per second)
  /** Visual crater / region radius in radians of arc at intensity 2 (scaled by intensityFactor for freeze). */
  craterRadius: number;
  /**
   * Conquest mode: cosmic energy cost at intensity 2 (scaled by intensityFactor, like damage).
   * Sustained powers pay once for their default duration — except the hold-to-fire laser, whose
   * cost is PER SECOND of firing. Free Destruction ignores energy.
   */
  energyCost: number;
}

/** Intensity 1/2/3 → damage multiplier. Shared by every power. */
export const INTENSITY_FACTOR: Record<number, number> = { 1: 0.6, 2: 1, 3: 1.5 };
/**
 * How tough the planet is. Every power's integrity damage (and the combo bonuses) is divided by this, so the
 * planet takes this many times longer to destroy. 3 = owner request (16 Dec 2026): destruction should take a long time.
 */
export const DURABILITY = 3;

export function intensityFactor(intensity: number): number {
  return INTENSITY_FACTOR[intensity] ?? 1;
}

/** Meteors per shower at each intensity (bounded by the effects pool). */
export const METEORS_PER_INTENSITY: Record<number, number> = { 1: 6, 2: 10, 3: 16 };
/** Shower spread (radians of arc around the target) and arrival window (seconds). */
export const SHOWER_SPREAD = 0.2;
export const SHOWER_WINDOW = 1.8;

/** Seconds after landing during which a crater counts as "hot" (molten) for interaction rules. */
export const HOT_SECONDS = 14;
/** Freeze over a hot area: extra integrity damage per quenched hot region (thermal shock), capped. */
export const THERMAL_SHOCK_DAMAGE = 1 / DURABILITY;
export const THERMAL_SHOCK_MAX = 3;
/** A hot impact landing inside ice: extra integrity damage (steam explosion). */
export const STEAM_BLAST_DAMAGE = 0.5 / DURABILITY;

/** Sustained damage is flushed to the simulation in fixed quanta of simulation time. */
export const SUSTAIN_QUANTUM = 0.25;

export const SANDBOX_POWERS: Record<SandboxPowerId, SandboxPowerDef> = {
  asteroid: {
    id: "asteroid",
    name: "Asteroid",
    category: "cosmic",
    interaction: "tap",
    delivery: "impact",
    effect: "projectile",
    implemented: true,
    phase: "3A",
    description: "A burning asteroid strikes the chosen point and leaves a molten crater.",
    hint: "Tap Earth to strike",
    targeting: "surface_point",
    intensity: { min: 1, max: 3, default: 2 },
    duration: null,
    integrityDamage: 4 / DURABILITY,
    populationLoss: { land: 0.02, ocean: 0.006 },
    craterRadius: 0.075,
    energyCost: 20,
  },
  meteor_shower: {
    id: "meteor_shower",
    name: "Meteor Shower",
    category: "cosmic",
    interaction: "tap",
    delivery: "impact",
    effect: "projectile_swarm",
    implemented: true,
    phase: "3B",
    description: "A swarm of burning rocks rains down around the chosen point.",
    hint: "Tap Earth to call a shower",
    targeting: "surface_point",
    intensity: { min: 1, max: 3, default: 2 },
    duration: null,
    integrityDamage: 1.2 / DURABILITY, // per meteor
    populationLoss: { land: 0.006, ocean: 0.0015 }, // per meteor
    craterRadius: 0.032,
    energyCost: 30,
  },
  black_hole: {
    id: "black_hole",
    name: "Black Hole",
    category: "cosmic",
    interaction: "tap",
    delivery: "sustained",
    effect: "singularity",
    implemented: true,
    phase: "3B",
    description: "A singularity opens above the chosen point and tears at the planet until it collapses.",
    hint: "Tap Earth to open a black hole above it",
    targeting: "surface_point",
    intensity: { min: 1, max: 3, default: 2 },
    duration: { min: 4, max: 20, default: 10 },
    integrityDamage: 1.2 / DURABILITY, // per second
    populationLoss: { land: 0.006, ocean: 0.006 }, // per second
    craterRadius: 0.05,
    energyCost: 40,
  },
  laser: {
    id: "laser",
    name: "Laser Beam",
    category: "energy",
    interaction: "hold",
    delivery: "sustained",
    effect: "beam",
    implemented: true,
    phase: "3B",
    description: "Hold to fire a continuous beam that carves burning trails.",
    hint: "Hold and drag on Earth to fire",
    targeting: "surface_point",
    intensity: { min: 1, max: 3, default: 2 },
    duration: { min: 0.25, max: 8, default: 3 }, // max single hold, then it must cool
    integrityDamage: 1.5 / DURABILITY, // per second
    populationLoss: { land: 0.008, ocean: 0.002 }, // per second
    craterRadius: 0.022,
    energyCost: 4,
  },
  freeze: {
    id: "freeze",
    name: "Absolute Freeze",
    category: "energy",
    interaction: "tap",
    delivery: "impact",
    effect: "ice",
    implemented: true,
    phase: "3B",
    description: "Ice spreads from the chosen point. Freezing molten ground causes thermal shock.",
    hint: "Tap Earth to freeze a region",
    targeting: "surface_point",
    intensity: { min: 1, max: 3, default: 2 },
    duration: null,
    integrityDamage: 1 / DURABILITY,
    populationLoss: { land: 0.006, ocean: 0.001 },
    craterRadius: 0.28,
    energyCost: 8,
  },
  core_meltdown: {
    id: "core_meltdown",
    name: "Core Meltdown",
    category: "destructive",
    interaction: "tap",
    delivery: "sustained",
    effect: "core_heat",
    implemented: true,
    phase: "3B",
    description: "The core overheats: lava cracks spread from the chosen point across the planet.",
    hint: "Tap Earth to start a meltdown there",
    targeting: "surface_point",
    intensity: { min: 1, max: 3, default: 2 },
    duration: { min: 4, max: 20, default: 12 },
    integrityDamage: 1.6 / DURABILITY, // per second
    populationLoss: { land: 0.01, ocean: 0.01 }, // per second
    craterRadius: 0,
    energyCost: 50,
  },
};

export const SANDBOX_POWER_IDS = Object.keys(SANDBOX_POWERS) as SandboxPowerId[];

export const CATEGORIES: { id: PowerCategory; name: string }[] = [
  { id: "cosmic", name: "Cosmic objects" },
  { id: "energy", name: "Energy" },
  { id: "destructive", name: "Destructive" },
  { id: "defensive", name: "Defensive" },
  { id: "ai", name: "AI" },
];

export function isSandboxPowerId(v: unknown): v is SandboxPowerId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(SANDBOX_POWERS, v);
}

/** Freeze radius grows with intensity. */
export function freezeRadius(intensity: number): number {
  return SANDBOX_POWERS.freeze.craterRadius * (0.75 + 0.25 * intensity);
}

/** Real starting population: sum of Natural Earth country estimates (see sandbox/geo/worldGrid.ts). */
export const START_POPULATION = WORLD_POPULATION;
/** Most damage-region records kept in state (visual scars persist separately). */
export const MAX_REGION_RECORDS = 300;
