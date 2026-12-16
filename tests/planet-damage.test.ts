// Phase 3C: canonical permanent planet damage (sandbox/planetDamage.ts) and its renderer bridge.
import { describe, expect, it } from "vitest";
import { DamageField } from "../components/scene/damage/DamageField";
import { targetFromLatLon, type Vec3 } from "../sandbox/geo";
import { CRUST_DEPTH, MAX_DEPTH, PlanetDamage } from "../sandbox/planetDamage";

const at = (lat: number, lon: number): Vec3 => targetFromLatLon(lat, lon).dir;
const LOW = { craters: 16, burns: 40, freezes: 8 };
const HIGH = { craters: 32, burns: 64, freezes: 16 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("PlanetDamage grid", () => {
  it("starts healthy", () => {
    const g = new PlanetDamage();
    const s = g.stats();
    expect(s.affected).toBe(0);
    expect(s.maxDepth).toBe(0);
    expect(g.sample(at(10, 20))).toEqual({ height: 0, char: 0, fracture: 0, ice: 0 });
  });

  it("a crater lowers and scorches the centre, raises a rim, and fractures", () => {
    const g = new PlanetDamage();
    g.crater(at(0, 0), 0.12, 0.02, 1);
    const c = g.sample(at(0, 0));
    expect(c.height).toBeLessThan(-0.012);
    expect(c.char).toBeGreaterThan(0.9);
    // rim: somewhere just outside the radius is raised
    let maxRim = 0;
    for (let lon = 5; lon <= 10; lon += 0.25) maxRim = Math.max(maxRim, g.heightAt(at(0, lon)));
    expect(maxRim).toBeGreaterThan(0);
    expect(g.stats().fractured).toBeGreaterThan(0);
  });

  it("repeated impacts in the same place deepen the crater cumulatively, clamped at MAX_DEPTH", () => {
    const g = new PlanetDamage();
    const depths: number[] = [];
    for (let i = 0; i < 8; i++) {
      g.crater(at(15, -20), 0.12, 0.026, i);
      depths.push(-g.heightAt(at(15, -20)));
    }
    expect(depths[1]).toBeGreaterThan(depths[0]);
    expect(depths[2]).toBeGreaterThan(depths[1]);
    expect(Math.max(...depths)).toBeLessThanOrEqual(MAX_DEPTH + 1e-6);
    expect(depths[7]).toBeGreaterThan(CRUST_DEPTH); // crust removed: interior exposed
    expect(g.stats().exposed).toBeGreaterThan(0);
  });

  it("never forgets: the first crater is unchanged after 150 more impacts elsewhere", () => {
    const g = new PlanetDamage();
    g.crater(at(40, 100), 0.1, 0.02, 1);
    const first = g.sample(at(40, 100));
    const r = rng(7);
    for (let i = 0; i < 150; i++) {
      const lat = -60 + r() * 100; // keep well away from (40, 100)
      const lon = -170 + r() * 200;
      g.crater(at(lat, lon), 0.05, 0.009, i);
    }
    expect(g.stamps).toBe(151);
    expect(g.sample(at(40, 100))).toEqual(first);
  });

  it("is deterministic: same stamps → same checksum", () => {
    const run = () => {
      const g = new PlanetDamage();
      g.crater(at(10, 10), 0.1, 0.02, 3);
      g.trench(at(0, -30), at(20, -10), 0.04, 0.01);
      g.erode(at(-20, 60), 0.3, 0.01, 4);
      g.fracturize(at(30, 30), 0.2, 0.3, 0.004);
      g.freeze(at(50, -40), 0.3);
      return g.stats().checksum;
    };
    expect(run()).toBe(run());
  });

  it("laser trench interpolates: no gaps along a fast 40° sweep", () => {
    const g = new PlanetDamage();
    g.trench(at(0, -20), at(0, -20), 0.04, 0.005); // start sample
    g.trench(at(0, -20), at(0, 20), 0.04, 0.02); // one huge jump (fast drag)
    for (let lon = -20; lon <= 20; lon += 1) {
      const s = g.sample(at(0, lon));
      expect(s.height, `lon ${lon}`).toBeLessThan(0);
      expect(s.char).toBeGreaterThan(0.2);
    }
  });

  it("laser trench depth depends on firing time, not on how many samples the frame rate produced", () => {
    const total = (pieces: number) => {
      const g = new PlanetDamage();
      for (let i = 0; i < pieces; i++) g.trench(at(5, 5), at(5, 5), 0.05, 0.03 / pieces); // stationary beam
      return -g.heightAt(at(5, 5));
    };
    const a = total(30); // ~30 fps sampling
    const b = total(144); // ~144 fps sampling
    expect(Math.abs(a - b)).toBeLessThan(0.001);
  });

  it("freeze adds ice but never erases structural damage; re-freezing is idempotent", () => {
    const g = new PlanetDamage();
    g.crater(at(0, 0), 0.12, 0.03, 1);
    const before = g.sample(at(0, 0));
    g.freeze(at(0, 0), 0.4);
    const after = g.sample(at(0, 0));
    expect(after.ice).toBeGreaterThan(0.9);
    expect(after.height).toBe(before.height);
    expect(after.char).toBe(before.char);
    expect(after.fracture).toBe(before.fracture);
    const c1 = g.stats().checksum;
    g.freeze(at(0, 0), 0.4);
    expect(g.stats().checksum).toBe(c1);
  });

  it("a later hot impact melts ice locally but keeps it elsewhere", () => {
    const g = new PlanetDamage();
    g.freeze(at(0, 0), 0.6);
    g.crater(at(0, 0), 0.1, 0.02, 2);
    expect(g.sample(at(0, 0)).ice).toBeLessThan(0.1);
    expect(g.sample(at(0, 25)).ice).toBeGreaterThan(0.9);
  });

  it("black-hole erosion lowers ground progressively until the crust is removed", () => {
    const g = new PlanetDamage();
    let prev = 0;
    for (let i = 0; i < 25; i++) {
      g.erode(at(20, 35), 0.3, 0.008, i);
      const d = -g.heightAt(at(20, 35));
      expect(d).toBeGreaterThanOrEqual(prev);
      prev = d;
    }
    expect(prev).toBeGreaterThan(CRUST_DEPTH);
  });

  it("handles the UV seam and the poles", () => {
    const g = new PlanetDamage();
    g.crater(at(0, 179.5), 0.1, 0.02, 1); // straddles u = 0/1
    expect(g.heightAt(at(0, 178))).toBeLessThan(0);
    expect(g.heightAt(at(0, -178))).toBeLessThan(0);
    g.crater(at(90, 0), 0.1, 0.02, 2); // north pole
    expect(g.heightAt(at(89, 0))).toBeLessThan(0);
    expect(g.heightAt(at(89, 180))).toBeLessThan(0);
  });

  it("reset restores the untouched planet", () => {
    const g = new PlanetDamage();
    const v = g.version;
    g.crater(at(0, 0), 0.1, 0.02, 1);
    g.freeze(at(30, 30), 0.3);
    g.reset();
    expect(g.version).toBeGreaterThan(v);
    expect(g.stats().checksum).toBe(0);
    expect(g.stats().affected).toBe(0);
    expect(g.stamps).toBe(0);
    expect(Array.from(g.bytes.slice(0, 8))).toEqual([128, 0, 0, 0, 128, 0, 0, 0]);
  });
});

describe("DamageField on the canonical grid", () => {
  it("keeps every crater beyond the live budget (no eviction of permanent damage)", () => {
    const grid = new PlanetDamage();
    const f = new DamageField(LOW, grid);
    const dirs: Vec3[] = [];
    for (let i = 0; i < 40; i++) dirs.push(at(-60 + (i % 10) * 13, -170 + Math.floor(i / 10) * 90));
    dirs.forEach((d, i) => f.addCrater(d, 0.05, i, 1, 9, 0.01));
    expect(f.count).toBe(LOW.craters); // live heat list is bounded …
    for (const d of dirs) expect(grid.heightAt(d)).toBeLessThan(0); // … the permanent grid is not
    f.dispose();
  });

  it("damage survives a quality change: Low and High stages share the same history", () => {
    const grid = new PlanetDamage();
    const high = new DamageField(HIGH, grid);
    high.addCrater(at(10, 10), 0.075, 1, 1, 14, 0.026);
    high.addFreeze(at(-30, 40), 0.3, 2); // still spreading when the stage is rebuilt
    const sum = grid.stats().checksum;
    high.dispose(); // quality toggle: old stage disposed …
    expect(grid.sample(at(-30, 40)).ice).toBeGreaterThan(0.9); // … pending ice kept as permanent ice
    const low = new DamageField(LOW, grid);
    expect(grid.stats().checksum).not.toBe(0);
    expect(grid.heightAt(at(10, 10))).toBeLessThan(0);
    expect(low.isFrozen(at(-30, 40))).toBe(true);
    expect(grid.stats().checksum).toBeGreaterThanOrEqual(sum);
    low.reset();
    expect(grid.stats().checksum).toBe(0);
    low.dispose();
  });

  it("thermal shock leaves visible fractures; freezing never removes craters", () => {
    const grid = new PlanetDamage();
    const f = new DamageField(HIGH, grid);
    f.addCrater(at(0, 0), 0.075, 10, 1, 14, 0.026);
    const before = grid.sample(at(0, 0));
    const fracBefore = grid.stats().fractured;
    const q = f.addFreeze(at(0, 0), 0.3, 12); // 2 s later: crater still hot
    expect(q).toBe(1);
    expect(grid.stats().fractured).toBeGreaterThan(fracBefore);
    expect(grid.sample(at(0, 0)).height).toBe(before.height);
    f.dispose();
  });
});

describe("deep wounds (core exposure)", () => {
  it("repeated drilling in one place reaches the core depth and never goes past it", () => {
    const g = new PlanetDamage();
    const dir: [number, number, number] = [0, 0, 1];
    for (let i = 0; i < 40; i++) g.trench(dir, dir, 0.03, 0.01);
    const h = g.sample(dir).height;
    expect(h).toBeCloseTo(-MAX_DEPTH, 5);
    expect(-h).toBeGreaterThan(CRUST_DEPTH * 5); // well past crust and mantle
  });

  it("stores depth with a square-root curve, so shallow craters keep fine precision in the texture", () => {
    const g = new PlanetDamage();
    g.crater([1, 0, 0], 0.05, 0.005); // a 0.5 %-of-radius crater
    let minR = 255;
    for (let i = 0; i < g.bytes.length; i += 4) minR = Math.min(minR, g.bytes[i]);
    // linear encoding over the 0.3 R range would give only ~2 steps (byte 126); square-root gives >10
    expect(minR).toBeLessThan(118);
    const deep = new PlanetDamage();
    for (let k = 0; k < 20; k++) deep.crater([1, 0, 0], 0.05, 0.05);
    let minDeep = 255;
    for (let i = 0; i < deep.bytes.length; i += 4) minDeep = Math.min(minDeep, deep.bytes[i]);
    expect(minDeep).toBe(0); // full depth uses the whole range
  });
});
