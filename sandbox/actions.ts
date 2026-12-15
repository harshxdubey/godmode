// Structured power actions: validation, deterministic planning and sustained-damage timing.
// Pure TypeScript (no React, no three.js, no Math.random) so it is unit-tested and can be reused
// by the touch UI today and by the AI agent later. Visual code only EXECUTES these plans.

import { nextRandom } from "../engine/rng";
import { dirToUv, isValidTarget, normalize, type SurfaceTarget, type Vec3 } from "./geo";
import {
  METEORS_PER_INTENSITY,
  SANDBOX_POWERS,
  SHOWER_SPREAD,
  SHOWER_WINDOW,
  SUSTAIN_QUANTUM,
  isSandboxPowerId,
  type SandboxPowerId,
} from "./registry";

/** A fully validated request to use a power. */
export interface PowerAction {
  power: SandboxPowerId;
  target: SurfaceTarget;
  intensity: number;
  /** Seconds of simulation time for sustained powers; null for impact powers. */
  duration: number | null;
}

export type ActionCheck = { ok: true; action: PowerAction } | { ok: false; error: string };

export interface ActionContext {
  /** The planet is destroyed: nothing more can be launched until reset. */
  destroyed?: boolean;
}

/**
 * Validate an untrusted action request against the registry. Missing intensity/duration fall back
 * to registry defaults; out-of-range values are rejected (never silently clamped) so the AI gets
 * clear feedback.
 */
export function validateAction(input: unknown, ctx: ActionContext = {}): ActionCheck {
  if (!input || typeof input !== "object") return { ok: false, error: "Action must be an object." };
  const { power, target, intensity, duration } = input as Record<string, unknown>;
  if (!isSandboxPowerId(power)) return { ok: false, error: `Unknown power: ${String(power).slice(0, 40)}` };
  const def = SANDBOX_POWERS[power];
  if (!def.implemented) return { ok: false, error: `${def.name} is not available yet.` };
  if (ctx.destroyed) return { ok: false, error: "The planet is destroyed. Restore it first." };
  if (!isValidTarget(target)) return { ok: false, error: "Invalid target on the planet surface." };

  let i = def.intensity.default;
  if (intensity !== undefined) {
    if (typeof intensity !== "number" || !Number.isInteger(intensity) || intensity < def.intensity.min || intensity > def.intensity.max)
      return { ok: false, error: `Intensity must be a whole number from ${def.intensity.min} to ${def.intensity.max}.` };
    i = intensity;
  }

  let d: number | null = null;
  if (def.duration) {
    d = def.duration.default;
    if (duration !== undefined) {
      if (typeof duration !== "number" || !Number.isFinite(duration) || duration < def.duration.min || duration > def.duration.max)
        return { ok: false, error: `Duration must be between ${def.duration.min} and ${def.duration.max} seconds.` };
      d = duration;
    }
  } else if (duration !== undefined) {
    return { ok: false, error: `${def.name} does not take a duration.` };
  }

  return { ok: true, action: { power, target: target as SurfaceTarget, intensity: i, duration: d } };
}

// ---------------- meteor shower plan ----------------

export interface MeteorPlan {
  /** Planet-local unit direction of this meteor's impact. */
  dir: Vec3;
  target: SurfaceTarget;
  /** Seconds (simulation time) after the shower starts before this meteor is launched. */
  delay: number;
  /** Visual size multiplier 0.6–1.3 (damage per meteor is fixed by the registry). */
  size: number;
}

/** Rotate unit vector `v` toward a random tangent direction by `angle` radians. */
function offsetDir(center: Vec3, angle: number, bearing: number): Vec3 {
  // tangent basis around center
  const ref: Vec3 = Math.abs(center[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  const t1 = normalize([
    ref[1] * center[2] - ref[2] * center[1],
    ref[2] * center[0] - ref[0] * center[2],
    ref[0] * center[1] - ref[1] * center[0],
  ]);
  const t2: Vec3 = [
    center[1] * t1[2] - center[2] * t1[1],
    center[2] * t1[0] - center[0] * t1[2],
    center[0] * t1[1] - center[1] * t1[0],
  ];
  const c = Math.cos(angle), s = Math.sin(angle);
  const cb = Math.cos(bearing), sb = Math.sin(bearing);
  return normalize([
    center[0] * c + (t1[0] * cb + t2[0] * sb) * s,
    center[1] * c + (t1[1] * cb + t2[1] * sb) * s,
    center[2] * c + (t1[2] * cb + t2[2] * sb) * s,
  ]);
}

/**
 * Deterministic meteor shower: the same (target, intensity, seed) always produces the same
 * meteors, sizes and timings. Count is bounded by METEORS_PER_INTENSITY.
 */
export function planMeteorShower(target: SurfaceTarget, intensity: number, seed: number): MeteorPlan[] {
  const count = METEORS_PER_INTENSITY[intensity] ?? METEORS_PER_INTENSITY[2];
  const out: MeteorPlan[] = [];
  let s = seed | 0;
  const r = () => {
    const [v, n] = nextRandom(s);
    s = n;
    return v;
  };
  for (let i = 0; i < count; i++) {
    const angle = Math.sqrt(r()) * SHOWER_SPREAD; // uniform over the cap
    const bearing = r() * Math.PI * 2;
    const dir = i === 0 ? normalize(target.dir) : offsetDir(normalize(target.dir), angle, bearing);
    const delay = i === 0 ? 0 : r() * SHOWER_WINDOW;
    const size = 0.6 + r() * 0.7;
    out.push({ dir, target: { dir, uv: dirToUv(dir) }, delay, size });
  }
  return out;
}

// ---------------- sustained damage timing ----------------

/**
 * Converts per-frame simulation time into fixed-size damage quanta, so total damage depends only
 * on elapsed SIMULATION time — never on frame rate. Pause (dt = 0) adds nothing; 2× speed adds
 * simulation time twice as fast. Bounded by an optional maximum duration.
 */
export class SustainTracker {
  private acc = 0;
  /** Total simulation seconds accepted so far (capped at maxSeconds). */
  elapsed = 0;

  constructor(readonly maxSeconds = Infinity, readonly quantum = SUSTAIN_QUANTUM) {}

  get finished() {
    return this.elapsed >= this.maxSeconds - 1e-9;
  }

  /** Add simulation time. Returns whole quanta (in seconds) ready to apply, or 0. */
  add(simDt: number): number {
    if (!(simDt > 0) || this.finished) return 0;
    const take = Math.min(simDt, this.maxSeconds - this.elapsed);
    this.elapsed += take;
    this.acc += take;
    if (this.acc + 1e-9 < this.quantum) return 0;
    const n = Math.floor((this.acc + 1e-9) / this.quantum);
    this.acc -= n * this.quantum;
    if (this.acc < 1e-9) this.acc = 0;
    return n * this.quantum;
  }

  /** Remaining unapplied seconds (call when the effect stops). */
  flush(): number {
    const r = this.acc;
    this.acc = 0;
    return r > 1e-9 ? r : 0;
  }
}
