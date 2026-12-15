// Pure game state machine (blueprint p. 3). Drive it with gameReducer.
// Phases: welcome → awaiting_action → (turn_result | level_complete | life_lost | game_over | victory) → …

import { resolveThreats, resolveTurn } from "./damage";
import { choosePracticeThreats } from "./practiceOpponent";
import { FINAL_LEVEL, LEVELS, MAX_ENERGY, MAX_HEALTH, START_LIVES } from "./registry";
import { levelScore } from "./scoring";
import type { GameState, LevelNumber, PowerId } from "./types";
import { validateActions } from "./validation";

export type GameAction =
  | { type: "START_RUN"; seed: number; runId: string }
  | { type: "SUBMIT_ACTIONS"; actions: PowerId[] }
  | { type: "CONTINUE" }
  | { type: "RESTART" }
  | { type: "CLEAR_ERROR" };

export function initialState(): GameState {
  return {
    mode: "guardian",
    opponent: "practice",
    runId: "",
    phase: "welcome",
    level: 1,
    turn: 1,
    lives: START_LIVES,
    health: MAX_HEALTH,
    energy: MAX_ENERGY,
    score: 0,
    levelScores: [],
    currentThreats: [],
    lastResult: null,
    history: [],
    rngState: 1,
    error: null,
  };
}

/** Opponent picks the threat for the current level/turn. */
function withNewThreat(state: GameState): GameState {
  const { threats, rngState } = choosePracticeThreats(state.level, state.turn, state.history, state.rngState);
  return {
    ...state,
    currentThreats: resolveThreats(state.level, threats),
    rngState,
    phase: "awaiting_action",
    error: null,
  };
}

/** Fresh level start or retry: full health/energy, turn 1. */
function startLevel(state: GameState, level: LevelNumber): GameState {
  return withNewThreat({
    ...state,
    level,
    turn: 1,
    health: MAX_HEALTH,
    energy: MAX_ENERGY,
    lastResult: null,
  });
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "START_RUN": {
      const fresh: GameState = {
        ...initialState(),
        runId: action.runId,
        rngState: action.seed | 0,
      };
      return startLevel(fresh, 1);
    }

    case "SUBMIT_ACTIONS": {
      // Guard: only one resolution per turn; ignore stale/double submits.
      if (state.phase !== "awaiting_action") return state;

      const v = validateActions(action.actions, state.energy);
      if (!v.ok) return { ...state, error: v.error };

      const result = resolveTurn({
        level: state.level,
        turn: state.turn,
        health: state.health,
        energy: state.energy,
        threats: state.currentThreats,
        actions: v.actions,
      });

      const base: GameState = {
        ...state,
        health: result.healthAfter,
        energy: result.energyAfter,
        lastResult: result,
        error: null,
        history: [
          ...state.history,
          {
            level: state.level,
            turn: state.turn,
            threats: state.currentThreats.map(({ type, severity }) => ({ type, severity })),
            actions: v.actions,
            damage: result.totalDamage,
          },
        ],
      };

      if (!result.survived) {
        const lives = state.lives - 1;
        return { ...base, lives, phase: lives > 0 ? "life_lost" : "game_over" };
      }

      const levelDef = LEVELS[state.level];
      if (state.turn >= levelDef.turns) {
        // Level cleared: award points once.
        const points = levelScore(levelDef.turns, result.healthAfter, result.energyAfter);
        return {
          ...base,
          score: state.score + points,
          levelScores: [...state.levelScores, points],
          phase: state.level === FINAL_LEVEL ? "victory" : "level_complete",
        };
      }

      return { ...base, phase: "turn_result" };
    }

    case "CONTINUE": {
      switch (state.phase) {
        case "turn_result":
          return withNewThreat({ ...state, turn: state.turn + 1 });
        case "level_complete":
          return startLevel(state, (state.level + 1) as LevelNumber);
        case "life_lost":
          // Retry current level; incomplete level points were never added.
          return startLevel(state, state.level);
        default:
          return state;
      }
    }

    case "RESTART":
      // Clears the run. High score lives outside the engine (lib/storage.ts).
      return initialState();

    case "CLEAR_ERROR":
      return { ...state, error: null };

    default:
      return state;
  }
}
