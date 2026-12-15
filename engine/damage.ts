// Deterministic damage + turn resolution (blueprint p. 4).

import {
  ENERGY_RECOVERY,
  LEVELS,
  MAX_ENERGY,
  MAX_HEALTH,
  POWERS,
} from "./registry";
import type {
  LevelNumber,
  PowerId,
  ResolvedThreat,
  Severity,
  Threat,
  ThreatOutcome,
  TurnResult,
} from "./types";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** low/medium/high → min/mid/max of the level's damage range. */
export function baseDamageFor(level: LevelNumber, severity: Severity): number {
  const { min, max } = LEVELS[level].damageRange;
  if (severity === "low") return min;
  if (severity === "high") return max;
  return Math.round((min + max) / 2);
}

/**
 * Fix base damage for the threats of one turn.
 * Design decision: if a multi-threat turn exceeds the combined cap (65),
 * the second threat's base is reduced so the total equals the cap exactly.
 */
export function resolveThreats(level: LevelNumber, threats: Threat[]): ResolvedThreat[] {
  const cap = LEVELS[level].combinedDamageCap;
  let used = 0;
  return threats.map((t, i) => {
    let base = baseDamageFor(level, t.severity);
    if (i > 0) base = Math.max(0, Math.min(base, cap - used));
    used += base;
    return { ...t, baseDamage: base };
  });
}

export function totalCost(actions: PowerId[]): number {
  return actions.reduce((sum, id) => sum + POWERS[id].cost, 0);
}

/** Strongest matching reduction among selected powers — no additive stacking. */
export function bestReduction(
  threat: ResolvedThreat,
  actions: PowerId[],
): { reduction: number; reducedBy: PowerId | null } {
  let reduction = 0;
  let reducedBy: PowerId | null = null;
  for (const id of actions) {
    const r = POWERS[id].reductions[threat.type] ?? 0;
    if (r > reduction) {
      reduction = r;
      reducedBy = id;
    }
  }
  return { reduction, reducedBy };
}

export interface ResolveInput {
  level: LevelNumber;
  turn: number;
  health: number;
  energy: number;
  threats: ResolvedThreat[];
  /** Must already be validated (see validation.ts). */
  actions: PowerId[];
}

/**
 * Resolve exactly one turn. Order: charge costs → per-threat rounded residual
 * damage → subtract & clamp → if alive: repair, then +10 energy (cap 100).
 */
export function resolveTurn(input: ResolveInput): TurnResult {
  const { level, turn, health, energy, threats, actions } = input;
  const energyCost = totalCost(actions);
  const energyAfterCost = energy - energyCost;

  const outcomes: ThreatOutcome[] = threats.map((t) => {
    const { reduction, reducedBy } = bestReduction(t, actions);
    const damage = Math.round(t.baseDamage * (1 - reduction));
    return {
      type: t.type,
      severity: t.severity,
      baseDamage: t.baseDamage,
      reduction,
      reducedBy,
      damage,
    };
  });

  const totalDamage = outcomes.reduce((s, o) => s + o.damage, 0);
  let healthAfter = clamp(health - totalDamage, 0, MAX_HEALTH);
  const survived = healthAfter > 0;

  let healed = 0;
  let energyRecovered = 0;
  let energyAfter = energyAfterCost;

  if (survived) {
    const heal = actions.reduce((s, id) => s + (POWERS[id].heal ?? 0), 0);
    const newHealth = clamp(healthAfter + heal, 0, MAX_HEALTH);
    healed = newHealth - healthAfter;
    healthAfter = newHealth;

    const newEnergy = clamp(energyAfterCost + ENERGY_RECOVERY, 0, MAX_ENERGY);
    energyRecovered = newEnergy - energyAfterCost;
    energyAfter = newEnergy;
  }

  return {
    level,
    turn,
    actions: [...actions],
    threats: outcomes,
    energyCost,
    totalDamage,
    healed,
    energyRecovered,
    healthBefore: health,
    healthAfter,
    energyBefore: energy,
    energyAfter,
    survived,
  };
}
