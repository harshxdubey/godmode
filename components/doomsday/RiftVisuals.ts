"use client";

// Doomsday Protocol — the dimensional rift and everything around it, as one GPU-resource class
// (created once with useState, disposed on unmount; no allocation per frame):
//   • the rift: a camera-facing tear with a dark core, swirling crimson/violet energy and a lensing halo
//   • dimensional lightning between the rift and both worlds (regenerated a few times per second)
//   • the stabilization field (cyan lattice sphere), pulse shockwaves, gravity waves
//   • unstable fragments (instanced crystal shards) and their shatter bursts
// Display-only: it reads a view snapshot every frame and never changes game state.

import * as THREE from "three";

export interface FragmentView {
  id: number;
  /** World-space position. */
  pos: THREE.Vector3;
  alive: boolean;
}

export interface RiftFrame {
  t: number;
  dt: number;
  camera: THREE.Camera;
  /** 0 hidden … 1 fully open (cinematic + collapse). */
  open: number;
  /** Rift strength 0–100. */
  strength: number;
  /** Stabilization field visibility 0–1. */
  field: number;
  /** World positions and radii of the two planets (scaled during the cinematic). */
  a: THREE.Vector3;
  b: THREE.Vector3;
  scaleA: number;
  scaleB: number;
  /** Lightning amount 0–1. */
  lightning: number;
  /** Axis between the worlds (world space, unit). */
  axis: THREE.Vector3;
  fragments: FragmentView[];
  flash: number;
  reducedMotion: boolean;
}

const MAX_FRAGMENTS = 8;
const BOLTS = 7;
const BOLT_POINTS = 22;
const BURSTS = 6;
const BURST_PARTICLES = 48;
const WAVES = 6;

const riftVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const riftFragment = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  uniform float uStrength;
  uniform float uFlash;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.07; a *= 0.5; } return s; }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    // a vertical tear: an ellipse that widens with strength and opening
    float w = mix(0.3, 0.62, clamp(uStrength / 100.0, 0.0, 1.0)) * uOpen;
    vec2 q = vec2(p.x / max(w, 0.001), p.y / max(0.95 * uOpen, 0.001));
    float r = length(q);
    float ang = atan(q.y, q.x);
    float swirl = fbm(vec2(ang * 1.6 + uTime * 0.35, r * 3.0 - uTime * 0.9));
    float swirl2 = fbm(vec2(p.x * 5.0 - uTime * 0.4, p.y * 3.0 + uTime * 0.25));
    // jagged edge
    float edgeR = 1.0 + (swirl - 0.5) * 0.45;
    float inside = 1.0 - smoothstep(edgeR - 0.08, edgeR, r);
    float rim = exp(-pow((r - edgeR) / 0.11, 2.0));
    float core = 1.0 - smoothstep(0.0, 0.75, r);
    vec3 crimson = vec3(1.0, 0.12, 0.22);
    vec3 violet = vec3(0.55, 0.18, 1.0);
    vec3 hot = vec3(1.0, 0.85, 0.9);
    vec3 col = mix(violet, crimson, swirl2) * (rim * 2.2 + inside * 0.55 * swirl);
    col += hot * rim * rim * 0.9;
    // the void inside: near-black with faint violet filaments
    col = mix(col, vec3(0.01, 0.0, 0.03) + violet * 0.18 * smoothstep(0.6, 0.85, swirl), smoothstep(0.0, 1.0, core * 1.6) * 0.95);
    // outer glow, a soft halo beyond the tear
    float halo = exp(-max(r - edgeR, 0.0) * 2.2) * (1.0 - inside) * 0.35;
    col += mix(crimson, violet, 0.5) * halo;
    col *= 1.0 + uFlash * 2.5;
    float a = clamp(inside * 0.92 + rim + halo, 0.0, 1.0) * uOpen;
    gl_FragColor = vec4(col, a);
  }
`;

/** Lensing halo: concentric ripples that make space around the rift look bent. */
const haloFragment = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ripple = 0.5 + 0.5 * sin(r * 28.0 - uTime * 2.2);
    float fall = smoothstep(1.0, 0.25, r) * smoothstep(0.08, 0.3, r);
    float k = fall * ripple * (0.05 + 0.1 * uStrength / 100.0) * uOpen;
    vec3 col = mix(vec3(0.55, 0.2, 1.0), vec3(1.0, 0.15, 0.3), r);
    // a faint dark ring: space pulled inward
    float dark = exp(-pow((r - 0.32) / 0.08, 2.0)) * 0.35 * uOpen;
    gl_FragColor = vec4(col * k, k + dark * 0.0);
  }
`;

const fieldFragment = /* glsl */ `
  uniform float uTime;
  uniform float uField;
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vV;
  void main() {
    vec3 n = normalize(vN);
    float rim = pow(1.0 - abs(dot(n, normalize(vV))), 2.2);
    // hex-ish lattice from three rotated stripe sets
    vec3 p = vP * 9.0;
    float a = abs(sin(p.x + p.y * 0.5 + uTime * 0.6));
    float b = abs(sin(p.y - p.z * 0.5));
    float c = abs(sin(p.z + p.x * 0.5 - uTime * 0.4));
    float lattice = smoothstep(0.96, 1.0, max(max(a, b), c));
    vec3 cyan = vec3(0.35, 0.95, 1.0);
    float alpha = (0.03 + rim * 0.5 + lattice * 0.18) * uField;
    gl_FragColor = vec4(cyan * (0.6 + rim), alpha);
  }
`;
const fieldVertex = /* glsl */ `
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vV;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vP = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vV = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

interface Wave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  size: number;
  live: boolean;
}

interface Burst {
  points: THREE.Points;
  pos: Float32Array;
  vel: Float32Array;
  age: number;
  live: boolean;
}

export class RiftVisuals {
  readonly group = new THREE.Group();
  private riftMat: THREE.ShaderMaterial;
  private haloMat: THREE.ShaderMaterial;
  private rift: THREE.Mesh;
  private halo: THREE.Mesh;
  private fieldMat: THREE.ShaderMaterial;
  private field: THREE.Mesh;
  private bolts: THREE.LineSegments;
  private boltPos: Float32Array;
  private boltMat: THREE.LineBasicMaterial;
  private boltTimer = 0;
  private shardGeo = new THREE.OctahedronGeometry(0.11, 0);
  private shardMat = new THREE.MeshStandardMaterial({ color: "#2a0610", emissive: "#ff2448", emissiveIntensity: 2.2, roughness: 0.3, metalness: 0.4, flatShading: true });
  readonly shards: THREE.InstancedMesh;
  /** Invisible, larger spheres for easy tapping. instanceId → fragment id via `hitIds`. */
  readonly shardHits: THREE.InstancedMesh;
  readonly hitIds: number[] = [];
  private glowTex: THREE.Texture;
  private glows: THREE.Sprite[] = [];
  private waves: Wave[] = [];
  private bursts: Burst[] = [];
  private burstMat: THREE.PointsMaterial;
  private waveGeo = new THREE.RingGeometry(0.92, 1, 96);
  /** Rift hit target (invisible) for pulse / stabilize taps. */
  readonly riftHit: THREE.Mesh;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private s = new THREE.Vector3();
  private rng = 1;

  constructor() {
    const plane = new THREE.PlaneGeometry(1, 1);
    const uniforms = { uTime: { value: 0 }, uOpen: { value: 0 }, uStrength: { value: 50 }, uFlash: { value: 0 } };
    // normal blending: the void inside the tear really is dark (it hides the stars behind it)
    this.riftMat = new THREE.ShaderMaterial({ vertexShader: riftVertex, fragmentShader: riftFragment, uniforms, transparent: true, depthWrite: false });
    this.haloMat = new THREE.ShaderMaterial({
      vertexShader: riftVertex, fragmentShader: haloFragment,
      uniforms: { uTime: uniforms.uTime, uOpen: uniforms.uOpen, uStrength: uniforms.uStrength },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.rift = new THREE.Mesh(plane, this.riftMat);
    this.halo = new THREE.Mesh(plane, this.haloMat);
    this.rift.renderOrder = 3;
    this.halo.renderOrder = 2;
    this.group.add(this.halo, this.rift);

    this.fieldMat = new THREE.ShaderMaterial({
      vertexShader: fieldVertex, fragmentShader: fieldFragment,
      uniforms: { uTime: uniforms.uTime, uField: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.field = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.fieldMat);
    this.field.visible = false;
    this.group.add(this.field);

    this.boltPos = new Float32Array(BOLTS * (BOLT_POINTS - 1) * 2 * 3);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(this.boltPos, 3));
    this.boltMat = new THREE.LineBasicMaterial({ color: "#ff5a78", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.bolts = new THREE.LineSegments(bg, this.boltMat);
    this.bolts.frustumCulled = false;
    this.group.add(this.bolts);

    this.shards = new THREE.InstancedMesh(this.shardGeo, this.shardMat, MAX_FRAGMENTS);
    this.shards.count = 0;
    this.shards.frustumCulled = false;
    this.shardHits = new THREE.InstancedMesh(new THREE.SphereGeometry(0.38, 8, 6), new THREE.MeshBasicMaterial({ visible: false }), MAX_FRAGMENTS);
    this.shardHits.count = 0;
    this.shardHits.frustumCulled = false;
    this.group.add(this.shards); // shardHits: kept for future 3D picking; fragments are picked in screen space

    // soft radial glow, drawn once on a small canvas
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.25, "rgba(255,120,150,0.55)");
    grd.addColorStop(1, "rgba(255,40,80,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(c);
    for (let i = 0; i < MAX_FRAGMENTS; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: "#ff3355", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.visible = false;
      sp.scale.setScalar(0.6);
      this.glows.push(sp);
      this.group.add(sp);
    }

    for (let i = 0; i < WAVES; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(this.waveGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.waves.push({ mesh, mat, age: 0, life: 1, size: 1, live: false });
    }

    this.burstMat = new THREE.PointsMaterial({ color: "#ff6a86", size: 0.05, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, map: this.glowTex });
    for (let i = 0; i < BURSTS; i++) {
      const pos = new Float32Array(BURST_PARTICLES * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const points = new THREE.Points(geo, this.burstMat);
      points.visible = false;
      points.frustumCulled = false;
      this.group.add(points);
      this.bursts.push({ points, pos, vel: new Float32Array(BURST_PARTICLES * 3), age: 0, live: false });
    }

    this.riftHit = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
    this.group.add(this.riftHit);
  }

  private rand() {
    // xorshift: deterministic jitter that never calls Math.random during render
    let x = this.rng;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rng = x >>> 0 || 1;
    return this.rng / 4294967296;
  }

  /** Expanding ring: pulses at the rift (violet-white), gravity at a world (blue), seal/collapse flashes. */
  wave(at: THREE.Vector3, normal: THREE.Vector3, color: string, size: number, life = 1.1) {
    const w = this.waves.find((x) => !x.live) ?? this.waves[0];
    w.live = true;
    w.age = 0;
    w.life = life;
    w.size = size;
    w.mat.color.set(color);
    w.mesh.position.copy(at);
    w.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().normalize());
    w.mesh.visible = true;
  }

  /** A fragment shatters: crystal sparks fly outward. */
  burst(at: THREE.Vector3, color = "#ff6a86") {
    const b = this.bursts.find((x) => !x.live) ?? this.bursts[0];
    b.live = true;
    b.age = 0;
    this.burstMat.color.set(color);
    for (let i = 0; i < BURST_PARTICLES; i++) {
      const u = this.rand() * 2 - 1, th = this.rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const sp = 0.6 + this.rand() * 1.4;
      b.vel[i * 3] = s * Math.cos(th) * sp; b.vel[i * 3 + 1] = u * sp; b.vel[i * 3 + 2] = s * Math.sin(th) * sp;
      b.pos[i * 3] = at.x; b.pos[i * 3 + 1] = at.y; b.pos[i * 3 + 2] = at.z;
    }
    (b.points.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    b.points.visible = true;
  }

  private bolt(from: THREE.Vector3, to: THREE.Vector3, k: number) {
    // a jagged path with midpoint displacement, perpendicular to the line of sight
    const off = k * (BOLT_POINTS - 1) * 6;
    const len = from.distanceTo(to);
    const dir = this.v.copy(to).sub(from).normalize();
    const side = this.v2.set(-dir.y, dir.x, 0.3).normalize();
    const up = this.s.crossVectors(dir, side).normalize();
    let px = from.x, py = from.y, pz = from.z;
    for (let i = 1; i < BOLT_POINTS; i++) {
      const f = i / (BOLT_POINTS - 1);
      const env = Math.sin(f * Math.PI) * len * 0.09;
      const a = (this.rand() - 0.5) * 2 * env, b = (this.rand() - 0.5) * 2 * env;
      const x = from.x + (to.x - from.x) * f + side.x * a + up.x * b;
      const y = from.y + (to.y - from.y) * f + side.y * a + up.y * b;
      const z = from.z + (to.z - from.z) * f + side.z * a + up.z * b;
      const o = off + (i - 1) * 6;
      this.boltPos[o] = px; this.boltPos[o + 1] = py; this.boltPos[o + 2] = pz;
      this.boltPos[o + 3] = x; this.boltPos[o + 4] = y; this.boltPos[o + 5] = z;
      px = x; py = y; pz = z;
    }
  }

  update(f: RiftFrame) {
    const open = f.open;
    this.riftMat.uniforms.uTime.value = f.t;
    this.riftMat.uniforms.uOpen.value = open;
    this.riftMat.uniforms.uStrength.value = f.strength;
    this.riftMat.uniforms.uFlash.value = f.flash;

    // the tear faces the camera, its long side across the line between the worlds
    const size = 1.4 + 1.6 * (f.strength / 100);
    this.rift.visible = this.halo.visible = open > 0.001;
    this.rift.quaternion.copy(f.camera.quaternion);
    this.halo.quaternion.copy(f.camera.quaternion);
    // rotate in screen space so the slit is perpendicular to the projected axis
    const ax = this.v.copy(f.axis).transformDirection(f.camera.matrixWorldInverse);
    const roll = Math.atan2(ax.y, ax.x);
    this.q.setFromAxisAngle(this.v2.set(0, 0, 1), roll);
    this.rift.quaternion.multiply(this.q);
    this.rift.scale.set(size * 1.1, size * 1.6, 1);
    this.halo.scale.setScalar(size * 3.2);

    // stabilization field
    this.fieldMat.uniforms.uField.value = f.field;
    this.field.visible = f.field > 0.01;
    this.field.scale.setScalar(1.25 + 0.1 * Math.sin(f.t * 3));

    // lightning, regenerated ~14×/s (slower with reduced motion), flickering
    this.boltTimer -= f.dt;
    if (this.boltTimer <= 0 && f.lightning > 0.01) {
      this.boltTimer = f.reducedMotion ? 0.25 : 0.07;
      for (let k = 0; k < BOLTS; k++) {
        const toB = k % 2 === 1;
        const world = toB ? f.b : f.a;
        const r = (toB ? f.scaleB : f.scaleA) * 1.02;
        // land on the face of the world turned towards the rift, spread a little
        const target = this.s.copy(world).multiplyScalar(-1).normalize();
        target.x += (this.rand() - 0.5) * 0.9; target.y += (this.rand() - 0.5) * 0.9; target.z += (this.rand() - 0.5) * 0.6;
        target.normalize().multiplyScalar(r).add(world);
        const to = target.clone();
        const from = new THREE.Vector3((this.rand() - 0.5) * 0.3, (this.rand() - 0.5) * 0.8, 0);
        if (k === BOLTS - 1) {
          // one long arc straight between the worlds
          from.copy(f.a).add(this.v.copy(f.b).sub(f.a).normalize().multiplyScalar(f.scaleA));
          to.copy(f.b).add(this.v.copy(f.a).sub(f.b).normalize().multiplyScalar(f.scaleB));
        }
        this.bolt(from, to, k);
      }
      (this.bolts.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      this.boltMat.opacity = f.lightning * (0.45 + 0.55 * this.rand());
    }
    if (f.lightning <= 0.01) this.boltMat.opacity = 0;
    this.bolts.visible = this.boltMat.opacity > 0.01;
    this.boltMat.color.setRGB(1, 0.3 + 0.4 * f.flash, 0.45 + 0.3 * f.flash);

    // fragments
    let n = 0;
    this.hitIds.length = 0;
    for (const fr of f.fragments) {
      if (!fr.alive || n >= MAX_FRAGMENTS) continue;
      const spin = f.t * (1.3 + (fr.id % 3) * 0.4) + fr.id;
      this.q.setFromEuler(new THREE.Euler(spin, spin * 0.7, spin * 0.3));
      const pulse = 1 + 0.12 * Math.sin(f.t * 6 + fr.id);
      this.m4.compose(fr.pos, this.q, this.s.set(pulse, pulse * 1.6, pulse));
      this.shards.setMatrixAt(n, this.m4);
      this.m4.compose(fr.pos, this.q.identity(), this.s.set(1, 1, 1));
      this.shardHits.setMatrixAt(n, this.m4);
      this.hitIds[n] = fr.id;
      const gl = this.glows[n];
      gl.visible = true;
      gl.position.copy(fr.pos);
      gl.scale.setScalar(0.55 + 0.12 * Math.sin(f.t * 8 + fr.id));
      n++;
    }
    for (let i = n; i < MAX_FRAGMENTS; i++) this.glows[i].visible = false;
    this.shards.count = n;
    this.shardHits.count = n;
    this.shards.instanceMatrix.needsUpdate = true;
    this.shardHits.instanceMatrix.needsUpdate = true;
    this.shardHits.computeBoundingSphere();

    // waves and bursts
    for (const w of this.waves) {
      if (!w.live) continue;
      w.age += f.dt;
      const k = w.age / w.life;
      if (k >= 1) {
        w.live = false;
        w.mesh.visible = false;
        continue;
      }
      w.mesh.scale.setScalar(0.2 + w.size * (1 - Math.pow(1 - k, 3)));
      w.mat.opacity = (1 - k) * 0.85;
    }
    for (const b of this.bursts) {
      if (!b.live) continue;
      b.age += f.dt;
      if (b.age > 1.2) {
        b.live = false;
        b.points.visible = false;
        continue;
      }
      const drag = Math.exp(-f.dt * 1.6);
      for (let i = 0; i < BURST_PARTICLES * 3; i++) {
        b.vel[i] *= drag;
        b.pos[i] += b.vel[i] * f.dt;
      }
      (b.points.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }
    this.burstMat.opacity = 1;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.shardGeo.dispose();
    this.waveGeo.dispose();
    this.glowTex.dispose();
  }
}
