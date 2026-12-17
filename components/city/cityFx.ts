// City-scale visual effects (transient only — permanent damage lives in CityModel). One imperative
// engine driven every frame by CityStage: pooled particles (additive fire/sparks + normal-blended
// smoke/dust), pooled debris chunks, shockwave rings, a flash light, falling asteroids/meteors,
// the orbital laser, the black hole and the meltdown. No allocation per attack.

import * as THREE from "three";
import type { FxEvent } from "@/components/scene/effects/EffectsEngine";

type V3 = [number, number, number];
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// ---------------- particles ----------------

const P_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 900.0);
    vAlpha = aAlpha;
    vColor = aColor;
  }`;
const P_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  uniform float uSoft;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float a = pow(1.0 - d * d, uSoft);
    gl_FragColor = vec4(vColor, vAlpha * a);
  }`;

class Particles {
  readonly points: THREE.Points;
  private n = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private grow: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private alpha0: Float32Array;
  private drag: Float32Array;
  private grav: Float32Array;
  private aSize: Float32Array;
  private aAlpha: Float32Array;
  private geo: THREE.BufferGeometry;
  readonly mat: THREE.ShaderMaterial;

  constructor(readonly max: number, additive: boolean) {
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.aSize = new Float32Array(max);
    this.aAlpha = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.aAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: P_VERT,
      fragmentShader: P_FRAG,
      uniforms: { uScale: { value: 800 }, uSoft: { value: additive ? 1.6 : 1.0 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }

  get count() {
    return this.n;
  }

  spawn(p: V3, v: V3, c: V3, size: number, sizeEnd: number, life: number, alpha: number, drag = 0.6, gravity = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos.set(p, i * 3);
    this.vel.set(v, i * 3);
    this.col.set(c, i * 3);
    this.size[i] = size;
    this.grow[i] = (sizeEnd - size) / life;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.alpha0[i] = alpha;
    this.drag[i] = drag;
    this.grav[i] = gravity;
  }

  update(dt: number) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const last = --this.n;
        if (i !== last) {
          this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.vel.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.col.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.size[i] = this.size[last];
          this.grow[i] = this.grow[last];
          this.life[i] = this.life[last];
          this.maxLife[i] = this.maxLife[last];
          this.alpha0[i] = this.alpha0[last];
          this.drag[i] = this.drag[last];
          this.grav[i] = this.grav[last];
        }
        continue;
      }
      const o = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[o] *= k;
      this.vel[o + 1] = this.vel[o + 1] * k - this.grav[i] * dt;
      this.vel[o + 2] *= k;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] = Math.max(0.5, this.pos[o + 1] + this.vel[o + 1] * dt);
      this.pos[o + 2] += this.vel[o + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.aSize[i] = Math.max(0.1, this.size[i]);
      this.aAlpha[i] = this.alpha0[i] * Math.min(1, t * 2.5) * Math.min(1, (1 - t) * 8 + 0.15);
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    for (const name of ["position", "aColor", "aSize", "aAlpha"]) (this.geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  clear() {
    this.n = 0;
    this.geo.setDrawRange(0, 0);
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ---------------- debris ----------------

class Debris {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private size: Float32Array;
  private life: Float32Array;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();

  constructor(readonly max: number) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 0.95 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.rot = new Float32Array(max * 3);
    this.spin = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
  }

  get count() {
    return this.n;
  }

  spawn(p: V3, v: V3, size: number, life = rand(3, 6)) {
    const i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.pos.set(p, i * 3);
    this.vel.set(v, i * 3);
    this.rot.set([rand(0, 6), rand(0, 6), rand(0, 6)], i * 3);
    this.spin.set([rand(-6, 6), rand(-6, 6), rand(-6, 6)], i * 3);
    this.size[i] = size;
    this.life[i] = life;
  }

  update(dt: number, pull?: { x: number; y: number; z: number; strength: number } | null) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const last = --this.n;
        if (i !== last) {
          for (const a of [this.pos, this.vel, this.rot, this.spin]) a.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.size[i] = this.size[last];
          this.life[i] = this.life[last];
        }
        continue;
      }
      const o = i * 3;
      if (pull) {
        const dx = pull.x - this.pos[o], dy = pull.y - this.pos[o + 1], dz = pull.z - this.pos[o + 2];
        const d = Math.hypot(dx, dy, dz) + 1;
        if (d < 25) this.life[i] = Math.min(this.life[i], 0.05); // swallowed
        const a = (pull.strength * 9000) / (d * d + 3000);
        this.vel[o] += ((dx / d) * a + (-dz / d) * a * 0.6) * dt;
        this.vel[o + 1] += (dy / d) * a * dt;
        this.vel[o + 2] += ((dz / d) * a + (dx / d) * a * 0.6) * dt;
      } else this.vel[o + 1] -= 9.8 * dt;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      this.pos[o + 2] += this.vel[o + 2] * dt;
      if (this.pos[o + 1] < this.size[i] * 0.4 && !pull) {
        this.pos[o + 1] = this.size[i] * 0.4;
        this.vel[o + 1] *= -0.25;
        this.vel[o] *= 0.55;
        this.vel[o + 2] *= 0.55;
        this.spin[o] *= 0.5;
        this.spin[o + 1] *= 0.5;
        this.spin[o + 2] *= 0.5;
      }
      for (let k = 0; k < 3; k++) this.rot[o + k] += this.spin[o + k] * dt;
      const fade = Math.min(1, this.life[i] / 0.8);
      this.e.set(this.rot[o], this.rot[o + 1], this.rot[o + 2]);
      this.q.setFromEuler(this.e);
      this.s.setScalar(this.size[i] * fade);
      this.p.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
      i++;
    }
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.n = 0;
    this.mesh.count = 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ---------------- rings ----------------

const RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float band = smoothstep(0.86, 0.98, r) * (1.0 - smoothstep(0.98, 1.0, r));
    gl_FragColor = vec4(uColor, band * uOpacity);
  }`;
const RING_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  t: number;
  dur: number;
  r0: number;
  r1: number;
  alpha: number;
  active: boolean;
}

// ---------------- the engine ----------------

interface Rock {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  r: number;
  small: boolean;
  onImpact: () => void;
  active: boolean;
}

interface Emitter {
  x: number;
  z: number;
  r: number;
  t: number;
  life: number;
  acc: number;
}

export interface CityLaser {
  x: number;
  z: number;
  tx: number;
  tz: number;
  intensity: number;
  elapsed: number;
  maxSeconds: number;
  onSustain: (seconds: number, x: number, z: number) => void;
  onEnd?: (reason: "release" | "overheat" | "cancel") => void;
}

interface Sustained {
  x: number;
  z: number;
  intensity: number;
  duration: number;
  t: number;
  onSustain: (seconds: number, x: number, z: number) => void;
}

const UP = new THREE.Vector3(0, 1, 0);
const INCOMING = new THREE.Vector3(-0.55, 1, 0.3).normalize();

export class CityFx {
  readonly root = new THREE.Group();
  private glow: Particles;
  private smoke: Particles;
  private debris: Debris;
  private rings: Ring[] = [];
  private rocks: Rock[] = [];
  private flashLight = new THREE.PointLight(0xffb070, 0, 2600, 1.6);
  private hitLight = new THREE.PointLight(0xff7a2a, 0, 900, 1.6);
  private emitters: Emitter[] = [];
  private queue: { at: number; run: () => void }[] = [];
  private beamCore: THREE.Mesh;
  private beamGlow: THREE.Mesh;
  private beamMat: THREE.ShaderMaterial;
  private bhGroup = new THREE.Group();
  private bhDisk: THREE.Mesh;
  private bhMat: THREE.ShaderMaterial;
  laser: CityLaser | null = null;
  blackHole: Sustained | null = null;
  meltdown: Sustained | null = null;
  simTime = 0;
  shake = 0;
  shakeScale = 1;
  flashScale = 1;
  private shakeTarget: THREE.Object3D | null = null;
  private avg = 16;
  private vTop = new THREE.Vector3();
  private vHit = new THREE.Vector3();
  private vAxis = new THREE.Vector3();

  constructor(private emit: (e: FxEvent) => void, low: boolean) {
    this.glow = new Particles(low ? 1600 : 3200, true);
    this.smoke = new Particles(low ? 900 : 1800, false);
    this.debris = new Debris(low ? 220 : 450);
    this.debris.mesh.castShadow = !low;
    this.root.add(this.smoke.points, this.glow.points, this.debris.mesh, this.flashLight, this.hitLight);
    this.smoke.points.renderOrder = 2;
    this.glow.points.renderOrder = 3;

    for (let i = 0; i < 10; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: { uColor: { value: new THREE.Color(1, 0.8, 0.6) }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.root.add(mesh);
      this.rings.push({ mesh, mat, t: 0, dur: 1, r0: 1, r1: 1, alpha: 1, active: false });
    }

    const rockGeo = new THREE.IcosahedronGeometry(1, 1);
    const p = rockGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = 0.8 + Math.random() * 0.4;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    rockGeo.computeVertexNormals();
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 1, emissive: 0xff5a1a, emissiveIntensity: 0.7 });
    for (let i = 0; i < 40; i++) {
      const mesh = new THREE.Mesh(rockGeo, rockMat);
      mesh.visible = false;
      this.root.add(mesh);
      this.rocks.push({ mesh, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 1, r: 1, small: false, onImpact: () => {}, active: false });
    }

    // orbital laser: a hot core inside a wider glow, both additive
    this.beamMat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity; uniform float uTime; varying vec2 vUv;
        void main() {
          float x = abs(vUv.x - 0.5) * 2.0;
          float a = pow(1.0 - x, 2.5) * (0.85 + 0.15 * sin(uTime * 40.0 + vUv.y * 80.0));
          gl_FragColor = vec4(uColor, a * uOpacity);
        }`,
      uniforms: { uColor: { value: new THREE.Color(1, 0.45, 0.25) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
    beamGeo.translate(0, 0.5, 0);
    this.beamCore = new THREE.Mesh(beamGeo, this.beamMat);
    const glowMat = this.beamMat.clone();
    glowMat.uniforms.uColor.value = new THREE.Color(1, 0.25, 0.1);
    this.beamGlow = new THREE.Mesh(beamGeo, glowMat);
    this.beamCore.visible = this.beamGlow.visible = false;
    this.beamCore.frustumCulled = this.beamGlow.frustumCulled = false;
    this.root.add(this.beamCore, this.beamGlow);

    // black hole: a black core, a swirling accretion disk and a dim halo
    this.bhMat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uOpacity; varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || r < 0.28) discard;
          float a = atan(p.y, p.x);
          float swirl = 0.5 + 0.5 * sin(a * 3.0 - uTime * 4.0 + 12.0 / (r + 0.2));
          float band = smoothstep(0.28, 0.36, r) * (1.0 - smoothstep(0.7, 1.0, r));
          vec3 col = mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.92, 0.75), smoothstep(0.6, 0.3, r));
          gl_FragColor = vec4(col * (0.6 + 0.8 * swirl), band * uOpacity * (0.55 + 0.45 * swirl));
        }`,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.bhDisk = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.bhMat);
    this.bhDisk.rotation.x = -Math.PI / 2 + 0.35;
    const core = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    core.name = "core";
    this.bhGroup.add(core, this.bhDisk);
    this.bhGroup.visible = false;
    this.root.add(this.bhGroup);
  }

  setShakeTarget(o: THREE.Object3D) {
    this.shakeTarget = o;
  }

  get busyRocks() {
    return this.rocks.filter((r) => r.active).length;
  }

  // ---------------- attacks ----------------

  launch(x: number, z: number, r: number, small: boolean, onImpact: () => void, size = 1): boolean {
    const rock = this.rocks.find((k) => !k.active);
    if (!rock || (!small && this.rocks.filter((k) => k.active && !k.small).length >= 6)) return false;
    const dist = small ? 1600 : 2600;
    rock.to.set(x, 0, z);
    rock.from.copy(INCOMING).multiplyScalar(dist).add(rock.to);
    rock.from.x += rand(-120, 120);
    rock.from.z += rand(-120, 120);
    rock.t = 0;
    rock.dur = small ? rand(0.7, 1.0) : 1.15;
    rock.r = r;
    rock.small = small;
    rock.onImpact = onImpact;
    rock.active = true;
    rock.mesh.visible = true;
    rock.mesh.scale.setScalar((small ? r * 0.16 : r * 0.22) * size);
    if (!small) this.emit("launch");
    return true;
  }

  schedule(delay: number, run: () => void) {
    this.queue.push({ at: this.simTime + delay, run });
  }

  impact(x: number, z: number, r: number, small: boolean, water: boolean) {
    const k = small ? 0.45 : 1;
    this.flash(x, z, (small ? 0.4 : 1.2) * this.flashScale, 0xffb070, r);
    this.ring(x, z, r * 0.4, r * (small ? 2 : 3.4), small ? 0.9 : 1.4, [1, 0.78, 0.55], small ? 0.3 : 0.45);
    if (!small) this.ring(x, z, r * 0.2, r * 1.6, 0.8, [1, 0.9, 0.8], 0.3);
    const fire: V3 = water ? [0.85, 0.9, 0.95] : [1, 0.55, 0.18];
    for (let i = 0; i < 70 * k; i++) {
      const a = rand(0, 6.28), s = rand(0, r * 0.35);
      this.glow.spawn(
        [x + Math.cos(a) * s, rand(2, 20), z + Math.sin(a) * s],
        [Math.cos(a) * rand(5, 40) * k, rand(20, 110) * k, Math.sin(a) * rand(5, 40) * k],
        i % 3 === 0 ? [1, 0.85, 0.5] : fire,
        r * rand(0.25, 0.45),
        r * rand(0.6, 1.0),
        rand(0.8, 2.0),
        water ? 0.35 : 0.55,
        1.2,
        -4,
      );
    }
    for (let i = 0; i < 60 * k; i++) {
      const a = rand(0, 6.28), up = rand(0.3, 1);
      const sp = rand(40, 150) * k;
      this.glow.spawn([x, 6, z], [Math.cos(a) * sp, up * sp, Math.sin(a) * sp], [1, 0.7, 0.35], rand(2, 5), 1, rand(1, 2.2), 0.9, 0.2, 30);
    }
    for (let i = 0; i < 46 * k; i++) {
      const a = rand(0, 6.28), s = rand(0, r * 0.6);
      const grey = rand(0.08, 0.16);
      this.smoke.spawn(
        [x + Math.cos(a) * s, rand(10, 40), z + Math.sin(a) * s],
        [Math.cos(a) * rand(2, 10), rand(8, 35), Math.sin(a) * rand(2, 10)],
        water ? [0.75, 0.78, 0.8] : [grey * 1.1, grey, grey * 0.9],
        r * rand(0.35, 0.6),
        r * rand(1.2, 2.0),
        rand(5, 10),
        water ? 0.35 : 0.6,
        0.25,
        -1.5,
      );
    }
    for (let i = 0; i < 40 * k; i++) {
      const a = rand(0, 6.28);
      this.smoke.spawn([x + Math.cos(a) * r * 0.5, 4, z + Math.sin(a) * r * 0.5], [Math.cos(a) * rand(30, 70), rand(0, 6), Math.sin(a) * rand(30, 70)], [0.32, 0.27, 0.22], r * 0.3, r * 0.9, rand(2.5, 4), 0.5, 0.9, 0);
    }
    for (let i = 0; i < (small ? 12 : 55); i++) {
      const a = rand(0, 6.28), sp = rand(15, 70) * k;
      this.debris.spawn([x + rand(-r, r) * 0.3, 8, z + rand(-r, r) * 0.3], [Math.cos(a) * sp, rand(20, 70) * k, Math.sin(a) * sp], rand(2, 7) * (small ? 0.6 : 1));
    }
    if (!water) this.addEmitter(x, z, r, small ? 10 : 22);
    this.shake = Math.max(this.shake, (small ? 0.25 : 1) * this.shakeScale);
    this.emit(water ? "steam" : small ? "impact_small" : "impact");
  }

  freeze(x: number, z: number, r: number) {
    this.flash(x, z, 0.6 * this.flashScale, 0xbfe6ff, r * 0.5);
    this.ring(x, z, r * 0.1, r * 1.05, 1.3, [0.75, 0.9, 1], 0.9);
    for (let i = 0; i < 160; i++) {
      const a = rand(0, 6.28), s = Math.sqrt(Math.random()) * r;
      this.glow.spawn([x + Math.cos(a) * s, rand(1, 25), z + Math.sin(a) * s], [rand(-3, 3), rand(2, 12), rand(-3, 3)], [0.7, 0.88, 1], rand(6, 16), rand(14, 26), rand(1.5, 3), 0.35, 0.5, 0);
    }
    this.emit("freeze");
  }

  startLaser(l: CityLaser) {
    this.laser = l;
    this.beamCore.visible = this.beamGlow.visible = true;
    this.emit("laser_start");
  }

  stopLaser(reason: "release" | "overheat" | "cancel") {
    const l = this.laser;
    if (!l) return;
    this.laser = null;
    this.beamCore.visible = this.beamGlow.visible = false;
    this.hitLight.intensity = 0;
    this.emit(reason === "overheat" ? "laser_overheat" : "laser_stop");
    l.onEnd?.(reason);
  }

  startBlackHole(s: Sustained) {
    this.blackHole = s;
    this.bhGroup.visible = true;
    this.bhGroup.position.set(s.x, 300, s.z);
    this.emit("blackhole_start");
  }

  startMeltdown(s: Sustained) {
    this.meltdown = s;
    this.emit("meltdown_start");
  }

  // ---------------- primitives ----------------

  private flash(x: number, z: number, intensity: number, color: number, r = 120) {
    this.flashLight.color.setHex(color);
    this.flashLight.position.set(x, 90, z);
    this.flashLight.intensity = Math.max(this.flashLight.intensity, 6e4 * intensity);
    this.glow.spawn([x, 25, z], [0, 0, 0], [1, 0.85, 0.65], r * 1.2, r * 2.2, 0.35, 0.55 * Math.min(1, intensity), 0, 0);
  }

  private ring(x: number, z: number, r0: number, r1: number, dur: number, color: V3, alpha: number) {
    const ring = this.rings.find((g) => !g.active) ?? this.rings[0];
    ring.active = true;
    ring.t = 0;
    ring.dur = dur;
    ring.r0 = r0;
    ring.r1 = r1;
    ring.alpha = alpha;
    ring.mat.uniforms.uColor.value.setRGB(...color);
    ring.mesh.position.set(x, 3, z);
    ring.mesh.visible = true;
  }

  private addEmitter(x: number, z: number, r: number, life: number) {
    if (this.emitters.length > 40) this.emitters.shift();
    this.emitters.push({ x, z, r, t: 0, life, acc: 0 });
  }

  // ---------------- frame ----------------

  update(realDt: number, simDt: number, camera: THREE.Camera, viewportH: number) {
    this.avg = this.avg * 0.95 + realDt * 1000 * 0.05;
    this.simTime += simDt;
    const persp = camera as THREE.PerspectiveCamera;
    const scale = viewportH / (2 * Math.tan(((persp.fov ?? 40) * Math.PI) / 360));
    this.glow.mat.uniforms.uScale.value = scale;
    this.smoke.mat.uniforms.uScale.value = scale;
    this.beamMat.uniforms.uTime.value += realDt;
    this.bhMat.uniforms.uTime.value += simDt;

    // scheduled (meteor shower)
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].at <= this.simTime) {
        const q = this.queue[i];
        this.queue.splice(i, 1);
        q.run();
      }
    }

    // falling rocks
    for (const r of this.rocks) {
      if (!r.active) continue;
      r.t += simDt / r.dur;
      const e = Math.min(1, r.t * r.t * 0.6 + r.t * 0.4); // accelerating
      r.mesh.position.lerpVectors(r.from, r.to, e);
      r.mesh.rotation.x += simDt * 3;
      r.mesh.rotation.y += simDt * 2;
      if (simDt > 0) {
        const p = r.mesh.position;
        const s = r.mesh.scale.x;
        for (let k = 0; k < (r.small ? 2 : 5); k++) {
          this.glow.spawn([p.x + rand(-s, s), p.y + rand(-s, s), p.z + rand(-s, s)], [rand(-5, 5), rand(-5, 5), rand(-5, 5)], [1, 0.55, 0.2], s * 2.2, s * 0.5, rand(0.3, 0.6), 0.8, 0.5, 0);
        }
        if (!r.small) this.smoke.spawn([p.x, p.y, p.z], [0, 0, 0], [0.2, 0.18, 0.17], s * 1.6, s * 5, rand(2, 4), 0.35, 0.3, 0);
      }
      if (r.t >= 1) {
        r.active = false;
        r.mesh.visible = false;
        r.onImpact();
      }
    }

    // lingering fires and smoke columns at impact sites
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const em = this.emitters[i];
      em.t += simDt;
      if (em.t > em.life) {
        this.emitters.splice(i, 1);
        continue;
      }
      const k = 1 - em.t / em.life;
      em.acc += simDt * 14 * k;
      while (em.acc > 1) {
        em.acc -= 1;
        const a = rand(0, 6.28), s = rand(0, em.r * 0.8);
        const px = em.x + Math.cos(a) * s, pz = em.z + Math.sin(a) * s;
        this.glow.spawn([px, rand(2, 10), pz], [rand(-2, 2), rand(6, 18), rand(-2, 2)], [1, 0.45, 0.12], rand(8, 18), rand(3, 8), rand(0.6, 1.4), 0.55 * k, 0.4, 0);
        if (Math.random() < 0.6) this.smoke.spawn([px, rand(15, 35), pz], [rand(2, 6), rand(10, 22), rand(-2, 2)], [0.1, 0.09, 0.085], rand(20, 35), rand(70, 120), rand(6, 10), 0.4 * k + 0.1, 0.15, -0.5);
      }
    }

    // laser
    const l = this.laser;
    if (l) {
      const follow = 1 - Math.exp(-realDt * 12);
      l.x += (l.tx - l.x) * follow;
      l.z += (l.tz - l.z) * follow;
      const top = this.vTop.set(l.x - 700, 3200, l.z + 400);
      const hit = this.vHit.set(l.x, 0, l.z);
      const len = top.distanceTo(hit);
      const axis = this.vAxis.copy(top).sub(hit).normalize();
      const w = 4 + 2 * l.intensity;
      for (const [mesh, ww, op] of [[this.beamCore, w, 1], [this.beamGlow, w * 3.2, 0.45]] as const) {
        mesh.position.copy(hit);
        mesh.scale.set(ww, len, ww);
        mesh.quaternion.setFromUnitVectors(UP, axis);
        (mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = op;
      }
      this.hitLight.position.set(l.x, 25, l.z);
      this.hitLight.intensity = 9e4 * (0.8 + 0.2 * Math.random());
      if (simDt > 0) {
        for (let i = 0; i < 6; i++) {
          const a = rand(0, 6.28), sp = rand(20, 70);
          this.glow.spawn([l.x, 3, l.z], [Math.cos(a) * sp, rand(15, 60), Math.sin(a) * sp], [1, 0.75, 0.4], rand(2, 4), 1, rand(0.4, 1), 0.9, 0.3, 25);
        }
        this.glow.spawn([l.x + rand(-6, 6), 4, l.z + rand(-6, 6)], [0, rand(10, 25), 0], [1, 0.45, 0.15], rand(14, 24), 6, rand(0.4, 0.8), 0.6, 0.5, 0);
        if (Math.random() < 0.5) this.smoke.spawn([l.x, 20, l.z], [rand(-3, 3), rand(12, 25), rand(-3, 3)], [0.12, 0.11, 0.1], 18, 80, rand(4, 7), 0.45, 0.2, 0);
        l.elapsed += simDt;
        l.onSustain(simDt, l.x, l.z);
        if (l.elapsed >= l.maxSeconds) this.stopLaser("overheat");
      }
      this.shake = Math.max(this.shake, 0.12 * this.shakeScale);
    }

    // black hole
    const bh = this.blackHole;
    if (bh) {
      bh.t += simDt;
      const grow = Math.min(1, bh.t / 0.8) * (bh.t > bh.duration - 0.6 ? Math.max(0, (bh.duration - bh.t) / 0.6) : 1);
      const R = (40 + 14 * bh.intensity) * grow;
      const core = this.bhGroup.getObjectByName("core")!;
      core.scale.setScalar(Math.max(0.01, R));
      this.bhDisk.scale.setScalar(Math.max(0.01, R * 3.6));
      this.bhMat.uniforms.uOpacity.value = grow;
      if (simDt > 0) {
        bh.onSustain(simDt, bh.x, bh.z);
        // the city is torn up and pulled in
        for (let i = 0; i < 3; i++) {
          const a = rand(0, 6.28), s = rand(40, 330);
          this.debris.spawn([bh.x + Math.cos(a) * s, 3, bh.z + Math.sin(a) * s], [rand(-5, 5), rand(10, 30), rand(-5, 5)], rand(2, 8), 8);
        }
        for (let i = 0; i < 4; i++) {
          const a = rand(0, 6.28), s = rand(40, 320);
          this.smoke.spawn([bh.x + Math.cos(a) * s, 5, bh.z + Math.sin(a) * s], [-Math.cos(a) * 30 - Math.sin(a) * 25, rand(25, 60), -Math.sin(a) * 30 + Math.cos(a) * 25], [0.22, 0.19, 0.16], 25, 60, rand(3, 5), 0.4, 0.05, -6);
        }
        this.glow.spawn([bh.x + rand(-R, R) * 2, 300 + rand(-10, 10), bh.z + rand(-R, R) * 2], [rand(-30, 30), 0, rand(-30, 30)], [1, 0.6, 0.25], rand(6, 14), 2, 0.8, 0.8, 0.2, 0);
      }
      this.shake = Math.max(this.shake, 0.35 * grow * this.shakeScale);
      if (bh.t >= bh.duration) {
        this.blackHole = null;
        this.bhGroup.visible = false;
        this.flash(bh.x, bh.z, 1 * this.flashScale, 0xffe0b0, 200);
        this.ring(bh.x, bh.z, 50, 700, 1.6, [1, 0.85, 0.7], 0.8);
        this.emit("blackhole_end");
      }
    }

    // meltdown: the ground splits and erupts across the zone
    const md = this.meltdown;
    if (md) {
      md.t += simDt;
      if (simDt > 0) {
        md.onSustain(simDt, md.x, md.z);
        const n = Math.random() < 0.5 + 0.2 * md.intensity ? 2 : 1;
        for (let e = 0; e < n; e++) {
          const a = rand(0, 6.28), s = Math.pow(Math.random(), 0.7) * 380;
          const px = md.x + Math.cos(a) * s, pz = md.z + Math.sin(a) * s;
          for (let i = 0; i < 8; i++) this.glow.spawn([px, 3, pz], [rand(-8, 8), rand(40, 120), rand(-8, 8)], i % 2 ? [1, 0.6, 0.15] : [1, 0.35, 0.08], rand(6, 14), 3, rand(1, 2), 0.8, 0.4, 40);
          this.smoke.spawn([px, 30, pz], [rand(-3, 3), rand(15, 30), rand(-3, 3)], [0.13, 0.1, 0.09], 30, 120, rand(5, 9), 0.45, 0.15, -0.5);
        }
        this.hitLight.position.set(md.x + rand(-300, 300), 40, md.z + rand(-300, 300));
        this.hitLight.intensity = 6e4 * Math.random();
      }
      this.shake = Math.max(this.shake, 0.45 * this.shakeScale);
      if (md.t >= md.duration) {
        this.meltdown = null;
        this.hitLight.intensity = 0;
        this.emit("meltdown_end");
      }
    }

    // rings, flash, camera shake
    for (const g of this.rings) {
      if (!g.active) continue;
      g.t += simDt / g.dur;
      const e = 1 - Math.pow(1 - Math.min(1, g.t), 3);
      g.mesh.scale.setScalar(g.r0 + (g.r1 - g.r0) * e);
      g.mat.uniforms.uOpacity.value = g.alpha * (1 - Math.min(1, g.t));
      if (g.t >= 1) {
        g.active = false;
        g.mesh.visible = false;
      }
    }
    this.flashLight.intensity *= Math.exp(-realDt * 5);
    if (this.shakeTarget) {
      const s = this.shake * 3.5;
      this.shakeTarget.position.set(rand(-s, s), rand(-s, s) * 0.5, rand(-s, s));
    }
    this.shake *= Math.exp(-realDt * 3.2);

    const pull = bh ? { x: bh.x, y: 300, z: bh.z, strength: 1 + bh.intensity } : null;
    this.glow.update(simDt);
    this.smoke.update(simDt);
    this.debris.update(simDt, pull);
  }

  stats() {
    return {
      asteroids: this.rocks.filter((r) => r.active && !r.small).length,
      pendingMeteors: this.queue.length + this.rocks.filter((r) => r.active && r.small).length,
      particles: this.glow.count + this.smoke.count,
      debris: this.debris.count,
      laser: !!this.laser,
      blackHole: !!this.blackHole,
      meltdown: !!this.meltdown,
      avgFrameMs: this.avg,
    };
  }

  reset() {
    this.stopLaser("cancel");
    this.blackHole = null;
    this.meltdown = null;
    this.bhGroup.visible = false;
    this.queue = [];
    this.emitters = [];
    for (const r of this.rocks) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const g of this.rings) {
      g.active = false;
      g.mesh.visible = false;
    }
    this.glow.clear();
    this.smoke.clear();
    this.debris.clear();
    this.flashLight.intensity = 0;
    this.hitLight.intensity = 0;
    this.shake = 0;
  }

  dispose() {
    this.glow.dispose();
    this.smoke.dispose();
    this.debris.dispose();
    this.beamMat.dispose();
    this.bhMat.dispose();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mat = m.material as THREE.Material;
        mat.dispose();
      }
    });
  }
}
