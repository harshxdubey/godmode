// Cosmic Run — collectibles, power-ups, interactive props and hazards (all original pixel art painted in code).
// Top-left light, 3–4 tone shading, shared #1a1426 ink outline, integer pixels only.

import type * as Phaser from "phaser";
import { addAnim } from "../pixel";
import { Raster, registerRasters } from "../chars/raster";
import { Buf, INK, addBufSheet, hash2, strip } from "./common";

const TAU = Math.PI * 2;

/** Raster → Buf (so we can mix both painters). */
function toBuf(r: Raster): Buf {
  const b = new Buf(r.w, r.h);
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const c = r.get(x, y);
      if (c) b.set(x, y, c);
    }
  return b;
}

function sheet(scene: Phaser.Scene, key: string, frames: Raster[]) {
  registerRasters(scene, key, frames);
}

// ---- crystals ------------------------------------------------------------------------------------------------
const CRYSTAL_CYAN = ["#ffffff", "#bff8ff", "#5ae0ff", "#2aa0e8", "#2a58c0", "#2a2f8a"];
const CRYSTAL_MAG = ["#ffffff", "#ffd0f6", "#ff7ae0", "#d43ac0", "#8a2a9a", "#4a1a6a"];

/** Faceted bipyramid crystal spinning about its vertical axis. */
function crystal(w: number, h: number, theta: number, tones: string[], glint: boolean, squash = 1): Raster {
  const r = new Raster(w, h);
  const cx = (w - 1) / 2;
  const top = 1;
  const bot = h - 2;
  const belt = top + Math.round((bot - top) * 0.38);
  const R = ((w - 2) / 2) * squash;
  for (let y = top; y <= bot; y++) {
    const hw = y <= belt ? R * ((y - top + 0.6) / (belt - top + 0.6)) : R * ((bot - y + 0.6) / (bot - belt + 0.6));
    for (let x = 0; x < w; x++) {
      const u = (x - cx) / Math.max(0.5, hw);
      if (Math.abs(u) > 1.0001) continue;
      const phi = Math.asin(Math.max(-1, Math.min(1, u)));
      const a = phi + theta;
      const k = Math.floor(a / (Math.PI / 3));
      const normal = (k + 0.5) * (Math.PI / 3) - theta; // facet centre in view space
      const lit = Math.cos(normal + 0.7); // light from the left
      const upper = y <= belt;
      let t = lit > 0.55 ? 1 : lit > 0.1 ? 2 : lit > -0.4 ? 3 : 4;
      if (!upper) t = Math.min(5, t + 1);
      let c = tones[t];
      // facet edges
      const edge = Math.abs(a / (Math.PI / 3) - Math.round(a / (Math.PI / 3)));
      if (edge < 0.08 && Math.abs(u) < 0.95) c = tones[Math.max(0, t - 1)];
      if (y === belt) c = tones[Math.max(1, t - 1)];
      r.px(x, y, c);
    }
  }
  if (glint) {
    r.px(Math.round(cx) - 1, belt - 2, "#ffffff");
    r.px(Math.round(cx) - 1, belt - 1, tones[1]);
    r.px(Math.round(cx) - 2, belt - 1, "#ffffff");
  }
  r.outline();
  return r;
}

function crystalFrames(): Raster[] {
  const out: Raster[] = [];
  for (let f = 0; f < 6; f++) {
    // squash gives the classic "spinning collectible" read; facets still rotate for depth
    const squash = [1, 0.8, 0.45, 0.2, 0.45, 0.8][f];
    const c = crystal(12, 14, (f / 6) * Math.PI, CRYSTAL_CYAN, f === 0 || f === 1, Math.max(0.2, squash));
    // magenta glint travelling over the crystal
    if (f === 2 || f === 4) {
      c.onto(5, 5, CRYSTAL_MAG[2]);
      c.onto(6, 5, CRYSTAL_MAG[1]);
      c.onto(6, 6, CRYSTAL_MAG[3]);
    }
    if (f === 3) {
      for (let y = 2; y < 12; y++) c.onto(5, y, y < 5 ? "#ffffff" : CRYSTAL_CYAN[1]);
      for (let y = 2; y < 12; y++) c.onto(6, y, y < 5 ? CRYSTAL_CYAN[1] : CRYSTAL_CYAN[2]);
    }
    out.push(c);
  }
  return out;
}

// ---- heart ---------------------------------------------------------------------------------------------------
function heart(big: boolean): Raster {
  const r = new Raster(10, 9);
  const tones = big ? ["#ffe0ea", "#ff6a8a", "#e8344e", "#a81838"] : ["#ffd0dc", "#f2506e", "#cc2440", "#8a1430"];
  const inside = (x: number, y: number) => {
    const s = big ? 1 : 0.88;
    const nx = (x - 5) / s;
    const ny = (y - 4.2) / s;
    const l = (nx + 2.1) ** 2 + (ny + 1.2) ** 2 <= 4.6;
    const rr = (nx - 2.1) ** 2 + (ny + 1.2) ** 2 <= 4.6;
    const tri = ny > -1.2 && Math.abs(nx) <= 4.1 * (1 - (ny + 1.2) / 5.2);
    return l || rr || tri;
  };
  r.fillShaded(inside, 0.5, 0.5, 9, 8, tones);
  r.px(2, 2, "#ffffff");
  if (big) r.px(3, 2, "#ffffff");
  r.px(2, 3, tones[0]);
  r.outline();
  return r;
}

// ---- power-ups -----------------------------------------------------------------------------------------------
type Icon = { rows: string[]; pal: Record<string, string> };
const ICONS: Record<string, { badge: string[]; icon: Icon }> = {
  shield: {
    badge: ["#d8fbff", "#5ad8f0", "#2a98c8", "#1a5a90"],
    icon: {
      rows: [".wwwww.", "wwcccws", "wwccbws", "wwcbbws", ".wcbbs.", "..wss..", "...s..."],
      pal: { w: "#ffffff", s: "#a8c8e0", c: "#8ff0ff", b: "#3ac4f0" },
    },
  },
  jet: {
    badge: ["#ffe8c0", "#ffa040", "#e8641e", "#9a3418"],
    icon: {
      rows: ["...y...", "..yy...", "..yoy..", ".yowoy.", ".ywwoy.", ".owwwo.", "..rrr.."],
      pal: { y: "#ffe46a", o: "#ff8a2a", w: "#ffffff", r: "#e8341e" },
    },
  },
  magnet: {
    badge: ["#f0d8ff", "#b47af0", "#7a44c8", "#44207a"],
    icon: {
      rows: ["ss.y.ss", "rr...rr", "rr...rr", "rr...rr", "rrd.drr", ".rrrrr.", "..ddd.."],
      pal: { s: "#ffffff", r: "#ff4a5a", d: "#b81a3a", y: "#fff27a" },
    },
  },
  boots: {
    badge: ["#e0ffd0", "#7ce06a", "#3aa84a", "#1e6a3a"],
    icon: {
      rows: ["..oo.ww", "..oowww", "..oowwl", "..oo.l.", "..ooooo", ".oooooo", ".ssssss"],
      pal: { w: "#ffffff", l: "#bfe0ff", o: "#ff9a2a", s: "#5a3a2a" },
    },
  },
};

function powerup(kind: keyof typeof ICONS, f: number): Raster {
  const r = new Raster(14, 14);
  const dy = f === 1 || f === 2 ? 0 : 1;
  const { badge, icon } = ICONS[kind];
  r.ell(7, 6.5 + dy, 5.6, 5.6, badge, { hi: 0.05 });
  // inner ring
  for (let a = 0; a < 40; a++) {
    const ang = (a / 40) * TAU;
    const x = Math.round(7 + Math.cos(ang) * 4.6 - 0.5);
    const y = Math.round(6.5 + dy + Math.sin(ang) * 4.6 - 0.5);
    if (r.get(x, y) && Math.sin(ang) > 0.2) r.px(x, y, badge[3]);
  }
  icon.rows.forEach((row, y) =>
    row.split("").forEach((ch, x) => {
      const c = icon.pal[ch];
      if (c) r.px(4 + x, 3 + y + dy, c);
    }),
  );
  r.outline();
  // orbiting glint
  const ga = (f / 4) * TAU - Math.PI / 2;
  const gx = Math.round(7 + Math.cos(ga) * 6.4 - 0.5);
  const gy = Math.round(6.5 + dy + Math.sin(ga) * 6.4 - 0.5);
  r.px(gx, gy, "#ffffff");
  return r;
}

// ---- checkpoint ----------------------------------------------------------------------------------------------
function checkpoint(on: boolean, f: number): Raster {
  const r = new Raster(16, 32);
  const steel = ["#ffffff", "#c8d0e0", "#8a94b0", "#4a5270"];
  const parts = new Raster(16, 32);
  // base pad
  parts.box(2, 27, 10, 5, steel, 1);
  // pole
  parts.box(6, 8, 2, 20, steel, 0);
  r.stamp(parts);
  r.rect(4, 29, 6, 1, on ? "#5affd8" : "#5a6480");
  // beacon dome
  const lamp = on ? ["#ffffff", "#bfffe8", "#5affc0", "#1ac090"] : ["#8a94b0", "#5a6480", "#3e4560", "#2a2f48"];
  const dome = new Raster(16, 32);
  dome.ell(7, 5, 3.4, 3.4, lamp, { hi: 0.12 });
  dome.rect(4, 7, 7, 2, steel[2]);
  r.stamp(dome);
  if (on) {
    const flag = new Raster(16, 32);
    const tones = ["#fff0d0", "#ffa040", "#e8641e", "#9a3418"];
    for (let x = 8; x < 16; x++) {
      const k = (x - 8) / 7;
      const wave = Math.round(Math.sin(k * Math.PI * 1.6 - (f / 4) * Math.PI * 2) * 1.3 * k);
      const h = 7 - Math.round(k * 2);
      for (let y = 0; y < h; y++) {
        const c = y === 0 ? tones[1] : y >= h - 2 ? tones[3] : tones[2];
        flag.px(x, 9 + y + wave, c);
      }
    }
    r.stamp(flag);
    // emblem: little star
    const sx = 11;
    const sy = 11 + Math.round(Math.sin(((sx - 8) / 7) * Math.PI * 1.6 - (f / 4) * Math.PI * 2) * 1.3 * ((sx - 8) / 7));
    r.px(sx, sy, "#fff27a");
    r.px(sx - 1, sy, "#ffd84a");
    r.px(sx + 1, sy, "#ffd84a");
    r.px(sx, sy - 1, "#ffd84a");
    r.px(sx, sy + 1, "#ffd84a");
    // beacon rays
    const rays = [
      [1, 2],
      [13, 2],
      [0, 5],
      [14, 4],
    ][f];
    r.px(rays[0], rays[1], "#bfffe8");
  } else {
    // furled flag hanging along the pole
    const flag = new Raster(16, 32);
    for (let y = 9; y < 19; y++) {
      flag.px(8, y, y % 3 === 0 ? "#8a6a60" : "#6a4a48");
      if (y < 17) flag.px(9, y, "#4a3038");
    }
    r.stamp(flag);
  }
  return r;
}

// ---- portal --------------------------------------------------------------------------------------------------
function portal(f: number, locked: boolean): Raster {
  const W = 32;
  const H = 48;
  const r = new Raster(W, H);
  const cx = 15.5;
  const cy = 22;
  const RX = 14;
  const RY = 21;
  const rx = 10.5;
  const ry = 17;
  const phase = (f / 8) * TAU;
  const swirl = locked
    ? ["#4a4a5e", "#3a3a4e", "#2e2e40", "#232334", "#1c1c2a"]
    : ["#ffffff", "#8ff8ff", "#ff7ae0", "#9a3ad8", "#3a1a78"];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const nx = (x + 0.5 - cx) / RX;
      const ny = (y + 0.5 - cy) / RY;
      const d = Math.sqrt(nx * nx + ny * ny);
      if (d > 1) continue;
      const ix = (x + 0.5 - cx) / rx;
      const iy = (y + 0.5 - cy) / ry;
      const di = Math.sqrt(ix * ix + iy * iy);
      if (di <= 1) {
        // swirl
        const a = Math.atan2(iy, ix);
        const v = Math.sin(3 * a + 7 * di - phase * (locked ? 0 : 1));
        let c: string;
        if (di < 0.18 && !locked) c = swirl[0];
        else if (v > 0.6) c = di < 0.5 ? swirl[0] : swirl[1];
        else if (v > 0.05) c = swirl[2];
        else if (v > -0.5) c = swirl[3];
        else c = swirl[4];
        if (locked && hash2(x, y, f) > 0.92) c = "#5a5a72";
        r.px(x, y, c);
      } else {
        // ring stone/metal with lit top-left
        const lit = -(nx * 0.6 + ny * 0.8);
        const ring = locked ? ["#9a98a8", "#6e6c80", "#4a4858", "#2e2c3a"] : ["#e8d8ff", "#a890e0", "#6a54a8", "#3a2a6a"];
        let c = lit > 0.5 ? ring[0] : lit > 0 ? ring[1] : lit > -0.5 ? ring[2] : ring[3];
        if (di < 1.12) c = ring[3];
        r.px(x, y, c);
      }
    }
  // rune lights around the ring
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + Math.PI / 8;
    const x = Math.round(cx + Math.cos(a) * (RX - 1.6) - 0.5);
    const y = Math.round(cy + Math.sin(a) * (RY - 1.6) - 0.5);
    const lit = !locked && (k + f) % 4 === 0;
    r.px(x, y, locked ? "#3a3a4a" : lit ? "#ffffff" : "#5ae0ff");
  }
  // pedestal
  const ped = locked ? ["#8a8898", "#6a6878", "#4a4858", "#2e2c3a"] : ["#d8d0f0", "#9a90c0", "#6a6090", "#3a3460"];
  r.box(6, 41, 20, 6, ped, 1);
  r.rect(9, 43, 14, 1, locked ? "#4a4858" : f % 2 ? "#ff7ae0" : "#5ae0ff");
  r.outline();
  return r;
}

// ---- ship ----------------------------------------------------------------------------------------------------
function ship(frame: number): Raster {
  const r = new Raster(64, 40);
  const crashed = frame === 0;
  const flying = frame >= 2;
  const dy = crashed ? 3 : flying ? -2 : 0;
  const hull = ["#ffffff", "#e4e8f2", "#b4bcd0", "#7a8098"];
  const orange = ["#ffd8a0", "#ffa040", "#e8641e", "#9a3418"];
  // landing legs
  if (!flying) {
    const legs = new Raster(64, 40);
    legs.line(22, 28 + dy, 18, 37, "#8a94b0", 2);
    legs.line(44, 28 + dy, 48, 37, "#8a94b0", 2);
    legs.rect(15, 37, 6, 2, "#5a6480");
    legs.rect(46, 37, 6, 2, "#5a6480");
    if (crashed) legs.rect(46, 35, 6, 2, "#5a6480"); // bent leg
    r.stamp(legs);
  }
  // fins
  const fins = new Raster(64, 40);
  if (!crashed) fins.poly([[13, 17 + dy], [7, 6 + dy], [12, 6 + dy], [22, 17 + dy]], orange);
  else fins.poly([[13, 17 + dy], [10, 11 + dy], [16, 9 + dy], [22, 17 + dy]], orange); // snapped fin
  fins.poly([[13, 29 + dy], [6, 36 + dy], [12, 36 + dy], [22, 29 + dy]], orange);
  r.stamp(fins);
  // nozzle
  const noz = new Raster(64, 40);
  noz.box(7, 19 + dy, 6, 10, ["#c8d0e0", "#8a94b0", "#5a6480", "#3e4560"], 1);
  r.stamp(noz);
  // hull
  const body = new Raster(64, 40);
  body.fillShaded(
    (x, y) => {
      const nx = (x - 32) / 21;
      const ny = (y - (23.5 + dy)) / 8.5;
      const tail = nx * nx + ny * ny <= 1 && x < 46;
      const nose = x >= 44 && x <= 60 && Math.abs(y - (23.5 + dy)) <= 8.5 * (1 - (x - 44) / 16) ** 0.75;
      return tail || nose;
    },
    11,
    15 + dy,
    50,
    17,
    hull,
    { hi: 0.04 },
  );
  // stripe
  for (let x = 11; x < 62; x++)
    for (let y = 25 + dy; y < 28 + dy; y++) if (body.get(x, y)) body.px(x, y, y === 25 + dy ? orange[1] : orange[2]);
  // portholes
  for (const px of [24, 31]) {
    body.ell(px, 21 + dy, 1.6, 1.6, ["#e8faff", "#8fdcff", "#3a8ad0", "#2a4a90"]);
  }
  // nose cone tint
  for (let x = 53; x < 62; x++) for (let y = 14; y < 34; y++) if (body.get(x, y)) body.px(x, y, x > 57 ? orange[2] : orange[1]);
  r.stamp(body);
  // cockpit dome
  const dome = new Raster(64, 40);
  dome.fillShaded(
    (x, y) => ((x - 41) / 7.5) ** 2 + ((y - (16 + dy)) / 6) ** 2 <= 1 && y <= 17 + dy,
    33.5,
    10 + dy,
    15,
    8,
    ["#ffffff", "#9ae8ff", "#3aa0e0", "#1e5aa8"],
    { hi: 0.12 },
  );
  if (crashed) {
    dome.line(38, 12 + dy, 41, 15 + dy, "#e8faff");
    dome.line(41, 15 + dy, 44, 13 + dy, "#e8faff");
  }
  r.stamp(dome);
  if (crashed) {
    // dents and scorch
    for (const [x, y] of [
      [20, 19],
      [21, 20],
      [36, 28],
      [37, 28],
      [48, 20],
    ] as [number, number][])
      r.onto(x, y + dy, hull[3]);
    for (let i = 0; i < 18; i++) {
      const x = 12 + Math.floor(hash2(i, 1, 3) * 40);
      const y = 18 + dy + Math.floor(hash2(i, 2, 3) * 12);
      if (r.get(x, y) && r.get(x, y) !== INK) r.px(x, y, hash2(i, 3, 3) > 0.5 ? "#4a4458" : "#6a6478");
    }
    // smoke puffs
    const smoke = new Raster(64, 40);
    smoke.ell(16, 7, 3.5, 3, ["#c8c4d0", "#a8a4b4", "#86829a", "#5e5a72"]);
    smoke.ell(21, 4, 2.6, 2.4, ["#c8c4d0", "#a8a4b4", "#86829a", "#5e5a72"]);
    smoke.ell(25, 2, 1.8, 1.6, ["#c8c4d0", "#a8a4b4", "#86829a", "#5e5a72"]);
    r.stamp(smoke);
    // sparks
    r.px(30, 13, "#fff27a");
    r.px(31, 12, "#ffa040");
    r.px(51, 15, "#fff27a");
  }
  if (flying) {
    const flame = new Raster(64, 40);
    const len = frame === 2 ? 7 : 5;
    flame.poly([[7, 19 + dy], [7 - len, 24 + dy], [7, 29 + dy]], ["#ffffff", "#ffe46a", "#ff8a2a", "#e8341e"]);
    flame.rect(4, 22 + dy, 3, 4, "#ffe46a");
    flame.rect(5, 23 + dy, 2, 2, "#ffffff");
    r.stamp(flame, { outline: null });
  }
  return r;
}

// ---- moving platform / crumble / bridge ----------------------------------------------------------------------
function movingPlatform(world: number): Raster {
  const r = new Raster(48, 10);
  const pal = [
    { top: ["#ffffff", "#e0e6f2", "#a8b4cc", "#5a6480"], body: "#7884a4", dark: "#3e4560", acc: "#5affd8" },
    { top: ["#e8ffd8", "#86f2b4", "#1fa883", "#136a5a"], body: "#9c4f73", dark: "#40204e", acc: "#ff8ad8" },
    { top: ["#ffffff", "#f4fbff", "#bfeaff", "#7cc4f0"], body: "#4a90d0", dark: "#2a5390", acc: "#e8ffff" },
    { top: ["#ffe0a0", "#6a4050", "#4a2a36", "#2f1c29"], body: "#2f1c29", dark: "#140a10", acc: "#ff7a2a" },
  ][world];
  for (let y = 0; y < 8; y++)
    for (let x = 1; x < 47; x++) {
      if ((x === 1 || x === 46) && (y === 0 || y === 7)) continue;
      let c = pal.body;
      if (y === 0) c = pal.top[1];
      else if (y === 1) c = pal.top[2];
      else if (y === 2 && world !== 3) c = pal.top[3];
      else if (y >= 6) c = pal.dark;
      if (world === 0 && y === 4 && (x < 7 || x > 40)) c = (x >> 1) % 2 ? "#ffcc3a" : "#2a2440";
      if (world === 3 && y === 4) c = x % 5 === 2 ? "#ffd04a" : "#ff6a1a";
      if (world === 2 && (x + y * 2) % 9 === 0 && y > 2) c = "#bfeaff";
      if (world === 1 && y > 2 && hash2(x, y, 9) > 0.8) c = "#6e3366";
      r.px(x, y, c);
    }
  r.px(2, 0, pal.top[0]);
  r.px(3, 0, pal.top[0]);
  // thrusters / underside detail
  for (const tx of [10, 37]) {
    r.rect(tx, 8, 3, 1, pal.dark);
    r.px(tx + 1, 9, pal.acc);
  }
  if (world === 0) for (let x = 14; x < 34; x += 4) r.px(x, 4, "#5affd8");
  if (world === 1) for (const vx of [6, 22, 41]) r.px(vx, 8, "#1fa883");
  r.outline();
  return r;
}

function crumble(f: number): Raster {
  const r = new Raster(16, 10);
  const tones = ["#ffe8b0", "#e4b070", "#b07a48", "#6a4430"];
  const pieces: [number, number, number, number][] =
    f < 2
      ? [[1, 1, 14, 7]]
      : [
          [0, 2, 5, 6],
          [6, 1, 4, 6],
          [11, 3, 5, 5],
        ];
  const fill = new Raster(16, 10);
  for (const [x, y, w, h] of pieces) fill.box(x, y, w, h, tones, 1);
  if (f >= 1) {
    fill.line(7, 1, 6, 4, tones[3]);
    fill.line(6, 4, 8, 7, tones[3]);
    fill.line(11, 2, 12, 5, tones[3]);
  }
  for (let x = 3; x < 14; x += 4) fill.onto(x, 3, tones[2]);
  r.stamp(fill);
  if (f === 2) {
    r.px(3, 9, tones[2]);
    r.px(10, 8, tones[2]);
    r.px(13, 9, tones[3]);
  }
  return r;
}

function bridge(f: number): Buf {
  const b = new Buf(16, 6);
  if (f === 0) {
    for (let x = 0; x < 16; x++) {
      b.set(x, 0, "#ffffff");
      b.set(x, 1, "#bff8ff");
      for (let y = 2; y < 5; y++) b.set(x, y, (x + y) % 4 === 0 ? "#bff8ff" : "#4ad8f8", 220);
      b.set(x, 5, "#2a8ad0", 220);
    }
  } else {
    for (let x = 0; x < 16; x += 2) {
      b.set(x, 0, "#8ff0ff", 150);
      b.set(x + 1, 5, "#4ad8f8", 110);
    }
  }
  return b;
}

// ---- hazards -------------------------------------------------------------------------------------------------
function icicle(f: number): Raster {
  const r = new Raster(8, 16);
  const tones = ["#ffffff", "#d8f6ff", "#7cc4f0", "#3a7ac8"];
  if (f < 2) {
    const ice = new Raster(8, 16);
    ice.poly([[0.5, 0], [7.5, 0], [4.2, 15]], tones, { hi: 0.04 });
    ice.px(2, 1, "#ffffff");
    ice.px(2, 2, "#ffffff");
    ice.px(3, 4, "#ffffff");
    r.stamp(ice, { dy: f === 1 ? 0 : 0 });
    if (f === 1) {
      // falling: motion ticks above
      r.px(1, 0, "#bfeaff");
      r.px(6, 0, "#bfeaff");
    }
  } else {
    const sh = new Raster(8, 16);
    sh.poly([[0, 15], [2, 11], [3, 15]], tones);
    sh.poly([[3, 15], [5, 10], [7, 15]], tones);
    sh.px(1, 9, tones[1]);
    sh.px(6, 8, tones[0]);
    sh.px(4, 7, tones[2]);
    r.stamp(sh);
  }
  return r;
}

function meteor(f: number): Raster {
  const r = new Raster(16, 16);
  const fire = ["#ffffff", "#fff27a", "#ff9a2a", "#e8341e"];
  const trail = new Raster(16, 16);
  const len = [0, 1, 0][f];
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      // a cone from the top-left corner widening towards the rock
      const t = (x + y) / 2 / 10;
      if (t < 0.05 + len * 0.05 || t > 1.05) continue;
      const off = Math.abs(x - y);
      const hw = 1 + t * 4.2 + (hash2(x, y, f) > 0.8 ? 1 : 0);
      if (off > hw) continue;
      const core = off < hw * 0.45;
      const c = t > 0.7 ? (core ? fire[0] : fire[1]) : t > 0.4 ? (core ? fire[1] : fire[2]) : core ? fire[2] : fire[3];
      trail.px(x, y, c);
    }
  r.stamp(trail, { outline: "#c2361f", inner: null });
  const rock = new Raster(16, 16);
  rock.ell(10.5, 10.5, 4, 4, ["#ffd0a0", "#a8584a", "#6a3036", "#3a1a24"], { hi: 0.1 });
  r.stamp(rock);
  // glowing seams on the rock
  r.px(9, 11, "#ff9a2a");
  r.px(10, 12, "#ffd04a");
  r.px(12, 9, "#ff9a2a");
  if (f === 1) r.px(2, 5, "#fff27a");
  if (f === 2) r.px(5, 1, "#ffffff");
  return r;
}

function meteorWarning(f: number): Buf {
  const b = new Buf(16, 8);
  const c = f === 0 ? "#ff3a4a" : "#ffa0a8";
  for (let a = 0; a < 64; a++) {
    const ang = (a / 64) * TAU;
    b.set(Math.round(7.5 + Math.cos(ang) * 7), Math.round(3.5 + Math.sin(ang) * 3), c, 230);
  }
  b.set(7, 3, c);
  b.set(8, 3, c);
  b.set(7, 4, c);
  b.set(8, 4, c);
  for (const x of [3, 12]) b.set(x, 4, c, 180);
  return b;
}

function flame(f: number): Raster {
  const r = new Raster(16, 32);
  // vent
  const vent = new Raster(16, 32);
  vent.box(1, 26, 14, 6, ["#8a6a70", "#5a4048", "#3e2a32", "#22141c"], 1);
  vent.rect(4, 26, 8, 2, f === 4 ? "#ff6a1a" : "#ffd04a");
  vent.rect(3, 27, 1, 1, "#3e2a32");
  if (f === 4) vent.px(7, 27, "#ffd04a");
  r.stamp(vent);
  if (f < 4) {
    const fire = new Raster(16, 32);
    const tones = ["#ffffff", "#fff27a", "#ff9a2a", "#e8341e"];
    for (let y = 1; y < 27; y++) {
      const t = y / 26;
      const wob = Math.round(Math.sin(y * 0.7 + f * 1.6) * 1.2 * (1 - t));
      const hw = 1.5 + t * 3.8 + (hash2(y, f, 3) > 0.7 ? 1 : 0);
      for (let x = 0; x < 16; x++) {
        const dx = x + 0.5 - (8 + wob);
        if (Math.abs(dx) > hw) continue;
        const k = Math.abs(dx) / hw;
        let c = k < 0.3 ? tones[0] : k < 0.6 ? tones[1] : k < 0.85 ? tones[2] : tones[3];
        if (y < 5 && c === tones[0]) c = tones[1];
        fire.px(x, y, c);
      }
    }
    // embers
    fire.px(3 + f, 2 + ((f * 5) % 7), "#fff27a");
    fire.px(12 - f, 6 + ((f * 3) % 5), "#ff9a2a");
    r.stamp(fire, { outline: null, dy: 0 });
  }
  return r;
}

function updraft(f: number): Buf {
  const b = new Buf(16, 16);
  const shift = [0, 5, 11][f];
  for (let k = 0; k < 7; k++) {
    const x = Math.floor(hash2(k, 1, 21) * 14) + 1;
    const y0 = Math.floor(hash2(k, 2, 21) * 16);
    const y = (((y0 - shift) % 16) + 16) % 16;
    const big = k % 3 === 0;
    b.set(x, y, "#e0c0ff", 200);
    b.set(x, (y + 1) % 16, "#a070ff", 150);
    if (big) {
      b.set(x - 1, (y + 1) % 16, "#a070ff", 120);
      b.set(x + 1, (y + 1) % 16, "#a070ff", 120);
    }
  }
  // faint swirl streaks
  for (let y = 0; y < 16; y++) {
    const x = Math.round(8 + Math.sin(((y + shift) / 16) * TAU) * 5);
    if (b.alpha(x, y) === 0) b.set(x, y, "#8a5ae0", 70);
  }
  return b;
}

// ---- particles -----------------------------------------------------------------------------------------------
function particles(): Buf {
  const P: { rows: string[]; pal: Record<string, string> }[] = [
    { rows: ["........", "..aa....", ".abba...", ".abbba..", "..abba..", "...aa...", "........", "........"], pal: { a: "#c8b8a8", b: "#e8dccc" } },
    { rows: ["...w....", "...w....", "..yww...", "wwwwwww.", "..wwy...", "...w....", "...w....", "........"], pal: { w: "#ffffff", y: "#fff27a" } },
    { rows: ["........", "...o....", "..oyo...", ".oyway..", "..oyo...", "...r....", "........", "........"], pal: { o: "#ff8a2a", y: "#ffd04a", w: "#ffffff", r: "#e8341e", a: "#ffd04a" } },
    { rows: ["...w....", ".w.w.w..", "..www...", "wwwbwww.", "..www...", ".w.w.w..", "...w....", "........"], pal: { w: "#ffffff", b: "#bfeaff" } },
    { rows: ["...w....", "..wc....", "..ccb...", ".cccb...", ".ccbb...", "..cb....", "...b....", "........"], pal: { w: "#ffffff", c: "#5ae0ff", b: "#2a7ad8" } },
    { rows: ["...y....", "...y....", "..yyy...", "yyywyyy.", ".yyyyy..", ".yy.yy..", ".y...y..", "........"], pal: { y: "#ffd84a", w: "#ffffff" } },
    { rows: ["........", "..ggg...", ".gllgg..", ".glllg..", ".gllgg..", "..ggg...", "........", "........"], pal: { g: "#7a7088", l: "#a8a0b4" } },
    { rows: ["........", "...m....", "..mvm...", ".mvwvm..", "..mvm...", "...m....", "........", "........"], pal: { m: "#8a3ae0", v: "#d07aff", w: "#ffffff" } },
  ];
  const frames = P.map(({ rows, pal }) => {
    const b = new Buf(8, 8);
    rows.forEach((row, y) => row.split("").forEach((ch, x) => pal[ch] && b.set(x, y, pal[ch])));
    return b;
  });
  return strip(frames);
}

// ---- signs / markers -----------------------------------------------------------------------------------------
function signArrow(): Raster {
  const r = new Raster(16, 16);
  const wood = ["#ffd8a0", "#d0904e", "#a0623a", "#6a3a2a"];
  const post = new Raster(16, 16);
  post.box(6, 9, 3, 7, wood, 0);
  r.stamp(post);
  const board = new Raster(16, 16);
  board.poly([[0.5, 2], [10, 2], [15, 5.5], [10, 9], [0.5, 9]], wood, { flat: false });
  r.stamp(board);
  // neon arrow glyph
  const g = "#5affd8";
  r.rect(3, 5, 6, 1, g);
  r.px(8, 4, g);
  r.px(9, 5, g);
  r.px(8, 6, g);
  r.px(3, 4, "#bfffe8");
  return r;
}

function marker(f: number): Raster {
  const r = new Raster(16, 16);
  const tones = [
    ["#ffffff", "#fff27a", "#ffc02a", "#c87a1a"],
    ["#ffffff", "#ffffa0", "#ffd84a", "#e8961e"],
    ["#ffffff", "#ffffff", "#fff27a", "#ffc02a"],
  ][f];
  const dy = [0, 1, 2][f];
  const a = new Raster(16, 16);
  a.poly([[2, 3 + dy], [14, 3 + dy], [8, 12 + dy]], tones, { hi: 0.06 });
  r.stamp(a);
  if (f === 2) {
    r.px(1, 1, "#ffffff");
    r.px(14, 1, "#fff27a");
  }
  return r;
}

// ---- registration --------------------------------------------------------------------------------------------
export function registerItems(scene: Phaser.Scene) {
  sheet(scene, "crystal", crystalFrames());
  addAnim(scene, "crystal-spin", "crystal", [0, 1, 2, 3, 4, 5], 10);
  if (!scene.textures.exists("crystal-big")) {
    const big = crystal(16, 20, 0.35, CRYSTAL_MAG, true);
    big.px(1, 2, "#ffffff");
    big.px(14, 4, "#fff27a");
    sheet(scene, "crystal-big", [big]);
  }
  sheet(scene, "heart", [heart(false), heart(true)]);
  addAnim(scene, "heart-beat", "heart", [0, 1], 3);

  for (const k of ["shield", "jet", "magnet", "boots"] as const) {
    sheet(scene, `pu-${k}`, [0, 1, 2, 3].map((f) => powerup(k, f)));
    addAnim(scene, `pu-${k}-bob`, `pu-${k}`, [0, 1, 2, 3], 6);
  }

  sheet(scene, "checkpoint", [checkpoint(false, 0), ...[0, 1, 2, 3].map((f) => checkpoint(true, f))]);
  addAnim(scene, "checkpoint-off", "checkpoint", [0], 1);
  addAnim(scene, "checkpoint-on", "checkpoint", [1, 2, 3, 4], 8);

  sheet(scene, "portal", [...[0, 1, 2, 3, 4, 5, 6, 7].map((f) => portal(f, false)), portal(0, true)]);
  sheet(scene, "portal-locked", [portal(0, true)]);
  addAnim(scene, "portal-swirl", "portal", [0, 1, 2, 3, 4, 5, 6, 7], 12);
  addAnim(scene, "portal-locked", "portal", [8], 1);

  sheet(scene, "ship", [ship(0), ship(1), ship(2), ship(3)]);
  addAnim(scene, "ship-fly", "ship", [2, 3], 12);

  sheet(scene, "platform", [0, 1, 2, 3].map(movingPlatform));
  sheet(scene, "crumble", [0, 1, 2].map(crumble));
  addAnim(scene, "crumble-shake", "crumble", [1, 2], 10, 0);
  addBufSheet(scene, "bridge", strip([bridge(0), bridge(1)]), 16, 6);

  sheet(scene, "icicle", [0, 1, 2].map(icicle));
  sheet(scene, "meteor", [0, 1, 2].map(meteor));
  addAnim(scene, "meteor-burn", "meteor", [0, 1, 2], 12);
  addBufSheet(scene, "meteor-warning", strip([meteorWarning(0), meteorWarning(1)]), 16, 8);
  addAnim(scene, "meteor-warning-blink", "meteor-warning", [0, 1], 6);
  sheet(scene, "flame", [0, 1, 2, 3, 4].map(flame));
  addAnim(scene, "flame-jet", "flame", [0, 1, 2, 3], 12);
  addAnim(scene, "flame-off", "flame", [4], 1);
  addBufSheet(scene, "updraft", strip([0, 1, 2].map(updraft)), 16, 16);
  addAnim(scene, "updraft-rise", "updraft", [0, 1, 2], 8);

  addBufSheet(scene, "particles", particles(), 8, 8);
  sheet(scene, "sign-arrow", [signArrow()]);
  sheet(scene, "marker", [0, 1, 2].map(marker));
  addAnim(scene, "marker-pulse", "marker", [0, 1, 2, 1], 6);
}

export { toBuf };
