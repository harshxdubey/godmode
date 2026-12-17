import { describe, expect, it } from "vitest";
import { bangaloreLayout, bannerghattaX, isWater, placeName } from "../sandbox/city/bangaloreLayout";
import { cityTarget, cityToDir, dirToCity } from "../sandbox/city/cityFrame";
import { CityModel } from "../sandbox/city/cityModel";
import { isValidTarget } from "../sandbox/geo";
import { planMeteorShower } from "../sandbox/actions";

describe("Bangalore layout", () => {
  const L = bangaloreLayout();

  it("is deterministic and dense enough to read as a city", () => {
    expect(bangaloreLayout()).toBe(L);
    expect(L.buildings.length).toBeGreaterThan(3000);
    expect(L.buildings.length).toBeLessThan(20000);
    expect(L.streets.length).toBeGreaterThan(200);
  });

  it("has the required landmarks and anchors", () => {
    const ids = L.landmarks.map((l) => l.id);
    expect(ids).toContain("mesa");
    expect(ids).toContain("lvrj");
    expect(L.buildings.filter((b) => b.landmark === "lvrj")).toHaveLength(2); // the twins
    expect(L.roads.map((r) => r.name)).toEqual(expect.arrayContaining(["Bannerghatta Main Road", "BDA 80 Feet Road"]));
    expect(isWater(95, 340)).toBe(true); // Arekere Lake
    // Mesa sits just east of Bannerghatta Road; the twins just west of it, south of Mesa
    expect(L.anchor.x).toBeGreaterThan(bannerghattaX(L.anchor.z));
    const lv = L.landmarks.find((l) => l.id === "lvrj")!;
    expect(lv.x).toBeLessThan(bannerghattaX(lv.z));
    expect(lv.z).toBeGreaterThan(L.anchor.z);
  });

  it("no generated building sits on Bannerghatta Road or in the lake", () => {
    for (const b of L.buildings) {
      expect(Math.abs(b.x - bannerghattaX(b.z))).toBeGreaterThan(15);
      expect(isWater(b.x, b.z)).toBe(false);
    }
  });

  it("names places", () => {
    expect(placeName(32, 30)).toBe("Mesa School of Business");
    expect(placeName(-133, 371)).toBe("LV/RJ Twins Building");
    expect(placeName(100, 330)).toBe("Arekere Lake");
  });
});

describe("city frame", () => {
  it("round-trips city metres through planet directions", () => {
    for (const [x, z] of [[0, 0], [30, 30], [-1100, 900], [1150, -1000]]) {
      const c = dirToCity(cityToDir(x, z));
      expect(c.x).toBeCloseTo(x, 6);
      expect(c.z).toBeCloseTo(z, 6);
      expect(isValidTarget(cityTarget(x, z))).toBe(true);
    }
  });

  it("a meteor shower over Mesa stays within a few hundred metres", () => {
    const plan = planMeteorShower(cityTarget(30, 30), 3, 42);
    for (const m of plan) {
      const c = dirToCity(m.dir);
      expect(Math.hypot(c.x - 30, c.z - 30)).toBeLessThan(400);
    }
  });
});

describe("city destruction", () => {
  it("starts intact with a plausible population estimate", () => {
    const m = new CityModel(bangaloreLayout());
    expect(m.integrity).toBe(100);
    expect(m.alive).toBe(m.totalPeople);
    expect(m.totalPeople).toBeGreaterThan(40_000);
    expect(m.totalPeople).toBeLessThan(400_000);
  });

  it("an asteroid on Mesa destroys it, kills its people and carves a crater", () => {
    const m = new CityModel(bangaloreLayout());
    const r = m.blast(30, 30, 120, 0.75, "crush");
    expect(r.place).toBe("Mesa School of Business");
    expect(r.fallen).toContain("Mesa School of Business");
    expect(r.killed).toBeGreaterThan(500);
    expect(m.alive).toBe(Math.round(m.totalPeople - r.killed));
    expect(m.integrity).toBeLessThan(100);
    expect(m.integrity).toBeGreaterThan(90); // one asteroid is a small part of a 2.4 km zone
    expect(m.groundAt(30, 30).depth).toBeGreaterThan(20);
    expect(m.groundAt(30, 30).char).toBeGreaterThan(0.5);
    // a fallen landmark is reported once
    expect(m.blast(30, 30, 120, 0.75, "crush").fallen).toHaveLength(0);
  });

  it("damage is local: a strike far away leaves Mesa standing", () => {
    const m = new CityModel(bangaloreLayout());
    m.blast(-900, -800, 120, 0.75, "crush");
    const mesa = bangaloreLayout().buildings.findIndex((b) => b.landmark === "mesa");
    expect(m.health[mesa]).toBe(1);
  });

  it("freeze marks ice and kills fewer than an asteroid", () => {
    const a = new CityModel(bangaloreLayout());
    const f = new CityModel(bangaloreLayout());
    const ka = a.blast(400, -400, 120, 0.75, "crush").killed;
    const kf = f.blast(400, -400, 120, 0.25, "freeze").killed;
    expect(kf).toBeLessThan(ka);
    expect(f.groundAt(400, -400).ice).toBeGreaterThan(0.5);
  });

  it("reset restores everything", () => {
    const m = new CityModel(bangaloreLayout());
    m.blast(30, 30, 300, 1, "pull");
    m.reset();
    expect(m.integrity).toBe(100);
    expect(m.alive).toBe(m.totalPeople);
    expect(m.groundAt(30, 30).depth).toBe(0);
  });
});
