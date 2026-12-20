// Cosmic Run — the game simulation. Pure TypeScript (no Phaser, no Math.random, no Date): the Phaser scene feeds it
// input at a fixed 60 Hz and draws whatever state it finds. Tests drive it directly with scripted inputs.
//
// It MUTATES the state object (a 60 Hz action sim, like sandbox/reclaim/mission.ts). Renderers consume `state.events`
// (sounds, particles, shakes) each frame and then clear them.

import { nextRandom } from "@/engine/rng";
import { BOSS_PATTERNS, DEFAULT_BOSS, type BossPattern, type EnemyKind, type PowerupKind, type WorldId } from "./blueprint";
import { blockKey, type Arena, type ItemKind, type LevelData } from "./build";
import { DT, PHYS, T, TILE, makeBody, overlaps, stepBody, tileAt, type Body, type Grid, type MoveInput, type Surface } from "./physics";

export type GameMode = "campaign" | "academy" | "forge";

export const LIVES = 3;
export const HEARTS = 3;
export const POWERUP_SECONDS = 10;
export const PAR_SECONDS: Record<WorldId, number> = { academy: 120, lost: 150, frozen: 210, inferno: 290 };

export interface GameInput extends MoveInput {
  activatePressed: boolean;
}

export interface GameEvent {
  type:
    | "jump" | "land" | "crystal" | "bigCrystal" | "stomp" | "hurt" | "death" | "lifeLost" | "respawn" | "checkpoint"
    | "portal" | "powerup" | "powerupActivate" | "powerupEnd" | "shieldBreak" | "bump" | "break" | "heart" | "bossHit"
    | "bossPhase" | "bossDefeated" | "bossIntro" | "bossAttack" | "meteorImpact" | "icicleFall" | "icicleShatter"
    | "lavaStart" | "gate" | "tutorialStage" | "tutorialDone" | "secret" | "gameover" | "complete" | "enemyDefeat"
    | "slam" | "crumble";
  x?: number;
  y?: number;
  kind?: string;
  value?: number;
}

export interface Player extends Body {
  hearts: number;
  invuln: number;
  shield: boolean;
  held: PowerupKind | null;
  active: { kind: Exclude<PowerupKind, "shield">; t: number } | null;
  hurtT: number;
  landT: number;
  alive: boolean;
  victory: boolean;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: 1 | -1;
  minX: number;
  maxX: number;
  baseY: number;
  t: number;
  alive: boolean;
  deadT: number;
  onGround: boolean;
  spawnX: number;
  spawnY: number;
  summoned: boolean;
}

export interface MoverState {
  id: number;
  kind: "move" | "crumble" | "bridge";
  x: number;
  y: number;
  w: number;
  dx: number;
  dy: number;
  solid: boolean;
  /** crumble: 0 intact, 1 shaking, 2 gone; move: progress */
  state: number;
  timer: number;
  t: number;
}

export interface IcicleState {
  id: number;
  x: number;
  y: number;
  topY: number;
  state: "hang" | "shake" | "fall" | "gone";
  t: number;
  vy: number;
}

export interface Projectile {
  id: number;
  kind: "orb" | "shockwave" | "meteor" | "beam" | "hand";
  x: number;
  y: number; // centre
  vx: number;
  vy: number;
  w: number;
  h: number;
  warn: number; // telegraph seconds remaining (harmless while > 0)
  life: number;
  targetY: number;
}

export interface BossState {
  kind: "warden" | "titan";
  arena: Arena;
  active: boolean;
  defeated: boolean;
  hp: number;
  maxHp: number;
  phase: number; // titan 0..2
  hitsInPhase: number;
  state: "wait" | "intro" | "idle" | "windup" | "charge" | "telegraph" | "attack" | "descend" | "stunned" | "hurt" | "rise" | "dying" | "dead";
  t: number;
  x: number;
  y: number; // bottom
  vx: number;
  dir: 1 | -1;
  pattern: BossPattern | null;
  patternIdx: number;
  attacksBeforeExpose: number;
  phases: BossPattern[][];
  aggression: number;
  flash: number;
}

export interface Stats {
  jumps: number;
  pitFalls: number;
  enemyHits: number;
  hazardHits: number;
  stomps: number;
  deaths: number;
  powerupsUsed: number;
  secretsFound: number;
  deathsBySegment: Record<number, number>;
  bossHitsTaken: number;
}

export interface TutorialState {
  stage: number;
  crystalsAtStart: number;
  robotStomped: boolean;
  shieldActivated: boolean;
  checkpointTouched: boolean;
  respawnedAtCheckpoint: boolean;
  done: boolean;
}

export interface GameState {
  level: LevelData;
  mode: GameMode;
  grid: Grid; // mutable copy (breakable blocks, gates)
  t: number;
  tick: number;
  rng: number;
  nextId: number;
  player: Player;
  enemies: Enemy[];
  movers: MoverState[];
  icicles: IcicleState[];
  projectiles: Projectile[];
  collected: Set<number>;
  spawnedItems: { id: number; kind: ItemKind; x: number; y: number; vy: number; t: number }[];
  crystals: number;
  crystalsTotal: number;
  score: number;
  lives: number;
  checkpoint: number; // -1 = spawn
  activated: Set<number>;
  lava: { y: number; started: boolean }[];
  meteorTimers: number[];
  bosses: BossState[];
  status: "playing" | "dying" | "gameover" | "complete";
  statusT: number;
  exitLocked: boolean;
  secrets: Set<number>;
  stats: Stats;
  tutorial: TutorialState | null;
  events: GameEvent[];
  /** camera shake request, decays in the renderer */
  shake: number;
  result: { score: number; stars: number; time: number; crystals: number; crystalsTotal: number; deaths: number } | null;
}

// ---------------------------------------------------------------------------------------------------------------

function cloneGrid(g: Grid): Grid {
  return { w: g.w, h: g.h, tiles: new Uint8Array(g.tiles) };
}

export function createGame(level: LevelData, mode: GameMode, lives = LIVES): GameState {
  const player = makePlayer(level.spawn.x, level.spawn.y);
  const crystalsTotal = level.items.reduce((n, i) => n + (i.kind === "crystal" ? 1 : i.kind === "bigCrystal" ? 5 : 0), 0) +
    Object.values(level.blockContents).reduce((n, k) => n + (k === "bigCrystal" ? 5 : k === "crystal" ? 1 : 0), 0);
  const s: GameState = {
    level,
    mode,
    grid: cloneGrid(level.grid),
    t: 0,
    tick: 0,
    rng: (level.seed * 2654435761) | 0 || 1,
    nextId: 100000,
    player,
    enemies: level.enemies.map((e) => makeEnemy(e.id, e.kind, e.x, e.y, e.minX, e.maxX)),
    movers: level.movers.map((m) => ({ id: m.id, kind: m.kind, x: m.x0, y: m.y0, w: m.w, dx: 0, dy: 0, solid: true, state: 0, timer: 0, t: 0 })),
    icicles: level.icicles.map((ic) => ({ id: ic.id, x: ic.x, y: ic.y, topY: ic.y, state: "hang" as const, t: 0, vy: 0 })),
    projectiles: [],
    collected: new Set(),
    spawnedItems: [],
    crystals: 0,
    crystalsTotal,
    score: 0,
    lives: mode === "academy" ? 99 : lives,
    checkpoint: -1,
    activated: new Set(),
    lava: level.risingLava.map((l) => ({ y: l.startY, started: false })),
    meteorTimers: level.meteors.map((m) => m.every),
    bosses: level.arenas.map((a) => makeBoss(a)),
    status: "playing",
    statusT: 0,
    exitLocked: level.exitLocked,
    secrets: new Set(),
    stats: { jumps: 0, pitFalls: 0, enemyHits: 0, hazardHits: 0, stomps: 0, deaths: 0, powerupsUsed: 0, secretsFound: 0, deathsBySegment: {}, bossHitsTaken: 0 },
    tutorial: mode === "academy" ? { stage: 0, crystalsAtStart: 0, robotStomped: false, shieldActivated: false, checkpointTouched: false, respawnedAtCheckpoint: false, done: false } : null,
    events: [],
    shake: 0,
    result: null,
  };
  // tutorial gates start closed
  for (const gte of level.gates) for (let ty = gte.ty0; ty <= gte.ty1; ty++) setTile(s, gte.tx, ty, T.SOLID);
  return s;
}

function makePlayer(x: number, y: number): Player {
  return { ...makeBody(x, y), hearts: HEARTS, invuln: 0, shield: false, held: null, active: null, hurtT: 0, landT: 0, alive: true, victory: false };
}

function makeEnemy(id: number, kind: EnemyKind, x: number, y: number, minX: number, maxX: number, summoned = false): Enemy {
  return { id, kind, x, y, vx: 0, vy: 0, dir: -1, minX, maxX, baseY: y, t: (id * 0.37) % 2, alive: true, deadT: 0, onGround: true, spawnX: x, spawnY: y, summoned };
}

function makeBoss(a: Arena): BossState {
  const titan = a.kind === "titan";
  const cfg = a.boss ?? DEFAULT_BOSS;
  return {
    kind: a.kind,
    arena: a,
    active: false,
    defeated: false,
    hp: titan ? 6 : a.wardenHits ?? 3,
    maxHp: titan ? 6 : a.wardenHits ?? 3,
    phase: 0,
    hitsInPhase: 0,
    state: "wait",
    t: 0,
    x: titan ? (a.x0 + a.x1) / 2 : a.x1 - 3 * TILE,
    y: titan ? a.floorY - 7 * TILE : a.floorY,
    vx: 0,
    dir: -1,
    pattern: null,
    patternIdx: 0,
    attacksBeforeExpose: 2,
    phases: cfg.phases.map((p) => p.filter((x) => (BOSS_PATTERNS as readonly string[]).includes(x))),
    aggression: cfg.aggression,
    flash: 0,
  };
}

function setTile(s: GameState, tx: number, ty: number, k: number) {
  if (tx >= 0 && tx < s.grid.w && ty >= 0 && ty < s.grid.h) s.grid.tiles[ty * s.grid.w + tx] = k;
}

function rand(s: GameState) {
  const [v, n] = nextRandom(s.rng);
  s.rng = n;
  return v;
}

function emit(s: GameState, e: GameEvent) {
  s.events.push(e);
}

function segmentAt(s: GameState, x: number) {
  const tx = Math.floor(x / TILE);
  return s.level.spans.find((sp) => tx >= sp.x0 && tx <= sp.x1)?.index ?? -1;
}

// ---------------------------------------------------------------------------------------------------------------

export function stepGame(s: GameState, input: GameInput) {
  s.tick++;
  s.t += DT;
  const p = s.player;

  if (s.status === "complete" || s.status === "gameover") return;
  if (s.status === "dying") {
    s.statusT -= DT;
    p.vy = Math.min(p.vy + 900 * DT, 300);
    p.y += p.vy * DT;
    if (s.statusT <= 0) {
      if (s.lives <= 0) {
        s.status = "gameover";
        emit(s, { type: "gameover" });
      } else respawn(s);
    }
    return;
  }

  // ---- platforms
  updateMovers(s, p);
  const surfaces: Surface[] = s.movers.map((m) => ({ id: m.id, x: m.x, y: m.y, w: m.w, dx: m.dx, dy: m.dy, solid: m.solid }));

  // ---- player
  const boots = p.active?.kind === "boots";
  const jet = p.active?.kind === "jet";
  const r = stepBody(p, input, { grid: s.grid, surfaces, zones: s.level.zones, gravityScale: boots ? PHYS.lowGravity : 1, jumpScale: jet ? PHYS.jetBoost : 1 });
  if (r.jumped) {
    s.stats.jumps++;
    emit(s, { type: "jump", x: p.x, y: p.y, kind: jet ? "jet" : undefined });
  }
  if (r.landed) {
    p.landT = 0.12;
    emit(s, { type: "land", x: p.x, y: p.y });
  }
  if (r.bump) bumpTile(s, r.bump.tx, r.bump.ty);
  // crumble platforms start to go when stood on
  if (p.onGround && p.ridingId >= 0) {
    const m = s.movers.find((q) => q.id === p.ridingId);
    if (m && m.kind === "crumble" && m.state === 0) {
      m.state = 1;
      m.timer = 0.45;
      emit(s, { type: "crumble", x: m.x + m.w / 2, y: m.y });
    }
  }
  if (r.fellOut) {
    s.stats.pitFalls++;
    kill(s, "pit");
    return;
  }
  if (r.hazard) {
    const k = tileAt(s.grid, Math.floor(p.x / TILE), Math.floor((p.y - 2) / TILE));
    if (k === T.LAVA) {
      s.stats.hazardHits++;
      kill(s, "lava");
      return;
    }
    hurt(s, "hazard", p.x);
  }

  // ---- timers
  p.invuln = Math.max(0, p.invuln - DT);
  p.hurtT = Math.max(0, p.hurtT - DT);
  p.landT = Math.max(0, p.landT - DT);
  if (p.active) {
    p.active.t -= DT;
    if (p.active.t <= 0) {
      emit(s, { type: "powerupEnd", kind: p.active.kind });
      p.active = null;
    }
  }

  // ---- power-up activation
  if (input.activatePressed && p.held) {
    const kind = p.held;
    p.held = null;
    s.stats.powerupsUsed++;
    if (kind === "shield") p.shield = true;
    else p.active = { kind, t: POWERUP_SECONDS };
    emit(s, { type: "powerupActivate", kind, x: p.x, y: p.y });
    if (s.tutorial && kind === "shield") s.tutorial.shieldActivated = true;
  }

  updateEnemies(s, p);
  if (s.status !== "playing") return;
  updateItems(s, p);
  updateHazards(s, p);
  if (s.status !== "playing") return;
  for (const b of s.bosses) updateBoss(s, b, p);
  if (s.status !== "playing") return;
  updateProjectiles(s, p);
  if (s.status !== "playing") return;

  // ---- checkpoints
  s.level.checkpoints.forEach((c, i) => {
    if (Math.abs(p.x - c.x) < 12 && Math.abs(p.y - c.y) < 24 && s.checkpoint !== i) {
      if (!s.activated.has(i)) emit(s, { type: "checkpoint", x: c.x, y: c.y });
      s.activated.add(i);
      s.checkpoint = i;
      if (s.tutorial) s.tutorial.checkpointTouched = true;
    }
  });

  // ---- secrets
  s.level.secrets.forEach((r2, i) => {
    if (!s.secrets.has(i) && p.x > r2.x && p.x < r2.x + r2.w && p.y < r2.y + r2.h && p.y > r2.y) {
      s.secrets.add(i);
      s.stats.secretsFound++;
      emit(s, { type: "secret", x: p.x, y: p.y });
    }
  });

  // ---- tutorial
  if (s.tutorial) updateTutorial(s, s.tutorial, p);

  // ---- exit portal
  const ex = s.level.exit;
  if (!s.exitLocked && Math.abs(p.x - ex.x) < 12 && p.y > ex.y - 40 && p.y <= ex.y + 1) {
    if (!s.tutorial || s.tutorial.stage >= 7) complete(s);
  }
}

// ---------------------------------------------------------------------------------------------------------------

function updateMovers(s: GameState, p: Player) {
  s.level.movers.forEach((def, i) => {
    const m = s.movers[i];
    const px = m.x;
    const py = m.y;
    m.t += DT;
    if (def.kind === "move") {
      const dist = Math.hypot(def.x1 - def.x0, def.y1 - def.y0);
      const travel = dist / Math.max(1, def.speed);
      const cycle = 2 * (travel + def.dwell);
      const c = (m.t + def.offset) % cycle;
      let f: number;
      if (c < def.dwell) f = 0;
      else if (c < def.dwell + travel) f = (c - def.dwell) / travel;
      else if (c < 2 * def.dwell + travel) f = 1;
      else f = 1 - (c - 2 * def.dwell - travel) / travel;
      const e = f * f * (3 - 2 * f); // smooth ends
      m.x = def.x0 + (def.x1 - def.x0) * e;
      m.y = def.y0 + (def.y1 - def.y0) * e;
    } else if (def.kind === "bridge") {
      const c = (m.t + def.offset) % (def.on + def.off);
      m.solid = c < def.on;
      m.state = c > def.on - 0.5 && c < def.on ? 1 : 0; // flicker before switching off
    } else if (def.kind === "crumble") {
      if (m.state === 1) {
        m.timer -= DT;
        if (m.timer <= 0) {
          m.state = 2;
          m.solid = false;
          m.timer = 3.2;
          if (p.ridingId === m.id) {
            p.ridingId = -1;
            p.onGround = false;
          }
        }
      } else if (m.state === 2) {
        m.timer -= DT;
        if (m.timer <= 0) {
          m.state = 0;
          m.solid = true;
        }
      }
    }
    m.dx = m.x - px;
    m.dy = m.y - py;
  });
}

function bumpTile(s: GameState, tx: number, ty: number) {
  const k = tileAt(s.grid, tx, ty);
  if (k === T.BREAKABLE) {
    setTile(s, tx, ty, T.EMPTY);
    s.score += 10;
    emit(s, { type: "break", x: tx * TILE + 8, y: ty * TILE + 8, kind: s.level.world });
    s.shake = Math.max(s.shake, 2);
  } else if (k === T.BONUS) {
    setTile(s, tx, ty, T.USED);
    const content = s.level.blockContents[blockKey(tx, ty)] ?? "crystal";
    s.spawnedItems.push({ id: s.nextId++, kind: content, x: tx * TILE + 8, y: ty * TILE - 2, vy: -140, t: 0 });
    emit(s, { type: "bump", x: tx * TILE + 8, y: ty * TILE, kind: content });
  } else {
    emit(s, { type: "bump", x: tx * TILE + 8, y: ty * TILE });
  }
  // enemies standing on a bumped block are knocked out
  for (const e of s.enemies) {
    if (e.alive && Math.abs(e.x - (tx * TILE + 8)) < 12 && Math.abs(e.y - ty * TILE) < 3) defeatEnemy(s, e);
  }
}

function defeatEnemy(s: GameState, e: Enemy) {
  e.alive = false;
  e.deadT = 0;
  s.score += 50;
  emit(s, { type: "enemyDefeat", x: e.x, y: e.y, kind: e.kind });
}

const ENEMY_SPEC: Record<EnemyKind, { speed: number; w: number; h: number; flyer: boolean; stompable: boolean; harmless?: boolean }> = {
  blob: { speed: 26, w: 14, h: 11, flyer: false, stompable: true },
  hopper: { speed: 30, w: 12, h: 12, flyer: false, stompable: true },
  robot: { speed: 22, w: 13, h: 14, flyer: false, stompable: true, harmless: true },
  crawler: { speed: 34, w: 14, h: 11, flyer: false, stompable: true },
  iceBat: { speed: 34, w: 14, h: 10, flyer: true, stompable: true },
  magma: { speed: 40, w: 14, h: 12, flyer: false, stompable: true },
  spiker: { speed: 28, w: 14, h: 13, flyer: false, stompable: false },
  emberBat: { speed: 44, w: 14, h: 10, flyer: true, stompable: true },
};

export function enemySpec(kind: EnemyKind) {
  return ENEMY_SPEC[kind];
}

function updateEnemies(s: GameState, p: Player) {
  for (const e of s.enemies) {
    if (!e.alive) {
      e.deadT += DT;
      continue;
    }
    const spec = ENEMY_SPEC[e.kind];
    e.t += DT;
    if (spec.flyer) {
      e.x += e.dir * spec.speed * DT;
      if (e.x < e.minX) e.dir = 1;
      if (e.x > e.maxX) e.dir = -1;
      e.y = e.baseY + Math.sin(e.t * 2.2) * 10;
    } else if (e.kind === "hopper") {
      // hop every ~1.6 s toward the player when close, otherwise patrol hops
      if (e.onGround) {
        e.vx = 0;
        if (e.t > 1.6) {
          e.t = 0;
          const toward = Math.abs(p.x - e.x) < 7 * TILE ? Math.sign(p.x - e.x) || e.dir : e.dir;
          e.dir = toward > 0 ? 1 : -1;
          e.vx = e.dir * 55;
          e.vy = -260;
          e.onGround = false;
        }
      } else {
        e.vy = Math.min(e.vy + PHYS.gravity * 0.8 * DT, PHYS.maxFall);
        moveGroundEnemy(s, e, e.vx * DT);
        e.y += e.vy * DT;
        const ty = Math.floor(e.y / TILE);
        if (e.vy > 0 && solidOrOneway(s.grid, Math.floor(e.x / TILE), ty)) {
          e.y = ty * TILE;
          e.vy = 0;
          e.onGround = true;
        }
        if (e.x < e.minX) { e.x = e.minX; e.dir = 1; }
        if (e.x > e.maxX) { e.x = e.maxX; e.dir = -1; }
        if (e.y > s.grid.h * TILE + 32) e.alive = false;
      }
    } else {
      // ground walker: patrol, turn at range ends, walls and ledges
      const nx = e.x + e.dir * spec.speed * DT;
      const ahead = Math.floor((nx + e.dir * 7) / TILE);
      const footTy = Math.floor(e.y / TILE);
      const wall = isSolidAt(s.grid, ahead, footTy - 1);
      const ledge = !solidOrOneway(s.grid, ahead, footTy);
      if (nx < e.minX || nx > e.maxX || wall || ledge) e.dir = e.dir === 1 ? -1 : 1;
      else e.x = nx;
    }

    // ---- player contact
    if (!p.alive || s.status !== "playing") continue;
    const top = spec.flyer ? e.y - spec.h / 2 : e.y - spec.h;
    const cy = spec.flyer ? e.y + spec.h / 2 : e.y;
    if (!overlaps(p, e.x, cy, spec.w, spec.h)) continue;
    const stomp = p.vy > 40 && p.y - p.vy * DT <= top + 6;
    if (stomp && spec.stompable) {
      defeatEnemy(s, e);
      s.stats.stomps++;
      p.vy = -(p.jumping || true ? PHYS.stompBounce : PHYS.stompBounce);
      p.jumping = false;
      emit(s, { type: "stomp", x: e.x, y: top, kind: e.kind });
      if (e.kind === "robot" && s.tutorial) s.tutorial.robotStomped = true;
    } else if (spec.harmless) {
      // the training robot only bumps you back
      p.vx = (p.x < e.x ? -1 : 1) * PHYS.knockbackX;
      p.vy = Math.min(p.vy, -120);
    } else {
      s.stats.enemyHits++;
      hurt(s, "enemy", e.x);
    }
  }
}

function isSolidAt(g: Grid, tx: number, ty: number) {
  const k = tileAt(g, tx, ty);
  return k === T.SOLID || k === T.ICE || k === T.BREAKABLE || k === T.BONUS || k === T.USED;
}
function solidOrOneway(g: Grid, tx: number, ty: number) {
  return isSolidAt(g, tx, ty) || tileAt(g, tx, ty) === T.ONEWAY;
}
function moveGroundEnemy(s: GameState, e: Enemy, dx: number) {
  const nx = e.x + dx;
  if (!isSolidAt(s.grid, Math.floor((nx + Math.sign(dx) * 6) / TILE), Math.floor((e.y - 4) / TILE))) e.x = nx;
}

function updateItems(s: GameState, p: Player) {
  const magnet = p.active?.kind === "magnet";
  const pcx = p.x;
  const pcy = p.y - PHYS.bodyH / 2;
  for (const it of s.level.items) {
    if (s.collected.has(it.id)) continue;
    let dx = it.x - pcx;
    let dy = it.y - pcy;
    if (magnet && (it.kind === "crystal" || it.kind === "bigCrystal") && dx * dx + dy * dy < 80 * 80) {
      // pulled visually by the renderer; collection radius grows
      dx *= 0.4;
      dy *= 0.4;
    }
    if (Math.abs(dx) < 11 && Math.abs(dy) < 15) collect(s, it.id, it.kind, it.x, it.y);
  }
  for (const it of s.spawnedItems) {
    if (s.collected.has(it.id)) continue;
    it.t += DT;
    if (it.t < 0.35) {
      it.y += it.vy * DT;
      it.vy += 500 * DT;
    }
    if (Math.abs(it.x - pcx) < 11 && Math.abs(it.y - pcy) < 15 && it.t > 0.15) collect(s, it.id, it.kind, it.x, it.y);
  }
}

function collect(s: GameState, id: number, kind: ItemKind, x: number, y: number) {
  s.collected.add(id);
  const p = s.player;
  if (kind === "crystal") {
    s.crystals += 1;
    s.score += 10;
    emit(s, { type: "crystal", x, y });
  } else if (kind === "bigCrystal") {
    s.crystals += 5;
    s.score += 100;
    emit(s, { type: "bigCrystal", x, y });
  } else if (kind === "heart") {
    if (p.hearts < HEARTS) p.hearts++;
    else s.score += 100;
    emit(s, { type: "heart", x, y });
  } else {
    p.held = kind;
    emit(s, { type: "powerup", x, y, kind });
  }
}

function updateHazards(s: GameState, p: Player) {
  // flame jets
  for (const f of s.level.flames) {
    const c = (s.t + f.offset) % (f.on + f.off);
    const burning = c < f.on;
    if (burning && Math.abs(p.x - f.x) < 9 && p.y > f.y - 34 && p.y - PHYS.bodyH < f.y) hurt(s, "hazard", f.x);
  }
  // icicles: shake when Astro walks underneath, then fall
  for (const ic of s.icicles) {
    ic.t += DT;
    if (ic.state === "hang") {
      if (Math.abs(p.x - ic.x) < 22 && p.y > ic.y) {
        ic.state = "shake";
        ic.t = 0;
      }
    } else if (ic.state === "shake") {
      if (ic.t > 0.5) {
        ic.state = "fall";
        ic.t = 0;
        ic.vy = 0;
        emit(s, { type: "icicleFall", x: ic.x, y: ic.y });
      }
    } else if (ic.state === "fall") {
      ic.vy = Math.min(ic.vy + 900 * DT, 380);
      ic.y += ic.vy * DT;
      if (Math.abs(p.x - ic.x) < 8 && ic.y + 16 > p.y - PHYS.bodyH && ic.y < p.y) hurt(s, "hazard", ic.x);
      if (isSolidAt(s.grid, Math.floor(ic.x / TILE), Math.floor((ic.y + 16) / TILE))) {
        ic.state = "gone";
        ic.t = 0;
        emit(s, { type: "icicleShatter", x: ic.x, y: ic.y + 16 });
      }
    } else if (ic.state === "gone" && ic.t > 4) {
      ic.state = "hang";
      ic.y = ic.topY;
      ic.t = 0;
    }
  }
  // meteor showers: telegraphed impacts near Astro while inside the field
  s.level.meteors.forEach((m, i) => {
    if (p.x < m.x0 || p.x > m.x1) return;
    s.meteorTimers[i] -= DT;
    if (s.meteorTimers[i] <= 0) {
      s.meteorTimers[i] = m.every;
      const x = Math.max(m.x0 + 8, Math.min(m.x1 - 8, p.x + (rand(s) - 0.3) * 5 * TILE));
      spawnMeteor(s, x, m.groundY, 1.0);
    }
  });
  // rising lava
  s.level.risingLava.forEach((l, i) => {
    const st = s.lava[i];
    if (!st.started && p.x > l.triggerX && p.x < l.x1 + 4 * TILE) {
      st.started = true;
      emit(s, { type: "lavaStart", x: p.x, y: l.startY });
    }
    if (st.started) st.y = Math.max(l.endY, st.y - l.speed * DT);
    if (st.started && p.x > l.x0 && p.x < l.x1 && p.y > st.y + 4) {
      s.stats.hazardHits++;
      kill(s, "lava");
    }
  });
}

function spawnMeteor(s: GameState, x: number, groundY: number, warn: number) {
  s.projectiles.push({ id: s.nextId++, kind: "meteor", x, y: groundY - 220, vx: 0, vy: 300, w: 12, h: 12, warn, life: 4, targetY: groundY });
}

function updateProjectiles(s: GameState, p: Player) {
  for (const q of s.projectiles) {
    if (q.warn > 0) {
      q.warn -= DT;
      continue;
    }
    q.life -= DT;
    q.x += q.vx * DT;
    q.y += q.vy * DT;
    if (q.kind === "meteor" && q.y >= q.targetY - 6) {
      q.life = 0;
      emit(s, { type: "meteorImpact", x: q.x, y: q.targetY });
      s.shake = Math.max(s.shake, 3);
      if (Math.abs(p.x - q.x) < 16 && p.y > q.targetY - 18) hurt(s, "hazard", q.x);
      continue;
    }
    if (q.kind === "hand" && q.y >= q.targetY - q.h / 2) {
      q.y = q.targetY - q.h / 2;
      q.vy = 0;
    }
    if (overlaps(p, q.x, q.y + q.h / 2, q.w, q.h)) {
      hurt(s, "boss", q.x);
      if (q.kind === "orb") q.life = 0;
    }
  }
  s.projectiles = s.projectiles.filter((q) => q.life > 0);
}

// ---------------------------------------------------------------------------------------------------------------

function hurt(s: GameState, source: "enemy" | "hazard" | "boss", fromX: number) {
  const p = s.player;
  if (p.invuln > 0 || !p.alive || s.status !== "playing") return;
  if (source === "hazard") s.stats.hazardHits++;
  if (source === "boss") s.stats.bossHitsTaken++;
  p.vx = (p.x < fromX ? -1 : 1) * PHYS.knockbackX;
  p.vy = -PHYS.knockbackY;
  p.onGround = false;
  p.ridingId = -1;
  p.invuln = PHYS.damageInvuln;
  p.hurtT = 0.4;
  s.shake = Math.max(s.shake, 3);
  if (p.shield) {
    p.shield = false;
    emit(s, { type: "shieldBreak", x: p.x, y: p.y });
    return;
  }
  p.hearts -= 1;
  emit(s, { type: "hurt", x: p.x, y: p.y });
  if (p.hearts <= 0) kill(s, source);
}

function kill(s: GameState, cause: string) {
  const p = s.player;
  if (!p.alive) return;
  p.alive = false;
  p.vy = -260;
  p.vx = 0;
  s.status = "dying";
  s.statusT = 1.3;
  s.stats.deaths++;
  const seg = segmentAt(s, p.x);
  s.stats.deathsBySegment[seg] = (s.stats.deathsBySegment[seg] ?? 0) + 1;
  if (s.mode !== "academy") s.lives -= 1;
  emit(s, { type: "death", x: p.x, y: p.y, kind: cause });
  if (s.mode !== "academy") emit(s, { type: "lifeLost", value: s.lives });
}

function respawn(s: GameState) {
  const cp = s.checkpoint >= 0 ? s.level.checkpoints[s.checkpoint] : s.level.spawn;
  const keep = { held: s.player.held };
  s.player = makePlayer(cp.x, cp.y);
  s.player.held = keep.held;
  s.player.invuln = 2;
  s.status = "playing";
  s.projectiles = [];
  // reset rising lava sections ahead of the respawn point
  s.level.risingLava.forEach((l, i) => {
    if (cp.x < l.x1) s.lava[i] = { y: l.startY, started: false };
  });
  // bosses reset to waiting (fight restarts from its current phase)
  for (const b of s.bosses) {
    if (b.active && !b.defeated) {
      b.active = false;
      b.state = "wait";
      b.t = 0;
      if (b.kind === "warden") {
        b.x = b.arena.x1 - 3 * TILE;
        b.vx = 0;
      }
      openArena(s, b);
      s.enemies = s.enemies.filter((e) => !e.summoned);
    }
  }
  if (s.tutorial && s.tutorial.checkpointTouched && s.checkpoint >= 0) s.tutorial.respawnedAtCheckpoint = true;
  emit(s, { type: "respawn", x: cp.x, y: cp.y });
}

function complete(s: GameState) {
  const p = s.player;
  s.status = "complete";
  p.victory = true;
  p.vx = 0;
  const time = s.t;
  const par = PAR_SECONDS[s.level.world];
  const timeBonus = Math.max(0, Math.round((par - time) * 5));
  const noDeath = s.stats.deaths === 0 ? 500 : 0;
  s.score += timeBonus + noDeath + 200;
  let stars = 1;
  if (s.crystalsTotal > 0 && s.crystals / s.crystalsTotal >= 0.7) stars++;
  if (time <= par && s.stats.deaths <= 1) stars++;
  s.result = { score: s.score, stars, time, crystals: s.crystals, crystalsTotal: s.crystalsTotal, deaths: s.stats.deaths };
  emit(s, { type: "portal", x: s.level.exit.x, y: s.level.exit.y });
  emit(s, { type: "complete", value: stars });
}

// ---------------------------------------------------------------------------------------------------------------
// Bosses. Every attack is telegraphed; every phase has a window where the weak point is exposed and stompable.

function closeArena(s: GameState, b: BossState) {
  const fy = Math.floor(b.arena.floorY / TILE);
  const lx = Math.floor(b.arena.x0 / TILE) - 1;
  const rx = Math.floor(b.arena.x1 / TILE);
  for (let ty = 0; ty < fy; ty++) {
    setTile(s, lx, ty, T.SOLID);
    setTile(s, rx, ty, T.SOLID);
  }
  emit(s, { type: "gate", x: b.arena.x0, y: b.arena.floorY });
}
function openArena(s: GameState, b: BossState) {
  const fy = Math.floor(b.arena.floorY / TILE);
  const lx = Math.floor(b.arena.x0 / TILE) - 1;
  const rx = Math.floor(b.arena.x1 / TILE);
  for (let ty = 0; ty < fy; ty++) {
    if (tileAt(s.level.grid, lx, ty) === T.EMPTY) setTile(s, lx, ty, T.EMPTY);
    if (tileAt(s.level.grid, rx, ty) === T.EMPTY) setTile(s, rx, ty, T.EMPTY);
  }
}

const TELEGRAPH = [0, 1.0, 0.8, 0.65];

function updateBoss(s: GameState, b: BossState, p: Player) {
  if (b.defeated && b.state === "dead") return;
  b.t += DT;
  b.flash = Math.max(0, b.flash - DT);
  const a = b.arena;

  if (b.state === "wait") {
    if (p.alive && p.x > a.x0 + 3 * TILE && p.x < a.x1 && Math.abs(p.y - a.floorY) < 6 * TILE) {
      b.active = true;
      b.state = "intro";
      b.t = 0;
      closeArena(s, b);
      emit(s, { type: "bossIntro", kind: b.kind });
    }
    return;
  }

  if (b.kind === "warden") updateWarden(s, b, p);
  else updateTitan(s, b, p);
}

function bossDefeated(s: GameState, b: BossState) {
  b.state = "dying";
  b.t = 0;
  s.score += b.kind === "titan" ? 2000 : 800;
  emit(s, { type: "bossDefeated", kind: b.kind, x: b.x, y: b.y });
  s.shake = Math.max(s.shake, 6);
}

function updateWarden(s: GameState, b: BossState, p: Player) {
  const a = b.arena;
  const W = 26;
  const H = 26;
  switch (b.state) {
    case "intro":
      if (b.t > 1.4) { b.state = "idle"; b.t = 0; }
      break;
    case "idle":
      b.dir = p.x < b.x ? -1 : 1;
      if (b.t > 1.1) { b.state = "windup"; b.t = 0; emit(s, { type: "bossAttack", kind: "charge" }); }
      break;
    case "windup":
      if (b.t > 0.75) { b.state = "charge"; b.t = 0; b.vx = b.dir * 150; }
      break;
    case "charge":
      b.x += b.vx * DT;
      if (b.x < a.x0 + 14 || b.x > a.x1 - 14) {
        b.x = Math.max(a.x0 + 14, Math.min(a.x1 - 14, b.x));
        b.vx = 0;
        b.state = "stunned";
        b.t = 0;
        s.shake = Math.max(s.shake, 4);
        emit(s, { type: "slam", x: b.x, y: a.floorY });
      }
      break;
    case "stunned":
      if (b.t > 2.0) { b.state = "idle"; b.t = 0; }
      break;
    case "hurt":
      if (b.t > 1.0) {
        b.state = "idle";
        b.t = 0;
      }
      break;
    case "dying":
      if (b.t > 1.6) {
        b.state = "dead";
        b.defeated = true;
        openArena(s, b);
        s.spawnedItems.push({ id: s.nextId++, kind: "bigCrystal", x: b.x, y: a.floorY - 20, vy: -160, t: 0 });
        s.spawnedItems.push({ id: s.nextId++, kind: "heart", x: b.x + 14, y: a.floorY - 20, vy: -180, t: 0 });
      }
      return;
  }
  if (!p.alive || s.status !== "playing") return;
  if (overlaps(p, b.x, b.y, W, H)) {
    const stomp = p.vy > 40 && p.y - p.vy * DT <= b.y - H + 8;
    if (stomp && b.state !== "charge" && b.state !== "hurt") {
      b.hp--;
      b.flash = 0.6;
      p.vy = -PHYS.stompBounceHeld;
      emit(s, { type: "bossHit", x: b.x, y: b.y - H, kind: "warden" });
      s.score += 250;
      if (b.hp <= 0) bossDefeated(s, b);
      else { b.state = "hurt"; b.t = 0; }
    } else if (b.state !== "hurt") {
      hurt(s, "boss", b.x);
    }
  }
}

function titanTop(b: BossState) {
  return b.y - 46;
}

function updateTitan(s: GameState, b: BossState, p: Player) {
  const a = b.arena;
  const mid = (a.x0 + a.x1) / 2;
  const hoverY = a.floorY - 7 * TILE;
  const lowY = a.floorY - 4; // when stunned the Titan slumps to the floor: core in reach
  const tele = TELEGRAPH[b.aggression] ?? 0.8;
  switch (b.state) {
    case "intro":
      b.y = hoverY + Math.sin(b.t * 2) * 3;
      if (b.t > 2.2) { b.state = "idle"; b.t = 0; b.attacksBeforeExpose = 2; }
      break;
    case "idle": {
      b.x += (Math.sin(s.t * 0.7) * 30 + mid - b.x) * DT;
      b.y = hoverY + Math.sin(s.t * 2) * 4;
      if (b.t > 0.9) {
        const list = b.phases[b.phase] ?? ["slam"];
        b.pattern = list[b.patternIdx % list.length];
        b.patternIdx++;
        b.state = "telegraph";
        b.t = 0;
        emit(s, { type: "bossAttack", kind: b.pattern });
      }
      break;
    }
    case "telegraph":
      if (b.t > tele) {
        b.state = "attack";
        b.t = 0;
        launchPattern(s, b, p);
      }
      break;
    case "attack":
      if (b.t > 1.6 + (b.pattern === "sweep" ? 1.2 : 0)) {
        b.attacksBeforeExpose--;
        b.state = b.attacksBeforeExpose <= 0 ? "descend" : "idle";
        b.t = 0;
      }
      break;
    case "descend":
      b.y += (lowY - b.y) * Math.min(1, DT * 5);
      if (b.t > 0.8) { b.state = "stunned"; b.t = 0; b.y = lowY; s.shake = Math.max(s.shake, 4); emit(s, { type: "slam", x: b.x, y: a.floorY }); }
      break;
    case "stunned":
      if (b.t > 2.6 - (b.aggression - 1) * 0.2) { b.state = "rise"; b.t = 0; }
      break;
    case "hurt":
      if (b.t > 1.0) { b.state = "rise"; b.t = 0; }
      break;
    case "rise":
      b.y += (hoverY - b.y) * Math.min(1, DT * 3);
      if (b.t > 1.0) { b.state = "idle"; b.t = 0; b.attacksBeforeExpose = 2 + (b.phase === 2 ? 1 : 0); }
      break;
    case "dying":
      b.y += 10 * DT;
      if (b.t > 2.6) {
        b.state = "dead";
        b.defeated = true;
        s.exitLocked = false;
        openArena(s, b);
        s.enemies = s.enemies.filter((e) => !e.summoned);
        s.projectiles = [];
        s.spawnedItems.push({ id: s.nextId++, kind: "bigCrystal", x: b.x, y: a.floorY - 24, vy: -160, t: 0 });
      }
      return;
  }
  if (!p.alive || s.status !== "playing") return;
  // body: 44 wide, 46 tall above b.y
  if (overlaps(p, b.x, b.y, 40, 44)) {
    const stomp = p.vy > 40 && p.y - p.vy * DT <= titanTop(b) + 10;
    if (stomp && b.state === "stunned") {
      b.hp--;
      b.hitsInPhase++;
      b.flash = 0.8;
      p.vy = -PHYS.stompBounceHeld;
      s.score += 250;
      emit(s, { type: "bossHit", x: b.x, y: titanTop(b), kind: "titan" });
      if (b.hp <= 0) bossDefeated(s, b);
      else {
        b.state = "hurt";
        b.t = 0;
        if (b.hitsInPhase >= 2) {
          b.phase = Math.min(2, b.phase + 1);
          b.hitsInPhase = 0;
          b.patternIdx = 0;
          emit(s, { type: "bossPhase", value: b.phase });
          s.projectiles = [];
        }
      }
    } else if (b.state !== "stunned" && b.state !== "hurt") {
      hurt(s, "boss", b.x);
    } else if (b.state === "stunned" && p.vy <= 40) {
      // walking into the slumped Titan just pushes you back
      p.vx = (p.x < b.x ? -1 : 1) * PHYS.knockbackX;
    }
  }
}

function launchPattern(s: GameState, b: BossState, p: Player) {
  const a = b.arena;
  const agg = b.aggression;
  const fy = a.floorY;
  switch (b.pattern) {
    case "slam": {
      const x = Math.max(a.x0 + 16, Math.min(a.x1 - 16, p.x));
      s.projectiles.push({ id: s.nextId++, kind: "hand", x, y: fy - 140, vx: 0, vy: 420, w: 22, h: 22, warn: 0.55, life: 1.6, targetY: fy });
      emit(s, { type: "slam", x, y: fy });
      break;
    }
    case "shockwave": {
      const sp = 100 + agg * 15;
      s.projectiles.push({ id: s.nextId++, kind: "shockwave", x: a.x0 + 12, y: fy - 6, vx: sp, vy: 0, w: 14, h: 10, warn: 0.35, life: (a.x1 - a.x0) / sp, targetY: fy });
      s.projectiles.push({ id: s.nextId++, kind: "shockwave", x: a.x1 - 12, y: fy - 6, vx: -sp, vy: 0, w: 14, h: 10, warn: 0.35, life: (a.x1 - a.x0) / sp, targetY: fy });
      s.shake = Math.max(s.shake, 3);
      break;
    }
    case "orbs": {
      const n = 2 + agg;
      for (let i = 0; i < n; i++) {
        const tx = p.x + (i - (n - 1) / 2) * 28;
        const ty = p.y - 10;
        const dx = tx - b.x;
        const dy = ty - (b.y - 24);
        const d = Math.max(1, Math.hypot(dx, dy));
        const sp = 60 + agg * 10;
        s.projectiles.push({ id: s.nextId++, kind: "orb", x: b.x, y: b.y - 24, vx: (dx / d) * sp, vy: (dy / d) * sp, w: 10, h: 10, warn: 0.15 * i, life: 4.5, targetY: 0 });
      }
      break;
    }
    case "sweep": {
      const fromLeft = p.x > (a.x0 + a.x1) / 2;
      const sp = 120 + agg * 20;
      s.projectiles.push({ id: s.nextId++, kind: "beam", x: fromLeft ? a.x0 + 4 : a.x1 - 4, y: fy - 9, vx: fromLeft ? sp : -sp, vy: 0, w: 10, h: 8, warn: 0.6, life: (a.x1 - a.x0) / sp + 0.2, targetY: fy });
      break;
    }
    case "meteors": {
      const n = 3 + agg;
      for (let i = 0; i < n; i++) {
        const x = a.x0 + 16 + rand(s) * (a.x1 - a.x0 - 32);
        spawnMeteor(s, x, fy, 0.9 + i * 0.25);
      }
      break;
    }
    case "summon": {
      const alive = s.enemies.filter((e) => e.summoned && e.alive).length;
      for (let i = alive; i < 2; i++) {
        const x = i === 0 ? a.x0 + 3 * TILE : a.x1 - 3 * TILE;
        s.enemies.push(makeEnemy(s.nextId++, "emberBat", x, fy - 4 * TILE, a.x0 + TILE, a.x1 - TILE, true));
      }
      break;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------

export const TUTORIAL_STAGES = [
  { title: "Walk", hint: "Walk to the glowing marker →", keys: "A / D  or  ← →" },
  { title: "Jump", hint: "Jump over the gap!", keys: "Space / W / ↑" },
  { title: "Crystals", hint: "Collect 5 energy crystals", keys: "Touch them" },
  { title: "Stomp", hint: "Jump on the training robot", keys: "Land on its head" },
  { title: "Ride", hint: "Ride the moving platform across", keys: "Wait, hop on" },
  { title: "Shield", hint: "Grab the shield, then activate it", keys: "E" },
  { title: "Checkpoint", hint: "Touch the beacon, then hop into the training pit", keys: "Beacon → pit" },
  { title: "Portal", hint: "Step into the practice portal", keys: "→" },
] as const;

function updateTutorial(s: GameState, t: TutorialState, p: Player) {
  const marker = (st: number) => s.level.markers.find((m) => m.stage === st);
  const advance = () => {
    // open the force-field for the stage just finished
    for (const g of s.level.gates) {
      if (g.stage === t.stage) for (let ty = g.ty0; ty <= g.ty1; ty++) setTile(s, g.tx, ty, T.EMPTY);
    }
    emit(s, { type: "tutorialStage", value: t.stage + 1 });
    t.stage++;
    if (t.stage === 2) t.crystalsAtStart = s.crystals;
  };
  switch (t.stage) {
    case 0:
    case 1:
    case 4: {
      const m = marker(t.stage);
      // reaching OR running past the marker counts (a sprinting player overshoots it and stops at the force-field)
      if (m && p.onGround && p.x > m.x - 14 && Math.abs(p.y - m.y) < 20) advance();
      break;
    }
    case 2:
      if (s.crystals - t.crystalsAtStart >= 5) advance();
      break;
    case 3:
      if (t.robotStomped) advance();
      break;
    case 5:
      if (t.shieldActivated) advance();
      break;
    case 6:
      if (t.respawnedAtCheckpoint) advance();
      break;
    case 7:
      if (!t.done && s.status === "playing" && Math.abs(p.x - s.level.exit.x) < 12 && p.y > s.level.exit.y - 40) {
        t.done = true;
        emit(s, { type: "tutorialDone" });
      }
      break;
  }
}

/** Compact performance summary for adaptive difficulty (no personal data). */
export function performanceSummary(s: GameState) {
  return {
    world: s.level.world,
    completed: s.status === "complete",
    time: Math.round(s.t),
    deaths: s.stats.deaths,
    pitFalls: s.stats.pitFalls,
    enemyHits: s.stats.enemyHits,
    hazardHits: s.stats.hazardHits,
    stomps: s.stats.stomps,
    secretsFound: s.stats.secretsFound,
    secretsTotal: s.level.secrets.length,
    crystalRatio: s.crystalsTotal ? Math.round((s.crystals / s.crystalsTotal) * 100) / 100 : 0,
    powerupsUsed: s.stats.powerupsUsed,
    deathsBySegment: Object.fromEntries(
      Object.entries(s.stats.deathsBySegment).map(([k, v]) => [s.level.spans.find((sp) => sp.index === Number(k))?.type ?? k, v]),
    ),
  };
}
export type PerformanceSummary = ReturnType<typeof performanceSummary>;
