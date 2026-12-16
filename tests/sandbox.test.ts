import { describe, expect, it } from "vitest";
import { conquestReducer, initialConquest } from "../sandbox/conquest";
import { validateCommands, describePowersForModel } from "../sandbox/commands";
import { arcDistance, dirToUv, isValidTarget, latLonToUv, targetFromLatLon, uvToDir, uvToLatLon, type SurfaceTarget } from "../sandbox/geo";
import { SANDBOX_POWERS, START_POPULATION } from "../sandbox/registry";
import { initialSandboxState, sandboxReducer, validateLaunch, type SandboxAction, type SandboxState } from "../sandbox/state";

const T: SurfaceTarget = targetFromLatLon(10, 20);
const hit = (n: number, surface: "land" | "ocean" = "land", target = T): SandboxAction => ({
  type: "IMPACT", id: `h${n}`, power: "asteroid", target, surface, at: n,
});
const apply = (s: SandboxState, ...a: SandboxAction[]) => a.reduce(sandboxReducer, s);

describe("surface coordinates", () => {
  it("dir ↔ uv round-trips (matches SphereGeometry mapping)", () => {
    for (const uv of [[0.1, 0.2], [0.5, 0.5], [0.9, 0.8], [0.25, 0.95]] as [number, number][]) {
      const back = dirToUv(uvToDir(uv));
      expect(back[0]).toBeCloseTo(uv[0], 6);
      expect(back[1]).toBeCloseTo(uv[1], 6);
    }
  });
  it("north pole is +Y and uv (0.5,0.5) is lat 0 lon 0", () => {
    expect(uvToDir([0.3, 1])[1]).toBeCloseTo(1, 6);
    expect(uvToLatLon([0.5, 0.5])).toEqual({ lat: 0, lon: 0 });
    expect(latLonToUv(0, 180)[0]).toBeCloseTo(0, 6); // wraps
  });
  it("validates targets", () => {
    expect(isValidTarget(T)).toBe(true);
    expect(isValidTarget({ dir: [0, 2, 0], uv: [0.5, 0.5] })).toBe(false);
    expect(isValidTarget({ dir: [NaN, 1, 0], uv: [0.5, 0.5] })).toBe(false);
    expect(isValidTarget({ dir: [0, 1, 0], uv: [1.5, 0.5] })).toBe(false);
    expect(isValidTarget(null)).toBe(false);
  });
  it("arc distance", () => {
    expect(arcDistance([1, 0, 0], [0, 1, 0])).toBeCloseTo(Math.PI / 2, 6);
  });
});

describe("damage accumulation", () => {
  it("each asteroid lowers integrity by the registry amount and records a region", () => {
    const s = apply(initialSandboxState(), hit(1), hit(2), hit(3));
    expect(s.integrity).toBeCloseTo(100 - 3 * SANDBOX_POWERS.asteroid.integrityDamage, 4);
    expect(s.impacts).toBe(3);
    expect(s.regions.map((r) => r.id)).toEqual(["h1", "h2", "h3"]);
  });
  it("land hits cost more population than ocean hits (deterministic)", () => {
    const land = sandboxReducer(initialSandboxState(), hit(1, "land"));
    const ocean = sandboxReducer(initialSandboxState(), hit(1, "ocean"));
    expect(land.population).toBe(START_POPULATION - Math.round(START_POPULATION * 0.02));
    expect(ocean.population).toBe(START_POPULATION - Math.round(START_POPULATION * 0.006));
  });
  it("overlapping impacts at the same spot all count", () => {
    const s = apply(initialSandboxState(), hit(1), hit(2));
    expect(s.regions).toHaveLength(2);
    expect(arcDistance(s.regions[0].target.dir, s.regions[1].target.dir)).toBe(0);
  });
  it("integrity clamps at 0, planet destroyed, population 0, further hits still allowed", () => {
    let s = initialSandboxState();
    for (let i = 0; i < 120; i++) s = sandboxReducer(s, hit(i)); // 75 asteroids destroy the planet (DURABILITY 3)
    expect(s.integrity).toBe(0);
    expect(s.destroyed).toBe(true);
    expect(s.population).toBe(0);
    expect(s.impacts).toBe(120);
  });
});

describe("invalid actions", () => {
  it("rejects unknown, unimplemented and badly-targeted impacts without changing stats", () => {
    const s0 = initialSandboxState();
    for (const bad of [
      { ...hit(1), power: "nuke" },
      { ...hit(1), power: "laser" },
      { ...hit(1), target: { dir: [0, 0, 0], uv: [0, 0] } },
      { ...hit(1), surface: "lava" },
    ] as SandboxAction[]) {
      const s = sandboxReducer(s0, bad);
      expect(s.integrity).toBe(100);
      expect(s.impacts).toBe(0);
      expect(s.lastError).toBeTruthy();
    }
  });
  it("validateLaunch explains locked powers", () => {
    expect(validateLaunch("asteroid", T)).toEqual({ ok: true });
    // 3B: every power is implemented, so the locked case is now an unknown power / destroyed planet.
    expect(validateLaunch("black_hole", T)).toEqual({ ok: true });
    expect(validateLaunch("supernova", T).ok).toBe(false);
    expect(validateLaunch("asteroid", T, { destroyed: true }).ok).toBe(false);
  });
});

describe("reset", () => {
  it("clears all simulation state", () => {
    const s = apply(initialSandboxState(), hit(1), hit(2), { type: "RESET" });
    expect(s).toEqual(initialSandboxState());
  });
});

describe("isolation between the destruction simulation and the Conquest campaign layer", () => {
  // Replaces the old "isolation from Guardian mode" test (Guardian was removed in the Conquest refactor).
  it("sandbox actions never touch campaign state, and campaign actions never touch the planet", () => {
    const c0 = conquestReducer(initialConquest(1), { type: "BEGIN", at: 0 });
    const cSnapshot = JSON.stringify(c0);
    let s = initialSandboxState();
    for (let i = 0; i < 10; i++) s = sandboxReducer(s, hit(i));
    expect(JSON.stringify(c0)).toBe(cSnapshot);
    const sSnapshot = JSON.stringify(s);
    const c1 = conquestReducer(c0, { type: "SPEND", amount: 50 });
    expect(c1.energy).toBe(c0.energy - 50);
    expect(JSON.stringify(s)).toBe(sSnapshot);
    expect(s.integrity).toBeCloseTo(100 - 10 * SANDBOX_POWERS.asteroid.integrityDamage, 4);
  });
});

describe("AI-ready commands (validation only, no AI)", () => {
  it("accepts valid lat/lon asteroid commands", () => {
    const r = validateCommands([{ power: "asteroid", target: { lat: 48.8, lon: 2.3 } }]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(isValidTarget(r.commands[0].target)).toBe(true);
  });
  it("rejects unknown/locked powers, bad coordinates and oversized batches", () => {
    expect(validateCommands([]).ok).toBe(false);
    expect(validateCommands([{ power: "deathstar", target: { lat: 0, lon: 0 } }]).ok).toBe(false);
    expect(validateCommands([{ power: "laser", target: { lat: 0, lon: 0 } }]).ok).toBe(false);
    expect(validateCommands([{ power: "asteroid", target: { lat: 95, lon: 0 } }]).ok).toBe(false);
    expect(validateCommands([{ power: "asteroid", target: { lat: "x", lon: 0 } }]).ok).toBe(false);
    expect(validateCommands(Array(7).fill({ power: "asteroid", target: { lat: 0, lon: 0 } })).ok).toBe(false);
  });
  it("model description is derived from the registry", () => {
    // 3B: all six powers are implemented and described from the registry.
    expect(describePowersForModel().map((p) => p.id).sort()).toEqual(Object.keys(SANDBOX_POWERS).sort());
  });
});
