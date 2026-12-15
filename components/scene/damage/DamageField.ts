// Persistent planet surface state, attached to the planet (planet-local coordinates).
//
// Layers, all seam-safe (the shader measures angular distance in 3D, not UV distance):
//  1. Live craters — newest N impacts: bowl, rim, ejecta, molten core cooling over time, flash, shockwave.
//  2. Live burns — small molten spots for laser trails and black-hole tidal scars (own ring buffer,
//     so a long laser sweep never evicts asteroid craters).
//  3. Live freezes — ice caps that spread from a point over a few seconds.
//  4. Global state — meltdown epicentre/heat/crack persistence, instability, shatter, atmosphere tint.
//  5. Scar map — an equirectangular canvas: R = char (every crater/burn is baked additively when it
//     lands), G = ice (baked once a freeze finishes spreading). Damage therefore never disappears
//     even after leaving the live lists. Drawing wraps across the u=0/1 seam and widens toward poles.
//
// "Quench": freezing hot ground instantly cools craters/burns inside the ice (thermal shock).
// Owns GPU resources: call dispose().

import * as THREE from "three";
import { dirToUv, type Vec3 } from "@/sandbox/geo";
import { HOT_SECONDS } from "@/sandbox/registry";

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
  uScarMap: { value: THREE.Texture };
  uCraterWorld: { value: THREE.Vector4[] };
}

export interface FieldBudget {
  craters: number;
  burns: number;
  freezes: number;
}

const vecs = (n: number) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0));

/** Uniforms with no damage — used by Guardian mode so the same shader works everywhere. */
let emptyScar: THREE.DataTexture | null = null;
export function emptyDamageUniforms(b: FieldBudget = { craters: 1, burns: 1, freezes: 1 }): DamageUniforms {
  if (!emptyScar) {
    emptyScar = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    emptyScar.needsUpdate = true;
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
    uFx: { value: new THREE.Vector4(1, 1, 0, 0) },
    uTime: { value: 0 },
    uScarMap: { value: emptyScar },
    uCraterWorld: { value: vecs(b.craters) },
  };
}

export class DamageField {
  readonly budget: FieldBudget;
  readonly uniforms: DamageUniforms;
  /** Approximate fraction of the surface covered by ice (0–1), for atmosphere tint. */
  iceCover = 0;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scarTexture: THREE.CanvasTexture;
  private nextCrater = 0;
  private nextBurn = 0;
  private nextFreeze = 0;
  private freezeBaked: boolean[];
  private dirty = false;
  private tmp = new THREE.Vector3();

  constructor(budget: FieldBudget, scarWidth = 1024) {
    this.budget = budget;
    this.freezeBaked = new Array(budget.freezes).fill(true);
    this.canvas = document.createElement("canvas");
    this.canvas.width = scarWidth;
    this.canvas.height = scarWidth / 2;
    this.ctx = this.canvas.getContext("2d")!;
    this.scarTexture = new THREE.CanvasTexture(this.canvas);
    this.scarTexture.colorSpace = THREE.NoColorSpace;
    this.uniforms = { ...emptyDamageUniforms(budget), uScarMap: { value: this.scarTexture } };
    this.clearCanvas();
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
  addCrater(dir: Vec3, radius: number, time: number, strength = 1, coolSeconds = 14) {
    const i = this.nextCrater;
    this.uniforms.uCraters.value[i].set(dir[0], dir[1], dir[2], radius);
    this.uniforms.uCraterInfo.value[i].set(time, coolSeconds, strength, 0);
    this.nextCrater = (i + 1) % this.budget.craters;
    this.uniforms.uCraterCount.value = Math.min(this.budget.craters, this.uniforms.uCraterCount.value + 1);
    this.bake(dir, radius * 1.9, "char", Math.min(1, 0.85 * strength));
  }

  /** Small molten spot (laser trail / tidal scar). Bounded ring buffer. */
  addBurn(dir: Vec3, radius: number, time: number, strength = 1, coolSeconds = 6) {
    const i = this.nextBurn;
    this.uniforms.uBurns.value[i].set(dir[0], dir[1], dir[2], radius);
    this.uniforms.uBurnInfo.value[i].set(time, coolSeconds, strength, 0);
    this.nextBurn = (i + 1) % this.budget.burns;
    this.uniforms.uBurnCount.value = Math.min(this.budget.burns, this.uniforms.uBurnCount.value + 1);
    this.bake(dir, radius * 1.5, "char", 0.35 * strength);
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
    return this.quench(dir, radius, time);
  }

  /** True if a planet-local direction lies inside live or recent ice. */
  isFrozen(dir: Vec3): boolean {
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

  /** Per frame: bake finished freezes, upload the scar map, compute world-space crater dirs for cloud holes. */
  update(surface: THREE.Object3D | null) {
    const t = this.uniforms.uTime.value;
    const n = this.uniforms.uFreezeCount.value;
    for (let i = 0; i < n; i++) {
      if (this.freezeBaked[i]) continue;
      const info = this.uniforms.uFreezeInfo.value[i];
      if (t - info.x >= info.y) this.bakeFreezeSlot(i);
    }
    if (this.dirty) {
      this.scarTexture.needsUpdate = true;
      this.dirty = false;
    }
    if (!surface) return;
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
    this.clearCanvas();
  }

  dispose() {
    this.scarTexture.dispose();
  }

  // ---------------- internals ----------------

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
    this.bake([f.x, f.y, f.z], f.w * 1.05, "ice", 0.95 * this.uniforms.uFreezeInfo.value[i].z);
    this.freezeBaked[i] = true;
  }

  private clearCanvas() {
    this.ctx.globalCompositeOperation = "source-over";
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.dirty = true;
  }

  private bake(dir: Vec3, outer: number, channel: "char" | "ice", alpha: number) {
    const [u, v] = dirToUv(dir);
    const W = this.canvas.width, H = this.canvas.height;
    const theta = (1 - v) * Math.PI; // 0 at north pole
    const cy = (theta / Math.PI) * H; // canvas row (texture flipY maps top row to v=1)
    const cx = u * W;
    const ry = (outer / Math.PI) * H;
    const rx = Math.min(W / 2, ((outer / (2 * Math.PI)) * W) / Math.max(Math.sin(theta), 0.08));
    const rgb = channel === "char" ? "255,0,0" : "0,255,0";
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "lighter"; // overlaps accumulate
    for (const ox of [-W, 0, W]) {
      if (cx + ox + rx < 0 || cx + ox - rx > W) continue; // wrapped copies so seam craters render on both sides
      ctx.save();
      ctx.translate(cx + ox, cy);
      ctx.scale(rx / ry, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      if (channel === "char") {
        g.addColorStop(0, `rgba(${rgb},${alpha})`);
        g.addColorStop(0.45, `rgba(${rgb},${alpha * 0.85})`);
      } else {
        g.addColorStop(0, `rgba(${rgb},${alpha})`);
        g.addColorStop(0.8, `rgba(${rgb},${alpha * 0.9})`);
      }
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, ry, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    this.dirty = true;
  }
}
