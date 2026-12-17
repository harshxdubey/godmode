// Black hole: dark event horizon, rotating glowing accretion disk, a camera-facing photon ring that
// imitates the lensed far side of the disk (an approximation — there is no true screen-space
// lensing pass), swirling infalling matter, material stripped from the planet, and attraction of
// nearby particles/debris. One at a time, bounded lifetime, full cleanup on reset.
// Damage: SustainTracker quanta of simulation time, reported at the planet point under the hole.

import * as THREE from "three";
import { SustainTracker } from "@/sandbox/actions";
import type { Vec3 } from "@/sandbox/geo";
import type { EffectsEngine } from "./EffectsEngine";
import { dirInCap, rand } from "./fxUtils";

const ringVertex = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const diskFragment = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vP;
  void main() {
    float r = length(vP);
    float a = atan(vP.y, vP.x);
    float t = clamp((r - 1.3) / (3.8 - 1.3), 0.0, 1.0);
    float swirl = a * 2.0 - uTime * (3.2 / r);
    // turbulent streaks rather than concentric rings
    float s1 = sin(swirl * 3.0 + sin(r * 3.1 + a * 5.0) * 1.7);
    float s2 = sin(swirl * 7.0 - r * 4.3 + sin(a * 3.0 - uTime) * 2.0);
    float bands = 0.6 + 0.25 * s1 * s2 + 0.15 * sin(a * 11.0 + r * 2.0 - uTime * 2.0);
    vec3 col = mix(vec3(0.95, 0.28, 0.06), vec3(1.0, 0.9, 0.7), pow(1.0 - t, 2.2));
    float doppler = 0.55 + 0.6 * (0.5 + 0.5 * sin(a));
    float alpha = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.6) * bands * uOpacity * 0.85;
    gl_FragColor = vec4(col * doppler * 1.6, alpha);
  }
`;
const lensFragment = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vP;
  void main() {
    float r = length(vP);
    float a = atan(vP.y, vP.x);
    float photon = exp(-pow((r - 1.06) / 0.03, 2.0));
    float arc = exp(-pow((r - 1.45) / 0.22, 2.0)) * (0.25 + 0.75 * smoothstep(-0.2, 0.9, sin(a)));
    float shimmer = 0.85 + 0.15 * sin(a * 6.0 - uTime * 4.0);
    vec3 col = vec3(1.0, 0.72, 0.45) * photon * 0.75 + vec3(0.9, 0.42, 0.14) * arc * shimmer * 0.7;
    float alpha = clamp(photon + arc * 0.7, 0.0, 1.0) * uOpacity;
    gl_FragColor = vec4(col, alpha);
  }
`;

export interface BlackHoleStart {
  id: string;
  dir: Vec3;
  intensity: number;
  duration: number;
  onSustain: (seconds: number, dir: Vec3) => void;
}

const GROW = 0.8;
const COLLAPSE = 0.6;

export class BlackHoleFx {
  active = false;
  private fx: EffectsEngine;
  private root = new THREE.Group();
  private horizon: THREE.Mesh;
  private disk: THREE.Mesh;
  private lens: THREE.Mesh;
  private diskMat: THREE.ShaderMaterial;
  private lensMat: THREE.ShaderMaterial;
  private opts: BlackHoleStart | null = null;
  private tracker = new SustainTracker(10);
  private t = 0;
  private placed = false;
  private gen = 0;
  private burnClock = 0;
  private emitAcc = 0;
  private stripAcc = 0;
  private pos = new THREE.Vector3();
  private sub = new THREE.Vector3(); // planet-local dir under the hole
  private u = new THREE.Vector3();
  private w = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(fx: EffectsEngine) {
    this.fx = fx;
    this.horizon = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: "#000000" }));
    this.horizon.renderOrder = 4;
    const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false } as const;
    this.diskMat = new THREE.ShaderMaterial({ vertexShader: ringVertex, fragmentShader: diskFragment, uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } }, ...common });
    this.lensMat = new THREE.ShaderMaterial({ vertexShader: ringVertex, fragmentShader: lensFragment, uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } }, ...common });
    this.disk = new THREE.Mesh(new THREE.RingGeometry(1.3, 3.8, 128, 3), this.diskMat);
    this.lens = new THREE.Mesh(new THREE.RingGeometry(0.98, 2.0, 96, 2), this.lensMat);
    this.disk.renderOrder = 5;
    this.lens.renderOrder = 5;
    this.root.add(this.horizon, this.disk, this.lens);
    this.root.visible = false;
    fx.group.add(this.root);
  }

  start(o: BlackHoleStart): boolean {
    if (this.active || this.fx.destroyed) return false;
    this.opts = o;
    this.active = true;
    this.placed = false;
    this.t = 0;
    this.gen = this.fx.generation;
    this.tracker = new SustainTracker(o.duration);
    this.sub.set(...o.dir).normalize();
    this.fx.emit("blackhole_start");
    return true;
  }

  /** End early (destruction sequence): collapse now. */
  collapse() {
    if (this.active && this.opts) this.t = Math.max(this.t, this.opts.duration);
  }

  reset() {
    this.active = false;
    this.opts = null;
    this.root.visible = false;
    this.fx.attractor.strength = 0;
  }

  dispose() {
    this.horizon.geometry.dispose();
    (this.horizon.material as THREE.Material).dispose();
    this.disk.geometry.dispose();
    this.lens.geometry.dispose();
    this.diskMat.dispose();
    this.lensMat.dispose();
  }

  update(dt: number, surface: THREE.Object3D, camera: THREE.Camera) {
    if (!this.active || !this.opts) return;
    const o = this.opts;
    const fx = this.fx;
    if (!this.placed) {
      // hover above the tapped point, fixed in space: the planet rotates beneath it
      fx.surfacePoint(this.sub, surface, this.pos, 2.05);
      this.root.position.copy(this.pos);
      const camUp = this.tmp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      const toCam = this.tmp2.copy(camera.position);
      fx.group.worldToLocal(toCam).sub(this.pos).normalize();
      const n = camUp.multiplyScalar(0.85).addScaledVector(toCam, 0.35).normalize();
      this.disk.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      this.u.set(1, 0, 0).applyQuaternion(this.disk.quaternion);
      this.w.set(0, 1, 0).applyQuaternion(this.disk.quaternion);
      this.root.visible = true;
      this.placed = true;
    }
    this.t += dt;
    const end = o.duration + COLLAPSE;
    const grow = Math.min(1, this.t / GROW);
    const fade = this.t > o.duration ? Math.max(0, 1 - (this.t - o.duration) / COLLAPSE) : 1;
    const k = grow * fade;
    const scale = 0.075 * (0.8 + 0.2 * o.intensity) * (0.2 + 0.8 * k);
    this.root.scale.setScalar(scale);
    this.lens.quaternion.copy(camera.quaternion);
    this.disk.rotateOnAxis(new THREE.Vector3(0, 0, 1), -dt * 0.9);
    const time = fx.simTime;
    this.diskMat.uniforms.uTime.value = time;
    this.lensMat.uniforms.uTime.value = time;
    this.diskMat.uniforms.uOpacity.value = k;
    this.lensMat.uniforms.uOpacity.value = k;

    fx.attractor.pos.copy(this.pos);
    fx.attractor.strength = 0.4 * (0.7 + 0.3 * o.intensity) * k;
    fx.attractor.killRadius = scale * 1.35; // swallowed before piling up over the horizon

    // planet point beneath the hole (changes as the planet rotates)
    fx.localDir(this.tmp.copy(this.pos).normalize(), surface, this.sub);
    const subDir: Vec3 = [this.sub.x, this.sub.y, this.sub.z];

    if (dt > 0 && this.t <= o.duration) {
      const q = this.tracker.add(dt);
      if (q > 0 && this.gen === fx.generation) o.onSustain(q, subDir);
      fx.addRumble(0.006 * k);
      // tidal scars under the hole
      this.burnClock += dt;
      if (this.burnClock > 0.4 && fx.damage.blocks("black_hole")) this.burnClock = 0; // the shield takes the pull
      if (this.burnClock > 0.4) {
        // tidal erosion of the facing side: permanent, cumulative; deep enough → crust torn away
        fx.damage.addErosion(
          [subDir[0] + rand(-0.06, 0.06), subDir[1] + rand(-0.06, 0.06), subDir[2] + rand(-0.06, 0.06)],
          0.28,
          // a full-length black hole scoops a basin down through the mantle to the core
          0.06 * (0.7 + 0.3 * o.intensity) * this.burnClock,
        );
        this.burnClock = 0;
        fx.damage.addBurn(subDir, 0.05, fx.simTime, 0.7, 10);
      }
    }

    if (dt > 0) {
      // swirling accretion matter on the disk plane
      this.emitAcc += dt * 160 * fx.emissionScale * k;
      while (this.emitAcc >= 1) {
        this.emitAcc -= 1;
        const ang = Math.random() * Math.PI * 2;
        const rr = scale * rand(1.8, 3.6);
        const p = this.tmp.copy(this.pos).addScaledVector(this.u, Math.cos(ang) * rr).addScaledVector(this.w, Math.sin(ang) * rr);
        const speed = Math.sqrt(fx.attractor.strength / rr) * 0.9;
        const v = this.tmp2.copy(this.u).multiplyScalar(-Math.sin(ang) * speed).addScaledVector(this.w, Math.cos(ang) * speed);
        fx.spawn(3, p, v, rand(1.2, 2.6), rand(0.012, 0.028));
      }
      // material torn from the planet toward the hole
      this.stripAcc += dt * 55 * fx.emissionScale * k;
      while (this.stripAcc >= 1) {
        this.stripAcc -= 1;
        dirInCap(this.sub, 0.16, this.tmp2);
        const p = fx.surfacePoint(this.tmp2, surface, this.tmp, 1.01);
        const v = this.tmp2.copy(this.pos).sub(p).normalize().multiplyScalar(rand(0.08, 0.2));
        fx.spawn(3, p, v, rand(1.5, 3), rand(0.015, 0.035));
      }
    }

    if (this.t >= end) {
      fx.flash(this.pos, 0.6, 0.4, "#ffd9a8");
      const rest = this.tracker.flush();
      if (rest > 0 && this.gen === fx.generation) o.onSustain(rest, subDir);
      this.reset();
      fx.emit("blackhole_end");
    }
  }
}
