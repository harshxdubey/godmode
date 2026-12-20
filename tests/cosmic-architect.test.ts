// Cosmic Run — AI pipeline tests: adaptive difficulty, repair/validation of model output, offline fallback, and the
// API routes with Gemini mocked (no network, no key needed). These never call the real model.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { adaptiveKnobs, architectPrompt, offlineBlueprint, repairAndValidate } from "@/sandbox/cosmic/architect";
import { parseBlueprint } from "@/sandbox/cosmic/blueprint";
import { buildLevel } from "@/sandbox/cosmic/build";
import { finalizeLevel, validateLevel } from "@/sandbox/cosmic/validate";
import type { PerformanceSummary } from "@/sandbox/cosmic/game";

const perf = (o: Partial<PerformanceSummary>): PerformanceSummary => ({
  world: "lost",
  completed: true,
  time: 200,
  deaths: 0,
  pitFalls: 0,
  enemyHits: 0,
  hazardHits: 0,
  stomps: 3,
  secretsFound: 0,
  secretsTotal: 1,
  crystalRatio: 0.5,
  powerupsUsed: 0,
  deathsBySegment: {},
  ...o,
});

describe("adaptive difficulty (bounded, never physics)", () => {
  test("no history = world baseline", () => {
    const k = adaptiveKnobs("frozen", []);
    expect(k.difficulty).toBe(5);
    expect(k.maxGap).toBe(4);
  });
  test("many pit falls shorten gaps and lower difficulty", () => {
    const k = adaptiveKnobs("frozen", [perf({ pitFalls: 4, deaths: 4 })]);
    expect(k.maxGap).toBe(3);
    expect(k.extraRest).toBe(true);
    expect(k.hintLevel).toBe(2);
    expect(k.difficulty).toBeLessThan(5);
  });
  test("flawless fast runs raise difficulty, but only within ±2 of the base", () => {
    const fast = Array.from({ length: 5 }, () => perf({ time: 60, deaths: 0, completed: true }));
    const k = adaptiveKnobs("lost", fast);
    expect(k.difficulty).toBeGreaterThanOrEqual(2);
    expect(k.difficulty).toBeLessThanOrEqual(4);
    const bad = Array.from({ length: 5 }, () => perf({ deaths: 9, pitFalls: 9, enemyHits: 9 }));
    expect(adaptiveKnobs("inferno", bad).difficulty).toBeGreaterThanOrEqual(6);
  });
  test("explorers get an extra secret", () => {
    expect(adaptiveKnobs("lost", [perf({ secretsFound: 1, crystalRatio: 0.9 })]).extraSecret).toBe(true);
  });
  test("prompt carries retrieved RAG entries and the knobs", () => {
    const p = architectPrompt({ world: "inferno", seed: 7, perf: [perf({ pitFalls: 4 })] });
    expect(p.retrieved.length).toBeGreaterThan(3);
    expect(p.prompt).toContain("3");
    expect(JSON.stringify(p.jsonSchema)).toContain("boss");
  });
});

describe("model output is validated and repaired, never trusted", () => {
  test("garbage is rejected", () => {
    for (const raw of [null, "drop table", 42, { segments: "lol" }, { segments: [] }]) {
      expect(repairAndValidate(raw, { world: "lost", seed: 1 }).ok).toBe(false);
    }
  });
  test("an impossible gap is repaired into a playable, validated level", () => {
    const raw = { version: 1, name: "Too far", world: "lost", seed: 3, difficulty: 2, segments: [{ type: "flat" }, { type: "gap", gap: 40 }, { type: "enemy_patrol", enemies: 99 }, { type: "flat" }] };
    const r = repairAndValidate(raw, { world: "lost", seed: 3, knobs: adaptiveKnobs("lost") });
    expect(r.ok).toBe(true);
    expect(r.report?.ok).toBe(true);
    // the length top-up repairs are recorded honestly
    expect(r.repairs.length).toBeGreaterThan(0);
  });
  test("unknown keys, code and URLs never reach the level", () => {
    const raw = { name: "<script>x</script>", world: "lost", segments: [{ type: "flat", url: "http://evil", eval: "alert(1)" }, { type: "gap" }, { type: "rm -rf" }] };
    const r = repairAndValidate(raw, { world: "lost", seed: 4 });
    const text = JSON.stringify(r.blueprint);
    expect(text).not.toContain("http://evil");
    expect(text).not.toContain("alert(1)");
    expect(text).not.toContain("rm -rf");
  });
  test("segments from other worlds are filtered from campaign levels", () => {
    const raw = { name: "x", world: "lost", segments: [{ type: "flat" }, { type: "rising_lava" }, { type: "boss" }, { type: "gap" }, { type: "enemy_patrol" }, { type: "pillars" }] };
    const r = repairAndValidate(raw, { world: "lost", seed: 5 });
    expect(r.ok).toBe(true);
    expect(r.blueprint!.segments.some((s) => s.type === "rising_lava" || s.type === "boss")).toBe(false);
  });
  test("bosses always get headroom: a level that climbs to the ceiling has its arena stepped down", () => {
    const r = parseBlueprint({ version: 1, name: "x", world: "inferno", seed: 5, difficulty: 6, segments: [{ type: "steps_up" }, { type: "steps_up" }, { type: "steps_up" }, { type: "checkpoint" }, { type: "checkpoint" }, { type: "boss" }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const lv = buildLevel(r.blueprint);
    expect(lv.arenas[0].floorY).toBeGreaterThanOrEqual(13 * 16);
    expect(validateLevel(lv, { requireMandatory: false }).ok).toBe(true);
  });
  test("rising-lava climbs are reachable for every height/length/starting ground (live AI regression)", () => {
    const S = (t: string) => ({ type: t }) as never;
    const bad: string[] = [];
    for (const pre of [[], [S("steps_up")], [S("steps_up"), S("steps_up")], [S("steps_down")], [S("enemy_patrol")]])
      for (const height of [2, 3, 4])
        for (const length of [10, 15, 20]) {
          const r = parseBlueprint({ version: 1, name: "x", world: "inferno", seed: 9, difficulty: 6, segments: [S("checkpoint"), ...pre, { type: "rising_lava", height, length }, S("flat"), S("flame_jets"), S("checkpoint")] });
          if (!r.ok) continue;
          const v = validateLevel(buildLevel(r.blueprint), { requireMandatory: false });
          if (!v.ok) bad.push(`pre=${pre.length} h=${height} len=${length}: ${v.errors[0]}`);
        }
    expect(bad).toEqual([]);
  }, 120_000);
  test("a few unreachable crystals are removed deterministically; many are not (validation then fails honestly)", () => {
    const r = offlineBlueprint("lost");
    const make = () => buildLevel(r.blueprint!);
    // one crystal floating far above the map: unreachable
    const a = make();
    a.items.push({ id: 999001, kind: "crystal", x: 400, y: -200, secret: false });
    expect(validateLevel(a).ok).toBe(false);
    expect(finalizeLevel(a)).toBe(1);
    expect(validateLevel(a).ok).toBe(true);
    // deterministic: the same input gives the same result (server and client agree)
    const b = make();
    b.items.push({ id: 999001, kind: "crystal", x: 400, y: -200, secret: false });
    finalizeLevel(b);
    expect(b.items.map((i) => i.id)).toEqual(a.items.map((i) => i.id));
    // too many unreachable crystals: nothing is hidden, the level stays invalid
    const c = make();
    for (let k = 0; k < 30; k++) c.items.push({ id: 998000 + k, kind: "crystal", x: 300 + k * 16, y: -200, secret: false });
    expect(finalizeLevel(c)).toBe(0);
    expect(validateLevel(c).ok).toBe(false);
  }, 60_000);
  test("offline fallbacks always validate (with and without adaptation)", () => {
    for (const w of ["lost", "frozen", "inferno"] as const) {
      expect(offlineBlueprint(w).ok).toBe(true);
      expect(offlineBlueprint(w, adaptiveKnobs(w, [perf({ deaths: 6, pitFalls: 5, enemyHits: 6 })])).ok).toBe(true);
    }
  });
  test("many seeds: repaired AI-shaped blueprints always validate or are rejected (never an unvalidated level)", () => {
    const types = ["flat", "gap", "pillars", "gap_platforms", "moving_gap", "enemy_patrol", "bonus_blocks", "secret_climb", "flyer_zone", "steps_up", "steps_down", "waterfall", "rest"];
    let ok = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const segments = Array.from({ length: 10 }, (_, i) => ({ type: types[(seed * 7 + i * 3) % types.length], gap: 2 + ((seed + i) % 4), enemies: (seed + i) % 3 }));
      const r = repairAndValidate({ name: `s${seed}`, world: "lost", seed, segments }, { world: "lost", seed });
      if (r.ok) {
        ok++;
        expect(r.report?.ok).toBe(true);
        expect(validateLevel(r.level!, { requireMandatory: true }).ok).toBe(true);
      }
    }
    expect(ok).toBeGreaterThanOrEqual(10);
  }, 60_000);
});

// ---- API routes with Gemini mocked
const gen = vi.hoisted(() => ({ next: [] as unknown[], configured: true }));
vi.mock("@/lib/ai/gemini", () => ({
  geminiConfigured: () => gen.configured,
  rateLimit: () => ({ ok: true }),
  clientKeyFrom: () => "test",
  generateJson: async () => {
    const r = gen.next.shift();
    if (r instanceof Error) return { ok: false, error: r.message, model: "mock", ms: 5, attempts: [], rawText: "" };
    return { ok: true, data: r, rawText: JSON.stringify(r), model: "mock-model", ms: 12, attempts: [{ model: "mock-model", outcome: "ok", ms: 12 }], cached: false, usage: null };
  },
}));

const post = (body: unknown) => new Request("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("API routes (Gemini mocked)", () => {
  beforeEach(() => {
    gen.next = [];
    gen.configured = true;
  });
  test("architect: valid AI design is labelled ai with evidence", async () => {
    const { POST } = await import("@/app/api/cosmic-run/architect/route");
    gen.next = [{ version: 1, name: "Mock Meadow", world: "lost", seed: 1, difficulty: 2, segments: [{ type: "flat" }, { type: "gap", gap: 2 }, { type: "enemy_patrol", enemies: 1 }, { type: "checkpoint" }, { type: "bonus_blocks" }, { type: "secret_climb" }, { type: "flat" }] }];
    const res = await POST(post({ world: "lost", seed: 1 }));
    const data = await res.json();
    expect(data.source).toBe("ai");
    expect(data.evidence.model).toBe("mock-model");
    expect(data.evidence.validation.ok).toBe(true);
    expect(data.evidence.retrieved.length).toBeGreaterThan(0);
  });
  test("architect: two unusable AI answers → offline adventure, labelled honestly", async () => {
    const { POST } = await import("@/app/api/cosmic-run/architect/route");
    gen.next = [{ nonsense: true }, "still nonsense"];
    const data = await (await POST(post({ world: "frozen", seed: 2 }))).json();
    expect(data.source).toBe("offline");
    expect(data.evidence.model).toBeNull();
    expect(parseBlueprint(data.blueprint).ok).toBe(true);
  });
  test("architect: no key configured → offline, no AI claimed", async () => {
    gen.configured = false;
    const { POST } = await import("@/app/api/cosmic-run/architect/route");
    const data = await (await POST(post({ world: "inferno", seed: 3 }))).json();
    expect(data.source).toBe("offline");
    expect(data.reason).toMatch(/not configured/);
  });
  test("architect: bad input rejected", async () => {
    const { POST } = await import("@/app/api/cosmic-run/architect/route");
    expect((await POST(post({ world: "../../etc/passwd" }))).status).toBe(400);
  });
  test("forge: failure is reported, never replaced by a fake AI level", async () => {
    const { POST } = await import("@/app/api/cosmic-run/forge/route");
    gen.next = [new Error("model unavailable"), new Error("model unavailable")];
    const data = await (await POST(post({ description: "a purple planet", seed: 4 }))).json();
    expect(data.ok).toBe(false);
    expect(data.blueprint).toBeUndefined();
  });
  test("forge: description length is bounded", async () => {
    const { POST } = await import("@/app/api/cosmic-run/forge/route");
    const res = await POST(post({ description: "x".repeat(5000), seed: 1 }));
    const data = await res.json();
    expect(res.status === 400 || data.ok === false).toBe(true);
  });
});
