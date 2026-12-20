// Cosmic Run — terrain tiles.
//
// Ground is built from the CC0 SunnyLand 9-slice (ansimuz, sunnyland/tileset.png) by *half-tile composition*: every
// output tile picks, per 8×8 quadrant, the matching quadrant of the 9-slice (top/middle/bottom row × left/middle/right
// column). That yields all 16 neighbour masks — pillars, 1-tile ledges, corners, undersides — from one source while
// keeping SunnyLand's hand-painted detail. Each world then gets its own palette (exact colour remap) plus small
// painted details (snow sparkle, glowing magma cracks, flowers, buried crystals).
//
// If the PNG failed to load we fall back to a procedurally painted 9-slice with the same layout, so the game never
// shows missing textures.

import type * as Phaser from "phaser";
import { addAnim } from "../pixel";
import { Buf, INK, addBufSheet, hash2, mix, outlineBuf, strip, type WorldId, WORLD_IDS } from "./common";

// ---- source layout (sunnyland/tileset.png) -------------------------------------------------------------------
const SRC_COLS = [16, 48, 80];
const SRC_ROWS = [16, 48, 80];
const SRC_PEBBLES: [number, number] = [112, 112];

// SunnyLand ground colours → semantic slots
const S = {
  dark: "#693f55",
  mid: "#964b4c",
  light: "#b36950",
  hi: "#de9a60",
  capL: "#b4de5b",
  capL2: "#b4de5c",
  capD: "#53b339",
};

interface GroundPal {
  dark: string;
  mid: string;
  light: string;
  hi: string;
  capL: string;
  capD: string;
  /** small accent dots on the cap (flowers / sparkle / embers) */
  accent: string[];
}

export const GROUND_PAL: Record<WorldId, GroundPal> = {
  academy: {
    dark: "#3b3458",
    mid: "#5a4f7e",
    light: "#7f74a6",
    hi: "#b2a8d2",
    capL: "#a4ec6c",
    capD: "#3aa860",
    accent: ["#fff07a", "#ffffff"],
  },
  lost: {
    dark: "#40204e",
    mid: "#6e3366",
    light: "#9c4f73",
    hi: "#d9877f",
    capL: "#86f2b4",
    capD: "#1fa883",
    accent: ["#ff8ad8", "#ffe36a", "#9ef0ff"],
  },
  frozen: {
    dark: "#1d2b58",
    mid: "#2f4c8a",
    light: "#4a78b8",
    hi: "#86b6e6",
    capL: "#f4fbff",
    capD: "#a8d0f2",
    accent: ["#ffffff", "#c8f4ff"],
  },
  inferno: {
    dark: "#1a0f18",
    mid: "#2f1c29",
    light: "#4a2a36",
    hi: "#74403e",
    capL: "#ffc04a",
    capD: "#e0502a",
    accent: ["#fff2a0", "#ff8a2a"],
  },
};

const ICE_PAL: GroundPal = {
  dark: "#2a5390",
  mid: "#3f7cc0",
  light: "#6fb4e6",
  hi: "#b8ecff",
  capL: "#ffffff",
  capD: "#bfeaff",
  accent: ["#ffffff"],
};

/** Procedural stand-in 9-slice if the SunnyLand PNG is unavailable (same layout, same source colours). */
function fallbackSource(): Buf {
  const b = new Buf(128, 128);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const ox = SRC_COLS[c];
      const oy = SRC_ROWS[r];
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const edge = (c === 0 && x < 5) || (c === 2 && x > 10) || (r === 0 && y < 9) || (r === 2 && y > 9);
          let col = S.dark;
          if (edge) {
            const h = hash2(ox + (x >> 1), oy + (y >> 1), 3);
            col = h < 0.35 ? S.mid : h < 0.7 ? S.light : h < 0.85 ? S.hi : S.mid;
          }
          if (r === 0 && y < 3 + ((x * 7) % 3)) col = y < 2 ? S.capL : S.capD;
          b.set(ox + x, oy + y, col);
        }
    }
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++)
      b.set(SRC_PEBBLES[0] + x, SRC_PEBBLES[1] + y, hash2(x >> 2, y >> 2, 9) > 0.8 ? S.light : S.dark);
  return b;
}

function remapGround(b: Buf, p: GroundPal) {
  b.remap({
    [S.dark]: p.dark,
    [S.mid]: p.mid,
    [S.light]: p.light,
    [S.hi]: p.hi,
    [S.capL]: p.capL,
    [S.capL2]: p.capL,
    [S.capD]: p.capD,
  });
}

/** Compose the 16×16 tile for a neighbour mask (1 up, 2 right, 4 down, 8 left) from the 9-slice. */
function composeTile(src: Buf, mask: number, variant: number): Buf {
  const up = (mask & 1) !== 0;
  const right = (mask & 2) !== 0;
  const down = (mask & 4) !== 0;
  const left = (mask & 8) !== 0;
  const t = new Buf(16, 16);
  if (mask === 15) {
    if (variant === 0) t.blit(src, SRC_COLS[1], SRC_ROWS[1], 16, 16, 0, 0);
    else t.blit(src, SRC_PEBBLES[0], SRC_PEBBLES[1], 16, 16, 0, 0, variant === 2);
    return t;
  }
  const colFor = (qx: number) => (!left && !right ? (qx ? 2 : 0) : !left ? 0 : !right ? 2 : 1);
  const rowFor = (qy: number) => (!up && !down ? (qy ? 2 : 0) : !up ? 0 : !down ? 2 : 1);
  for (let qy = 0; qy < 2; qy++)
    for (let qx = 0; qx < 2; qx++) {
      const c = colFor(qx);
      const r = rowFor(qy);
      t.blit(src, SRC_COLS[c] + qx * 8, SRC_ROWS[r] + qy * 8, 8, 8, qx * 8, qy * 8);
    }
  // Middle-column tiles are symmetric enough to mirror for variety.
  if (left && right && variant === 2) {
    const m = new Buf(16, 16);
    m.blit(t, 0, 0, 16, 16, 0, 0, true);
    return m;
  }
  return t;
}

/** Per-world painted details on top of the composed tile. */
function decorateTile(t: Buf, world: WorldId | "ice", mask: number, variant: number, p: GroundPal) {
  const up = (mask & 1) !== 0;
  const seed = mask * 7 + variant * 131;
  // cap accents (flowers on grass, sparkle on snow, embers on the magma crust)
  if (!up && variant > 0) {
    for (let k = 0; k < 2; k++) {
      const x = 2 + Math.floor(hash2(seed, k, 5) * 12);
      const y = Math.floor(hash2(seed, k, 6) * 2);
      const c = p.accent[Math.floor(hash2(seed, k, 7) * p.accent.length)];
      t.onto(x, y, c);
      if (world === "lost" || world === "academy") t.onto(x, y + 1, mix(c, "#000000", 0.25));
    }
  }
  if (mask !== 15) {
    if (world === "ice") {
      // diagonal glints across the ice face
      for (let i = 0; i < 4; i++) {
        const x0 = 3 + ((variant * 5 + mask * 3) % 8);
        t.onto(x0 + i, 6 + i, "#d8f6ff");
        t.onto(x0 + i + 1, 6 + i, "#ffffff");
      }
    }
    return;
  }
  if (world === "inferno" && variant > 0) {
    // glowing magma cracks through the basalt
    let x = 2 + Math.floor(hash2(variant, 1, 11) * 10);
    for (let y = 0; y < 16; y++) {
      const core = y > 3 && y < 12;
      t.set(x, y, core ? "#ffd04a" : "#ff6a1a");
      if (core) {
        t.set(x - 1, y, "#c2361f");
        t.set(x + 1, y, "#c2361f");
      }
      if (hash2(variant, y, 12) > 0.6) x += hash2(variant, y, 13) > 0.5 ? 1 : -1;
      x = Math.max(2, Math.min(13, x));
    }
  } else if (world === "frozen" && variant === 1) {
    // a buried glowing crystal
    const cx = 11;
    const cy = 4;
    const pts: [number, number, string][] = [
      [0, 0, "#e8ffff"],
      [0, 1, "#9ef0ff"],
      [-1, 1, "#e8ffff"],
      [1, 1, "#4ac8f0"],
      [0, 2, "#4ac8f0"],
      [-1, 2, "#9ef0ff"],
      [1, 2, "#2a8ad0"],
      [0, 3, "#2a8ad0"],
    ];
    for (const [dx, dy, c] of pts) t.set(cx + dx, cy + dy, c);
  } else if (world === "lost" && variant === 1) {
    // a tiny fossil spiral
    const pts: [number, number][] = [
      [3, 10],
      [4, 9],
      [5, 9],
      [6, 10],
      [6, 11],
      [5, 12],
      [4, 11],
    ];
    for (const [x, y] of pts) t.set(x, y, p.light);
  } else if (world === "ice") {
    for (let i = 0; i < 5; i++) t.set(4 + i, 10 - i, "#9fdcff");
  }
}

function buildGroundSheet(src: Buf, world: WorldId | "ice", p: GroundPal): Buf {
  const sheet = new Buf(16 * 16, 16 * 3);
  for (let v = 0; v < 3; v++)
    for (let m = 0; m < 16; m++) {
      const t = composeTile(src, m, v);
      remapGround(t, p);
      decorateTile(t, world, m, v, p);
      sheet.blit(t, 0, 0, 16, 16, m * 16, v * 16);
    }
  return sheet;
}

function variantAt(tx: number, ty: number): number {
  const h = hash2(tx, ty, 77);
  return h < 0.55 ? 0 : h < 0.8 ? 1 : 2;
}

/** Frame index in `ground-<world>` for a neighbour mask (bits: 1 solid above, 2 right, 4 below, 8 left). */
export function groundFrame(_world: WorldId, mask: number, tx: number, ty: number): number {
  const m = mask & 15;
  // Fill variants only on fully surrounded tiles; edge tiles vary less so outlines stay readable.
  const v = m === 15 ? variantAt(tx, ty) : (m & 10) === 10 ? variantAt(tx, ty) : variantAt(tx, ty) === 1 ? 1 : 0;
  return v * 16 + m;
}

/** Frame index in `ice-<world>` (same mask convention as groundFrame). */
export function iceFrame(mask: number, tx: number, ty: number): number {
  return groundFrame("frozen", mask, tx, ty);
}

// ---- one-way ledges ------------------------------------------------------------------------------------------
function ledgeTile(world: WorldId, part: 0 | 1 | 2): Buf {
  const t = new Buf(16, 16);
  const x0 = part === 0 ? 1 : 0;
  const x1 = part === 2 ? 14 : 15;
  const H = 6; // slab rows 1..6 (row 0 left for outline)
  const tone = (y: number, x: number) => {
    if (world === "academy") {
      if (y === 1) return "#e8eef8";
      if (y === 2) return "#b8c4d8";
      if (y === 5) return (x >> 2) % 2 ? "#ffcc3a" : "#2a2440";
      if (y === 6) return "#4a5270";
      return (x & 7) === 0 ? "#5a6480" : "#8894b0";
    }
    if (world === "lost") {
      if (y === 1) return x % 5 === 2 ? "#ffe0a0" : "#e4a060";
      if (y === 2) return "#c47a44";
      if (y === 6) return "#5a2a2a";
      if ((x + y * 3) % 7 === 0) return "#7a3a30";
      return y < 4 ? "#a65a38" : "#8a4632";
    }
    if (world === "frozen") {
      if (y === 1) return "#ffffff";
      if (y === 2) return x % 6 === 3 ? "#ffffff" : "#d8f0ff";
      if (y === 6) return "#2f5ea8";
      return (x + y) % 6 === 0 ? "#bfeaff" : y < 4 ? "#7cc4f0" : "#4a90d0";
    }
    // inferno basalt with a glowing seam
    if (y === 1) return "#6a4050";
    if (y === 4) return x % 4 === 1 ? "#ffd04a" : "#ff6a1a";
    if (y === 6) return "#140a10";
    return y < 4 ? "#3e2632" : "#2a1820";
  };
  for (let y = 1; y <= H; y++) for (let x = x0; x <= x1; x++) t.set(x, y, tone(y, x));
  // rounded ends
  if (part === 0) {
    t.set(x0, 1, null);
    t.set(x0, H, null);
  }
  if (part === 2) {
    t.set(x1, 1, null);
    t.set(x1, H, null);
  }
  // under-details
  if (world === "academy") {
    // truss
    for (let x = 0; x < 16; x++) if ((x & 7) === 3 || (x & 7) === 4) t.set(x, 7 + ((x & 7) === 4 ? 1 : 0), "#4a5270");
    if (part !== 1) t.set(part === 0 ? 4 : 11, 3, "#5affd8");
  } else if (world === "lost") {
    const vines = part === 1 ? [4, 11] : part === 0 ? [6] : [9];
    for (const vx of vines) {
      const len = 3 + Math.floor(hash2(vx, part, 4) * 4);
      for (let y = 7; y < 7 + len; y++) t.set(vx + (y % 3 === 0 ? 1 : 0), y, y === 6 + len ? "#86f2b4" : "#1fa883");
    }
    for (let x = x0 + 1; x < x1; x += 3) t.set(x, 0, "#86f2b4");
  } else if (world === "frozen") {
    const ic = part === 1 ? [3, 10] : part === 0 ? [7] : [8];
    for (const ix of ic) {
      t.set(ix, 7, "#bfeaff");
      t.set(ix + 1, 7, "#7cc4f0");
      t.set(ix, 8, "#bfeaff");
      t.set(ix, 9, "#e8faff");
    }
  } else {
    for (let x = x0 + 2; x < x1; x += 5) t.set(x, 7, "#ff6a1a");
  }
  outlineBuf(t);
  if (part !== 0) for (let y = 0; y < 16; y++) if (t.getHex(0, y) === INK && y > 0 && y <= H) t.set(0, y, tone(y, 0));
  if (part !== 2) for (let y = 0; y < 16; y++) if (t.getHex(15, y) === INK && y > 0 && y <= H) t.set(15, y, tone(y, 15));
  return t;
}

// ---- breakable / bonus / used blocks -------------------------------------------------------------------------
function brickBlock(p: GroundPal): Buf {
  const t = new Buf(16, 16);
  t.rect(0, 0, 16, 16, INK);
  const brick = (x: number, y: number, w: number, h: number) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let c = p.light;
        if (j === 0 || i === 0) c = p.hi;
        if (j === h - 1 || i === w - 1) c = p.mid;
        if (i === w - 1 && j === h - 1) c = p.dark;
        t.set(x + i, y + j, c);
      }
  };
  brick(1, 1, 7, 4);
  brick(9, 1, 6, 4);
  brick(1, 6, 3, 4);
  brick(5, 6, 7, 4);
  brick(13, 6, 2, 4);
  brick(1, 11, 7, 4);
  brick(9, 11, 6, 4);
  // crack
  const crack: [number, number][] = [
    [10, 2],
    [9, 3],
    [9, 4],
    [8, 5],
    [8, 6],
    [7, 7],
    [8, 8],
    [7, 9],
    [6, 10],
    [6, 11],
    [5, 12],
  ];
  for (const [x, y] of crack) t.set(x, y, INK);
  t.set(4, 13, INK);
  return t;
}

function bonusFrame(f: number): Buf {
  const t = new Buf(16, 16);
  const glow = [0, 1, 2, 1][f];
  const body = ["#4a2f9a", "#6a4cd0", "#9a7cf0", "#d4c4ff"]; // dark, mid, light, hi
  t.rect(0, 0, 16, 16, INK);
  for (let y = 1; y < 15; y++)
    for (let x = 1; x < 15; x++) {
      let c = body[1];
      if (y === 1 || x === 1) c = body[2];
      if (y === 14 || x === 14) c = body[0];
      if ((x === 1 && y === 1) || (x === 2 && y === 2)) c = body[3];
      t.set(x, y, c);
    }
  // rivets
  for (const [x, y] of [
    [2, 2],
    [13, 2],
    [2, 13],
    [13, 13],
  ] as [number, number][])
    t.set(x, y, "#ffd84a");
  t.set(3, 2, body[3]);
  // star-crystal glyph
  const star = ["#ffb02a", "#ffd84a", "#fff2a8", "#ffffff"];
  const core = star[Math.min(3, 1 + glow)];
  const rim = star[Math.min(3, glow)];
  const pts: [number, number, number][] = [
    [7, 3, 0],
    [8, 3, 0],
    [7, 4, 1],
    [8, 4, 1],
    [6, 5, 0],
    [7, 5, 1],
    [8, 5, 1],
    [9, 5, 0],
    [3, 7, 0],
    [4, 7, 0],
    [5, 7, 1],
    [6, 7, 1],
    [7, 7, 2],
    [8, 7, 2],
    [9, 7, 1],
    [10, 7, 1],
    [11, 7, 0],
    [12, 7, 0],
    [4, 8, 0],
    [5, 8, 1],
    [6, 8, 1],
    [7, 8, 2],
    [8, 8, 2],
    [9, 8, 1],
    [10, 8, 1],
    [11, 8, 0],
    [6, 9, 0],
    [7, 9, 1],
    [8, 9, 1],
    [9, 9, 0],
    [6, 10, 0],
    [9, 10, 0],
    [5, 11, 0],
    [7, 10, 1],
    [8, 10, 1],
    [10, 11, 0],
    [7, 11, 0],
    [8, 11, 0],
  ];
  for (const [x, y, k] of pts) t.set(x, y, k === 2 ? core : k === 1 ? rim : "#c87a1a");
  for (const [x, y] of [
    [7, 6],
    [8, 6],
  ] as [number, number][])
    t.set(x, y, rim);
  if (f === 2) {
    t.set(11, 3, "#ffffff");
    t.set(12, 4, "#ffffff");
    t.set(11, 4, "#fff2a8");
  }
  return t;
}

function usedBlock(): Buf {
  const t = new Buf(16, 16);
  const body = ["#3a2c40", "#5a4858", "#7a6670", "#9a8890"];
  t.rect(0, 0, 16, 16, INK);
  for (let y = 1; y < 15; y++)
    for (let x = 1; x < 15; x++) {
      let c = body[1];
      if (y === 1 || x === 1) c = body[2];
      if (y === 14 || x === 14) c = body[0];
      t.set(x, y, c);
    }
  for (const [x, y] of [
    [2, 2],
    [13, 2],
    [2, 13],
    [13, 13],
  ] as [number, number][])
    t.set(x, y, body[3]);
  // empty socket
  for (let y = 6; y <= 9; y++) for (let x = 6; x <= 9; x++) t.set(x, y, body[0]);
  t.set(6, 6, INK);
  t.set(9, 9, body[2]);
  return t;
}

// ---- spikes --------------------------------------------------------------------------------------------------
const SPIKE_TONES: Record<WorldId, [string, string, string, string]> = {
  // tip, light, dark, base
  academy: ["#ffffff", "#c4cee0", "#6b7590", "#3e4560"],
  lost: ["#ffd8f4", "#d080e0", "#7a2a90", "#40204e"],
  frozen: ["#ffffff", "#bfeaff", "#4a8cd0", "#2f4c8a"],
  inferno: ["#ffe27a", "#6a3a48", "#2a1620", "#1a0f18"],
};

function spikesTile(world: WorldId): Buf {
  const t = new Buf(16, 16);
  const [tip, light, dark, base] = SPIKE_TONES[world];
  const centers = [2.5, 7.5, 12.5];
  for (const cx of centers) {
    for (let y = 9; y <= 14; y++) {
      const hw = ((y - 9) / 5) * 2.5;
      for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw) - 1; x++) {
        if (x + 0.5 < cx - hw - 0.01 || x + 0.5 > cx + hw + 0.01) continue;
        let c = x + 0.5 < cx ? light : dark;
        if (y <= 10) c = tip;
        if (world === "inferno" && y === 11) c = "#ff8a2a";
        t.set(x, y, c);
      }
    }
    t.set(Math.floor(cx), 9, tip);
  }
  t.rect(0, 14, 16, 2, base);
  for (let x = 0; x < 16; x += 3) t.set(x, 14, light);
  outlineBuf(t);
  return t;
}

// ---- liquids -------------------------------------------------------------------------------------------------
function liquidFrame(kind: "lava" | "water", f: number, deep: boolean): Buf {
  const t = new Buf(16, 16);
  const lava = kind === "lava";
  const tones = lava
    ? ["#fff6b0", "#ffd04a", "#ff8a2a", "#e8461e", "#b8241e", "#8a1622"]
    : ["#ffffff", "#bff0ff", "#6fd0f5", "#3a9ad8", "#2a72c0", "#1f54a0"];
  const alpha = lava ? 255 : 215;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      let c: string;
      if (deep) {
        const h = hash2(x, y + f * 3, lava ? 41 : 42);
        const blob = Math.sin(((x + y) * Math.PI) / 8) + Math.sin(((x * 2 - y) * Math.PI) / 8);
        c = blob > 1.1 ? tones[3] : h > 0.93 ? tones[3] : blob < -1.2 ? tones[5] : tones[4];
        t.set(x, y, c, alpha);
        continue;
      }
      const surf = 3 + Math.round(1.4 * Math.sin(((x + f * 4) * Math.PI) / 8));
      if (y < surf) continue;
      const d = y - surf;
      if (d === 0) c = tones[0];
      else if (d === 1) c = tones[1];
      else if (d < 4) c = tones[2];
      else if (d < 7) c = tones[3];
      else c = tones[4];
      t.set(x, y, c, d < 2 ? 255 : alpha);
    }
  if (!deep) {
    // bubbles / foam
    const bx = [3, 11, 7, 13][f];
    const by = [9, 11, 12, 8][f];
    if (lava) {
      t.set(bx, by, tones[1]);
      t.set(bx + 1, by, tones[2]);
      t.set(bx, by - 1, tones[0]);
      if (f === 3) {
        t.set(5, 1, tones[1]);
        t.set(6, 0, tones[0]);
      }
    } else {
      t.set(bx, by, "#e8fbff", 230);
      t.set((bx + 6) % 16, by - 2, "#bff0ff", 230);
    }
  }
  return t;
}

function waterfallFrame(f: number): Buf {
  const t = new Buf(16, 16);
  const tones = ["#ffffff", "#bff0ff", "#7fd4f5", "#4aa8e8", "#2f7ac8"];
  for (let x = 0; x < 16; x++) {
    const edge = x === 0 || x === 15;
    const lane = Math.floor(hash2(x, 0, 51) * 3);
    for (let y = 0; y < 16; y++) {
      const yy = (y - f * 4 + 64) % 16;
      const streak = (yy + lane * 5 + x * 3) % 16;
      let c = tones[3];
      if (streak < 2) c = tones[0];
      else if (streak < 5) c = tones[1];
      else if (streak < 9) c = tones[2];
      if (edge) c = tones[4];
      if ((x === 1 || x === 14) && c === tones[3]) c = tones[4];
      t.set(x, y, c, edge ? 200 : 230);
    }
  }
  return t;
}

// ---- registration --------------------------------------------------------------------------------------------
export function registerTerrain(scene: Phaser.Scene, sunnyTiles: Buf | null) {
  const src = sunnyTiles ?? fallbackSource();
  for (const w of WORLD_IDS) {
    addBufSheet(scene, `ground-${w}`, buildGroundSheet(src, w, GROUND_PAL[w]), 16, 16);
    addBufSheet(scene, `ice-${w}`, buildGroundSheet(src, "ice", ICE_PAL), 16, 16);
    addBufSheet(scene, `oneway-${w}`, strip([ledgeTile(w, 0), ledgeTile(w, 1), ledgeTile(w, 2)]), 16, 16);
    addBufSheet(scene, `breakable-${w}`, brickBlock(GROUND_PAL[w]), 16, 16);
    addBufSheet(scene, `spikes-${w}`, spikesTile(w), 16, 16);
  }
  addBufSheet(scene, "bonus", strip([0, 1, 2, 3].map(bonusFrame)), 16, 16);
  addAnim(scene, "bonus-shine", "bonus", [0, 1, 2, 3], 6);
  addBufSheet(scene, "used", usedBlock(), 16, 16);

  addBufSheet(
    scene,
    "lava",
    strip([0, 1, 2, 3].map((f) => liquidFrame("lava", f, false)).concat([liquidFrame("lava", 0, true)])),
    16,
    16,
  );
  addBufSheet(scene, "lava-deep", liquidFrame("lava", 0, true), 16, 16);
  addAnim(scene, "lava-surface", "lava", [0, 1, 2, 3], 5);
  addBufSheet(
    scene,
    "water",
    strip([0, 1, 2, 3].map((f) => liquidFrame("water", f, false)).concat([liquidFrame("water", 0, true)])),
    16,
    16,
  );
  addBufSheet(scene, "water-deep", liquidFrame("water", 0, true), 16, 16);
  addAnim(scene, "water-surface", "water", [0, 1, 2, 3], 5);
  addBufSheet(scene, "waterfall", strip([0, 1, 2, 3].map(waterfallFrame)), 16, 16);
  addAnim(scene, "waterfall-flow", "waterfall", [0, 1, 2, 3], 10);
}
