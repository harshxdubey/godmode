// Astro — the Cosmic Run hero. 24×24 frames, facing right, feet on the bottom row.
// Built from shaded parts (helmet, visor, torso, limbs, jetpack) so every animation frame keeps the same proportions,
// palette and outline weight.

import { INK, Raster } from "./raster";

const SUIT = ["#ffffff", "#eeeaf6", "#c3bdd8", "#8a82a8"] as const; // white suit, cool lilac shadows
const SUIT_IN = "#6c6490"; // inner line on white
const ORANGE = ["#ffd58a", "#ff9d3a", "#e2621c", "#9e3516"] as const;
const SLATE = ["#a7adc8", "#7d83a6", "#565b7e", "#383b5c"] as const;
const VISOR = ["#e8fbff", "#5fd0ff", "#2b86dc", "#1a3f94"] as const;
const VISOR_IN = "#10215a";
const FLAME = ["#fff8c4", "#ffd23a", "#ff7a1e", "#d8381a"] as const;

type Eyes = "open" | "blink" | "happy" | "hurt" | "wide";

export interface AstroPose {
  /** upper-body offset (bob / lean) */
  bx?: number;
  by?: number;
  /** foot positions relative to rest + lift */
  backFoot?: [number, number];
  frontFoot?: [number, number];
  /** hand positions relative to shoulder */
  backHand?: [number, number];
  frontHand?: [number, number];
  eyes?: Eyes;
  glint?: 0 | 1 | 2;
  flame?: 0 | 1 | 2;
  /** whole sprite vertical offset (airborne frames) */
  lift?: number;
}

const HIP_Y = 19;
const FOOT_Y = 23;

function leg(r: Raster, hipX: number, hipY: number, footX: number, footY: number, back: boolean) {
  const p = new Raster(r.w, r.h);
  const ankleY = footY - 2;
  // thigh/shin: 3-px thick column, white with a shaded right edge
  const steps = Math.max(1, Math.abs(ankleY - hipY));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const x = Math.round(hipX + (footX - hipX) * t);
    const y = Math.round(hipY + (ankleY - hipY) * t);
    p.px(x, y, back ? SUIT[2] : SUIT[1]);
    p.px(x + 1, y, back ? SUIT[2] : SUIT[1]);
    p.px(x + 2, y, back ? SUIT[3] : SUIT[2]);
  }
  // orange knee pad halfway
  const kx = Math.round(hipX + (footX - hipX) * 0.5);
  const ky = Math.round(hipY + (ankleY - hipY) * 0.5);
  if (steps >= 2) {
    p.px(kx + 1, ky, back ? ORANGE[2] : ORANGE[1]);
    p.px(kx + 2, ky, back ? ORANGE[3] : ORANGE[2]);
  }
  // boot: 4×2, toe to the right
  const bt = back ? [SLATE[2], SLATE[2], SLATE[3], SLATE[3]] : SLATE;
  p.rect(footX, footY - 1, 4, 2, bt[1]);
  p.px(footX, footY - 1, bt[0]);
  p.rect(footX, footY, 4, 1, bt[3]);
  p.px(footX + 3, footY - 1, bt[2]);
  r.stamp(p, { inner: back ? INK : SUIT_IN });
}

function arm(r: Raster, sx: number, sy: number, hx: number, hy: number, back: boolean) {
  const p = new Raster(r.w, r.h);
  const ex = sx + hx;
  const ey = sy + hy;
  p.line(sx, sy, ex, ey, back ? SUIT[2] : SUIT[1], 2);
  // shading on lower/right pixels of the sleeve
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      if (!p.get(x, y)) continue;
      if (!p.get(x + 1, y) || !p.get(x, y + 1)) p.px(x, y, back ? SUIT[3] : SUIT[2]);
    }
  // glove
  p.rect(ex, ey, 2, 2, back ? ORANGE[2] : ORANGE[1]);
  p.px(ex + 1, ey + 1, back ? ORANGE[3] : ORANGE[2]);
  if (!back) p.px(ex, ey, ORANGE[0]);
  r.stamp(p, { inner: back ? INK : SUIT_IN });
}

export function astroFrame(pose: AstroPose = {}): Raster {
  const bx = pose.bx ?? 0;
  const by = pose.by ?? 0;
  const [bfx, bfl] = pose.backFoot ?? [0, 0];
  const [ffx, ffl] = pose.frontFoot ?? [0, 0];
  const [bhx, bhy] = pose.backHand ?? [-1, 3];
  const [fhx, fhy] = pose.frontHand ?? [1, 3];
  const r = new Raster(24, 24);

  // back arm (behind everything)
  arm(r, 9 + bx, 14 + by, bhx, bhy, true);

  // jetpack
  const jp = new Raster(24, 24);
  jp.box(4 + bx, 11 + by, 4, 8, SLATE, 1);
  jp.rect(4 + bx, 13 + by, 4, 1, ORANGE[2]);
  jp.px(4 + bx, 13 + by, ORANGE[1]);
  jp.px(5 + bx, 15 + by, "#7ff0ff"); // status light
  jp.rect(5 + bx, 19 + by, 2, 1, SLATE[3]); // nozzle
  r.stamp(jp, { inner: INK });

  // legs
  leg(r, 9 + bx, HIP_Y + by, 8 + bfx, FOOT_Y - bfl, true);
  leg(r, 12 + bx, HIP_Y + by, 12 + ffx, FOOT_Y - ffl, false);

  // torso (chubby, rounded) with belt + chest badge
  const t = new Raster(24, 24);
  t.ell(12.5 + bx, 16.6 + by, 4.4, 3.4, SUIT, { hi: 0.05 });
  for (let x = 8; x <= 17; x++) {
    t.onto(x + bx, 18 + by, x > 14 ? ORANGE[2] : ORANGE[1]);
  }
  t.onto(11 + bx, 18 + by, ORANGE[0]);
  t.onto(14 + bx, 15 + by, "#7ff0ff");
  t.onto(15 + bx, 15 + by, "#2b86dc");
  t.onto(14 + bx, 16 + by, "#2b86dc");
  t.onto(15 + bx, 16 + by, "#1a3f94");
  r.stamp(t, { inner: SUIT_IN });

  // helmet
  const h = new Raster(24, 24);
  h.ell(11.6 + bx, 9.1 + by, 6.1, 5.35, SUIT, { hi: 0.06 });
  // orange neck ring along the helmet base
  for (let x = 6; x <= 18; x++) h.onto(x + bx, 14 + by, x > 14 ? ORANGE[2] : ORANGE[1]);
  for (let x = 6; x <= 18; x++) if (h.get(x + bx, 14 + by) && !h.get(x + bx, 15 + by)) h.onto(x + bx, 13 + by, h.get(x + bx, 13 + by) ?? SUIT[2]);
  r.stamp(h, { inner: SUIT_IN });

  // antenna
  r.px(7 + bx, 3 + by, SLATE[2]);
  r.px(7 + bx, 2 + by, ORANGE[1]);
  r.px(6 + bx, 2 + by, INK);
  r.px(8 + bx, 2 + by, INK);
  r.px(7 + bx, 1 + by, INK);
  r.px(6 + bx, 3 + by, INK);
  r.px(8 + bx, 3 + by, INK);

  // visor
  const v = new Raster(24, 24);
  v.ell(14.4 + bx, 9.3 + by, 3.9, 3.0, VISOR, { hi: 0 });
  // reflective band: lighter top rows
  for (let x = 0; x < 24; x++) {
    const top = [...Array(24).keys()].find((y) => v.get(x, y));
    if (top !== undefined) v.px(x, top, VISOR[1]);
  }
  // specular streak (2 px) + glint
  const g = pose.glint ?? 0;
  v.onto(12 + bx, 8 + by, VISOR[0]);
  v.onto(13 + bx, 7 + by, VISOR[0]);
  if (g === 1) v.onto(14 + bx, 7 + by, VISOR[0]);
  if (g === 2) {
    v.onto(14 + bx, 7 + by, VISOR[0]);
    v.onto(15 + bx, 7 + by, VISOR[0]);
  }
  // eyes
  const eyes = pose.eyes ?? "open";
  const ex = 15 + bx;
  const ey = 9 + by;
  const W = "#ffffff";
  if (eyes === "open" || eyes === "wide") {
    v.onto(ex, ey, W);
    v.onto(ex, ey + 1, W);
    v.onto(ex + 2, ey, W);
    v.onto(ex + 2, ey + 1, W);
    if (eyes === "wide") {
      v.onto(ex, ey - 1, W);
      v.onto(ex + 2, ey - 1, W);
    }
  } else if (eyes === "blink") {
    v.onto(ex, ey + 1, W);
    v.onto(ex + 2, ey + 1, W);
  } else if (eyes === "happy") {
    // ^ ^
    v.onto(ex - 1, ey + 1, W);
    v.onto(ex, ey, W);
    v.onto(ex + 1, ey + 1, W);
    v.onto(ex + 2, ey, W);
    v.onto(ex + 3, ey + 1, W);
  } else if (eyes === "hurt") {
    // > <
    v.onto(ex - 1, ey - 1, W);
    v.onto(ex, ey, W);
    v.onto(ex - 1, ey + 1, W);
    v.onto(ex + 3, ey - 1, W);
    v.onto(ex + 2, ey, W);
    v.onto(ex + 3, ey + 1, W);
  }
  r.stamp(v, { inner: VISOR_IN });

  // front arm on top
  arm(r, 14 + bx, 14 + by, fhx, fhy, false);

  // jetpack flame (glowing, no ink)
  const f = pose.flame ?? 0;
  if (f) {
    const fx = 5 + bx;
    const fy = 20 + by;
    r.px(fx, fy, FLAME[0]);
    r.px(fx + 1, fy, FLAME[1]);
    r.px(fx, fy + 1, FLAME[1]);
    r.px(fx + 1, fy + 1, FLAME[2]);
    if (f === 2) {
      r.px(fx, fy + 2, FLAME[2]);
      r.px(fx + 1, fy + 2, FLAME[3]);
      r.px(fx - 1, fy + 1, FLAME[3]);
    } else {
      r.px(fx + 1, fy + 2, FLAME[3]);
    }
  }

  if (pose.lift) return r.shifted(0, -pose.lift);
  return r;
}

function cycle(n: number, stride: number, lift: number, extra: Partial<AstroPose> = {}, armSwing = 2): Raster[] {
  const out: Raster[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const fdx = Math.round(stride * Math.cos(a));
    const bdx = -fdx;
    const fl = Math.max(0, Math.round(lift * Math.sin(a)));
    const bl = Math.max(0, Math.round(-lift * Math.sin(a)));
    const bob = Math.abs(Math.sin(a)) > 0.7 ? -1 : 0;
    const sw = Math.round(armSwing * Math.cos(a));
    out.push(
      astroFrame({
        by: bob + (extra.by ?? 0),
        bx: extra.bx ?? 0,
        frontFoot: [fdx, fl],
        backFoot: [bdx, bl],
        frontHand: [-sw + (extra.frontHand?.[0] ?? 1), extra.frontHand?.[1] ?? 3],
        backHand: [sw + (extra.backHand?.[0] ?? -1), extra.backHand?.[1] ?? 3],
        eyes: extra.eyes,
      }),
    );
  }
  return out;
}

/** Frame order of the astro sheet. */
export const ASTRO_FRAMES = {
  idle: [0, 1, 2, 3],
  walk: [4, 5, 6, 7, 8, 9],
  run: [10, 11, 12, 13, 14, 15],
  jump: [16, 17],
  fall: [18, 19],
  land: [20],
  hurt: [21, 22],
  victory: [23, 24, 25, 26],
} as const;

export function buildAstro(): Raster[] {
  const frames: Raster[] = [];
  // idle: breathing (upper body dips 1px), blink on frame 3, glint travels
  frames.push(astroFrame({ glint: 0 }));
  frames.push(astroFrame({ glint: 1 }));
  frames.push(astroFrame({ by: 1, glint: 2, backHand: [-1, 2], frontHand: [1, 2] }));
  frames.push(astroFrame({ by: 1, eyes: "blink", backHand: [-1, 2], frontHand: [1, 2] }));
  // walk
  frames.push(...cycle(6, 2, 1));
  // run (lean forward, bent arms, bigger stride)
  frames.push(...cycle(6, 3, 2, { bx: 1, frontHand: [1, 1], backHand: [-2, 1] }, 1));
  // jump: tucked, rising, flame
  frames.push(astroFrame({ backFoot: [-1, 2], frontFoot: [1, 3], backHand: [-2, -3], frontHand: [2, -4], flame: 2, eyes: "wide" }));
  frames.push(astroFrame({ backFoot: [-1, 2], frontFoot: [1, 3], backHand: [-2, -3], frontHand: [2, -3], flame: 1, eyes: "wide" }));
  // fall: arms up, legs dangling
  frames.push(astroFrame({ backFoot: [-1, 0], frontFoot: [1, 1], backHand: [-3, -4], frontHand: [2, -5], eyes: "wide" }));
  frames.push(astroFrame({ backFoot: [-1, 1], frontFoot: [1, 0], backHand: [-3, -5], frontHand: [2, -4], eyes: "wide" }));
  // land: squash — body drops 2, feet wide, arms out
  frames.push(astroFrame({ by: 2, backFoot: [-2, 0], frontFoot: [2, 0], backHand: [-3, 1], frontHand: [3, 1], eyes: "blink" }));
  // hurt: recoil backwards; second frame flashes
  const hurt = astroFrame({ bx: -1, backFoot: [-2, 0], frontFoot: [1, 1], backHand: [-3, -3], frontHand: [2, -4], eyes: "hurt" });
  frames.push(hurt);
  frames.push(hurt.recolor({ [SUIT[1]]: "#ffd2dc", [SUIT[2]]: "#ff9fb4", [SUIT[3]]: "#d0607e", [SUIT[0]]: "#ffffff" }));
  // victory: hop + fist pump + wave
  frames.push(astroFrame({ eyes: "happy", backHand: [-1, 3], frontHand: [2, -1], glint: 1 }));
  frames.push(astroFrame({ eyes: "happy", backFoot: [0, 2], frontFoot: [1, 3], backHand: [-2, -3], frontHand: [1, -6], flame: 1, glint: 2 }));
  frames.push(astroFrame({ eyes: "happy", backFoot: [0, 1], frontFoot: [1, 2], backHand: [-2, -4], frontHand: [2, -6], flame: 2, glint: 2 }));
  frames.push(astroFrame({ eyes: "happy", backHand: [-1, 3], frontHand: [3, -5], glint: 1 }));
  return frames;
}
