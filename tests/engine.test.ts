import { describe, expect, it } from "vitest";
import { baseDamageFor, resolveThreats, resolveTurn } from "../engine/damage";
import { gameReducer, initialState, type GameAction } from "../engine/game";
import { choosePracticeThreats } from "../engine/practiceOpponent";
import { LEVELS, POWERS, POWER_IDS } from "../engine/registry";
import { levelScore } from "../engine/scoring";
import type { GameState, PowerId, ResolvedThreat } from "../engine/types";
import { validateActions } from "../engine/validation";

const meteor30: ResolvedThreat = { type: "meteor", severity: "medium", baseDamage: 30 };
const solar30: ResolvedThreat = { type: "solar", severity: "medium", baseDamage: 30 };

const run = (state: GameState, ...actions: GameAction[]) => actions.reduce(gameReducer, state);
const start = (seed = 42) => gameReducer(initialState(), { type: "START_RUN", seed, runId: "test" });

describe("damage — blueprint worked examples (p. 4)", () => {
  it("30-damage meteor + deflect → 6 damage, energy 100 − 15 + 10 = 95", () => {
    const r = resolveTurn({ level: 1, turn: 1, health: 100, energy: 100, threats: [meteor30], actions: ["deflect"] });
    expect(r.totalDamage).toBe(6);
    expect(r.healthAfter).toBe(94);
    expect(r.energyAfter).toBe(95);
  });

  it("30-damage solar + heat_control (75%) → 8 damage via Math.round", () => {
    const r = resolveTurn({ level: 1, turn: 1, health: 100, energy: 100, threats: [solar30], actions: ["heat_control"] });
    expect(r.totalDamage).toBe(8);
  });

  it("uses strongest reduction only — no additive stacking", () => {
    const r = resolveTurn({ level: 1, turn: 1, health: 100, energy: 100, threats: [meteor30], actions: ["shield", "deflect"] });
    expect(r.threats[0].reduction).toBe(0.8);
    expect(r.threats[0].reducedBy).toBe("deflect");
    expect(r.totalDamage).toBe(6);
  });

  it("unlisted interactions give 0% reduction", () => {
    const r = resolveTurn({ level: 1, turn: 1, health: 100, energy: 100, threats: [solar30], actions: ["deflect"] });
    expect(r.totalDamage).toBe(30);
  });

  it("sums rounded residual damage across dual threats", () => {
    const r = resolveTurn({ level: 3, turn: 2, health: 100, energy: 100, threats: [meteor30, solar30], actions: ["deflect", "heat_control"] });
    expect(r.totalDamage).toBe(6 + 8);
  });

  it("clamps health at 0 and skips repair/energy recovery when destroyed", () => {
    const big: ResolvedThreat = { type: "meteor", severity: "high", baseDamage: 42 };
    const r = resolveTurn({ level: 3, turn: 1, health: 10, energy: 50, threats: [big], actions: ["repair"] });
    expect(r.healthAfter).toBe(0);
    expect(r.survived).toBe(false);
    expect(r.healed).toBe(0);
    expect(r.energyAfter).toBe(20); // cost charged, no recovery
  });

  it("repair heals 25 after surviving, capped at 100", () => {
    const r = resolveTurn({ level: 1, turn: 1, health: 60, energy: 100, threats: [solar30], actions: ["repair"] });
    expect(r.healthAfter).toBe(60 - 30 + 25);
    const capped = resolveTurn({ level: 1, turn: 1, health: 100, energy: 100, threats: [solar30], actions: ["repair", "heat_control"] });
    expect(capped.healthAfter).toBe(100);
  });

  it("energy recovery is capped at 100", () => {
    const r = resolveTurn({ level: 1, turn: 1, health: 100, energy: 100, threats: [solar30], actions: ["pass"] });
    expect(r.energyAfter).toBe(100);
  });
});

describe("severity and threat caps", () => {
  it("maps low/medium/high to min/mid/max", () => {
    expect([baseDamageFor(1, "low"), baseDamageFor(1, "medium"), baseDamageFor(1, "high")]).toEqual([18, 23, 28]);
    expect([baseDamageFor(2, "low"), baseDamageFor(2, "medium"), baseDamageFor(2, "high")]).toEqual([24, 31, 38]);
    expect([baseDamageFor(3, "low"), baseDamageFor(3, "medium"), baseDamageFor(3, "high")]).toEqual([28, 35, 42]);
  });

  it("caps combined dual-threat base damage at 65", () => {
    const t = resolveThreats(3, [{ type: "meteor", severity: "high" }, { type: "solar", severity: "high" }]);
    expect(t.map((x) => x.baseDamage)).toEqual([42, 23]);
    expect(t[0].baseDamage + t[1].baseDamage).toBe(65);
  });

  it("practice opponent respects level rules", () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const level of [1, 2, 3] as const) {
        for (let turn = 1; turn <= LEVELS[level].turns; turn++) {
          const { threats } = choosePracticeThreats(level, turn, [], seed);
          expect(threats.length).toBeLessThanOrEqual(LEVELS[level].maxThreatsPerTurn);
          for (const t of threats) expect(LEVELS[level].allowedThreats).toContain(t.type);
          expect(new Set(threats.map((t) => t.type)).size).toBe(threats.length);
        }
      }
    }
  });

  it("practice opponent is deterministic for a seed", () => {
    expect(choosePracticeThreats(2, 1, [], 7)).toEqual(choosePracticeThreats(2, 1, [], 7));
  });
});

describe("validation and cost", () => {
  it("rejects empty, >2, unknown, duplicate, pass-combos and unaffordable", () => {
    expect(validateActions([], 100).ok).toBe(false);
    expect(validateActions(["shield", "deflect", "freeze"], 100).ok).toBe(false);
    expect(validateActions(["laser"], 100).ok).toBe(false);
    expect(validateActions(["shield", "shield"], 100).ok).toBe(false);
    expect(validateActions(["pass", "shield"], 100).ok).toBe(false);
    expect(validateActions(["repair", "gravity"], 50).ok).toBe(false); // 55 > 50
  });

  it("accepts a valid affordable pair and reports cost", () => {
    const v = validateActions(["shield", "deflect"], 35);
    expect(v).toEqual({ ok: true, actions: ["shield", "deflect"], cost: 35 });
  });

  it("pass is free", () => {
    expect(validateActions(["pass"], 0)).toEqual({ ok: true, actions: ["pass"], cost: 0 });
  });

  it("invalid command does not advance the turn or spend energy", () => {
    const s = start();
    const after = gameReducer(s, { type: "SUBMIT_ACTIONS", actions: ["shield", "shield"] });
    expect(after.turn).toBe(s.turn);
    expect(after.energy).toBe(s.energy);
    expect(after.phase).toBe("awaiting_action");
    expect(after.error).toBeTruthy();
    expect(after.history).toHaveLength(0);
  });

  it("ignores a double submit (only one resolution per turn)", () => {
    const s = start();
    const once = gameReducer(s, { type: "SUBMIT_ACTIONS", actions: ["pass"] });
    const twice = gameReducer(once, { type: "SUBMIT_ACTIONS", actions: ["pass"] });
    expect(twice).toBe(once);
  });
});

describe("scoring", () => {
  it("level score = 100×turns + 5×health + 2×energy", () => {
    expect(levelScore(3, 80, 70)).toBe(300 + 400 + 140);
  });
});

describe("lives, retry, game over, restart", () => {
  /** Force a destroyed planet by putting health at 1 and passing. */
  const dieOnce = (s: GameState) => gameReducer({ ...s, health: 1 }, { type: "SUBMIT_ACTIONS", actions: ["pass"] });

  it("losing all health costs a life and retries the level from turn 1 at full stats", () => {
    let s = start();
    s = run(s, { type: "SUBMIT_ACTIONS", actions: ["pass"] }, { type: "CONTINUE" }); // reach turn 2
    expect(s.turn).toBe(2);
    s = dieOnce(s);
    expect(s.phase).toBe("life_lost");
    expect(s.lives).toBe(2);
    s = gameReducer(s, { type: "CONTINUE" });
    expect(s).toMatchObject({ phase: "awaiting_action", level: 1, turn: 1, health: 100, energy: 100, lives: 2 });
  });

  it("discards incomplete level points on retry and keeps completed levels", () => {
    let s = start();
    s = { ...s, level: 2, score: 777, levelScores: [777] };
    s = gameReducer(dieOnce(s), { type: "CONTINUE" });
    expect(s.score).toBe(777);
    expect(s.level).toBe(2);
  });

  it("no lives left → game over", () => {
    let s = start();
    for (let i = 0; i < 3; i++) {
      s = dieOnce(s);
      if (s.phase === "life_lost") s = gameReducer(s, { type: "CONTINUE" });
    }
    expect(s.phase).toBe("game_over");
    expect(s.lives).toBe(0);
    expect(gameReducer(s, { type: "CONTINUE" })).toBe(s); // cannot continue
  });

  it("restart clears the run", () => {
    const s = gameReducer(dieOnce(start()), { type: "RESTART" });
    expect(s).toEqual(initialState());
  });
});

/** Greedy bot: cheapest-among-least-damage affordable combo, preferring repair when hurt. */
function greedyChoice(s: GameState): PowerId[] {
  const singles = POWER_IDS.map((p) => [p]);
  const pairs: PowerId[][] = [];
  const nonPass = POWER_IDS.filter((p) => p !== "pass");
  for (let i = 0; i < nonPass.length; i++)
    for (let j = i + 1; j < nonPass.length; j++) pairs.push([nonPass[i], nonPass[j]]);
  let best: PowerId[] = ["pass"];
  let bestScore = -Infinity;
  for (const combo of [...singles, ...pairs]) {
    if (!validateActions(combo, s.energy).ok) continue;
    const r = resolveTurn({ level: s.level, turn: s.turn, health: s.health, energy: s.energy, threats: s.currentThreats, actions: combo });
    if (!r.survived) continue;
    // value: health matters more, keep some energy for later turns
    const value = r.healthAfter * 1.0 + r.energyAfter * 0.6;
    if (value > bestScore) {
      bestScore = value;
      best = combo;
    }
  }
  return best;
}

function playFullRun(seed: number): GameState {
  let s = start(seed);
  for (let guard = 0; guard < 200; guard++) {
    if (s.phase === "awaiting_action") s = gameReducer(s, { type: "SUBMIT_ACTIONS", actions: greedyChoice(s) });
    else if (["turn_result", "level_complete", "life_lost"].includes(s.phase)) s = gameReducer(s, { type: "CONTINUE" });
    else break;
  }
  return s;
}

describe("affordable survival path for every level (p. 4)", () => {
  it("a reasonable strategy wins all three levels across 300 seeds", () => {
    const outcomes = { victory: 0, game_over: 0, other: 0, livesLost: 0 };
    for (let seed = 1; seed <= 300; seed++) {
      const s = playFullRun(seed);
      if (s.phase === "victory") outcomes.victory++;
      else if (s.phase === "game_over") outcomes.game_over++;
      else outcomes.other++;
      outcomes.livesLost += 3 - s.lives;
    }
    expect(outcomes.other).toBe(0);
    expect(outcomes.game_over).toBe(0);
    expect(outcomes.victory).toBe(300);
  });

  it("victory score equals sum of three level scores", () => {
    const s = playFullRun(5);
    expect(s.phase).toBe("victory");
    expect(s.levelScores).toHaveLength(3);
    expect(s.score).toBe(s.levelScores.reduce((a, b) => a + b, 0));
  });

  it("passing every turn eventually loses (the game has real stakes)", () => {
    let s = start(9);
    for (let guard = 0; guard < 200; guard++) {
      if (s.phase === "awaiting_action") s = gameReducer(s, { type: "SUBMIT_ACTIONS", actions: ["pass"] });
      else if (["turn_result", "level_complete", "life_lost"].includes(s.phase)) s = gameReducer(s, { type: "CONTINUE" });
      else break;
    }
    expect(s.phase).toBe("game_over");
  });
});

describe("registry sanity", () => {
  it("matches blueprint costs", () => {
    expect(Object.fromEntries(POWER_IDS.map((p) => [p, POWERS[p].cost]))).toEqual({
      shield: 20, deflect: 15, gravity: 25, freeze: 15, repair: 30, pulse: 25, slow_time: 20, heat_control: 15, pass: 0,
    });
  });
});
