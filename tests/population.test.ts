// Real-world population model (sandbox/geo/population.ts): country lookup, proportional strikes, reset.
import { describe, expect, it } from "vitest";
import { targetFromLatLon } from "../sandbox/geo";
import { PopulationGrid, WORLD_POPULATION, countryInfo, dirToLatLon } from "../sandbox/geo/population";

const at = (lat: number, lon: number) => targetFromLatLon(lat, lon).dir;
const name = (g: PopulationGrid, lat: number, lon: number) => countryInfo(g.countryAt(at(lat, lon)))?.name ?? "ocean";

describe("country lookup", () => {
  const g = new PopulationGrid();
  it("finds real countries at their coordinates", () => {
    expect(name(g, 22, 79)).toBe("India");
    expect(name(g, 39, -98)).toBe("United States of America");
    expect(name(g, -25, 134)).toBe("Australia");
    expect(name(g, 16, 121)).toBe("Philippines"); // Luzon
    expect(name(g, 9, 8)).toBe("Nigeria");
    expect(name(g, 0, -30)).toBe("ocean");
  });
  it("direction ↔ lat/lon round-trips", () => {
    const p = dirToLatLon(at(28.6, 77.2));
    expect(p.lat).toBeCloseTo(28.6, 6);
    expect(p.lon).toBeCloseTo(77.2, 6);
  });
});

describe("proportional real population loss", () => {
  it("starts at the source world total and per-country estimates", () => {
    const g = new PopulationGrid();
    expect(g.alive).toBe(Math.round(WORLD_POPULATION));
    const india = g.countryAt(at(22, 79));
    expect(g.remaining(india)).toBe(countryInfo(india)!.population);
  });

  it("a strike on India kills Indians, in proportion to the area hit", () => {
    const g = new PopulationGrid();
    const india = g.countryAt(at(22, 79));
    const small = new PopulationGrid().strike(at(22, 79), 0.05, 1);
    const big = g.strike(at(22, 79), 0.12, 1);
    expect(big.country).toBe(india);
    expect(big.killed).toBeGreaterThan(small.killed * 3); // ~ area ratio
    expect(g.remaining(india)).toBeCloseTo(countryInfo(india)!.population - big.countryKilled, -2);
    expect(g.alive).toBeCloseTo(WORLD_POPULATION - big.killed, -2);
  });

  it("open ocean holds nobody; repeated strikes never go below zero; reset restores", () => {
    const g = new PopulationGrid();
    expect(g.strike(at(-30, -20), 0.1, 1).killed).toBe(0);
    for (let i = 0; i < 30; i++) g.strike(at(22, 79), 0.12, 1);
    const india = g.countryAt(at(22, 79));
    expect(g.remaining(india)).toBeGreaterThanOrEqual(0);
    expect(g.remaining(india)).toBeLessThan(countryInfo(india)!.population * 0.6);
    g.reset();
    expect(g.alive).toBe(Math.round(WORLD_POPULATION));
  });
});
