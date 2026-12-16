// Canonical, permanent planet damage — independent of rendering quality, React and three.js.
//
// A fixed equirectangular grid (same UV convention as three.js SphereGeometry, see geo.ts) stores
// four permanent channels per cell:
//   height   — signed relief in planet radii (negative = crater / trench / erosion, positive = rims)
//   char     — burnt, scorched or ruined surface (0–1)
//   fracture — crust fracturing (0–1)
//   ice      — frozen cover (0–1)
// "Crust removal" is derived from depth (deep enough → the crust is gone and the interior shows).
// Temporary heat, particles and flashes live elsewhere (effects engine); they never touch this grid.
//
// Everything persists until reset(): there is no eviction, so impact #1 is still there after #500.
// Stamping only visits cells near the target (bounded cost), works in 3D angular distance (no UV
// seam artifacts) and is deterministic for the same sequence of stamps.
// `bytes` mirrors the grid as RGBA8 so the renderer can upload it without conversion.

import type { Vec3 } from "./geo";

export const DAMAGE_W = 512;
export const DAMAGE_H = 256;
/**
 * Maximum wound depth (planet radii). Deep enough to dig through crust and mantle to the glowing core:
 * crust < CRUST_DEPTH < upper mantle < 0.33·MAX < lower mantle < 0.63·MAX < outer core < 0.87·MAX < inner core.
 */
export const MAX_DEPTH = 0.3;
export const MAX_RIM = 0.02;
/** Depth at which the crust is removed and the mantle shows. */
export const CRUST_DEPTH = 0.035;

export interface DamageSample {
  height: number;
  char: number;
  fracture: number;
  ice: number;
}

export interface DamageStats {
  /** Fraction of the planet's area with visible permanent damage. */
  affected: number;
  /** Fraction of area where the crust is removed (interior exposed). */
  exposed: number;
  iceCover: number;
  fractured: number;
  maxDepth: number;
  stamps: number;
  /** Order-independent fingerprint of the grid (for tests and the debug panel). */
  checksum: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Deterministic 3D value noise (same idea as the shader's vnoise) for irregular edges.
function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), fx), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), fx), fy),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), fx), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), fx), fy),
    fz,
  );
}

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export class PlanetDamage {
  readonly w: number;
  readonly h: number;
  readonly height: Float32Array;
  readonly char: Float32Array;
  readonly fracture: Float32Array;
  readonly ice: Float32Array;
  /** RGBA8 mirror for the GPU: R = height (128 = none), G = char, B = fracture, A = ice. */
  readonly bytes: Uint8Array;
  /** Bumped whenever the grid changes (renderer uploads when it differs from what it last sent). */
  version = 0;
  stamps = 0;
  private cx: Float32Array;
  private cy: Float32Array;
  private cz: Float32Array;
  private area: Float32Array; // per-row area weight (sin θ)

  constructor(w = DAMAGE_W, h = DAMAGE_H) {
    this.w = w;
    this.h = h;
    const n = w * h;
    this.height = new Float32Array(n);
    this.char = new Float32Array(n);
    this.fracture = new Float32Array(n);
    this.ice = new Float32Array(n);
    this.bytes = new Uint8Array(n * 4);
    this.cx = new Float32Array(n);
    this.cy = new Float32Array(n);
    this.cz = new Float32Array(n);
    this.area = new Float32Array(h);
    for (let row = 0; row < h; row++) {
      // row 0 = top of the texture image = v ≈ 1 = north pole (DataTexture has flipY = false,
      // so we store rows bottom-up: row index r ↔ v = (r + 0.5) / h)
      const v = (row + 0.5) / h;
      const theta = Math.PI * (1 - v);
      const st = Math.sin(theta), ct = Math.cos(theta);
      this.area[row] = st;
      for (let col = 0; col < w; col++) {
        const u = (col + 0.5) / w;
        const phi = 2 * Math.PI * u;
        const i = row * w + col;
        this.cx[i] = -Math.cos(phi) * st;
        this.cy[i] = ct;
        this.cz[i] = Math.sin(phi) * st;
      }
    }
    this.reset();
  }

  reset() {
    this.height.fill(0);
    this.char.fill(0);
    this.fracture.fill(0);
    this.ice.fill(0);
    for (let i = 0; i < this.bytes.length; i += 4) {
      this.bytes[i] = 128;
      this.bytes[i + 1] = 0;
      this.bytes[i + 2] = 0;
      this.bytes[i + 3] = 0;
    }
    this.stamps = 0;
    this.version++;
  }

  // ---------------- stamps (all permanent) ----------------

  /** Impact crater: bowl, raised fractured rim, radial ejecta rays and cracks, scorching. Cumulative. */
  crater(dir: Vec3, radius: number, depth: number, seed = this.stamps) {
    const c = norm(dir);
    const rays = 15 + (seed % 7);
    const phase = (seed * 2.399) % (Math.PI * 2);
    this.visit(c, radius * 3.8, (i, d, bearing) => {
      const x = this.cx[i], y = this.cy[i], z = this.cz[i];
      const wob = (vnoise(x * 9 + seed, y * 9, z * 9) - 0.5) * 0.3 + (vnoise(x * 37, y * 37 + seed, z * 37) - 0.5) * 0.14;
      const t = d / radius + wob;
      // ejecta rays: many thin, broken streaks (noise-modulated so the outline never looks polygonal)
      const ray = Math.pow(Math.max(0, Math.cos(bearing * rays + phase + (vnoise(x * 20, y * 20, z * 20 + seed) - 0.5) * 2.5)), 10) *
        vnoise(x * 60 + seed, y * 60, z * 60);
      let dh = 0;
      if (t < 1) dh -= depth * (1 - t * t);
      dh += depth * 0.32 * Math.exp(-(((t - 1.08) / 0.22) ** 2)); // raised rim
      this.height[i] = Math.max(-MAX_DEPTH, Math.min(MAX_RIM, this.height[i] + dh));
      // scorching: interior fully burnt, ejecta rays and a darkened apron outside
      // interior fully burnt; thin ejecta rays; scorched apron; a wide faint ash fallout around it
      const burn = t < 1 ? 1 : Math.max((1 - smooth(1, 2.8, t)) * ray * 0.9, (1 - smooth(1, 1.6, t)) * 0.75);
      // wide, patchy ash fallout: max-combined so repeated hits never stack into a uniform dark disk
      const ash = (1 - smooth(1.1, 3.8, t)) * 0.32 * smooth(0.3, 0.75, vnoise(x * 11 + seed, y * 11, z * 11 - seed));
      this.char[i] = Math.max(Math.min(1, this.char[i] + burn), ash);
      // fractured rim and radial cracks
      const crack = (Math.exp(-(((t - 1.05) / 0.3) ** 2)) * 0.6 + ray * (1 - smooth(0.6, 2.4, t)) * 0.7) * (0.6 + 0.4 * depth / 0.015);
      this.fracture[i] = Math.min(1, this.fracture[i] + crack);
      // a hot impact melts ice locally
      if (t < 1.3) this.ice[i] *= smooth(0.6, 1.3, t);
      this.writeCell(i);
    });
  }

  /** Laser trench: interpolated stamps along the great-circle arc from → to, so fast drags leave no gaps. */
  trench(from: Vec3, to: Vec3, radius: number, totalDepth: number) {
    const a = norm(from), b = norm(to);
    const ang = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    // the start point was stamped by the previous call, so stamp (start, end] only
    const steps = ang < 1e-6 ? 1 : Math.max(1, Math.ceil(ang / (radius * 0.35)));
    const per = totalDepth / steps;
    for (let s = 1; s <= steps; s++) {
      const p = slerp(a, b, ang, s / steps);
      this.visit(p, radius * 1.8, (i, d) => {
        const t = d / radius + (vnoise(this.cx[i] * 40, this.cy[i] * 40, this.cz[i] * 40) - 0.5) * 0.3;
        if (t < 1) this.height[i] = Math.max(-MAX_DEPTH, this.height[i] - per * (1 - t * t));
        this.char[i] = Math.min(1, this.char[i] + (t < 1 ? 0.6 : 0.25 * (1 - smooth(1, 1.8, t))));
        if (t < 1.1) this.ice[i] *= 0.6;
        this.writeCell(i);
      });
    }
  }

  /** Gradual erosion (black hole tides): lowers and scorches the ground, adds fractures. */
  erode(dir: Vec3, radius: number, depth: number, seed = this.stamps) {
    const c = norm(dir);
    this.visit(c, radius * 1.6, (i, d) => {
      const n = vnoise(this.cx[i] * 9 + seed * 0.13, this.cy[i] * 9, this.cz[i] * 9);
      const t = d / radius + (n - 0.5) * 0.5;
      const k = 1 - smooth(0.2, 1.3, t);
      if (k <= 0) return;
      this.height[i] = Math.max(-MAX_DEPTH, this.height[i] - depth * k * (0.6 + 0.8 * n));
      this.char[i] = Math.min(1, this.char[i] + 0.25 * k);
      this.fracture[i] = Math.min(1, this.fracture[i] + 0.12 * k);
      this.writeCell(i);
    });
  }

  /** Fracturing (meltdown fissures, thermal shock): raises the fracture field; strong fracture also subsides. */
  fracturize(dir: Vec3, radius: number, amount: number, sinkDepth = 0) {
    const c = norm(dir);
    this.visit(c, radius, (i, d) => {
      const k = (1 - smooth(radius * 0.75, radius, d)) * (0.5 + vnoise(this.cx[i] * 6, this.cy[i] * 6, this.cz[i] * 6));
      if (k <= 0) return;
      this.fracture[i] = Math.min(1, this.fracture[i] + amount * k);
      this.char[i] = Math.min(1, this.char[i] + amount * 0.35 * k);
      if (sinkDepth > 0 && this.fracture[i] > 0.7) this.height[i] = Math.max(-MAX_DEPTH, this.height[i] - sinkDepth * k);
      this.writeCell(i);
    });
  }

  /** Ice cap (max-combined, so re-freezing is idempotent). Never changes height, char or fracture. */
  freeze(dir: Vec3, radius: number, amount = 1) {
    const c = norm(dir);
    this.visit(c, radius * 1.05, (i, d) => {
      const edge = (vnoise(this.cx[i] * 22, this.cy[i] * 22, this.cz[i] * 22) - 0.5) * 0.08;
      const k = (1 - smooth(radius * 0.7, radius, d + edge)) * amount;
      if (k <= this.ice[i]) return;
      this.ice[i] = k;
      this.writeCell(i);
    });
  }

  // ---------------- queries ----------------

  index(dir: Vec3): number {
    const c = norm(dir);
    const theta = Math.acos(Math.max(-1, Math.min(1, c[1])));
    let phi = Math.atan2(c[2], -c[0]);
    if (phi < 0) phi += Math.PI * 2;
    const col = Math.min(this.w - 1, Math.floor((phi / (Math.PI * 2)) * this.w));
    const row = Math.min(this.h - 1, Math.max(0, Math.floor((1 - theta / Math.PI) * this.h)));
    return row * this.w + col;
  }

  sample(dir: Vec3): DamageSample {
    const i = this.index(dir);
    return { height: this.height[i], char: this.char[i], fracture: this.fracture[i], ice: this.ice[i] };
  }

  heightAt(dir: Vec3): number {
    return this.height[this.index(dir)];
  }

  /** Overall damage at a point (0–1) — used to pick where destruction fragments come from. */
  severityAt(dir: Vec3): number {
    const i = this.index(dir);
    return Math.max(this.char[i] * 0.6, -this.height[i] / CRUST_DEPTH, this.fracture[i] * 0.7);
  }

  stats(): DamageStats {
    let total = 0, affected = 0, exposed = 0, iced = 0, fractured = 0, maxDepth = 0, checksum = 0;
    for (let row = 0; row < this.h; row++) {
      const a = this.area[row];
      for (let col = 0; col < this.w; col++) {
        const i = row * this.w + col;
        total += a;
        const depth = -this.height[i];
        if (this.char[i] > 0.25 || depth > 0.004) affected += a;
        if (depth > CRUST_DEPTH) exposed += a;
        if (this.ice[i] > 0.4) iced += a;
        if (this.fracture[i] > 0.4) fractured += a;
        if (depth > maxDepth) maxDepth = depth;
        checksum += (this.bytes[i * 4] - 128) * 3 + this.bytes[i * 4 + 1] * 5 + this.bytes[i * 4 + 2] * 7 + this.bytes[i * 4 + 3] * 11;
      }
    }
    return { affected: affected / total, exposed: exposed / total, iceCover: iced / total, fractured: fractured / total, maxDepth, stamps: this.stamps, checksum };
  }

  // ---------------- internals ----------------

  /** Visit every cell within maxAngle of unit vector c: fn(index, angularDistance, bearing). */
  private visit(c: Vec3, maxAngle: number, fn: (i: number, d: number, bearing: number) => void) {
    this.stamps++;
    this.version++;
    const w = this.w, h = this.h;
    const theta0 = Math.acos(Math.max(-1, Math.min(1, c[1])));
    let phi0 = Math.atan2(c[2], -c[0]);
    if (phi0 < 0) phi0 += Math.PI * 2;
    const tMin = Math.max(0, theta0 - maxAngle), tMax = Math.min(Math.PI, theta0 + maxAngle);
    const rowLo = Math.max(0, Math.floor((1 - tMax / Math.PI) * h) - 1);
    const rowHi = Math.min(h - 1, Math.ceil((1 - tMin / Math.PI) * h) + 1);
    const cosMax = Math.cos(maxAngle);
    // tangent basis for bearings (radial rays)
    const ref: Vec3 = Math.abs(c[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    const t1 = norm([ref[1] * c[2] - ref[2] * c[1], ref[2] * c[0] - ref[0] * c[2], ref[0] * c[1] - ref[1] * c[0]]);
    const t2: Vec3 = [c[1] * t1[2] - c[2] * t1[1], c[2] * t1[0] - c[0] * t1[2], c[0] * t1[1] - c[1] * t1[0]];
    const nearPole = tMin <= 1e-6 || tMax >= Math.PI - 1e-6;
    for (let row = rowLo; row <= rowHi; row++) {
      const st = this.area[row];
      let span: number;
      if (nearPole || st < 1e-4) span = w;
      else {
        const s = Math.sin(maxAngle) / st;
        span = s >= 1 ? w : Math.ceil((Math.asin(s) / (Math.PI * 2)) * w) + 2;
      }
      const center = Math.floor((phi0 / (Math.PI * 2)) * w);
      const lo = span >= w ? 0 : center - span;
      const hi = span >= w ? w - 1 : center + span;
      for (let cc = lo; cc <= hi; cc++) {
        const col = ((cc % w) + w) % w;
        const i = row * w + col;
        const dot = this.cx[i] * c[0] + this.cy[i] * c[1] + this.cz[i] * c[2];
        if (dot < cosMax) continue;
        const d = Math.acos(Math.min(1, dot));
        const bearing = Math.atan2(
          this.cx[i] * t2[0] + this.cy[i] * t2[1] + this.cz[i] * t2[2],
          this.cx[i] * t1[0] + this.cy[i] * t1[1] + this.cz[i] * t1[2],
        );
        fn(i, d, bearing);
      }
    }
  }

  private writeCell(i: number) {
    const o = i * 4;
    const hv = this.height[i];
    // depth is stored with a square-root curve: fine precision for shallow craters, range for deep shafts
    this.bytes[o] = Math.round(128 + (hv < 0 ? -Math.sqrt(Math.min(1, -hv / MAX_DEPTH)) * 128 : (hv / MAX_RIM) * 127));
    this.bytes[o + 1] = Math.round(clamp01(this.char[i]) * 255);
    this.bytes[o + 2] = Math.round(clamp01(this.fracture[i]) * 255);
    this.bytes[o + 3] = Math.round(clamp01(this.ice[i]) * 255);
  }
}

function slerp(a: Vec3, b: Vec3, ang: number, k: number): Vec3 {
  if (ang < 1e-6) return b;
  const s = Math.sin(ang);
  const wa = Math.sin((1 - k) * ang) / s, wb = Math.sin(k * ang) / s;
  return norm([a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb]);
}
