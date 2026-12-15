// Imperative, pooled visual-effects engine for the Destruction Sandbox.
// - No React state is touched per frame; React only hears about impacts (onImpact callback).
// - All pools are fixed-size (bounded GPU/CPU cost); oldest items are recycled.
// - Coordinates: everything lives in `group`, a child of the shaking scene root whose origin is
//   the planet centre. Targets are planet-local directions, re-projected every frame so the
//   asteroid tracks the rotating planet and impacts land exactly on the chosen spot.
// - Reusable systems: particle bursts (fire/sparks/trails), debris, flashes, shake. Phase 3B
//   powers (meteor shower, laser, freeze, black hole, meltdown) will reuse these.

import * as THREE from "three";
import type { Vec3 } from "@/sandbox/geo";
import type { DamageField } from "../damage/DamageField";

export interface EngineBudget {
  particles: number;
  debris: number;
  asteroids: number;
  flashes: number;
}

export const ENGINE_BUDGETS: Record<"low" | "high", EngineBudget> = {
  low: { particles: 700, debris: 48, asteroids: 10, flashes: 6 },
  high: { particles: 2200, debris: 140, asteroids: 16, flashes: 10 },
};

export interface ImpactEvent {
  id: string;
  dir: Vec3;
}

type Kind = 0 | 1 | 2; // 0 fire, 1 spark, 2 trail ember

interface Asteroid {
  mesh: THREE.Mesh;
  glow: THREE.Sprite;
  line: THREE.Line;
  active: boolean;
  id: string;
  dir: THREE.Vector3; // planet-local
  radius: number;
  start: THREE.Vector3; // engine-group space
  t: number;
  duration: number;
  spin: THREE.Vector3;
  onImpact: (e: ImpactEvent) => void;
}

interface Flash {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  maxScale: number;
  active: boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function radialTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
  simTime = 0;
  /** Automatic effect reduction when frames get slow (1 = full). */
  emissionScale = 1;
  avgFrameMs = 16.7;

  private budget: EngineBudget;
  private damage: DamageField;
  private generation = 0;
  private shake = 0;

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
  private dNext = 0;

  private asteroids: Asteroid[] = [];
  private flashes: Flash[] = [];
  private rockGeo: THREE.BufferGeometry;
  private rockMat: THREE.MeshStandardMaterial;
  private glowTex: THREE.CanvasTexture;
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
    this.m4.makeScale(0, 0, 0);
    for (let i = 0; i < D; i++) this.debris.setMatrixAt(i, this.m4);
    this.group.add(this.debris);

    // asteroids
    this.glowTex = radialTexture([[0, "rgba(255,240,200,1)"], [0.25, "rgba(255,150,60,0.8)"], [1, "rgba(255,60,0,0)"]]);
    this.flashTex = radialTexture([[0, "rgba(255,255,255,1)"], [0.2, "rgba(255,230,170,0.9)"], [0.5, "rgba(255,120,40,0.35)"], [1, "rgba(255,60,0,0)"]]);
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
        mesh, glow, line, active: false, id: "", dir: new THREE.Vector3(), radius: 0, start: new THREE.Vector3(),
        t: 0, duration: 1, spin: new THREE.Vector3(), onImpact: () => {},
      });
    }
    for (let i = 0; i < budget.flashes; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, toneMapped: false }));
      sprite.visible = false;
      this.group.add(sprite);
      this.flashes.push({ sprite, age: 0, life: 1, maxScale: 1, active: false });
    }
  }

  get activeAsteroids() {
    return this.asteroids.filter((a) => a.active).length;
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

  /**
   * Launch an asteroid at a planet-local direction. Returns false if all asteroid slots are busy.
   * `surface` and `camera` are used to choose a visible approach path.
   */
  launchAsteroid(opts: {
    id: string;
    dir: Vec3;
    radius: number;
    surface: THREE.Object3D;
    camera: THREE.Camera;
    onImpact: (e: ImpactEvent) => void;
  }): boolean {
    const a = this.asteroids.find((x) => !x.active);
    if (!a) return false;
    a.active = true;
    a.id = opts.id;
    a.dir.set(...opts.dir).normalize();
    a.radius = opts.radius;
    a.onImpact = opts.onImpact;
    a.t = 0;
    a.duration = rand(1.15, 1.4);
    a.spin.set(rand(-3, 3), rand(-3, 3), rand(-3, 3));
    // approach: from above the target, swinging in from the camera's side so the path is visible
    const target = this.targetInGroup(a.dir, opts.surface, this.v1);
    const normal = this.v2.copy(target).normalize();
    const camRight = this.v3.set(1, 0, 0).applyQuaternion(opts.camera.quaternion);
    const side = Math.random() < 0.5 ? -1 : 1;
    const approach = normal.multiplyScalar(0.75).add(camRight.multiplyScalar(0.65 * side)).add(this.s.set(0, 0.25, 0)).normalize();
    a.start.copy(target).addScaledVector(approach, 3.4);
    const size = 0.035 + a.radius * 0.35;
    a.mesh.scale.setScalar(size);
    a.mesh.position.copy(a.start);
    a.glow.scale.setScalar(size * 7);
    a.mesh.visible = a.glow.visible = a.line.visible = true;
    return true;
  }

  update(realDt: number, timeScale: number, surface: THREE.Object3D | null, viewportHeightPx: number, fovDeg: number) {
    // adaptive quality: average frame time (real), reduce emissions when slow
    this.avgFrameMs += (realDt * 1000 - this.avgFrameMs) * 0.05;
    if (this.avgFrameMs > 26) this.emissionScale = Math.max(0.35, this.emissionScale - realDt * 0.4);
    else if (this.avgFrameMs < 19) this.emissionScale = Math.min(1, this.emissionScale + realDt * 0.15);

    const dt = Math.min(realDt, 0.1) * timeScale;
    this.simTime += dt;
    this.particleMat.uniforms.uScale.value = viewportHeightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)));

    if (surface) this.updateAsteroids(dt, surface);
    this.updateParticles(dt);
    this.updateDebris(dt);
    this.updateFlashes(dt);

    // camera shake (applied by caller to the scene root); decays in real time
    this.shake *= Math.exp(-realDt * 5.5);
    if (this.shake < 0.0005) this.shake = 0;
    this.shakeOffset.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(this.shake);
  }

  /** Clear every effect and pending attack immediately. In-flight impacts will NOT fire. */
  reset() {
    this.generation++;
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
    this.shake = 0;
    this.shakeOffset.set(0, 0, 0);
    this.simTime = 0;
  }

  dispose() {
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

  // ---------------- internals ----------------

  /** Planet-local dir → position in this.group space (follows planet rotation + shake). */
  private targetInGroup(dir: THREE.Vector3, surface: THREE.Object3D, out: THREE.Vector3) {
    out.copy(dir);
    surface.localToWorld(out);
    return this.group.worldToLocal(out);
  }

  private updateAsteroids(dt: number, surface: THREE.Object3D) {
    for (const a of this.asteroids) {
      if (!a.active) continue;
      a.t += dt / a.duration;
      const target = this.targetInGroup(a.dir, surface, this.v1);
      const k = Math.min(1, a.t);
      const eased = Math.pow(k, 1.6); // accelerates as it falls
      a.mesh.position.lerpVectors(a.start, target, eased);
      a.mesh.rotation.x += a.spin.x * dt;
      a.mesh.rotation.y += a.spin.y * dt;
      a.glow.position.copy(a.mesh.position);
      // trajectory line: asteroid → target
      const lp = a.line.geometry.attributes.position as THREE.BufferAttribute;
      lp.setXYZ(0, a.mesh.position.x, a.mesh.position.y, a.mesh.position.z);
      lp.setXYZ(1, target.x, target.y, target.z);
      lp.needsUpdate = true;
      // burning trail
      const emit = Math.ceil(5 * this.emissionScale);
      for (let i = 0; i < emit && dt > 0; i++) {
        this.spawn(2, a.mesh.position, this.v2.set(rand(-0.05, 0.05), rand(-0.05, 0.05), rand(-0.05, 0.05)), rand(0.25, 0.55), rand(0.035, 0.07));
      }
      if (a.t >= 1) {
        a.active = false;
        a.mesh.visible = a.glow.visible = a.line.visible = false;
        this.impact(a, target);
      }
    }
  }

  private impact(a: Asteroid, targetGroup: THREE.Vector3) {
    const gen = this.generation;
    const normal = this.v2.copy(targetGroup).normalize();
    const p = this.v3.copy(normal).multiplyScalar(1.005);
    // persistent damage (planet-local)
    this.damage.addCrater([a.dir.x, a.dir.y, a.dir.z], a.radius, this.simTime, 1, 14);
    // flash
    this.flash(p, 0.9, 0.45);
    this.flash(p, 0.45, 0.18);
    // fire burst + sparks + debris
    const tmpV = new THREE.Vector3();
    const fire = Math.round(90 * this.emissionScale);
    for (let i = 0; i < fire; i++) {
      this.hemisphere(normal, tmpV).multiplyScalar(rand(0.12, 0.5));
      this.spawn(0, p, tmpV, rand(0.6, 1.5), rand(0.06, 0.16));
    }
    const sparks = Math.round(70 * this.emissionScale);
    for (let i = 0; i < sparks; i++) {
      this.hemisphere(normal, tmpV).multiplyScalar(rand(0.6, 1.6));
      this.spawn(1, p, tmpV, rand(0.5, 1.2), rand(0.015, 0.03));
    }
    const chunks = Math.round(16 * this.emissionScale) + 4;
    for (let i = 0; i < chunks; i++) {
      this.hemisphere(normal, tmpV).multiplyScalar(rand(0.25, 0.85));
      this.spawnDebris(p, tmpV, rand(0.006, 0.018));
    }
    this.shake = Math.min(0.09, this.shake + 0.04);
    if (gen === this.generation) a.onImpact({ id: a.id, dir: [a.dir.x, a.dir.y, a.dir.z] });
  }

  private hemisphere(normal: THREE.Vector3, out: THREE.Vector3) {
    out.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    if (out.dot(normal) < 0) out.negate();
    return out.addScaledVector(normal, 0.6).normalize();
  }

  private spawn(kind: Kind, pos: THREE.Vector3, vel: THREE.Vector3, life: number, size: number) {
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

  private updateParticles(dt: number) {
    const N = this.pLife.length;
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
      // forces: drag, and radial gravity toward the planet for sparks
      const drag = kind === 1 ? 0.6 : 2.2;
      const f = Math.exp(-drag * dt);
      this.pVel[i3] *= f; this.pVel[i3 + 1] *= f; this.pVel[i3 + 2] *= f;
      if (kind === 1) {
        const g = 1.1 * dt / r;
        this.pVel[i3] -= x * g; this.pVel[i3 + 1] -= y * g; this.pVel[i3 + 2] -= z * g;
      }
      let nx = x + this.pVel[i3] * dt, ny = y + this.pVel[i3 + 1] * dt, nz = z + this.pVel[i3 + 2] * dt;
      const nr = Math.hypot(nx, ny, nz);
      if (nr < 1.003) { // keep particles above the surface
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
      } else { // trail ember
        cr = 1; cg = 0.6 - k * 0.4; cb = 0.2 * (1 - k);
        a = (1 - k) * 0.85;
        size = this.pSize0[i] * (1 - k * 0.5);
      }
      this.pCol[i4] = cr; this.pCol[i4 + 1] = cg; this.pCol[i4 + 2] = cb; this.pCol[i4 + 3] = a;
      this.pSize[i] = size;
    }
    (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.particleGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.particleGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  private spawnDebris(pos: THREE.Vector3, vel: THREE.Vector3, scale: number) {
    const D = this.dLife.length;
    const i = this.dNext;
    this.dNext = (this.dNext + 1) % D;
    this.dPos.set([pos.x, pos.y, pos.z], i * 3);
    this.dVel.set([vel.x, vel.y, vel.z], i * 3);
    this.dRot.set([rand(0, 6), rand(0, 6), rand(0, 6)], i * 3);
    this.dRotV.set([rand(-8, 8), rand(-8, 8), rand(-8, 8)], i * 3);
    this.dScale[i] = scale;
    this.dLife[i] = rand(1.2, 2.4);
  }

  private updateDebris(dt: number) {
    const D = this.dLife.length;
    let any = false;
    for (let i = 0; i < D; i++) {
      if (this.dLife[i] <= 0) continue;
      any = true;
      const i3 = i * 3;
      this.dLife[i] -= dt;
      const x = this.dPos[i3], y = this.dPos[i3 + 1], z = this.dPos[i3 + 2];
      const r = Math.hypot(x, y, z) || 1;
      const g = 1.4 * dt / r;
      this.dVel[i3] -= x * g; this.dVel[i3 + 1] -= y * g; this.dVel[i3 + 2] -= z * g;
      this.dPos[i3] += this.dVel[i3] * dt; this.dPos[i3 + 1] += this.dVel[i3 + 1] * dt; this.dPos[i3 + 2] += this.dVel[i3 + 2] * dt;
      for (let k = 0; k < 3; k++) this.dRot[i3 + k] += this.dRotV[i3 + k] * dt;
      const nr = Math.hypot(this.dPos[i3], this.dPos[i3 + 1], this.dPos[i3 + 2]);
      if (nr < 1.0 || this.dLife[i] <= 0) this.dLife[i] = 0; // landed or expired
      const sc = this.dLife[i] > 0 ? this.dScale[i] * Math.min(1, this.dLife[i] * 2) : 0;
      this.e.set(this.dRot[i3], this.dRot[i3 + 1], this.dRot[i3 + 2]);
      this.q.setFromEuler(this.e);
      this.s.setScalar(sc);
      this.m4.compose(this.v1.set(this.dPos[i3], this.dPos[i3 + 1], this.dPos[i3 + 2]), this.q, this.s);
      this.debris.setMatrixAt(i, this.m4);
    }
    if (any) this.debris.instanceMatrix.needsUpdate = true;
  }

  private flash(pos: THREE.Vector3, maxScale: number, life: number) {
    const f = this.flashes.find((x) => !x.active) ?? this.flashes.reduce((a, b) => (a.age > b.age ? a : b));
    f.active = true;
    f.age = 0;
    f.life = life;
    f.maxScale = maxScale;
    f.sprite.position.copy(pos);
    f.sprite.visible = true;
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
      (f.sprite.material as THREE.SpriteMaterial).opacity = 1 - k;
    }
  }
}
