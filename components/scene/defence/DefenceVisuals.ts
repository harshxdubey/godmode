// 3D visuals of the Conquest planetary defences (display only; the rules live in sandbox/defences.ts).
//   • energy shield: translucent cellular bubble — ripples where hit, cracks as it weakens, shatters cell
//     by cell on collapse, re-forms from the poles; gold plates while the kinetic deflector is up; tinted
//     by the power the planet is adapting to;
//   • heat sink: a blue coolant glow hugging the surface;
//   • orbital satellites: bodies with solar panels on their orbits, a ready light, a red beam when they
//     intercept a rock, an explosion when destroyed;
//   • luminous rings (level 3), with the planet's shadow across them; they shatter in the final destruction.
// Everything is created once and updated in place every frame (no allocation per frame).

import * as THREE from "three";
import type { SandboxPowerId } from "@/sandbox/registry";
import { LEVEL_DEFENCES, SATELLITE_ORBIT, isActive, satelliteDir, type DefenceState } from "@/sandbox/defences";
import { INTERCEPT_RADIUS, SHIELD_RADIUS } from "../effects/fxUtils";
import { SUN_DIR } from "../Earth";
import { PLANET_LOOKS, type PlanetKind } from "../planetLooks";

const MAX_HITS = 8;

const POWER_TINT: Record<SandboxPowerId, string> = {
  asteroid: "#ffb36b", meteor_shower: "#ff8a5c", black_hole: "#b48cff", laser: "#ff4d6d", freeze: "#bfe8ff", core_meltdown: "#ff6a2a",
};

const shieldVertex = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    vLocal = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const shieldFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uTint;
  uniform float uTintAmt;
  uniform float uStrength;
  uniform float uVisible;
  uniform float uCollapse;
  uniform float uForm;
  uniform float uDeflect;
  uniform float uTime;
  uniform vec4 uHits[${MAX_HITS}];
  uniform vec3 uHitCol[${MAX_HITS}];
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vView;

  vec3 hash3(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return fract(sin(p) * 43758.5453);
  }
  // 3D cellular noise: x = distance to the nearest cell border, y = cell id
  vec2 cells(vec3 p) {
    vec3 ip = floor(p), fp = fract(p);
    float f1 = 8.0, f2 = 8.0, id = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(float(x), float(y), float(z));
      vec3 h = hash3(ip + g);
      float d = length(g + h - fp);
      if (d < f1) { f2 = f1; f1 = d; id = h.x; } else if (d < f2) { f2 = d; }
    }
    return vec2(f2 - f1, id);
  }
  float n3(vec3 p) { return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }

  void main() {
    vec3 n = normalize(vLocal);
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 2.2);
    vec2 c = cells(n * 13.0);
    float edge = smoothstep(0.045, 0.0, c.x);
    vec3 col = mix(uColor, uTint, uTintAmt);

    // collapse: cells drop out one by one with a bright last flicker
    float gone = step(c.y, uCollapse * 1.05);
    float dying = smoothstep(0.12, 0.0, abs(c.y - uCollapse)) * step(0.001, uCollapse) * (1.0 - step(0.999, uCollapse));
    // re-forming from the poles
    float form = smoothstep(1.0 - uForm * 1.1, 1.05 - uForm * 1.1, abs(n.y));

    // mostly invisible face-on, a glassy rim at the limb, faint cell borders
    float a = (0.012 + rim * 0.42) + edge * (0.035 + 0.3 * rim);
    // cracks as the shield weakens
    float weak = 1.0 - uStrength;
    float crackN = cells(n * 3.5 + 7.0).x;
    float crack = smoothstep(0.035, 0.0, crackN) * smoothstep(0.25, 0.85, weak);
    vec3 outc = col * a + vec3(1.0, 0.92, 0.85) * crack * (0.9 + 0.3 * sin(uTime * 7.0 + c.y * 40.0));
    // kinetic deflector: gold plates
    // gold plates: bright cell borders and a warm rim, the planet stays visible through them
    outc += vec3(1.0, 0.78, 0.35) * uDeflect * (edge * 0.38 + 0.012 + rim * 0.22);
    // ripples where hits landed
    for (int i = 0; i < ${MAX_HITS}; i++) {
      vec4 h = uHits[i];
      if (h.w < 0.0 || h.w > 2.5) continue;
      float d = acos(clamp(dot(n, normalize(h.xyz)), -1.0, 1.0));
      float ring = exp(-pow((d - h.w * 1.1) / 0.05, 2.0)) * exp(-h.w * 1.8);
      float core = exp(-d * d * 120.0) * exp(-h.w * 5.0);
      outc += uHitCol[i] * (ring * (0.35 + edge * 2.0) * 1.3 + core * 2.2);
    }
    outc += vec3(1.0) * dying * 1.5;
    float vis = uVisible * (1.0 - gone) * form * (0.55 + 0.45 * uStrength);
    gl_FragColor = vec4(outc * vis, 1.0);
  }
`;

const glowFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAmt;
  uniform float uTime;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 1.6);
    float vent = 0.6 + 0.4 * sin(vLocal.y * 30.0 + uTime * 3.0) * sin(vLocal.x * 24.0 - uTime * 2.0);
    gl_FragColor = vec4(uColor * uAmt * (0.08 + rim * 0.9) * vent, 1.0);
  }
`;

const ringVertex = /* glsl */ `
  varying vec3 vWorld;
  varying float vR;
  varying float vA;
  void main() {
    vR = length(position.xy);
    vA = atan(position.y, position.x);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const ringFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uCenter;
  uniform float uInner;
  uniform float uOuter;
  uniform float uShatter;
  uniform float uTime;
  varying vec3 vWorld;
  varying float vR;
  varying float vA;
  float h1(float x) { return fract(sin(x * 91.17) * 43758.5453); }
  float bands(float t) {
    float s = 0.0;
    s += 0.55 * (0.5 + 0.5 * sin(t * 40.0));
    s += 0.3 * (0.5 + 0.5 * sin(t * 113.0 + 1.3));
    s += 0.25 * h1(floor(t * 160.0));
    return s;
  }
  void main() {
    float t = (vR - uInner) / (uOuter - uInner);
    if (t < 0.0 || t > 1.0) discard;
    float b = bands(t);
    float gap = smoothstep(0.43, 0.45, t) * (1.0 - smoothstep(0.5, 0.52, t)); // a dark division
    float edgeFade = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.88, 1.0, t));
    vec3 inner = vec3(0.55, 0.85, 1.0), outer = vec3(0.78, 0.45, 1.0);
    vec3 col = mix(inner, outer, t) * (0.35 + 0.9 * b);
    // the planet's shadow across the ring
    vec3 p = vWorld - uCenter;
    float along = dot(p, uSun);
    float off = length(p - along * uSun);
    float shadow = (along < 0.0 && off < 1.0) ? 0.18 : 1.0;
    float a = edgeFade * (1.0 - gap * 0.85) * (0.25 + 0.55 * b) * shadow;
    // shatter: segments break away
    float seg = h1(floor((vA + 3.1416) * 24.0) + floor(t * 6.0) * 7.0);
    a *= step(uShatter * 1.1, seg) * (1.0 - uShatter * 0.6);
    gl_FragColor = vec4(col * a * 1.25, 1.0);
  }
`;

interface Sat {
  group: THREE.Group;
  light: THREE.Mesh;
  boom: THREE.Mesh;
  boomAge: number;
  beam: THREE.Line;
  beamAge: number;
  alive: boolean;
}

export class DefenceVisuals {
  readonly root = new THREE.Group();
  private local = new THREE.Group(); // follows the planet surface's rotation (planet-local frame)
  private shield: THREE.Mesh;
  private shieldMat: THREE.ShaderMaterial;
  private glow: THREE.Mesh;
  private glowMat: THREE.ShaderMaterial;
  private rings: THREE.Mesh | null = null;
  private ringMat: THREE.ShaderMaterial | null = null;
  private ringGroup = new THREE.Group();
  private sats: Sat[] = [];
  private disposables: { dispose(): void }[] = [];
  private lastSeq = 0;
  private hitIdx = 0;
  private strength = 1;
  private collapse = 0;
  private collapsing = false;
  private form = 1;
  private deflect = 0;
  private heat = 0;
  private tintAmt = 0;
  private tint = new THREE.Color();
  private shatter = 0;
  private q = new THREE.Quaternion();
  private hasShield: boolean;

  constructor(planet: PlanetKind, level: 1 | 2 | 3) {
    const cfg = LEVEL_DEFENCES[level];
    this.hasShield = !!cfg && cfg.shieldMax > 0;
    this.root.add(this.local);
    const noRay = () => null;

    const sphere = new THREE.SphereGeometry(SHIELD_RADIUS, 96, 64);
    this.disposables.push(sphere);
    this.shieldMat = new THREE.ShaderMaterial({
      vertexShader: shieldVertex,
      fragmentShader: shieldFragment,
      uniforms: {
        uColor: { value: new THREE.Color(planet === "alien" ? "#7fd8ff" : "#6fe3ff") },
        uTint: { value: new THREE.Color("#ffffff") },
        uTintAmt: { value: 0 },
        uStrength: { value: 1 },
        uVisible: { value: this.hasShield ? 1 : 0 },
        uCollapse: { value: 0 },
        uForm: { value: 1 },
        uDeflect: { value: 0 },
        uTime: { value: 0 },
        uHits: { value: Array.from({ length: MAX_HITS }, () => new THREE.Vector4(0, 1, 0, -1)) },
        uHitCol: { value: Array.from({ length: MAX_HITS }, () => new THREE.Color("#8fe3ff")) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(this.shieldMat);
    this.shield = new THREE.Mesh(sphere, this.shieldMat);
    this.shield.raycast = noRay; // taps go through to the planet
    this.shield.visible = this.hasShield;
    this.local.add(this.shield);

    const g2 = new THREE.SphereGeometry(1.035, 64, 48);
    this.disposables.push(g2);
    this.glowMat = new THREE.ShaderMaterial({
      vertexShader: shieldVertex,
      fragmentShader: glowFragment,
      uniforms: { uColor: { value: new THREE.Color("#5fb8ff") }, uAmt: { value: 0 }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(this.glowMat);
    this.glow = new THREE.Mesh(g2, this.glowMat);
    this.glow.raycast = noRay;
    this.glow.visible = false;
    this.local.add(this.glow);

    // satellites
    const n = cfg?.satellites ?? 0;
    if (n > 0) {
      const bodyG = new THREE.BoxGeometry(0.03, 0.022, 0.022);
      const panelG = new THREE.PlaneGeometry(0.075, 0.026);
      const lightG = new THREE.SphereGeometry(0.008, 10, 8);
      const boomG = new THREE.SphereGeometry(0.05, 16, 12);
      const bodyM = new THREE.MeshStandardMaterial({ color: "#d9dde3", metalness: 0.7, roughness: 0.35 });
      const panelM = new THREE.MeshStandardMaterial({ color: "#1b2a6b", emissive: "#233a9a", emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide });
      const beamG = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      this.disposables.push(bodyG, panelG, lightG, boomG, bodyM, panelM);
      for (let i = 0; i < n; i++) {
        const group = new THREE.Group();
        const body = new THREE.Mesh(bodyG, bodyM);
        const p1 = new THREE.Mesh(panelG, panelM);
        const p2 = new THREE.Mesh(panelG, panelM);
        p1.position.x = 0.055;
        p2.position.x = -0.055;
        const lightM = new THREE.MeshBasicMaterial({ color: "#7dffb0", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        const light = new THREE.Mesh(lightG, lightM);
        light.position.y = 0.016;
        group.add(body, p1, p2, light);
        for (const m of [body, p1, p2, light]) m.raycast = noRay;
        const boomM = new THREE.MeshBasicMaterial({ color: "#ffb070", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        const boom = new THREE.Mesh(boomG, boomM);
        boom.visible = false;
        boom.raycast = noRay;
        const beamM = new THREE.LineBasicMaterial({ color: "#ff6a4a", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        const beam = new THREE.Line(beamG.clone(), beamM);
        beam.visible = false;
        beam.frustumCulled = false;
        this.disposables.push(lightM, boomM, beamM, beam.geometry);
        this.local.add(group, boom, beam);
        this.sats.push({ group, light, boom, boomAge: -1, beam, beamAge: -1, alive: true });
      }
      beamG.dispose();
    }

    // luminous rings (level 3 world)
    if (PLANET_LOOKS[planet].rings) {
      const inner = 1.55, outer = 2.45;
      const rg = new THREE.RingGeometry(inner, outer, 192, 1);
      this.ringMat = new THREE.ShaderMaterial({
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        uniforms: {
          uSun: { value: SUN_DIR.clone() }, uCenter: { value: new THREE.Vector3() }, uInner: { value: inner }, uOuter: { value: outer },
          uShatter: { value: 0 }, uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      this.disposables.push(rg, this.ringMat);
      this.rings = new THREE.Mesh(rg, this.ringMat);
      this.rings.raycast = noRay;
      this.rings.rotation.x = -Math.PI / 2 + 0.08;
      this.ringGroup.rotation.z = THREE.MathUtils.degToRad(PLANET_LOOKS[planet].tiltDeg);
      this.ringGroup.add(this.rings);
      this.root.add(this.ringGroup);
    }
  }

  /** Per frame. `surface` = the rotating planet mesh; `time` = simulation seconds; `destroyed` = planet gone. */
  update(def: DefenceState | null, time: number, realDt: number, surface: THREE.Object3D | null, destroyed: boolean) {
    const dt = Math.min(realDt, 0.1);
    if (surface) {
      surface.getWorldQuaternion(this.q);
      this.local.quaternion.copy(this.q);
    }
    if (this.ringMat && this.rings) {
      this.rings.getWorldPosition(this.ringMat.uniforms.uCenter.value);
      this.shatter = destroyed ? Math.min(1, this.shatter + dt * 0.45) : Math.max(0, this.shatter - dt * 2);
      this.ringMat.uniforms.uShatter.value = this.shatter;
      this.ringGroup.scale.setScalar(1 + this.shatter * 0.5);
      this.ringMat.uniforms.uTime.value = time;
    }
    const u = this.shieldMat.uniforms;
    u.uTime.value = time;
    if (!def) {
      this.shield.visible = false;
      this.glow.visible = false;
      return;
    }
    if (def.seq < this.lastSeq) this.resetAnims(); // a new attempt
    // ---- events since last frame ----
    for (const e of def.events) {
      if (e.seq <= this.lastSeq) continue;
      switch (e.type) {
        case "shield_hit":
          this.addHit(e.dir, e.power === "freeze" ? "#e6f6ff" : e.power === "laser" ? "#ff8aa0" : "#8fe3ff");
          break;
        case "deflect":
          this.addHit(e.dir, "#ffd27a");
          break;
        case "shield_collapse":
          this.collapsing = true;
          break;
        case "shield_restore":
          this.collapsing = false;
          this.collapse = 0;
          this.form = 0;
          break;
        case "intercept": {
          const s = this.sats[e.satellite];
          if (s) {
            const pos = s.beam.geometry.attributes.position as THREE.BufferAttribute;
            const sp = s.group.position;
            const tp = new THREE.Vector3(...e.dir).normalize().multiplyScalar(INTERCEPT_RADIUS);
            pos.setXYZ(0, sp.x, sp.y, sp.z);
            pos.setXYZ(1, tp.x, tp.y, tp.z);
            pos.needsUpdate = true;
            s.beamAge = 0;
          }
          break;
        }
        case "satellite_destroyed": {
          const s = this.sats[e.satellite];
          if (s) {
            s.alive = false;
            s.boom.position.copy(s.group.position);
            s.boomAge = 0;
          }
          break;
        }
      }
    }
    this.lastSeq = def.seq;

    // ---- shield ----
    const frac = def.shieldMax > 0 ? def.shield / def.shieldMax : 0;
    this.strength += (frac - this.strength) * Math.min(1, dt * 4);
    if (this.collapsing) this.collapse = Math.min(1, this.collapse + dt * 0.9);
    this.form = Math.min(1, this.form + dt * 0.7);
    this.deflect += ((isActive(def, "kinetic_deflector", def.t) ? 1 : 0) - this.deflect) * Math.min(1, dt * 5);
    this.heat += ((isActive(def, "heat_sink", def.t) ? 1 : 0) - this.heat) * Math.min(1, dt * 3);
    // tint toward the power the planet is most adapted to
    let best: SandboxPowerId | null = null, bv = 0.12;
    for (const p of Object.keys(def.resist) as SandboxPowerId[]) if (def.resist[p] > bv) { bv = def.resist[p]; best = p; }
    if (best) this.tint.set(POWER_TINT[best]);
    this.tintAmt += ((best ? Math.min(0.75, bv) : 0) - this.tintAmt) * Math.min(1, dt * 2);
    const showShield = this.hasShield && !destroyed && (def.shield > 0 || this.collapse < 1);
    this.shield.visible = showShield;
    u.uStrength.value = def.shield > 0 ? this.strength : 0.15;
    u.uCollapse.value = def.shield > 0 ? 0 : this.collapse;
    u.uForm.value = this.form;
    u.uDeflect.value = this.deflect;
    u.uTint.value.copy(this.tint);
    u.uTintAmt.value = this.tintAmt;
    if (this.deflect > 0.01 && def.shield <= 0) {
      // the deflector projects its plates even with the shield down
      this.shield.visible = !destroyed;
      u.uCollapse.value = 0;
      u.uStrength.value = 0.3;
    }
    const hits = u.uHits.value as THREE.Vector4[];
    for (const h of hits) if (h.w >= 0) h.w += dt;
    this.glow.visible = this.heat > 0.01 && !destroyed;
    this.glowMat.uniforms.uAmt.value = this.heat;
    this.glowMat.uniforms.uTime.value = time;

    // ---- satellites ----
    const now = performance.now() * 0.001;
    this.sats.forEach((s, i) => {
      const st = def.satellites[i];
      s.alive = !!st?.alive && !destroyed;
      s.group.visible = s.alive;
      if (s.alive) {
        const d = satelliteDir(i, time);
        s.group.position.set(d[0], d[1], d[2]).multiplyScalar(SATELLITE_ORBIT);
        s.group.lookAt(0, 0, 0);
        const ready = st.readyAt <= def.t;
        const m = s.light.material as THREE.MeshBasicMaterial;
        m.color.set(ready ? "#7dffb0" : "#ff6a4a");
        m.opacity = ready ? 0.6 + 0.4 * Math.sin(now * 4 + i) : 0.35;
      }
      if (s.boomAge >= 0) {
        s.boomAge += dt;
        const k = s.boomAge / 0.9;
        s.boom.visible = k < 1;
        s.boom.scale.setScalar(0.3 + k * 2.2);
        (s.boom.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
        if (k >= 1) s.boomAge = -1;
      }
      if (s.beamAge >= 0) {
        s.beamAge += dt;
        s.beam.visible = s.beamAge < 0.35;
        (s.beam.material as THREE.LineBasicMaterial).opacity = Math.max(0, 1 - s.beamAge / 0.35);
        if (s.beamAge >= 0.35) s.beamAge = -1;
      }
    });
  }

  private addHit(dir: [number, number, number], color: string) {
    const u = this.shieldMat.uniforms;
    const i = this.hitIdx++ % MAX_HITS;
    (u.uHits.value as THREE.Vector4[])[i].set(dir[0], dir[1], dir[2], 0);
    (u.uHitCol.value as THREE.Color[])[i].set(color);
  }

  private resetAnims() {
    this.lastSeq = 0;
    this.collapse = 0;
    this.collapsing = false;
    this.form = 0;
    this.strength = 1;
    this.shatter = 0;
    for (const h of this.shieldMat.uniforms.uHits.value as THREE.Vector4[]) h.w = -1;
    for (const s of this.sats) { s.boomAge = -1; s.beamAge = -1; s.boom.visible = false; s.beam.visible = false; }
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
  }
}

/** Colour used in the HUD for a power's adaptive resistance (same as the shield tint). */
export function resistColor(p: SandboxPowerId): string {
  return POWER_TINT[p];
}
