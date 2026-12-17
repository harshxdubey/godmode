// Imperative, pooled visual-effects engine for the Destruction Sandbox.
// - No React state is touched per frame; React only hears about landed impacts and fixed quanta of
//   sustained damage (callbacks), never per-frame values.
// - All pools are fixed-size (bounded GPU/CPU cost); oldest items are recycled.
// - Coordinates: everything lives in `group`, a child of the shaking scene root whose origin is
//   the planet centre. Targets are planet-local directions, re-projected every frame so effects
//   track the rotating planet and land exactly on the chosen spot.
// - Reusable systems used by every power: particles (fire, sparks, trails, accretion, steam, frost),
//   instanced debris, flashes, camera shake, a timed scheduler and an optional gravitational attractor.
// - Power-specific visuals live in LaserFx / BlackHoleFx / MeltdownFx / IceFx / DestructionFx.

import { INTERCEPT_RADIUS, SHIELD_RADIUS } from "./fxUtils";
import * as THREE from "three";
import type { Vec3 } from "@/sandbox/geo";
import { EventScheduler } from "@/sandbox/scheduler";
import type { DamageField } from "../damage/DamageField";
import { BlackHoleFx } from "./BlackHoleFx";
import { DestructionFx } from "./DestructionFx";
import { IceFx } from "./IceFx";
import { LaserFx } from "./LaserFx";
import { MeltdownFx } from "./MeltdownFx";
import { radialTexture, rand } from "./fxUtils";

export interface EngineBudget {
  particles: number;
  debris: number;
  asteroids: number;
  flashes: number;
}

export const ENGINE_BUDGETS: Record<"low" | "high", EngineBudget> = {
  low: { particles: 900, debris: 64, asteroids: 20, flashes: 8 },
  high: { particles: 2600, debris: 160, asteroids: 32, flashes: 12 },
};

export interface ImpactEvent {
  id: string;
  dir: Vec3;
  /** Conquest defences: where the rock ended (surface = normal impact) and the damage multiplier. */
  outcome: "surface" | "shield" | "intercept" | "deflect";
  scale: number;
}

/** Conquest defences decide what happens to an incoming rock (null in Free Destruction = always the surface). */
export type ImpactGate = (power: "asteroid" | "meteor_shower", dir: Vec3, id: string) => { outcome: ImpactEvent["outcome"]; scale: number };

export { INTERCEPT_RADIUS, SHIELD_RADIUS } from "./fxUtils";

/** Sound / UI cues emitted by the engine (the audio layer listens; nothing here plays sound). */
export type FxEvent =
  | "launch"
  | "impact"
  | "impact_small"
  | "steam"
  | "laser_start"
  | "laser_stop"
  | "laser_overheat"
  | "freeze"
  | "blackhole_start"
  | "blackhole_end"
  | "meltdown_start"
  | "meltdown_end"
  | "destruction_start"
  | "destruction_climax"
  | "shield_hit"
  | "intercept";

/** Particle kinds: 0 fire, 1 spark, 2 trail ember, 3 accretion, 4 steam, 5 frost. */
export type Kind = 0 | 1 | 2 | 3 | 4 | 5;

interface Asteroid {
  mesh: THREE.Mesh;
  glow: THREE.Sprite;
  line: THREE.Line;
  active: boolean;
  id: string;
  dir: THREE.Vector3; // planet-local
  radius: number;
  size: number;
  start: THREE.Vector3; // engine-group space
  t: number;
  duration: number;
  spin: THREE.Vector3;
  small: boolean;
  onImpact: (e: ImpactEvent) => void;
  /** Gate decision, taken once as the rock reaches the defence line (null = not yet). */
  gated: { outcome: ImpactEvent["outcome"]; scale: number } | null;
}

interface Flash {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  maxScale: number;
  active: boolean;
}

interface PendingMeteor {
  gen: number;
  launch: () => boolean;
  tries: number;
}

function rockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 5.1) * Math.cos(v.y * 4.3) * Math.sin(v.z * 3.7);
    v.multiplyScalar(0.82 + 0.22 * n + 0.06 * Math.sin(v.x * 13 + v.z * 9));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

const particleVertex = /* glsl */ `
  attribute vec4 aColor;
  attribute float aSize;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(-mv.z, 0.01);
    gl_Position = projectionMatrix * mv;
  }
`;
const particleFragment = /* glsl */ `
  varying vec4 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vColor.rgb, vColor.a * a * a);
  }
`;

export class EffectsEngine {
  readonly group = new THREE.Group();
  readonly shakeOffset = new THREE.Vector3();
  readonly damage: DamageField;
  /** Last planet surface seen by update() (destruction fragments are placed on it). */
  surface: THREE.Object3D | null = null;
  simTime = 0;
  /** Automatic effect reduction when frames get slow (1 = full). */
  emissionScale = 1;
  avgFrameMs = 16.7;
  /** Player settings: 0–1. */
  shakeScale = 1;
  flashScale = 1;
  /** Current integrity (0–100), set by the app when it changes; drives instability visuals. */
  integrity = 100;
  /** Cue listener (audio). */
  onFx: ((e: FxEvent) => void) | null = null;

  readonly laser: LaserFx;
  readonly blackHole: BlackHoleFx;
  readonly meltdown: MeltdownFx;
  readonly ice: IceFx;
  readonly destruction: DestructionFx;

  /** Bumped on reset: callbacks from older effects are dropped. */
  generation = 0;
  private budget: EngineBudget;
  private shake = 0;
  private rumble = 0;
  private scheduler = new EventScheduler<PendingMeteor>();
  /** Optional attractor (black hole) in group space. strength 0 = off. */
  readonly attractor = { pos: new THREE.Vector3(), strength: 0, killRadius: 0 };

  // particles (struct-of-arrays)
  private pPos: Float32Array;
  private pVel: Float32Array;
  private pCol: Float32Array;
  private pSize: Float32Array;
  private pLife: Float32Array;
  private pMax: Float32Array;
  private pKind: Uint8Array;
  private pSize0: Float32Array;
  private pNext = 0;
  private particleGeo: THREE.BufferGeometry;
  private particleMat: THREE.ShaderMaterial;
  private points: THREE.Points;

  // debris
  private debris: THREE.InstancedMesh;
  private dPos: Float32Array;
  private dVel: Float32Array;
  private dRot: Float32Array;
  private dRotV: Float32Array;
  private dScale: Float32Array;
  private dLife: Float32Array;
  private dGrav: Float32Array;
  private dNext = 0;

  private asteroids: Asteroid[] = [];
  private flashes: Flash[] = [];
  private rockGeo: THREE.BufferGeometry;
  private rockMat: THREE.MeshStandardMaterial;
  readonly glowTex: THREE.CanvasTexture;
  private flashTex: THREE.CanvasTexture;
  private lineMat: THREE.LineBasicMaterial;

  // scratch
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private tmpV = new THREE.Vector3();

  /** Conquest defences (null in Free Destruction). */
  gate: ImpactGate | null = null;

  constructor(damage: DamageField, budget: EngineBudget) {
    this.damage = damage;
    this.budget = budget;
    const N = budget.particles;
    this.pPos = new Float32Array(N * 3);
    this.pVel = new Float32Array(N * 3);
    this.pCol = new Float32Array(N * 4);
    this.pSize = new Float32Array(N);
    this.pLife = new Float32Array(N);
    this.pMax = new Float32Array(N);
    this.pKind = new Uint8Array(N);
    this.pSize0 = new Float32Array(N);
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.particleGeo.setAttribute("aColor", new THREE.BufferAttribute(this.pCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.particleGeo.setAttribute("aSize", new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.particleGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    this.particleMat = new THREE.ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(this.particleGeo, this.particleMat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.group.add(this.points);

    // debris (instanced rocks)
    const D = budget.debris;
    this.rockGeo = rockGeometry();
    this.rockMat = new THREE.MeshStandardMaterial({ color: "#4b3b30", roughness: 1, emissive: "#ff4a12", emissiveIntensity: 0.55 });
    this.debris = new THREE.InstancedMesh(this.rockGeo, this.rockMat, D);
    this.debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debris.frustumCulled = false;
    this.dPos = new Float32Array(D * 3);
    this.dVel = new Float32Array(D * 3);
    this.dRot = new Float32Array(D * 3);
    this.dRotV = new Float32Array(D * 3);
    this.dScale = new Float32Array(D);
    this.dLife = new Float32Array(D);
    this.dGrav = new Float32Array(D);
    this.m4.makeScale(0, 0, 0);
    for (let i = 0; i < D; i++) this.debris.setMatrixAt(i, this.m4);
    this.group.add(this.debris);

    // asteroids
    this.glowTex = radialTexture([[0, "rgba(255,240,200,1)"], [0.25, "rgba(255,150,60,0.8)"], [1, "rgba(255,60,0,0)"]]);
    this.flashTex = radialTexture([[0, "rgba(255,255,255,1)"], [0.2, "rgba(255,240,215,0.9)"], [0.5, "rgba(255,170,90,0.35)"], [1, "rgba(255,90,20,0)"]]);
    this.lineMat = new THREE.LineBasicMaterial({ color: "#ffb070", transparent: true, opacity: 0.35, depthWrite: false });
    for (let i = 0; i < budget.asteroids; i++) {
      const mesh = new THREE.Mesh(this.rockGeo, new THREE.MeshStandardMaterial({ color: "#5a4a3e", roughness: 1, emissive: "#ff5a1a", emissiveIntensity: 0.35 }));
      mesh.visible = false;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      glow.visible = false;
      const lineGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(lineGeo, this.lineMat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(mesh, glow, line);
      this.asteroids.push({
        mesh, glow, line, active: false, id: "", dir: new THREE.Vector3(), radius: 0, size: 1, start: new THREE.Vector3(),
        t: 0, duration: 1, spin: new THREE.Vector3(), small: false, onImpact: () => {}, gated: null,
      });
    }
    for (let i = 0; i < budget.flashes; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
      sprite.visible = false;
      sprite.renderOrder = 10;
      this.group.add(sprite);
      this.flashes.push({ sprite, age: 0, life: 1, maxScale: 1, active: false });
    }

    this.laser = new LaserFx(this);
    this.blackHole = new BlackHoleFx(this);
    this.meltdown = new MeltdownFx(this);
    this.ice = new IceFx(this);
    this.destruction = new DestructionFx(this);
  }

  get activeAsteroids() {
    return this.asteroids.filter((a) => a.active).length;
  }
  get freeAsteroidSlots() {
    return this.asteroids.filter((a) => !a.active).length;
  }
  get pendingMeteors() {
    return this.scheduler.pending;
  }
  get liveParticles() {
    let n = 0;
    for (let i = 0; i < this.pLife.length; i++) if (this.pLife[i] > 0) n++;
    return n;
  }
  get liveDebris() {
    let n = 0;
    for (let i = 0; i < this.dLife.length; i++) if (this.dLife[i] > 0) n++;
    return n;
  }
  get destroyed() {
    return this.destruction.started;
  }

  /**
   * Compile every effect shader up front (laser, black hole, shockwave…) so the first use of a
   * power does not stall a frame. Hidden objects are skipped by the compiler, so show them briefly.
   */
  prewarm(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const hidden: THREE.Object3D[] = [];
    this.group.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    try {
      gl.compile(scene, camera);
    } finally {
      for (const o of hidden) o.visible = false;
    }
  }

  setIntegrity(v: number) {
    this.integrity = v;
    // progressive deterioration (dust, crack glow, thinner clouds and atmosphere) follows real integrity
    this.damage.uniforms.uFx.value.z = Math.max(0, Math.min(1, 1 - v / 100));
  }

  setFxSettings(shake: number, flash: number) {
    this.shakeScale = shake;
    this.flashScale = flash;
  }

  setFxListener(fn: ((e: FxEvent) => void) | null) {
    this.onFx = fn;
  }

  emit(e: FxEvent) {
    this.onFx?.(e);
  }

  /**
   * Launch an asteroid at a planet-local direction. Returns false if all asteroid slots are busy.
   * `size` scales the rock (meteors use 0.6–1.3 × a smaller base) — visuals only.
   */
  launchAsteroid(opts: {
    id: string;
    dir: Vec3;
    radius: number;
    surface: THREE.Object3D;
    camera: THREE.Camera;
    onImpact: (e: ImpactEvent) => void;
    size?: number;
    small?: boolean;
  }): boolean {
    if (this.destroyed) return false;
    const a = this.asteroids.find((x) => !x.active);
    if (!a) return false;
    const small = !!opts.small;
    const gen = this.generation;
    a.active = true;
    a.id = opts.id;
    a.dir.set(...opts.dir).normalize();
    a.radius = opts.radius;
    a.gated = null;
    a.small = small;
    a.size = opts.size ?? 1;
    a.onImpact = (e) => {
      if (gen === this.generation) opts.onImpact(e);
    };
    a.t = 0;
    a.duration = small ? rand(0.75, 1.05) : rand(1.15, 1.4);
    a.spin.set(rand(-3, 3), rand(-3, 3), rand(-3, 3));
    // approach: from above the target, swinging in from the camera's side so the path is visible
    const target = this.surfacePoint(a.dir, opts.surface, this.v1, 1);
    const normal = this.v2.copy(target).normalize();
    const camRight = this.v3.set(1, 0, 0).applyQuaternion(opts.camera.quaternion);
    const side = Math.random() < 0.5 ? -1 : 1;
    const approach = normal
      .multiplyScalar(0.75)
      .add(camRight.multiplyScalar((small ? rand(0.25, 0.7) : 0.65) * side))
      .add(this.s.set(rand(-0.1, 0.1), 0.25, rand(-0.1, 0.1)))
      .normalize();
    a.start.copy(target).addScaledVector(approach, small ? rand(2.6, 3.4) : 3.4);
    const base = small ? 0.02 + a.radius * 0.45 : 0.035 + a.radius * 0.35;
    const size = base * a.size;
    a.mesh.scale.setScalar(size);
    a.mesh.position.copy(a.start);
    a.glow.scale.setScalar(size * 7);
    a.mesh.visible = a.glow.visible = true;
    a.line.visible = !small; // individual meteors skip the guide line to keep the shower readable
    if (!small) this.emit("launch");
    return true;
  }

  /**
   * Meteor shower: each meteor launches after its planned delay (simulation time, so it respects
   * pause/speed). Pending meteors are cancelled by reset(). If the pool is momentarily full, a
   * meteor retries shortly (bounded) so the planned count — and damage — stays deterministic.
   */
  scheduleMeteor(delay: number, launch: () => boolean) {
    this.scheduler.schedule(delay, { gen: this.generation, launch, tries: 0 });
  }

  update(realDt: number, timeScale: number, surface: THREE.Object3D | null, camera: THREE.Camera, viewportHeightPx: number) {
    // adaptive quality: average frame time (real), reduce emissions when slow
    this.avgFrameMs += (realDt * 1000 - this.avgFrameMs) * 0.05;
    if (this.avgFrameMs > 26) this.emissionScale = Math.max(0.35, this.emissionScale - realDt * 0.4);
    else if (this.avgFrameMs < 19) this.emissionScale = Math.min(1, this.emissionScale + realDt * 0.15);

    const dt = Math.min(realDt, 0.1) * timeScale;
    this.simTime += dt;
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 40;
    this.particleMat.uniforms.uScale.value = viewportHeightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));

    for (const m of this.scheduler.advance(dt)) {
      if (m.gen !== this.generation) continue;
      if (!m.launch() && m.tries < 20) this.scheduler.schedule(0.1, { ...m, tries: m.tries + 1 });
    }

    if (surface) {
      this.surface = surface;
      this.updateAsteroids(dt, surface);
      this.laser.update(dt, realDt, surface, camera);
      this.blackHole.update(dt, surface, camera);
      this.meltdown.update(dt, surface);
      this.ice.update(dt, surface);
      this.destruction.update(dt, camera);
    }
    this.updateParticles(dt);
    this.updateDebris(dt);
    this.updateFlashes(dt);
    this.updateAtmosphere();

    // camera shake (applied by caller to the scene root); decays in real time
    this.shake *= Math.exp(-realDt * 5.5);
    if (this.shake < 0.0005) this.shake = 0;
    const amp = (this.shake + this.rumble) * this.shakeScale;
    this.rumble = 0;
    this.shakeOffset.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(timeScale > 0 ? amp : 0);
    this.damage.uniforms.uFx.value.x = this.flashScale;
  }

  /** Clear every effect, sound cue and pending attack immediately. Late callbacks are dropped. */
  reset() {
    const wasLoud = this.laser.active || this.blackHole.active || this.meltdown.active;
    this.generation++;
    this.scheduler.reset();
    for (const a of this.asteroids) {
      a.active = false;
      a.mesh.visible = a.glow.visible = a.line.visible = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.sprite.visible = false;
    }
    this.pLife.fill(0);
    this.pSize.fill(0);
    this.pCol.fill(0);
    this.dLife.fill(0);
    this.m4.makeScale(0, 0, 0);
    for (let i = 0; i < this.dLife.length; i++) this.debris.setMatrixAt(i, this.m4);
    this.debris.instanceMatrix.needsUpdate = true;
    (this.particleGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.particleGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    this.laser.reset();
    this.blackHole.reset();
    this.meltdown.reset();
    this.ice.reset();
    this.destruction.reset();
    this.attractor.strength = 0;
    this.shake = 0;
    this.rumble = 0;
    this.shakeOffset.set(0, 0, 0);
    this.simTime = 0;
    this.integrity = 100;
    if (wasLoud) this.emit("laser_stop");
  }

  dispose() {
    this.laser.dispose();
    this.blackHole.dispose();
    this.destruction.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.rockGeo.dispose();
    this.rockMat.dispose();
    this.debris.dispose();
    this.glowTex.dispose();
    this.flashTex.dispose();
    this.lineMat.dispose();
    for (const a of this.asteroids) {
      (a.mesh.material as THREE.Material).dispose();
      (a.glow.material as THREE.Material).dispose();
      a.line.geometry.dispose();
    }
    for (const f of this.flashes) (f.sprite.material as THREE.Material).dispose();
  }

  // ---------------- shared helpers for the power modules ----------------

  /** Planet-local dir → position in this.group space at `altitude` × radius (follows rotation + shake). */
  surfacePoint(dir: THREE.Vector3, surface: THREE.Object3D, out: THREE.Vector3, altitude = 1) {
    out.copy(dir).multiplyScalar(altitude);
    surface.localToWorld(out);
    return this.group.worldToLocal(out);
  }

  /** Group-space point → planet-local unit direction. */
  localDir(point: THREE.Vector3, surface: THREE.Object3D, out: THREE.Vector3) {
    out.copy(point);
    this.group.localToWorld(out);
    return surface.worldToLocal(out).normalize();
  }

  addShake(amount: number, cap = 0.09) {
    this.shake = Math.min(cap, this.shake + amount);
  }

  /** Continuous low rumble for this frame only (black hole, meltdown, destruction). */
  addRumble(amount: number) {
    this.rumble = Math.max(this.rumble, amount);
  }

  hemisphere(normal: THREE.Vector3, out: THREE.Vector3, lift = 0.6) {
    out.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    if (out.dot(normal) < 0) out.negate();
    return out.addScaledVector(normal, lift).normalize();
  }

  spawn(kind: Kind, pos: THREE.Vector3, vel: THREE.Vector3, life: number, size: number) {
    const N = this.pLife.length;
    const i = this.pNext;
    this.pNext = (this.pNext + 1) % N; // recycle oldest when full
    this.pPos[i * 3] = pos.x; this.pPos[i * 3 + 1] = pos.y; this.pPos[i * 3 + 2] = pos.z;
    this.pVel[i * 3] = vel.x; this.pVel[i * 3 + 1] = vel.y; this.pVel[i * 3 + 2] = vel.z;
    this.pLife[i] = life;
    this.pMax[i] = life;
    this.pKind[i] = kind;
    this.pSize0[i] = size;
  }

  /** gravity: 1 = falls back to the planet, 0 = drifts (destruction fragments). */
  spawnDebris(pos: THREE.Vector3, vel: THREE.Vector3, scale: number, life = rand(1.2, 2.4), gravity = 1) {
    const D = this.dLife.length;
    const i = this.dNext;
    this.dNext = (this.dNext + 1) % D;
    this.dPos.set([pos.x, pos.y, pos.z], i * 3);
    this.dVel.set([vel.x, vel.y, vel.z], i * 3);
    this.dRot.set([rand(0, 6), rand(0, 6), rand(0, 6)], i * 3);
    this.dRotV.set([rand(-8, 8), rand(-8, 8), rand(-8, 8)].map((r) => r * (gravity > 0 ? 1 : 0.08)), i * 3);
    this.dScale[i] = scale;
    this.dLife[i] = life;
    this.dGrav[i] = gravity;
  }

  flash(pos: THREE.Vector3, maxScale: number, life: number, color: THREE.ColorRepresentation = "#ffffff") {
    if (this.flashScale <= 0.01) return;
    const f = this.flashes.find((x) => !x.active) ?? this.flashes.reduce((a, b) => (a.age > b.age ? a : b));
    f.active = true;
    f.age = 0;
    f.life = life;
    f.maxScale = maxScale;
    f.sprite.position.copy(pos);
    (f.sprite.material as THREE.SpriteMaterial).color.set(color);
    f.sprite.visible = true;
  }

  /** Fire + sparks + debris + flash at a group-space surface point. scale ~1 for an asteroid. */
  explosion(p: THREE.Vector3, normal: THREE.Vector3, scale: number) {
    if (scale >= 0.7) this.flash(p, 0.9 * scale, 0.45);
    this.flash(p, 0.45 * scale, 0.18);
    const fire = Math.round(90 * scale * this.emissionScale);
    for (let i = 0; i < fire; i++) {
      this.hemisphere(normal, this.tmpV).multiplyScalar(rand(0.12, 0.5) * Math.sqrt(scale));
      this.spawn(0, p, this.tmpV, rand(0.6, 1.5), rand(0.06, 0.16) * Math.max(0.5, scale));
    }
    const sparks = Math.round(70 * scale * this.emissionScale);
    for (let i = 0; i < sparks; i++) {
      this.hemisphere(normal, this.tmpV).multiplyScalar(rand(0.6, 1.6) * Math.sqrt(scale));
      this.spawn(1, p, this.tmpV, rand(0.5, 1.2), rand(0.015, 0.03));
    }
    const chunks = Math.round(16 * scale * this.emissionScale) + 2;
    for (let i = 0; i < chunks; i++) {
      this.hemisphere(normal, this.tmpV).multiplyScalar(rand(0.25, 0.85) * Math.sqrt(scale));
      this.spawnDebris(p, this.tmpV, rand(0.006, 0.018) * Math.max(0.6, scale));
    }
  }

  steamBurst(p: THREE.Vector3, normal: THREE.Vector3, count: number) {
    const n = Math.round(count * this.emissionScale);
    for (let i = 0; i < n; i++) {
      this.hemisphere(normal, this.tmpV, 1.4).multiplyScalar(rand(0.05, 0.22));
      this.spawn(4, p, this.tmpV, rand(1.2, 2.6), rand(0.08, 0.2));
    }
  }

  // ---------------- internals ----------------

  private updateAsteroids(dt: number, surface: THREE.Object3D) {
    for (const a of this.asteroids) {
      if (!a.active) continue;
      a.t += dt / a.duration;
      const target = this.surfacePoint(a.dir, surface, this.v1, 1);
      const k = Math.min(1, a.t);
      const eased = Math.pow(k, 1.6); // accelerates as it falls
      a.mesh.position.lerpVectors(a.start, target, eased);
      a.mesh.rotation.x += a.spin.x * dt;
      a.mesh.rotation.y += a.spin.y * dt;
      a.glow.position.copy(a.mesh.position);
      if (a.line.visible) {
        const lp = a.line.geometry.attributes.position as THREE.BufferAttribute;
        lp.setXYZ(0, a.mesh.position.x, a.mesh.position.y, a.mesh.position.z);
        lp.setXYZ(1, target.x, target.y, target.z);
        lp.needsUpdate = true;
      }
      // burning trail
      const emit = Math.ceil((a.small ? 3 : 5) * this.emissionScale);
      for (let i = 0; i < emit && dt > 0; i++) {
        this.spawn(2, a.mesh.position, this.v2.set(rand(-0.05, 0.05), rand(-0.05, 0.05), rand(-0.05, 0.05)), rand(0.25, 0.55), rand(0.035, 0.07) * (a.small ? 0.7 : 1));
      }
      // Conquest defences: decide once as the rock reaches the defence line; blocked rocks burst in the air
      const alt = a.mesh.position.length();
      if (this.gate && !a.gated && alt <= INTERCEPT_RADIUS + 0.04) {
        a.gated = this.gate(a.small ? "meteor_shower" : "asteroid", [a.dir.x, a.dir.y, a.dir.z], a.id);
      }
      const g = a.gated;
      if (g && g.outcome !== "surface" && alt <= (g.outcome === "intercept" ? INTERCEPT_RADIUS : SHIELD_RADIUS)) {
        a.active = false;
        a.mesh.visible = a.glow.visible = a.line.visible = false;
        this.airburst(a, g);
        continue;
      }
      if (a.t >= 1) {
        a.active = false;
        a.mesh.visible = a.glow.visible = a.line.visible = false;
        this.impact(a, target);
      }
    }
  }

  /** A rock stopped by the shield, the kinetic deflector or a satellite: bursts in the air, no crater. */
  private airburst(a: Asteroid, g: { outcome: ImpactEvent["outcome"]; scale: number }) {
    const p = this.v3.copy(a.mesh.position);
    const normal = this.v2.copy(p).normalize();
    this.explosion(p, normal, (a.small ? 0.3 * a.size : 0.7) * (g.outcome === "intercept" ? 0.8 : 1));
    const color = g.outcome === "deflect" ? "#ffd27a" : g.outcome === "intercept" ? "#ff7a5c" : "#8fe3ff";
    this.flash(p, a.small ? 0.35 : 0.9, 0.35, color);
    this.addShake(a.small ? 0.006 : 0.015);
    this.emit(g.outcome === "intercept" ? "intercept" : "shield_hit");
    a.onImpact({ id: a.id, dir: [a.dir.x, a.dir.y, a.dir.z], outcome: g.outcome, scale: 0 });
  }

  private impact(a: Asteroid, targetGroup: THREE.Vector3) {
    const normal = this.v2.copy(targetGroup).normalize();
    const p = this.v3.copy(normal).multiplyScalar(1.005);
    const dir: Vec3 = [a.dir.x, a.dir.y, a.dir.z];
    const inIce = this.damage.isFrozen(dir);
    // persistent damage (planet-local): permanent crater in the canonical grid + temporary heat/flash.
    // Repeated hits deepen the same crater (cumulative depth, clamped at the planet's interior).
    const depth = a.small ? 0.035 * (a.radius / 0.032) : 0.1 * (a.radius / 0.075);
    this.damage.addCrater(dir, a.radius, this.simTime, 1, a.small ? 9 : 14, depth);
    const scale = a.small ? 0.45 * a.size : 1;
    this.explosion(p, normal, scale);
    if (inIce) {
      this.steamBurst(p, normal, a.small ? 25 : 70);
      this.emit("steam");
    }
    this.addShake(a.small ? 0.015 : 0.04);
    this.emit(a.small ? "impact_small" : "impact");
    a.onImpact({ id: a.id, dir, outcome: "surface", scale: a.gated?.scale ?? 1 });
  }

  private updateParticles(dt: number) {
    const N = this.pLife.length;
    const att = this.attractor;
    const attOn = att.strength > 0;
    for (let i = 0; i < N; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      const i3 = i * 3, i4 = i * 4;
      if (this.pLife[i] <= 0) {
        this.pSize[i] = 0;
        this.pCol[i4 + 3] = 0;
        continue;
      }
      const k = 1 - this.pLife[i] / this.pMax[i]; // 0 → 1 over life
      const kind = this.pKind[i];
      const x = this.pPos[i3], y = this.pPos[i3 + 1], z = this.pPos[i3 + 2];
      const r = Math.hypot(x, y, z) || 1;
      // forces: drag, radial gravity for sparks, buoyancy for steam, black-hole attraction
      const drag = kind === 1 ? 0.6 : kind === 3 ? 0.15 : kind === 4 ? 1.6 : kind === 5 ? 1.2 : 2.2;
      const f = Math.exp(-drag * dt);
      this.pVel[i3] *= f; this.pVel[i3 + 1] *= f; this.pVel[i3 + 2] *= f;
      if (kind === 1) {
        const g = (1.1 * dt) / r;
        this.pVel[i3] -= x * g; this.pVel[i3 + 1] -= y * g; this.pVel[i3 + 2] -= z * g;
      } else if (kind === 4) {
        const b = (0.12 * dt) / r; // steam rises away from the surface
        this.pVel[i3] += x * b; this.pVel[i3 + 1] += y * b; this.pVel[i3 + 2] += z * b;
      }
      if (attOn && kind !== 5) {
        const dx = att.pos.x - x, dy = att.pos.y - y, dz = att.pos.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 6) {
          const d = Math.sqrt(d2) || 1e-3;
          if (d < att.killRadius) {
            this.pLife[i] = Math.min(this.pLife[i], 0.02); // swallowed
          } else {
            const a = (att.strength * dt) / (d2 + 0.03) / d;
            this.pVel[i3] += dx * a; this.pVel[i3 + 1] += dy * a; this.pVel[i3 + 2] += dz * a;
          }
        }
      }
      let nx = x + this.pVel[i3] * dt, ny = y + this.pVel[i3 + 1] * dt, nz = z + this.pVel[i3 + 2] * dt;
      const nr = Math.hypot(nx, ny, nz);
      if (nr < 1.003 && kind !== 3) { // keep particles above the surface
        const s = 1.003 / nr;
        nx *= s; ny *= s; nz *= s;
        if (kind === 1) this.pLife[i] = Math.min(this.pLife[i], 0.08);
      }
      this.pPos[i3] = nx; this.pPos[i3 + 1] = ny; this.pPos[i3 + 2] = nz;
      // colour/size over life
      let cr: number, cg: number, cb: number, a: number, size: number;
      if (kind === 0) { // fire: white-yellow → orange → deep red, grows then fades
        cr = 1; cg = Math.max(0.12, 0.95 - k * 1.1); cb = Math.max(0.02, 0.6 - k * 1.4);
        a = (1 - k) * (k < 0.08 ? k / 0.08 : 1) * 0.9;
        size = this.pSize0[i] * (0.6 + k * 1.6);
      } else if (kind === 1) { // spark
        cr = 1; cg = 0.85 - k * 0.4; cb = 0.5 - k * 0.45;
        a = 1 - k;
        size = this.pSize0[i];
      } else if (kind === 2) { // trail ember
        cr = 1; cg = 0.6 - k * 0.4; cb = 0.2 * (1 - k);
        a = (1 - k) * 0.85;
        size = this.pSize0[i] * (1 - k * 0.5);
      } else if (kind === 3) { // accretion matter: hot orange, dims close to the horizon
        cr = 1; cg = 0.45 + 0.3 * (1 - k); cb = 0.15 + 0.25 * (1 - k);
        let near = 1;
        if (attOn) {
          const dd = Math.hypot(att.pos.x - nx, att.pos.y - ny, att.pos.z - nz);
          near = Math.min(1, Math.max(0, (dd - att.killRadius) / (att.killRadius * 1.5)));
        }
        a = Math.min(1, k * 6) * (1 - k * 0.5) * 0.7 * near;
        size = this.pSize0[i];
      } else if (kind === 4) { // steam: soft pale puffs
        cr = 0.85; cg = 0.9; cb = 0.95;
        a = (k < 0.15 ? k / 0.15 : 1) * (1 - k) * 0.22;
        size = this.pSize0[i] * (0.6 + k * 2.2);
      } else { // frost sparkle
        const tw = 0.6 + 0.4 * Math.sin((this.simTime + i) * 17);
        cr = 0.75; cg = 0.92; cb = 1;
        a = (1 - k) * tw * 0.9;
        size = this.pSize0[i];
      }
      this.pCol[i4] = cr; this.pCol[i4 + 1] = cg; this.pCol[i4 + 2] = cb; this.pCol[i4 + 3] = a;
      this.pSize[i] = size;
    }
    (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.particleGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.particleGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateDebris(dt: number) {
    const D = this.dLife.length;
    const att = this.attractor;
    let any = false;
    for (let i = 0; i < D; i++) {
      if (this.dLife[i] <= 0) continue;
      any = true;
      const i3 = i * 3;
      this.dLife[i] -= dt;
      const x = this.dPos[i3], y = this.dPos[i3 + 1], z = this.dPos[i3 + 2];
      const r = Math.hypot(x, y, z) || 1;
      const grav = this.dGrav[i];
      if (grav > 0) {
        const g = (1.4 * grav * dt) / r;
        this.dVel[i3] -= x * g; this.dVel[i3 + 1] -= y * g; this.dVel[i3 + 2] -= z * g;
      } else {
        const f = Math.exp(-0.9 * dt); // fragments slow down and hang in space
        this.dVel[i3] *= f; this.dVel[i3 + 1] *= f; this.dVel[i3 + 2] *= f;
      }
      if (att.strength > 0) {
        const dx = att.pos.x - x, dy = att.pos.y - y, dz = att.pos.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 4) {
          const d = Math.sqrt(d2) || 1e-3;
          if (d < att.killRadius) this.dLife[i] = 0;
          else {
            const a = (att.strength * 0.7 * dt) / (d2 + 0.03) / d;
            this.dVel[i3] += dx * a; this.dVel[i3 + 1] += dy * a; this.dVel[i3 + 2] += dz * a;
          }
        }
      }
      this.dPos[i3] += this.dVel[i3] * dt; this.dPos[i3 + 1] += this.dVel[i3 + 1] * dt; this.dPos[i3 + 2] += this.dVel[i3 + 2] * dt;
      for (let k = 0; k < 3; k++) this.dRot[i3 + k] += this.dRotV[i3 + k] * dt;
      const nr = Math.hypot(this.dPos[i3], this.dPos[i3 + 1], this.dPos[i3 + 2]);
      if ((grav > 0 && nr < 1.0) || this.dLife[i] <= 0) this.dLife[i] = 0; // landed or expired
      const sc = this.dLife[i] > 0 ? this.dScale[i] * Math.min(1, this.dLife[i] * 2) : 0;
      this.e.set(this.dRot[i3], this.dRot[i3 + 1], this.dRot[i3 + 2]);
      this.q.setFromEuler(this.e);
      this.s.setScalar(sc);
      this.m4.compose(this.v1.set(this.dPos[i3], this.dPos[i3 + 1], this.dPos[i3 + 2]), this.q, this.s);
      this.debris.setMatrixAt(i, this.m4);
    }
    if (any) this.debris.instanceMatrix.needsUpdate = true;
  }

  private updateFlashes(dt: number) {
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.age += dt;
      const k = f.age / f.life;
      if (k >= 1) {
        f.active = false;
        f.sprite.visible = false;
        continue;
      }
      f.sprite.scale.setScalar(f.maxScale * (0.25 + 0.75 * Math.sqrt(k)));
      (f.sprite.material as THREE.SpriteMaterial).opacity = (1 - k) * this.flashScale;
    }
  }

  /** Instability from low integrity + destruction; atmosphere tint from ice / heat. */
  private updateAtmosphere() {
    const ms = this.damage.uniforms.uMeltState.value;
    const lowIntegrity = Math.max(0, Math.min(1, (35 - this.integrity) / 35)) * 0.45;
    ms.z = Math.max(lowIntegrity, this.destruction.instability);
    const heat = Math.min(1, ms.x * 0.8 + ms.z * 0.5 + ms.w * 0.6);
    const ice = Math.min(0.65, this.damage.iceCover * 2.2);
    const tint = this.damage.uniforms.uAtmoTint.value;
    const total = heat + ice;
    if (total < 0.001) {
      tint.w = 0;
      return;
    }
    const h = heat / total;
    tint.set(0.78 + 0.22 * h, 0.9 - 0.55 * h, 1 - 0.88 * h, Math.max(heat, ice));
  }
}
