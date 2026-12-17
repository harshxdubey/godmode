// Planetary defences (sandbox/defences.ts) and Conquest balance (sandbox/balance.ts, real rules, scripted players).
import { describe, expect, it } from "vitest";
import { STRATEGIES, greedy, simulate, spam, type Strategy } from "../sandbox/balance";
import { CONQUEST_LEVELS } from "../sandbox/conquest";
import {
  ABILITY_IDS, DEFENCES, LEVEL_DEFENCES, abilityParams, aliveSatellites, applyDefenceChoice, blackHolePull, initialDefence, isActive,
  legalDefenceChoices, potentialDamage, registerUse, resolveHit, satelliteDir, scriptedDefenceChoice, shieldBlocks, stepDefence, tickDefence,
  type DefenceState,
} from "../sandbox/defences";
import { arcDistance, type Vec3 } from "../sandbox/geo";
import { SANDBOX_POWER_IDS } from "../sandbox/registry";

const D: Vec3 = [1, 0, 0];
const L2 = () => initialDefence(2)!;
const L3 = () => initialDefence(3)!;

describe("defence registry", () => {
  it("every ability has a duration, cooldown, use limit, visual and counter", () => {
    for (const id of ABILITY_IDS) {
      const d = DEFENCES[id];
      expect(d.cooldown).toBeGreaterThan(0);
      expect(d.maxUses).toBeGreaterThan(0);
      expect(d.visual.length).toBeGreaterThan(10);
      expect(d.counter.length).toBeGreaterThan(10);
    }
  });
  it("levels only use registered defences; level 1 has none", () => {
    expect(LEVEL_DEFENCES[1]).toBeNull();
    expect(initialDefence(1)).toBeNull();
    for (const l of [2, 3] as const) {
      const c = LEVEL_DEFENCES[l]!;
      for (const id of [...c.passives, ...c.abilities]) expect(DEFENCES[id]).toBeDefined();
      for (const id of c.abilities) expect(DEFENCES[id].kind).toBe("ability");
      // never an impossible level: every resistance below 100 %, the meltdown always bypasses the shield
      for (const p of SANDBOX_POWER_IDS) expect(c.resistCapFor[p] ?? c.resistCap).toBeLessThan(1);
      expect(c.shieldBypass).toContain("core_meltdown");
      expect(CONQUEST_LEVELS[l].available).toBe(true);
    }
  });
});

describe("energy shield", () => {
  it("absorbs surface damage, drains, and collapses at zero", () => {
    let s = L2();
    const r = resolveHit(s, "asteroid", D, 1, 1);
    expect(r.outcome).toBe("shield");
    expect(r.scale).toBe(0);
    expect(r.state.shield).toBeLessThan(s.shield);
    s = r.state;
    for (let i = 0; i < 30 && s.shield > 0; i++) s = resolveHit(s, "freeze", D, 0.5, 2 + i * 0.1).state;
    expect(s.shield).toBe(0);
    expect(s.collapses).toBe(1);
    expect(s.events.some((e) => e.type === "shield_collapse")).toBe(true);
    const after = resolveHit(s, "asteroid", D, 1, 10);
    expect(after.outcome).toBe("surface");
    expect(after.scale).toBeGreaterThan(0);
  });
  it("freeze drains it 4× faster than an asteroid of the same damage (its weakness)", () => {
    const a = resolveHit(L2(), "asteroid", D, 1, 1).state.shield;
    const f = resolveHit(L2(), "freeze", D, 1, 1).state.shield;
    expect(L2().shield - f).toBeCloseTo(4 * (L2().shield - a), 5);
  });
  it("the core meltdown bypasses it", () => {
    const s = L2();
    expect(shieldBlocks(s, "core_meltdown")).toBe(false);
    const r = resolveHit(s, "core_meltdown", D, 1, 1);
    expect(r.outcome).toBe("surface");
    expect(r.state.shield).toBe(s.shield);
  });
  it("regeneration is bounded: never above max, never beyond the level budget, waits after a collapse", () => {
    let s = L3();
    const cfg = LEVEL_DEFENCES[3]!;
    let t = 0;
    for (let k = 0; k < 800; k++) {
      t += 0.5;
      if (k % 40 === 0) s = resolveHit(s, "laser", D, 4, t).state; // a burst every 20 s, quiet between
      s = tickDefence(s, t);
      expect(s.shield).toBeLessThanOrEqual(s.shieldMax + 1e-9);
      expect(s.regenUsed).toBeLessThanOrEqual(cfg.regen!.budget + 1e-9);
    }
    expect(s.regenUsed).toBeCloseTo(cfg.regen!.budget, 5); // budget exhausted under sustained pressure
    // after the budget is gone the shield cannot come back by regeneration
    const down = { ...s, shield: 0, downSince: t };
    expect(tickDefence(down, t + 200).shield).toBe(0);
  });
});

describe("adaptive resistance", () => {
  it("builds with repeated use, is capped below 100 %, and fades", () => {
    let s = L2();
    for (let i = 0; i < 20; i++) s = registerUse(s, "asteroid", D, i, potentialDamage("asteroid", 3));
    expect(s.resist.asteroid).toBeCloseTo(LEVEL_DEFENCES[2]!.resistCap, 5);
    expect(resolveHit({ ...s, shield: 0 }, "asteroid", D, 1, 19).scale).toBeCloseTo(1 - LEVEL_DEFENCES[2]!.resistCap, 5);
    const later = tickDefence(s, 200);
    expect(later.resist.asteroid).toBe(0);
  });
  it("big powers adapt faster than small ones (proportional to damage)", () => {
    const m = registerUse(L2(), "meteor_shower", D, 0, potentialDamage("meteor_shower", 3)).resist.meteor_shower;
    const a = registerUse(L2(), "asteroid", D, 0, potentialDamage("asteroid", 3)).resist.asteroid;
    expect(m).toBeGreaterThan(a * 3);
  });
});

describe("abilities (scripted director now, AI later)", () => {
  it("only legal choices are accepted; cooldowns and use limits hold", () => {
    let s = L2();
    expect(applyDefenceChoice(s, "nonsense", 1).ok).toBe(false);
    expect(applyDefenceChoice(s, "energy_shield", 1).ok).toBe(false); // passive, not choosable
    expect(applyDefenceChoice(s, "kinetic_deflector", 1).ok).toBe(false); // not a level-2 ability
    expect(applyDefenceChoice(s, "shield_recharge", 1).ok).toBe(false); // shield is full
    const r = applyDefenceChoice(s, "heat_sink", 1);
    expect(r.ok).toBe(true);
    s = (r as { state: DefenceState }).state;
    expect(isActive(s, "heat_sink", 2)).toBe(true);
    expect(applyDefenceChoice(s, "heat_sink", 2).ok).toBe(false); // already active / cooling down
    const p = abilityParams(2, "heat_sink");
    expect(isActive(tickDefence(s, 1 + p.duration + 0.01), "heat_sink")).toBe(false);
    expect(applyDefenceChoice(s, "heat_sink", 1 + p.cooldown - 0.5).ok).toBe(false);
    let used = 1, t = 1;
    for (let k = 0; k < 10; k++) {
      t += p.cooldown + 0.1;
      const x = applyDefenceChoice(s, "heat_sink", t);
      if (x.ok) { s = x.state; used++; }
    }
    expect(used).toBe(p.maxUses);
  });
  it("heat sink cuts heat damage; freeze ends it (counter)", () => {
    let s = (applyDefenceChoice({ ...L2(), shield: 0 }, "heat_sink", 1) as { state: DefenceState }).state;
    expect(resolveHit(s, "core_meltdown", D, 1, 2).scale).toBeCloseTo(0.35, 5);
    s = registerUse(s, "freeze", D, 3, potentialDamage("freeze", 1));
    expect(isActive(s, "heat_sink", 3)).toBe(false);
    expect(s.events.some((e) => e.type === "countered")).toBe(true);
  });
  it("emergency recharge restores part of a collapsed shield and is limited", () => {
    let s: DefenceState = { ...L2(), shield: 0, downSince: 0 };
    expect(scriptedDefenceChoice(s, 2)).toBeNull(); // waits a few seconds
    expect(scriptedDefenceChoice(s, 7)).toBe("shield_recharge");
    s = stepDefence(s, 7);
    expect(s.shield).toBeCloseTo(s.shieldMax * LEVEL_DEFENCES[2]!.rechargeFraction, 5);
    expect(legalDefenceChoices({ ...s, shield: 0 }, 8)).not.toContain("shield_recharge"); // cooldown
  });
  it("kinetic deflector (level 3) deflects rocks even with the shield down", () => {
    const s = (applyDefenceChoice({ ...L3(), shield: 0, downSince: 1, satellites: [] }, "kinetic_deflector", 1) as { state: DefenceState }).state;
    expect(resolveHit(s, "asteroid", D, 1, 2).outcome).toBe("deflect");
    expect(resolveHit(s, "laser", D, 1, 2).outcome).toBe("surface");
  });
});

describe("orbital satellites (level 3)", () => {
  it("orbit deterministically and intercept asteroids only while charged", () => {
    expect(satelliteDir(0, 5)).toEqual(satelliteDir(0, 5));
    expect(arcDistance(satelliteDir(0, 0), satelliteDir(0, 10))).toBeGreaterThan(0.5);
    let s: DefenceState = { ...L3(), shield: 0 };
    let intercepted = 0;
    for (let i = 0; i < 6; i++) {
      const r = resolveHit(s, "asteroid", D, 1, 1 + i * 0.1);
      s = r.state;
      if (r.outcome === "intercept") intercepted++;
    }
    expect(intercepted).toBe(4); // one per satellite, then they must recharge
    expect(resolveHit(s, "asteroid", D, 1, 1 + LEVEL_DEFENCES[3]!.satelliteRecharge + 1).outcome).toBe("intercept");
  });
  it("a meteor shower shreds one satellite; a black hole swallows the ones passing near it", () => {
    let s = registerUse(L3(), "meteor_shower", D, 0, potentialDamage("meteor_shower", 2));
    s = tickDefence(s, 2);
    expect(aliveSatellites(s)).toBe(3);
    const near = satelliteDir(1, 3);
    s = blackHolePull(s, near, 3);
    expect(s.satellites[1].alive).toBe(false);
    expect(s.events.filter((e) => e.type === "satellite_destroyed").length).toBeGreaterThanOrEqual(2);
  });
});

describe("balance (headless playthroughs with the real rules)", () => {
  const winners = (level: 1 | 2 | 3) => Object.entries(STRATEGIES).filter(([, s]) => simulate(level, s).won).map(([n]) => n);
  it("every level can be won by at least two different strategies", () => {
    for (const l of [1, 2, 3] as const) expect(winners(l).length).toBeGreaterThanOrEqual(2);
  });
  it("repeating one power loses on levels 2 and 3", () => {
    for (const l of [2, 3] as const) for (const p of SANDBOX_POWER_IDS) expect(simulate(l, spam(p, 3)).won).toBe(false);
  });
  it("every level can be lost (a poor strategy runs out of energy)", () => {
    for (const l of [1, 2, 3] as const) expect(simulate(l, spam("asteroid", 3)).won).toBe(false);
  });
  it("level 3 is harder than level 2 for the same skilled player", () => {
    const e2 = simulate(2, STRATEGIES.adaptive).energyLeft / CONQUEST_LEVELS[2].energy;
    const e3 = simulate(3, STRATEGIES.adaptive).energyLeft / CONQUEST_LEVELS[3].energy;
    expect(e3).toBeLessThan(e2);
  });
  it("permanent damage never heals during defensive actions", () => {
    for (const l of [2, 3] as const) {
      let prev = 100;
      const watch: Strategy = (v) => {
        expect(v.integrity).toBeLessThanOrEqual(prev + 1e-9);
        prev = v.integrity;
        return greedy(["asteroid", "meteor_shower", "black_hole", "laser", "freeze", "core_meltdown"])(v);
      };
      simulate(l, watch);
    }
  });
});
