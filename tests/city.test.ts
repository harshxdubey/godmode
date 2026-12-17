import { describe, expect, it } from "vitest";
import { sectorLayout, spineX, isWater, placeName } from "../sandbox/city/sectorLayout";
import { cityTarget, cityToDir, dirToCity } from "../sandbox/city/cityFrame";
import { CityModel } from "../sandbox/city/cityModel";
import { isValidTarget } from "../sandbox/geo";
import { planMeteorShower } from "../sandbox/actions";

describe("Kalpa Sector layout", () => {
  const L = sectorLayout();

  it("is deterministic and dense enough to read as a city", () => {
    expect(sectorLayout()).toBe(L);
    expect(L.buildings.length).toBeGreaterThan(3000);
    expect(L.buildings.length).toBeLessThan(20000);
    expect(L.streets.length).toBeGreaterThan(200);
  });

  it("has the required landmarks and anchors", () => {
    const ids = L.landmarks.map((l) => l.id);
    expect(ids).toContain("aurora");
    expect(ids).toContain("spires");
    expect(L.buildings.filter((b) => b.landmark === "spires")).toHaveLength(2); // the twins
    expect(L.roads.map((r) => r.name)).toEqual(expect.arrayContaining(["Spine Road", "Ring Road"]));
    expect(isWater(95, 340)).toBe(true); // Mirror Lake
    // Aurora sits just east of Spine Road; the twins just west of it, south of Aurora
    expect(L.anchor.x).toBeGreaterThan(spineX(L.anchor.z));
    const lv = L.landmarks.find((l) => l.id === "spires")!;
    expect(lv.x).toBeLessThan(spineX(lv.z));
    expect(lv.z).toBeGreaterThan(L.anchor.z);
  });

  it("no generated building sits on Spine Road or in the lake", () => {
    for (const b of L.buildings) {
      expect(Math.abs(b.x - spineX(b.z))).toBeGreaterThan(15);
      expect(isWater(b.x, b.z)).toBe(false);
    }
  });

  it("names places", () => {
    expect(placeName(32, 30)).toBe("Aurora Institute");
    expect(placeName(-133, 371)).toBe("Twin Spires");
    expect(placeName(100, 330)).toBe("Mirror Lake");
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

  it("a meteor shower over Aurora stays within a few hundred metres", () => {
    const plan = planMeteorShower(cityTarget(30, 30), 3, 42);
    for (const m of plan) {
      const c = dirToCity(m.dir);
      expect(Math.hypot(c.x - 30, c.z - 30)).toBeLessThan(400);
    }
  });
});

describe("city destruction", () => {
  it("starts intact: full structure, no damaged buildings, roads 100%", () => {
    const m = new CityModel(sectorLayout());
    expect(m.integrity).toBe(100);
    expect(m.damaged).toBe(0);
    expect(m.collapsed).toBe(0);
    expect(m.infrastructure).toBe(100);
    expect(m.buildingCount).toBe(sectorLayout().buildings.length);
    // the road mask covers the road network: a real share of the map, far from all of it
    const share = m.roadMask.reduce((a, b) => a + b, 0) / m.roadMask.length;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThan(0.5);
  });

  it("the city model has no people or casualty figures (fictional, structural only)", () => {
    const m = new CityModel(sectorLayout()) as unknown as Record<string, unknown>;
    expect("alive" in m || "totalPeople" in m).toBe(false);
    expect(sectorLayout().buildings.some((b) => "people" in b)).toBe(false);
    expect(Object.keys(new CityModel(sectorLayout()).blast(30, 30, 120, 0.75, "crush")).sort()).toEqual(["collapsed", "fallen", "hit", "place"]);
  });

  it("an asteroid on Aurora destroys it, collapses buildings, cuts roads and carves a crater", () => {
    const m = new CityModel(sectorLayout());
    const r = m.blast(30, 30, 120, 0.75, "crush");
    expect(r.place).toBe("Aurora Institute");
    expect(r.fallen).toContain("Aurora Institute");
    expect(r.hit).toBeGreaterThan(20);
    expect(r.collapsed).toBeGreaterThan(5);
    expect(r.collapsed).toBeLessThanOrEqual(r.hit);
    expect(m.damaged).toBe(r.hit);
    expect(m.collapsed).toBe(r.collapsed);
    expect(m.infrastructure).toBeLessThan(100);
    expect(m.infrastructure).toBeGreaterThan(90); // Spine Road is cut locally, not citywide
    expect(m.integrity).toBeLessThan(100);
    expect(m.integrity).toBeGreaterThan(90); // one asteroid is a small part of a 2.4 km zone
    expect(m.groundAt(30, 30).depth).toBeGreaterThan(20);
    expect(m.groundAt(30, 30).char).toBeGreaterThan(0.5);
    // a fallen landmark is reported once
    expect(m.blast(30, 30, 120, 0.75, "crush").fallen).toHaveLength(0);
  });

  it("damage is local: a strike far away leaves Aurora standing", () => {
    const m = new CityModel(sectorLayout());
    m.blast(-900, -800, 120, 0.75, "crush");
    const aurora = sectorLayout().buildings.findIndex((b) => b.landmark === "aurora");
    expect(m.health[aurora]).toBe(1);
  });

  it("freeze marks ice and collapses less than an asteroid", () => {
    const a = new CityModel(sectorLayout());
    const f = new CityModel(sectorLayout());
    const ka = a.blast(400, -400, 120, 0.75, "crush").collapsed;
    const kf = f.blast(400, -400, 120, 0.25, "freeze").collapsed;
    expect(kf).toBeLessThan(ka);
    expect(f.groundAt(400, -400).ice).toBeGreaterThan(0.5);
  });

  it("reset restores everything", () => {
    const m = new CityModel(sectorLayout());
    m.blast(30, 30, 300, 1, "pull");
    m.reset();
    expect(m.integrity).toBe(100);
    expect(m.damaged).toBe(0);
    expect(m.collapsed).toBe(0);
    expect(m.infrastructure).toBe(100);
    expect(m.groundAt(30, 30).depth).toBe(0);
  });
});
