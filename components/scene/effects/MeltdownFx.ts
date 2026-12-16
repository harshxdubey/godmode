// Core meltdown: lava cracks spread from the epicentre across the whole planet, molten pools open,
// the surface and atmosphere heat up, then everything cools — but the cracks stay (persistence).
// The shader does the heavy lifting (uMelt / uMeltState); this module only animates a few numbers
// and emits embers. Damage: SustainTracker quanta of simulation time.

import * as THREE from "three";
import { SustainTracker } from "@/sandbox/actions";
import type { Vec3 } from "@/sandbox/geo";
import type { EffectsEngine } from "./EffectsEngine";
import { dirInCap, rand } from "./fxUtils";

export interface MeltdownStart {
  id: string;
  dir: Vec3;
  intensity: number;
  duration: number;
  onSustain: (seconds: number, dir: Vec3) => void;
}

export class MeltdownFx {
  active = false;
  private fx: EffectsEngine;
  private opts: MeltdownStart | null = null;
  private tracker = new SustainTracker(12);
  private t = 0;
  private gen = 0;
  private emberAcc = 0;
  private fissureClock = 0;
  /** Fissure "walkers": each step stamps permanent fractures next to the last one, so cracks connect. */
  private walkers: THREE.Vector3[] = [];
  private dir = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(fx: EffectsEngine) {
    this.fx = fx;
  }

  start(o: MeltdownStart): boolean {
    if (this.active || this.fx.destroyed) return false;
    this.opts = o;
    this.active = true;
    this.t = 0;
    this.gen = this.fx.generation;
    this.tracker = new SustainTracker(o.duration);
    this.dir.set(...o.dir).normalize();
    this.fissureClock = 0;
    this.walkers = [this.dir.clone(), this.dir.clone(), this.dir.clone()];
    this.fx.damage.uniforms.uMelt.value.set(this.dir.x, this.dir.y, this.dir.z, 0);
    this.fx.emit("meltdown_start");
    return true;
  }

  /** End now (destruction sequence takes over). */
  end() {
    if (!this.active || !this.opts) return;
    this.finish();
  }

  reset() {
    this.active = false;
    this.opts = null;
  }

  update(dt: number, surface: THREE.Object3D) {
    const fx = this.fx;
    const melt = fx.damage.uniforms.uMelt.value;
    const ms = fx.damage.uniforms.uMeltState.value;
    if (!this.active || !this.opts) {
      ms.x *= Math.exp(-dt / 3.5); // cooling after the meltdown
      if (ms.x < 0.002) ms.x = 0;
      return;
    }
    const o = this.opts;
    this.t += dt;
    melt.w = Math.min(Math.PI + 0.3, (this.t / (o.duration * 0.6)) * (Math.PI + 0.3));
    const target = 0.6 + 0.2 * o.intensity;
    ms.x += (target - ms.x) * Math.min(1, dt * 0.9);

    if (dt > 0) {
      const q = this.tracker.add(dt);
      if (q > 0 && this.gen === fx.generation) o.onSustain(q, [this.dir.x, this.dir.y, this.dir.z]);
      fx.addRumble(0.004 * ms.x);
      // permanent lava fissures: connected random walks that stay inside the spreading front
      this.fissureClock += dt;
      while (this.fissureClock >= 0.3) {
        this.fissureClock -= 0.3;
        for (const w of this.walkers) {
          w.add(this.tmp.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.16)).normalize();
          if (w.angleTo(this.dir) > melt.w) dirInCap(this.dir, Math.max(0.2, Math.min(melt.w, Math.PI)), w);
          fx.damage.addFractures([w.x, w.y, w.z], 0.2, 0.3 * (0.7 + 0.3 * o.intensity), 0.012);
        }
        if (this.walkers.length < 8 && melt.w > 1) this.walkers.push(dirInCap(this.dir, Math.min(melt.w, Math.PI), new THREE.Vector3()));
      }
      // embers rising from the molten area
      this.emberAcc += dt * 80 * fx.emissionScale * ms.x;
      while (this.emberAcc >= 1) {
        this.emberAcc -= 1;
        dirInCap(this.dir, Math.min(melt.w, Math.PI), this.tmp2);
        const p = fx.surfacePoint(this.tmp2, surface, this.tmp, 1.004);
        const n = this.tmp2.copy(p).normalize().multiplyScalar(rand(0.04, 0.16));
        fx.spawn(Math.random() < 0.7 ? 0 : 1, p, n, rand(0.6, 1.4), rand(0.03, 0.08));
      }
    }
    if (this.t >= o.duration) this.finish();
  }

  private finish() {
    const o = this.opts!;
    const fx = this.fx;
    const rest = this.tracker.flush();
    if (rest > 0 && this.gen === fx.generation) o.onSustain(rest, [this.dir.x, this.dir.y, this.dir.z]);
    const ms = fx.damage.uniforms.uMeltState.value;
    ms.y = Math.max(ms.y, 0.35 + 0.15 * o.intensity); // cracks remain after cooling
    this.active = false;
    this.opts = null;
    fx.emit("meltdown_end");
  }
}
