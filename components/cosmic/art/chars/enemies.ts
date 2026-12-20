// Cosmic Run — companion drone, enemies and the defeat puff. 16×16 frames, facing right, feet on the bottom row.

import { INK, Raster, rng } from "./raster";

const W = 16;
const new16 = () => new Raster(W, W);

// ---------------------------------------------------------------------------------------------------------------- NOVA
const METAL = ["#ffffff", "#e3e6f6", "#a9aed0", "#676c98"] as const;
const SCREEN = ["#2d2a55", "#1f1c40", "#151230"] as const;
const CYAN = ["#e6ffff", "#7ff7ff", "#2fc6e0", "#178aa8"] as const;

function nova(bob: number, eyes: "open" | "blink" | "talkA" | "talkB", glow: boolean): Raster {
  const r = new16();
  const cy = 9 + bob; // orb centre
  // side fins
  const fin = new16();
  fin.rect(2, cy - 1, 1, 3, METAL[2]);
  fin.rect(13, cy - 1, 1, 3, METAL[3]);
  r.stamp(fin);
  // antenna stalk + glowing tip
  r.px(8, cy - 5, METAL[3]);
  const tip = new16();
  tip.rect(8, cy - 7, 2, 2, glow ? CYAN[1] : CYAN[2]);
  tip.px(8, cy - 7, CYAN[0]);
  r.stamp(tip);
  r.px(7, cy - 5, INK);
  r.px(9, cy - 5, INK);
  // orb body
  const b = new16();
  b.ell(8, cy, 5.2, 4.9, METAL, { hi: 0.07 });
  r.stamp(b, { inner: METAL[3] });
  // face screen
  const s = new16();
  s.ell(9, cy + 0.4, 3.4, 2.5, SCREEN, { flat: true });
  r.stamp(s, { inner: SCREEN[2] });
  r.onto(7, cy - 1, SCREEN[0]);
  const ec = glow ? CYAN[0] : CYAN[1];
  const ey = Math.round(cy) - 1;
  if (eyes === "blink") {
    r.px(7, ey + 1, CYAN[2]);
    r.px(8, ey + 1, CYAN[2]);
    r.px(10, ey + 1, CYAN[2]);
    r.px(11, ey + 1, CYAN[2]);
  } else {
    r.rect(7, ey, 2, 2, ec);
    r.rect(10, ey, 2, 2, ec);
    r.px(8, ey + 1, CYAN[2]);
    r.px(11, ey + 1, CYAN[2]);
    if (eyes === "talkA") r.px(9, ey + 2, CYAN[1]);
    else if (eyes === "talkB") r.rect(8, ey + 2, 3, 1, CYAN[1]);
  }
  // thruster glow under the orb
  r.px(8, cy + 5, glow ? CYAN[0] : CYAN[1]);
  r.px(8, cy + 6, glow ? CYAN[2] : CYAN[3]);
  return r;
}

export function buildNova(): Raster[] {
  return [
    nova(0, "open", false),
    nova(-1, "open", true),
    nova(-1, "blink", true),
    nova(0, "open", false),
    nova(0, "talkA", true),
    nova(0, "talkB", false),
    nova(-1, "talkA", true),
    nova(-1, "open", false),
  ];
}
export const NOVA_FRAMES = { float: [0, 1, 2, 3], talk: [4, 5, 6, 7] } as const;

// ---------------------------------------------------------------------------------------------------------------- BLOB
const LIME = ["#f0ffb0", "#a8ec3c", "#5cba2c", "#2b7430"] as const;
const LIME_IN = "#1f5228";
const EYE = ["#ffffff", "#ffffff", "#d6d3ea", "#9a95bd"] as const;

function eyeBall(r: Raster, cx: number, cy: number, rad: number, look: number, pupil = INK) {
  const e = new Raster(r.w, r.h);
  e.ell(cx, cy, rad, rad, EYE, { hi: 0 });
  r.stamp(e);
  r.px(Math.round(cx - 0.5 + look), Math.round(cy - 0.5), pupil);
  if (rad > 1.6) r.px(Math.round(cx - 0.5 + look), Math.round(cy + 0.5), pupil);
}

function blob(rx: number, ry: number, sway: number, squash = false): Raster {
  const r = new16();
  if (squash) {
    const p = new16();
    p.ell(8, 14.6, 7, 2.4, LIME, { hi: 0.05 });
    r.stamp(p, { inner: LIME_IN });
    // flattened stalk + X eye
    r.px(9, 12, INK);
    r.px(11, 12, INK);
    r.px(10, 13, INK);
    r.px(9, 14, LIME[0]);
    return r;
  }
  // stalk (behind body)
  const st = new16();
  const top = Math.round(14 - ry * 2 - 2.5);
  st.line(9, 14 - ry, 10 + sway, top + 2, LIME[2], 2);
  r.stamp(st, { inner: LIME_IN });
  // body: a dome with a flat base
  const b = new16();
  b.fillShaded((x, y) => ((x - 7.5) / rx) ** 2 + ((y - 15) / (ry * 2)) ** 2 <= 1 && y < 15, 7.5 - rx, 15 - ry * 2, rx * 2, ry * 2, LIME, {
    hi: 0.12,
  });
  // trailing slime (back, left)
  b.px(1, 14, LIME[3]);
  // speckles
  b.onto(5, 13, LIME[1]);
  b.onto(10, 14, LIME[3]);
  b.onto(4, 14, LIME[3]);
  r.stamp(b, { inner: LIME_IN });
  // mouth
  r.onto(11, 13, LIME_IN);
  r.onto(12, 12, LIME_IN);
  // eye
  eyeBall(r, 10.5 + sway, top + 0.5, 2.1, 1);
  return r;
}

export function buildBlob(): Raster[] {
  return [blob(6.2, 3.6, 0), blob(5.8, 4, 1), blob(6.5, 3.4, 1), blob(6, 3.8, 0), blob(6.2, 3.6, 0, true)];
}
export const BLOB_FRAMES = { walk: [0, 1, 2, 3], squash: [4] } as const;

// -------------------------------------------------------------------------------------------------------------- HOPPER
const VIOLET = ["#f6d4ff", "#c07af0", "#8443c8", "#4a2284"] as const;
const VIOLET_IN = "#33175e";
const BELLY = ["#fff4c0", "#ffe07a", "#e8b04a", "#b07a2a"] as const;

function hopper(mode: "idleA" | "idleB" | "jumpA" | "jumpB" | "squash"): Raster {
  const r = new16();
  if (mode === "squash") {
    const p = new16();
    p.ell(8, 14.5, 7, 2.2, VIOLET, { hi: 0.05 });
    r.stamp(p, { inner: VIOLET_IN });
    r.rect(4, 15, 8, 1, VIOLET[3]);
    r.px(9, 13, INK);
    r.px(11, 13, INK);
    r.px(13, 14, INK);
    r.px(6, 12, INK);
    r.px(5, 11, VIOLET[1]);
    return r;
  }
  const lift = mode === "jumpA" ? -2 : mode === "jumpB" ? -3 : 0;
  const breath = mode === "idleB" ? 1 : 0;
  const by = 11 + lift + breath;
  // hind leg
  const leg = new16();
  if (mode === "jumpA" || mode === "jumpB") {
    leg.line(5, by + 1, 3, 15, VIOLET[3], 2);
    leg.rect(1, 14, 3, 2, VIOLET[2]);
  } else {
    leg.ell(5, by + 2, 3, 2.4, VIOLET, { hi: 0 });
    leg.rect(3, 15, 5, 1, VIOLET[2]);
    leg.px(7, 15, VIOLET[3]);
  }
  r.stamp(leg, { inner: VIOLET_IN });
  // body
  const b = new16();
  b.ell(8.5, by, 5.2, 3.6 - breath * 0.3, VIOLET, { hi: 0.06 });
  // belly
  for (let x = 7; x <= 13; x++) for (let y = by + 1; y <= by + 4; y++) if (b.get(x, y) && (x - 10) ** 2 / 9 + (y - by - 3) ** 2 / 3 < 1) b.px(x, y, y === by + 1 ? BELLY[1] : BELLY[2]);
  // spots
  b.onto(6, by - 2, VIOLET[0]);
  b.onto(8, by - 3, VIOLET[1]);
  b.onto(5, by, VIOLET[3]);
  r.stamp(b, { inner: VIOLET_IN });
  // front leg
  const fl = new16();
  if (mode === "jumpA" || mode === "jumpB") fl.line(12, by + 3, 14, by + 5, VIOLET[2], 1);
  else {
    fl.line(12, by + 2, 12, 14, VIOLET[2], 1);
    fl.rect(12, 15, 2, 1, VIOLET[2]);
  }
  r.stamp(fl, { inner: VIOLET_IN });
  // eyes (bulging) + antennae
  const ey = by - 4;
  r.line(9, ey - 1, 8, ey - 4, VIOLET[3]);
  r.px(7, ey - 5, BELLY[1]);
  r.line(12, ey - 1, 13, ey - 4, VIOLET[3]);
  r.px(14, ey - 5, BELLY[1]);
  eyeBall(r, 9.5, ey + 1, 1.7, 1);
  eyeBall(r, 12.5, ey + 1, 1.7, 1);
  // mouth
  r.onto(13, by + 1, VIOLET_IN);
  r.onto(12, by + 1, VIOLET_IN);
  return r;
}

export function buildHopper(): Raster[] {
  return [hopper("idleA"), hopper("idleB"), hopper("jumpA"), hopper("jumpB"), hopper("squash")];
}
export const HOPPER_FRAMES = { idle: [0, 1], jump: [2, 3], squash: [4] } as const;

// --------------------------------------------------------------------------------------------------------------- ROBOT
const WHITE = ["#ffffff", "#eceaf4", "#b9b5cf", "#7d7899"] as const;
const WHITE_IN = "#5e5880";
const ORANGE = ["#ffd58a", "#ff9d3a", "#e2621c", "#9e3516"] as const;
const RED = ["#ffb0a0", "#ff4a4a", "#c81e3a", "#7a1030"] as const;
const STEEL = ["#c6cbe0", "#8f95b5", "#5f6487", "#3d4062"] as const;

function robot(step: number, squash = false): Raster {
  const r = new16();
  if (squash) {
    const p = new16();
    p.box(2, 11, 12, 5, WHITE, 1);
    p.rect(2, 13, 12, 1, ORANGE[2]);
    r.stamp(p, { inner: WHITE_IN });
    // flattened target
    r.rect(5, 11, 6, 1, RED[1]);
    r.rect(7, 11, 2, 1, "#ffffff");
    // spring + bolt popping out
    r.px(12, 9, STEEL[1]);
    r.px(13, 8, STEEL[1]);
    r.px(12, 7, STEEL[1]);
    r.px(4, 13, INK);
    r.px(6, 13, INK);
    return r;
  }
  const bob = step % 2 === 1 ? -1 : 0;
  // legs
  const legs = new16();
  const a = step === 1 ? 1 : step === 3 ? -1 : 0;
  legs.rect(5 + a, 13, 2, 2, STEEL[2]);
  legs.rect(9 - a, 13, 2, 2, STEEL[1]);
  legs.rect(4 + a, 15, 3, 1, ORANGE[2]);
  legs.rect(9 - a, 15, 3, 1, ORANGE[1]);
  r.stamp(legs);
  // body
  const b = new16();
  b.box(3, 7 + bob, 10, 7, WHITE, 1);
  b.rect(3, 11 + bob, 10, 1, ORANGE[1]);
  b.px(12, 11 + bob, ORANGE[2]);
  // chest dial
  b.px(10, 9 + bob, "#7ff0ff");
  b.px(9, 9 + bob, STEEL[2]);
  r.stamp(b, { inner: WHITE_IN });
  // head with painted target (domed)
  const h = new16();
  h.ell(8, 4.8 + bob, 4.6, 3.6, WHITE, { hi: 0.06 });
  r.stamp(h, { inner: WHITE_IN });
  // target rings (painted on the dome)
  const ty = 4 + bob;
  r.onto(6, ty, RED[1]);
  r.onto(7, ty - 1, RED[1]);
  r.onto(8, ty - 1, RED[1]);
  r.onto(9, ty, RED[2]);
  r.onto(9, ty + 1, RED[2]);
  r.onto(8, ty + 2, RED[2]);
  r.onto(7, ty + 2, RED[2]);
  r.onto(6, ty + 1, RED[1]);
  r.onto(7, ty, "#ffffff");
  r.onto(8, ty, "#ffffff");
  r.onto(7, ty + 1, RED[1]);
  r.onto(8, ty + 1, RED[2]);
  // eye lens on the right
  r.onto(11, 5 + bob, INK);
  r.onto(11, 4 + bob, "#7ff0ff");
  r.onto(12, 5 + bob, WHITE_IN);
  // antenna
  r.px(4, 1 + bob, INK);
  r.px(4, 0 + bob, ORANGE[1]);
  r.px(5, 2 + bob, STEEL[2]);
  // arm
  const arm = new16();
  arm.rect(12, 8 + bob, 2, 3, STEEL[1]);
  arm.px(13, 10 + bob, STEEL[2]);
  arm.rect(12, 11 + bob, 2, 1, ORANGE[2]);
  r.stamp(arm);
  return r;
}

export function buildRobot(): Raster[] {
  return [robot(0), robot(1), robot(2), robot(3), robot(0, true)];
}
export const ROBOT_FRAMES = { walk: [0, 1, 2, 3], squash: [4] } as const;

// ------------------------------------------------------------------------------------------------------------- CRAWLER
const ICE = ["#f0fdff", "#9fe2ff", "#4fa8e8", "#2a5fae"] as const;
const ICE_IN = "#1d3f7a";
const SNOW = ["#ffffff", "#ffffff", "#dfeaff", "#b4c4ec"] as const;
const FROSTSKIN = ["#e4dcff", "#b0a4e6", "#7c70bc", "#4c4488"] as const;

function crawler(step: number, squash = false): Raster {
  const r = new16();
  if (squash) {
    const s = new16();
    s.ell(8, 14.4, 7.2, 2.4, ICE, { hi: 0.05 });
    r.stamp(s, { inner: ICE_IN });
    for (let x = 2; x <= 13; x++) r.onto(x, 12, SNOW[1]);
    r.onto(4, 13, SNOW[2]);
    r.onto(11, 13, SNOW[2]);
    // ice shards
    r.px(1, 10, ICE[1]);
    r.px(14, 9, ICE[0]);
    r.px(15, 11, ICE[1]);
    r.px(10, 14, INK);
    r.px(12, 14, INK);
    return r;
  }
  const bob = step % 2;
  // legs (3, alternating)
  const legs = new16();
  for (let i = 0; i < 3; i++) {
    const lx = 4 + i * 3 + ((i + step) % 2 === 0 ? 0 : 1);
    legs.rect(lx, 13, 1, 2, FROSTSKIN[2]);
    legs.px(lx + 1, 14, FROSTSKIN[3]);
  }
  r.stamp(legs);
  // head poking out to the right
  const h = new16();
  h.ell(12.5, 11.5 + bob * 0.5, 2.8, 2.4, FROSTSKIN, { hi: 0.05 });
  r.stamp(h, { inner: FROSTSKIN[3] });
  r.px(13, 11, INK);
  r.px(13, 10, "#ffffff");
  r.onto(15, 12, FROSTSKIN[3]);
  // shell (spiral dome) with snow cap
  const s = new16();
  s.fillShaded((x, y) => ((x - 7) / 6.2) ** 2 + ((y - 13.5 - bob) / 7.5) ** 2 <= 1 && y < 13.5, 0.8, 6 + bob, 12.4, 7.5, ICE, { hi: 0.08 });
  // segment lines
  for (let y = 7; y < 15; y++) {
    s.onto(5, y, ICE[3]);
    s.onto(9, y, ICE[3]);
  }
  r.stamp(s, { inner: ICE_IN });
  // snow cap: wavy white on the top two rows of the shell
  for (let x = 0; x < 16; x++) {
    let top = -1;
    for (let y = 0; y < 16; y++)
      if (r.get(x, y) && r.get(x, y) !== INK && x < 13) {
        top = y;
        break;
      }
    if (top < 0 || top > 11) continue;
    r.px(x, top, SNOW[0]);
    if (x % 3 !== 1) r.px(x, top + 1, SNOW[2]);
    if (x % 4 === 2) r.px(x, top + 2, SNOW[3]);
  }
  // icicle spikes on top
  r.px(4, 5 + bob, ICE[1]);
  r.px(4, 4 + bob, INK);
  r.px(3, 5 + bob, INK);
  r.px(5, 5 + bob, INK);
  r.px(8, 5 + bob, ICE[0]);
  r.px(8, 4 + bob, INK);
  r.px(7, 5 + bob, INK);
  r.px(9, 5 + bob, INK);
  return r;
}

export function buildCrawler(): Raster[] {
  return [crawler(0), crawler(1), crawler(2), crawler(3), crawler(0, true)];
}
export const CRAWLER_FRAMES = { walk: [0, 1, 2, 3], squash: [4] } as const;

// ------------------------------------------------------------------------------------------------------------- ICE BAT
const CRYSTAL = ["#ffffff", "#b8f4ff", "#62c8f0", "#2f78c0"] as const;
const FUR = ["#f4fbff", "#c4e2f6", "#7fa6d6", "#4a64a0"] as const;

function bat(
  flap: number,
  squash: boolean,
  body: readonly string[],
  wing: readonly string[],
  wingIn: string,
  eye: string,
  extra?: (r: Raster, flap: number) => void,
): Raster {
  const r = new16();
  if (squash) {
    const b = new16();
    b.ell(8, 13.5, 4.5, 2.5, body, { hi: 0.05 });
    r.stamp(b, { inner: body[3] });
    const wg = new16();
    wg.poly([[2, 15], [5, 12], [6, 15.9]], wing);
    wg.poly([[14, 15], [11, 12], [10, 15.9]], wing);
    r.stamp(wg, { inner: wingIn });
    r.px(7, 13, INK);
    r.px(9, 13, INK);
    r.px(8, 14, INK);
    return r;
  }
  const y = 8 + (flap === 2 ? 1 : flap === 0 ? -1 : 0);
  // wings: 0 = up, 1 = mid, 2 = down, 3 = mid (left wing authored, right wing mirrored)
  const shapes: [number, number][][] = [
    [[6.5, y + 1], [5, y - 3], [3.5, y - 5.5], [1.5, y - 6.5], [1.5, y - 4], [2, y - 1], [3, y], [4, y + 2]],
    [[6.5, y - 1.5], [4, y - 3], [1.2, y - 3], [1.2, y + 1], [2.5, y + 0.5], [3.2, y + 2], [4.5, y + 1.5], [6.5, y + 2]],
    [[6.5, y - 1.5], [4, y], [2, y + 3], [1.5, y + 6.5], [3, y + 5.2], [4, y + 6], [5, y + 4], [6.5, y + 2]],
  ];
  const shape = shapes[flap === 3 ? 1 : flap];
  const wg = new16();
  wg.poly(shape, wing, { hi: 0.15 });
  wg.poly(
    shape.map(([px, py]) => [16 - px, py] as [number, number]),
    wing,
    { hi: 0 },
  );
  r.stamp(wg, { inner: wingIn });
  // body
  const b = new16();
  b.ell(8, y + 0.5, 3.4, 3.6, body, { hi: 0.08 });
  r.stamp(b, { inner: body[3] });
  // ears
  r.px(6, y - 3, body[2]);
  r.px(10, y - 3, body[2]);
  r.px(6, y - 4, INK);
  r.px(10, y - 4, INK);
  r.px(5, y - 3, INK);
  r.px(11, y - 3, INK);
  // eyes + fang
  r.px(7, y, eye);
  r.px(9, y, eye);
  r.px(10, y, eye);
  r.px(9, y + 2, "#ffffff");
  extra?.(r, flap);
  return r;
}

export function buildIceBat(): Raster[] {
  const sparkle = (r: Raster, f: number) => {
    const p: [number, number][] = [
      [2, 3],
      [14, 5],
      [3, 13],
      [13, 12],
    ];
    const [sx, sy] = p[f];
    r.px(sx, sy, CRYSTAL[0]);
  };
  const f = (i: number, sq = false) => bat(i, sq, FUR, CRYSTAL, "#245a96", "#2fe0ff", sparkle);
  return [f(0), f(1), f(2), f(3), f(0, true)];
}
export const ICEBAT_FRAMES = { fly: [0, 1, 2, 3], squash: [4] } as const;

// --------------------------------------------------------------------------------------------------------------- MAGMA
const ROCK = ["#a08a9a", "#6e5a6a", "#48394c", "#2a2032"] as const;
const LAVA = ["#fff4b0", "#ffd23a", "#ff8a1e", "#e0401a"] as const;

function magma(step: number, squash = false): Raster {
  const r = new16();
  const hot = step % 2 === 0;
  if (squash) {
    const s = new16();
    s.ell(8, 14.5, 7.5, 2.2, ROCK, { hi: 0.04 });
    r.stamp(s);
    r.onto(3, 14, LAVA[2]);
    r.onto(4, 14, LAVA[1]);
    r.onto(7, 13, LAVA[2]);
    r.onto(8, 14, LAVA[1]);
    r.onto(11, 14, LAVA[2]);
    r.onto(12, 15, LAVA[3]);
    // ember sparks
    r.px(2, 10, LAVA[1]);
    r.px(13, 9, LAVA[2]);
    r.px(8, 9, LAVA[0]);
    return r;
  }
  const bob = step % 2 === 1 ? 1 : 0;
  // legs
  const legs = new16();
  for (let i = 0; i < 3; i++) {
    const lx = 2 + i * 4 + ((i + step) % 2 === 0 ? 0 : 1);
    legs.px(lx, 13, ROCK[1]);
    legs.px(lx, 14, ROCK[1]);
    legs.px(lx + 1, 14, ROCK[2]);
  }
  r.stamp(legs);
  // head + mandibles
  const h = new16();
  h.ell(12, 11 + bob * 0.5, 2.5, 2.2, ROCK, { hi: 0.05 });
  h.px(14, 13, ROCK[1]);
  h.px(15, 12, ROCK[2]);
  r.stamp(h);
  r.px(13, 10 + bob, hot ? LAVA[0] : LAVA[1]);
  r.px(12, 10 + bob, LAVA[2]);
  // shell
  const s = new16();
  s.fillShaded((x, y) => ((x - 6.5) / 5.8) ** 2 + ((y - 13.5 - bob) / 7.5) ** 2 <= 1 && y < 13.5, 0.7, 6 + bob, 11.6, 7.5, ROCK, { hi: 0.1 });
  r.stamp(s, { inner: ROCK[3] });
  // glowing cracks: two zig-zag seams across the shell
  const glow = hot ? LAVA[1] : LAVA[2];
  const core = hot ? LAVA[0] : LAVA[1];
  const seam = (pts: [number, number][]) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const s2 = new16();
      s2.line(pts[i][0], pts[i][1] + bob, pts[i + 1][0], pts[i + 1][1] + bob, "x");
      for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (s2.get(x, y)) r.onto(x, y, glow);
    }
    for (const [x, y] of pts.slice(1, -1)) r.onto(x, y + bob, core);
  };
  seam([[2, 12], [4, 10], [6, 10], [7, 8], [9, 7]]);
  seam([[6, 10], [8, 12], [10, 11], [11, 9]]);
  r.onto(3, 9 + bob, LAVA[3]);
  r.onto(10, 12 + bob, LAVA[3]);
  // heat shimmer pixel above
  if (hot) r.px(6, 4, LAVA[2]);
  else r.px(8, 3, LAVA[3]);
  return r;
}

export function buildMagma(): Raster[] {
  return [magma(0), magma(1), magma(2), magma(3), magma(0, true)];
}
export const MAGMA_FRAMES = { walk: [0, 1, 2, 3], squash: [4] } as const;

// -------------------------------------------------------------------------------------------------------------- SPIKER
const VOID = ["#8a6ab8", "#4a2f78", "#2c1a4c", "#170d2a"] as const;
const SPIKE = ["#ffffff", "#f2d6ff", "#c87af0", "#7a3cb0"] as const;

const SPIKE_UP = [".W.", ".L.", "LLM", "LMD", "MMD"];
const SPIKE_DIAG = ["....W", "...LL", "..LM.", ".LMD.", "MMD.."];
const SPIKE_SIDE = ["LL..", "MMLW", "DM.."];

function stampPattern(r: Raster, rows: string[], ox: number, oy: number, flip: boolean) {
  const map: Record<string, string> = { W: SPIKE[0], L: SPIKE[1], M: SPIKE[2], D: SPIKE[3] };
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = map[row[x]];
      if (c) r.px(flip ? ox + row.length - 1 - x : ox + x, oy + y, c);
    }
  });
}

function spiker(step: number, burst = false): Raster {
  const r = new16();
  if (burst) {
    // body shatters: spikes fly outwards
    const rand = rng(77);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = 8 + Math.cos(a) * 6;
      const y = 9 + Math.sin(a) * 5;
      r.px(x, y, SPIKE[1]);
      r.px(x - Math.cos(a), y - Math.sin(a), SPIKE[3]);
    }
    const b = new16();
    b.ell(8, 10, 3.2, 3, VOID, { hi: 0.04 });
    r.stamp(b);
    r.px(7, 9, "#ff4a6a");
    r.px(9, 9, "#ff4a6a");
    r.px(Math.round(rand() * 2) + 3, 3, SPIKE[0]);
    return r;
  }
  const bob = step === 1 || step === 3 ? -1 : 0;
  const cy = 10.8 + bob;
  // hand-placed spikes (up, two diagonals, two sides); they pulse outwards 1 px on odd steps
  const sp = new16();
  const out = step % 2;
  const top = Math.round(cy) - 8 - out;
  stampPattern(sp, SPIKE_UP, 7, top, false);
  stampPattern(sp, SPIKE_DIAG, 9 + out, top + 2, false);
  stampPattern(sp, SPIKE_DIAG, 2 - out, top + 2, true);
  stampPattern(sp, SPIKE_SIDE, 12 + out, top + 7, false);
  stampPattern(sp, SPIKE_SIDE, 0 - out, top + 7, true);
  r.stamp(sp, { inner: SPIKE[3] });
  // feet
  const f = new16();
  const a = step % 2;
  f.rect(4 + a, 14, 3, 2, VOID[2]);
  f.rect(9 - a, 14, 3, 2, VOID[1]);
  r.stamp(f);
  // body
  const b = new16();
  b.ell(8, cy + 0.4, 4.8, 4.2, VOID, { hi: 0 });
  r.stamp(b, { inner: VOID[3] });
  // angry eyes
  const ey = Math.round(cy);
  r.px(9, ey - 1, INK);
  r.px(10, ey, "#ff4a6a");
  r.px(9, ey, "#ff9ab0");
  r.px(12, ey - 1, INK);
  r.px(12, ey, "#ff4a6a");
  r.px(11, ey, "#ff9ab0");
  // fang grin
  r.px(10, ey + 2, "#ffffff");
  r.px(11, ey + 2, INK);
  r.px(12, ey + 2, "#ffffff");
  return r;
}

export function buildSpiker(): Raster[] {
  return [spiker(0), spiker(1), spiker(2), spiker(3), spiker(0, true)];
}
export const SPIKER_FRAMES = { walk: [0, 1, 2, 3], squash: [4] } as const;

// ------------------------------------------------------------------------------------------------------------ EMBER BAT
const EMBER_BODY = ["#fff4c0", "#ffb03a", "#e8601e", "#9a2a1a"] as const;
const FLAMEWING = ["#fff8c8", "#ffd23a", "#ff7a1e", "#c8301a"] as const;

export function buildEmberBat(): Raster[] {
  const tail = (r: Raster, f: number) => {
    // flickering flame tail below the body
    const y = 12 + (f === 2 ? 1 : f === 0 ? -1 : 0);
    r.px(8, y, FLAMEWING[2]);
    r.px(8 + (f % 2 ? 1 : -1), y + 1, FLAMEWING[3]);
    r.px(8, y + 1, FLAMEWING[1]);
    // sparks
    const s: [number, number][] = [
      [3, 2],
      [13, 3],
      [2, 12],
      [14, 13],
    ];
    r.px(s[f][0], s[f][1], FLAMEWING[1]);
    r.px(s[(f + 2) % 4][0], s[(f + 2) % 4][1] + 1, FLAMEWING[3]);
  };
  const f = (i: number, sq = false) => bat(i, sq, EMBER_BODY, FLAMEWING, "#8a2412", "#fff8c8", tail);
  return [f(0), f(1), f(2), f(3), f(0, true)];
}
export const EMBERBAT_FRAMES = { fly: [0, 1, 2, 3], squash: [4] } as const;

// ---------------------------------------------------------------------------------------------------------------- POOF
const SMOKE = ["#ffffff", "#f0ecff", "#c6bfe6", "#8e86b8"] as const;
const STAR = "#ffe26a";

function star(r: Raster, x: number, y: number, big: boolean) {
  r.px(x, y, "#ffffff");
  r.px(x - 1, y, STAR);
  r.px(x + 1, y, STAR);
  r.px(x, y - 1, STAR);
  r.px(x, y + 1, STAR);
  if (big) {
    r.px(x - 2, y, "#e8a42a");
    r.px(x + 2, y, "#e8a42a");
    r.px(x, y - 2, "#e8a42a");
    r.px(x, y + 2, "#e8a42a");
  }
}

export function buildPoof(): Raster[] {
  const out: Raster[] = [];
  const stages = [
    { r: 2.2, puffs: 3, spread: 2, stars: 0 },
    { r: 3.2, puffs: 5, spread: 3.5, stars: 1 },
    { r: 3.4, puffs: 6, spread: 5, stars: 2 },
    { r: 2.4, puffs: 6, spread: 6, stars: 2 },
    { r: 1.2, puffs: 6, spread: 6.6, stars: 1 },
  ];
  stages.forEach((st, i) => {
    const r = new16();
    const p = new16();
    if (i <= 2) p.ell(8, 9, st.r, st.r * 0.9, SMOKE, { hi: 0.08 });
    for (let k = 0; k < st.puffs; k++) {
      const a = (k / st.puffs) * Math.PI * 2 + i * 0.3;
      const rad = i <= 2 ? st.r * 0.7 : Math.max(1, st.r - 0.4);
      p.ell(8 + Math.cos(a) * st.spread, 9 + Math.sin(a) * st.spread * 0.8, rad, rad, SMOKE, { hi: 0.1 });
    }
    r.stamp(p, { inner: SMOKE[3], outline: i >= 3 ? SMOKE[3] : INK });
    if (st.stars) {
      star(r, 3, 3 - (i > 2 ? 1 : 0), st.stars > 1 && i < 4);
      star(r, 13, 4 - (i > 2 ? 1 : 0), false);
      if (i >= 2) star(r, 12, 14, false);
    }
    out.push(r);
  });
  return out;
}
export const POOF_FRAMES = { burst: [0, 1, 2, 3, 4] } as const;
