// Cosmic Run — environment art helpers: a fast RGBA pixel buffer (for tiles and big parallax layers), colour maths,
// deterministic hashing and ordered dithering. Integer pixels only; nothing here ever smooths or anti-aliases.
//
// Browser-only (canvas). Import from Phaser scenes / client components only.

import type * as Phaser from "phaser";
import { addCanvasSheet } from "../pixel";

export type WorldId = "academy" | "lost" | "frozen" | "inferno";
export const WORLD_IDS: readonly WorldId[] = ["academy", "lost", "frozen", "inferno"];

/** Shared dark ink used for outlines across every Cosmic Run sprite. */
export const INK = "#1a1426";

export type RGB = [number, number, number];

const hexCache = new Map<string, RGB>();
export function rgb(hex: string): RGB {
  let c = hexCache.get(hex);
  if (!c) {
    const h = hex.replace("#", "");
    c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    hexCache.set(hex, c);
  }
  return c;
}

export function hex(c: RGB): string {
  return "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

export function mix(a: string, b: string, t: number): string {
  const A = rgb(a);
  const B = rgb(b);
  return hex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/** Deterministic 0..1 hash of integer coordinates. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 4×4 Bayer matrix (0..15) for ordered dithering. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function bayer(x: number, y: number): number {
  return (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

/** Pick from a tone ramp with ordered dithering between neighbouring tones. t in 0..1 (0 = first tone). */
export function ramp(tones: readonly string[], t: number, x: number, y: number, band = 1): string {
  const n = tones.length - 1;
  const v = Math.max(0, Math.min(0.9999, t)) * n;
  const i = Math.floor(v);
  // band < 1 keeps tones solid and only dithers a narrow strip around each boundary (cleaner, less "noisy")
  const f = Math.max(0, Math.min(1, (v - i - 0.5) / band + 0.5));
  return f > bayer(x, y) ? tones[Math.min(n, i + 1)] : tones[i];
}

/** Simple RGBA pixel buffer. */
export class Buf {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8ClampedArray;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  set(x: number, y: number, c: string | null, a = 255) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (!this.inside(x, y)) return;
    const i = (y * this.w + x) * 4;
    if (c === null) {
      this.data[i + 3] = 0;
      return;
    }
    const [r, g, b] = rgb(c);
    this.data[i] = r;
    this.data[i + 1] = g;
    this.data[i + 2] = b;
    this.data[i + 3] = a;
  }

  /** Set only where already painted. */
  onto(x: number, y: number, c: string, a = 255) {
    if (this.alpha(x, y) > 0) this.set(x, y, c, a);
  }

  alpha(x: number, y: number): number {
    x = Math.floor(x);
    y = Math.floor(y);
    if (!this.inside(x, y)) return 0;
    return this.data[(y * this.w + x) * 4 + 3];
  }

  getHex(x: number, y: number): string | null {
    if (this.alpha(x, y) === 0) return null;
    const i = (Math.floor(y) * this.w + Math.floor(x)) * 4;
    return hex([this.data[i], this.data[i + 1], this.data[i + 2]]);
  }

  rect(x: number, y: number, w: number, h: number, c: string, a = 255) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a);
  }

  /** Copy a region from another buffer (optionally mirrored horizontally). Transparent source pixels are skipped. */
  blit(src: Buf, sx: number, sy: number, w: number, h: number, dx: number, dy: number, flipX = false) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const fx = flipX ? sx + w - 1 - i : sx + i;
        if (!src.inside(fx, sy + j)) continue;
        const si = ((sy + j) * src.w + fx) * 4;
        if (src.data[si + 3] === 0) continue;
        const X = dx + i;
        const Y = dy + j;
        if (!this.inside(X, Y)) continue;
        const di = (Y * this.w + X) * 4;
        this.data[di] = src.data[si];
        this.data[di + 1] = src.data[si + 1];
        this.data[di + 2] = src.data[si + 2];
        this.data[di + 3] = src.data[si + 3];
      }
  }

  /** Replace exact colours. Unmapped colours stay; a null target clears the pixel. */
  remap(map: Record<string, string | null>) {
    const m = new Map<number, RGB | null>();
    for (const [k, v] of Object.entries(map)) {
      const c = rgb(k.toLowerCase());
      m.set((c[0] << 16) | (c[1] << 8) | c[2], v === null ? null : rgb(v));
    }
    for (let i = 0; i < this.data.length; i += 4) {
      if (this.data[i + 3] === 0) continue;
      const k = (this.data[i] << 16) | (this.data[i + 1] << 8) | this.data[i + 2];
      if (!m.has(k)) continue;
      const v = m.get(k);
      if (v === null || v === undefined) this.data[i + 3] = 0;
      else {
        this.data[i] = v[0];
        this.data[i + 1] = v[1];
        this.data[i + 2] = v[2];
      }
    }
    return this;
  }

  clone(): Buf {
    const b = new Buf(this.w, this.h);
    b.data.set(this.data);
    return b;
  }

  crop(x: number, y: number, w: number, h: number): Buf {
    const b = new Buf(w, h);
    b.blit(this, x, y, w, h, 0, 0);
    return b;
  }

  toCanvas(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = this.w;
    canvas.height = this.h;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const img = ctx.createImageData(this.w, this.h);
      img.data.set(this.data);
      ctx.putImageData(img, 0, 0);
    }
    return canvas;
  }
}

/** Read a loaded Phaser image texture into a Buf (null if it is missing, e.g. a failed download). */
export function imageBuf(scene: Phaser.Scene, key: string): Buf | null {
  if (!scene.textures.exists(key)) return null;
  const src = scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  if (!src || !src.width) return null;
  const canvas = document.createElement("canvas");
  canvas.width = src.width;
  canvas.height = src.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(src, 0, 0);
  const b = new Buf(src.width, src.height);
  b.data.set(ctx.getImageData(0, 0, src.width, src.height).data);
  return b;
}

/** Register a Buf as a spritesheet (frames row-major). No-op if the key exists. */
export function addBufSheet(scene: Phaser.Scene, key: string, buf: Buf, fw: number, fh: number) {
  if (scene.textures.exists(key)) return;
  addCanvasSheet(scene, key, buf.toCanvas(), fw, fh);
}

/** Register a Buf as a single-frame image texture. */
export function addBufImage(scene: Phaser.Scene, key: string, buf: Buf) {
  if (scene.textures.exists(key)) return;
  scene.textures.addCanvas(key, buf.toCanvas());
}

/** Lay out equally sized frames left-to-right in one Buf. */
export function strip(frames: Buf[]): Buf {
  const fw = frames[0].w;
  const fh = frames[0].h;
  const out = new Buf(fw * frames.length, fh);
  frames.forEach((f, i) => out.blit(f, 0, 0, fw, fh, i * fw, 0));
  return out;
}

/** Add a 1-px outline (colour c) around every opaque pixel, on transparent neighbours only. */
export function outlineBuf(b: Buf, c = INK) {
  const add: [number, number][] = [];
  for (let y = 0; y < b.h; y++)
    for (let x = 0; x < b.w; x++) {
      if (b.alpha(x, y)) continue;
      if (b.alpha(x - 1, y) > 128 || b.alpha(x + 1, y) > 128 || b.alpha(x, y - 1) > 128 || b.alpha(x, y + 1) > 128)
        add.push([x, y]);
    }
  for (const [x, y] of add) b.set(x, y, c);
}

/** Respect the OS "reduce motion" setting for ambient animation. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
