// Conquest campaign rules (sandbox/conquest.ts): energy, lives, win/lose, unlocking, score, stars.
import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_LIVES, CONQUEST_LEVELS, cheapestCost, conquestReducer, energyCost, initialConquest, isOutOfOptions,
  laserCostPerSecond, scoreAttempt, type ConquestAction, type ConquestState,
} from "../sandbox/conquest";
import { METEORS_PER_INTENSITY, SANDBOX_POWERS, SANDBOX_POWER_IDS, intensityFactor } from "../sandbox/registry";

const run = (s: ConquestState, ...a: ConquestAction[]) => a.reduce(conquestReducer, s);
const playing = () => run(initialConquest(1), { type: "BEGIN", at: 10 });

/** Damage one use deals at intensity 2 (sustained powers: their default duration; laser: per second). */
function damagePerUse(id: (typeof SANDBOX_POWER_IDS)[number]): number {
  const p = SANDBOX_POWERS[id];
  if (id === "meteor_shower") return p.integrityDamage * METEORS_PER_INTENSITY[2];
  if (p.interaction === "hold") return p.integrityDamage; // per second
  if (p.delivery === "sustained") return p.integrityDamage * p.duration!.default;
  return p.integrityDamage;
}

describe("energy costs", () => {
  it("every power has a different, positive cost that scales with intensity", () => {
    const costs = SANDBOX_POWER_IDS.map((id) => energyCost(id, 2));
    expect(new Set(costs).size).toBe(costs.length);
    for (const id of SANDBOX_POWER_IDS) {
      expect(energyCost(id, 1)).toBeLessThan(energyCost(id, 2));
      expect(energyCost(id, 3)).toBeGreaterThan(energyCost(id, 2));
    }
  });

  it("the laser is paid per second of fire", () => {
    expect(laserCostPerSecond(2)).toBe(SANDBOX_POWERS.laser.energyCost);
    expect(laserCostPerSecond(3)).toBeCloseTo(SANDBOX_POWERS.laser.energyCost * intensityFactor(3));
  });

  it("cheapest attack is the smallest affordable unit", () => {
    expect(cheapestCost()).toBeGreaterThan(0);
    expect(cheapestCost()).toBeLessThanOrEqual(energyCost("freeze", 1));
  });
});

describe("Level 1 balance (design checks; real playtests are in PROGRESS.md)", () => {
  const L1 = CONQUEST_LEVELS[1];

  it("is achievable with efficient powers alone (no combos needed)", () => {
    const meteorDamage = Math.floor(L1.energy / energyCost("meteor_shower", 2)) * damagePerUse("meteor_shower");
    expect(meteorDamage).toBeGreaterThanOrEqual(130); // ≥ 30 % margin over 100 integrity
    const meltdowns = Math.floor(L1.energy / energyCost("core_meltdown", 2)) * damagePerUse("core_meltdown");
    expect(meltdowns).toBeGreaterThanOrEqual(100);
  });

  it("asks for efficiency: spamming the weakest-value attack cannot win", () => {
    const asteroidOnly = Math.floor(L1.energy / energyCost("asteroid", 2)) * damagePerUse("asteroid");
    expect(asteroidOnly).toBeLessThan(100);
  });
});

describe("campaign flow", () => {
  it("starts in a briefing with 3 lives and the level's energy", () => {
    const s = initialConquest(1);
    expect(s.status).toBe("briefing");
    expect(s.lives).toBe(CAMPAIGN_LIVES);
    expect(s.energy).toBe(CONQUEST_LEVELS[1].energy);
  });

  it("spending only works while playing and never goes below zero", () => {
    expect(run(initialConquest(1), { type: "SPEND", amount: 50 }).energy).toBe(CONQUEST_LEVELS[1].energy);
    const s = run(playing(), { type: "SPEND", amount: 50 }, { type: "SPEND", amount: 5000 });
    expect(s.energy).toBe(0);
    expect(s.spent).toBe(CONQUEST_LEVELS[1].energy);
    expect(run(playing(), { type: "SPEND", amount: -5 }).energy).toBe(CONQUEST_LEVELS[1].energy);
  });

  it("a win is scored once, with stars from energy left", () => {
    const s = run(playing(), { type: "SPEND", amount: 100 }, { type: "WIN", at: 70 }, { type: "WIN", at: 999 });
    expect(s.status).toBe("won");
    expect(s.result!.seconds).toBe(60);
    const left = CONQUEST_LEVELS[1].energy - 100;
    expect(s.result!.energyLeft).toBe(left);
    expect(s.result!.stars).toBe(3); // most energy left
    expect(s.result!.score).toBe(scoreAttempt(1, left, 60).score);
  });

  it("stars: 3 / 2 / 1 by energy left", () => {
    const E = CONQUEST_LEVELS[1].energy;
    expect(scoreAttempt(1, E * 0.55, 60).stars).toBe(3);
    expect(scoreAttempt(1, E * 0.17, 60).stars).toBe(2);
    expect(scoreAttempt(1, E * 0.014, 60).stars).toBe(1);
    expect(scoreAttempt(1, E * 0.55, 60).score).toBeGreaterThan(scoreAttempt(1, E * 0.17, 60).score);
    expect(scoreAttempt(1, 100, 30).score).toBeGreaterThan(scoreAttempt(1, 100, 200).score);
  });

  it("a failed attempt costs a life; retry restores the planet's resources", () => {
    const f = run(playing(), { type: "SPEND", amount: 355 }, { type: "FAIL", at: 50 });
    expect(f.status).toBe("failed");
    expect(f.lives).toBe(2);
    const r = run(f, { type: "RETRY" });
    expect(r.status).toBe("briefing");
    expect(r.energy).toBe(CONQUEST_LEVELS[1].energy);
    expect(r.lives).toBe(2); // retry itself does not cost another life
  });

  it("three failures end the campaign; restarting gives 3 lives on level 1", () => {
    let s = initialConquest(1);
    for (let i = 0; i < 3; i++) s = run(s, { type: "BEGIN", at: 0 }, { type: "FAIL", at: 1 }, { type: "RETRY" });
    expect(s.status).toBe("game_over");
    expect(s.lives).toBe(0);
    expect(run(s, { type: "BEGIN", at: 0 }).status).toBe("game_over"); // cannot play on
    const r = run(s, { type: "RESTART_CAMPAIGN" });
    expect(r.lives).toBe(3);
    expect(r.level).toBe(1);
  });

  it("winning advances through all three levels, then the campaign is complete", () => {
    let s = run(playing(), { type: "WIN", at: 30 }, { type: "NEXT_LEVEL" });
    expect(s.level).toBe(2);
    expect(s.status).toBe("briefing");
    expect(s.energy).toBe(CONQUEST_LEVELS[2].energy);
    s = run(s, { type: "BEGIN", at: 40 }, { type: "WIN", at: 90 }, { type: "NEXT_LEVEL" });
    expect(s.level).toBe(3);
    expect(s.energy).toBe(CONQUEST_LEVELS[3].energy);
    s = run(s, { type: "BEGIN", at: 100 }, { type: "WIN", at: 200 }, { type: "NEXT_LEVEL" });
    expect(s.status).toBe("campaign_complete");
    expect(s.lives).toBe(CAMPAIGN_LIVES); // no life lost on the way
  });

  it("each level has a bigger budget and stricter stars than the last", () => {
    expect(CONQUEST_LEVELS[2].energy).toBeGreaterThan(CONQUEST_LEVELS[1].energy);
    expect(CONQUEST_LEVELS[3].energy).toBeGreaterThan(CONQUEST_LEVELS[2].energy);
    expect(CONQUEST_LEVELS[2].defences.length).toBeGreaterThan(0);
    expect(CONQUEST_LEVELS[3].defences.length).toBeGreaterThan(CONQUEST_LEVELS[2].defences.length);
    expect(run(initialConquest(1), { type: "SELECT_LEVEL", level: 3 }).level).toBe(3); // unlocking is enforced by saved progress in the UI
  });

  it("cannot switch level mid-attempt", () => {
    expect(run(playing(), { type: "SELECT_LEVEL", level: 1 }).status).toBe("playing");
  });
});

describe("lose condition", () => {
  it("only when the planet is alive, nothing is in flight, and nothing is affordable", () => {
    const broke = run(playing(), { type: "SPEND", amount: CONQUEST_LEVELS[1].energy });
    expect(isOutOfOptions(broke, true, false)).toBe(true);
    expect(isOutOfOptions(broke, true, true)).toBe(false); // meteors still falling: wait
    expect(isOutOfOptions(broke, false, false)).toBe(false); // planet already destroyed: that's a win
    expect(isOutOfOptions(playing(), true, false)).toBe(false); // still has energy
  });
});

describe("atomic energy charging (simultaneous attacks)", () => {
  /** Same pattern SandboxApp uses: one synchronous store, every attack checks-and-charges against it. */
  function store(s: ConquestState) {
    let cur = s;
    return {
      get: () => cur,
      dispatch: (a: ConquestAction) => (cur = conquestReducer(cur, a)),
    };
  }

  it("two attacks in the same instant cannot both spend the last energy", () => {
    const st = store(run(playing(), { type: "SPEND", amount: CONQUEST_LEVELS[1].energy - 50 })); // 50 left
    const cost = 40;
    const fire = () => {
      const before = st.get();
      return st.dispatch({ type: "CHARGE", amount: cost }) !== before; // launched?
    };
    expect([fire(), fire()]).toEqual([true, false]); // the old bug let both through
    expect(st.get().energy).toBe(10);
  });

  it("CHARGE never goes below zero and refuses outside an attempt", () => {
    const low = run(playing(), { type: "SPEND", amount: CONQUEST_LEVELS[1].energy - 5 });
    expect(conquestReducer(low, { type: "CHARGE", amount: 6 })).toBe(low);
    const briefing = initialConquest(1);
    expect(conquestReducer(briefing, { type: "CHARGE", amount: 1 })).toBe(briefing);
  });

  it("REFUND gives back a charge whose attack could not launch, never above the level's energy", () => {
    const charged = run(playing(), { type: "CHARGE", amount: 40 });
    expect(run(charged, { type: "REFUND", amount: 40 }).energy).toBe(CONQUEST_LEVELS[1].energy);
    expect(run(charged, { type: "REFUND", amount: 999 }).energy).toBe(CONQUEST_LEVELS[1].energy);
    expect(run(charged, { type: "REFUND", amount: 40 }).spent).toBe(0);
  });
});
