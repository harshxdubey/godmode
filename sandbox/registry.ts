// Destruction Sandbox power registry — single source of truth for sandbox powers.
// Separate from the Guardian engine registry (engine/registry.ts); nothing here affects competitive play.
// The future AI agent will receive this list (ids, descriptions, targeting) and may only call these ids.

export type SandboxPowerId = "asteroid" | "meteor_shower" | "laser" | "freeze" | "black_hole" | "core_meltdown";

export type PowerCategory = "cosmic" | "energy" | "destructive" | "defensive" | "ai";

export type Interaction = "tap" | "hold";

export interface SandboxPowerDef {
  id: SandboxPowerId;
  name: string;
  category: PowerCategory;
  interaction: Interaction;
  /** Built and playable in the current release. */
  implemented: boolean;
  /** Which build phase delivers it (shown on locked tiles). */
  phase: "3A" | "3B";
  description: string;
  /** Deterministic simulation effect per impact. */
  integrityDamage: number; // percentage points
  populationLoss: { land: number; ocean: number }; // fraction of current population
  /** Visual crater radius in radians of arc on the planet surface. */
  craterRadius: number;
}

export const SANDBOX_POWERS: Record<SandboxPowerId, SandboxPowerDef> = {
  asteroid: {
    id: "asteroid",
    name: "Asteroid",
    category: "cosmic",
    interaction: "tap",
    implemented: true,
    phase: "3A",
    description: "A burning asteroid strikes the chosen point and leaves a molten crater.",
    integrityDamage: 4,
    populationLoss: { land: 0.02, ocean: 0.006 },
    craterRadius: 0.075,
  },
  meteor_shower: {
    id: "meteor_shower",
    name: "Meteor Shower",
    category: "cosmic",
    interaction: "tap",
    implemented: false,
    phase: "3B",
    description: "Several smaller rocks rain down around the chosen point.",
    integrityDamage: 6,
    populationLoss: { land: 0.025, ocean: 0.008 },
    craterRadius: 0.035,
  },
  black_hole: {
    id: "black_hole",
    name: "Black Hole",
    category: "cosmic",
    interaction: "tap",
    implemented: false,
    phase: "3B",
    description: "A vortex with a glowing accretion disk distorts and devours the planet.",
    integrityDamage: 0,
    populationLoss: { land: 0, ocean: 0 },
    craterRadius: 0,
  },
  laser: {
    id: "laser",
    name: "Laser Beam",
    category: "energy",
    interaction: "hold",
    implemented: false,
    phase: "3B",
    description: "Hold to sweep a continuous beam that leaves burning trails.",
    integrityDamage: 0.5,
    populationLoss: { land: 0.004, ocean: 0.001 },
    craterRadius: 0.02,
  },
  freeze: {
    id: "freeze",
    name: "Freeze",
    category: "energy",
    interaction: "tap",
    implemented: false,
    phase: "3B",
    description: "Ice spreads across the chosen region.",
    integrityDamage: 1,
    populationLoss: { land: 0.005, ocean: 0.001 },
    craterRadius: 0.25,
  },
  core_meltdown: {
    id: "core_meltdown",
    name: "Core Meltdown",
    category: "destructive",
    interaction: "tap",
    implemented: false,
    phase: "3B",
    description: "Glowing cracks spread from the core across the surface.",
    integrityDamage: 10,
    populationLoss: { land: 0.05, ocean: 0.05 },
    craterRadius: 0,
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

export const START_POPULATION = 8_100_000_000;
/** Most damage-region records kept in state (visual scars persist separately). */
export const MAX_REGION_RECORDS = 300;
