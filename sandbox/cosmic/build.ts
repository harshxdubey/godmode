// Cosmic Run — deterministic level builder. Blueprint (segments + knobs) -> LevelData (tiles + entities).
// Pure: no Phaser, no Math.random (seeded mulberry32 from engine/rng). Same blueprint + seed => identical level.

import { nextRandom } from "@/engine/rng";
import {
  BOSS_PATTERNS,
  DEFAULT_BOSS,
  SEGMENT_DEFAULTS,
  WORLD_ENEMIES,
  type Blueprint,
  type BossConfig,
  type EnemyKind,
  type PowerupKind,
  type Segment,
  type SegmentType,
  type WorldId,
} from "./blueprint";
import { PHYS, T, TILE, type Grid } from "./physics";

export const LEVEL_H = 20;
export const BASE_GROUND = 14;
const MIN_GY = 7;
const MAX_GY = 16;

export type ItemKind = "crystal" | "bigCrystal" | "heart" | PowerupKind;

export interface Item {
  id: number;
  kind: ItemKind;
  x: number; // centre px
  y: number; // centre px
  secret: boolean;
}

export interface EnemySpawn {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number; // feet px (flyers: centre)
  minX: number;
  maxX: number;
}

export interface Mover {
  id: number;
  kind: "move" | "crumble" | "bridge";
  w: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** px per second (move) */
  speed: number;
  /** pause at each end, seconds */
  dwell: number;
  /** bridges: seconds on / off and phase offset */
  on: number;
  off: number;
  offset: number;
}

export interface Flame {
  id: number;
  x: number; // centre px
  y: number; // base px (ground level)
  on: number;
  off: number;
  offset: number;
}

export interface Icicle {
  id: number;
  x: number;
  y: number; // top px
}

export interface MeteorField {
  x0: number;
  x1: number;
  every: number;
  groundY: number;
}

export interface RisingLava {
  x0: number;
  x1: number;
  triggerX: number;
  startY: number;
  endY: number;
  speed: number;
}

export interface Arena {
  kind: "warden" | "titan";
  x0: number;
  x1: number;
  floorY: number;
  boss?: BossConfig;
  wardenHits?: number;
}

export interface Zone {
  x: number;
  y: number;
  w: number;
  h: number;
  gravity: number;
  kind: "lowgrav" | "updraft";
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Decor {
  x: number;
  y: number;
  frame: number;
}

export interface SegmentSpan {
  index: number;
  type: SegmentType | "start" | "exit";
  x0: number;
  x1: number;
}

export interface TutorialMarker {
  stage: number;
  x: number;
  y: number;
}

export interface LevelData {
  world: WorldId;
  name: string;
  seed: number;
  difficulty: number;
  grid: Grid;
  spawn: { x: number; y: number };
  exit: { x: number; y: number };
  exitLocked: boolean;
  checkpoints: { id: number; x: number; y: number }[];
  items: Item[];
  /** contents of bonus blocks, keyed by tile index ty*w+tx */
  blockContents: Record<number, ItemKind>;
  enemies: EnemySpawn[];
  movers: Mover[];
  flames: Flame[];
  icicles: Icicle[];
  meteors: MeteorField[];
  risingLava: RisingLava[];
  zones: Zone[];
  arenas: Arena[];
  secrets: Rect[];
  decor: Decor[];
  waterfalls: { x: number; y0: number; y1: number }[];
  signs: { x: number; y: number; text: string }[];
  spans: SegmentSpan[];
  markers: TutorialMarker[];
  /** tutorial force-field walls: tiles that open when the stage index is reached */
  gates: { stage: number; tx: number; ty0: number; ty1: number }[];
}

// ---------------------------------------------------------------------------------------------------------------

class Builder {
  w = 0;
  cols: Uint8Array[] = [];
  gy = BASE_GROUND;
  rng: number;
  nextId = 1;
  data: Omit<LevelData, "grid" | "world" | "name" | "seed" | "difficulty">;
  world: WorldId;

  constructor(world: WorldId, seed: number) {
    this.world = world;
    this.rng = seed | 0 || 1;
    this.data = {
      spawn: { x: 0, y: 0 },
      exit: { x: 0, y: 0 },
      exitLocked: false,
      checkpoints: [],
      items: [],
      blockContents: {},
      enemies: [],
      movers: [],
      flames: [],
      icicles: [],
      meteors: [],
      risingLava: [],
      zones: [],
      arenas: [],
      secrets: [],
      decor: [],
      waterfalls: [],
      signs: [],
      spans: [],
      markers: [],
      gates: [],
    };
  }

  rand() {
    const [v, s] = nextRandom(this.rng);
    this.rng = s;
    return v;
  }
  randInt(a: number, b: number) {
    return a + Math.floor(this.rand() * (b - a + 1));
  }
  id() {
    return this.nextId++;
  }

  /** append one column; `ground` = top row of solid ground or -1 for a pit */
  col(ground: number, kind: number = T.SOLID) {
    const c = new Uint8Array(LEVEL_H);
    if (ground >= 0) for (let y = ground; y < LEVEL_H; y++) c[y] = kind === T.ICE && y > ground ? T.SOLID : kind;
    this.cols.push(c);
    this.w++;
    return this.w - 1;
  }
  flat(n: number, kind: number = T.SOLID) {
    const x0 = this.w;
    for (let i = 0; i < n; i++) this.col(this.gy, kind);
    return x0;
  }
  pit(n: number) {
    const x0 = this.w;
    for (let i = 0; i < n; i++) this.col(-1);
    return x0;
  }
  set(tx: number, ty: number, k: number) {
    if (tx >= 0 && tx < this.w && ty >= 0 && ty < LEVEL_H) this.cols[tx][ty] = k;
  }
  get(tx: number, ty: number) {
    if (tx < 0 || tx >= this.w || ty < 0 || ty >= LEVEL_H) return T.EMPTY;
    return this.cols[tx][ty];
  }

  px(tx: number) {
    return tx * TILE + TILE / 2;
  }
  feet(ty: number) {
    return ty * TILE;
  }

  item(kind: ItemKind, x: number, y: number, secret = false) {
    this.data.items.push({ id: this.id(), kind, x, y, secret });
  }
  /** crystals in a gentle arc between two tile columns, `lift` tiles above row `row` */
  arc(tx0: number, tx1: number, row: number, count: number, lift = 2.5) {
    if (count <= 0) return;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const x = (tx0 + (tx1 - tx0) * t) * TILE + TILE / 2;
      const y = row * TILE - TILE * (lift + Math.sin(t * Math.PI) * 1.5);
      this.item("crystal", x, y);
    }
  }
  /** crystals in a row floating above ground */
  row(tx0: number, count: number, row: number, step = 1) {
    for (let i = 0; i < count; i++) this.item("crystal", this.px(tx0 + i * step), row * TILE - 10);
  }
  enemy(kind: EnemyKind, tx: number, ty: number, minTx: number, maxTx: number, flyer = false) {
    this.data.enemies.push({
      id: this.id(),
      kind,
      x: this.px(tx),
      y: flyer ? ty * TILE + TILE / 2 : this.feet(ty),
      minX: minTx * TILE + 4,
      maxX: (maxTx + 1) * TILE - 4,
    });
  }
  walkerKind(seg: Segment): EnemyKind {
    const pool: EnemyKind[] = WORLD_ENEMIES[this.world].filter((k) => k !== "iceBat" && k !== "emberBat");
    if (seg.enemyKind && pool.includes(seg.enemyKind)) return seg.enemyKind;
    return pool[Math.floor(this.rand() * pool.length)] ?? "blob";
  }
  flyerKind(seg: Segment): EnemyKind {
    if (seg.enemyKind === "iceBat" || seg.enemyKind === "emberBat") return seg.enemyKind;
    if (this.world === "inferno") return "emberBat";
    if (this.world === "frozen") return "iceBat";
    return "hopper"; // the Lost Planet has no flyers: hoppers jump instead
  }
  decorate(tx0: number, tx1: number, density = 0.25) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (this.rand() > density) continue;
      // only on solid ground with open air above
      let top = -1;
      for (let y = 0; y < LEVEL_H; y++) {
        const k = this.get(tx, y);
        if (k === T.SOLID || k === T.ICE) {
          top = y;
          break;
        }
        if (k !== T.EMPTY) break;
      }
      if (top < 2) continue;
      this.data.decor.push({ x: this.px(tx), y: this.feet(top), frame: this.randInt(0, 7) });
    }
  }
  span(index: number, type: SegmentSpan["type"], x0: number) {
    this.data.spans.push({ index, type, x0, x1: this.w - 1 });
  }
  checkpoint(tx: number) {
    this.data.checkpoints.push({ id: this.id(), x: this.px(tx), y: this.feet(this.gy) });
  }
  setGy(v: number) {
    this.gy = Math.max(MIN_GY, Math.min(MAX_GY, v));
  }

  finish(name: string, seed: number, difficulty: number): LevelData {
    const grid: Grid = { w: this.w, h: LEVEL_H, tiles: new Uint8Array(this.w * LEVEL_H) };
    for (let x = 0; x < this.w; x++) for (let y = 0; y < LEVEL_H; y++) grid.tiles[y * this.w + x] = this.cols[x][y];
    return { world: this.world, name, seed, difficulty, grid, ...this.data };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Segment library. Every segment starts and ends on solid ground at the current height `b.gy`, so any sequence of
// segments joins up. Gap widths are bounded by the schema; the validator proves the result is actually jumpable.

function seg(b: Builder, s: Segment, index: number) {
  const d = SEGMENT_DEFAULTS[s.type];
  const len = s.length ?? d.length;
  const gap = s.gap ?? d.gap ?? 3;
  const crystals = s.crystals ?? 3;
  const x0 = b.w;

  switch (s.type) {
    case "flat":
    case "rest": {
      const a = b.flat(len);
      b.arc(a + 1, a + len - 2, b.gy, Math.min(crystals, len - 2));
      for (let i = 0; i < (s.enemies ?? 0); i++) {
        const tx = a + 2 + Math.floor(((i + 1) * (len - 3)) / ((s.enemies ?? 0) + 1));
        b.enemy(b.walkerKind(s), tx, b.gy, a + 1, a + len - 2);
      }
      if (s.type === "rest") b.item("heart", b.px(a + Math.floor(len / 2)), b.feet(b.gy) - 12);
      if (s.powerup) b.item(s.powerup, b.px(a + Math.floor(len / 2)), b.feet(b.gy) - 28);
      b.decorate(a, a + len - 1, 0.35);
      break;
    }
    case "steps_up":
    case "steps_down": {
      const dir = s.type === "steps_up" ? -1 : 1;
      const h = Math.max(1, Math.min(4, Math.abs(s.height ?? d.height ?? 2)));
      const stepW = Math.max(2, Math.floor(len / (h + 1)));
      b.flat(stepW);
      for (let i = 0; i < h; i++) {
        b.setGy(b.gy + dir);
        const a = b.flat(stepW);
        if (i === h - 1) b.row(a, Math.min(crystals, stepW), b.gy, 1);
      }
      b.decorate(x0, b.w - 1, 0.2);
      break;
    }
    case "gap": {
      const a = b.flat(2);
      b.pit(gap);
      b.flat(3);
      b.arc(a + 1, a + gap + 2, b.gy, Math.min(crystals, gap + 1), 2.2);
      break;
    }
    case "gap_platforms":
    case "pillars": {
      b.flat(2);
      const w = Math.max(4, Math.min(16, gap + 2));
      const p0 = b.pit(w);
      if (s.type === "gap_platforms") {
        // one-way ledges, 3 wide, every 4 tiles, alternating heights
        for (let x = p0 + 1, i = 0; x + 2 < p0 + w; x += 4, i++) {
          const ty = b.gy - (i % 2 === 0 ? 1 : 2);
          for (let k = 0; k < 3; k++) b.set(x + k, ty, T.ONEWAY);
          b.item("crystal", b.px(x + 1), b.feet(ty) - 12);
        }
      } else {
        for (let x = p0 + 1, i = 0; x < p0 + w - 1; x += 3, i++) {
          const top = Math.max(MIN_GY, Math.min(MAX_GY, b.gy + [0, -1, 1, -1][i % 4]));
          for (let y = top; y < LEVEL_H; y++) b.set(x, y, T.SOLID);
          b.item("crystal", b.px(x), b.feet(top) - 12);
        }
      }
      b.flat(3);
      break;
    }
    case "moving_gap": {
      b.flat(2);
      const w = Math.max(5, Math.min(12, gap + 2));
      const p0 = b.pit(w);
      const speed = [0, 38, 52, 66][s.speed ?? 1];
      const pw = 3 * TILE;
      b.data.movers.push({
        id: b.id(),
        kind: "move",
        w: pw,
        x0: p0 * TILE + 2,
        y0: b.feet(b.gy),
        x1: (p0 + w) * TILE - pw - 2,
        y1: b.feet(b.gy),
        speed,
        dwell: 0.9,
        on: 0,
        off: 0,
        offset: 0,
      });
      b.arc(p0, p0 + w - 1, b.gy, Math.min(crystals, 4), 1.6);
      b.flat(3);
      break;
    }
    case "crumble_bridge":
    case "light_bridge": {
      b.flat(2);
      const w = Math.max(4, Math.min(12, gap + 1));
      const p0 = b.pit(w);
      for (let i = 0; i < w; i++) {
        b.data.movers.push({
          id: b.id(),
          kind: s.type === "crumble_bridge" ? "crumble" : "bridge",
          w: TILE,
          x0: (p0 + i) * TILE,
          y0: b.feet(b.gy),
          x1: (p0 + i) * TILE,
          y1: b.feet(b.gy),
          speed: 0,
          dwell: 0,
          on: 2.4,
          off: 1.1,
          offset: Math.floor(i / 2) * 0.45,
        });
      }
      b.row(p0 + 1, Math.min(crystals, w - 2), b.gy - 1, 1);
      b.flat(3);
      break;
    }
    case "bonus_blocks": {
      const a = b.flat(len);
      const row = b.gy - 4;
      const start = a + Math.max(1, Math.floor((len - 5) / 2));
      const pattern = [T.BREAKABLE, T.BONUS, T.BREAKABLE, T.BONUS, T.BREAKABLE];
      pattern.forEach((k, i) => b.set(start + i, row, k));
      // contents: the first bonus holds the segment power-up (or a heart), the second a big crystal
      b.data.blockContents[blockKey(start + 1, row)] = s.powerup ?? "heart";
      b.data.blockContents[blockKey(start + 3, row)] = "bigCrystal";
      b.row(start, 5, row, 1);
      b.decorate(a, a + len - 1, 0.2);
      break;
    }
    case "secret_climb": {
      const a = b.flat(len);
      // hidden ledge chain up to a treasure shelf near the top of the map
      let ty = b.gy - 3;
      let tx = a + 1;
      let n = 0;
      while (ty > 4 && n < 6) {
        for (let k = 0; k < 3; k++) b.set(tx + k, ty, T.ONEWAY);
        tx += n % 2 === 0 ? 4 : -2;
        tx = Math.max(a, Math.min(a + len - 4, tx));
        ty -= 3;
        n++;
      }
      const shelfY = Math.max(3, ty + 3);
      for (let k = 0; k < Math.min(6, len - 2); k++) b.set(a + 1 + k, shelfY, T.ONEWAY);
      b.item("bigCrystal", b.px(a + 3), b.feet(shelfY) - 14, true);
      for (let k = 0; k < 4; k++) b.item("crystal", b.px(a + 1 + k), b.feet(shelfY) - 34, true);
      b.data.secrets.push({ x: a * TILE, y: 0, w: len * TILE, h: b.feet(b.gy - 3) });
      b.data.signs.push({ x: b.px(a), y: b.feet(b.gy), text: "?" });
      break;
    }
    case "enemy_patrol": {
      const a = b.flat(len);
      const n = s.enemies ?? 2;
      for (let i = 0; i < n; i++) {
        const tx = a + 2 + Math.floor(((i + 0.5) * (len - 4)) / n);
        b.enemy(b.walkerKind(s), tx, b.gy, a + 1, a + len - 2);
      }
      b.arc(a + 1, a + len - 2, b.gy, Math.min(crystals, 5), 3);
      b.decorate(a, a + len - 1, 0.25);
      break;
    }
    case "flyer_zone": {
      const a = b.flat(len);
      const n = s.enemies ?? 2;
      for (let i = 0; i < n; i++) {
        const tx = a + 2 + Math.floor(((i + 0.5) * (len - 4)) / n);
        const kind = b.flyerKind(s);
        if (kind === "hopper") b.enemy(kind, tx, b.gy, a + 1, a + len - 2);
        else b.enemy(kind, tx, b.gy - 4 - (i % 2), Math.max(a, tx - 3), Math.min(a + len - 1, tx + 3), true);
      }
      b.row(a + 2, Math.min(crystals, len - 4), b.gy - 1, 1);
      break;
    }
    case "icicle_cave": {
      const a = b.flat(len);
      const ceil = b.gy - 6;
      for (let x = a; x < a + len; x++) for (let y = 0; y <= ceil; y++) b.set(x, y, T.SOLID);
      const n = Math.max(1, s.hazards ?? 3);
      for (let i = 0; i < n; i++) {
        const tx = a + 2 + Math.floor(((i + 0.5) * (len - 4)) / n);
        b.data.icicles.push({ id: b.id(), x: b.px(tx), y: (ceil + 1) * TILE });
      }
      b.row(a + 1, Math.min(crystals + 2, len - 2), b.gy - 1, 1);
      if ((s.enemies ?? 0) > 0) b.enemy(b.walkerKind(s), a + len - 3, b.gy, a + 1, a + len - 2);
      break;
    }
    case "low_grav": {
      b.flat(3);
      const w = Math.max(5, Math.min(12, gap + 2));
      const p0 = b.pit(w);
      b.flat(3);
      b.data.zones.push({ x: (p0 - 3) * TILE, y: 0, w: (w + 6) * TILE, h: LEVEL_H * TILE, gravity: PHYS.lowGravity, kind: "lowgrav" });
      b.arc(p0 - 1, p0 + w, b.gy, Math.min(crystals + 3, 8), 4.5);
      break;
    }
    case "ice_run": {
      const a = b.flat(Math.max(6, Math.floor(len / 2)), T.ICE);
      b.pit(2);
      const a2 = b.flat(Math.max(5, len - Math.floor(len / 2) - 2), T.ICE);
      b.row(a + 1, Math.min(crystals, 5), b.gy - 1, 2);
      if ((s.enemies ?? 1) > 0) b.enemy(b.walkerKind(s), a2 + 2, b.gy, a2 + 1, b.w - 2);
      b.flat(2);
      break;
    }
    case "lava_river": {
      b.flat(2);
      const w = Math.max(5, Math.min(14, gap + 2));
      const p0 = b.w;
      for (let i = 0; i < w; i++) {
        const c = b.col(-1);
        for (let y = b.gy + 1; y < LEVEL_H; y++) b.set(c, y, y === b.gy + 1 ? T.LAVA : T.SOLID);
      }
      // stepping stones every 3 tiles
      for (let x = p0 + 2; x < p0 + w - 1; x += 3) {
        const top = b.gy - ((x - p0) % 2 === 0 ? 0 : 1);
        for (let y = top; y < LEVEL_H; y++) b.set(x, y, T.SOLID);
        b.item("crystal", b.px(x), b.feet(top) - 14);
      }
      b.flat(3);
      break;
    }
    case "flame_jets": {
      const a = b.flat(len);
      const n = Math.max(1, s.hazards ?? 2);
      for (let i = 0; i < n; i++) {
        const tx = a + 3 + Math.floor((i * (len - 5)) / Math.max(1, n));
        b.data.flames.push({ id: b.id(), x: b.px(tx), y: b.feet(b.gy), on: 1.1, off: 1.6, offset: i * 0.8 });
      }
      b.arc(a + 1, a + len - 2, b.gy, Math.min(crystals, 5), 3.5);
      break;
    }
    case "updraft": {
      b.flat(3);
      const w = Math.max(6, Math.min(12, gap + 2));
      const p0 = b.pit(w);
      b.flat(3);
      b.data.zones.push({ x: p0 * TILE, y: 0, w: w * TILE, h: LEVEL_H * TILE, gravity: PHYS.updraftGravity, kind: "updraft" });
      b.arc(p0, p0 + w - 1, b.gy, Math.min(crystals + 2, 7), 4);
      break;
    }
    case "rising_lava": {
      const h = Math.max(2, Math.min(4, Math.abs(s.height ?? 3)));
      const a = b.flat(2);
      const base = b.gy;
      // ledge staircase going up h*2 rows (each ledge one-way, 3 wide)
      const rise = h * 2;
      const steps = Math.max(2, Math.floor(rise / 2));
      // keep ledges at most 5 tiles apart (≤2-tile gaps while climbing 2 rows): wider climbs were unreachable
      const w = Math.max(10, Math.min(20, len, 5 + (steps - 1) * 5));
      const p0 = b.w;
      for (let i = 0; i < w; i++) b.col(base + 1);
      for (let i = 0; i < steps; i++) {
        const ty = base - 2 * (i + 1) + 1;
        // spread ledges evenly so the last one ends right next to the high exit ground
        const tx = p0 + 1 + Math.round((i * (w - 5)) / (steps - 1));
        for (let k = 0; k < 3; k++) b.set(tx + k, ty, T.ONEWAY);
        b.item("crystal", b.px(tx + 1), b.feet(ty) - 12);
      }
      b.setGy(base - rise + 1);
      b.flat(4);
      b.data.risingLava.push({
        x0: a * TILE,
        x1: (p0 + w) * TILE,
        triggerX: (p0 + 1) * TILE,
        startY: (base + 1) * TILE,
        endY: (b.gy + 2) * TILE,
        speed: 9 + (s.speed ?? 1) * 2,
      });
      break;
    }
    case "meteor_field": {
      const a = b.flat(len);
      b.data.meteors.push({ x0: a * TILE, x1: (a + len) * TILE, every: [2.6, 2.6, 2.0, 1.6, 1.3][s.hazards ?? 2], groundY: b.feet(b.gy) });
      b.arc(a + 1, a + len - 2, b.gy, Math.min(crystals, 6), 3);
      // shelter: a small overhang mid-way
      const mid = a + Math.floor(len / 2) - 1;
      for (let k = 0; k < 3; k++) b.set(mid + k, b.gy - 4, T.SOLID);
      break;
    }
    case "waterfall": {
      const a = b.flat(len);
      const mid = a + Math.floor(len / 2);
      for (let x = mid - 1; x <= mid + 1; x++) b.set(x, b.gy, T.WATER);
      b.data.waterfalls.push({ x: b.px(mid), y0: 0, y1: b.feet(b.gy) });
      b.arc(a + 1, a + len - 2, b.gy, Math.min(crystals, 4), 3);
      b.decorate(a, a + len - 1, 0.3);
      break;
    }
    case "checkpoint": {
      const a = b.flat(len);
      b.checkpoint(a + Math.floor(len / 2));
      break;
    }
    case "miniboss":
    case "boss": {
      // bosses need headroom (the Titan hovers ~5 tiles up): step the floor down to row >= 13 first.
      // Stepping DOWN is always reachable, so this never breaks the route.
      while (b.gy < 13) {
        b.setGy(b.gy + 2);
        b.flat(2);
      }
      b.flat(2);
      const w = s.type === "boss" ? 30 : 24;
      const a = b.flat(w);
      // arena walls (closed by the game when the fight starts)
      if (s.type === "boss") {
        for (let k = 0; k < 4; k++) b.set(a + 5 + k, b.gy - 4, T.ONEWAY);
        for (let k = 0; k < 4; k++) b.set(a + w - 9 + k, b.gy - 4, T.ONEWAY);
        for (let k = 0; k < 4; k++) b.set(a + Math.floor(w / 2) - 2 + k, b.gy - 7, T.ONEWAY);
      }
      b.data.arenas.push({
        kind: s.type === "boss" ? "titan" : "warden",
        x0: a * TILE,
        x1: (a + w) * TILE,
        floorY: b.feet(b.gy),
        boss: s.type === "boss" ? ((b as Builder & { boss?: BossConfig }).boss ?? DEFAULT_BOSS) : undefined,
        wardenHits: s.type === "miniboss" ? 3 : undefined,
      });
      if (s.type === "boss") b.data.exitLocked = true;
      b.flat(2);
      break;
    }
  }
  b.span(index, s.type, x0);
}

/** Build a playable level from a (parsed, schema-valid) blueprint. */
export function buildLevel(bp: Blueprint): LevelData {
  const b = new Builder(bp.world, bp.seed);
  (b as Builder & { boss?: BossConfig }).boss = bp.boss
    ? { phases: bp.boss.phases.map((p) => p.filter((x) => (BOSS_PATTERNS as readonly string[]).includes(x))), aggression: bp.boss.aggression }
    : undefined;

  // start pad
  const s0 = b.flat(7);
  b.data.spawn = { x: b.px(s0 + 2), y: b.feet(b.gy) };
  b.decorate(s0 + 4, s0 + 6, 0.5);
  b.span(-1, "start", s0);

  bp.segments.forEach((s, i) => {
    // a checkpoint always precedes a boss arena
    if ((s.type === "boss" || s.type === "miniboss") && bp.segments[i - 1]?.type !== "checkpoint") {
      seg(b, { type: "checkpoint" }, i);
    }
    seg(b, s, i);
  });

  // exit pad + portal
  const e0 = b.flat(10);
  b.data.exit = { x: b.px(e0 + 5), y: b.feet(b.gy) };
  b.decorate(e0 + 7, e0 + 9, 0.5);
  b.span(bp.segments.length, "exit", e0);

  return b.finish(bp.name, bp.seed, bp.difficulty);
}

/** Bonus block contents are keyed `ty*100000+tx` (not by grid width, so keys are stable while the level is built). */
export function blockKey(tx: number, ty: number) {
  return ty * 100000 + tx;
}

// ---------------------------------------------------------------------------------------------------------------
// Space Academy — the handcrafted tutorial. Each stage has a marker; force-field gates keep the player from
// skipping ahead until NOVA's current instruction is completed (the game opens gate N when stage N is done).

export function buildAcademy(): LevelData {
  const b = new Builder("academy", 7);
  const gate = (stage: number) => {
    const tx = b.col(b.gy);
    b.data.gates.push({ stage, tx, ty0: b.gy - 6, ty1: b.gy - 1 });
  };
  const s0 = b.flat(5);
  b.data.spawn = { x: b.px(s0 + 2), y: b.feet(b.gy) };
  // 0: walk to the marker
  const m0 = b.flat(8);
  b.data.markers.push({ stage: 0, x: b.px(m0 + 6), y: b.feet(b.gy) });
  gate(0);
  // 1: jump a small gap
  b.flat(3);
  b.pit(2);
  const m1 = b.flat(4);
  b.data.markers.push({ stage: 1, x: b.px(m1 + 1), y: b.feet(b.gy) });
  gate(1);
  // 2: collect five crystals (low arc + a step)
  const c0 = b.flat(4);
  b.row(c0 + 1, 3, b.gy - 1, 1);
  b.setGy(b.gy - 1);
  const c1 = b.flat(4);
  b.arc(c1, c1 + 3, b.gy, 2, 2.2);
  gate(2);
  // 3: stomp the training robot
  const r0 = b.flat(10);
  b.enemy("robot", r0 + 6, b.gy, r0 + 2, r0 + 8);
  gate(3);
  // 4: ride a moving platform across a pit
  b.flat(2);
  const p0 = b.pit(8);
  b.data.movers.push({ id: b.id(), kind: "move", w: 48, x0: p0 * TILE + 2, y0: b.feet(b.gy), x1: (p0 + 8) * TILE - 50, y1: b.feet(b.gy), speed: 36, dwell: 1.0, on: 0, off: 0, offset: 0 });
  const m4 = b.flat(4);
  b.data.markers.push({ stage: 4, x: b.px(m4 + 1), y: b.feet(b.gy) });
  gate(4);
  // 5: pick up and activate the shield (a laser gate you can only pass shielded is overkill: just activate it)
  const sh = b.flat(8);
  b.item("shield", b.px(sh + 3), b.feet(b.gy) - 12);
  gate(5);
  // 6: checkpoint recovery — touch the beacon, hop in the training pit, pop back
  const cp = b.flat(5);
  b.checkpoint(cp + 2);
  const tp = b.pit(3);
  b.data.markers.push({ stage: 6, x: b.px(tp + 1), y: b.feet(b.gy) });
  b.flat(4);
  gate(6);
  // 7: the practice portal
  const e0 = b.flat(10);
  b.data.exit = { x: b.px(e0 + 5), y: b.feet(b.gy) };
  b.data.markers.push({ stage: 7, x: b.px(e0 + 5), y: b.feet(b.gy) });
  b.decorate(s0, e0 + 9, 0.12);
  b.span(0, "start", 0);
  return b.finish("Space Academy", 7, 1);
}
