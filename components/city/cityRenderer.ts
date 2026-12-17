// Owns every GPU resource of one city stage and keeps it in step with CityModel. Also builds the
// SandboxSceneApi the sandbox UI drives (same interface as the planet stage). Driven by method calls
// from CityStage, so React state holders are never mutated directly.

import * as THREE from "three";
import type { FxEvent } from "@/components/scene/effects/EffectsEngine";
import type { SandboxSceneApi } from "@/components/scene/effects/SandboxEffects";
import { isWater } from "@/sandbox/city/sectorLayout";
import { cityToDir, dirToCity, radiusToMetres, uvToCity } from "@/sandbox/city/cityFrame";
import type { CityModel } from "@/sandbox/city/cityModel";
import { makeBuildings, writeBuildings } from "./cityBuildings";
import { CityFx } from "./cityFx";
import { encodeDamage, makeDamageTexture, makeGroundMaterial, paintBaseMap } from "./cityGround";

export const SUN = new THREE.Vector3(-0.75, 0.42, 0.35).normalize(); // low, warm, from the west: dusk over the city
/** Camera offset from the target at the default view (tilted top-down, looking north up Spine Road). */
export const VIEW = new THREE.Vector3(-246, 923, 1156);

export class CityRenderer {
  readonly groundGeo: THREE.PlaneGeometry;
  /** Land beyond the zone (a frame with the zone cut out, so craters are never covered). */
  readonly outerGeo: THREE.ShapeGeometry;
  readonly groundMaterial: THREE.MeshStandardMaterial;
  readonly buildings: THREE.InstancedMesh;
  readonly trees: THREE.InstancedMesh;
  readonly water: THREE.ShaderMaterial;
  readonly lakes: THREE.BufferGeometry[];
  readonly fxRoot: THREE.Group;
  readonly centre: { cx: number; cz: number };
  readonly api: SandboxSceneApi;
  private base: THREE.CanvasTexture;
  private dmg: { tex: THREE.DataTexture; data: Uint8Array };
  private groundUniforms: { uTime: { value: number } };
  private buildingState: THREE.InstancedBufferAttribute;
  private buildingUniforms: { uTime: { value: number } };
  private fx: CityFx;
  private listener: (e: FxEvent) => void = () => {};
  private seen = { version: -1, groundAt: 0, treesAt: 0, groundVersion: -1, treesVersion: -1 };

  constructor(private model: CityModel, high: boolean) {
    const L = model.layout;
    const { x0, x1, z0, z1 } = L.bounds;
    const W = x1 - x0, H = z1 - z0;
    this.centre = { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
    this.base = paintBaseMap(L);
    this.dmg = makeDamageTexture();
    const g = makeGroundMaterial(this.base, this.dmg.tex, { w: W, h: H });
    this.groundMaterial = g.material;
    this.groundUniforms = g.uniforms;
    this.groundGeo = new THREE.PlaneGeometry(W, H, 255, 255);
    const outer = new THREE.Shape([new THREE.Vector2(-8000, -8000), new THREE.Vector2(8000, -8000), new THREE.Vector2(8000, 8000), new THREE.Vector2(-8000, 8000)]);
    outer.holes.push(new THREE.Path([new THREE.Vector2(x0, -z0), new THREE.Vector2(x0, -z1), new THREE.Vector2(x1, -z1), new THREE.Vector2(x1, -z0)]));
    this.outerGeo = new THREE.ShapeGeometry(outer);
    this.outerGeo.rotateX(-Math.PI / 2);

    const b = makeBuildings(L, high);
    this.buildings = b.mesh;
    this.buildingState = b.state;
    this.buildingUniforms = b.uniforms;
    writeBuildings(this.buildings, this.buildingState, model, null);

    this.trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1 }), L.trees.length);
    this.trees.castShadow = high;
    this.trees.frustumCulled = false;

    this.water = new THREE.ShaderMaterial({
      fog: true,
      uniforms: { uTime: { value: 0 }, uDamage: { value: this.dmg.tex }, uBounds: { value: new THREE.Vector4(x0, z0, W, H) }, ...THREE.UniformsLib.fog },
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        varying vec3 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vec4 mvPosition = viewMatrix * w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        uniform float uTime; uniform sampler2D uDamage; uniform vec4 uBounds; varying vec3 vW;
        void main() {
          vec2 uv = (vW.xz - uBounds.xy) / uBounds.zw;
          vec4 d = texture2D(uDamage, uv);
          vec3 view = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(view.y, 0.0), 3.0);
          float rip = sin(vW.x * 0.08 + uTime * 0.7) * sin(vW.z * 0.07 - uTime * 0.5);
          vec3 col = mix(vec3(0.004, 0.012, 0.02), vec3(0.05, 0.045, 0.07), fres) + vec3(0.6, 0.35, 0.2) * smoothstep(0.85, 1.0, rip) * 0.08;
          col = mix(col, vec3(0.75, 0.86, 0.94), smoothstep(0.05, 0.5, d.b)); // frozen lake
          col += vec3(1.0, 0.4, 0.1) * d.a * 0.8;                            // boiling under lava
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.lakes = L.areas
      .filter((a) => a.kind === "water")
      .map((a) => {
        const geo = new THREE.ShapeGeometry(new THREE.Shape(a.pts.map(([x, z]) => new THREE.Vector2(x, -z))), 8);
        geo.rotateX(-Math.PI / 2);
        return geo;
      });

    this.fx = new CityFx((e) => this.listener(e), !high);
    this.fxRoot = this.fx.root;
    this.updateTrees();
    encodeDamage(model, this.dmg.data, this.dmg.tex);
    this.api = this.makeApi();
  }

  setFxListener(fn: (e: FxEvent) => void) {
    this.listener = fn;
  }

  setShakeTarget(o: THREE.Object3D) {
    this.fx.setShakeTarget(o);
  }

  frame(dt: number, timeScale: number, camera: THREE.Camera, viewportH: number) {
    const simDt = dt * timeScale;
    this.fx.update(dt, simDt, camera, viewportH);
    this.groundUniforms.uTime.value += simDt;
    this.buildingUniforms.uTime.value += dt;
    this.water.uniforms.uTime.value += dt;
    const sv = this.seen;
    const m = this.model;
    if (m.version !== sv.version) {
      sv.version = m.version;
      const dirty = m.drainDirty();
      if (dirty.length) writeBuildings(this.buildings, this.buildingState, m, dirty);
    }
    const now = performance.now();
    if (sv.groundVersion !== m.version && now - sv.groundAt > 70) {
      sv.groundVersion = m.version;
      sv.groundAt = now;
      encodeDamage(m, this.dmg.data, this.dmg.tex);
    }
    if (sv.treesVersion !== m.version && now - sv.treesAt > 350) {
      sv.treesVersion = m.version;
      sv.treesAt = now;
      this.updateTrees();
    }
  }

  private updateTrees() {
    const L = this.model.layout;
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    L.trees.forEach((t, i) => {
      const g = this.model.groundAt(t.x, t.z);
      const gone = g.depth > 3 || g.char > 0.75;
      const k = gone ? 0.0001 : t.s;
      p.set(t.x, k * 1.05 + 1.5 - Math.max(0, g.depth), t.z);
      s.set(k, k * 1.15, k);
      mat.compose(p, q, s);
      this.trees.setMatrixAt(i, mat);
      if (g.ice > 0.3) c.setRGB(0.75, 0.85, 0.92);
      else if (g.char > 0.25) c.setRGB(0.09, 0.07, 0.05);
      else c.setRGB(0.12 + ((i * 37) % 10) * 0.006, 0.2 + ((i * 53) % 10) * 0.008, 0.1);
      this.trees.setColorAt(i, c);
    });
    this.trees.instanceMatrix.needsUpdate = true;
    if (this.trees.instanceColor) this.trees.instanceColor.needsUpdate = true;
  }

  private makeApi(): SandboxSceneApi {
    const fx = this.fx;
    const L = this.model.layout;
    const { x0, x1, z0, z1 } = L.bounds;
    return {
      setDefences() {}, // the city has no planetary defences
      launchAsteroid(id, dir, radius, onImpact) {
        const { x, z } = dirToCity(dir);
        const r = radiusToMetres(radius);
        return fx.launch(x, z, r, false, () => {
          fx.impact(x, z, r, false, isWater(x, z));
          onImpact({ id, dir, outcome: "surface", scale: 1 });
        });
      },
      launchShower(_id, plan, radius, onImpact) {
        plan.forEach((m, i) => {
          fx.schedule(m.delay, () => {
            const c = dirToCity(m.dir);
            const r = radiusToMetres(radius) * m.size;
            const land = () => {
              fx.impact(c.x, c.z, r, true, isWater(c.x, c.z));
              onImpact(i, m.dir, { id: `${i}`, dir: m.dir, outcome: "surface", scale: 1 });
            };
            if (!fx.launch(c.x, c.z, r, true, land, m.size)) land();
          });
        });
      },
      freeze(dir, radius) {
        const { x, z } = dirToCity(dir);
        fx.freeze(x, z, radiusToMetres(radius));
        return 0;
      },
      laserStart(o) {
        if (fx.laser) return false;
        const { x, z } = dirToCity(o.dir);
        fx.startLaser({
          x, z, tx: x, tz: z, intensity: o.intensity, elapsed: 0, maxSeconds: o.maxSeconds,
          onSustain: (s, lx, lz) => o.onSustain(s, cityToDir(lx, lz)),
          onEnd: o.onEnd,
        });
        return true;
      },
      laserAim(dir) {
        if (!fx.laser || !dir) return;
        const { x, z } = dirToCity(dir);
        fx.laser.tx = Math.max(x0, Math.min(x1, x));
        fx.laser.tz = Math.max(z0, Math.min(z1, z));
      },
      laserStop() {
        fx.stopLaser("release");
      },
      startBlackHole(o) {
        if (fx.blackHole) return false;
        const { x, z } = dirToCity(o.dir);
        fx.startBlackHole({ x, z, intensity: o.intensity, duration: o.duration, t: 0, onSustain: (s, bx, bz) => o.onSustain(s, cityToDir(bx, bz)) });
        return true;
      },
      startMeltdown(o) {
        if (fx.meltdown) return false;
        const { x, z } = dirToCity(o.dir);
        fx.startMeltdown({ x, z, intensity: o.intensity, duration: o.duration, t: 0, onSustain: (s, mx, mz) => o.onSustain(s, cityToDir(mx, mz)) });
        return true;
      },
      destroy() {},
      showRemnant() {},
      setIntegrity() {},
      setFxSettings(s) {
        fx.shakeScale = s.shake;
        fx.flashScale = s.flash;
      },
      classifySurface(uv) {
        const c = uvToCity(uv);
        return isWater(c.x, c.z) ? "ocean" : "land";
      },
      reset() {
        fx.reset();
      },
      stats() {
        return { ...fx.stats(), craters: 0, burns: 0, freezes: 0, destroyed: false, emissionScale: 1, simTime: fx.simTime };
      },
      facing(dLat = 0, dLon = 0) {
        return cityToDir(L.anchor.x + dLon * 100, L.anchor.z - dLat * 100);
      },
    };
  }

  dispose() {
    this.base.dispose();
    this.dmg.tex.dispose();
    this.groundMaterial.dispose();
    this.groundGeo.dispose();
    this.outerGeo.dispose();
    this.buildings.geometry.dispose();
    (this.buildings.material as THREE.Material).dispose();
    this.trees.geometry.dispose();
    (this.trees.material as THREE.Material).dispose();
    this.water.dispose();
    this.lakes.forEach((g) => g.dispose());
    this.fx.dispose();
  }
}
