// Seeded PRACTICE opponent — offline, rule-based, NOT AI.
// Stands in for CHAOS until a school-approved model is configured (Phase 4).
// Always labelled in the UI. Same seed + same history → same threats.

import { LEVELS, POWERS } from "./registry";
import { nextRandom, weightedIndex } from "./rng";
import type { HistoryEntry, LevelNumber, Severity, Threat, ThreatId } from "./types";

export const PRACTICE_OPPONENT_LABEL = "Practice opponent — offline, not AI";

/** L3 turns that use two threats ("selected two-threat turns"). */
export const DUAL_THREAT_TURNS: Record<LevelNumber, number[]> = { 1: [], 2: [], 3: [2, 4] };

const SEVERITY_WEIGHTS: Record<LevelNumber, [Severity, number][]> = {
  1: [["low", 3], ["medium", 2], ["high", 1]],
  2: [["low", 2], ["medium", 3], ["high", 2]],
  3: [["low", 1], ["medium", 3], ["high", 3]],
};

/**
 * Mild adaptation: threats the player's recent defences countered well become
 * less likely, so the practice opponent probes for gaps. (The live CHAOS AI in
 * Phase 4 will do this with reasoning; this is a simple deterministic stand-in.)
 */
function threatWeights(level: LevelNumber, history: HistoryEntry[]): [ThreatId, number][] {
  const recent = history.slice(-3);
  return LEVELS[level].allowedThreats.map((t) => {
    let weight = 4;
    for (const h of recent) {
      const best = Math.max(0, ...h.actions.map((a) => POWERS[a].reductions[t] ?? 0));
      weight -= best * 2; // well-covered threat → lower weight (min stays > 0)
    }
    return [t, Math.max(1, weight)];
  });
}

function pickSeverity(level: LevelNumber, state: number): [Severity, number] {
  const table = SEVERITY_WEIGHTS[level];
  const [i, next] = weightedIndex(table.map(([, w]) => w), state);
  return [table[i][0], next];
}

export function choosePracticeThreats(
  level: LevelNumber,
  turn: number,
  history: HistoryEntry[],
  rngState: number,
): { threats: Threat[]; rngState: number } {
  let state = rngState;
  const count = LEVELS[level].maxThreatsPerTurn === 2 && DUAL_THREAT_TURNS[level].includes(turn) ? 2 : 1;

  const pool = threatWeights(level, history);
  const threats: Threat[] = [];
  for (let n = 0; n < count; n++) {
    const available = pool.filter(([t]) => !threats.some((x) => x.type === t));
    const [i, s1] = weightedIndex(available.map(([, w]) => w), state);
    const [severity, s2] = pickSeverity(level, s1);
    threats.push({ type: available[i][0], severity });
    state = s2;
  }
  // advance once more so consecutive calls diverge even with identical inputs
  state = nextRandom(state)[1];
  return { threats, rngState: state };
}
