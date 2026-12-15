// Business-rule validation for a proposed set of powers.
// Used for button input now and for AI-proposed actions in Phase 4.
// Invalid input never advances the turn or spends energy.

import { MAX_POWERS_PER_TURN, POWERS } from "./registry";
import type { PowerId } from "./types";

export type ValidationResult =
  | { ok: true; actions: PowerId[]; cost: number }
  | { ok: false; error: string };

export function isPowerId(value: unknown): value is PowerId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(POWERS, value);
}

export function validateActions(actions: unknown[], energy: number): ValidationResult {
  if (!Array.isArray(actions) || actions.length === 0) {
    return { ok: false, error: "Choose at least one power (or Pass)." };
  }
  if (actions.length > MAX_POWERS_PER_TURN) {
    return { ok: false, error: `You can use at most ${MAX_POWERS_PER_TURN} powers per turn.` };
  }
  for (const a of actions) {
    if (!isPowerId(a)) return { ok: false, error: `Unknown power: ${String(a).slice(0, 40)}` };
  }
  const ids = actions as PowerId[];
  if (new Set(ids).size !== ids.length) {
    return { ok: false, error: "Each power can only be used once per turn." };
  }
  if (ids.includes("pass") && ids.length > 1) {
    return { ok: false, error: "Pass must be used on its own." };
  }
  const cost = ids.reduce((s, id) => s + POWERS[id].cost, 0);
  if (cost > energy) {
    return { ok: false, error: `Not enough energy: needs ${cost}, you have ${energy}.` };
  }
  return { ok: true, actions: ids, cost };
}
