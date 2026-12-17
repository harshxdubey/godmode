// Continuous laser: a bright emissive beam with a white-hot core, contact sparks, surface heating
// and a persistent molten trail (bounded burn spots attached to the planet).
// Damage is reported in fixed quanta of SIMULATION time via SustainTracker — never per frame —
// and only while the beam is actually on the planet. Bounded by the registry's max hold duration.

import * as THREE from "three";
import { SustainTracker } from "@/sandbox/actions";
import type { Vec3 } from "@/sandbox/geo";
import { SANDBOX_POWERS } from "@/sandbox/registry";
import { SHIELD_RADIUS } from "./fxUtils";
import type { EffectsEngine } from "./EffectsEngine";
import { rand } from "./fxUtils";

const beamVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const beamFragment = /* glsl */ `
  uniform float uTime;
  uniform float uPower;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float x = vUv.x - 0.5;
    float core = exp(-x * x / 0.0028);
    float glow = exp(-x * x / 0.032);
    float ripple = 0.85 + 0.15 * sin(vUv.y * 90.0 - uTime * 40.0);
    float flick = 0.9 + 0.1 * sin(uTime * 63.0);
    float fadeEnds = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.92, 1.0 - vUv.y + 0.92);
    vec3 col = uColor * glow * ripple * 1.4 + vec3(1.0, 0.96, 0.98) * core * 2.2;
    float a = clamp((glow * 0.9 + core) * flick * uPower * fadeEnds, 0.0, 1.0);
    gl_FragColor = vec4(col * a, a);
  }
`;

export interface LaserStart {
  id: string;
  dir: Vec3;
  intensity: number;
  /** Max simulation seconds for this hold (registry max for touch; the command's duration for AI). */
  maxSeconds: number;
  onSustain: (seconds: number, dir: Vec3) => void;
  onEnd?: (reason: "release" | "overheat" | "cancel") => void;
}

export class LaserFx {
  active = false;
  id = "";
  private fx: EffectsEngine;
  private beam: THREE.Mesh;
  private beamMat: THREE.ShaderMaterial;
  private contact: THREE.Sprite;
  private aim = new THREE.Vector3();
  private onPlanet = false;
  private cur = new THREE.Vector3();
  private lastBurn = new THREE.Vector3();
  private burnClock = 0;
  private sparkAcc = 0;
  private tracker = new SustainTracker(8);
  private opts: LaserStart | null = null;
  private gen = 0;
  private power = 0;
  // scratch
  private target = new THREE.Vector3();
  private src = new THREE.Vector3();
  private cam = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private xAxis = new THREE.Vector3();
  private zAxis = new THREE.Vector3();
  private basis = new THREE.Matrix4();
  private tmp = new THREE.Vector3();
  private normal = new THREE.Vector3();

  constructor(fx: EffectsEngine) {
    this.fx = fx;
    this.beamMat = new THREE.ShaderMaterial({
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uColor: { value: new THREE.Color("#ff2d6a") } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.beamMat);
    this.beam.visible = false;
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 6;
    this.contact = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: fx.glowTex, color: "#ffd0e0", blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }),
    );
    this.contact.visible = false;
    this.contact.renderOrder = 7;
    fx.group.add(this.beam, this.contact);
  }

  get elapsed() {
    return this.tracker.elapsed;
  }

  start(o: LaserStart): boolean {
    if (this.fx.destroyed) return false;
    if (this.active) this.stop("cancel");
    this.opts = o;
    this.id = o.id;
    this.active = true;
    this.gen = this.fx.generation;
    this.tracker = new SustainTracker(Math.min(o.maxSeconds, SANDBOX_POWERS.laser.duration!.max));
    this.aim.set(...o.dir).normalize();
    this.cur.copy(this.aim);
    this.lastBurn.set(0, 0, 0);
    this.onPlanet = true;
    this.burnClock = 0;
    this.power = 0;
    this.fx.emit("laser_start");
    return true;
  }

  /** New aim point (planet-local) or null when the pointer is off the planet (beam idles). */
  aimAt(dir: Vec3 | null) {
    if (!this.active) return;
    if (!dir) {
      this.onPlanet = false;
      return;
    }
    this.aim.set(...dir).normalize();
    if (!this.onPlanet) this.cur.copy(this.aim); // re-entering: jump, don't sweep across the globe
    this.onPlanet = true;
  }

  stop(reason: "release" | "overheat" | "cancel" = "release") {
    if (!this.active) return;
    const o = this.opts;
    const rest = this.tracker.flush();
    if (o && rest > 0 && this.gen === this.fx.generation) o.onSustain(rest, [this.cur.x, this.cur.y, this.cur.z]);
    this.active = false;
    this.opts = null;
    this.beam.visible = this.contact.visible = false;
    this.fx.emit(reason === "overheat" ? "laser_overheat" : "laser_stop");
    o?.onEnd?.(reason);
  }

  reset() {
    this.active = false;
    this.opts = null;
    this.beam.visible = this.contact.visible = false;
  }

  dispose() {
    this.beam.geometry.dispose();
    this.beamMat.dispose();
    (this.contact.material as THREE.Material).dispose();
  }

  update(dt: number, realDt: number, surface: THREE.Object3D, camera: THREE.Camera) {
    if (!this.active || !this.opts) return;
    const o = this.opts;
    const fx = this.fx;
    // smooth, frame-rate independent sweep toward the pointer
    this.cur.lerp(this.aim, 1 - Math.exp(-Math.min(realDt, 0.1) * 22)).normalize();
    this.power += ((this.onPlanet ? 1 : 0) - this.power) * Math.min(1, realDt * 14);

    if (!this.onPlanet) {
      this.beam.visible = this.contact.visible = this.power > 0.02;
    }

    // ---- damage: simulation time only, only while on the planet ----
    if (this.onPlanet && dt > 0) {
      const q = this.tracker.add(dt);
      if (q > 0 && this.gen === fx.generation) o.onSustain(q, [this.cur.x, this.cur.y, this.cur.z]);
      if (this.tracker.finished) {
        this.stop("overheat");
        return;
      }
    }

    // ---- beam geometry: from an orbital point off the upper-right of the view down to the contact ----
    // (a Conquest shield stops the beam at the shield line: no surface damage underneath)
    const shielded = fx.damage.blocks("laser");
    fx.surfacePoint(this.cur, surface, this.target, shielded ? SHIELD_RADIUS : 1.002);
    this.cam.copy(camera.position);
    fx.group.worldToLocal(this.cam);
    const right = this.tmp.set(1, 0, 0).applyQuaternion(camera.quaternion);
    this.src.set(0, 1, 0).applyQuaternion(camera.quaternion); // camera up
    const toCam = this.axis.copy(this.cam).sub(this.target).normalize();
    this.src.multiplyScalar(1.5).addScaledVector(right, 1.0).addScaledVector(toCam, 0.7).normalize().multiplyScalar(6).add(this.target);
    this.axis.copy(this.target).sub(this.src);
    const len = this.axis.length();
    this.axis.divideScalar(len);
    const mid = this.tmp.copy(this.src).add(this.target).multiplyScalar(0.5);
    this.xAxis.copy(this.cam).sub(mid).normalize().cross(this.axis).normalize();
    this.zAxis.crossVectors(this.xAxis, this.axis);
    this.basis.makeBasis(this.xAxis, this.axis, this.zAxis);
    this.beam.quaternion.setFromRotationMatrix(this.basis);
    this.beam.position.copy(mid);
    const width = 0.05 * (0.7 + 0.3 * o.intensity);
    this.beam.scale.set(width, len, 1);
    this.beamMat.uniforms.uTime.value = fx.simTime + performance.now() * 0.0003;
    this.beamMat.uniforms.uPower.value = this.power;
    this.beam.visible = this.power > 0.02;

    this.contact.position.copy(this.target);
    const pulse = 0.9 + 0.15 * Math.sin(performance.now() * 0.05);
    this.contact.scale.setScalar(0.2 * (0.7 + 0.3 * o.intensity) * pulse * this.power);
    this.contact.visible = this.onPlanet;
    if (!this.onPlanet || dt <= 0) return;

    // ---- contact: sparks, heat, light shake ----
    this.normal.copy(this.target).normalize();
    this.sparkAcc += dt * 150 * fx.emissionScale * (0.7 + 0.3 * o.intensity);
    while (this.sparkAcc >= 1) {
      this.sparkAcc -= 1;
      fx.hemisphere(this.normal, this.tmp, 0.9).multiplyScalar(rand(0.4, 1.3));
      fx.spawn(1, this.target, this.tmp, rand(0.25, 0.7), rand(0.012, 0.026));
      if (Math.random() < 0.35) {
        fx.hemisphere(this.normal, this.tmp, 1.2).multiplyScalar(rand(0.05, 0.18));
        fx.spawn(0, this.target, this.tmp, rand(0.3, 0.7), rand(0.04, 0.08));
      }
    }
    fx.addRumble(0.004);
    if (shielded) return;

    // ---- persistent molten trail: bounded spacing and rate ----
    const radius = SANDBOX_POWERS.laser.craterRadius * (0.7 + 0.3 * o.intensity);
    this.burnClock += dt;
    const moved = this.lastBurn.lengthSq() === 0 ? Infinity : this.cur.angleTo(this.lastBurn);
    if (this.burnClock >= 0.03 && (moved > radius * 0.55 || this.burnClock > 0.2)) {
      const cur: Vec3 = [this.cur.x, this.cur.y, this.cur.z];
      fx.damage.addBurn(cur, radius, fx.simTime, 1, 7); // temporary molten glow
      // permanent trench: interpolated along the arc since the last sample (no gaps on fast drags);
      // depth comes from simulation time spent firing, so it is frame-rate independent
      const from: Vec3 = this.lastBurn.lengthSq() === 0 ? cur : [this.lastBurn.x, this.lastBurn.y, this.lastBurn.z];
      const jump = this.lastBurn.lengthSq() === 0 ? 0 : this.cur.angleTo(this.lastBurn);
      // a beam held on one spot keeps drilling: ~0.04 R per second at intensity 2 → mantle in ~2 s, core in ~5 s
      fx.damage.addTrench(jump > 0.6 ? cur : from, cur, radius * 0.8, 0.055 * (0.7 + 0.3 * o.intensity) * this.burnClock);
      // held on one spot: the walls slump and the shaft widens into a funnel-shaped pit
      if (jump < radius * 0.5) fx.damage.addErosion(cur, radius * 2.6, 0.02 * (0.7 + 0.3 * o.intensity) * this.burnClock);
      this.lastBurn.copy(this.cur);
      this.burnClock = 0;
    }
  }
}
