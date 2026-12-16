import { describe, expect, it } from "vitest";
import { initialConquest } from "../sandbox/conquest";
import { SustainTracker, planMeteorShower, validateAction } from "../sandbox/actions";
import { validateCommands } from "../sandbox/commands";
import { arcDistance, targetFromLatLon, type SurfaceTarget } from "../sandbox/geo";
import {
  HOT_SECONDS, METEORS_PER_INTENSITY, SANDBOX_POWERS, SANDBOX_POWER_IDS, SHOWER_SPREAD, START_POPULATION,
  STEAM_BLAST_DAMAGE, SUSTAIN_QUANTUM, THERMAL_SHOCK_DAMAGE, intensityFactor,
} from "../sandbox/registry";
import { EventScheduler } from "../sandbox/scheduler";
import { initialSandboxState, sandboxReducer, type SandboxAction, type SandboxState } from "../sandbox/state";

const T: SurfaceTarget = targetFromLatLon(20, 30);
const FAR: SurfaceTarget = targetFromLatLon(-40, -120);
const apply = (s: SandboxState, ...a: SandboxAction[]) => a.reduce(sandboxReducer, s);
const impact = (power: "asteroid" | "meteor_shower" | "freeze", at: number, target = T, intensity?: number): SandboxAction => ({
  type: "IMPACT", id: `${power}-${at}`, power, target, surface: "land", at, intensity,
});
const sustained = (power: "laser" | "black_hole" | "core_meltdown", seconds: number, at = 0, id: string = power, intensity?: number): SandboxAction => ({
  type: "SUSTAINED", id, power, target: T, surface: "land", at, seconds, intensity,
});

/** Feed `seconds` of simulation time through a tracker at a given frame rate, applying quanta. */
function runSustained(power: "laser" | "black_hole" | "core_meltdown", seconds: number, fps: number, timeScale = 1, s0 = initialSandboxState()) {
  const tr = new SustainTracker(SANDBOX_POWERS[power].duration!.max);
  let s = s0;
  const frames = Math.round(seconds * fps);
  for (let i = 0; i < frames; i++) {
    const q = tr.add((1 / fps) * timeScale);
    if (q > 0) s = sandboxReducer(s, sustained(power, q));
  }
  const rest = tr.flush();
  if (rest > 0) s = sandboxReducer(s, sustained(power, rest));
  return { s, tr };
}

describe("action registry", () => {
  it("every power is implemented and fully described", () => {
    for (const id of SANDBOX_POWER_IDS) {
      const p = SANDBOX_POWERS[id];
      expect(p.implemented).toBe(true);
      expect(p.intensity.min).toBeLessThanOrEqual(p.intensity.default);
      expect(p.intensity.default).toBeLessThanOrEqual(p.intensity.max);
      expect(p.delivery === "sustained").toBe(p.duration !== null);
      expect(p.energyCost).toBeGreaterThan(0);
      expect(p.hint.length).toBeGreaterThan(5);
    }
  });
  it("validateAction applies defaults and rejects out-of-range parameters", () => {
    const ok = validateAction({ power: "black_hole", target: T });
    expect(ok.ok && ok.action.intensity === 2 && ok.action.duration === 10).toBe(true);
    for (const bad of [
      { power: "asteroid", target: T, intensity: 0 },
      { power: "asteroid", target: T, intensity: 4 },
      { power: "asteroid", target: T, intensity: 1.5 },
      { power: "asteroid", target: T, duration: 3 }, // impacts take no duration
      { power: "black_hole", target: T, duration: 99 },
      { power: "laser", target: T, duration: 0 },
      { power: "core_meltdown", target: T, duration: NaN },
      { power: "freeze", target: { dir: [0, 0, 0], uv: [0, 0] } },
      { power: "rm -rf", target: T },
      null,
      "asteroid",
    ]) {
      expect(validateAction(bad).ok).toBe(false);
    }
    expect(validateAction({ power: "asteroid", target: T }, { destroyed: true }).ok).toBe(false);
  });
});

describe("meteor shower", () => {
  it("is deterministic for the same seed and different for another seed", () => {
    expect(planMeteorShower(T, 2, 42)).toEqual(planMeteorShower(T, 2, 42));
    expect(planMeteorShower(T, 2, 42)).not.toEqual(planMeteorShower(T, 2, 43));
  });
  it("meteor count follows intensity and all land within the spread", () => {
    for (const i of [1, 2, 3]) {
      const plan = planMeteorShower(T, i, 7);
      expect(plan).toHaveLength(METEORS_PER_INTENSITY[i]);
      for (const m of plan) {
        expect(arcDistance(m.dir, T.dir)).toBeLessThanOrEqual(SHOWER_SPREAD + 1e-9);
        expect(m.size).toBeGreaterThanOrEqual(0.6);
        expect(m.delay).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it("damage accumulates per meteor (cumulative and deterministic)", () => {
    const plan = planMeteorShower(T, 3, 1);
    let s = initialSandboxState();
    plan.forEach((m, i) => (s = sandboxReducer(s, { type: "IMPACT", id: `m${i}`, power: "meteor_shower", target: m.target, surface: "ocean", at: i, intensity: 3 })));
    expect(s.impacts).toBe(16);
    expect(s.integrity).toBeCloseTo(100 - 16 * SANDBOX_POWERS.meteor_shower.integrityDamage * intensityFactor(3), 6);
  });
});

describe("continuous damage (laser, black hole, meltdown)", () => {
  it("is identical at 30, 60 and 144 fps for the same simulation time", () => {
    for (const power of ["laser", "black_hole", "core_meltdown"] as const) {
      const a = runSustained(power, 3, 30).s;
      const b = runSustained(power, 3, 60).s;
      const c = runSustained(power, 3, 144).s;
      const expected = 100 - SANDBOX_POWERS[power].integrityDamage * 3;
      for (const s of [a, b, c]) {
        expect(s.integrity).toBeCloseTo(expected, 4);
        expect(s.sustainedSeconds).toBeCloseTo(3, 4);
      }
      expect(Math.abs(a.population - c.population)).toBeLessThanOrEqual(5); // rounding of whole people only
    }
  });
  it("only emits bounded quanta (no per-frame events)", () => {
    const tr = new SustainTracker(8);
    let events = 0;
    for (let i = 0; i < 144 * 2; i++) if (tr.add(1 / 144) > 0) events++;
    expect(events).toBeLessThanOrEqual(2 / SUSTAIN_QUANTUM + 1);
  });
  it("respects the maximum duration (laser hold limit)", () => {
    const { s, tr } = runSustained("laser", 30, 60);
    expect(tr.finished).toBe(true);
    expect(s.sustainedSeconds).toBeCloseTo(SANDBOX_POWERS.laser.duration!.max, 4);
  });
  it("intensity scales sustained damage", () => {
    const lo = sandboxReducer(initialSandboxState(), sustained("core_meltdown", 1, 0, "m", 1));
    const hi = sandboxReducer(initialSandboxState(), sustained("core_meltdown", 1, 0, "m", 3));
    expect(100 - hi.integrity).toBeCloseTo((100 - lo.integrity) * (1.5 / 0.6), 6);
  });
  it("rejects invalid sustained parameters", () => {
    const s0 = initialSandboxState();
    for (const bad of [
      sustained("laser", 0), sustained("laser", -1), sustained("laser", NaN), sustained("laser", 9),
      { ...sustained("laser", 1), power: "asteroid" } as SandboxAction,
      { ...sustained("laser", 1), intensity: 7 } as SandboxAction,
    ]) {
      const s = sandboxReducer(s0, bad);
      expect(s.integrity).toBe(100);
      expect(s.lastError).toBeTruthy();
    }
  });
  it("keeps one region record per sustained effect", () => {
    const s = apply(initialSandboxState(), sustained("laser", 0.25, 0, "L1"), sustained("laser", 0.25, 0.25, "L1"), sustained("laser", 0.25, 0.5, "L1"));
    expect(s.regions.filter((r) => r.id === "L1")).toHaveLength(1);
  });
});

describe("pause and speed", () => {
  it("paused (timeScale 0) applies no damage", () => {
    const { s } = runSustained("black_hole", 5, 60, 0);
    expect(s.integrity).toBe(100);
  });
  it("2× speed does the same damage per simulation second, twice as fast in real time", () => {
    const normal = runSustained("black_hole", 2, 60, 1).s; // 2 sim seconds
    const fast = runSustained("black_hole", 1, 60, 2).s; // 1 real second at 2× = 2 sim seconds
    expect(fast.integrity).toBeCloseTo(normal.integrity, 4);
  });
  it("scheduled meteors wait while paused and fire in order", () => {
    const q = new EventScheduler<string>();
    q.schedule(0.5, "b");
    q.schedule(0.2, "a");
    expect(q.advance(0)).toEqual([]);
    expect(q.advance(0.3)).toEqual(["a"]);
    expect(q.advance(0.3)).toEqual(["b"]);
  });
});

describe("freeze and heat interactions", () => {
  it("freezing a hot crater causes thermal shock once", () => {
    const s1 = apply(initialSandboxState(), impact("asteroid", 1), impact("freeze", 3));
    const expected = 100 - SANDBOX_POWERS.asteroid.integrityDamage - SANDBOX_POWERS.freeze.integrityDamage - THERMAL_SHOCK_DAMAGE;
    expect(s1.integrity).toBeCloseTo(expected, 6);
    expect(s1.lastBonus).toMatch(/Thermal shock/);
    const s2 = sandboxReducer(s1, impact("freeze", 4)); // already quenched → no second bonus
    expect(s2.integrity).toBeCloseTo(expected - SANDBOX_POWERS.freeze.integrityDamage, 6);
  });
  it("cold (old) or distant craters cause no thermal shock", () => {
    const old = apply(initialSandboxState(), impact("asteroid", 0), impact("freeze", HOT_SECONDS + 1));
    const far = apply(initialSandboxState(), impact("asteroid", 0, FAR), impact("freeze", 1));
    const plain = 100 - SANDBOX_POWERS.asteroid.integrityDamage - SANDBOX_POWERS.freeze.integrityDamage;
    expect(old.integrity).toBeCloseTo(plain, 5);
    expect(far.integrity).toBeCloseTo(plain, 5);
  });
  it("a hot impact inside ice causes a steam blast", () => {
    const s = apply(initialSandboxState(), impact("freeze", 0), impact("asteroid", 5));
    expect(s.integrity).toBeCloseTo(100 - SANDBOX_POWERS.freeze.integrityDamage - SANDBOX_POWERS.asteroid.integrityDamage - STEAM_BLAST_DAMAGE, 5);
    expect(s.lastBonus).toBe("Steam blast");
  });
});

describe("simultaneous effects", () => {
  it("interleaved meteors, laser, freeze and meltdown give the same totals in any order", () => {
    const events: SandboxAction[] = [
      impact("meteor_shower", 1, FAR), sustained("laser", 0.25, 1, "L"), sustained("core_meltdown", 0.25, 1, "M"),
      impact("asteroid", 2, FAR), sustained("black_hole", 0.25, 2, "B"), sustained("laser", 0.25, 2, "L"),
    ];
    const a = apply(initialSandboxState(), ...events);
    const b = apply(initialSandboxState(), ...[...events].reverse());
    expect(a.integrity).toBeCloseTo(b.integrity, 6);
    expect(a.impacts).toBe(2);
  });
});

describe("reset during active effects", () => {
  it("cancels pending meteors and clears all stats", () => {
    const q = new EventScheduler<number>();
    planMeteorShower(T, 3, 9).forEach((m, i) => q.schedule(m.delay + 0.1, i));
    let s = apply(initialSandboxState(), impact("asteroid", 0), sustained("laser", 1));
    expect(q.pending).toBe(16);
    q.reset();
    s = sandboxReducer(s, { type: "RESET" });
    expect(q.advance(10)).toEqual([]);
    expect(s).toEqual(initialSandboxState());
  });
  it("a fresh tracker after reset starts from zero", () => {
    const tr = new SustainTracker(10);
    tr.add(5);
    const fresh = new SustainTracker(10);
    expect(fresh.elapsed).toBe(0);
    expect(fresh.add(0.1)).toBe(0);
  });
});

describe("destroyed planet", () => {
  const destroy = () => {
    let s = initialSandboxState();
    let t = 0;
    while (!s.destroyed) s = sandboxReducer(s, sustained("core_meltdown", 1, t++, "M", 3));
    return s;
  };
  it("is destroyed exactly once and records when", () => {
    const s = destroy();
    expect(s.integrity).toBe(0);
    expect(s.population).toBe(0);
    expect(s.destroyedAt).not.toBeNull();
    const later = apply(s, impact("asteroid", 999), sustained("laser", 1, 1000));
    expect(later.destroyedAt).toBe(s.destroyedAt);
    expect(later.integrity).toBe(0);
    expect(later.population).toBe(0);
  });
  it("blocks new actions until reset", () => {
    const s = destroy();
    expect(validateAction({ power: "freeze", target: T }, { destroyed: s.destroyed }).ok).toBe(false);
    expect(validateCommands([{ power: "asteroid", target: { lat: 0, lon: 0 } }], { destroyed: true }).ok).toBe(false);
    const r = sandboxReducer(s, { type: "RESET" });
    expect(r.destroyed).toBe(false);
    expect(r.population).toBe(START_POPULATION);
  });
});

describe("isolation from the Conquest campaign layer", () => {
  // Replaces "isolation from Guardian" (Guardian removed). Powers change only the planet simulation.
  it("every sandbox power leaves campaign state untouched", () => {
    const c0 = initialConquest(1);
    const snap = JSON.stringify(c0);
    apply(initialSandboxState(), impact("asteroid", 0), impact("meteor_shower", 1), impact("freeze", 2),
      sustained("laser", 1), sustained("black_hole", 1), sustained("core_meltdown", 1), { type: "RESET" });
    expect(JSON.stringify(c0)).toBe(snap);
  });
});

describe("AI commands for every power", () => {
  it("accepts combinations of all powers with valid parameters", () => {
    const r = validateCommands([
      { power: "asteroid", target: { lat: 48.8, lon: 2.3 } },
      { power: "meteor_shower", target: { lat: 0, lon: 0 }, intensity: 3 },
      { power: "laser", target: { lat: 10, lon: 10 }, duration: 4 },
      { power: "freeze", target: { lat: 70, lon: -40 }, intensity: 1 },
      { power: "black_hole", target: { lat: -20, lon: 120 }, duration: 6 },
      { power: "core_meltdown", target: { lat: 35, lon: 139 } },
    ]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.commands.map((c) => c.power)).toEqual(["asteroid", "meteor_shower", "laser", "freeze", "black_hole", "core_meltdown"]);
  });
  it("rejects bad parameters, missing laser duration and non-data input", () => {
    expect(validateCommands([{ power: "laser", target: { lat: 0, lon: 0 } }]).ok).toBe(false);
    expect(validateCommands([{ power: "freeze", target: { lat: 0, lon: 0 }, intensity: 9 }]).ok).toBe(false);
    expect(validateCommands([{ power: "black_hole", target: { lat: 0, lon: 0 }, duration: 60 }]).ok).toBe(false);
    expect(validateCommands([{ power: "asteroid", target: { lat: 0, lon: 0 }, duration: 2 }]).ok).toBe(false);
    expect(validateCommands(["fetch('/api/secret')"]).ok).toBe(false);
    expect(validateCommands([[1, 2]]).ok).toBe(false);
  });
});
