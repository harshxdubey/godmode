// Absolute freeze: the ice itself is drawn by the surface shader (DamageField freezes, spreading
// over a few seconds and then baked permanently). This module adds the frost-front sparkle, a cold
// flash, and steam where hot ground was quenched (thermal shock).

import * as THREE from "three";
import type { Vec3 } from "@/sandbox/geo";
import type { EffectsEngine } from "./EffectsEngine";
import { SHIELD_RADIUS } from "./fxUtils";
import { dirAround, rand } from "./fxUtils";

const SPREAD_SECONDS = 2.6;
const MAX_ACTIVE = 8;

interface Front {
  dir: THREE.Vector3;
  radius: number;
  age: number;
  acc: number;
}

export class IceFx {
  private fx: EffectsEngine;
  private fronts: Front[] = [];
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private normal = new THREE.Vector3();

  constructor(fx: EffectsEngine) {
    this.fx = fx;
  }

  /** Freeze around a planet-local dir. Returns how many hot spots were quenched (visual). */
  freeze(dir: Vec3, radius: number, surface: THREE.Object3D): number {
    const fx = this.fx;
    if (fx.destroyed) return 0;
    if (fx.damage.blocks("freeze")) {
      // the shield takes the cold: a frost flash at the shield line, no surface ice
      const at = fx.surfacePoint(new THREE.Vector3(...dir).normalize(), surface, this.tmp, SHIELD_RADIUS);
      fx.flash(at, 0.8, 0.5, "#cfeeff");
      fx.emit("shield_hit");
      return 0;
    }
    const quenched = fx.damage.addFreeze(dir, radius, fx.simTime, SPREAD_SECONDS, 1);
    // flash-freezing shatters the crust: a cracked, sunken ice field
    fx.damage.addFractures(dir, radius * 0.85, 0.5, 0.025);
    const center = new THREE.Vector3(...dir).normalize();
    if (this.fronts.length >= MAX_ACTIVE) this.fronts.shift();
    this.fronts.push({ dir: center, radius, age: 0, acc: 0 });
    const p = fx.surfacePoint(center, surface, this.tmp, 1.004);
    fx.flash(p, 0.7, 0.5, "#bfe6ff");
    this.normal.copy(p).normalize();
    for (let i = 0; i < Math.round(60 * fx.emissionScale); i++) {
      fx.hemisphere(this.normal, this.tmp2, 0.5).multiplyScalar(rand(0.1, 0.45));
      fx.spawn(5, p, this.tmp2, rand(0.5, 1.2), rand(0.02, 0.045));
    }
    if (quenched > 0) {
      fx.steamBurst(p, this.normal, 50 + 30 * Math.min(quenched, 4));
      fx.emit("steam");
    }
    fx.emit("freeze");
    return quenched;
  }

  reset() {
    this.fronts = [];
  }

  update(dt: number, surface: THREE.Object3D) {
    if (dt <= 0 || this.fronts.length === 0) return;
    const fx = this.fx;
    for (const f of this.fronts) {
      f.age += dt;
      const r = f.radius * THREE.MathUtils.smootherstep(f.age / SPREAD_SECONDS, 0, 1);
      f.acc += dt * 70 * fx.emissionScale;
      while (f.acc >= 1) {
        f.acc -= 1;
        dirAround(f.dir, r, Math.random() * Math.PI * 2, this.tmp2);
        const p = fx.surfacePoint(this.tmp2, surface, this.tmp, 1.004);
        const v = this.tmp2.copy(p).normalize().multiplyScalar(rand(0.02, 0.08));
        fx.spawn(5, p, v, rand(0.4, 0.9), rand(0.015, 0.035));
      }
    }
    this.fronts = this.fronts.filter((f) => f.age < SPREAD_SECONDS);
  }
}
