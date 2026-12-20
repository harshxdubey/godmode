// Cosmic Run — bosses: Frost Warden (32×32 mini-boss) and the Void Titan (64×64 final boss) with its hands (24×24).

import { INK, Raster, rng } from "./raster";

// ======================================================================================================== FROST WARDEN
const FUR = ["#ffffff", "#e2eefc", "#a6bde4", "#6a80b8"] as const;
const FUR_IN = "#4a5e9a";
const PLATE = ["#b8c4e8", "#6c7cb8", "#455290", "#2a3166"] as const;
const PLATE_IN = "#222a52";
const ICE = ["#ffffff", "#b8f6ff", "#5ad2f6", "#2a8ad0"] as const;
const ICE_IN = "#1d5a9a";
const EYE = ["#ffffff", "#9ffcff", "#2fe0ff"] as const;

interface WardenPose {
  bx?: number;
  by?: number;
  legA?: [number, number]; // back leg foot offset x, lift
  legB?: [number, number]; // front leg
  fist?: [number, number]; // front fist offset from rest
  eyes?: "glow" | "bright" | "dizzy";
  stars?: number; // dizzy star phase, -1 = none
}

function wardenFrame(p: WardenPose = {}): Raster {
  const bx = p.bx ?? 0;
  const by = p.by ?? 0;
  const r = new Raster(32, 32);

  // back arm
  const ba = new Raster(32, 32);
  ba.ell(9 + bx, 19 + by, 3.5, 4.5, FUR, { hi: 0 });
  ba.box(6 + bx, 22 + by, 6, 5, PLATE, 1);
  r.stamp(ba, { inner: INK });

  // ice crystal cluster on the back
  const ic = new Raster(32, 32);
  ic.poly([[5 + bx, 13 + by], [3 + bx, 4 + by], [7 + bx, 0.5 + by], [9 + bx, 11 + by]], ICE, { hi: 0.15 });
  ic.poly([[8 + bx, 12 + by], [9.5 + bx, 3 + by], [12.5 + bx, 1.5 + by], [13 + bx, 11 + by]], ICE, { hi: 0.15 });
  ic.poly([[1.5 + bx, 13 + by], [0.5 + bx, 8 + by], [3.5 + bx, 7 + by], [5 + bx, 13 + by]], ICE, { hi: 0.15 });
  // facet lines
  ic.onto(6 + bx, 4 + by, ICE[0]);
  ic.onto(6 + bx, 5 + by, ICE[0]);
  ic.onto(11 + bx, 4 + by, ICE[0]);
  ic.onto(11 + bx, 5 + by, ICE[1]);
  r.stamp(ic, { inner: ICE_IN });

  // legs
  const legs = new Raster(32, 32);
  const [ax, al] = p.legA ?? [0, 0];
  const [fx, fl] = p.legB ?? [0, 0];
  legs.box(9 + bx + ax, 24 + by - al, 6, 9 - by + al, PLATE, 1);
  legs.box(8 + ax, 29 - al, 8, 3, PLATE, 1);
  r.stamp(legs, { inner: PLATE_IN });
  const legs2 = new Raster(32, 32);
  legs2.box(16 + bx + fx, 24 + by - fl, 6, 9 - by + fl, PLATE, 1);
  legs2.box(16 + fx, 29 - fl, 8, 3, PLATE, 1);
  legs2.rect(17 + fx, 30 - fl, 6, 1, ICE[2]);
  r.stamp(legs2, { inner: PLATE_IN });

  // shaggy body
  const b = new Raster(32, 32);
  b.ell(15 + bx, 17 + by, 9.5, 8.5, FUR, { hi: 0.03 });
  // fur clumps: darker strands
  for (const [x, y] of [
    [9, 14],
    [11, 20],
    [8, 18],
    [13, 23],
    [10, 11],
  ])
    b.onto(x + bx, y + by, FUR[2]);
  for (let x = 7; x <= 23; x += 2) b.onto(x + bx, 24 + by + (x % 4 === 1 ? 1 : 0), FUR[3]);
  // steel belt
  for (let x = 6; x <= 25; x++) {
    b.onto(x + bx, 22 + by, PLATE[2]);
    b.onto(x + bx, 21 + by, PLATE[1]);
  }
  b.onto(15 + bx, 21 + by, ICE[1]);
  b.onto(15 + bx, 22 + by, ICE[2]);
  r.stamp(b, { inner: FUR_IN });
  // chest plate with a glowing ice core
  const cp = new Raster(32, 32);
  cp.box(12 + bx, 13 + by, 8, 7, PLATE, 2);
  r.stamp(cp, { inner: PLATE_IN });
  r.rect(15 + bx, 15 + by, 2, 2, ICE[1]);
  r.px(15 + bx, 15 + by, ICE[0]);
  r.px(14 + bx, 16 + by, ICE[3]);
  r.px(17 + bx, 16 + by, ICE[3]);

  // head (sunk between the shoulders, forward)
  const h = new Raster(32, 32);
  h.ell(22 + bx, 10 + by, 6.2, 5.6, FUR, { hi: 0.05 });
  r.stamp(h, { inner: FUR_IN });
  // steel face plate with a visor slit, lower jaw with teeth
  const fp = new Raster(32, 32);
  fp.box(20 + bx, 7 + by, 10, 5, PLATE, 1);
  r.stamp(fp, { inner: PLATE_IN });
  r.rect(22 + bx, 9 + by, 7, 2, "#141a3a");
  const jaw = new Raster(32, 32);
  jaw.box(21 + bx, 12 + by, 8, 3, PLATE, 1);
  r.stamp(jaw, { inner: PLATE_IN });
  for (let x = 22; x <= 27; x += 2) r.px(x + bx, 12 + by, "#ffffff");
  const ey = 9 + by;
  const eyes = p.eyes ?? "glow";
  if (eyes === "dizzy") {
    r.px(23 + bx, ey + 1, EYE[2]);
    r.px(24 + bx, ey, EYE[1]);
    r.px(26 + bx, ey, EYE[1]);
    r.px(27 + bx, ey + 1, EYE[2]);
  } else {
    const c = eyes === "bright" ? EYE[0] : EYE[1];
    r.rect(23 + bx, ey, 2, 2, c);
    r.rect(26 + bx, ey, 2, 2, c);
    r.px(24 + bx, ey + 1, EYE[2]);
    r.px(27 + bx, ey + 1, EYE[2]);
    if (eyes === "bright") {
      r.px(29 + bx, ey, EYE[2]);
      r.px(30 + bx, ey, EYE[1]);
    }
  }
  // icy brow horns
  for (const hx of [19, 24]) {
    r.px(hx + bx, 5 + by, ICE[2]);
    r.px(hx + bx - 1, 4 + by, ICE[1]);
    r.px(hx + bx - 2, 3 + by, ICE[0]);
    r.px(hx + bx - 3, 3 + by, INK);
    r.px(hx + bx - 2, 2 + by, INK);
    r.px(hx + bx - 1, 3 + by, INK);
    r.px(hx + bx, 4 + by, INK);
  }

  // front arm: shaggy upper arm, steel shoulder pad, big plated fist
  const [fx2, fy2] = p.fist ?? [0, 0];
  const fa = new Raster(32, 32);
  fa.ell(21 + bx, 19 + by, 3.6, 4.2, FUR, { hi: 0.04 });
  r.stamp(fa, { inner: FUR_IN });
  const pad = new Raster(32, 32);
  pad.ell(20.5 + bx, 15.5 + by, 4.2, 2.6, PLATE, { hi: 0.1 });
  r.stamp(pad, { inner: PLATE_IN });
  const fist = new Raster(32, 32);
  fist.box(20 + bx + fx2, 21 + by + fy2, 8, 7, PLATE, 2);
  for (const k of [22, 24, 26]) fist.onto(k + bx + fx2, 26 + by + fy2, PLATE[3]);
  fist.onto(26 + bx + fx2, 22 + by + fy2, ICE[1]);
  fist.onto(25 + bx + fx2, 22 + by + fy2, ICE[2]);
  r.stamp(fist, { inner: PLATE_IN });

  // dizzy stars
  if (p.stars !== undefined && p.stars >= 0) {
    const pts: [number, number][] = [
      [17, 2],
      [22, 1],
      [27, 2],
      [22, 4],
    ];
    for (let i = 0; i < 3; i++) {
      const [sx, sy] = pts[(i + p.stars) % 4];
      r.px(sx + bx, sy + by, "#fff6a0");
      r.px(sx + bx - 1, sy + by, "#ffd23a");
      r.px(sx + bx + 1, sy + by, "#ffd23a");
      r.px(sx + bx, sy + by - 1, "#ffd23a");
      r.px(sx + bx, sy + by + 1, "#ffd23a");
    }
  }
  return r;
}

export const WARDEN_FRAMES = {
  idle: [0, 1, 2, 3],
  charge: [4, 5, 6, 7],
  hurt: [8, 9],
  stunned: [10, 11],
} as const;

export function buildWarden(): Raster[] {
  const f: Raster[] = [];
  f.push(wardenFrame({}));
  f.push(wardenFrame({ by: 1, fist: [0, 0] }));
  f.push(wardenFrame({ by: 1, eyes: "bright" }));
  f.push(wardenFrame({ by: 0, eyes: "bright" }));
  // charge: head lowered, leaning in, legs pumping
  f.push(wardenFrame({ bx: 2, by: 3, legA: [-2, 0], legB: [2, 2], fist: [1, -1], eyes: "bright" }));
  f.push(wardenFrame({ bx: 2, by: 2, legA: [0, 1], legB: [0, 0], fist: [1, 0], eyes: "bright" }));
  f.push(wardenFrame({ bx: 2, by: 3, legA: [2, 2], legB: [-2, 0], fist: [1, -1], eyes: "bright" }));
  f.push(wardenFrame({ bx: 2, by: 2, legA: [0, 0], legB: [0, 1], fist: [1, 0], eyes: "bright" }));
  // hurt: white flash + recoil with pink tint
  const hurt = wardenFrame({ bx: -1, by: 1, eyes: "dizzy" });
  f.push(hurt.silhouette("#ffffff"));
  f.push(hurt.recolor({ [FUR[1]]: "#ffd6e6", [FUR[2]]: "#f2a0c0", [FUR[3]]: "#c06090" }));
  // stunned: slumped with orbiting stars
  f.push(wardenFrame({ by: 2, eyes: "dizzy", fist: [-1, 1], stars: 0 }));
  f.push(wardenFrame({ by: 2, eyes: "dizzy", fist: [-1, 1], stars: 2 }));
  return f;
}

// ========================================================================================================== VOID TITAN
interface TitanPalette {
  armor: readonly string[];
  inner: string;
  trim: readonly string[];
  glow: readonly string[]; // [white-hot, bright, mid, deep]
  crack?: readonly string[];
  eye: readonly string[];
}

const P1: TitanPalette = {
  armor: ["#a68ae6", "#6e4cc0", "#46308a", "#271a56"],
  inner: "#180f38",
  trim: ["#ffe7ff", "#e6b2ff", "#b070e0", "#6e3aa8"],
  glow: ["#ffffff", "#ffa6f2", "#ff3ad2", "#a0108c"],
  eye: ["#ffffff", "#ffd0f8", "#ff3ad2"],
};
const P2: TitanPalette = {
  armor: ["#7a62c0", "#4a3290", "#2e1d62", "#180e3a"],
  inner: "#0e0826",
  trim: ["#e8f6ff", "#a8c8ff", "#6a7ad8", "#3a3c98"],
  glow: ["#ffffff", "#a8ffff", "#2fe0ff", "#1078b0"],
  crack: ["#ffffff", "#7ff7ff", "#2fc6e0"],
  eye: ["#ffffff", "#c8ffff", "#2fe0ff"],
};
const P3: TitanPalette = {
  armor: ["#5e4a5e", "#382838", "#221824", "#120c14"],
  inner: "#08050a",
  trim: ["#ffe0c0", "#c89078", "#8a5048", "#4a2628"],
  glow: ["#fff8c0", "#ffc23a", "#ff5a1e", "#b01a10"],
  crack: ["#fff4b0", "#ffb03a", "#ff4a1a"],
  eye: ["#fff8c0", "#ffd23a", "#ff3a1a"],
};

interface TitanPose {
  pal: TitanPalette;
  by?: number;
  phase: 1 | 2 | 3;
  core?: "slit" | "charge" | "open" | "openDim";
  aura?: number; // particle phase
  eyes?: "normal" | "angry" | "dizzy";
  tilt?: number; // head offset x
}

function titanFrame(p: TitanPose): Raster {
  const { pal } = p;
  const by = p.by ?? 0;
  const r = new Raster(64, 64);
  const A = pal.armor;
  const T = pal.trim;
  const G = pal.glow;

  // aura particles (behind)
  const rand = rng(1000 + (p.aura ?? 0) * 17 + p.phase * 101);
  for (let i = 0; i < 14; i++) {
    const x = 4 + rand() * 56;
    const y = 4 + rand() * 56;
    const near = Math.abs(x - 32) < 18 && y > 8 && y < 52;
    if (near) continue;
    r.px(x, y, i % 3 === 0 ? G[1] : G[3]);
    if (i % 4 === 0) r.px(x, y - 1, G[2]);
  }

  // wraith tail (lower body) — tattered void robe fading into wisps
  const tail = new Raster(64, 64);
  const ty = 40 + by;
  tail.poly(
    [
      [19, ty],
      [45, ty],
      [42, ty + 12],
      [38, ty + 17],
      [35, ty + 14],
      [32, ty + 21],
      [29, ty + 15],
      [26, ty + 18],
      [22, ty + 11],
    ],
    A,
    { hi: 0 },
  );
  // robe folds
  for (let y = ty + 2; y < ty + 14; y++) {
    tail.onto(27, y, A[3]);
    tail.onto(33, y + 1, A[3]);
    tail.onto(38, y, A[3]);
  }
  r.stamp(tail, { inner: pal.inner });
  // wisp pixels below
  r.px(32, ty + 23, G[3]);
  r.px(37, ty + 19, G[3]);
  r.px(25, ty + 20, G[3]);

  // shoulder pauldrons with spikes
  for (const side of [-1, 1]) {
    const sx = 32 + side * 15;
    const sh = new Raster(64, 64);
    sh.poly(
      [
        [sx - side * 1, 19 + by],
        [sx + side * 9, 13 + by],
        [sx + side * 7, 21 + by],
      ],
      T,
      { hi: 0.1 },
    );
    sh.ell(sx, 26 + by, 7.5, 6.5, A, { hi: 0.06 });
    // trim band
    for (let x = sx - 7; x <= sx + 7; x++) sh.onto(x, 30 + by, T[2]);
    sh.onto(sx - 3, 23 + by, A[0]);
    r.stamp(sh, { inner: pal.inner });
  }

  // torso
  const t = new Raster(64, 64);
  t.poly(
    [
      [20, 24 + by],
      [44, 24 + by],
      [42, 40 + by],
      [37, 46 + by],
      [27, 46 + by],
      [22, 40 + by],
    ],
    A,
    { hi: 0.05 },
  );
  // abdominal plates
  for (const yy of [40, 43]) for (let x = 22; x <= 42; x++) t.onto(x, yy + by, A[3]);
  // chest trim (V shape)
  for (let i = 0; i < 9; i++) {
    t.onto(23 + i, 26 + i + by, T[1]);
    t.onto(41 - i, 26 + i + by, T[2]);
  }
  r.stamp(t, { inner: pal.inner });

  // the core
  const core = p.core ?? "slit";
  const cx = 32;
  const cy = 36 + by;
  if (core === "slit") {
    // diamond glimpse between chest plates
    r.px(cx - 1, cy - 2, G[2]);
    r.px(cx, cy - 2, G[2]);
    r.rect(cx - 2, cy - 1, 4, 2, G[1]);
    r.px(cx - 1, cy - 1, G[0]);
    r.px(cx - 1, cy + 1, G[2]);
    r.px(cx, cy + 1, G[2]);
    r.px(cx - 3, cy, G[3]);
    r.px(cx + 2, cy, G[3]);
  } else {
    const rad = core === "charge" ? 4.6 : core === "open" ? 5.4 : 5.0;
    // open chest cavity
    const cav = new Raster(64, 64);
    cav.ell(cx, cy, rad + 2, rad + 1.6, [pal.inner, pal.inner, pal.inner], { flat: true });
    r.stamp(cav, { inner: T[3] });
    const orb = new Raster(64, 64);
    const tones = core === "openDim" ? [G[2], G[2], G[3], G[3]] : [G[0], G[1], G[2], G[3]];
    orb.ell(cx, cy, rad, rad, tones, { hi: 0.16 });
    r.stamp(orb, { inner: G[3], outline: core === "openDim" ? INK : G[3] });
    if (core !== "openDim") {
      // radiant glow rays
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ]) {
        r.px(cx + dx * (rad + 3), cy + dy * (rad + 3), G[1]);
        r.px(cx + dx * (rad + 4), cy + dy * (rad + 4), G[2]);
      }
    }
    if (core === "open") {
      // pried-open plates
      r.rect(cx - 9, cy - 1, 2, 3, T[2]);
      r.rect(cx + 8, cy - 1, 2, 3, T[2]);
    }
  }

  // head + crown of horns
  const hx = 32 + (p.tilt ?? 0);
  const hy = 15 + by + (p.eyes === "dizzy" ? 2 : 0);
  const horns = new Raster(64, 64);
  horns.poly([[hx - 2, hy - 6], [hx, hy - 15], [hx + 2, hy - 6]], T, { hi: 0.2 });
  horns.poly([[hx - 7, hy - 4], [hx - 10, hy - 13], [hx - 4, hy - 7]], T, { hi: 0.2 });
  horns.poly([[hx + 7, hy - 4], [hx + 10, hy - 13], [hx + 4, hy - 7]], T, { hi: 0.2 });
  horns.poly([[hx - 8, hy - 1], [hx - 15, hy - 7], [hx - 7, hy - 4]], T, { hi: 0.2 });
  horns.poly([[hx + 8, hy - 1], [hx + 15, hy - 7], [hx + 7, hy - 4]], T, { hi: 0.2 });
  r.stamp(horns, { inner: pal.inner });
  const head = new Raster(64, 64);
  head.ell(hx, hy, 8.5, 8, A, { hi: 0.06 });
  // crown band
  for (let x = hx - 8; x <= hx + 8; x++) head.onto(x, hy - 4, T[1]);
  head.onto(hx, hy - 5, G[1]);
  head.onto(hx, hy - 4, G[0]);
  // face mask (dark)
  for (let y = hy - 2; y <= hy + 6; y++)
    for (let x = hx - 6; x <= hx + 6; x++) if (((x - hx) / 6.2) ** 2 + ((y - hy - 2) / 4.6) ** 2 <= 1) head.onto(x, y, pal.inner);
  r.stamp(head, { inner: pal.inner });
  // burning eyes
  const E = pal.eye;
  const eyes = p.eyes ?? "normal";
  const ey = hy + 1;
  if (eyes === "dizzy") {
    for (const s of [-1, 1]) {
      const ex = hx + s * 3;
      r.px(ex - 1, ey - 1, E[2]);
      r.px(ex, ey, E[1]);
      r.px(ex + 1, ey + 1, E[2]);
      r.px(ex + 1, ey - 1, E[2]);
      r.px(ex - 1, ey + 1, E[2]);
    }
  } else {
    for (const s of [-1, 1]) {
      const ex = hx + s * 3;
      const angry = eyes === "angry";
      // slanted eye: inner end (towards the nose) lower => menacing
      const i = -s; // inner direction
      r.px(ex - i * 2, ey - 1, E[2]);
      r.px(ex - i, ey - 1, E[1]);
      r.px(ex - i, ey, E[1]);
      r.px(ex, ey, E[0]);
      r.px(ex + i, ey, E[0]);
      r.px(ex + i, ey + 1, E[1]);
      r.px(ex + i * 2, ey + 1, E[2]);
      if (angry) {
        r.px(ex, ey + 1, E[1]);
        r.px(ex - i * 2, ey - 2, E[2]);
        r.px(ex - i * 3, ey - 2, E[2]);
      }
      // ember trail rising off the eye
      r.px(ex - s * 2, ey - 2 - (p.aura ?? 0) % 2, E[2]);
    }
    // jagged fanged maw glow
    for (let x = hx - 3; x <= hx + 3; x++) r.px(x, hy + 5, (x + hx) % 2 ? G[2] : G[1]);
    r.px(hx - 3, hy + 4, G[3]);
    r.px(hx + 3, hy + 4, G[3]);
    r.px(hx - 1, hy + 4, G[2]);
    r.px(hx + 1, hy + 4, G[2]);
  }

  // phase cracks across the armour
  if (pal.crack) {
    const C = pal.crack;
    const seams: [number, number][][] =
      p.phase === 2
        ? [
            [[24, 28], [27, 31], [26, 34], [28, 38]],
            [[40, 27], [38, 31], [39, 35]],
            [[hx - 6, hy - 1], [hx - 4, hy + 2]],
            [[14, 24], [17, 27], [16, 30]],
          ]
        : [
            [[23, 27], [26, 30], [25, 33], [27, 37], [26, 41]],
            [[41, 26], [38, 30], [40, 34], [38, 39]],
            [[hx - 6, hy - 1], [hx - 4, hy + 2], [hx - 5, hy + 4]],
            [[hx + 5, hy - 2], [hx + 6, hy + 1]],
            [[13, 23], [17, 27], [15, 31]],
            [[50, 23], [47, 27], [49, 30]],
            [[29, 44 ], [31, 48], [30, 52]],
            [[36, 43], [35, 47]],
          ];
    for (const seam of seams) {
      for (let i = 0; i < seam.length - 1; i++) {
        const tmp = new Raster(64, 64);
        tmp.line(seam[i][0], seam[i][1] + by, seam[i + 1][0], seam[i + 1][1] + by, "x");
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (tmp.get(x, y) && r.get(x, y) && r.get(x, y) !== INK) r.px(x, y, i % 2 ? C[2] : C[1]);
      }
      const [mx, my] = seam[Math.floor(seam.length / 2)];
      r.onto(mx, my + by, C[0]);
    }
  }
  return r;
}

/** Shatter a frame: 8×8 tiles drift outward, pixels burn away, white-hot seams appear. */
function shatter(base: Raster, k: number, glow: readonly string[]): Raster {
  const out = new Raster(base.w, base.h);
  const rand = rng(4242 + k * 31);
  const tile = 8;
  for (let ty = 0; ty < base.h; ty += tile)
    for (let tx = 0; tx < base.w; tx += tile) {
      const cx = tx + tile / 2 - 32;
      const cy = ty + tile / 2 - 34;
      const len = Math.max(1, Math.sqrt(cx * cx + cy * cy));
      const push = k * 2.2 + rand() * k;
      const dx = Math.round((cx / len) * push);
      const dy = Math.round((cy / len) * push + k * k * 0.15);
      for (let y = 0; y < tile; y++)
        for (let x = 0; x < tile; x++) {
          const c = base.get(tx + x, ty + y);
          if (!c) continue;
          const roll = rand();
          if (roll < k * 0.1) continue; // burned away
          let col = c;
          if (k >= 4) col = roll < 0.6 ? glow[1] : glow[2];
          else if (roll < k * 0.1 + 0.06 * k) col = glow[2];
          out.px(tx + x + dx, ty + y + dy, col);
        }
    }
  // bright core flare
  const flare = 2 + k * 1.5;
  for (let i = 0; i < 4 + k * 3; i++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * flare * 3;
    out.px(32 + Math.cos(a) * d, 36 + Math.sin(a) * d, glow[i % 2 ? 0 : 1]);
  }
  return out;
}

export const TITAN_FRAMES = {
  p1: [0, 1, 2, 3],
  p2: [4, 5, 6, 7],
  p3: [8, 9, 10, 11],
  attack: [12, 13, 14],
  stunned: [15, 16, 17, 18],
  hurt: [19, 20],
  death: [21, 22, 23, 24, 25, 26],
} as const;

export function buildTitan(): Raster[] {
  const f: Raster[] = [];
  const bob = [0, -1, -2, -1];
  for (let i = 0; i < 4; i++) f.push(titanFrame({ pal: P1, phase: 1, by: bob[i] + 2, aura: i }));
  for (let i = 0; i < 4; i++) f.push(titanFrame({ pal: P2, phase: 2, by: bob[i] + 2, aura: i }));
  for (let i = 0; i < 4; i++) f.push(titanFrame({ pal: P3, phase: 3, by: bob[i] + 2, aura: i, eyes: "angry" }));
  // attack: core charging brighter, eyes flare
  f.push(titanFrame({ pal: P1, phase: 1, by: 2, core: "slit", aura: 4, eyes: "angry" }));
  f.push(titanFrame({ pal: P1, phase: 1, by: 1, core: "charge", aura: 5, eyes: "angry" }));
  f.push(titanFrame({ pal: P1, phase: 1, by: 0, core: "open", aura: 6, eyes: "angry" }));
  // stunned: slumped, core exposed and blinking (the weak point)
  for (let i = 0; i < 4; i++)
    f.push(titanFrame({ pal: P1, phase: 1, by: 4 + (i % 2), core: i % 2 === 0 ? "open" : "openDim", eyes: "dizzy", tilt: i < 2 ? -1 : 1, aura: 7 }));
  // hurt: white flash + normal with glow
  const hurt = titanFrame({ pal: P1, phase: 1, by: 3, core: "open", eyes: "dizzy" });
  f.push(hurt.silhouette("#ffffff"));
  f.push(hurt.recolor({ [P1.armor[1]]: "#d080e0", [P1.armor[2]]: "#9a50b8" }));
  // death: breaks apart
  const base = titanFrame({ pal: P3, phase: 3, by: 3, core: "open", eyes: "dizzy" });
  for (let k = 0; k < 6; k++) f.push(k === 0 ? base.silhouette("#ffffff").recolor({}) : shatter(base, k, P3.glow));
  return f;
}

// ========================================================================================================== TITAN HAND
const GAUNT = P1.armor;
const KNUCKLE = P1.glow;

function hand(mode: "open" | "fist" | "slamA" | "slamB"): Raster {
  const r = new Raster(24, 24);
  const IN = P1.inner;
  if (mode === "open") {
    // clawed open hand, palm towards the viewer, fingers curled downward
    const cuff = new Raster(24, 24);
    cuff.box(7, 0, 10, 4, P1.trim, 1);
    r.stamp(cuff, { inner: IN });
    const palm = new Raster(24, 24);
    palm.ell(12, 9, 7, 5.5, GAUNT, { hi: 0.08 });
    r.stamp(palm, { inner: IN });
    for (const [i, fx] of [4, 8, 12, 16].entries()) {
      const fg = new Raster(24, 24);
      const len = i === 1 || i === 2 ? 8 : 6;
      fg.box(fx + 1, 12, 3, len, GAUNT, 0);
      fg.px(fx + 1, 12 + Math.floor(len / 2), GAUNT[3]); // joint
      fg.px(fx + 2, 12 + Math.floor(len / 2), GAUNT[3]);
      r.stamp(fg, { inner: IN });
      // claw
      const cy = 12 + len;
      r.px(fx + 2, cy, P1.trim[1]);
      r.px(fx + 2, cy + 1, P1.trim[0]);
      r.px(fx + 1, cy, INK);
      r.px(fx + 3, cy, INK);
      r.px(fx + 2, cy + 2, INK);
      r.px(fx + 1, cy + 1, INK);
      r.px(fx + 3, cy + 1, INK);
    }
    // thumb on the left
    const th = new Raster(24, 24);
    th.box(1, 8, 4, 3, GAUNT, 0);
    th.box(1, 10, 3, 4, GAUNT, 0);
    r.stamp(th, { inner: IN });
    r.px(2, 14, P1.trim[0]);
    // palm gem (glowing eye)
    r.rect(11, 7, 2, 3, KNUCKLE[1]);
    r.px(11, 7, KNUCKLE[0]);
    r.px(10, 8, KNUCKLE[3]);
    r.px(13, 8, KNUCKLE[3]);
    return r;
  }
  const oy = mode === "slamB" ? 3 : mode === "slamA" ? 1 : 0;
  // clenched gauntlet, knuckles facing down
  const cuff = new Raster(24, 24);
  cuff.box(7, oy, 10, 5, P1.trim, 1);
  cuff.px(9, oy + 2, P1.trim[3]);
  cuff.px(14, oy + 2, P1.trim[3]);
  r.stamp(cuff, { inner: IN });
  const back = new Raster(24, 24);
  back.ell(12, 10 + oy, 8.5, 5.5, GAUNT, { hi: 0.08 });
  r.stamp(back, { inner: IN });
  // four curled fingers
  for (const fx of [4, 8, 12, 16]) {
    const fg = new Raster(24, 24);
    fg.ell(fx + 2, 16 + oy, 2.2, 3, GAUNT, { hi: 0.1 });
    r.stamp(fg, { inner: IN });
    r.px(fx + 1, 15 + oy, KNUCKLE[1]);
    r.px(fx + 2, 15 + oy, KNUCKLE[2]);
    r.px(fx + 1, 14 + oy, KNUCKLE[0]);
  }
  // thumb wrapped across
  const th = new Raster(24, 24);
  th.box(4, 9 + oy, 8, 3, GAUNT, 1);
  r.stamp(th, { inner: IN });
  if (mode === "slamA") {
    // speed lines above
    for (const x of [2, 21, 5, 18]) {
      r.px(x, 0, KNUCKLE[3]);
      r.px(x, 1, KNUCKLE[2]);
      r.px(x, 2, KNUCKLE[1]);
    }
  }
  if (mode === "slamB") {
    // impact flash at the floor
    for (let x = 1; x < 23; x++) if (x < 4 || x > 19) r.px(x, 23, x % 2 ? KNUCKLE[0] : KNUCKLE[1]);
    const sp: [number, number][] = [
      [1, 20],
      [22, 20],
      [0, 17],
      [23, 17],
      [2, 15],
      [21, 15],
    ];
    sp.forEach(([x, y], i) => r.px(x, y, i % 2 ? KNUCKLE[0] : KNUCKLE[1]));
  }
  return r;
}

export const HAND_FRAMES = { open: [0], fist: [1], slam: [2, 3] } as const;

export function buildHand(): Raster[] {
  return [hand("open"), hand("fist"), hand("slamA"), hand("slamB")];
}
