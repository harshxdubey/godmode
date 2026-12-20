// Cosmic Run — tiny pixel-art toolkit. Sprites are authored as rows of characters; each character maps to a colour in a
// palette ('.' and ' ' are transparent). Frames are painted once at boot into a canvas and registered as a Phaser
// spritesheet, so the art is crisp (nearest-neighbour), versioned in Git and needs no binary files.
//
// Browser-only (uses document.createElement). Import from client components / Phaser scenes only.

import type * as Phaser from "phaser";

export type Palette = Record<string, string>;

export interface SheetSpec {
  key: string;
  /** frame width / height in pixels */
  w: number;
  h: number;
  /** each frame is an array of h strings of length w */
  frames: string[][];
  palette: Palette;
}

/** Paint one frame into a 2D context at (ox, oy). Rows shorter than w are padded with transparency. */
export function paintFrame(ctx: CanvasRenderingContext2D, rows: string[], palette: Palette, ox: number, oy: number) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      if (c === "." || c === " ") continue;
      const col = palette[c];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
}

/** Mirror a frame horizontally (for authoring symmetric art from half a sprite, or left/right variants). */
export function mirror(rows: string[]): string[] {
  return rows.map((r) => r.split("").reverse().join(""));
}

/** Create a canvas with all frames laid out left-to-right. */
export function sheetCanvas(spec: SheetSpec): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = spec.w * spec.frames.length;
  canvas.height = spec.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas unavailable");
  ctx.imageSmoothingEnabled = false;
  spec.frames.forEach((f, i) => paintFrame(ctx, f, spec.palette, i * spec.w, 0));
  return canvas;
}

/** Register a spritesheet texture (frames indexed 0..n-1) from a canvas. Safe to call twice (no-op). */
export function addCanvasSheet(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement, fw: number, fh: number) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.addCanvas(key, canvas);
  if (!tex) return;
  const cols = Math.floor(canvas.width / fw);
  const rows = Math.floor(canvas.height / fh);
  let i = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) tex.add(i++, 0, c * fw, r * fh, fw, fh);
}

/** Paint + register in one call. */
export function addSheet(scene: Phaser.Scene, spec: SheetSpec) {
  addCanvasSheet(scene, spec.key, sheetCanvas(spec), spec.w, spec.h);
}

/** Create an animation once (no-op if it already exists). */
export function addAnim(scene: Phaser.Scene, key: string, texture: string, frames: number[], frameRate: number, repeat = -1) {
  if (scene.anims.exists(key)) return;
  scene.anims.create({
    key,
    frames: frames.map((f) => ({ key: texture, frame: f })),
    frameRate,
    repeat,
  });
}

/** Free-form painter: draw into a fresh canvas with a callback, then register it as a sheet. */
export function paintSheet(
  scene: Phaser.Scene,
  key: string,
  fw: number,
  fh: number,
  frames: number,
  paint: (ctx: CanvasRenderingContext2D, frame: number, ox: number) => void,
) {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement("canvas");
  canvas.width = fw * frames;
  canvas.height = fh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < frames; i++) paint(ctx, i, i * fw);
  addCanvasSheet(scene, key, canvas, fw, fh);
}
