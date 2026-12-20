// Cosmic Run — platformer physics. Pure TypeScript, no Phaser, no Math.random.
//
// ONE source of truth for movement: the live game (components/cosmic) steps the player with stepBody(), and the level
// validator (validate.ts) simulates jumps with the very same function and constants. If you change a number here, the
// validator automatically re-checks every level against it.
//
// Units: pixels and seconds. One tile = 16 px. The sim runs at a fixed 60 Hz (DT).

export const TILE = 16;
export const DT = 1 / 60;

export const PHYS = {
  gravity: 1500,
  maxFall: 430,
  walkSpeed: 96,
  runSpeed: 150,
  groundAccel: 1100,
  groundDecel: 1400,
  airAccel: 900,
  airDecel: 420,
  iceAccel: 260,
  iceDecel: 95,
  jumpVelocity: 455,
  /** extra jump speed at full run, so running jumps go a little higher as well as further */
  runJumpBonus: 25,
  /** releasing jump early multiplies the upward speed by this (variable jump height) */
  jumpCut: 0.42,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  stompBounce: 330,
  stompBounceHeld: 430,
  /** player collision box (feet at y, centred on x) */
  bodyW: 10,
  bodyH: 18,
  /** Jet Boost power-up: jump speed multiplier */
  jetBoost: 1.28,
  /** Gravity Boots power-up and Frozen Moon low-gravity zones: gravity multiplier */
  lowGravity: 0.55,
  /** Inferno up-draft (gravity manipulation) zones */
  updraftGravity: 0.3,
  damageInvuln: 1.4,
  knockbackX: 120,
  knockbackY: 220,
} as const;

/** Tile kinds stored in the level grid. */
export const T = {
  EMPTY: 0,
  SOLID: 1,
  ONEWAY: 2,
  ICE: 3,
  SPIKES: 4,
  LAVA: 5,
  BREAKABLE: 6,
  BONUS: 7,
  USED: 8, // a bonus block after it has been bumped
  WATER: 9, // decorative, non-solid
} as const;
export type TileKind = (typeof T)[keyof typeof T];

export function isSolidKind(k: number) {
  return k === T.SOLID || k === T.ICE || k === T.BREAKABLE || k === T.BONUS || k === T.USED;
}
export function isHazardKind(k: number) {
  return k === T.SPIKES || k === T.LAVA;
}

export interface Grid {
  w: number;
  h: number;
  tiles: Uint8Array;
}

export function tileAt(g: Grid, tx: number, ty: number): number {
  if (tx < 0 || tx >= g.w) return T.SOLID; // level edges are walls
  if (ty < 0) return T.EMPTY; // open sky
  if (ty >= g.h) return T.EMPTY; // bottomless pit below the map
  return g.tiles[ty * g.w + tx];
}

/** A dynamic one-way surface: moving platforms, crumbling platforms, temporary bridges. */
export interface Surface {
  id: number;
  x: number; // left edge, px
  y: number; // top edge, px
  w: number;
  /** movement this frame, so riders are carried */
  dx: number;
  dy: number;
  solid: boolean; // false while crumbled / bridge retracted
}

export interface Zone {
  x: number;
  y: number;
  w: number;
  h: number;
  gravity: number; // multiplier
}

export interface Body {
  x: number; // centre
  y: number; // feet
  vx: number;
  vy: number;
  onGround: boolean;
  onIce: boolean;
  ridingId: number; // surface id or -1
  coyote: number;
  buffer: number;
  jumping: boolean; // in a jump that can still be cut
  facing: 1 | -1;
}

export interface MoveInput {
  left: boolean;
  right: boolean;
  run: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean; // edge: true only on the frame jump went down
}

export interface StepEnv {
  grid: Grid;
  surfaces: readonly Surface[];
  zones: readonly Zone[];
  /** power-up multipliers active this frame */
  gravityScale?: number;
  jumpScale?: number;
}

export interface StepResult {
  jumped: boolean;
  landed: boolean;
  /** tile bumped from below this frame (breakable / bonus blocks) */
  bump: { tx: number; ty: number } | null;
  hazard: boolean;
  fellOut: boolean;
}

export function makeBody(x: number, y: number): Body {
  return { x, y, vx: 0, vy: 0, onGround: false, onIce: false, ridingId: -1, coyote: 0, buffer: 0, jumping: false, facing: 1 };
}

export function zoneGravity(zones: readonly Zone[], x: number, y: number): number {
  for (const z of zones) {
    if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z.gravity;
  }
  return 1;
}

function approach(v: number, target: number, step: number) {
  if (v < target) return Math.min(target, v + step);
  if (v > target) return Math.max(target, v - step);
  return v;
}

/**
 * Advance one body by one fixed step. Mutates `b`.
 * Collision is axis-separated against the tile grid, then one-way tiles and surfaces are checked when falling.
 */
export function stepBody(b: Body, input: MoveInput, env: StepEnv, dt = DT): StepResult {
  const res: StepResult = { jumped: false, landed: false, bump: null, hazard: false, fellOut: false };
  const { grid } = env;
  const halfW = PHYS.bodyW / 2;

  // carry riders with their platform before anything else
  if (b.ridingId >= 0) {
    const s = env.surfaces.find((q) => q.id === b.ridingId);
    if (s && s.solid) {
      b.x += s.dx;
      b.y = s.y;
    } else {
      b.onGround = false;
      b.ridingId = -1;
    }
  }

  // --- horizontal intent
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir !== 0) b.facing = dir > 0 ? 1 : -1;
  const top = input.run ? PHYS.runSpeed : PHYS.walkSpeed;
  const target = dir * top;
  let accel: number;
  if (b.onGround) {
    if (b.onIce) accel = dir !== 0 ? PHYS.iceAccel : PHYS.iceDecel;
    else accel = dir !== 0 ? PHYS.groundAccel : PHYS.groundDecel;
  } else {
    accel = dir !== 0 ? PHYS.airAccel : PHYS.airDecel;
  }
  b.vx = approach(b.vx, target, accel * dt);

  // --- jump: buffer + coyote
  b.coyote = b.onGround ? PHYS.coyoteTime : Math.max(0, b.coyote - dt);
  b.buffer = input.jumpPressed ? PHYS.jumpBuffer : Math.max(0, b.buffer - dt);
  if (b.buffer > 0 && b.coyote > 0) {
    const runFrac = Math.min(1, Math.abs(b.vx) / PHYS.runSpeed);
    b.vy = -(PHYS.jumpVelocity + PHYS.runJumpBonus * runFrac) * (env.jumpScale ?? 1);
    b.onGround = false;
    b.ridingId = -1;
    b.coyote = 0;
    b.buffer = 0;
    b.jumping = true;
    res.jumped = true;
  }
  if (b.jumping && !input.jumpHeld && b.vy < 0) {
    b.vy *= PHYS.jumpCut;
    b.jumping = false;
  }
  if (b.vy >= 0) b.jumping = false;

  // --- gravity
  const g = PHYS.gravity * (env.gravityScale ?? 1) * zoneGravity(env.zones, b.x, b.y - PHYS.bodyH / 2);
  b.vy = Math.min(PHYS.maxFall, b.vy + g * dt);

  // --- move X
  const wasGround = b.onGround;
  b.x += b.vx * dt;
  {
    const yTop = b.y - PHYS.bodyH + 1;
    const yBot = b.y - 1;
    const ty0 = Math.floor(yTop / TILE);
    const ty1 = Math.floor(yBot / TILE);
    if (b.vx > 0) {
      const tx = Math.floor((b.x + halfW) / TILE);
      for (let ty = ty0; ty <= ty1; ty++) {
        if (isSolidKind(tileAt(grid, tx, ty))) {
          b.x = tx * TILE - halfW - 0.001;
          b.vx = 0;
          break;
        }
      }
    } else if (b.vx < 0) {
      const tx = Math.floor((b.x - halfW) / TILE);
      for (let ty = ty0; ty <= ty1; ty++) {
        if (isSolidKind(tileAt(grid, tx, ty))) {
          b.x = (tx + 1) * TILE + halfW + 0.001;
          b.vx = 0;
          break;
        }
      }
    }
  }

  // --- move Y
  const prevFeet = b.y;
  b.y += b.vy * dt;
  b.onGround = false;
  b.onIce = false;
  const tx0 = Math.floor((b.x - halfW + 0.5) / TILE);
  const tx1 = Math.floor((b.x + halfW - 0.5) / TILE);
  if (b.vy > 0) {
    // falling: solid tiles, one-way tiles (only if we were above their top), surfaces
    const ty = Math.floor(b.y / TILE);
    let landY = Infinity;
    let ice = false;
    for (let tx = tx0; tx <= tx1; tx++) {
      const k = tileAt(grid, tx, ty);
      const topY = ty * TILE;
      if (isSolidKind(k) || (k === T.ONEWAY && prevFeet <= topY + 0.01)) {
        if (topY < landY) landY = topY;
        if (k === T.ICE) ice = true;
      }
    }
    let rideId = -1;
    for (const s of env.surfaces) {
      if (!s.solid) continue;
      if (b.x + halfW <= s.x || b.x - halfW >= s.x + s.w) continue;
      const prevTop = s.y - s.dy;
      if (prevFeet <= prevTop + 0.5 && b.y >= s.y && s.y <= landY) {
        landY = s.y;
        rideId = s.id;
        ice = false;
      }
    }
    if (landY !== Infinity) {
      b.y = landY;
      b.vy = 0;
      b.onGround = true;
      b.onIce = ice;
      b.ridingId = rideId;
      b.jumping = false;
    }
  } else if (b.vy < 0) {
    const headY = b.y - PHYS.bodyH;
    const ty = Math.floor(headY / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      const k = tileAt(grid, tx, ty);
      if (isSolidKind(k)) {
        b.y = (ty + 1) * TILE + PHYS.bodyH;
        b.vy = 0;
        b.jumping = false;
        // the tile nearest the body centre is the one that gets "bumped"
        const cx = Math.floor(b.x / TILE);
        const bx = isSolidKind(tileAt(grid, cx, ty)) ? cx : tx;
        res.bump = { tx: bx, ty };
        break;
      }
    }
  } else if (b.vy === 0) {
    // resting: confirm there is still ground (walking off ledges)
    const ty = Math.floor((b.y + 0.5) / TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      const k = tileAt(grid, tx, ty);
      if (isSolidKind(k) || k === T.ONEWAY) {
        if (Math.abs(b.y - ty * TILE) < 0.6) {
          b.onGround = true;
          if (k === T.ICE) b.onIce = true;
        }
      }
    }
    if (!b.onGround) {
      for (const s of env.surfaces) {
        if (s.solid && b.x + halfW > s.x && b.x - halfW < s.x + s.w && Math.abs(b.y - s.y) < 0.6) {
          b.onGround = true;
          b.ridingId = s.id;
        }
      }
    }
  }
  if (b.onGround && !wasGround) res.landed = true;
  if (!b.onGround) b.ridingId = b.ridingId >= 0 && b.vy === 0 ? b.ridingId : -1;

  // --- hazards: spikes and lava overlap the lower part of the body
  {
    const hy0 = Math.floor((b.y - PHYS.bodyH * 0.6) / TILE);
    const hy1 = Math.floor((b.y - 0.5) / TILE);
    for (let ty = hy0; ty <= hy1 && !res.hazard; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const k = tileAt(grid, tx, ty);
        if (k === T.LAVA) res.hazard = true;
        // spikes only hurt in the bottom 7 px of their tile
        if (k === T.SPIKES && b.y > ty * TILE + 9) res.hazard = true;
      }
    }
  }
  if (b.y - PHYS.bodyH > grid.h * TILE + 8) res.fellOut = true;
  return res;
}

/** Axis-aligned overlap test between the body and a box (centre x, bottom y). */
export function overlaps(b: Body, x: number, y: number, w: number, h: number) {
  return Math.abs(b.x - x) < (PHYS.bodyW + w) / 2 && b.y > y - h && b.y - PHYS.bodyH < y;
}
