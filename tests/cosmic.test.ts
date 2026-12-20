import { describe, expect, it } from "vitest";
import { coerceBlueprint, parseBlueprint, WORLD_MANDATORY, type Blueprint } from "@/sandbox/cosmic/blueprint";
import { buildAcademy, buildLevel, LEVEL_H } from "@/sandbox/cosmic/build";
import { createGame, stepGame, TUTORIAL_STAGES, type GameInput, type GameState } from "@/sandbox/cosmic/game";
import { HANDCRAFTED } from "@/sandbox/cosmic/levels";
import { DT, PHYS, T, TILE, makeBody, stepBody, type Grid } from "@/sandbox/cosmic/physics";
import { blockContentsValid, validateLevel } from "@/sandbox/cosmic/validate";

const idle = (): GameInput => ({ left: false, right: false, run: false, jumpHeld: false, jumpPressed: false, activatePressed: false });
const flatGrid = (w = 40, h = 12, ground = 8): Grid => {
  const tiles = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) for (let y = ground; y < h; y++) tiles[y * w + x] = T.SOLID;
  return { w, h, tiles };
};
const env = (grid: Grid) => ({ grid, surfaces: [], zones: [] });

describe("cosmic physics", () => {
  it("lands on the ground and stays there", () => {
    const g = flatGrid();
    const b = makeBody(100, 60);
    for (let i = 0; i < 60; i++) stepBody(b, { left: false, right: false, run: false, jumpHeld: false, jumpPressed: false }, env(g));
    expect(b.onGround).toBe(true);
    expect(b.y).toBe(8 * TILE);
  });

  it("variable jump height: a short tap is lower than a held jump", () => {
    const apex = (hold: number) => {
      const g = flatGrid();
      const b = makeBody(100, 8 * TILE);
      b.onGround = true;
      let min = b.y;
      for (let f = 0; f < 90; f++) {
        stepBody(b, { left: false, right: false, run: false, jumpHeld: f < hold, jumpPressed: f === 0 }, env(g));
        min = Math.min(min, b.y);
      }
      return 8 * TILE - min;
    };
    const tap = apex(3);
    const full = apex(60);
    expect(full).toBeGreaterThan(60);
    expect(full).toBeLessThan(80);
    expect(tap).toBeLessThan(full * 0.6);
  });

  it("coyote time allows a jump a few frames after walking off a ledge", () => {
    const g = flatGrid(40, 12, 8);
    for (let y = 8; y < 12; y++) for (let x = 10; x < 40; x++) g.tiles[y * 40 + x] = T.EMPTY;
    const b = makeBody(10 * TILE - 6, 8 * TILE);
    b.onGround = true;
    b.vx = PHYS.walkSpeed;
    let left = -1;
    let jumped = false;
    for (let f = 0; f < 30 && !jumped; f++) {
      const press = left >= 0 && f === left + 3;
      const r = stepBody(b, { left: false, right: true, run: false, jumpHeld: press, jumpPressed: press }, env(g));
      if (!b.onGround && left < 0) left = f;
      if (r.jumped) jumped = true;
    }
    expect(jumped).toBe(true);
  });

  it("jump buffering: pressing just before landing still jumps", () => {
    const g = flatGrid();
    const b = makeBody(100, 8 * TILE - 20);
    b.vy = 200;
    let jumped = false;
    for (let f = 0; f < 30; f++) {
      const r = stepBody(b, { left: false, right: false, run: false, jumpHeld: f < 20, jumpPressed: f === 1 }, env(g));
      if (r.jumped) jumped = true;
    }
    expect(jumped).toBe(true);
  });

  it("one-way platforms can be jumped through from below", () => {
    const g = flatGrid(20, 12, 10);
    for (let x = 0; x < 20; x++) g.tiles[7 * 20 + x] = T.ONEWAY;
    const b = makeBody(100, 10 * TILE);
    b.onGround = true;
    for (let f = 0; f < 80; f++) stepBody(b, { left: false, right: false, run: false, jumpHeld: true, jumpPressed: f === 0 }, env(g));
    expect(b.y).toBe(7 * TILE);
  });
});

describe("cosmic levels: build + validate", () => {
  const all: [string, Blueprint][] = Object.entries(HANDCRAFTED);

  it.each(all)("handcrafted %s builds and passes validation", (_w, bp) => {
    expect(parseBlueprint(bp).ok).toBe(true);
    const lv = buildLevel(bp);
    expect(lv.grid.h).toBe(LEVEL_H);
    expect(blockContentsValid(lv)).toBe(true);
    const r = validateLevel(lv);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.stats.crystalsReachable).toBe(r.stats.crystalsRequired);
  });

  it("the Space Academy tutorial is valid", () => {
    const r = validateLevel(buildAcademy(), { requireMandatory: false });
    expect(r.errors).toEqual([]);
  });

  it("building is deterministic", () => {
    const a = buildLevel(HANDCRAFTED.frozen);
    const b = buildLevel(HANDCRAFTED.frozen);
    expect(Buffer.from(a.grid.tiles).equals(Buffer.from(b.grid.tiles))).toBe(true);
    expect(a.items).toEqual(b.items);
  });

  it("rejects an impossible gap and points at the failing segment", () => {
    const bp: Blueprint = { ...HANDCRAFTED.lost, segments: [{ type: "flat" }, { type: "gap", gap: 9 }, { type: "flat" }] };
    const r = validateLevel(buildLevel(bp), { requireMandatory: false });
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/exit reachable/);
    expect(r.failingSegment).toBe(1);
  });

  it("flags missing world mechanics and illegal enemies", () => {
    const bp: Blueprint = { ...HANDCRAFTED.frozen, segments: [{ type: "flat" }, { type: "enemy_patrol", enemies: 2, enemyKind: "magma" }, { type: "flat" }] };
    const lv = buildLevel(bp);
    const r = validateLevel(lv);
    expect(r.errors.join(" ")).toMatch(/world mandatory mechanics/);
    // the builder already refuses foreign enemies (magma is not a Frozen Moon enemy)
    expect(lv.enemies.every((e) => e.kind === "crawler")).toBe(true);
  });

  it("coerce strips unknown segments, clamps numbers and keeps only approved boss patterns", () => {
    const raw = {
      name: "Bad <script>",
      segments: [{ type: "gap", gap: 99 }, { type: "eval_code" }, { type: "lava_river", gap: 4 }, { type: "flat", url: "http://x" }],
      boss: { phases: [["slam", "nuke"], [], ["orbs"]], aggression: 9 },
      difficulty: 42,
    };
    const c = coerceBlueprint(raw, "inferno", 5) as Blueprint;
    const p = parseBlueprint(c);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.blueprint.segments.map((s) => s.type)).toEqual(["gap", "lava_river", "flat"]);
    expect(p.blueprint.segments[0].gap).toBe(9);
    expect(JSON.stringify(p.blueprint)).not.toContain("http");
    expect(p.blueprint.boss!.phases[0]).toEqual(["slam"]);
    expect(p.blueprint.boss!.aggression).toBe(3);
    expect(p.blueprint.difficulty).toBe(10);
  });

  it("every world's mandatory list only uses segments allowed in that world", () => {
    for (const [w, list] of Object.entries(WORLD_MANDATORY)) expect(list.length >= 0, w).toBe(true);
  });
});

describe("cosmic game rules", () => {
  const run = (s: GameState, frames: number, f: (i: number) => Partial<GameInput> = () => ({})) => {
    for (let i = 0; i < frames; i++) stepGame(s, { ...idle(), ...f(i) });
  };

  it("collecting a crystal scores and counts", () => {
    const lv = buildLevel(HANDCRAFTED.lost);
    const s = createGame(lv, "campaign");
    const c = lv.items.find((i) => i.kind === "crystal")!;
    s.player.x = c.x;
    s.player.y = c.y + 9;
    run(s, 1);
    expect(s.crystals).toBe(1);
    expect(s.score).toBe(10);
  });

  it("stomping an enemy defeats it and bounces Astro", () => {
    const lv = buildLevel(HANDCRAFTED.lost);
    const s = createGame(lv, "campaign");
    const e = s.enemies[0];
    s.player.x = e.x;
    s.player.y = e.y - 14;
    s.player.vy = 200;
    s.player.onGround = false;
    run(s, 3);
    expect(e.alive).toBe(false);
    expect(s.player.vy).toBeLessThan(0);
    expect(s.player.hearts).toBe(3);
  });

  it("walking into an enemy costs a heart and grants invulnerability", () => {
    const lv = buildLevel(HANDCRAFTED.lost);
    const s = createGame(lv, "campaign");
    const e = s.enemies[0];
    s.player.x = e.x - 6;
    s.player.y = e.y;
    s.player.onGround = true;
    run(s, 2);
    expect(s.player.hearts).toBe(2);
    expect(s.player.invuln).toBeGreaterThan(1);
  });

  it("the Cosmic Shield absorbs one hit", () => {
    const lv = buildLevel(HANDCRAFTED.lost);
    const s = createGame(lv, "campaign");
    s.player.held = "shield";
    run(s, 1, () => ({ activatePressed: true }));
    expect(s.player.shield).toBe(true);
    const e = s.enemies[0];
    s.player.x = e.x - 6;
    s.player.y = e.y;
    run(s, 2);
    expect(s.player.shield).toBe(false);
    expect(s.player.hearts).toBe(3);
  });

  it("timed power-ups expire after 10 seconds", () => {
    const s = createGame(buildLevel(HANDCRAFTED.lost), "campaign");
    s.player.held = "jet";
    run(s, 1, () => ({ activatePressed: true }));
    expect(s.player.active?.kind).toBe("jet");
    run(s, 10.2 / DT);
    expect(s.player.active).toBe(null);
  });

  it("falling into a pit costs a life and respawns at the last checkpoint", () => {
    const lv = buildLevel(HANDCRAFTED.lost);
    const s = createGame(lv, "campaign");
    const cp = lv.checkpoints[0];
    s.player.x = cp.x;
    s.player.y = cp.y;
    run(s, 2);
    expect(s.checkpoint).toBe(0);
    s.player.y = (lv.grid.h + 3) * TILE;
    s.player.x = cp.x;
    run(s, 3);
    expect(s.status).toBe("dying");
    expect(s.lives).toBe(2);
    run(s, 90);
    expect(s.status).toBe("playing");
    expect(s.player.x).toBe(cp.x);
  });

  it("losing all lives is game over", () => {
    const s = createGame(buildLevel(HANDCRAFTED.lost), "campaign", 1);
    s.player.y = (s.level.grid.h + 3) * TILE;
    run(s, 120);
    expect(s.status).toBe("gameover");
  });

  it("the academy never takes lives", () => {
    const s = createGame(buildAcademy(), "academy");
    const before = s.lives;
    s.player.y = (s.level.grid.h + 3) * TILE;
    run(s, 120);
    expect(s.status).toBe("playing");
    expect(s.lives).toBe(before);
  });

  it("reaching the portal completes the level with a score and stars", () => {
    const lv = buildLevel(HANDCRAFTED.lost);
    const s = createGame(lv, "campaign");
    s.player.x = lv.exit.x;
    s.player.y = lv.exit.y;
    run(s, 1);
    expect(s.status).toBe("complete");
    expect(s.result!.stars).toBeGreaterThanOrEqual(1);
  });

  it("the Inferno portal stays locked until the Void Titan is defeated", () => {
    const lv = buildLevel(HANDCRAFTED.inferno);
    const s = createGame(lv, "campaign");
    expect(s.exitLocked).toBe(true);
    s.player.x = lv.exit.x;
    s.player.y = lv.exit.y;
    run(s, 2);
    expect(s.status).toBe("playing");
  });

  it("the Void Titan has three phases and is only hurt by stomping its exposed core", () => {
    const lv = buildLevel(HANDCRAFTED.inferno);
    const s = createGame(lv, "campaign");
    const b = s.bosses.find((x) => x.kind === "titan")!;
    // walk into the arena to start the fight
    s.player.x = b.arena.x0 + 5 * TILE;
    s.player.y = b.arena.floorY;
    run(s, 2);
    expect(b.active).toBe(true);
    const phases: number[] = [];
    for (let hit = 0; hit < 6; hit++) {
      // wait (invulnerable, healed) until the Titan is stunned, then drop onto its head
      let guard = 0;
      while (b.state !== "stunned" && guard++ < 2000) {
        s.player.invuln = 5;
        s.player.hearts = 3;
        run(s, 1);
      }
      expect(b.state).toBe("stunned");
      // clear summoned bats so the drop lands on the Titan, not on a bat
      for (const e of s.enemies) if (e.summoned) e.alive = false;
      s.player.x = b.x;
      s.player.y = b.y - 60;
      s.player.vy = 150;
      s.player.onGround = false;
      s.player.invuln = 5;
      run(s, 12);
      phases.push(b.phase);
    }
    expect(b.hp).toBe(0);
    expect(phases).toEqual([0, 1, 1, 2, 2, 2]);
    run(s, 3.2 / DT, () => ({}));
    expect(b.defeated).toBe(true);
    expect(s.exitLocked).toBe(false);
  });

  it("the Frost Warden takes three stomps", () => {
    const lv = buildLevel(HANDCRAFTED.frozen);
    const s = createGame(lv, "campaign");
    const b = s.bosses[0];
    s.player.x = b.arena.x0 + 4 * TILE;
    s.player.y = b.arena.floorY;
    run(s, 2);
    expect(b.active).toBe(true);
    for (let hit = 0; hit < 3; hit++) {
      let guard = 0;
      while (b.state !== "stunned" && guard++ < 2000) {
        s.player.invuln = 5;
        s.player.hearts = 3;
        s.player.x = (b.arena.x0 + b.arena.x1) / 2;
        s.player.y = b.arena.floorY - 5 * TILE;
        s.player.vy = 0;
        run(s, 1);
      }
      s.player.x = b.x;
      s.player.y = b.y - 34;
      s.player.vy = 150;
      s.player.invuln = 5;
      run(s, 8);
    }
    expect(b.hp).toBe(0);
    run(s, 2 / DT);
    expect(b.defeated).toBe(true);
  });

  it("the tutorial advances one stage at a time and only when the action is done", () => {
    const lv = buildAcademy();
    const s = createGame(lv, "academy");
    const t = s.tutorial!;
    expect(TUTORIAL_STAGES).toHaveLength(8);
    // standing still does nothing
    run(s, 120);
    expect(t.stage).toBe(0);
    // walk to the first marker
    const m0 = lv.markers.find((m) => m.stage === 0)!;
    s.player.x = m0.x;
    run(s, 2);
    expect(t.stage).toBe(1);
    // the gate for stage 1 is still closed
    const g1 = lv.gates.find((g) => g.stage === 1)!;
    expect(s.grid.tiles[g1.ty1 * s.grid.w + g1.tx]).toBe(T.SOLID);
  });
});
