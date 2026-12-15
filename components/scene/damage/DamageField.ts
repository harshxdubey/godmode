// Persistent planet damage, attached to the planet surface (planet-local coordinates).
//
// Two layers, both seam-safe:
//  1. "Live" craters: the newest N craters as shader uniforms (local direction + radius + birth time).
//     The shader measures angular distance in 3D, so there are no UV seams; it renders the bowl,
//     rim, ejecta, molten core that cools over time, surface flash and an expanding shockwave.
//  2. "Scar map": every crater is also baked into an equirectangular canvas texture (char amount
//     in the red channel, additive so overlaps accumulate). When a crater leaves the live list
//     it stays visible as a cooled scar — damage never disappears. Drawing wraps across the
//     u=0/1 seam and widens horizontally toward the poles.
//
// Owns GPU resources: call dispose().

import * as THREE from "three";
import { dirToUv, type Vec3 } from "@/sandbox/geo";

export interface DamageUniforms {
  [uniform: string]: THREE.IUniform;
  uCraters: { value: THREE.Vector4[] };
  uCraterInfo: { value: THREE.Vector4[] };
  uCraterCount: { value: number };
  uTime: { value: number };
  uScarMap: { value: THREE.Texture };
  uCraterWorld: { value: THREE.Vector4[] };
}

/** Uniforms with no damage — used by Guardian mode so the same shader works everywhere. */
let emptyScar: THREE.DataTexture | null = null;
export function emptyDamageUniforms(max: number): DamageUniforms {
  if (!emptyScar) {
    emptyScar = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    emptyScar.needsUpdate = true;
  }
  return {
    uCraters: { value: Array.from({ length: max }, () => new THREE.Vector4()) },
    uCraterInfo: { value: Array.from({ length: max }, () => new THREE.Vector4()) },
    uCraterCount: { value: 0 },
    uTime: { value: 0 },
    uScarMap: { value: emptyScar },
    uCraterWorld: { value: Array.from({ length: max }, () => new THREE.Vector4()) },
  };
}

export class DamageField {
  readonly max: number;
  readonly uniforms: DamageUniforms;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scarTexture: THREE.CanvasTexture;
  private next = 0;
  private dirty = false;
  private tmp = new THREE.Vector3();

  constructor(max: number, scarWidth = 1024) {
    this.max = max;
    this.canvas = document.createElement("canvas");
    this.canvas.width = scarWidth;
    this.canvas.height = scarWidth / 2;
    this.ctx = this.canvas.getContext("2d")!;
    this.scarTexture = new THREE.CanvasTexture(this.canvas);
    this.scarTexture.colorSpace = THREE.NoColorSpace;
    this.uniforms = { ...emptyDamageUniforms(max), uScarMap: { value: this.scarTexture } };
    this.clearCanvas();
  }

  get count() {
    return this.uniforms.uCraterCount.value;
  }

  /** Add a crater at a planet-local unit direction. coolSeconds: molten → dark time constant. */
  addCrater(dir: Vec3, radius: number, time: number, strength = 1, coolSeconds = 14) {
    const i = this.next;
    this.uniforms.uCraters.value[i].set(dir[0], dir[1], dir[2], radius);
    this.uniforms.uCraterInfo.value[i].set(time, coolSeconds, strength, 0);
    this.next = (this.next + 1) % this.max;
    this.uniforms.uCraterCount.value = Math.min(this.max, this.uniforms.uCraterCount.value + 1);
    this.bakeScar(dir, radius, strength);
  }

  setTime(t: number) {
    this.uniforms.uTime.value = t;
  }

  /** Per frame: upload baked scars (once) and compute world-space crater dirs for cloud holes. */
  update(surface: THREE.Object3D | null) {
    if (this.dirty) {
      this.scarTexture.needsUpdate = true;
      this.dirty = false;
    }
    if (!surface) return;
    const n = this.uniforms.uCraterCount.value;
    for (let i = 0; i < n; i++) {
      const c = this.uniforms.uCraters.value[i];
      this.tmp.set(c.x, c.y, c.z).transformDirection(surface.matrixWorld);
      this.uniforms.uCraterWorld.value[i].set(this.tmp.x, this.tmp.y, this.tmp.z, c.w);
    }
  }

  reset() {
    this.uniforms.uCraterCount.value = 0;
    this.next = 0;
    this.clearCanvas();
  }

  dispose() {
    this.scarTexture.dispose();
  }

  private clearCanvas() {
    this.ctx.globalCompositeOperation = "source-over";
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.dirty = true;
  }

  private bakeScar(dir: Vec3, radius: number, strength: number) {
    const [u, v] = dirToUv(dir);
    const W = this.canvas.width, H = this.canvas.height;
    const theta = (1 - v) * Math.PI; // 0 at north pole
    const cy = theta / Math.PI * H; // canvas row (texture flipY maps top row to v=1)
    const cx = u * W;
    const outer = radius * 1.9; // scar includes darkened ejecta
    const ry = (outer / Math.PI) * H;
    const rx = Math.min(W / 2, ((outer / (2 * Math.PI)) * W) / Math.max(Math.sin(theta), 0.08));
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "lighter"; // overlaps accumulate
    for (const ox of [-W, 0, W]) {
      // draw wrapped copies so craters on the seam render on both sides
      if (cx + ox + rx < 0 || cx + ox - rx > W) continue;
      ctx.save();
      ctx.translate(cx + ox, cy);
      ctx.scale(rx / ry, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      const a = Math.min(1, 0.85 * strength);
      g.addColorStop(0, `rgba(255,0,0,${a})`);
      g.addColorStop(0.45, `rgba(200,0,0,${a * 0.85})`);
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
