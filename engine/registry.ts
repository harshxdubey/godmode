// THE single source of truth for powers, threats and levels (blueprint pp. 3–4).
// UI, tests, AI prompts and RAG must read values from here — never duplicate numbers.

import type { LevelDef, LevelNumber, PowerDef, PowerId, ThreatId } from "./types";

export const START_LIVES = 3;
export const MAX_HEALTH = 100;
export const MAX_ENERGY = 100;
export const ENERGY_RECOVERY = 10;
export const MAX_POWERS_PER_TURN = 2;

export const POWERS: Record<PowerId, PowerDef> = {
  shield: {
    id: "shield",
    name: "Shield",
    cost: 20,
    reductions: { meteor: 0.65, solar: 0.2 },
    description: "Blue energy bubble. Meteor −65%, solar −20%.",
  },
  deflect: {
    id: "deflect",
    name: "Deflect",
    cost: 15,
    reductions: { meteor: 0.8 },
    description: "Curves incoming rocks away. Meteor −80%.",
  },
  gravity: {
    id: "gravity",
    name: "Gravity Well",
    cost: 25,
    reductions: { meteor: 0.5, gravity: 0.7 },
    description: "Orbital distortion. Meteor −50%, gravity −70%.",
  },
  freeze: {
    id: "freeze",
    name: "Freeze",
    cost: 15,
    reductions: { solar: 0.45 },
    description: "Spreading ice cools the crust. Solar −45%.",
  },
  repair: {
    id: "repair",
    name: "Repair",
    cost: 30,
    reductions: {},
    heal: 25,
    description: "Heals 25 HP if the planet survives the turn.",
  },
  pulse: {
    id: "pulse",
    name: "Pulse",
    cost: 25,
    reductions: { meteor: 0.4, freeze: 0.4 },
    description: "Expanding shockwave. Meteor −40%, freeze −40%.",
  },
  slow_time: {
    id: "slow_time",
    name: "Slow Time",
    cost: 20,
    reductions: { meteor: 0.25, solar: 0.25, gravity: 0.25, freeze: 0.25 },
    description: "Slows everything. All threats −25%.",
  },
  heat_control: {
    id: "heat_control",
    name: "Heat Control",
    cost: 15,
    reductions: { solar: 0.75, freeze: 0.8 },
    description: "Atmospheric regulation. Solar −75%, freeze −80%.",
  },
  pass: {
    id: "pass",
    name: "Pass",
    cost: 0,
    reductions: {},
    description: "No protection, no cost. Must be used alone.",
  },
};

export const POWER_IDS = Object.keys(POWERS) as PowerId[];

export const THREATS: Record<ThreatId, { id: ThreatId; name: string; description: string }> = {
  meteor: { id: "meteor", name: "Meteor Strike", description: "A rock storm on a collision course." },
  solar: { id: "solar", name: "Solar Flare", description: "A burst of radiation scorches the surface." },
  gravity: { id: "gravity", name: "Gravity Wave", description: "Tidal forces tear at the crust." },
  freeze: { id: "freeze", name: "Deep Freeze", description: "A cold front plunges the planet into ice." },
};

export const THREAT_IDS = Object.keys(THREATS) as ThreatId[];

export const LEVELS: Record<LevelNumber, LevelDef> = {
  1: {
    level: 1,
    name: "First Contact",
    turns: 3,
    damageRange: { min: 18, max: 28 },
    allowedThreats: ["meteor", "solar"],
    maxThreatsPerTurn: 1,
    combinedDamageCap: 65,
  },
  2: {
    level: 2,
    name: "Cosmic Warfare",
    turns: 4,
    damageRange: { min: 24, max: 38 },
    allowedThreats: ["meteor", "solar", "gravity", "freeze"],
    maxThreatsPerTurn: 1,
    combinedDamageCap: 65,
  },
  3: {
    level: 3,
    name: "Last Universe",
    turns: 5,
    damageRange: { min: 28, max: 42 },
    allowedThreats: ["meteor", "solar", "gravity", "freeze"],
    maxThreatsPerTurn: 2,
    combinedDamageCap: 65,
  },
};

export const FINAL_LEVEL: LevelNumber = 3;
