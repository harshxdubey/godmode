// Cosmic Run — multilayer parallax skies.
//
// Every layer is a pixel texture generated once (sky bands, planets, ridges, cliffs, stations, aurora, snow, embers,
// black hole) or a CC0 ansimuz background recoloured per world (SunnyLand Woods clouds/mountains/trees, Space
// Background stars/planets). Layers are TileSprites fixed to the screen (scrollFactor 0) whose tile offset follows the
// camera at increasing factors; ambient motion (drifting clouds, aurora, snow, embers, falls, meteors) runs on time.

import * as Phaser from "phaser";
import { addAnim } from "../pixel";
import { Buf, addBufImage, addBufSheet, bayer, hash2, imageBuf, mix, prefersReducedMotion, ramp, strip, type WorldId } from "./common";

export type ParallaxWorld = WorldId | "title";

export const PARALLAX_IMAGES: Record<string, string> = {
  "crx-clouds": "/assets/cosmic-run/sunnyland-woods/bg-clouds.png",
  "crx-mountains": "/assets/cosmic-run/sunnyland-woods/bg-mountains.png",
  "crx-trees": "/assets/cosmic-run/sunnyland-woods/bg-trees.png",
  "crx-space-stars": "/assets/cosmic-run/space/parallax-space-stars.png",
  "crx-space-far": "/assets/cosmic-run/space/parallax-space-far-planets.png",
};

const TAU = Math.PI * 2;

// ---- generators ----------------------------------------------------------------------------------------------
/** Vertical sky gradient with ordered-dither transitions (8 px wide, tiles horizontally). */
function skyBuf(stops: string[], h = 256): Buf {
  const b = new Buf(8, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < 8; x++) b.set(x, y, ramp(stops, Math.min(1, y / (h * 0.9)), x, y));
  return b;
}

/** Copy, then extend the last row downwards (so layers never reveal a gap when nudged up). */
function extendBottom(src: Buf, extra: number): Buf {
  const b = new Buf(src.w, src.h + extra);
  b.blit(src, 0, 0, src.w, src.h, 0, 0);
  for (let y = src.h; y < src.h + extra; y++) b.blit(src, 0, src.h - 1, src.w, 1, 0, y);
  return b;
}

function recolor(src: Buf | null, map: Record<string, string | null>): Buf | null {
  if (!src) return null;
  return src.clone().remap(map);
}

interface PlanetOpts {
  r: number;
  tones: string[]; // light → dark
  bands?: string[]; // optional alt ramp for gas bands
  craters?: boolean;
  ring?: { tones: string[]; tilt: number; scale: number };
  glow?: string;
  seed?: number;
}

/** A dithered, top-left-lit pixel planet (optionally banded, cratered, ringed). */
function planetBuf(o: PlanetOpts): Buf {
  const ringScale = o.ring ? o.ring.scale : 1;
  const half = Math.ceil(o.r * ringScale) + 2;
  const W = half * 2;
  const H = o.ring ? Math.ceil(o.r * 2 + 6) : W;
  const b = new Buf(W, H);
  const cx = W / 2;
  const cy = H / 2;
  const L = [-0.55, -0.6, 0.58];
  const ringPx = (front: boolean) => {
    if (!o.ring) return;
    const a = o.r * o.ring.scale;
    const bb = a * o.ring.tilt;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const nx = (x + 0.5 - cx) / a;
        const ny = (y + 0.5 - cy) / bb;
        const d = Math.sqrt(nx * nx + ny * ny);
        if (d > 1 || d < 0.7) continue;
        const isFront = y + 0.5 > cy;
        if (isFront !== front) continue;
        const k = d > 0.93 ? 2 : d > 0.84 ? 0 : d > 0.78 ? 1 : 2;
        const shadow = !front && (x - cx) * (x - cx) + (y - cy) * (y - cy) < o.r * o.r;
        if (shadow) continue;
        b.set(x, y, o.ring.tones[Math.min(o.ring.tones.length - 1, k + (x + 0.5 > cx + a * 0.4 ? 1 : 0))]);
      }
  };
  ringPx(false);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const nx = (x + 0.5 - cx) / o.r;
      const ny = (y + 0.5 - cy) / o.r;
      const d2 = nx * nx + ny * ny;
      if (d2 > 1) continue;
      const nz = Math.sqrt(1 - d2);
      const dot = nx * L[0] + ny * L[1] + nz * L[2];
      let t = Math.max(0, Math.min(1, 0.85 - dot * 0.9));
      let tones = o.tones;
      if (o.bands) {
        const band = Math.sin(ny * 9 + Math.sin(nx * 3 + (o.seed ?? 0)) * 0.8);
        if (band > 0.35) tones = o.bands;
      }
      if (o.craters) {
        for (let k = 0; k < 7; k++) {
          const ccx = (hash2(k, 1, o.seed ?? 3) - 0.5) * 1.3;
          const ccy = (hash2(k, 2, o.seed ?? 3) - 0.5) * 1.3;
          const cr = 0.08 + hash2(k, 3, o.seed ?? 3) * 0.14;
          const dd = Math.hypot(nx - ccx, ny - ccy);
          if (dd < cr) t = Math.min(1, t + (dd < cr * 0.7 ? 0.22 : -0.12));
        }
      }
      b.set(x, y, ramp(tones, t, x, y, 0.45));
      if (d2 > 0.86 && dot > 0.1 && o.glow) b.set(x, y, o.glow);
    }
  ringPx(true);
  return b;
}

/** Tileable ridge silhouette (sum of integer-period sines) with rim light and dithered depth shading. */
function ridgeBuf(
  w: number,
  h: number,
  base: number,
  amp: number,
  periods: number[],
  tones: string[],
  opts: { rim?: string; seed?: number; snow?: string; jag?: number } = {},
): Buf {
  const b = new Buf(w, h);
  const seed = opts.seed ?? 1;
  const top: number[] = [];
  for (let x = 0; x < w; x++) {
    let v = 0;
    periods.forEach((p, i) => {
      v += Math.sin((x / w) * TAU * p + hash2(i, seed, 1) * TAU) / (i + 1);
    });
    v += (opts.jag ?? 0) * (hash2(x, seed, 2) - 0.5);
    top.push(Math.round(base - v * amp));
  }
  for (let x = 0; x < w; x++)
    for (let y = Math.max(0, top[x]); y < h; y++) {
      const depth = (y - top[x]) / Math.max(1, h - top[x]);
      const slope = top[(x + 1) % w] - top[(x + w - 1) % w]; // >0 → facing left (lit)
      let t = 0.35 + depth * 0.65 - (slope > 0 ? 0.25 : slope < 0 ? -0.1 : 0);
      t = Math.max(0, Math.min(1, t));
      let c = ramp(tones, t, x, y);
      if (y === top[x] && opts.rim) c = opts.rim;
      if (opts.snow && y - top[x] < 3 + ((x * 7) % 3) && top[x] < base - amp * 0.4) c = y === top[x] ? "#ffffff" : opts.snow;
      b.set(x, y, c);
    }
  return b;
}

function cloudLayer(src: Buf | null, map: Record<string, string | null>, fallbackTop: string): Buf {
  const w = src ? src.w : 160;
  const b = new Buf(w, 256);
  if (src) {
    const c = src.clone().remap(map);
    b.blit(c, 0, 0, c.w, c.h, 0, 0);
    for (let y = c.h; y < 256; y++) b.blit(c, 0, c.h - 1, c.w, 1, 0, y);
  } else b.rect(0, 0, w, 256, fallbackTop);
  return b;
}

/** Lost Planet: mesas with waterfalls and floating islands (falls positions returned for the animated overlay). */
function lostCliffs(): { buf: Buf; falls: { x: number; w: number; top: number }[] } {
  const W = 320;
  const H = 150;
  const b = new Buf(W, H);
  const rock = ["#8a6ac0", "#6a4aa0", "#4e3482", "#3a2466", "#2a1a4e"];
  const grass = ["#9af0c0", "#3ab08a"];
  const falls: { x: number; w: number; top: number }[] = [];
  const mesa = (x0: number, w: number, top: number, fallAt: number | null) => {
    for (let x = x0; x < x0 + w; x++) {
      const edgeL = x - x0;
      const edgeR = x0 + w - 1 - x;
      const t0 = top + (edgeL < 4 ? 4 - edgeL : 0) + (edgeR < 3 ? 3 - edgeR : 0) + (hash2(x, 3, 4) > 0.8 ? 1 : 0);
      for (let y = t0; y < H; y++) {
        const lit = edgeL < 6 ? 0.1 : edgeR < 8 ? 0.75 : 0.4;
        const strata = Math.sin(y * 0.8 + x * 0.05) > 0.85 ? 0.15 : 0;
        b.set(x, y, ramp(rock, Math.min(1, lit + strata + (y - t0) / (H * 2.2)), x, y));
      }
      b.set(x, t0, grass[0]);
      b.set(x, t0 + 1, grass[1]);
      if (hash2(x, 5, 6) > 0.6) b.set(x, t0 + 2, grass[1]);
    }
    if (fallAt !== null) falls.push({ x: x0 + fallAt, w: 6, top: top + 3 });
  };
  mesa(20, 70, 46, 30);
  mesa(150, 46, 70, null);
  mesa(228, 66, 34, 22);
  // floating islands
  const island = (cx: number, cy: number, w: number) => {
    for (let x = -w; x <= w; x++) {
      const depth = Math.round((1 - (x / w) ** 2) * (w * 0.7));
      for (let y = 0; y <= depth; y++) b.set(cx + x, cy + y, ramp(rock, (y / Math.max(1, depth)) * 0.8 + (x > w / 3 ? 0.2 : 0), cx + x, cy + y));
      if (depth > 1) b.set(cx + x, cy + depth, rock[4]);
      b.set(cx + x, cy, grass[0]);
      b.set(cx + x, cy + 1, grass[1]);
    }
  };
  island(122, 22, 11);
  island(196, 12, 7);
  island(300, 60, 8);
  return { buf: b, falls };
}

function fallsOverlay(w: number, falls: { x: number; w: number; top: number }[], h = 32): Buf {
  const b = new Buf(w, h);
  const tones = ["#ffffff", "#d8f8ff", "#9ae0f8", "#6ac0f0"];
  for (const f of falls)
    for (let x = f.x; x < f.x + f.w; x++)
      for (let y = 0; y < h; y++) {
        const s = (y + Math.floor(hash2(x, 0, 8) * 16)) % 16;
        const c = s < 3 ? tones[0] : s < 8 ? tones[1] : s < 12 ? tones[2] : tones[3];
        b.set(x, y, x === f.x || x === f.x + f.w - 1 ? tones[3] : c);
      }
  return b;
}

/** Frozen Moon: ice spires / crystal formations. */
function iceSpires(): Buf {
  const W = 320;
  const H = 140;
  const b = new Buf(W, H);
  const tones = ["#bfe8ff", "#7ab4e8", "#4a80c8", "#2f5aa0", "#203e7a"];
  const spire = (cx: number, base: number, hw: number, h: number) => {
    for (let y = base - h; y < H; y++) {
      const t = (y - (base - h)) / h;
      const half = Math.min(hw, hw * t * 1.1);
      for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) {
        const side = (x - cx) / Math.max(1, half);
        let c = ramp(tones, Math.min(1, 0.3 + side * 0.35 + Math.max(0, (y - base) / 120)), x, y);
        if (Math.abs(x - cx) < 0.6 && y < base) c = side < 0 ? tones[0] : "#e8f8ff";
        if (x === Math.floor(cx - half)) c = "#e8f8ff";
        b.set(((x % W) + W) % W, y, c);
      }
    }
  };
  // ground drift
  for (let x = 0; x < W; x++) {
    const top = 112 + Math.round(Math.sin((x / W) * TAU * 3) * 4 + Math.sin((x / W) * TAU * 7) * 2);
    for (let y = top; y < H; y++) b.set(x, y, y === top ? "#ffffff" : ramp(["#e0f2ff", "#a8ccf0", "#7aa4d8"], (y - top) / 20, x, y));
  }
  const specs = [
    [24, 118, 7, 60],
    [38, 118, 5, 36],
    [96, 118, 9, 84],
    [110, 118, 5, 44],
    [84, 118, 4, 30],
    [180, 118, 6, 50],
    [236, 118, 10, 92],
    [252, 118, 6, 54],
    [222, 118, 4, 34],
    [292, 118, 5, 40],
  ];
  for (const [cx, base, hw, h] of specs) spire(cx, base, hw, h);
  // glowing crystals at the bases
  for (const x of [30, 102, 184, 242, 296]) {
    b.set(x, 113, "#ffffff");
    b.set(x, 114, "#9ef0ff");
    b.set(x + 1, 114, "#3ac4f0");
  }
  return b;
}

function auroraBuf(seed: number, colA: string, colB: string): Buf {
  const W = 256;
  const H = 96;
  const b = new Buf(W, H);
  for (let x = 0; x < W; x++) {
    const p = x / W;
    const top = 10 + Math.sin(p * TAU * 2 + seed) * 8 + Math.sin(p * TAU * 5 + seed * 2) * 4;
    const len = 46 + Math.sin(p * TAU * 3 + seed * 3) * 18;
    const inten = 0.55 + 0.45 * Math.sin(p * TAU * 4 + seed);
    const streak = hash2(x >> 1, 0, seed * 10) > 0.6 ? 0.25 : 0;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(H, top + len); y++) {
      const t = (y - top) / len;
      const a = (1 - t) * (inten + streak);
      if (a < bayer(x, y) * 0.9 + 0.08) continue;
      b.set(x, y, t < 0.18 ? mix(colA, "#ffffff", 0.35) : t < 0.6 ? colA : colB, Math.round(110 + a * 140));
    }
  }
  return b;
}

function specksBuf(w: number, h: number, n: number, cols: string[], seed: number, big = 0.15): Buf {
  const b = new Buf(w, h);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(hash2(i, 1, seed) * w);
    const y = Math.floor(hash2(i, 2, seed) * h);
    const c = cols[Math.floor(hash2(i, 3, seed) * cols.length)];
    b.set(x, y, c);
    if (hash2(i, 4, seed) < big) {
      b.set(x + 1, y, c, 200);
      b.set(x, y + 1, c, 200);
      b.set(x + 1, y + 1, c, 140);
    }
  }
  return b;
}

function starsBuf(w: number, h: number, seed: number, density: number): Buf {
  const b = new Buf(w, h);
  const n = Math.floor(w * h * density);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(hash2(i, 1, seed) * w);
    const y = Math.floor(hash2(i, 2, seed) * h);
    const k = hash2(i, 3, seed);
    if (k > 0.97) {
      b.set(x, y, "#ffffff");
      b.set(x - 1, y, "#9ab0ff", 160);
      b.set(x + 1, y, "#9ab0ff", 160);
      b.set(x, y - 1, "#9ab0ff", 160);
      b.set(x, y + 1, "#9ab0ff", 160);
    } else b.set(x, y, k > 0.7 ? "#ffffff" : k > 0.35 ? "#bfc8ff" : "#7a80c0");
  }
  return b;
}

/** Inferno: volcano range with lava flows and glowing craters. */
function volcanoes(): Buf {
  const W = 384;
  const H = 140;
  const b = new Buf(W, H);
  const rock = ["#5a2030", "#40182a", "#2e1220", "#1e0c16"];
  const cone = (cx: number, top: number, slope: number, crater: number) => {
    for (let x = 0; x < W; x++) {
      let dx = Math.abs(x - cx);
      dx = Math.min(dx, W - dx);
      const y0 = Math.round(top + Math.max(0, dx - crater) * slope + (hash2(x, 1, 6) > 0.7 ? 1 : 0));
      for (let y = Math.max(0, y0); y < H; y++) {
        if (b.alpha(x, y) && b.getHex(x, y) !== null && y > y0 + 1) continue;
        const lit = x < cx ? 0.2 : 0.6;
        b.set(x, y, y === y0 ? "#7a3040" : ramp(rock, Math.min(1, lit + (y - y0) / 160), x, y));
      }
    }
    // crater glow + lava flows
    for (let x = cx - crater; x <= cx + crater; x++) {
      b.set(x, top, "#ffd04a");
      b.set(x, top + 1, "#ff6a1a");
    }
    for (let k = -1; k <= 1; k += 2) {
      let x = cx + k * Math.floor(crater / 2);
      for (let y = top + 1; y < H; y++) {
        b.set(x, y, y % 7 === 0 ? "#ffd04a" : "#ff6a1a");
        b.set(x + 1, y, "#c2361f");
        if (hash2(x, y, k + 5) > 0.55) x += k;
      }
    }
  };
  cone(90, 16, 0.75, 6);
  cone(290, 40, 0.65, 5);
  return b;
}

/** Academy: space-station / training-ground silhouettes with lit windows. */
function stationSkyline(): Buf {
  const W = 384;
  const H = 120;
  const b = new Buf(W, H);
  const body = ["#2a3070", "#20255a", "#181c46"];
  const rim = "#4a56a8";
  const lights = ["#5affd8", "#ffcc3a", "#bfd0ff", "#ff7ae0"];
  const block = (x0: number, y0: number, w: number) => {
    for (let x = x0; x < x0 + w; x++)
      for (let y = y0; y < H; y++) {
        const c = x === x0 ? rim : y === y0 ? rim : ramp(body, Math.min(1, (y - y0) / 90 + (x > x0 + w * 0.6 ? 0.3 : 0)), x, y);
        b.set(x % W, y, c);
      }
    for (let y = y0 + 4; y < H - 4; y += 5)
      for (let x = x0 + 2; x < x0 + w - 2; x += 4)
        if (hash2(x, y, 2) > 0.55) b.set(x % W, y, lights[Math.floor(hash2(x, y, 3) * lights.length)]);
  };
  const dome = (cx: number, base: number, r: number) => {
    for (let y = base - r; y < H; y++)
      for (let x = cx - r; x <= cx + r; x++) {
        const inside = y >= base || (x - cx) ** 2 + (y - base) ** 2 <= r * r;
        if (!inside) continue;
        const lit = (x - cx) / r < -0.3 && y < base;
        b.set(x, y, lit ? "#3a4490" : ramp(body, Math.min(1, 0.3 + (y - base + r) / 120), x, y));
      }
    for (let x = cx - r + 2; x < cx + r - 1; x += 3) b.set(x, base - 2, lights[0]);
  };
  const mast = (x: number, y0: number) => {
    for (let y = y0; y < H; y++) b.set(x, y, rim);
    b.set(x, y0 - 1, "#ff3a4a");
    for (let y = y0 + 6; y < H; y += 8) {
      b.set(x - 1, y, rim);
      b.set(x + 1, y, rim);
    }
  };
  block(10, 60, 26);
  dome(64, 78, 18);
  block(96, 40, 18);
  mast(105, 18);
  block(116, 70, 30);
  dome(176, 84, 12);
  block(200, 52, 22);
  block(224, 76, 40);
  mast(244, 46);
  dome(300, 74, 22);
  block(330, 64, 20);
  mast(340, 34);
  // ground line
  for (let x = 0; x < W; x++) for (let y = 104; y < H; y++) b.set(x, y, ramp(body, 0.6 + (y - 104) / 40, x, y));
  return b;
}

function blackHoleFrames(): Buf[] {
  const S = 96;
  const frames: Buf[] = [];
  const tones = ["#fff0c0", "#ffb040", "#e8402a", "#a8205a", "#5a1260", "#2a0a3a"];
  for (let f = 0; f < 8; f++) {
    const b = new Buf(S, S);
    const ph = (f / 8) * TAU;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - S / 2;
        const dy = (y + 0.5 - S / 2) * 1.6; // tilted disk
        const r = Math.sqrt(dx * dx + dy * dy);
        const a = Math.atan2(dy, dx);
        if (r < 9.5) {
          if (Math.abs(y + 0.5 - S / 2) < 7) b.set(x, y, "#000000");
          continue;
        }
        if (r < 11) {
          b.set(x, y, "#fff6d8");
          continue;
        }
        if (r > 46) continue;
        const arm = Math.sin(2 * a + r * 0.22 - ph);
        const fall = (r - 11) / 35;
        const v = (1 - fall) * (0.6 + 0.4 * arm);
        if (v < bayer(x, y) * 0.5 + 0.12) continue;
        b.set(x, y, ramp(tones, 1 - v, x, y), Math.round(120 + v * 135));
      }
    // vertical lensing ring (the black hole's "halo")
    for (let k = 0; k < 120; k++) {
      const ang = (k / 120) * TAU;
      const x = Math.round(S / 2 + Math.cos(ang) * 12 - 0.5);
      const y = Math.round(S / 2 + Math.sin(ang) * 12 - 0.5);
      if (y < S / 2 - 4) b.set(x, y, "#ffd890", 220);
    }
    frames.push(b);
  }
  return frames;
}

function streakBuf(): Buf {
  const b = new Buf(28, 14);
  for (let i = 0; i < 26; i++) {
    const x = 1 + i;
    const y = 12 - Math.floor(i / 2);
    const t = i / 26;
    const c = t < 0.12 ? "#ffffff" : t < 0.3 ? "#fff27a" : t < 0.6 ? "#ff9a2a" : "#c2361f";
    b.set(x, y, c, Math.round(255 * (1 - t * 0.8)));
    if (t < 0.3) b.set(x, y - 1, "#ffd04a", 160);
  }
  return b;
}

// ---- texture registration (cached in the scene's texture manager) ---------------------------------------------
function ensureTextures(scene: Phaser.Scene, world: ParallaxWorld) {
  const k = (s: string) => `crx-${world}-${s}`;
  if (scene.textures.exists(k("sky"))) return;
  const mountains = imageBuf(scene, "crx-mountains");
  const trees = imageBuf(scene, "crx-trees");
  const clouds = imageBuf(scene, "crx-clouds");
  const stars = imageBuf(scene, "crx-space-stars");
  const far = imageBuf(scene, "crx-space-far");
  const M = { "#024aca": "", "#0a89ff": "", "#5ba8ff": "" };
  const T = { "#005280": "", "#0a98ac": "", "#20b562": "", "#58d332": "", "#8cd612": "" };
  const mtn = (body: string, light: string, hi: string) => recolor(mountains, { ...M, "#024aca": body, "#0a89ff": light, "#5ba8ff": hi });
  const tre = (c: string[]) =>
    recolor(trees, { ...T, "#005280": c[0], "#0a98ac": c[1], "#20b562": c[2], "#58d332": c[3], "#8cd612": c[4] });
  const add = (name: string, b: Buf | null, extra = 48) => {
    if (b) addBufImage(scene, k(name), extendBottom(b, extra));
  };
  const addRaw = (name: string, b: Buf | null) => {
    if (b) addBufImage(scene, k(name), b);
  };

  switch (world) {
    case "lost": {
      addRaw("sky", cloudLayer(clouds, { "#0a89ff": "#2b4aa0", "#5ba8ff": "#4f86d8", "#98dcff": "#a8ecd8", "#ffffff": "#ffffff" }, "#4f86d8"));
      addRaw("moon1", planetBuf({ r: 20, tones: ["#fff4f8", "#f0c8e8", "#c89ad8", "#8a6ab8", "#5a4a90"], craters: true, seed: 4 }));
      addRaw("moon2", planetBuf({ r: 8, tones: ["#e8fff8", "#9af0d0", "#4ac0a8", "#2a8090"], seed: 2 }));
      add("far", mtn("#5a3a9a", "#8a5ac8", "#c89af0"));
      const cl = lostCliffs();
      add("mid", cl.buf);
      const tops = [...new Set(cl.falls.map((f) => f.top))];
      tops.forEach((top, i) => addRaw(`falls${i}`, fallsOverlay(cl.buf.w, cl.falls.filter((f) => f.top === top))));
      scene.registry.set(k("falls-meta"), tops);
      add("near", tre(["#123a4a", "#1a6a72", "#1fa883", "#5ae0a0", "#b4f0a0"]));
      break;
    }
    case "frozen": {
      addRaw("sky", skyBuf(["#070a24", "#0d1640", "#142a5c", "#1c4278", "#2a6a98", "#3a8ab0"]));
      addRaw("stars", starsBuf(256, 160, 11, 0.006));
      addRaw(
        "giant",
        planetBuf({
          r: 64,
          tones: ["#f0e8ff", "#c8b8f0", "#9a88d8", "#6a5ab0", "#3e3480", "#221c50"],
          bands: ["#e8fff8", "#a8e8e0", "#6ab8c8", "#4a80a8", "#2e4c80", "#1a2a58"],
          ring: { tones: ["#ffffff", "#c8e0ff", "#8aa8e0", "#5a70b0"], tilt: 0.22, scale: 1.7 },
          seed: 5,
        }),
      );
      addRaw("moon1", planetBuf({ r: 10, tones: ["#ffffff", "#d8e4f0", "#a0b4d0", "#6a80a8", "#3e5080"], craters: true, seed: 9 }));
      addRaw("auroraA", auroraBuf(1, "#5affb0", "#3ac0e0"));
      addRaw("auroraB", auroraBuf(4, "#d07aff", "#5a8aff"));
      add("far", mtn("#3a5a9a", "#8ab4e8", "#ffffff"));
      add("mid", iceSpires());
      add("near", tre(["#16305a", "#3a6aa0", "#6e9fd0", "#bfe0ff", "#ffffff"]));
      addRaw("snow1", specksBuf(128, 128, 60, ["#ffffff", "#d8f0ff"], 3, 0.25));
      addRaw("snow2", specksBuf(160, 160, 40, ["#ffffff", "#bfe0ff"], 7, 0));
      break;
    }
    case "inferno": {
      addRaw("sky", skyBuf(["#12061e", "#2a0c34", "#4e1240", "#80203e", "#b8382e", "#e8642a"]));
      addRaw("stars", starsBuf(256, 120, 23, 0.0035));
      if (!scene.textures.exists("crx-blackhole")) {
        addBufSheet(scene, "crx-blackhole", strip(blackHoleFrames()), 96, 96);
        addAnim(scene, "crx-blackhole-spin", "crx-blackhole", [0, 1, 2, 3, 4, 5, 6, 7], 6);
      }
      addRaw("moon1", planetBuf({ r: 12, tones: ["#ffd0a0", "#e88a5a", "#b04a3a", "#6a2430", "#3a1220"], craters: true, seed: 12 }));
      add("far", mtn("#3a1424", "#6a2030", "#c2402a"));
      add("mid", volcanoes());
      add("near", tre(["#140a12", "#24101c", "#361624", "#4e1c2a", "#8a2e2a"]));
      addRaw("embers", specksBuf(128, 128, 34, ["#ffd04a", "#ff8a2a", "#ff5a1a"], 5, 0.1));
      if (!scene.textures.exists("crx-streak")) addBufImage(scene, "crx-streak", streakBuf());
      break;
    }
    case "academy": {
      addRaw("sky", skyBuf(["#06071a", "#0b0f2e", "#121a48", "#1a2860", "#243a78"]));
      const st = recolor(stars, { "#4f2b37": "#5a68c0", "#c37aa4": "#ffffff" });
      addRaw("stars", st ?? starsBuf(272, 160, 31, 0.004));
      addRaw("stars2", starsBuf(200, 150, 41, 0.003));
      const fp = recolor(far, { "#100710": "#141a48", "#4f2b37": "#4a5ab0", "#22111b": "#26307a" });
      if (fp) addRaw("farplanets", fp);
      addRaw("bigplanet", planetBuf({ r: 34, tones: ["#e8f4ff", "#9ac8f8", "#5a8ae0", "#3a5ab8", "#24347a", "#141c48"], craters: true, seed: 21 }));
      addRaw(
        "ringplanet",
        planetBuf({
          r: 13,
          tones: ["#ffe0f4", "#f0a0d8", "#c060c0", "#7a3a9a", "#40205e"],
          bands: ["#fff0f8", "#ffc8e8", "#e080d0", "#9a4ab0", "#4a2a6a"],
          ring: { tones: ["#ffffff", "#d8c8ff", "#9a88e0", "#5a4aa0"], tilt: 0.3, scale: 1.8 },
          seed: 2,
        }),
      );
      add("far", mtn("#22244e", "#3a3c7a", "#7a7cc0"));
      add("mid", stationSkyline());
      break;
    }
    case "title": {
      addRaw("sky", cloudLayer(clouds, { "#0a89ff": "#3a1a6a", "#5ba8ff": "#8a3a9a", "#98dcff": "#ff9a7a", "#ffffff": "#ffe8c8" }, "#8a3a9a"));
      addRaw(
        "giant",
        planetBuf({
          r: 46,
          tones: ["#fff0d0", "#ffc08a", "#f08a6a", "#c0506a", "#7a2a6a", "#3e1650"],
          bands: ["#fff8e0", "#ffd8a0", "#ffa070", "#d8607a", "#8a3a7a", "#4a1a5a"],
          ring: { tones: ["#ffffff", "#ffe0c0", "#ffb0a0", "#c07ab0"], tilt: 0.24, scale: 1.75 },
          seed: 8,
        }),
      );
      addRaw("moon1", planetBuf({ r: 9, tones: ["#ffffff", "#d8f0ff", "#8ac0e8", "#4a78b8", "#2a3a78"], craters: true, seed: 3 }));
      addRaw("moon2", planetBuf({ r: 5, tones: ["#fff0f8", "#f0b0d8", "#b070b0", "#6a3a80"], seed: 6 }));
      add("far", mtn("#5a2a70", "#9a4a8a", "#ff8a8a"));
      add("mid", ridgeBuf(320, 110, 46, 14, [2, 5, 9], ["#4a1e5a", "#3a1650", "#2a1040"], { rim: "#c05a8a", seed: 4 }));
      add("near", tre(["#140a22", "#22103a", "#2e1648", "#40205a", "#6a2a70"]));
      break;
    }
  }
}

// ---- runtime -------------------------------------------------------------------------------------------------
interface Band {
  obj: Phaser.GameObjects.TileSprite;
  factor: number;
  drift: number; // px / s
  driftY: number; // px / s
  baseY: number;
  vy: number; // vertical parallax factor
  alphaWave?: [number, number, number]; // base, amp, speed
}

interface Floater {
  obj: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  baseX: number; // fraction of screen width
  y: number;
  factor: number;
}

export interface Parallax {
  update(camX: number, camY: number): void;
  destroy(): void;
}

export function createParallax(scene: Phaser.Scene, world: ParallaxWorld): Parallax {
  ensureTextures(scene, world);
  const k = (s: string) => `crx-${world}-${s}`;
  const reduced = prefersReducedMotion();
  const motion = reduced ? 0.2 : 1;
  let bands: Band[] = [];
  let floaters: Floater[] = [];
  let meteors: Phaser.GameObjects.Image[] = [];
  let all: Phaser.GameObjects.GameObject[] = [];
  let depth = -1000;
  let firstCamY: number | null = null;
  let lastCam: [number, number] = [0, 0];

  const build = () => {
    const W = Math.ceil(scene.scale.width);
    const H = Math.ceil(scene.scale.height);
    depth = -1000;
    const band = (
      name: string,
      opts: { factor?: number; y?: number; bottom?: boolean; drift?: number; driftY?: number; vy?: number; alpha?: number; add?: boolean; h?: number; alphaWave?: [number, number, number] } = {},
    ) => {
      if (!scene.textures.exists(k(name))) return null;
      const src = scene.textures.get(k(name)).getSourceImage() as HTMLCanvasElement;
      const h = opts.h ?? src.height;
      const y = opts.bottom ? H - (src.height - 48) : (opts.y ?? 0);
      const obj = scene.add.tileSprite(0, Math.round(y), W, h, k(name)).setOrigin(0, 0).setScrollFactor(0).setDepth(depth++);
      if (opts.alpha !== undefined) obj.setAlpha(opts.alpha);
      if (opts.add) obj.setBlendMode(Phaser.BlendModes.ADD);
      bands.push({
        obj,
        factor: opts.factor ?? 0,
        drift: (opts.drift ?? 0) * motion,
        driftY: (opts.driftY ?? 0) * motion,
        baseY: Math.round(y),
        vy: opts.vy ?? 0,
        alphaWave: opts.alphaWave,
      });
      all.push(obj);
      return obj;
    };
    const floater = (name: string, fx: number, y: number, factor: number) => {
      if (!scene.textures.exists(name)) return null;
      const obj = scene.add.image(Math.round(fx * W), y, name).setScrollFactor(0).setDepth(depth++);
      floaters.push({ obj, baseX: fx, y, factor });
      all.push(obj);
      return obj;
    };
    // sky always fills the screen
    band("sky", { h: H, factor: 0 });

    switch (world) {
      case "lost":
        floater(k("moon1"), 0.78, 34, 0.01);
        floater(k("moon2"), 0.22, 22, 0.015);
        band("far", { bottom: true, factor: 0.1, vy: 0.04 });
        band("mid", { bottom: true, factor: 0.22, vy: 0.08 });
        {
          const tops = scene.registry.get(k("falls-meta")) as number[] | undefined;
          const mid = bands[bands.length - 1];
          if (tops && mid) tops.forEach((top, i) => band(`falls${i}`, { y: mid.baseY + top, h: H, factor: 0.22, driftY: -40, vy: 0.08 }));
        }
        band("near", { bottom: true, factor: 0.4, vy: 0.14, y: 0 });
        break;
      case "frozen":
        band("stars", { factor: 0.02, h: H });
        floater(k("giant"), 0.76, 62, 0.008);
        floater(k("moon1"), 0.16, 30, 0.015);
        band("auroraA", { y: 6, factor: 0.03, drift: 6, add: true, alphaWave: [0.8, 0.2, 0.6] });
        band("auroraB", { y: 22, factor: 0.05, drift: -4, add: true, alphaWave: [0.6, 0.3, 0.45] });
        band("far", { bottom: true, factor: 0.1, vy: 0.04 });
        band("snow2", { h: H, factor: 0.15, drift: 3, driftY: -10 });
        band("mid", { bottom: true, factor: 0.24, vy: 0.08 });
        band("near", { bottom: true, factor: 0.42, vy: 0.14 });
        band("snow1", { h: H, factor: 0.5, drift: 8, driftY: -22 });
        break;
      case "inferno":
        band("stars", { factor: 0.02, h: H, alpha: 0.8 });
        if (scene.textures.exists("crx-blackhole")) {
          const bh = scene.add.sprite(Math.round(W * 0.68), 54, "crx-blackhole").setScrollFactor(0).setDepth(depth++);
          if (!reduced) bh.play("crx-blackhole-spin");
          floaters.push({ obj: bh, baseX: 0.68, y: 54, factor: 0.006 });
          all.push(bh);
        }
        floater(k("moon1"), 0.14, 40, 0.012);
        band("far", { bottom: true, factor: 0.1, vy: 0.04 });
        band("mid", { bottom: true, factor: 0.22, vy: 0.08 });
        band("embers", { h: H, factor: 0.3, drift: 4, driftY: 18, alpha: 0.85 });
        band("near", { bottom: true, factor: 0.42, vy: 0.14 });
        if (!reduced && scene.textures.exists("crx-streak")) {
          for (let i = 0; i < 2; i++) {
            const m = scene.add.image(-100, -100, "crx-streak").setScrollFactor(0).setDepth(depth++).setVisible(false);
            meteors.push(m);
            all.push(m);
          }
        }
        break;
      case "academy":
        band("stars", { factor: 0.015, h: H, alphaWave: [0.85, 0.15, 1.3] });
        band("stars2", { factor: 0.03, h: H, alphaWave: [0.7, 0.3, 0.9] });
        band("farplanets", { factor: 0.05, y: 10, h: 160 });
        floater(k("bigplanet"), 0.72, 48, 0.01);
        floater(k("ringplanet"), 0.2, 52, 0.02);
        band("far", { bottom: true, factor: 0.1, vy: 0.04 });
        band("mid", { bottom: true, factor: 0.25, vy: 0.08 });
        break;
      case "title":
        floater(k("giant"), 0.72, 64, 0.01);
        floater(k("moon1"), 0.2, 30, 0.02);
        floater(k("moon2"), 0.3, 50, 0.025);
        band("far", { bottom: true, factor: 0.1, vy: 0.03 });
        band("mid", { bottom: true, factor: 0.2, vy: 0.06 });
        band("near", { bottom: true, factor: 0.4, vy: 0.1 });
        break;
    }
    // floaters were created after some bands; keep painter's order by depth assignment above.
    apply(lastCam[0], lastCam[1]);
  };

  const teardown = () => {
    for (const o of all) o.destroy();
    all = [];
    bands = [];
    floaters = [];
    meteors = [];
  };

  const apply = (camX: number, camY: number) => {
    const t = scene.time.now / 1000;
    const W = scene.scale.width;
    if (firstCamY === null) firstCamY = camY;
    const dy = firstCamY - camY;
    for (const b of bands) {
      b.obj.tilePositionX = Math.round(camX * b.factor + t * b.drift);
      if (b.driftY) b.obj.tilePositionY = Math.round(-t * b.driftY);
      if (b.vy) b.obj.y = b.baseY + Math.max(-40, Math.min(40, Math.round(dy * b.vy)));
      if (b.alphaWave) {
        const [base, amp, sp] = b.alphaWave;
        b.obj.setAlpha(Math.max(0, Math.min(1, base + amp * Math.sin(t * sp * motion))));
      }
    }
    for (const f of floaters) {
      const span = W + f.obj.width;
      const x = f.baseX * W - camX * f.factor;
      f.obj.x = Math.round((((x + f.obj.width / 2) % span) + span) % span - f.obj.width / 2);
      f.obj.y = f.y;
    }
    // meteors: deterministic schedule, one every ~3.5 s per slot
    meteors.forEach((m, i) => {
      const period = 3.4 + i * 1.7;
      const phase = (t + i * 1.3) / period;
      const n = Math.floor(phase);
      const p = phase - n;
      if (p > 0.32) {
        m.setVisible(false);
        return;
      }
      const sx = (0.25 + hash2(n, i, 61) * 0.9) * W;
      const sy = 10 + hash2(n, i, 62) * 60;
      m.setVisible(true);
      m.x = Math.round(sx - p * 420);
      m.y = Math.round(sy + p * 210);
      m.setAlpha(p < 0.05 ? p / 0.05 : p > 0.26 ? (0.32 - p) / 0.06 : 1);
    });
  };

  const onResize = () => {
    teardown();
    build();
  };
  build();
  scene.scale.on("resize", onResize);

  return {
    update(camX: number, camY: number) {
      lastCam = [camX, camY];
      apply(camX, camY);
    },
    destroy() {
      scene.scale.off("resize", onResize);
      teardown();
    },
  };
}
