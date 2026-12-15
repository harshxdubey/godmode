// Core types for the deterministic GODMODE engine. No React, no I/O.

export type PowerId =
  | "shield"
  | "deflect"
  | "gravity"
  | "freeze"
  | "repair"
  | "pulse"
  | "slow_time"
  | "heat_control"
  | "pass";

export type ThreatId = "meteor" | "solar" | "gravity" | "freeze";

export type Severity = "low" | "medium" | "high";

export type LevelNumber = 1 | 2 | 3;

export interface Threat {
  type: ThreatId;
  severity: Severity;
}

/** A threat after the engine has fixed its base damage (deterministic). */
export interface ResolvedThreat extends Threat {
  baseDamage: number;
}

export interface PowerDef {
  id: PowerId;
  name: string;
  cost: number;
  /** Fractional reduction per threat (0–1). Unlisted threats = 0. */
  reductions: Partial<Record<ThreatId, number>>;
  /** HP healed if the planet survives the turn. */
  heal?: number;
  description: string;
}

export interface LevelDef {
  level: LevelNumber;
  name: string;
  turns: number;
  damageRange: { min: number; max: number };
  allowedThreats: ThreatId[];
  /** Max threats in one turn. */
  maxThreatsPerTurn: 1 | 2;
  /** Cap on combined base damage for multi-threat turns. */
  combinedDamageCap: number;
}

export interface ThreatOutcome {
  type: ThreatId;
  severity: Severity;
  baseDamage: number;
  /** Strongest matching reduction among chosen powers (0–1). */
  reduction: number;
  /** Which power gave that reduction, if any. */
  reducedBy: PowerId | null;
  damage: number;
}

export interface TurnResult {
  level: LevelNumber;
  turn: number;
  actions: PowerId[];
  threats: ThreatOutcome[];
  energyCost: number;
  totalDamage: number;
  healed: number;
  energyRecovered: number;
  healthBefore: number;
  healthAfter: number;
  energyBefore: number;
  energyAfter: number;
  survived: boolean;
}

export type GamePhase =
  | "welcome"
  | "awaiting_action" // threat shown, player chooses powers
  | "turn_result" // resolved; pause between turns
  | "level_complete"
  | "life_lost"
  | "game_over"
  | "victory";

export type OpponentKind = "practice"; // "live_ai" arrives in Phase 4

export interface HistoryEntry {
  level: LevelNumber;
  turn: number;
  threats: Threat[];
  actions: PowerId[];
  damage: number;
}

export interface GameState {
  mode: "guardian";
  opponent: OpponentKind;
  runId: string;
  phase: GamePhase;
  level: LevelNumber;
  turn: number; // 1-based within current level
  lives: number;
  health: number;
  energy: number;
  /** Points from completed levels only. */
  score: number;
  levelScores: number[];
  currentThreats: ResolvedThreat[];
  lastResult: TurnResult | null;
  history: HistoryEntry[];
  /** Seeded RNG state for the practice opponent. */
  rngState: number;
  /** Last validation error, shown to player; turn did not advance. */
  error: string | null;
}
