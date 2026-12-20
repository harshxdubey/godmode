// Cosmic Run — deterministic level validation. Every level (AI-designed, handcrafted or forged) must pass this before
// gameplay begins.
//
// Reachability is proven with SIMULATED MOVEMENT: from each reachable standing spot we run a fan of jump / walk-off
// input profiles through the real `stepBody()` from physics.ts (the same function and constants the live game uses),
// and record where Astro lands. A route only counts if no frame of it touches a hazard. Exit, checkpoints, boss
// arenas and every non-secret crystal must be reachable from the spawn.

import {
  BOSS_PATTERNS,
  BUDGET,
  MIN_CHECKPOINTS,
  WORLD_ENEMIES,
  WORLD_MANDATORY,
  type SegmentType,
} from "./blueprint";
import { blockKey, type LevelData } from "./build";
import { DT, PHYS, T, TILE, isHazardKind, isSolidKind, makeBody, stepBody, tileAt, type MoveInput, type StepEnv, type Surface } from "./physics";

export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export interface ValidationReport {
  ok: boolean;
  checks: Check[];
  errors: string[];
  /** index of the blueprint segment where the route first breaks (for bounded repair), or null */
  failingSegment: number | null;
  stats: {
    standNodes: number;
    reachedNodes: number;
    simulations: number;
    simulatedFrames: number;
    crystalsReachable: number;
    crystalsRequired: number;
    furthestX: number;
  };
}

interface Node {
  key: string;
  tx: number;
  y: number; // feet px
  surface: number; // -1 = tile ground, else surface id
}

const MAX_FRAMES = 160;

function standable(level: LevelData, tx: number, ty: number) {
  const g = level.grid;
  const k = tileAt(g, tx, ty);
  if (!(isSolidKind(k) || k === T.ONEWAY)) return false;
  for (let dy = 1; dy <= 2; dy++) {
    const a = tileAt(g, tx, ty - dy);
    if (isSolidKind(a) || isHazardKind(a)) return false;
  }
  return true;
}

/** Static stand-in surfaces for dynamic platforms: moving-platform endpoints, crumble tiles, long-enough bridges. */
export function staticSurfaces(level: LevelData): { surfaces: Surface[]; rideLinks: [number, number][] } {
  const surfaces: Surface[] = [];
  const rideLinks: [number, number][] = [];
  let sid = 10000;
  for (const m of level.movers) {
    if (m.kind === "move") {
      const a = sid++;
      const b = sid++;
      surfaces.push({ id: a, x: m.x0, y: m.y0, w: m.w, dx: 0, dy: 0, solid: true });
      surfaces.push({ id: b, x: m.x1, y: m.y1, w: m.w, dx: 0, dy: 0, solid: true });
      rideLinks.push([a, b]);
    } else if (m.kind === "crumble" || (m.kind === "bridge" && m.on >= 1.6)) {
      surfaces.push({ id: sid++, x: m.x0, y: m.y0, w: m.w, dx: 0, dy: 0, solid: true });
    }
  }
  return { surfaces, rideLinks };
}

export function validateLevel(level: LevelData, opts: { requireMandatory?: boolean } = {}): ValidationReport {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const g = level.grid;

  // ---- budgets
  add("size budget", g.w <= BUDGET.maxWidthTiles, `${g.w} tiles wide (max ${BUDGET.maxWidthTiles})`);
  add("enemy budget", level.enemies.length <= BUDGET.maxEnemies, `${level.enemies.length} enemies (max ${BUDGET.maxEnemies})`);
  const crystalsAll = level.items.filter((i) => i.kind === "crystal" || i.kind === "bigCrystal");
  add("crystal budget", crystalsAll.length <= BUDGET.maxCrystals, `${crystalsAll.length} crystals (max ${BUDGET.maxCrystals})`);
  add("platform budget", level.movers.length <= BUDGET.maxMovers * 6, `${level.movers.length} dynamic platforms`);
  const hazardCount = level.flames.length + level.icicles.length + level.meteors.length + level.risingLava.length;
  add("hazard budget", hazardCount <= BUDGET.maxHazards, `${hazardCount} hazard emitters (max ${BUDGET.maxHazards})`);

  // ---- spawn and exit
  const spawnTx = Math.floor(level.spawn.x / TILE);
  const spawnTy = Math.floor(level.spawn.y / TILE);
  const spawnOk = standable(level, spawnTx, spawnTy) && level.spawn.y === spawnTy * TILE;
  add("spawn on solid ground", spawnOk, `spawn at tile ${spawnTx},${spawnTy}`);
  const nearSpawn = level.enemies.filter((e) => Math.abs(e.x - level.spawn.x) < 5 * TILE && Math.abs(e.y - level.spawn.y) < 4 * TILE);
  add("no enemy at spawn", nearSpawn.length === 0, nearSpawn.length ? `${nearSpawn.length} enemy within 5 tiles of spawn` : "clear");
  const exitTx = Math.floor(level.exit.x / TILE);
  const exitTy = Math.floor(level.exit.y / TILE);
  add("exit on solid ground", standable(level, exitTx, exitTy), `portal at tile ${exitTx},${exitTy}`);

  // ---- entity legality
  const legal = new Set<string>(WORLD_ENEMIES[level.world]);
  const illegal = level.enemies.filter((e) => !legal.has(e.kind));
  add("enemies legal for world", illegal.length === 0, illegal.length ? `illegal: ${[...new Set(illegal.map((e) => e.kind))].join(", ")}` : `${level.enemies.length} ok`);
  const badSpiker = level.enemies.filter((e) => {
    if (e.kind !== "spiker") return false;
    // a spiker must leave at least 4 tiles of headroom along its patrol so it can be jumped over
    for (let x = e.minX; x <= e.maxX; x += TILE) {
      const tx = Math.floor(x / TILE);
      const ty = Math.floor(e.y / TILE) - 1;
      for (let dy = 1; dy <= 4; dy++) if (isSolidKind(tileAt(g, tx, ty - dy))) return true;
    }
    return false;
  });
  add("unstompable enemies can be jumped over", badSpiker.length === 0, badSpiker.length ? `${badSpiker.length} spiker without headroom` : "ok");
  for (const cp of level.checkpoints) {
    const near = level.enemies.some((e) => Math.abs(e.x - cp.x) < 3 * TILE && Math.abs(e.y - cp.y) < 3 * TILE);
    const below = tileAt(g, Math.floor(cp.x / TILE), Math.floor(cp.y / TILE));
    if (near || !isSolidKind(below)) add("checkpoint placement", false, `checkpoint at x=${Math.round(cp.x / TILE)} ${near ? "has an enemy next to it" : "is not on solid ground"}`);
  }
  add("checkpoint count", level.checkpoints.length >= MIN_CHECKPOINTS[level.world], `${level.checkpoints.length} (min ${MIN_CHECKPOINTS[level.world]})`);
  const icicleOverSafe = level.icicles.filter((ic) => [level.spawn, ...level.checkpoints].some((p) => Math.abs(p.x - ic.x) < 2 * TILE));
  add("no icicle over spawn/checkpoints", icicleOverSafe.length === 0, icicleOverSafe.length ? `${icicleOverSafe.length} icicle(s) over a safe spot` : "ok");

  // ---- timing windows
  const badMovers = level.movers.filter((m) => m.kind === "move" && (m.dwell < 0.6 || m.speed > 70));
  add("moving platform timing windows", badMovers.length === 0, badMovers.length ? `${badMovers.length} too fast / no dwell` : "dwell ≥ 0.6 s, speed ≤ 70 px/s");
  const badBridges = level.movers.filter((m) => m.kind === "bridge" && (m.on < 1.6 || m.off > 1.5));
  add("light-bridge windows", badBridges.length === 0, badBridges.length ? `${badBridges.length} bridge window too short` : "on ≥ 1.6 s, off ≤ 1.5 s");
  const badFlames = level.flames.filter((f) => f.off < 1.2 || f.on > 1.6);
  add("flame-jet safe windows", badFlames.length === 0, badFlames.length ? `${badFlames.length} flame without a ≥1.2 s gap` : "≥ 1.2 s safe gap");
  const badLava = level.risingLava.filter((l) => l.speed > 16 || l.endY > l.startY);
  add("rising lava speed", badLava.length === 0, badLava.length ? "lava rises too fast" : `${level.risingLava.length} section(s) ≤ 16 px/s`);

  // ---- bosses
  for (const a of level.arenas) {
    if (a.kind === "titan") {
      const ok = !!a.boss && a.boss.phases.length === 3 && a.boss.phases.every((p) => p.length > 0 && p.every((x) => (BOSS_PATTERNS as readonly string[]).includes(x)));
      add("boss configuration", ok, ok ? `3 phases: ${a.boss!.phases.map((p) => p.join("+")).join(" | ")}, aggression ${a.boss!.aggression}` : "invalid boss phases");
    }
  }

  // ---- mandatory mechanics for the world
  if (opts.requireMandatory !== false) {
    const present = new Set(level.spans.map((s) => s.type));
    const missing = WORLD_MANDATORY[level.world].filter((t) => !present.has(t as SegmentType));
    add("world mandatory mechanics", missing.length === 0, missing.length ? `missing: ${missing.join(", ")}` : "all present");
  }

  // ---- reachability by simulated movement
  const reach = reachability(level);
  add("exit reachable", reach.exit, reach.exit ? "route found from spawn to portal" : `route breaks near x=${Math.round(reach.furthestX / TILE)}`);
  add("checkpoints reachable", reach.checkpointsOk, `${reach.checkpointsReached}/${level.checkpoints.length}`);
  add("boss arenas reachable", reach.arenasOk, `${reach.arenasReached}/${level.arenas.length}`);
  add(
    "required crystals reachable",
    reach.crystalsReachable >= reach.crystalsRequired,
    `${reach.crystalsReachable}/${reach.crystalsRequired} non-secret crystals`,
  );

  let failingSegment: number | null = null;
  if (!reach.exit) {
    const span = level.spans.find((s) => reach.furthestX < (s.x1 + 1) * TILE && s.index >= 0) ?? null;
    failingSegment = span ? span.index : null;
  }

  const errors = checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
  return {
    ok: errors.length === 0,
    checks,
    errors,
    failingSegment,
    stats: {
      standNodes: reach.standNodes,
      reachedNodes: reach.reachedNodes,
      simulations: reach.simulations,
      simulatedFrames: reach.frames,
      crystalsReachable: reach.crystalsReachable,
      crystalsRequired: reach.crystalsRequired,
      furthestX: reach.furthestX,
    },
  };
}

interface ReachResult {
  exit: boolean;
  checkpointsOk: boolean;
  checkpointsReached: number;
  arenasOk: boolean;
  arenasReached: number;
  crystalsReachable: number;
  crystalsRequired: number;
  standNodes: number;
  reachedNodes: number;
  simulations: number;
  frames: number;
  furthestX: number;
  /** tile indices touched by Astro's body on proven routes */
  coverage: Set<number>;
  /** ids of required (non-secret) crystals no simulated route reaches */
  unreachableCrystalIds: number[];
  reachedKeys: Set<string>;
}

export function reachability(level: LevelData): ReachResult {
  const g = level.grid;
  const { surfaces, rideLinks } = staticSurfaces(level);
  const env: StepEnv = { grid: g, surfaces, zones: level.zones };

  // stand nodes on tiles
  const nodes = new Map<string, Node>();
  const keyOf = (tx: number, y: number, s: number) => `${tx}:${Math.round(y)}:${s}`;
  for (let tx = 0; tx < g.w; tx++) {
    for (let ty = 1; ty < g.h; ty++) {
      if (standable(level, tx, ty)) {
        const n: Node = { key: keyOf(tx, ty * TILE, -1), tx, y: ty * TILE, surface: -1 };
        nodes.set(n.key, n);
      }
    }
  }
  // stand nodes on static surfaces
  for (const s of surfaces) {
    for (let x = s.x + 4; x < s.x + s.w; x += TILE) {
      const tx = Math.floor(x / TILE);
      const n: Node = { key: keyOf(tx, s.y, s.id), tx, y: s.y, surface: s.id };
      nodes.set(n.key, n);
    }
  }

  const findNode = (x: number, y: number, rideId: number): Node | undefined => {
    const tx = Math.floor(x / TILE);
    if (rideId >= 0) {
      return nodes.get(keyOf(tx, y, rideId)) ?? nodes.get(keyOf(tx - 1, y, rideId)) ?? nodes.get(keyOf(tx + 1, y, rideId));
    }
    // the body is 10 px wide: it can stand on the edge of a neighbouring tile with its centre over air
    return nodes.get(keyOf(tx, y, -1)) ?? nodes.get(keyOf(Math.floor((x - 4) / TILE), y, -1)) ?? nodes.get(keyOf(Math.floor((x + 4) / TILE), y, -1));
  };

  const coverage = new Set<number>();
  const cover = (x: number, y: number) => {
    const tx = Math.floor(x / TILE);
    for (const yy of [y - 2, y - PHYS.bodyH / 2, y - PHYS.bodyH + 2]) {
      const ty = Math.floor(yy / TILE);
      if (tx >= 0 && tx < g.w && ty >= 0 && ty < g.h) coverage.add(ty * g.w + tx);
    }
  };

  const reached = new Set<string>();
  const queue: Node[] = [];
  const push = (n: Node | undefined) => {
    if (!n || reached.has(n.key)) return;
    reached.add(n.key);
    queue.push(n);
  };
  push(findNode(level.spawn.x, level.spawn.y, -1));

  let simulations = 0;
  let frames = 0;
  let furthestX = level.spawn.x;
  const input: MoveInput = { left: false, right: false, run: false, jumpHeld: false, jumpPressed: false };

  const runwayBehind = (n: Node, dir: number) => {
    let c = 0;
    for (let k = 1; k <= 3; k++) {
      if (nodes.has(keyOf(n.tx - dir * k, n.y, n.surface))) c++;
      else break;
    }
    return c;
  };

  while (queue.length) {
    const n = queue.shift()!;
    const cx = n.tx * TILE + TILE / 2;
    if (cx > furthestX) furthestX = cx;
    cover(cx, n.y);

    // walk to neighbours on the same surface
    for (const d of [-1, 1]) push(nodes.get(keyOf(n.tx + d, n.y, n.surface)));
    // ride moving platforms between endpoints
    if (n.surface >= 0) {
      for (const [a, b] of rideLinks) {
        const other = n.surface === a ? b : n.surface === b ? a : -1;
        if (other < 0) continue;
        const s = surfaces.find((q) => q.id === other)!;
        for (let x = s.x + 4; x < s.x + s.w; x += TILE) push(nodes.get(keyOf(Math.floor(x / TILE), s.y, other)));
      }
    }

    // jump / walk-off fan through the real physics
    for (const dir of [1, -1, 0]) {
      const runs = dir !== 0 && runwayBehind(n, dir) >= 3 ? [false, true] : [false];
      for (const run of runs) {
        const holds = dir === 0 ? [40] : [0, 5, 10, 16, 24, 40];
        for (const hold of holds) {
          for (const steerStop of dir === 0 ? [false] : [false, true]) {
            if (hold === 0 && steerStop) continue;
            simulations++;
            const body = makeBody(cx, n.y);
            body.onGround = true;
            body.ridingId = n.surface;
            body.vx = dir * (run ? PHYS.runSpeed : PHYS.walkSpeed);
            const path: [number, number][] = [];
            let left = false;
            let landed: Node | undefined;
            let dead = false;
            for (let f = 0; f < MAX_FRAMES; f++) {
              frames++;
              const jumpNow = hold > 0 && f < hold;
              const steering = !(steerStop && body.vy > 0);
              input.left = dir < 0 && steering;
              input.right = dir > 0 && steering;
              input.run = run;
              input.jumpHeld = jumpNow;
              input.jumpPressed = hold > 0 && f === 0;
              const r = stepBody(body, input, env, DT);
              path.push([body.x, body.y]);
              if (r.hazard || r.fellOut) {
                dead = true;
                break;
              }
              if (!body.onGround) left = true;
              else if (left || f > 2) {
                // standing again (or walked onto a different tile)
                const m = findNode(body.x, body.y, body.ridingId);
                if (m && m.key !== n.key) landed = m;
                if (left || (m && m.key !== n.key)) break;
              }
            }
            if (dead || !landed) continue;
            for (const [px, py] of path) cover(px, py);
            push(landed);
          }
        }
      }
    }
  }

  const reachedNodesList = [...reached].map((k) => nodes.get(k)!).filter(Boolean);
  const near = (x: number, y: number, rx: number) =>
    reachedNodesList.some((m) => Math.abs(m.tx * TILE + TILE / 2 - x) <= rx && Math.abs(m.y - y) <= 2);
  const exit = near(level.exit.x, level.exit.y, TILE);
  const checkpointsReached = level.checkpoints.filter((c) => near(c.x, c.y, TILE)).length;
  const arenasReached = level.arenas.filter((a) =>
    reachedNodesList.some((m) => m.tx * TILE >= a.x0 && m.tx * TILE <= a.x1 && Math.abs(m.y - a.floorY) <= 2),
  ).length;

  // crystals: free-floating ones and those that pop out of bonus blocks don't count as required
  const required = level.items.filter((i) => (i.kind === "crystal" || i.kind === "bigCrystal") && !i.secret);
  let ok = 0;
  const unreachableCrystalIds: number[] = [];
  for (const c of required) {
    const tx = Math.floor(c.x / TILE);
    const ty = Math.floor(c.y / TILE);
    const hit = [0, -1, 1].some((dy) => coverage.has((ty + dy) * g.w + tx)) || coverage.has(ty * g.w + tx - 1) || coverage.has(ty * g.w + tx + 1);
    if (hit) ok++;
    else unreachableCrystalIds.push(c.id);
  }

  return {
    exit,
    checkpointsOk: checkpointsReached === level.checkpoints.length,
    checkpointsReached,
    arenasOk: arenasReached === level.arenas.length,
    arenasReached,
    crystalsReachable: ok,
    crystalsRequired: required.length,
    standNodes: nodes.size,
    reachedNodes: reached.size,
    simulations,
    frames,
    furthestX,
    coverage,
    unreachableCrystalIds,
    reachedKeys: reached,
  };
}

/** Bonus-block contents must sit in real bonus tiles (sanity check used by tests). */
export function blockContentsValid(level: LevelData) {
  return Object.keys(level.blockContents).every((k) => {
    const key = Number(k);
    const ty = Math.floor(key / 100000);
    const tx = key - ty * 100000;
    return blockKey(tx, ty) === key && tileAt(level.grid, tx, ty) === T.BONUS;
  });
}

/**
 * Deterministic final pass shared by the server pipeline and the client re-check: removes the few required crystals
 * that no simulated route can reach (at most 10% of them, minimum allowance 2). Anything beyond that is left in place
 * so validation fails honestly. Returns how many were removed. Same input level → same result on server and client.
 */
export function finalizeLevel(level: LevelData): number {
  const reach = reachability(level);
  const ids = reach.unreachableCrystalIds;
  if (!ids.length || ids.length > Math.max(2, Math.floor(reach.crystalsRequired * 0.1))) return 0;
  const drop = new Set(ids);
  level.items = level.items.filter((i) => !drop.has(i.id));
  return ids.length;
}
