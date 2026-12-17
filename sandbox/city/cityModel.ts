// City destruction state (pure, deterministic, no rendering). Owned by SandboxApp like the planet's
// damage grid; the 3D city reads it. Every strike damages the buildings under it, kills the people
// inside in proportion to the structure lost, and carves/burns/freezes/melts the ground (roads,
// parks, lake banks) in a 256×256 height/state grid.

import type { CityLayout } from "./bangaloreLayout";
import { placeName } from "./bangaloreLayout";

export type BlastKind = "crush" | "burn" | "freeze" | "pull" | "melt";

export const GROUND_N = 256;
/** Deepest a crater can go (metres). */
export const MAX_GROUND_DEPTH = 80;
/** Highest a crater rim / debris pile can rise (metres). */
export const MAX_RIM = 4;

/** Same falloff as the planet population model: full inside half the radius, nothing beyond 1.6×. */
export function blastFalloff(t: number): number {
  if (t <= 0.5) return 1;
  if (t >= 1.6) return 0;
  const k = 1 - (t - 0.5) / 1.1;
  return k * k;
}

export interface BlastResult {
  killed: number;
  place: string;
  /** Landmarks whose last standing building fell in this blast. */
  fallen: string[];
}

export class CityModel {
  readonly layout: CityLayout;
  readonly health: Float32Array; // 1 intact … 0 rubble
  readonly burn: Float32Array; // 0..1 scorched
  readonly ice: Float32Array; // 0..1 frozen
  readonly depth: Float32Array; // ground: metres below grade (negative = raised rim)
  readonly char: Float32Array;
  readonly groundIce: Float32Array;
  readonly melt: Float32Array;
  readonly totalPeople: number;
  /** Increments on every change; the renderer re-uploads when it moves. */
  version = 0;
  /** Buildings changed since the renderer last drained them. */
  private dirty = new Set<number>();
  private volume: Float32Array;
  private totalVolume: number;
  private standing: number;
  private aliveCount: number;
  private hash = new Map<number, number[]>();
  private readonly cell = 60;
  private fallenLandmarks = new Set<string>();

  constructor(layout: CityLayout) {
    this.layout = layout;
    const n = layout.buildings.length;
    this.health = new Float32Array(n).fill(1);
    this.burn = new Float32Array(n);
    this.ice = new Float32Array(n);
    this.volume = new Float32Array(n);
    let tv = 0, tp = 0;
    layout.buildings.forEach((b, i) => {
      this.volume[i] = b.w * b.d * b.h;
      tv += this.volume[i];
      tp += b.people;
      const k = this.key(b.x, b.z);
      const list = this.hash.get(k);
      if (list) list.push(i);
      else this.hash.set(k, [i]);
    });
    this.totalVolume = tv;
    this.standing = tv;
    this.totalPeople = tp;
    this.aliveCount = tp;
    const g = GROUND_N * GROUND_N;
    this.depth = new Float32Array(g);
    this.char = new Float32Array(g);
    this.groundIce = new Float32Array(g);
    this.melt = new Float32Array(g);
  }

  private key(x: number, z: number) {
    return Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell);
  }

  get alive(): number {
    return Math.round(this.aliveCount);
  }

  /** % of the zone's building volume still standing. */
  get integrity(): number {
    return Math.max(0, Math.min(100, (this.standing / this.totalVolume) * 100));
  }

  /** Building indices changed since the last call (for the renderer). */
  drainDirty(): number[] {
    const out = [...this.dirty];
    this.dirty.clear();
    return out;
  }

  /**
   * One strike. `r` in metres; `severity` 0–1 (fraction of structure lost at the centre, before the
   * kind's multiplier). Deterministic for the same sequence of calls.
   */
  blast(x: number, z: number, r: number, severity: number, kind: BlastKind): BlastResult {
    const fallen: string[] = [];
    let killed = 0;
    if (!(r > 0) || !(severity > 0)) return { killed, place: placeName(x, z), fallen };
    const reach = r * 1.6;
    const mult = kind === "crush" ? 1.6 : kind === "freeze" ? 0.6 : 1;
    const touchedLandmarks = new Set<string>();
    for (let cx = Math.floor((x - reach - 40) / this.cell); cx <= Math.floor((x + reach + 40) / this.cell); cx++) {
      for (let cz = Math.floor((z - reach - 40) / this.cell); cz <= Math.floor((z + reach + 40) / this.cell); cz++) {
        const list = this.hash.get(cx * 100003 + cz);
        if (!list) continue;
        for (const i of list) {
          const b = this.layout.buildings[i];
          // distance to the footprint, not just its centre (big buildings get clipped by the edge of a blast)
          const d = Math.max(0, Math.hypot(b.x - x, b.z - z) - Math.min(b.w, b.d) * 0.4);
          const f = blastFalloff(d / r);
          if (f <= 0) continue;
          const before = this.health[i];
          if (kind === "freeze") this.ice[i] = Math.max(this.ice[i], f);
          if (kind === "burn" || kind === "melt" || kind === "crush") this.burn[i] = Math.min(1, this.burn[i] + severity * f * (kind === "crush" ? 1.2 : 2));
          if (before <= 0) {
            this.dirty.add(i);
            continue;
          }
          const after = Math.max(0, before - Math.min(1, severity * mult * f));
          if (after === before) continue;
          this.health[i] = after;
          this.standing -= this.volume[i] * (before - after);
          const dead = b.people * (before - after);
          killed += dead;
          this.dirty.add(i);
          if (b.landmark) touchedLandmarks.add(b.landmark);
        }
      }
    }
    for (const id of touchedLandmarks) {
      if (this.fallenLandmarks.has(id)) continue;
      const parts = this.layout.buildings.map((b, i) => (b.landmark === id ? i : -1)).filter((i) => i >= 0);
      if (parts.every((i) => this.health[i] < 0.12)) {
        this.fallenLandmarks.add(id);
        fallen.push(this.layout.landmarks.find((l) => l.id === id)?.name ?? id);
      }
    }
    this.aliveCount = Math.max(0, this.aliveCount - killed);
    this.stampGround(x, z, r, severity, kind);
    this.version++;
    return { killed, place: placeName(x, z), fallen };
  }

  private stampGround(x: number, z: number, r: number, severity: number, kind: BlastKind) {
    const { x0, x1, z0, z1 } = this.layout.bounds;
    const cw = (x1 - x0) / GROUND_N, ch = (z1 - z0) / GROUND_N;
    const reach = r * (kind === "pull" ? 0.8 : 1.6);
    const gx0 = Math.max(0, Math.floor((x - reach - x0) / cw)), gx1 = Math.min(GROUND_N - 1, Math.ceil((x + reach - x0) / cw));
    const gz0 = Math.max(0, Math.floor((z - reach - z0) / ch)), gz1 = Math.min(GROUND_N - 1, Math.ceil((z + reach - z0) / ch));
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = x0 + (gx + 0.5) * cw, pz = z0 + (gz + 0.5) * ch;
        const t = Math.hypot(px - x, pz - z) / r;
        const i = gz * GROUND_N + gx;
        let dd = 0;
        switch (kind) {
          case "crush": {
            const maxD = Math.min(45, r * 0.35) * Math.min(1, severity / 0.6);
            if (t < 1) dd = maxD * (1 - t * t);
            else dd = -MAX_RIM * 0.8 * Math.exp(-(((t - 1.1) / 0.2) ** 2)) * Math.min(1, severity / 0.6); // raised rim of ejecta
            if (t < 1.6) this.char[i] = Math.max(this.char[i], Math.min(1, 1.2 - t / 1.6));
            break;
          }
          case "burn": {
            const tt = t / 0.4; // the beam itself is narrower than the zone where people die
            if (tt < 1) dd = 16 * severity * (1 - tt * tt);
            if (t < 0.9) this.char[i] = Math.min(1, this.char[i] + severity * 2 * (1 - t / 0.9));
            if (t < 0.5) this.melt[i] = Math.min(1, this.melt[i] + severity * 0.8 * (1 - t / 0.5));
            break;
          }
          case "freeze":
            if (t < 1.05) this.groundIce[i] = Math.max(this.groundIce[i], Math.min(1, (1.05 - t) * 4));
            break;
          case "pull": {
            const tt = t / 0.5;
            if (tt < 1) dd = 70 * severity * (1 - tt * tt);
            if (t < 0.8) this.char[i] = Math.min(1, this.char[i] + severity * 0.6 * (1 - t / 0.8));
            break;
          }
          case "melt": {
            const f = blastFalloff(t);
            this.melt[i] = Math.min(1, this.melt[i] + severity * 2 * f);
            dd = 5 * severity * f;
            this.char[i] = Math.min(1, this.char[i] + severity * f);
            break;
          }
        }
        if (dd !== 0) this.depth[i] = Math.max(-MAX_RIM, Math.min(MAX_GROUND_DEPTH, this.depth[i] + dd));
        if (kind !== "freeze" && dd > 0) this.groundIce[i] *= 0.6; // heat melts ice
      }
    }
  }

  /** Ground state at a point (for tests / the renderer's tree culling). */
  groundAt(x: number, z: number): { depth: number; char: number; ice: number; melt: number } {
    const { x0, x1, z0, z1 } = this.layout.bounds;
    const gx = Math.min(GROUND_N - 1, Math.max(0, Math.floor(((x - x0) / (x1 - x0)) * GROUND_N)));
    const gz = Math.min(GROUND_N - 1, Math.max(0, Math.floor(((z - z0) / (z1 - z0)) * GROUND_N)));
    const i = gz * GROUND_N + gx;
    return { depth: this.depth[i], char: this.char[i], ice: this.groundIce[i], melt: this.melt[i] };
  }

  reset() {
    this.health.fill(1);
    this.burn.fill(0);
    this.ice.fill(0);
    this.depth.fill(0);
    this.char.fill(0);
    this.groundIce.fill(0);
    this.melt.fill(0);
    this.standing = this.totalVolume;
    this.aliveCount = this.totalPeople;
    this.fallenLandmarks.clear();
    for (let i = 0; i < this.health.length; i++) this.dirty.add(i);
    this.version++;
  }
}
