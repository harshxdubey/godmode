// Reclaim visual effects. Everything is pooled and allocated once: energy bolts (one InstancedMesh), sparks
// (one Points cloud with a custom shader) and shockwave rings/flashes (a small fixed pool). Nothing is created
// per shot. Colours are pushed above 1.0 and not tone-mapped so the bloom pass catches them.

import * as THREE from "three";
import type { Bolt, BoltKind } from "@/sandbox/reclaim/mission";

const BOLT_COLORS: Record<BoltKind, THREE.Color> = {
  blaster: new THREE.Color(0.6, 2.6, 3.2),
  drone: new THREE.Color(3.2, 0.5, 0.7),
  orb: new THREE.Color(3.4, 1.2, 0.4),
  warden: new THREE.Color(2.2, 0.6, 3.4),
};

export class BoltRenderer {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();
  private up = new THREE.Vector3(0, 0, 1);

  constructor(max = 160) {
    const geo = new THREE.CapsuleGeometry(0.5, 1, 4, 8);
    geo.rotateX(Math.PI / 2); // long axis along +z
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    for (let i = 0; i < max; i++) this.mesh.setColorAt(i, BOLT_COLORS.blaster);
  }

  update(bolts: Bolt[]) {
    const n = Math.min(bolts.length, this.mesh.instanceMatrix.count);
    for (let i = 0; i < n; i++) {
      const b = bolts[i];
      const thick = b.kind === "orb" ? 0.45 : b.kind === "blaster" ? 0.09 : 0.14;
      const length = b.kind === "orb" ? 0.5 : b.kind === "blaster" ? 2.4 : 1.2;
      this.p.set(b.x, b.y, b.z);
      this.d.set(b.dx, b.dy, b.dz);
      this.q.setFromUnitVectors(this.up, this.d);
      this.s.set(thick, thick, length);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, BOLT_COLORS[b.kind]);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const sparkVert = /* glsl */ `
attribute float aLife; attribute vec3 aColor; attribute float aSize;
varying float vLife; varying vec3 vColor;
void main() {
  vLife = aLife; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (300.0 / -mv.z) * clamp(aLife * 1.6, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const sparkFrag = /* glsl */ `
varying float vLife; varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5; float d = length(c);
  if (d > 0.5 || vLife <= 0.0) discard;
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * (0.6 + vLife), a * clamp(vLife * 2.0, 0.0, 1.0));
}`;

export class SparkSystem {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private drag: Float32Array;
  private grav: Float32Array;
  private cursor = 0;
  private max: number;

  constructor(max = 900) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aLife", new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: sparkVert, fragmentShader: sparkFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }

  /** Emits `n` sparks from a point. `seed` makes the spray deterministic per event. */
  burst(x: number, y: number, z: number, n: number, color: THREE.Color, speed: number, opts: { size?: number; life?: number; up?: number; gravity?: number; drag?: number; seed?: number } = {}) {
    let seed = (opts.seed ?? (x * 73.1 + z * 19.7)) * 1000;
    const rnd = () => {
      seed = (seed * 16807 + 11) % 2147483647;
      return (seed / 2147483647 + 1) % 1;
    };
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const th = rnd() * Math.PI * 2, u = rnd() * 2 - 1, r = Math.sqrt(1 - u * u);
      const sp = speed * (0.35 + rnd() * 0.65);
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = r * Math.cos(th) * sp;
      this.vel[i * 3 + 1] = Math.abs(u) * sp * (opts.up ?? 1) + (opts.up ?? 0) * 2;
      this.vel[i * 3 + 2] = r * Math.sin(th) * sp;
      this.life[i] = (opts.life ?? 0.6) * (0.6 + rnd() * 0.6);
      this.size[i] = (opts.size ?? 0.18) * (0.6 + rnd() * 0.8);
      this.drag[i] = opts.drag ?? 2.5;
      this.grav[i] = opts.gravity ?? 9;
      this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    }
    const g = this.points.geometry;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
  }

  update(dt: number) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aLife.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/** Expanding ground rings (slams, Nova, landings) and bright flashes (explosions). Fixed pool of 12. */
export class ShockwavePool {
  readonly group = new THREE.Group();
  private items: { mesh: THREE.Mesh; t: number; dur: number; radius: number; flash: boolean }[] = [];
  private ringGeo = new THREE.RingGeometry(0.85, 1, 64);
  private flashGeo = new THREE.SphereGeometry(1, 16, 12);

  constructor() {
    for (let i = 0; i < 12; i++) {
      const flash = i >= 8;
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(flash ? this.flashGeo : this.ringGeo, mat);
      if (!flash) mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.items.push({ mesh, t: 0, dur: 1, radius: 1, flash });
    }
  }

  spawn(kind: "ring" | "flash", x: number, y: number, z: number, radius: number, color: THREE.Color, dur = 0.6) {
    const flash = kind === "flash";
    const it = this.items.filter((i) => i.flash === flash).sort((a, b) => (a.mesh.visible ? 1 : 0) - (b.mesh.visible ? 1 : 0) || b.t / b.dur - a.t / a.dur)[0];
    it.t = 0; it.dur = dur; it.radius = radius;
    it.mesh.position.set(x, y + (flash ? 0 : 0.12), z);
    (it.mesh.material as THREE.MeshBasicMaterial).color.copy(color);
    it.mesh.visible = true;
  }

  update(dt: number) {
    for (const it of this.items) {
      if (!it.mesh.visible) continue;
      it.t += dt;
      const k = it.t / it.dur;
      if (k >= 1) { it.mesh.visible = false; continue; }
      const e = 1 - (1 - k) ** 3;
      it.mesh.scale.setScalar(it.flash ? it.radius * (0.4 + 0.6 * e) : Math.max(0.01, it.radius * e));
      (it.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * (it.flash ? 0.9 : 0.8);
    }
  }

  dispose() {
    this.ringGeo.dispose();
    this.flashGeo.dispose();
    for (const it of this.items) (it.mesh.material as THREE.Material).dispose();
  }
}
