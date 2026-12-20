// Cosmic Run — a tiny layered pixel raster used to build the character sprites.
//
// Sprites are composed from "parts" (helmet, torso, limbs, shells…). Each part is painted into its own layer with
// shaded fills (top-left light source, 3–4 tones), then stamped onto the frame with a 1-px outline: the outline is the
// shared dark ink (#1a1426) where it falls on empty space and a darker tone of the part where it falls over another
// part ("selective outlining", as in classic 16-bit sprites). Everything is integer pixels — no anti-aliasing.

import type * as Phaser from "phaser";
import { addCanvasSheet } from "../pixel";

export const INK = "#1a1426";

export type Tones = readonly string[]; // [highlight, light, mid, dark] (3 entries allowed: light, mid, dark)

export class Raster {
  readonly w: number;
  readonly h: number;
  readonly d: (string | null)[];

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.d = new Array(w * h).fill(null);
  }

  get(x: number, y: number): string | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.d[y * this.w + x];
  }

  px(x: number, y: number, c: string | null) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[y * this.w + x] = c;
  }

  /** Set a pixel only where something is already painted (details that must stay inside the silhouette). */
  onto(x: number, y: number, c: string) {
    if (this.get(Math.round(x), Math.round(y))) this.px(x, y, c);
  }

  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }

  line(x0: number, y0: number, x1: number, y1: number, c: string, brush = 1) {
    x0 = Math.round(x0);
    y0 = Math.round(y0);
    x1 = Math.round(x1);
    y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.rect(x0, y0, brush, brush, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Fill pixels whose centre passes `test`, shading by position inside the bbox ellipse (light from top-left). */
  fillShaded(
    test: (x: number, y: number) => boolean,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    tones: Tones,
    opts: { lx?: number; ly?: number; flat?: boolean; hi?: number } = {},
  ) {
    const t = tones.length >= 4 ? tones : [tones[0], tones[0], tones[1], tones[2]];
    const lx = opts.lx ?? -0.62;
    const ly = opts.ly ?? -0.78;
    const cx = bx + bw / 2;
    const cy = by + bh / 2;
    const x0 = Math.floor(bx);
    const y0 = Math.floor(by);
    for (let y = y0; y < Math.ceil(by + bh); y++) {
      for (let x = x0; x < Math.ceil(bx + bw); x++) {
        if (!test(x + 0.5, y + 0.5)) continue;
        const nx = (x + 0.5 - cx) / (bw / 2);
        const ny = (y + 0.5 - cy) / (bh / 2);
        const r = Math.sqrt(nx * nx + ny * ny);
        const dot = nx * lx + ny * ly; // >0 faces the light
        let c: string;
        if (opts.flat) c = t[1];
        else if (dot < -0.28 || (r > 0.86 && dot < 0.25)) c = t[3];
        else if (dot < 0.22) c = t[2];
        else c = t[1];
        const hx = nx - lx * 0.5;
        const hy = ny - ly * 0.5;
        if (!opts.flat && tones.length >= 4 && hx * hx + hy * hy < (opts.hi ?? 0.09)) c = t[0];
        this.px(x, y, c);
      }
    }
  }

  ell(cx: number, cy: number, rx: number, ry: number, tones: Tones | string, opts: { hi?: number; flat?: boolean } = {}) {
    const test = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    if (typeof tones === "string") {
      this.fillShaded(test, cx - rx, cy - ry, rx * 2, ry * 2, [tones, tones, tones], { flat: true });
    } else this.fillShaded(test, cx - rx, cy - ry, rx * 2, ry * 2, tones, opts);
  }

  poly(pts: [number, number][], tones: Tones | string, opts: { hi?: number; flat?: boolean } = {}) {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const bx = Math.min(...xs);
    const by = Math.min(...ys);
    const bw = Math.max(...xs) - bx;
    const bh = Math.max(...ys) - by;
    const test = (x: number, y: number) => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i];
        const [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
    const t = typeof tones === "string" ? [tones, tones, tones] : tones;
    this.fillShaded(test, bx, by, Math.max(1, bw), Math.max(1, bh), t, { ...opts, flat: typeof tones === "string" || opts.flat });
  }

  /** Rounded box with shading: light top/left, dark bottom/right. */
  box(x: number, y: number, w: number, h: number, tones: Tones, round = 1) {
    const t = tones.length >= 4 ? tones : [tones[0], tones[0], tones[1], tones[2]];
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const corner = round > 0 && (i === 0 || i === w - 1) && (j === 0 || j === h - 1);
        if (corner) continue;
        let c = t[1];
        if (i === w - 1 || j === h - 1) c = t[3];
        else if (i >= w - 2 && w > 3) c = t[2];
        else if (j >= h - 2 && h > 3) c = t[2];
        if (i === 1 && j === 1 && tones.length >= 4 && w > 3 && h > 3) c = t[0];
        this.px(x + i, y + j, c);
      }
    }
  }

  /** Stamp another raster on top. Its 1-px outline is drawn as INK over empty space and `inner` over existing paint. */
  stamp(part: Raster, opts: { outline?: string | null; inner?: string | null; dx?: number; dy?: number } = {}) {
    const outline = opts.outline === undefined ? INK : opts.outline;
    const inner = opts.inner === undefined ? outline : opts.inner;
    const dx = opts.dx ?? 0;
    const dy = opts.dy ?? 0;
    if (outline || inner) {
      for (let y = -1; y <= part.h; y++) {
        for (let x = -1; x <= part.w; x++) {
          if (part.get(x, y)) continue;
          if (!(part.get(x - 1, y) || part.get(x + 1, y) || part.get(x, y - 1) || part.get(x, y + 1))) continue;
          const cur = this.get(x + dx, y + dy);
          const c = cur ? inner : outline;
          if (c) this.px(x + dx, y + dy, c);
        }
      }
    }
    for (let y = 0; y < part.h; y++) {
      for (let x = 0; x < part.w; x++) {
        const c = part.get(x, y);
        if (c) this.px(x + dx, y + dy, c);
      }
    }
  }

  /** Add the outer ink outline to anything not yet outlined. */
  outline(c = INK) {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y)) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push(y * this.w + x);
      }
    for (const i of add) this.d[i] = c;
  }

  clone(): Raster {
    const r = new Raster(this.w, this.h);
    for (let i = 0; i < this.d.length; i++) r.d[i] = this.d[i];
    return r;
  }

  /** Shift contents (used for bob / squash offsets). */
  shifted(dx: number, dy: number): Raster {
    const r = new Raster(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) r.px(x + dx, y + dy, this.get(x, y));
    return r;
  }

  /** Replace colours via a map (palette swaps). */
  recolor(map: Record<string, string>): Raster {
    const r = this.clone();
    for (let i = 0; i < r.d.length; i++) {
      const c = r.d[i];
      if (c && map[c]) r.d[i] = map[c];
    }
    return r;
  }

  /** Every painted pixel becomes `c` (hit flash). Keeps the ink outline if keepInk. */
  silhouette(c: string, keepInk = true): Raster {
    const r = this.clone();
    for (let i = 0; i < r.d.length; i++) if (r.d[i] && !(keepInk && r.d[i] === INK)) r.d[i] = c;
    return r;
  }

  flipX(): Raster {
    const r = new Raster(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) r.px(this.w - 1 - x, y, this.get(x, y));
    return r;
  }

  /** Vertical squash: rows are resampled (nearest) to `newH`, anchored to the bottom row. */
  squashY(newH: number, widen = 0): Raster {
    const r = new Raster(this.w, this.h);
    // find content bounds
    let top = this.h;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.get(x, y) && y < top) top = y;
    const oldH = this.h - top;
    for (let y = 0; y < newH; y++) {
      const sy = top + Math.min(oldH - 1, Math.floor((y * oldH) / newH));
      for (let x = 0; x < this.w; x++) {
        const c = this.get(x, sy);
        if (!c) continue;
        const ty = this.h - newH + y;
        const cx = this.w / 2;
        const tx = x < cx ? x - widen : x + widen;
        r.px(tx, ty, c);
        if (widen) for (let k = 1; k <= widen; k++) r.px(x < cx ? tx + k : tx - k, ty, r.get(x < cx ? tx + k : tx - k, ty) ?? c);
      }
    }
    return r;
  }
}

/** Render raster frames into a canvas sheet and register it as a Phaser spritesheet texture. */
export function registerRasters(scene: Phaser.Scene, key: string, frames: Raster[]) {
  if (scene.textures.exists(key) || frames.length === 0) return;
  const fw = frames[0].w;
  const fh = frames[0].h;
  const canvas = document.createElement("canvas");
  canvas.width = fw * frames.length;
  canvas.height = fh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  frames.forEach((f, i) => {
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) {
        const c = f.get(x, y);
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(i * fw + x, y, 1, 1);
      }
  });
  addCanvasSheet(scene, key, canvas, fw, fh);
}

/** Deterministic tiny PRNG for sparkles / debris so frames are stable across reloads. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
