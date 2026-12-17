// Persistent planet surface state, attached to the planet (planet-local coordinates).
//
// Layers, all seam-safe (the shader measures angular distance in 3D, not UV distance):
//  1. Live craters — newest N impacts: bowl, rim, ejecta, molten core cooling over time, flash, shockwave.
//  2. Live burns — small molten spots for laser trails and black-hole tidal scars (own ring buffer,
//     so a long laser sweep never evicts asteroid craters).
//  3. Live freezes — ice caps that spread from a point over a few seconds.
//  4. Global state — meltdown epicentre/heat/crack persistence, instability, shatter, atmosphere tint.
//  5. Permanent damage map (Phase 3C) — the canonical PlanetDamage grid (sandbox/planetDamage.ts,
//     owned by the app so it survives quality changes) uploaded as an RGBA8 DataTexture:
//     R = height (craters, trenches, erosion, rims → vertex displacement + crust removal),
//     G = char, B = fracture, A = ice. Live lists above only add TEMPORARY heat, flashes and
//     shockwaves; everything permanent lives in the grid, which never evicts anything.
//
// "Quench": freezing hot ground instantly cools craters/burns inside the ice (thermal shock).
// Owns GPU resources: call dispose().

import * as THREE from "three";
import type { SandboxPowerId } from "@/sandbox/registry";
import type { Vec3 } from "@/sandbox/geo";
import { HOT_SECONDS } from "@/sandbox/registry";
import { CRUST_DEPTH, MAX_DEPTH, MAX_RIM, PlanetDamage } from "@/sandbox/planetDamage";

/** Craters are drawn larger than their gameplay radius so damage reads from the normal camera. */
export const VISUAL_CRATER_SCALE = 1.6;

export interface DamageUniforms {
  [uniform: string]: THREE.IUniform;
  uCraters: { value: THREE.Vector4[] };
  uCraterInfo: { value: THREE.Vector4[] }; // birth, cool, strength, quenchTime (0 = none)
  uCraterCount: { value: number };
  uBurns: { value: THREE.Vector4[] };
  uBurnInfo: { value: THREE.Vector4[] }; // birth, cool, strength, quenchTime
  uBurnCount: { value: number };
  uFreeze: { value: THREE.Vector4[] };
  uFreezeInfo: { value: THREE.Vector4[] }; // birth, spreadSeconds, strength, 0
  uFreezeCount: { value: number };
  uMelt: { value: THREE.Vector4 }; // epicentre xyz, spread angle (radians)
  uMeltState: { value: THREE.Vector4 }; // heat, crack persistence, instability, shatter
  uAtmoTint: { value: THREE.Vector4 }; // rgb, amount
  uFx: { value: THREE.Vector4 }; // flash scale, cloud fade (1 = normal), 0, 0
  uTime: { value: number };
  uDamageMap: { value: THREE.Texture };
  uDamageInfo: { value: THREE.Vector4 }; // MAX_DEPTH, MAX_RIM, CRUST_DEPTH, displacement on (1) / off (0)
  uSurfaceInv: { value: THREE.Matrix3 }; // world → planet-local rotation (cloud holes over damage)
  uCraterWorld: { value: THREE.Vector4[] };
}

export interface FieldBudget {
  craters: number;
  burns: number;
  freezes: number;
}

const vecs = (n: number) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0));

/** Uniforms with no damage — used by Guardian mode so the same shader works everywhere. */
let emptyMap: THREE.DataTexture | null = null;
export function emptyDamageUniforms(b: FieldBudget = { craters: 1, burns: 1, freezes: 1 }): DamageUniforms {
  if (!emptyMap) {
    emptyMap = new THREE.DataTexture(new Uint8Array([128, 0, 0, 0]), 1, 1); // height 0, no damage
    emptyMap.needsUpdate = true;
  }
  return {
    uCraters: { value: vecs(b.craters) },
    uCraterInfo: { value: vecs(b.craters) },
    uCraterCount: { value: 0 },
    uBurns: { value: vecs(b.burns) },
    uBurnInfo: { value: vecs(b.burns) },
    uBurnCount: { value: 0 },
    uFreeze: { value: vecs(b.freezes) },
    uFreezeInfo: { value: vecs(b.freezes) },
    uFreezeCount: { value: 0 },
    uMelt: { value: new THREE.Vector4(0, 1, 0, 0) },
    uMeltState: { value: new THREE.Vector4(0, 0, 0, 0) }, // note: Vector4() defaults w to 1
    uAtmoTint: { value: new THREE.Vector4(0.29, 0.66, 1, 0) },
    uFx: { value: new THREE.Vector4(1, 1, 0, 0) }, // flash scale, cloud fade, decay (1 - integrity), 0
    uTime: { value: 0 },
    uDamageMap: { value: emptyMap },
    uDamageInfo: { value: new THREE.Vector4(MAX_DEPTH, MAX_RIM, CRUST_DEPTH, 0) },
    uSurfaceInv: { value: new THREE.Matrix3() },
    uCraterWorld: { value: vecs(b.craters) },
  };
}

export class DamageField {
  readonly budget: FieldBudget;
  readonly uniforms: DamageUniforms;
  /** Approximate fraction of the surface covered by ice (0–1), for atmosphere tint. */
  iceCover = 0;
  /** Canonical permanent damage (shared across quality levels; reset with the planet). */
  readonly grid: PlanetDamage;
  private mapTexture: THREE.DataTexture;
  private uploadedVersion = -1;
  private lastUpload = 0;
  private lastCompact = 0;
  private nextCrater = 0;
  private nextBurn = 0;
  private nextFreeze = 0;
  private freezeBaked: boolean[];
  private tmp = new THREE.Vector3();
  private m4 = new THREE.Matrix4();

  /**
   * Conquest shields: when set and it returns true for a power, that power's effects must not stamp
   * permanent surface damage (the hit lands on the shield instead). Null in Free Destruction.
   */
  blockFn: ((power: SandboxPowerId) => boolean) | null = null;
  blocks(power: SandboxPowerId): boolean {
    return this.blockFn ? this.blockFn(power) : false;
  }

  constructor(budget: FieldBudget, grid: PlanetDamage) {
    this.budget = budget;
    this.grid = grid;
    this.freezeBaked = new Array(budget.freezes).fill(true);
    // One texture for the whole session at this quality level; re-uploaded in place, never reallocated.
    this.mapTexture = new THREE.DataTexture(grid.bytes, grid.w, grid.h, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.mapTexture.colorSpace = THREE.NoColorSpace;
    this.mapTexture.magFilter = THREE.LinearFilter;
    this.mapTexture.minFilter = THREE.LinearFilter;
    this.mapTexture.generateMipmaps = false;
    this.mapTexture.wrapS = THREE.RepeatWrapping;
    this.mapTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.mapTexture.needsUpdate = true;
    this.uploadedVersion = grid.version;
    this.uniforms = { ...emptyDamageUniforms(budget), uDamageMap: { value: this.mapTexture } };
    this.uniforms.uDamageInfo.value.w = 1; // displacement on
    this.iceCover = grid.stats().iceCover;
  }

  get max() {
    return this.budget.craters;
  }
  get count() {
    return this.uniforms.uCraterCount.value;
  }
  get time() {
    return this.uniforms.uTime.value;
  }

  /** Add a crater at a planet-local unit direction. coolSeconds: molten → dark time constant. */
  addCrater(dir: Vec3, radius: number, time: number, strength = 1, coolSeconds = 14, depth = 0.022) {
    radius *= VISUAL_CRATER_SCALE;
    const i = this.nextCrater;
    this.uniforms.uCraters.value[i].set(dir[0], dir[1], dir[2], radius);
    this.uniforms.uCraterInfo.value[i].set(time, coolSeconds, strength, 0);
    this.nextCrater = (i + 1) % this.budget.craters;
    this.uniforms.uCraterCount.value = Math.min(this.budget.craters, this.uniforms.uCraterCount.value + 1);
    this.grid.crater(dir, radius, depth * strength);
  }

  /** Small molten spot (laser trail / tidal scar). Bounded ring buffer. */
  addBurn(dir: Vec3, radius: number, time: number, strength = 1, coolSeconds = 6) {
    const i = this.nextBurn;
    this.uniforms.uBurns.value[i].set(dir[0], dir[1], dir[2], radius);
    this.uniforms.uBurnInfo.value[i].set(time, coolSeconds, strength, 0);
    this.nextBurn = (i + 1) % this.budget.burns;
    this.uniforms.uBurnCount.value = Math.min(this.budget.burns, this.uniforms.uBurnCount.value + 1);
  }

  /** Permanent laser trench along the arc from → to (gap-free), depth spread along the path. */
  addTrench(from: Vec3, to: Vec3, radius: number, depth: number) {
    this.grid.trench(from, to, radius, depth);
  }

  /** Permanent erosion (black hole tides). */
  addErosion(dir: Vec3, radius: number, depth: number) {
    this.grid.erode(dir, radius, depth);
  }

  /** Permanent fractures (meltdown fissures, thermal shock). */
  addFractures(dir: Vec3, radius: number, amount: number, sinkDepth = 0) {
    this.grid.fracturize(dir, radius, amount, sinkDepth);
  }

  /** Ice cap spreading from dir to `radius` over `spreadSeconds`. Returns how many hot spots were quenched. */
  addFreeze(dir: Vec3, radius: number, time: number, spreadSeconds = 2.6, strength = 1): number {
    const i = this.nextFreeze;
    if (!this.freezeBaked[i]) this.bakeFreezeSlot(i); // evicting an unbaked freeze: keep it as a scar
    this.uniforms.uFreeze.value[i].set(dir[0], dir[1], dir[2], radius);
    this.uniforms.uFreezeInfo.value[i].set(time, spreadSeconds, strength, 0);
    this.freezeBaked[i] = false;
    this.nextFreeze = (i + 1) % this.budget.freezes;
    this.uniforms.uFreezeCount.value = Math.min(this.budget.freezes, this.uniforms.uFreezeCount.value + 1);
    this.iceCover = Math.min(1, this.iceCover + (1 - Math.cos(radius)) / 2);
    const quenched = this.quench(dir, radius, time);
    if (quenched > 0) this.grid.fracturize(dir, radius * 0.75, 0.22 * Math.min(3, quenched)); // thermal-shock fractures
    return quenched;
  }

  /** True if a planet-local direction lies inside live or recent ice. */
  isFrozen(dir: Vec3): boolean {
    if (this.grid.sample(dir).ice > 0.4) return true;
    const n = this.uniforms.uFreezeCount.value;
    for (let i = 0; i < n; i++) {
      const f = this.uniforms.uFreeze.value[i];
      if (Math.acos(Math.min(1, Math.max(-1, f.x * dir[0] + f.y * dir[1] + f.z * dir[2]))) < f.w) return true;
    }
    return false;
  }

  setTime(t: number) {
    this.uniforms.uTime.value = t;
  }

  /** Per frame: bake finished freezes, upload the damage map (≤ 20×/s), world-space dirs for cloud holes. */
  update(surface: THREE.Object3D | null) {
    const t = this.uniforms.uTime.value;
    const n = this.uniforms.uFreezeCount.value;
    for (let i = 0; i < n; i++) {
      if (this.freezeBaked[i]) continue;
      const info = this.uniforms.uFreezeInfo.value[i];
      if (t - info.x >= info.y) this.bakeFreezeSlot(i);
    }
    if (t - this.lastCompact > 1 || t < this.lastCompact) this.compact(t);
    const now = performance.now();
    if (this.grid.version !== this.uploadedVersion && now - this.lastUpload > 50) {
      this.mapTexture.needsUpdate = true; // same texture object, re-uploaded in place
      this.uploadedVersion = this.grid.version;
      this.lastUpload = now;
    }
    if (!surface) return;
    this.uniforms.uSurfaceInv.value.setFromMatrix4(this.m4.copy(surface.matrixWorld).invert());
    const c = this.uniforms.uCraterCount.value;
    for (let i = 0; i < c; i++) {
      const v = this.uniforms.uCraters.value[i];
      this.tmp.set(v.x, v.y, v.z).transformDirection(surface.matrixWorld);
      this.uniforms.uCraterWorld.value[i].set(this.tmp.x, this.tmp.y, this.tmp.z, v.w);
    }
  }

  reset() {
    this.uniforms.uCraterCount.value = 0;
    this.uniforms.uBurnCount.value = 0;
    this.uniforms.uFreezeCount.value = 0;
    this.uniforms.uMelt.value.set(0, 1, 0, 0);
    this.uniforms.uMeltState.value.set(0, 0, 0, 0);
    this.uniforms.uAtmoTint.value.set(0.29, 0.66, 1, 0);
    this.uniforms.uFx.value.y = 1;
    this.nextCrater = this.nextBurn = this.nextFreeze = 0;
    this.freezeBaked.fill(true);
    this.iceCover = 0;
    this.grid.reset();
  }

  /** Quality change / unmount: keep spreading ice as permanent ice, then free GPU memory. */
  dispose() {
    for (let i = 0; i < this.uniforms.uFreezeCount.value; i++) if (!this.freezeBaked[i]) this.bakeFreezeSlot(i);
    this.mapTexture.dispose();
  }

  // ---------------- internals ----------------

  /**
   * Drop live heat entries that have fully cooled (and whose flash/shockwave finished). Their
   * permanent look is already in the damage map, so the shader no longer loops over them —
   * a heavily damaged planet costs about the same per pixel as a fresh one.
   */
  private compact(t: number) {
    this.lastCompact = t;
    const run = (pos: THREE.Vector4[], info: THREE.Vector4[], count: number, extraLife: number) => {
      let w = 0;
      for (let r = 0; r < count; r++) {
        const inf = info[r];
        const cooledAt = inf.w > 0 ? inf.w + 2 : inf.x + inf.y * 4.5; // heat < ~1 % (quenched: ~2 s)
        if (t > Math.max(cooledAt, inf.x + extraLife)) continue; // dead
        if (w !== r) {
          pos[w].copy(pos[r]);
          info[w].copy(info[r]);
        }
        w++;
      }
      return w;
    };
    const u = this.uniforms;
    const c = run(u.uCraters.value, u.uCraterInfo.value, u.uCraterCount.value, 2.5);
    if (c !== u.uCraterCount.value) {
      u.uCraterCount.value = c;
      this.nextCrater = c % this.budget.craters;
    }
    const b = run(u.uBurns.value, u.uBurnInfo.value, u.uBurnCount.value, 0);
    if (b !== u.uBurnCount.value) {
      u.uBurnCount.value = b;
      this.nextBurn = b % this.budget.burns;
    }
    // finished freezes live on as ice in the map: drop them from the spreading list
    let w = 0;
    for (let r = 0; r < u.uFreezeCount.value; r++) {
      const inf = u.uFreezeInfo.value[r];
      if (this.freezeBaked[r] && t - inf.x > inf.y * 1.4) continue;
      if (w !== r) {
        u.uFreeze.value[w].copy(u.uFreeze.value[r]);
        u.uFreezeInfo.value[w].copy(u.uFreezeInfo.value[r]);
        this.freezeBaked[w] = this.freezeBaked[r];
      }
      w++;
    }
    if (w !== u.uFreezeCount.value) {
      for (let k = w; k < this.budget.freezes; k++) this.freezeBaked[k] = true;
      u.uFreezeCount.value = w;
      this.nextFreeze = w % this.budget.freezes;
    }
  }

  /** Cool every hot crater/burn inside the region instantly (thermal shock visual). */
  private quench(dir: Vec3, radius: number, time: number): number {
    let quenched = 0;
    const run = (pos: THREE.Vector4[], info: THREE.Vector4[], count: number) => {
      for (let i = 0; i < count; i++) {
        const p = pos[i], inf = info[i];
        if (inf.w > 0) continue; // already quenched
        const age = time - inf.x;
        if (age < 0 || age > HOT_SECONDS) continue;
        const d = Math.acos(Math.min(1, Math.max(-1, p.x * dir[0] + p.y * dir[1] + p.z * dir[2])));
        if (d <= radius) {
          inf.w = time;
          quenched++;
        }
      }
    };
    run(this.uniforms.uCraters.value, this.uniforms.uCraterInfo.value, this.uniforms.uCraterCount.value);
    run(this.uniforms.uBurns.value, this.uniforms.uBurnInfo.value, this.uniforms.uBurnCount.value);
    return quenched;
  }

  private bakeFreezeSlot(i: number) {
    const f = this.uniforms.uFreeze.value[i];
    this.grid.freeze([f.x, f.y, f.z], f.w, 0.95 * this.uniforms.uFreezeInfo.value[i].z);
    this.freezeBaked[i] = true;
  }
}
