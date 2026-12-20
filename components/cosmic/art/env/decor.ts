// Cosmic Run — decorative, non-colliding props (32×32 frames, standing on the frame's bottom row).

import type * as Phaser from "phaser";
import { Raster, registerRasters } from "../chars/raster";
import { Buf, hash2, type WorldId } from "./common";

const TAU = Math.PI * 2;
type T4 = [string, string, string, string];

const STONE_LOST: T4 = ["#e0a0c8", "#a06aa8", "#6e4686", "#40285a"];
const STONE_ICE: T4 = ["#ffffff", "#b8d4f0", "#7a9ccc", "#3e5a90"];
const STONE_LAVA: T4 = ["#7a4a50", "#4e2c36", "#341c26", "#1c0e16"];
const STEEL: T4 = ["#ffffff", "#c8d0e0", "#8a94b0", "#4a5270"];

function rock(r: Raster, cx: number, w: number, h: number, t: T4, seed = 1) {
  const p = new Raster(32, 32);
  p.ell(cx, 32 - h / 2, w / 2, h / 2, t, { hi: 0.08 });
  for (let i = 0; i < 6; i++) {
    const x = Math.round(cx - w / 3 + hash2(seed, i, 1) * (w * 0.66));
    const y = Math.round(32 - h * 0.25 - hash2(seed, i, 2) * h * 0.5);
    p.onto(x, y, t[3]);
  }
  for (let x = 0; x < 32; x++) if (p.get(x, 31)) p.px(x, 31, t[3]);
  r.stamp(p);
}

function crystals(r: Raster, specs: [number, number, number, number][], t: T4) {
  // [x, baseY, width, height, lean]
  for (const [x, w, h, lean] of specs) {
    const p = new Raster(32, 32);
    p.poly(
      [
        [x - w / 2, 32],
        [x - w / 2 + lean * 0.5, 32 - h * 0.75],
        [x + lean, 32 - h],
        [x + w / 2 + lean * 0.5, 32 - h * 0.75],
        [x + w / 2, 32],
      ],
      t,
      { hi: 0.05 },
    );
    // facet line
    for (let y = 32 - Math.round(h * 0.75); y < 32; y++) p.onto(Math.round(x + lean * 0.3), y, t[2]);
    p.onto(Math.round(x + lean - 1), 32 - h + 2, "#ffffff");
    r.stamp(p);
  }
}

function mushroom(r: Raster, cx: number, stemH: number, capR: number, cap: T4, spots: string, glow = false) {
  const stem = new Raster(32, 32);
  stem.box(cx - 1, 32 - stemH, 3, stemH, ["#fff8e8", "#f0e0c8", "#c8b098", "#8a7068"], 0);
  r.stamp(stem);
  const c = new Raster(32, 32);
  const top = 32 - stemH - capR;
  c.fillShaded((x, y) => ((x - cx - 0.5) / capR) ** 2 + ((y - (top + capR)) / capR) ** 2 <= 1 && y < top + capR, cx - capR, top, capR * 2 + 1, capR, cap, { hi: 0.06 });
  c.onto(cx - 2, top + 2, spots);
  c.onto(cx + 2, top + 1, spots);
  c.onto(cx + 1, top + 3, spots);
  r.stamp(c);
  if (glow) {
    r.px(cx - capR - 1, top + capR - 2, spots);
    r.px(cx + capR + 2, top + 1, spots);
  }
}

function flower(r: Raster, cx: number, h: number, petals: T4, center: string, stem = "#1fa883") {
  const s = new Raster(32, 32);
  for (let y = 32 - h; y < 32; y++) s.px(cx + (y % 6 === 0 ? 1 : 0), y, stem);
  s.px(cx - 1, 32 - Math.round(h * 0.45), stem);
  s.px(cx - 2, 32 - Math.round(h * 0.45) - 1, "#86f2b4");
  s.px(cx + 2, 32 - Math.round(h * 0.3), stem);
  s.px(cx + 3, 32 - Math.round(h * 0.3) - 1, "#86f2b4");
  r.stamp(s);
  const p = new Raster(32, 32);
  const fy = 32 - h - 2;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU - Math.PI / 2;
    p.ell(cx + 0.5 + Math.cos(a) * 2.4, fy + Math.sin(a) * 2.4, 1.8, 1.8, petals);
  }
  p.ell(cx + 0.5, fy, 1.3, 1.3, center);
  r.stamp(p);
}

function pine(r: Raster, cx: number, h: number, leaf: T4, snow: boolean) {
  const trunk = new Raster(32, 32);
  trunk.box(cx - 1, 28, 3, 4, ["#a07050", "#7a4a3a", "#5a3428", "#3a2020"], 0);
  r.stamp(trunk);
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const t = new Raster(32, 32);
    const tierTop = 32 - h + i * Math.round(h / 4.5);
    const tierBot = tierTop + Math.round(h / 2.6);
    const hw = 3 + i * 2.6;
    t.poly([[cx + 0.5, tierTop], [cx + 0.5 + hw, tierBot], [cx + 0.5 - hw, tierBot]], leaf, { hi: 0.04 });
    if (snow) {
      for (let x = 0; x < 32; x++)
        for (let y = tierTop; y <= tierBot; y++) {
          if (!t.get(x, y)) continue;
          if (!t.get(x, y - 1) || !t.get(x, y - 2)) t.px(x, y, !t.get(x, y - 1) ? "#ffffff" : "#d8f0ff");
        }
      for (let x = 0; x < 32; x++) if (t.get(x, tierBot) && x % 3 === 0) t.px(x, tierBot, "#ffffff");
    }
    r.stamp(t);
  }
}

function fern(r: Raster, cx: number, t: T4) {
  const p = new Raster(32, 32);
  const fronds: [number, number][] = [
    [-1, 12],
    [1, 13],
    [-0.35, 16],
    [0.45, 11],
    [-0.75, 8],
  ];
  for (const [dir, len] of fronds) {
    for (let i = 0; i < len; i++) {
      const y = 31 - i;
      const x = Math.round(cx + (dir * (i * i)) / (len * 1.3));
      p.px(x, y, t[2]);
      p.px(x + 1, y, t[3]);
      if (i % 2 === 0 && i > 2 && i < len - 1) {
        p.px(x - 1, y, t[1]);
        p.px(x - 2, y - 1, t[1]);
        p.px(x + 2, y, t[2]);
        p.px(x + 3, y - 1, t[2]);
      }
    }
    const tipX = Math.round(cx + (dir * (len - 1) * (len - 1)) / (len * 1.3));
    p.px(tipX, 31 - len, t[0]);
    p.px(tipX, 32 - len, t[1]);
  }
  r.stamp(p, { outline: "#0e3a36", inner: null });
}

function tufts(r: Raster, t: T4, flowers: string[]) {
  const p = new Raster(32, 32);
  for (let i = 0; i < 9; i++) {
    const x = 4 + i * 3;
    const h = 2 + Math.floor(hash2(i, 3, 5) * 5);
    for (let y = 0; y < h; y++) p.px(x + (y === h - 1 && i % 2 ? 1 : 0), 31 - y, y === h - 1 ? t[0] : y > h - 3 ? t[1] : t[2]);
  }
  flowers.forEach((c, i) => {
    const x = 8 + i * 9;
    p.px(x, 25, c);
    p.px(x - 1, 26, c);
    p.px(x + 1, 26, c);
    p.px(x, 27, c);
    p.px(x, 26, "#fff27a");
    for (let y = 28; y < 32; y++) p.px(x, y, t[2]);
  });
  r.stamp(p);
}

// ---------------------------------------------------------------------------------------------------------------
function academyDecor(): Raster[] {
  const out: Raster[] = [];
  // 0 radar dish
  {
    const r = new Raster(32, 32);
    const base = new Raster(32, 32);
    base.box(10, 26, 12, 6, STEEL, 1);
    base.box(14, 17, 4, 10, STEEL, 0);
    r.stamp(base);
    const dish = new Raster(32, 32);
    dish.fillShaded((x, y) => ((x - 15) / 10) ** 2 + ((y - 9) / 7) ** 2 <= 1 && x + y * 0.4 < 22, 5, 2, 20, 14, STEEL, { hi: 0.05 });
    r.stamp(dish);
    r.line(12, 9, 20, 4, STEEL[3]);
    r.px(21, 3, "#ff4a5a");
    out.push(r);
  }
  // 1 console terminal
  {
    const r = new Raster(32, 32);
    const body = new Raster(32, 32);
    body.box(6, 14, 20, 18, ["#e0e6f2", "#a8b4cc", "#7884a4", "#3e4560"], 1);
    r.stamp(body);
    r.rect(9, 17, 14, 8, "#0e1a30");
    for (let x = 10; x < 22; x++) r.px(x, 19 + Math.round(Math.sin(x * 0.9) * 1.5), "#5affd8");
    r.rect(10, 23, 5, 1, "#ffcc3a");
    for (const [x, c] of [
      [10, "#ff4a5a"],
      [14, "#5affd8"],
      [18, "#ffcc3a"],
    ] as [number, string][])
      r.px(x, 28, c);
    out.push(r);
  }
  // 2 academy notice board
  {
    const r = new Raster(32, 32);
    const posts = new Raster(32, 32);
    posts.box(6, 20, 3, 12, STEEL, 0);
    posts.box(23, 20, 3, 12, STEEL, 0);
    r.stamp(posts);
    const board = new Raster(32, 32);
    board.box(3, 8, 26, 14, ["#5a7aff", "#3a5ae0", "#2a3aa8", "#1a2070"], 1);
    r.stamp(board);
    // star logo + text lines
    for (const [x, y] of [
      [8, 11],
      [7, 12],
      [8, 12],
      [9, 12],
      [8, 13],
      [6, 12],
      [10, 12],
    ] as [number, number][])
      r.px(x, y, "#ffd84a");
    r.rect(12, 11, 13, 1, "#ffffff");
    r.rect(12, 14, 10, 1, "#bfd0ff");
    r.rect(6, 17, 18, 1, "#bfd0ff");
    out.push(r);
  }
  // 3 hazard cone
  {
    const r = new Raster(32, 32);
    const c = new Raster(32, 32);
    c.poly([[16, 17], [21, 30], [11, 30]], ["#ffe0b0", "#ff9a3a", "#e8641e", "#9a3418"]);
    c.rect(13, 24, 7, 2, "#ffffff");
    c.box(9, 30, 14, 2, ["#5a6480", "#3e4560", "#2a2f48", "#1a1e30"], 0);
    r.stamp(c);
    out.push(r);
  }
  // 4 cargo crate (steel)
  {
    const r = new Raster(32, 32);
    const c = new Raster(32, 32);
    c.box(8, 16, 16, 16, ["#ffffff", "#b8c4d8", "#8894b0", "#4a5270"], 0);
    c.line(9, 17, 22, 30, "#6b7590");
    c.line(22, 17, 9, 30, "#6b7590");
    c.rect(8, 23, 16, 2, "#ffcc3a");
    r.stamp(c);
    out.push(r);
  }
  // 5 lamp post
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    p.box(15, 8, 2, 22, STEEL, 0);
    p.box(12, 29, 8, 3, STEEL, 0);
    p.box(11, 5, 10, 4, STEEL, 1);
    r.stamp(p);
    r.rect(12, 9, 8, 1, "#bfffe8");
    r.px(13, 10, "#5affd8");
    r.px(18, 10, "#5affd8");
    out.push(r);
  }
  // 6 beacon antenna
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    p.box(13, 27, 6, 5, STEEL, 1);
    for (let y = 6; y < 27; y++) p.px(16, y, STEEL[2]);
    p.line(16, 12, 11, 17, STEEL[3]);
    p.line(16, 12, 21, 17, STEEL[3]);
    p.line(16, 20, 12, 25, STEEL[3]);
    p.line(16, 20, 20, 25, STEEL[3]);
    r.stamp(p);
    r.ell(16.5, 5, 2, 2, ["#ffffff", "#ff8a9a", "#ff3a4a", "#a81830"]);
    out.push(r);
  }
  // 7 grass & flowers
  {
    const r = new Raster(32, 32);
    tufts(r, ["#e8ffc0", "#a4ec6c", "#3aa860", "#1e6a3a"], ["#ff8ad8", "#ffffff", "#5ad8ff"]);
    out.push(r);
  }
  return out;
}

function lostDecor(shrooms: Buf | null, rockImg: Buf | null): Raster[] {
  const out: Raster[] = [];
  // 0 glowing mushroom cluster
  {
    const r = new Raster(32, 32);
    mushroom(r, 11, 7, 5, ["#d8fff0", "#5affc0", "#1ac090", "#0e6a60"], "#ffffff", true);
    mushroom(r, 21, 4, 4, ["#ffd8f8", "#ff7ae0", "#c03ab0", "#6a1a70"], "#ffffff");
    if (shrooms) {
      // SunnyLand shroom, recoloured to alien violet, tucked in front
      const b = shrooms.clone();
      for (let y = 0; y < b.h; y++)
        for (let x = 0; x < b.w; x++) {
          const c = b.getHex(x, y);
          if (!c) continue;
          const [R, G, B] = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
          const l = (R * 0.3 + G * 0.59 + B * 0.11) / 255;
          const ramp = ["#2a1440", "#6a2a90", "#b45ae0", "#f0b8ff", "#ffffff"];
          r.px(2 + x - 2, 32 - b.h + y, ramp[Math.min(4, Math.floor(l * 5))]);
        }
    }
    out.push(r);
  }
  // 1 bulb tulip (alien flower)
  {
    const r = new Raster(32, 32);
    flower(r, 10, 14, ["#ffe0f8", "#ff8ad8", "#d43ac0", "#7a1a7a"], "#fff27a");
    flower(r, 21, 9, ["#e0f8ff", "#7ad8ff", "#2a8ad0", "#1a4a90"], "#ffffff");
    out.push(r);
  }
  // 2 fern
  {
    const r = new Raster(32, 32);
    fern(r, 16, ["#e8ffd8", "#86f2b4", "#1fa883", "#136a5a"]);
    out.push(r);
  }
  // 3 purple boulder (SunnyLand rock recoloured, else painted)
  {
    const r = new Raster(32, 32);
    if (rockImg) {
      const ramp = STONE_LOST.slice().reverse();
      for (let y = 0; y < rockImg.h; y++)
        for (let x = 0; x < rockImg.w; x++) {
          const c = rockImg.getHex(x, y);
          if (!c) continue;
          const [R, G, B] = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
          const l = (R * 0.3 + G * 0.59 + B * 0.11) / 255;
          r.px(2 + x, 32 - rockImg.h + y, l < 0.16 ? "#1a1426" : ramp[Math.min(3, Math.floor(l * 4.2))]);
        }
      r.px(10, 32 - rockImg.h + 2, "#86f2b4");
      r.px(11, 32 - rockImg.h + 1, "#86f2b4");
    } else rock(r, 16, 22, 13, STONE_LOST, 3);
    out.push(r);
  }
  // 4 spiral vine plant
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    for (let i = 0; i < 60; i++) {
      const t = i / 60;
      const a = t * TAU * 1.6;
      const rad = 7 * (1 - t);
      const vx = Math.round(16 + Math.cos(a) * rad);
      const vy = Math.round(10 + Math.sin(a) * rad * 0.9 + t * 3);
      p.px(vx, vy, "#5ae0a0");
      p.px(vx, vy + 1, "#1fa883");
    }
    for (let y = 17; y < 32; y++) {
      p.px(16 + (y % 5 === 0 ? 1 : 0), y, "#5ae0a0");
      p.px(17 + (y % 5 === 0 ? 1 : 0), y, "#1fa883");
    }
    p.px(13, 26, "#86f2b4");
    p.px(12, 25, "#86f2b4");
    p.px(19, 22, "#86f2b4");
    p.px(20, 21, "#86f2b4");
    r.stamp(p, { outline: "#0e3a36", inner: null });
    r.px(16, 12, "#ff8ad8");
    out.push(r);
  }
  // 5 round alien bush with berries
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    const leaf: T4 = ["#d8ffd0", "#5ae0a0", "#1fa883", "#136a5a"];
    p.ell(10, 25, 7, 6, leaf);
    p.ell(21, 24, 8, 7, leaf);
    p.ell(16, 20, 6, 6, leaf);
    for (let x = 0; x < 32; x++) if (p.get(x, 31)) p.px(x, 31, leaf[3]);
    for (const [x, y] of [
      [9, 22],
      [19, 19],
      [23, 25],
      [14, 26],
    ] as [number, number][]) {
      p.px(x, y, "#ff4a8a");
      p.px(x, y - 1, "#ffc0d8");
    }
    r.stamp(p);
    out.push(r);
  }
  // 6 tall orb flower (glowing lantern plant)
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    for (let y = 8; y < 32; y++) p.px(16 + Math.round(Math.sin(y * 0.4) * 1), y, "#136a5a");
    p.ell(11, 27, 3, 1.5, ["#86f2b4", "#86f2b4", "#1fa883", "#136a5a"]);
    p.ell(21, 24, 3, 1.5, ["#86f2b4", "#86f2b4", "#1fa883", "#136a5a"]);
    r.stamp(p);
    const orb = new Raster(32, 32);
    orb.ell(16.5, 6, 4, 4, ["#ffffff", "#fff6a0", "#ffd84a", "#e8961e"], { hi: 0.15 });
    r.stamp(orb);
    r.px(10, 4, "#fff6a0");
    r.px(23, 7, "#fff6a0");
    out.push(r);
  }
  // 7 grass tufts with flowers
  {
    const r = new Raster(32, 32);
    tufts(r, ["#e8ffd8", "#86f2b4", "#1fa883", "#136a5a"], ["#ff8ad8", "#ffe36a", "#9ef0ff"]);
    out.push(r);
  }
  return out;
}

function frozenDecor(): Raster[] {
  const out: Raster[] = [];
  const ICE: T4 = ["#ffffff", "#bff4ff", "#5ad0f5", "#2a7ad0"];
  // 0 ice crystal cluster
  {
    const r = new Raster(32, 32);
    crystals(
      r,
      [
        [10, 6, 14, -2],
        [17, 7, 22, 1],
        [24, 5, 12, 2],
      ],
      ICE,
    );
    out.push(r);
  }
  // 1 snowy rock
  {
    const r = new Raster(32, 32);
    rock(r, 16, 22, 13, STONE_ICE, 5);
    for (let x = 6; x < 27; x++) {
      for (let y = 18; y < 32; y++) {
        const c = r.get(x, y);
        if (c && c !== "#1a1426") {
          r.px(x, y, "#ffffff");
          if (r.get(x, y + 1) && x % 4 !== 0) r.px(x, y + 1, "#d8f0ff");
          break;
        }
      }
    }
    out.push(r);
  }
  // 2 frozen pine
  {
    const r = new Raster(32, 32);
    pine(r, 15, 30, ["#7ab0d8", "#3a7aa8", "#24587a", "#163a58"], true);
    out.push(r);
  }
  // 3 snow drift
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    p.ell(11, 30, 9, 5, ["#ffffff", "#f4fbff", "#c8e4fa", "#8ab4e0"]);
    p.ell(22, 30, 8, 4, ["#ffffff", "#f4fbff", "#c8e4fa", "#8ab4e0"]);
    for (let x = 0; x < 32; x++) for (let y = 32; y < 33; y++) p.px(x, y, null);
    r.stamp(p);
    r.px(8, 27, "#ffffff");
    r.px(20, 28, "#bfeaff");
    out.push(r);
  }
  // 4 ice spire
  {
    const r = new Raster(32, 32);
    crystals(r, [[16, 8, 30, 0]], ["#ffffff", "#d8f6ff", "#8fcff5", "#4a8cd0"]);
    out.push(r);
  }
  // 5 frozen shrub with frost
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    const br = "#5a7aa8";
    for (const [x1, y1] of [
      [8, 16],
      [12, 12],
      [16, 10],
      [20, 13],
      [24, 17],
    ] as [number, number][])
      p.line(16, 31, x1, y1, br);
    p.line(12, 20, 9, 18, br);
    p.line(20, 21, 23, 19, br);
    r.stamp(p);
    for (const [x, y] of [
      [8, 15],
      [12, 11],
      [16, 9],
      [20, 12],
      [24, 16],
      [9, 17],
      [23, 18],
    ] as [number, number][]) {
      r.px(x, y, "#ffffff");
      r.px(x, y + 1, "#bfeaff");
    }
    out.push(r);
  }
  // 6 glowing blue crystals (small)
  {
    const r = new Raster(32, 32);
    crystals(
      r,
      [
        [13, 4, 9, -1],
        [18, 5, 12, 1],
      ],
      ["#ffffff", "#9ef0ff", "#3ac4f0", "#1a5aa8"],
    );
    r.px(9, 21, "#9ef0ff");
    r.px(23, 18, "#ffffff");
    r.px(21, 24, "#9ef0ff");
    out.push(r);
  }
  // 7 friendly snow-alien (three snowballs + antenna)
  {
    const r = new Raster(32, 32);
    const snow: T4 = ["#ffffff", "#f4fbff", "#c8e4fa", "#8ab4e0"];
    const p = new Raster(32, 32);
    p.ell(16, 26, 6, 5.5, snow);
    p.ell(16, 17, 4.5, 4.2, snow);
    r.stamp(p);
    r.px(14, 16, "#1a1426");
    r.px(18, 16, "#1a1426");
    r.px(16, 18, "#ff9a2a");
    r.px(17, 18, "#ff9a2a");
    r.line(16, 12, 18, 8, "#5a6480");
    r.px(18, 7, "#ff4a8a");
    r.line(11, 23, 7, 20, "#7a4a3a");
    r.line(21, 23, 25, 20, "#7a4a3a");
    out.push(r);
  }
  return out;
}

function infernoDecor(): Raster[] {
  const out: Raster[] = [];
  const glowCracks = (r: Raster, seed: number) => {
    for (let i = 0; i < 3; i++) {
      let x = 10 + Math.floor(hash2(seed, i, 1) * 12);
      let y = 20 + Math.floor(hash2(seed, i, 2) * 6);
      for (let k = 0; k < 5; k++) {
        const c = r.get(x, y);
        if (c && c !== "#1a1426") r.px(x, y, k === 2 ? "#ffd04a" : "#ff6a1a");
        x += hash2(seed, i * 9 + k, 3) > 0.5 ? 1 : -1;
        y += 1;
      }
    }
  };
  // 0 lava rock
  {
    const r = new Raster(32, 32);
    rock(r, 16, 22, 14, STONE_LAVA, 7);
    glowCracks(r, 1);
    out.push(r);
  }
  // 1 obsidian spikes
  {
    const r = new Raster(32, 32);
    crystals(
      r,
      [
        [9, 6, 13, -3],
        [16, 7, 24, 0],
        [24, 6, 15, 3],
      ],
      ["#a080c0", "#4a3a6a", "#2a1e40", "#120a1e"],
    );
    r.px(16, 9, "#ff7ae0");
    out.push(r);
  }
  // 2 steam vent
  {
    const r = new Raster(32, 32);
    rock(r, 16, 20, 8, STONE_LAVA, 9);
    r.rect(13, 24, 6, 2, "#ffd04a");
    r.rect(14, 25, 4, 1, "#fff6b0");
    const smoke = new Raster(32, 32);
    const s: T4 = ["#8a7a88", "#6a5a6a", "#4a3e4e", "#2e2634"];
    smoke.ell(15, 18, 3.5, 3, s);
    smoke.ell(18, 12, 3, 2.6, s);
    smoke.ell(15, 6, 2.4, 2.2, s);
    r.stamp(smoke, { outline: null });
    out.push(r);
  }
  // 3 charred dead tree
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    const bark = "#3a2028";
    p.rect(14, 12, 4, 20, bark);
    p.line(15, 18, 7, 9, bark, 2);
    p.line(17, 15, 25, 7, bark, 2);
    p.line(10, 12, 7, 13, bark);
    p.line(22, 10, 26, 11, bark);
    p.line(16, 12, 15, 4, bark, 2);
    r.stamp(p);
    for (const [x, y] of [
      [15, 20],
      [16, 26],
      [9, 11],
      [23, 9],
    ] as [number, number][])
      r.px(x, y, "#ff6a1a");
    r.px(15, 13, "#5a3038");
    out.push(r);
  }
  // 4 bones / skull rock (silly alien skull)
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    const bone: T4 = ["#fff8e8", "#e8d8c0", "#b8a088", "#7a6050"];
    p.ell(16, 25, 6.5, 5.5, bone);
    p.rect(12, 29, 9, 3, bone[2]);
    r.stamp(p);
    r.rect(13, 24, 2, 2, "#1a1426");
    r.rect(18, 24, 2, 2, "#1a1426");
    r.px(13, 24, "#ff6a1a");
    r.px(18, 24, "#ff6a1a");
    r.px(16, 27, "#1a1426");
    for (let x = 13; x < 20; x += 2) r.px(x, 30, "#1a1426");
    r.line(10, 21, 14, 19, bone[3]);
    out.push(r);
  }
  // 5 fire crystal
  {
    const r = new Raster(32, 32);
    crystals(
      r,
      [
        [12, 5, 12, -2],
        [18, 6, 18, 1],
        [23, 4, 9, 2],
      ],
      ["#fff6b0", "#ffa040", "#e8341e", "#8a1622"],
    );
    out.push(r);
  }
  // 6 brazier / torch
  {
    const r = new Raster(32, 32);
    const p = new Raster(32, 32);
    p.box(14, 18, 4, 14, ["#7a5a60", "#5a4048", "#3e2a32", "#22141c"], 0);
    p.box(10, 14, 12, 5, ["#8a6a70", "#5a4048", "#3e2a32", "#22141c"], 1);
    r.stamp(p);
    const f = new Raster(32, 32);
    f.poly([[11, 14], [16, 2], [21, 14]], ["#ffffff", "#fff27a", "#ff9a2a", "#e8341e"]);
    f.poly([[13, 14], [16, 7], [19, 14]], ["#ffffff", "#ffffff", "#fff27a", "#ffd04a"]);
    r.stamp(f, { outline: null });
    out.push(r);
  }
  // 7 magma mushrooms
  {
    const r = new Raster(32, 32);
    mushroom(r, 12, 6, 5, ["#ffe0a0", "#ff8a2a", "#c2361f", "#6a1418"], "#fff27a", true);
    mushroom(r, 22, 3, 3, ["#ffe0a0", "#ff8a2a", "#c2361f", "#6a1418"], "#fff27a");
    out.push(r);
  }
  return out;
}

export const DECOR_COUNT: Record<WorldId, number> = { academy: 8, lost: 8, frozen: 8, inferno: 8 };

export function registerDecor(scene: Phaser.Scene, shrooms: Buf | null, rockImg: Buf | null) {
  registerRasters(scene, "decor-academy", academyDecor());
  registerRasters(scene, "decor-lost", lostDecor(shrooms, rockImg));
  registerRasters(scene, "decor-frozen", frozenDecor());
  registerRasters(scene, "decor-inferno", infernoDecor());
}
