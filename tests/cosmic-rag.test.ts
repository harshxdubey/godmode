import { describe, expect, it } from "vitest";
import { DT, PHYS, TILE, makeBody, stepBody, type Grid } from "../sandbox/cosmic/physics";
import { KNOWLEDGE, KNOWLEDGE_TOPICS, JUMP, type WorldId } from "../sandbox/cosmic/rag/knowledge";
import { buildArchitectQuery, retrieve, tokenize } from "../sandbox/cosmic/rag/retrieve";

const WORLDS: WorldId[] = ["academy", "lost", "frozen", "inferno"];
const byId = (id: string) => {
  const e = KNOWLEDGE.find((k) => k.id === id);
  if (!e) throw new Error(`missing entry ${id}`);
  return e;
};

/** Independent re-derivation of the analytic jump numbers (does not reuse knowledge.ts helpers). */
function expected(speed: number, gScale = 1, jScale = 1) {
  const v0 = (PHYS.jumpVelocity + PHYS.runJumpBonus * Math.min(1, speed / PHYS.runSpeed)) * jScale;
  const g = PHYS.gravity * gScale;
  const apex = (v0 * v0) / (2 * g);
  const capD = (PHYS.maxFall * PHYS.maxFall) / (2 * g);
  const fall = apex <= capD ? Math.sqrt((2 * apex) / g) : PHYS.maxFall / g + (apex - capD) / PHYS.maxFall;
  const air = v0 / g + fall;
  return { apex, air, reach: speed * air };
}
const fmt = (px: number) => `${Math.round(px)} px (${(px / TILE).toFixed(1)} tiles)`;

describe("cosmic RAG knowledge base", () => {
  it("has unique, well-formed ids and valid topics", () => {
    const ids = KNOWLEDGE.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of KNOWLEDGE) {
      expect(e.id).toMatch(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/);
      expect(KNOWLEDGE_TOPICS).toContain(e.topic);
      expect(e.worlds.length).toBeGreaterThan(0);
      expect(e.tags.length).toBeGreaterThan(0);
      expect(e.text.length).toBeGreaterThan(40);
      expect(e.text).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(KNOWLEDGE.length).toBeGreaterThanOrEqual(40);
  });

  it("every world has at least 5 dedicated entries and every topic is covered", () => {
    for (const w of WORLDS) expect(KNOWLEDGE.filter((e) => e.worlds.includes(w)).length).toBeGreaterThanOrEqual(5);
    for (const t of KNOWLEDGE_TOPICS) expect(KNOWLEDGE.some((e) => e.topic === t)).toBe(true);
  });

  it("jump numbers in the text match values recomputed from PHYS", () => {
    const stand = expected(0);
    const walk = expected(PHYS.walkSpeed);
    const run = expected(PHYS.runSpeed);
    const height = byId("phys.jump.max-height").text;
    expect(height).toContain(fmt(stand.apex));
    expect(height).toContain(fmt(walk.apex));
    expect(height).toContain(fmt(run.apex));

    const dist = byId("phys.jump.max-distance").text;
    expect(dist).toContain(fmt(walk.reach));
    expect(dist).toContain(fmt(run.reach));
    expect(byId("phys.jump.air-time").text).toContain(`${walk.air.toFixed(2)} s`);
    expect(byId("phys.jump.air-time").text).toContain(`${run.air.toFixed(2)} s`);

    const low = byId("phys.low-gravity").text;
    expect(low).toContain(fmt(expected(PHYS.walkSpeed, PHYS.lowGravity).apex));
    expect(low).toContain(fmt(expected(PHYS.runSpeed, PHYS.lowGravity).reach));
    const jet = byId("phys.jet-boost").text;
    expect(jet).toContain(fmt(expected(PHYS.runSpeed, 1, PHYS.jetBoost).apex));
    expect(byId("phys.updraft").text).toContain(fmt(expected(PHYS.runSpeed, PHYS.updraftGravity).apex));
    expect(byId("move.speeds").text).toContain(`${PHYS.walkSpeed} px/s`);
    expect(byId("move.speeds").text).toContain(`${PHYS.runSpeed} px/s`);
  });

  it("analytic apex agrees with the real fixed-step physics within a few px", () => {
    const w = 40;
    const h = 30;
    const tiles = new Uint8Array(w * h);
    for (let x = 0; x < w; x++) tiles[(h - 1) * w + x] = 1; // solid floor
    const grid: Grid = { w, h, tiles };
    const floorY = (h - 1) * TILE;
    const b = makeBody(5 * TILE, floorY);
    const env = { grid, surfaces: [], zones: [] };
    const idle = { left: false, right: false, run: false, jumpHeld: false, jumpPressed: false };
    stepBody(b, idle, env); // settle on the floor
    let minY = b.y;
    stepBody(b, { ...idle, jumpHeld: true, jumpPressed: true }, env);
    for (let i = 0; i < 120; i++) {
      stepBody(b, { ...idle, jumpHeld: true }, env);
      minY = Math.min(minY, b.y);
    }
    const simApex = floorY - minY;
    expect(Math.abs(simApex - JUMP.stand.apexPx)).toBeLessThan(PHYS.jumpVelocity * DT); // < one frame of rise
  });
});

describe("cosmic RAG retrieval", () => {
  it("tokenizes with stop words and light stemming", () => {
    expect(tokenize("The jumping enemies on Platforms")).toEqual(["jump", "enemy", "platform"]);
  });

  it("frozen low-gravity ice query ranks frozen/physics entries first", () => {
    const hits = retrieve("frozen low gravity ice", { world: "frozen", k: 5 });
    expect(hits.length).toBe(5);
    for (const h of hits.slice(0, 3)) {
      expect(h.entry.worlds.includes("frozen") || h.entry.topic === "physics").toBe(true);
    }
    expect(hits[0].entry.worlds).toContain("frozen");
    const ids = hits.map((h) => h.id);
    expect(ids).toContain("phys.low-gravity");
  });

  it("is deterministic", () => {
    const q = buildArchitectQuery({ world: "inferno", difficulty: 8, notes: ["player died to flame jets"] });
    const a = retrieve(q, { world: "inferno", k: 8 });
    const b = retrieve(q, { world: "inferno", k: 8 });
    expect(b).toEqual(a);
    expect(a.map((h) => h.id)).toEqual(b.map((h) => h.id));
    for (let i = 1; i < a.length; i++) expect(a[i - 1].score).toBeGreaterThanOrEqual(a[i].score);
  });

  it("topics filter works", () => {
    const hits = retrieve("jump gap enemy boss checkpoint", { topics: ["bosses", "checkpoints"], k: 20 });
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(["bosses", "checkpoints"]).toContain(h.entry.topic);
  });

  it("respects k", () => {
    expect(retrieve("jump", { k: 3 })).toHaveLength(3);
    expect(retrieve("jump", { k: 1 })).toHaveLength(1);
    expect(retrieve("jump", { k: 0 })).toHaveLength(0);
    expect(retrieve("jump").length).toBeLessThanOrEqual(6);
    expect(retrieve("the of and")).toEqual([]);
  });

  it("boss and world queries find the right entries", () => {
    expect(retrieve("void titan attack patterns", { world: "inferno", k: 3 }).map((h) => h.id)).toContain(
      "boss.void-titan.patterns",
    );
    expect(retrieve("checkpoint placement", { k: 1 })[0].id).toBe("check.placement");
  });

  it("buildArchitectQuery reflects world, difficulty and notes", () => {
    const easy = buildArchitectQuery({ world: "lost", difficulty: 2 });
    const hard = buildArchitectQuery({ world: "frozen", difficulty: 12, notes: ["more secrets"] });
    expect(easy).toContain("lost planet");
    expect(easy).toContain("easy");
    expect(hard).toContain("frozen moon");
    expect(hard).toContain("hard");
    expect(hard).toContain("more secrets");
    expect(retrieve(hard, { world: "frozen", k: 3 })[0].entry.worlds).toContain("frozen");
  });
});
