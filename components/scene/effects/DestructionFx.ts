// Planet destruction sequence (plays once, when integrity first reaches 0):
//  0–2.6 s  rising instability: glowing cracks everywhere, growing rumble, eruptions on the surface
//  2.6 s    climax: major flash, expanding shockwave ring, fragment cloud (instanced debris that
//           drifts and hangs in space), huge fire burst
//  after    destroyed state: shattered dark remnant with glowing fissures, clouds gone, red sky
// An optimised approximation: the planet mesh is not physically split; the remnant look comes from
// the surface shader (uMeltState.w "shatter") plus pooled fragments. reset() restores everything.

import * as THREE from "three";
import type { EffectsEngine } from "./EffectsEngine";
import { radialTexture, rand } from "./fxUtils";

const BUILD_UP = 2.6;

const ringVertex = /* glsl */ `
  varying vec2 vP;
  void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const ringFragment = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vP;
  void main() {
    float r = length(vP);
    float band = exp(-pow((r - 0.96) / 0.03, 2.0)) + 0.35 * exp(-pow((r - 0.9) / 0.08, 2.0));
    gl_FragColor = vec4(vec3(1.0, 0.72, 0.42) * band, band * uOpacity);
  }
`;

export class DestructionFx {
  started = false;
  /** 0–1 crack glow / instability contribution. */
  instability = 0;
  private fx: EffectsEngine;
  private t = 0;
  private climaxed = false;
  private burstClock = 0;
  private ring: THREE.Mesh;
  private ringMat: THREE.ShaderMaterial;
  private bigFlash: THREE.Sprite;
  private flashTex: THREE.CanvasTexture;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(fx: EffectsEngine) {
    this.fx = fx;
    this.ringMat = new THREE.ShaderMaterial({
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      uniforms: { uOpacity: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 128, 1), this.ringMat);
    this.ring.visible = false;
    this.ring.renderOrder = 8;
    this.flashTex = radialTexture([[0, "rgba(255,255,255,1)"], [0.3, "rgba(255,244,225,0.85)"], [0.65, "rgba(255,170,90,0.25)"], [1, "rgba(255,120,40,0)"]]);
    this.bigFlash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }),
    );
    this.bigFlash.visible = false;
    this.bigFlash.renderOrder = 20;
    fx.group.add(this.ring, this.bigFlash);
  }

  /** Begin the sequence. Ignored if it already ran (no repeated destruction). */
  start() {
    if (this.started) return;
    this.started = true;
    this.t = 0;
    this.climaxed = false;
    this.fx.laser.stop("cancel");
    this.fx.blackHole.collapse();
    this.fx.meltdown.end();
    this.fx.emit("destruction_start");
  }

  /** Jump straight to the finished remnant (e.g. the stage was rebuilt after a quality change). */
  showRemnant() {
    this.started = true;
    this.climaxed = true;
    this.t = BUILD_UP + 10;
  }

  /**
   * Planet-local directions of the most damaged ground (from the permanent damage grid), so
   * eruptions and fragments come from the wounds rather than random places. Falls back to random.
   */
  private damagedDirs(count: number): THREE.Vector3[] {
    const grid = this.fx.damage.grid;
    const cands: { d: THREE.Vector3; s: number }[] = [];
    for (let i = 0; i < 700; i++) {
      const d = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
      cands.push({ d, s: grid.severityAt([d.x, d.y, d.z]) + Math.random() * 0.05 });
    }
    cands.sort((a, b) => b.s - a.s);
    return cands.slice(0, count).map((c) => c.d);
  }

  reset() {
    this.started = false;
    this.climaxed = false;
    this.instability = 0;
    this.t = 0;
    this.ring.visible = false;
    this.bigFlash.visible = false;
    const u = this.fx.damage.uniforms;
    u.uMeltState.value.w = 0;
    u.uFx.value.y = 1;
  }

  dispose() {
    this.ring.geometry.dispose();
    this.ringMat.dispose();
    (this.bigFlash.material as THREE.Material).dispose();
    this.flashTex.dispose();
  }

  update(dt: number, camera: THREE.Camera) {
    if (!this.started) return;
    const fx = this.fx;
    this.t += dt;
    const u = fx.damage.uniforms;

    if (this.t < BUILD_UP) {
      const k = this.t / BUILD_UP;
      this.instability = k;
      fx.addRumble(0.004 + 0.035 * k * k);
      this.burstClock += dt;
      if (dt > 0 && this.burstClock > 0.25 - 0.15 * k && fx.surface) {
        this.burstClock = 0;
        const local = this.damagedDirs(6)[Math.floor(rand(0, 6))];
        const p = fx.surfacePoint(local, fx.surface, this.tmp, 1.005);
        const n = this.tmp2.copy(p).normalize();
        fx.explosion(p, n, 0.35 + 0.4 * k);
      }
      return;
    }

    if (!this.climaxed) {
      this.climaxed = true;
      this.bigFlash.visible = this.ring.visible = true;
      fx.addShake(0.25, 0.22);
      // fragment cloud: chunks torn out of the most damaged regions, drifting outward and staying in space
      const chunks = Math.round(140 * Math.max(0.5, fx.emissionScale));
      const wounds = this.damagedDirs(24);
      const grid = fx.damage.grid;
      for (const w of wounds.slice(0, 10)) grid.erode([w.x, w.y, w.z], 0.32, 0.05); // the remnant is torn open there
      for (let i = 0; i < chunks; i++) {
        const w = wounds[i % wounds.length];
        const local = this.tmp2.copy(w).add(new THREE.Vector3(rand(-0.12, 0.12), rand(-0.12, 0.12), rand(-0.12, 0.12))).normalize();
        const p = fx.surface ? fx.surfacePoint(local, fx.surface, this.tmp, rand(0.96, 1.01)) : this.tmp.copy(local);
        const n = p.clone().normalize();
        n.multiplyScalar(rand(0.12, 0.5)).add(new THREE.Vector3(rand(-0.08, 0.08), rand(-0.08, 0.08), rand(-0.08, 0.08)));
        fx.spawnDebris(p, n, rand(0.012, 0.045), 1e6, 0); // stays within ~1.6 radii: a debris halo, not a screen-filling cloud
      }
      const fire = Math.round(500 * fx.emissionScale);
      for (let i = 0; i < fire; i++) {
        const n = this.tmp2.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
        const p = this.tmp.copy(n).multiplyScalar(1.01);
        n.multiplyScalar(rand(0.2, 1.4));
        fx.spawn(i % 3 === 0 ? 1 : 0, p, n, rand(0.8, 2.2), rand(0.06, 0.2));
      }
      fx.emit("destruction_climax");
    }

    const s = this.t - BUILD_UP;
    u.uMeltState.value.w = Math.min(1, s / 1.2);
    u.uFx.value.y = Math.max(0, 1 - s / 0.8);
    this.instability = 0.55 + 0.15 * Math.sin(fx.simTime * 3);
    fx.addRumble(Math.max(0, 0.02 * (1 - s / 3)));

    this.bigFlash.quaternion.copy(camera.quaternion);
    const fk = Math.min(1, s / 1.1);
    this.bigFlash.scale.setScalar(2 + 9 * Math.sqrt(fk));
    (this.bigFlash.material as THREE.SpriteMaterial).opacity = (1 - fk) * fx.flashScale;
    this.bigFlash.visible = fk < 1 && fx.flashScale > 0.01;

    const rk = Math.min(1, s / 2.4);
    this.ring.quaternion.copy(camera.quaternion);
    this.ring.scale.setScalar(1.15 + 9 * rk);
    this.ringMat.uniforms.uOpacity.value = (1 - rk) * (1 - rk);
    this.ring.visible = rk < 1;
  }
}
