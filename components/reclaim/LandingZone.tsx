"use client";

// Phase R2/R3: the Landing Zone, a rust desert outpost on Aether Prime under an alien dusk.
// The terrain is the same height function the physics uses, the ground is PBR (Poly Haven), and the sky is a
// procedural dusk gradient with a ringed gas giant. Fog, distant ridges, floating debris, the outpost models,
// the energy barrier, the conduits and the capture beacon make up the rest. The mission sim is stepped here,
// once per rendered frame, from the input ref the app fills in.

import { Environment, useTexture } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState, type RefObject, memo } from "react";
import * as THREE from "three";
import { Bloom } from "@/components/scene/effects/Bloom";
import {
  BARRIER_Z, BEACON, CONDUITS, DROPSHIP, OBSTACLES, SPAWN, TUNING, stepMission,
  type MissionInput, type MissionState,
} from "@/sandbox/reclaim/mission";
import { BOUNDS, corridorHalfWidth, fbm2, heightAt } from "@/sandbox/reclaim/terrain";
import { EnemyActor, MODEL, PlayerActor, Prop } from "./actors";
import { BoltRenderer, ShockwavePool, SparkSystem } from "./fx";
import { useGLTF } from "@react-three/drei";

export type StagePhase = "descent" | "play" | "extract";

export interface CameraControl {
  yaw: number;
  pitch: number;
}

export interface StageProps {
  sim: RefObject<MissionState>;
  input: RefObject<MissionInput>;
  cam: RefObject<CameraControl>;
  phase: StagePhase;
  paused: boolean;
  quality: "low" | "high";
  bloom: boolean;
  /** Dev-only time multiplier (automated checks in a throttled browser pane). */
  warp: RefObject<number>;
  onDescentDone: () => void;
  onExtractDone: () => void;
  onReady: () => void;
}

const SUN_DIR = new THREE.Vector3(-0.55, 0.32, -0.77).normalize();
const FOG = new THREE.Color("#6b3a35");

// ------------------------------------------------------------------ sky
const skyVert = /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
const skyFrag = /* glsl */ `
uniform vec3 uSun; varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir); float h = d.y;
  vec3 zenith = vec3(0.05, 0.04, 0.12), mid = vec3(0.32, 0.12, 0.20), horizon = vec3(0.95, 0.45, 0.30);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, zenith, smoothstep(0.18, 0.75, h));
  col = mix(col, vec3(0.42,0.23,0.21), smoothstep(0.02, -0.12, h));
  float s = max(dot(d, normalize(uSun)), 0.0);
  col += vec3(1.0, 0.62, 0.38) * pow(s, 8.0) * 0.55 + vec3(1.6, 1.2, 0.9) * pow(s, 900.0) * 6.0;
  // faint stars high up
  vec3 q = floor(d * 380.0); float star = fract(sin(dot(q, vec3(12.9898,78.233,37.719))) * 43758.5453);
  col += vec3(0.9) * step(0.9975, star) * smoothstep(0.35, 0.8, h);
  gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: { uSun: { value: SUN_DIR } }, side: THREE.BackSide, depthWrite: false, fog: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[900, 32, 16]} />
    </mesh>
  );
}

/** The ringed gas giant hanging over the canyon, and a small moon. */
const giantFrag = /* glsl */ `
varying vec3 vN; varying vec3 vP; uniform vec3 uSun;
void main(){
  float band = sin(vP.y * 9.0 + sin(vP.x * 3.0) * 0.6) * 0.5 + 0.5;
  vec3 col = mix(vec3(0.55, 0.32, 0.55), vec3(0.85, 0.6, 0.55), band);
  float l = max(dot(normalize(vN), normalize(uSun)), 0.0);
  gl_FragColor = vec4(pow(col * (0.08 + 0.9 * l) + vec3(0.25,0.1,0.2) * pow(1.0 - abs(normalize(vN).z), 3.0), vec3(2.2)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const giantVert = /* glsl */ `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(mat3(modelMatrix) * normal); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
function SkyBodies() {
  const mats = useMemo(() => ({
    giant: new THREE.ShaderMaterial({ vertexShader: giantVert, fragmentShader: giantFrag, uniforms: { uSun: { value: SUN_DIR } }, fog: false }),
    ring: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.42, 0.4), transparent: true, opacity: 0.16, side: THREE.DoubleSide, fog: false, depthWrite: false }),
    moon: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.75, 0.8), fog: false }),
  }), []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  return (
    <group>
      <group position={[330, 240, -760]} rotation={[0.35, 0.2, -0.32]}>
        <mesh material={mats.giant}>
          <sphereGeometry args={[120, 64, 48]} />
        </mesh>
        <mesh material={mats.ring} rotation={[Math.PI / 2.3, 0, 0]}>
          <ringGeometry args={[160, 240, 96]} />
        </mesh>
      </group>
      <mesh material={mats.moon} position={[-420, 260, -520]}>
        <sphereGeometry args={[14, 24, 16]} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ terrain
function Terrain({ quality }: { quality: "low" | "high" }) {
  const tex = useTexture({
    map: "/assets/reclaim/textures/cracked_red_ground_diff_1k.jpg",
    normalMap: "/assets/reclaim/textures/cracked_red_ground_nor_gl_1k.jpg",
    roughnessMap: "/assets/reclaim/textures/cracked_red_ground_rough_1k.jpg",
    rock: "/assets/reclaim/textures/aerial_rocks_02_diff_1k.jpg",
  });
  const gl = useThree((s) => s.gl);
  const { geo, mat } = useMemo(() => {
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    for (const [k, t] of Object.entries(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      t.colorSpace = k === "map" || k === "rock" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
    }
    const W = 200, D = 240, seg = quality === "high" ? 220 : 140;
    const g = new THREE.PlaneGeometry(W, D, seg, Math.round(seg * (D / W)));
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, (BOUNDS.zMin + BOUNDS.zMax) / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const rock = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      pos.setY(i, heightAt(x, z));
      const out = Math.abs(x) - corridorHalfWidth(z);
      rock[i] = THREE.MathUtils.clamp((out + 2) / 6, 0, 1) * (0.7 + 0.3 * fbm2(x * 0.2, z * 0.2));
    }
    g.setAttribute("aRock", new THREE.BufferAttribute(rock, 1));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap, roughness: 1, metalness: 0, color: new THREE.Color("#e9b8a0"), envMapIntensity: 0.4 });
    m.normalScale.set(1.2, 1.2);
    // world-space tiling and a rock blend on the canyon walls (slope/out-of-corridor mask)
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uRock = { value: tex.rock };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aRock; varying float vRock; varying vec2 vWorldUv; varying vec3 vTriPos; varying vec3 vTriNrm;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvRock = aRock; vWorldUv = position.xz; vTriPos = position; vTriNrm = normal;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D uRock; varying float vRock; varying vec2 vWorldUv; varying vec3 vTriPos; varying vec3 vTriNrm;")
        .replace(
          "#include <map_fragment>",
          `vec2 tuv = vWorldUv / 7.0;
           vec4 g0 = texture2D(map, tuv); vec4 g1 = texture2D(map, tuv * 0.23 + 0.31);
           vec4 ground = mix(g0, g1, 0.35);
           // triplanar rock so steep canyon walls don't smear the texture
           vec3 bw = pow(abs(normalize(vTriNrm)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
           vec4 rockC = (texture2D(uRock, vTriPos.zy / 9.0) * bw.x + texture2D(uRock, vTriPos.xz / 11.0) * bw.y + texture2D(uRock, vTriPos.xy / 9.0) * bw.z) * vec4(0.78, 0.55, 0.48, 1.0);
           diffuseColor *= mix(ground, rockC, vRock);`,
        )
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * mix(texture2D(roughnessMap, vWorldUv / 7.0).g, 0.85, vRock);");
      sh.fragmentShader = sh.fragmentShader.replace(/texture2D\( normalMap, vNormalMapUv \)/g, "texture2D( normalMap, vWorldUv / 7.0 )");
    };
    return { geo: g, mat: m };
  }, [tex, quality, gl]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return <mesh geometry={geo} material={mat} receiveShadow />;
}

/** Far ridges in the fog, so the horizon is never empty. */
function Ridges() {
  const { geo, mat } = useMemo(() => {
    const g = new THREE.CylinderGeometry(330, 380, 1, 160, 6, true);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const a = Math.atan2(z, x);
      const top = y > 0;
      const h = 20 + fbm2(Math.cos(a) * 6 + 3, Math.sin(a) * 6) * 75 + Math.max(0, Math.sin(a * 3)) * 25;
      pos.setY(i, top ? h * (0.4 + (y + 0.5)) : -10);
    }
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ color: "#3a1f22", roughness: 1, flatShading: true, side: THREE.DoubleSide });
    return { geo: g, mat: m };
  }, []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return <mesh geometry={geo} material={mat} position={[0, -4, 6]} />;
}

/** Slowly turning rock islands floating above the canyon walls (instanced). */
function FloatingDebris({ count = 40 }: { count?: number }) {
  const rock = useGLTF(MODEL("Rock_Large"));
  const { mesh, data } = useMemo(() => {
    let src: THREE.Mesh | null = null;
    rock.scene.traverse((o) => { if (!src && (o as THREE.Mesh).isMesh) src = o as THREE.Mesh; });
    const s = src as unknown as THREE.Mesh;
    const geo = s.geometry.clone();
    geo.computeBoundingSphere();
    const norm = 1 / (geo.boundingSphere?.radius || 1);
    const m = new THREE.InstancedMesh(geo, (s.material as THREE.Material).clone(), count);
    const data = Array.from({ length: count }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const z = BOUNDS.zMin + ((i * 37) % 100) * ((BOUNDS.zMax - BOUNDS.zMin) / 100);
      return { x: side * (corridorHalfWidth(z) + 8 + ((i * 13) % 30)), y: 22 + ((i * 7) % 26), z, s: (1.2 + ((i * 5) % 9) * 0.7) * norm, r: i * 1.3, sp: 0.05 + (i % 5) * 0.02 };
    });
    m.castShadow = false;
    return { mesh: m, data };
  }, [rock, count]);
  const tmp = useRef({ o: new THREE.Object3D() });
  const meshRef = useRef<THREE.InstancedMesh>(null);
  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const o = tmp.current.o, t = clock.elapsedTime;
    data.forEach((d, i) => {
      o.position.set(d.x, d.y + Math.sin(t * 0.4 + d.r) * 0.8, d.z);
      o.rotation.set(d.r + t * d.sp, d.r * 0.5 + t * d.sp * 0.7, 0);
      o.scale.setScalar(d.s);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }, [mesh]);
  return <primitive ref={meshRef} object={mesh} />;
}

/** Wind-blown dust motes around the player. */
function Dust({ sim, count = 500 }: { sim: RefObject<MissionState>; count?: number }) {
  const pts = useMemo(() => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = ((i * 97) % 100) / 100 * 60 - 30;
      pos[i * 3 + 1] = ((i * 53) % 100) / 100 * 12;
      pos[i * 3 + 2] = ((i * 31) % 100) / 100 * 60 - 30;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: "#f3c39f", size: 0.07, transparent: true, opacity: 0.55, depthWrite: false });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    return p;
  }, [count]);
  const ptsRef = useRef<THREE.Points>(null);
  useFrame((_, dt) => {
    const s = sim.current, pts = ptsRef.current;
    if (!s || !pts) return;
    const a = pts.geometry.attributes.position as THREE.BufferAttribute;
    const arr = a.array as Float32Array;
    for (let i = 0; i < count; i++) {
      arr[i * 3] += dt * 2.2;
      arr[i * 3 + 2] += dt * 0.9;
      arr[i * 3 + 1] += Math.sin(i + arr[i * 3] * 0.3) * dt * 0.2;
      // wrap into a 60 m box around the player
      for (const [k, c] of [[0, s.player.x], [2, s.player.z]] as const) {
        if (arr[i * 3 + k] - c > 30) arr[i * 3 + k] -= 60;
        if (arr[i * 3 + k] - c < -30) arr[i * 3 + k] += 60;
      }
    }
    a.needsUpdate = true;
  });
  useEffect(() => () => { pts.geometry.dispose(); (pts.material as THREE.Material).dispose(); }, [pts]);
  return <primitive ref={ptsRef} object={pts} />;
}

// ------------------------------------------------------------------ level dressing
function Outpost() {
  // collider-backed props (same coordinates as OBSTACLES)
  const names = ["Rock_Large", "Rock_Large", "Rock", "Base_Large", "Building_L", "Pickup_Crate", "Pickup_Crate", "Rock", "Pickup_Crate", "Pickup_Crate",
    "Rock_Large", "Rock_Large", "Rock_Large", "Rock_Large", "Pickup_Crate", "Pickup_Crate", "Rock_Large", "Rock_Large"];
  return (
    <group>
      {OBSTACLES.map((o, i) => (
        <Prop key={`ob-${i}`} name={names[i] ?? "Rock"} x={o.x} z={o.z} radius={o.r * (names[i]?.startsWith("Rock") ? 1.15 : 1)} rotation={i * 1.7} emissive={names[i] === "Base_Large" || names[i] === "Building_L" ? "#ff2a3a" : undefined} />
      ))}
      {/* set dressing outside the walkable area (no colliders needed) */}
      <Prop name="Geodesic_Dome" x={-22} z={36} radius={5} rotation={0.4} />
      <Prop name="Roof_Radar" x={22} z={37} height={4.5} rotation={-0.8} />
      <Prop name="Solar_Panel_Structure" x={-19} z={18} radius={3} rotation={1.2} />
      <Prop name="House_Pod" x={23} z={-30} radius={4.5} rotation={2.2} emissive="#ff2a3a" />
      <Prop name="Base_Large" x={-24} z={-2} radius={5} rotation={0.9} emissive="#ff2a3a" />
      <Prop name="Rover" x={-14} z={58} radius={2.2} rotation={0.6} />
      <Prop name="Solar_Panel_Ground" x={16} z={55} radius={2.4} rotation={-0.3} />
      <Prop name="Tree_Spikes" x={-20} z={44} height={4} />
      <Prop name="Tree_Lava" x={21} z={10} height={4.5} />
      <Prop name="Tree_Spikes" x={-23} z={-22} height={5} />
      <Prop name="Roof_Antenna" x={0} z={-49} height={6} />
    </group>
  );
}

/** The energy barrier across the canyon gate: animated hex field, collapses when both conduits are lit. */
const barrierFrag = /* glsl */ `
uniform float uTime; uniform float uOpen; varying vec2 vUv;
float hexDist(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0,1.732))), p.x); }
void main(){
  vec2 uv = vUv * vec2(14.0, 6.0); vec2 r = vec2(1.0, 1.732); vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h; vec2 b = mod(uv - h, r) - h; vec2 g = dot(a,a) < dot(b,b) ? a : b;
  float edge = smoothstep(0.42, 0.5, hexDist(g));
  float scan = smoothstep(0.0, 0.08, abs(fract(vUv.y * 2.0 - uTime * 0.6) - 0.5));
  float fadeTop = smoothstep(1.0, 0.65, vUv.y) * smoothstep(0.0, 0.05, vUv.y);
  float alpha = (0.12 + edge * 0.55 + (1.0 - scan) * 0.25) * fadeTop * (1.0 - uOpen);
  alpha *= 1.0 - smoothstep(0.0, 1.0, uOpen * 1.5 - vUv.y);
  gl_FragColor = vec4(vec3(2.6, 0.35, 0.6) * (0.6 + edge), alpha);
  #include <colorspace_fragment>
}`;
const uvVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

function Barrier({ sim }: { sim: RefObject<MissionState> }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: uvVert, fragmentShader: barrierFrag, uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }), []);
  const light = useRef<THREE.PointLight>(null);
  const planeRef = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const s = sim.current;
    if (!s || !planeRef.current) return;
    const mat = planeRef.current.material as THREE.ShaderMaterial;
    mat.uniforms.uTime.value += dt;
    const open = mat.uniforms.uOpen.value as number;
    mat.uniforms.uOpen.value = s.barrierUp ? 0 : Math.min(1, open + dt * 0.8);
    if (light.current) light.current.intensity = 30 * (1 - (mat.uniforms.uOpen.value as number));
  });
  useEffect(() => () => mat.dispose(), [mat]);
  const w = corridorHalfWidth(BARRIER_Z) * 2 + 6;
  const y = heightAt(0, BARRIER_Z);
  return (
    <>
    {/* emitter posts at the canyon edges (outside the walkable gap, so nothing looks walk-through) */}
    <Prop name="Roof_Antenna" x={-(corridorHalfWidth(BARRIER_Z) - 0.6)} z={BARRIER_Z} height={8} emissive="#ff2a3a" />
    <Prop name="Roof_Antenna" x={corridorHalfWidth(BARRIER_Z) - 0.6} z={BARRIER_Z} height={8} rotation={Math.PI} emissive="#ff2a3a" />
    <group position={[0, y, BARRIER_Z]}>
      <mesh ref={planeRef} material={mat} position={[0, 5, 0]}>
        <planeGeometry args={[w, 10]} />
      </mesh>
      <pointLight ref={light} color="#ff3050" intensity={30} distance={22} position={[0, 3, 1]} />
    </group>
    </>
  );
}

/** Two conduit pylons; each glows from crimson toward cyan as it is shot, and blazes while lit. */
function Conduits({ sim }: { sim: RefObject<MissionState> }) {
  const parts = useMemo(() => CONDUITS.map(() => {
    const orb = new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 0.2, 0.3), toneMapped: false });
    const ring = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2, 2.6), transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    return { orb, ring };
  }), []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  const tmp = useRef({ red: new THREE.Color(2.4, 0.25, 0.35), cyan: new THREE.Color(0.4, 2.6, 3.2) });
  useFrame(({ clock }) => {
    const s = sim.current;
    if (!s) return;
    const { red, cyan } = tmp.current;
    s.conduits.forEach((c, i) => {
      const g = refs.current[i];
      if (!g) return;
      const orb = (g.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      const ring = (g.children[1] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      const k = c.lit > 0 ? 1 : c.hits / TUNING.conduit.hitsToLight;
      orb.color.copy(red).lerp(cyan, k).multiplyScalar(c.lit > 0 ? 1.4 + 0.3 * Math.sin(clock.elapsedTime * 12) : 1);
      ring.opacity = c.lit > 0 ? 0.8 : 0;
      {
        g.children[1].scale.setScalar(c.lit > 0 ? 0.5 + 0.9 * (c.lit / TUNING.conduit.litSeconds) : 0.001);
        g.children[0].rotation.y = clock.elapsedTime * (c.lit > 0 ? 4 : 1);
      }
    });
  });
  useEffect(() => () => parts.forEach((p) => { p.orb.dispose(); p.ring.dispose(); }), [parts]);
  return (
    <group>
      {CONDUITS.map((c, i) => {
        const y = heightAt(c.x, c.z);
        return (
          <group key={`cd-${i}`}>
            <Prop name="Metal_Support" x={c.x} z={c.z} height={2} />
            <group ref={(g) => { refs.current[i] = g; }} position={[c.x, y + 2.2, c.z]}>
              <mesh material={parts[i].orb}>
                <octahedronGeometry args={[0.55, 0]} />
              </mesh>
              <mesh material={parts[i].ring} rotation={[Math.PI / 2, 0, 0]}>
                <ringGeometry args={[1.0, 1.15, 48]} />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}

/** The capture beacon on its plateau: crimson while occupied, filling to green as it is captured. */
function Beacon({ sim }: { sim: RefObject<MissionState> }) {
  const mats = useMemo(() => ({
    beam: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.4), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    ring: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.3, 0.4), transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }),
    fill: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 0.8), transparent: true, opacity: 0.18, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }),
  }), []);
  const fill = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const tmp = useRef({ red: new THREE.Color(2.4, 0.3, 0.4), green: new THREE.Color(0.35, 2.8, 1.2), c: new THREE.Color() });
  const beamRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const s = sim.current;
    if (!s || !beamRef.current || !ringRef.current) return;
    const beam = beamRef.current.material as THREE.MeshBasicMaterial, ring = ringRef.current.material as THREE.MeshBasicMaterial;
    const k = s.capture;
    const { red, green, c } = tmp.current;
    c.copy(red).lerp(green, k);
    beam.color.copy(c);
    ring.color.copy(c);
    beam.opacity = 0.16 + 0.06 * Math.sin(clock.elapsedTime * 3) + k * 0.14;
    if (fill.current) fill.current.scale.setScalar(Math.max(0.001, k));
    if (light.current) light.current.color.setRGB(c.r / 2.8, c.g / 2.8, c.b / 2.8);
  });
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  const y = heightAt(BEACON.x, BEACON.z);
  const R = TUNING.capture.radius;
  return (
    <group position={[BEACON.x, y, BEACON.z]}>
      <mesh ref={ringRef} material={mats.ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <ringGeometry args={[R - 0.18, R, 96]} />
      </mesh>
      <mesh ref={fill} material={mats.fill} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <circleGeometry args={[R, 64]} />
      </mesh>
      {/* the beam starts above head height so a player standing on the beacon never sees it from inside */}
      <mesh ref={beamRef} material={mats.beam} position={[0, 48, 0]}>
        <cylinderGeometry args={[0.35, 0.7, 80, 24, 1, true]} />
      </mesh>
      <pointLight ref={light} intensity={40} distance={26} position={[0, 3, 0]} />
    </group>
  );
}

/** The resistance dropship: flies in during the descent and hovers over the landing pad. */
function Dropship({ phase, paused }: { phase: StagePhase; paused: boolean }) {
  const t = useRef(0);
  useEffect(() => {
    t.current = 0;
  }, [phase]);
  const gltf = useGLTF(MODEL("Spaceship"));
  const obj = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true);
    const s = 9 / Math.max(...box.getSize(new THREE.Vector3()).toArray());
    root.scale.setScalar(s);
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
    const g = new THREE.Group();
    g.add(root);
    return g;
  }, [gltf]);
  const objRef = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const obj = objRef.current;
    if (!obj) return;
    if (!paused) t.current += Math.min(0.1, dt);
    const k = Math.min(1, (t.current ?? 0) / 4.2);
    const e = 1 - (1 - k) ** 3;
    const gy = heightAt(DROPSHIP.x, DROPSHIP.z);
    if (phase === "descent") {
      obj.position.set(DROPSHIP.x + (1 - e) * 30, gy + 4 + (1 - e) * 60, DROPSHIP.z + (1 - e) * 90);
      obj.rotation.set(-0.25 * (1 - e), Math.PI, (1 - e) * 0.3);
    } else if (phase === "play") {
      // lifts off and leaves once the player is down
      const lift = Math.max(0, (t.current ?? 0) - 1.5);
      obj.position.set(DROPSHIP.x, gy + 4 + lift * lift * 2, DROPSHIP.z + lift * lift * 4);
      obj.rotation.set(0.15 * Math.min(1, lift), Math.PI, 0);
      obj.visible = lift < 12;
    } else {
      obj.visible = true;
      const k2 = Math.min(1, (t.current ?? 0) / 3);
      obj.position.set(BEACON.x + 4, heightAt(BEACON.x, BEACON.z) + 30 - 22 * (1 - (1 - k2) ** 2), BEACON.z - 4);
      obj.rotation.set(0, 0, 0);
    }
  });
  return <primitive ref={objRef} object={obj} />;
}

// ------------------------------------------------------------------ effects from mission events
function EventFx({ sim }: { sim: RefObject<MissionState> }) {
  const fx = useMemo(() => ({ bolts: new BoltRenderer(), sparks: new SparkSystem(), waves: new ShockwavePool() }), []);
  const muzzle = useRef<THREE.PointLight>(null);
  const st = useRef({ seq: 0, muzzle: 0, colors: {
    cyan: new THREE.Color(0.5, 2.4, 3), red: new THREE.Color(3, 0.4, 0.5), orange: new THREE.Color(3, 1.3, 0.4),
    purple: new THREE.Color(2, 0.6, 3.2), white: new THREE.Color(3, 3, 3), dust: new THREE.Color(0.9, 0.55, 0.4), green: new THREE.Color(0.4, 3, 1.2),
  } });
  useEffect(() => () => { fx.bolts.dispose(); fx.sparks.dispose(); fx.waves.dispose(); }, [fx]);
  useFrame((_, dt) => {
    const s = sim.current;
    if (!s) return;
    const S = st.current, C = S.colors;
    for (const e of s.events) {
      if (e.seq <= S.seq) continue;
      S.seq = e.seq;
      switch (e.type) {
        case "shot":
          S.muzzle = 0.06;
          muzzle.current?.position.set(e.x, e.y, e.z);
          fx.sparks.burst(e.x, e.y, e.z, 3, C.cyan, 3, { size: 0.12, life: 0.12, gravity: 0, seed: e.seq });
          break;
        case "hit":
          if (e.kind === "ground" || e.kind === "cover") fx.sparks.burst(e.x, e.y + 0.1, e.z, 6, C.dust, 3, { size: 0.16, life: 0.5, seed: e.seq });
          else fx.sparks.burst(e.x, e.y, e.z, 10, e.kind === "conduit" ? C.cyan : C.orange, 7, { size: 0.14, life: 0.45, seed: e.seq });
          break;
        case "kill": {
          const big = e.kind === "warden" ? 3 : e.kind === "guardian" ? 1.6 : 1;
          const cy = e.kind === "drone" ? e.y : e.y + 1.4 * big;
          fx.sparks.burst(e.x, cy, e.z, 50 * big, C.orange, 9 * big, { size: 0.3, life: 1.1, up: 0.6, seed: e.seq });
          fx.sparks.burst(e.x, cy, e.z, 25 * big, C.white, 5 * big, { size: 0.2, life: 0.4, gravity: 0, seed: e.seq + 1 });
          fx.waves.spawn("flash", e.x, cy, e.z, 2.4 * big, C.orange, 0.45);
          fx.waves.spawn("ring", e.x, heightAt(e.x, e.z), e.z, 4 * big, C.orange, 0.7);
          break;
        }
        case "nova":
          fx.waves.spawn("ring", e.x, heightAt(e.x, e.z), e.z, TUNING.nova.radius, C.cyan, 0.55);
          fx.waves.spawn("flash", e.x, e.y, e.z, 2.6, C.cyan, 0.3);
          fx.sparks.burst(e.x, e.y, e.z, 80, C.cyan, 14, { size: 0.2, life: 0.6, gravity: 2, seed: e.seq });
          break;
        case "slam":
          fx.waves.spawn("ring", e.x, heightAt(e.x, e.z), e.z, e.radius, e.radius > 5 ? C.purple : C.orange, 0.6);
          fx.sparks.burst(e.x, heightAt(e.x, e.z) + 0.2, e.z, 60, C.dust, e.radius * 1.4, { size: 0.35, life: 1.0, up: 0.3, seed: e.seq });
          break;
        case "wardenDrop":
          fx.sparks.burst(e.x, e.y + 0.5, e.z, 140, C.dust, 14, { size: 0.45, life: 1.4, up: 0.5, seed: e.seq });
          break;
        case "barrierDown":
          fx.sparks.burst(0, heightAt(0, BARRIER_Z) + 4, BARRIER_Z, 200, C.red, 12, { size: 0.25, life: 1.2, seed: e.seq });
          break;
        case "conduit":
          if (e.lit) { const c = CONDUITS[e.id]; fx.waves.spawn("flash", c.x, heightAt(c.x, c.z) + 2.2, c.z, 1.6, C.cyan, 0.4); }
          break;
        case "land":
          fx.sparks.burst(s.player.x, s.player.y + 0.1, s.player.z, 14, C.dust, 3, { size: 0.3, life: 0.6, up: 0.2, seed: e.seq });
          break;
        case "won":
          fx.waves.spawn("ring", BEACON.x, heightAt(BEACON.x, BEACON.z), BEACON.z, 30, C.green, 2.2);
          break;
      }
    }
    S.muzzle = Math.max(0, S.muzzle - dt);
    if (muzzle.current) muzzle.current.intensity = S.muzzle > 0 ? 18 : 0;
    fx.bolts.update(s.bolts);
    fx.sparks.update(dt);
    fx.waves.update(dt);
  });
  return (
    <group>
      <primitive object={fx.bolts.mesh} />
      <primitive object={fx.sparks.points} />
      <primitive object={fx.waves.group} />
      <pointLight ref={muzzle} color="#7ff0ff" intensity={0} distance={7} />
    </group>
  );
}

// ------------------------------------------------------------------ enemies list (re-render only when the roster changes)
function Enemies({ sim }: { sim: RefObject<MissionState> }) {
  const [roster, setRoster] = useState<{ id: number; kind: "drone" | "guardian" | "warden" }[]>([]);
  const key = useRef("");
  useFrame(() => {
    const s = sim.current;
    if (!s) return;
    const k = s.enemies.map((e) => e.id).join(",");
    if (k !== key.current) {
      key.current = k;
      setRoster(s.enemies.map((e) => ({ id: e.id, kind: e.kind })));
    }
  });
  return (
    <group>
      {roster.map((r) => (
        <EnemyActor key={`en-${r.id}`} sim={sim} id={r.id} kind={r.kind} />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ camera, sim stepping, lighting
function Director(props: StageProps) {
  const { sim, input, cam, phase, paused, warp } = props;
  const sun = useRef<THREE.DirectionalLight>(null);
  const st = useRef({
    t: 0, notified: false, extractNotified: false,
    pos: new THREE.Vector3(0, 60, 120), look: new THREE.Vector3(), want: new THREE.Vector3(), wantLook: new THREE.Vector3(),
    fwd: new THREE.Vector3(), right: new THREE.Vector3(), aim: new THREE.Vector3(), tmp: new THREE.Vector3(), shake: 0, seq: 0,
  });
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
    st.current.t = 0;
    st.current.notified = false;
    st.current.extractNotified = false;
  }, [phase]);

  const inputRef = input, camRef = cam, simRef = sim, warpRef = warp;
  useFrame((state, rawDt) => {
    const camera = state.camera as THREE.PerspectiveCamera;
    const s = simRef.current, inp = inputRef.current, c = camRef.current;
    if (!s || !inp || !c) return;
    const S = st.current;
    const dt = Math.min(0.1, rawDt) * (warpRef.current ?? 1);
    if (paused) return;
    S.t += dt;
    const p = s.player;

    // aim: the camera's look ray, refined against the terrain/enemies so bolts converge on the crosshair
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    S.fwd.set(Math.sin(c.yaw) * cp, sp, Math.cos(c.yaw) * cp).normalize();
    S.right.set(-Math.cos(c.yaw), 0, Math.sin(c.yaw));

    if (phaseRef.current === "play") {
      // find the aim point: march the camera ray up to 90 m
      let hit = 90;
      for (let d = 2; d < 90; d += 1) {
        S.tmp.copy(camera.position).addScaledVector(S.fwd, d);
        if (S.tmp.y < heightAt(S.tmp.x, S.tmp.z)) { hit = d; break; }
      }
      for (const e of s.enemies) {
        if (e.state === "dead") continue;
        const cy = e.kind === "drone" ? e.y : e.kind === "guardian" ? e.y + 1.4 : e.y + 2.8;
        S.tmp.set(e.x, cy, e.z).sub(camera.position);
        const along = S.tmp.dot(S.fwd);
        if (along <= 0 || along > hit) continue;
        const perp = Math.sqrt(Math.max(0, S.tmp.lengthSq() - along * along));
        if (perp < TUNING[e.kind].radius) hit = along;
      }
      S.aim.copy(camera.position).addScaledVector(S.fwd, hit);
      S.tmp.set(p.x, p.y + 1.35, p.z);
      S.aim.sub(S.tmp).normalize();
      inp.ax = S.aim.x; inp.ay = S.aim.y; inp.az = S.aim.z;
      stepMission(s, inp, dt);
      inp.jump = inp.dodge = inp.nova = false; // edge-triggered: consumed once
    }

    // camera shake from impacts
    for (const e of s.events) {
      if (e.seq <= S.seq) continue;
      S.seq = e.seq;
      if (e.type === "slam" || e.type === "wardenDrop") S.shake = Math.max(S.shake, Math.max(0, 1 - Math.hypot(e.x - p.x, e.z - p.z) / 30) * 0.6);
      if (e.type === "kill" && e.kind !== "drone") S.shake = Math.max(S.shake, 0.25);
      if (e.type === "playerHit") S.shake = Math.max(S.shake, 0.15);
    }
    S.shake = Math.max(0, S.shake - dt * 1.6);

    const gy = heightAt(p.x, p.z);
    if (phaseRef.current === "descent") {
      // wide establishing shot that tracks the dropship down, then swings behind the warrior
      const k = Math.min(1, S.t / 5.2), e = k * k * (3 - 2 * k);
      S.want.set(THREE.MathUtils.lerp(-6, p.x + 1.2, e), THREE.MathUtils.lerp(gy + 34, gy + 2.6, e), THREE.MathUtils.lerp(p.z + 34, p.z + 5.2, e));
      S.wantLook.set(THREE.MathUtils.lerp(DROPSHIP.x, p.x, e), THREE.MathUtils.lerp(gy + 14, gy + 1.6, e), THREE.MathUtils.lerp(DROPSHIP.z, p.z - 6, e));
      S.pos.lerp(S.want, Math.min(1, dt * 3));
      S.look.lerp(S.wantLook, Math.min(1, dt * 3));
      if (S.t >= 5.4 && !S.notified) { S.notified = true; props.onDescentDone(); }
    } else if (phaseRef.current === "extract") {
      // rise above the beacon as the planet's light turns green
      const k = Math.min(1, S.t / 4.5), e = 1 - (1 - k) ** 3;
      S.want.set(BEACON.x + 14 * e, heightAt(BEACON.x, BEACON.z) + 4 + 60 * e, BEACON.z + 16 + 20 * e);
      S.wantLook.set(BEACON.x, heightAt(BEACON.x, BEACON.z) + 4 + 10 * e, BEACON.z);
      S.pos.lerp(S.want, Math.min(1, dt * 2));
      S.look.lerp(S.wantLook, Math.min(1, dt * 2));
      if (S.t >= 5 && !S.extractNotified) { S.extractNotified = true; props.onExtractDone(); }
    } else {
      // over-the-shoulder spring arm
      const height = 1.75, side = 0.75;
      // spring-arm collision: shorten the arm if the terrain rises between the warrior and the camera
      let dist = 4.4;
      for (let k = 0.15; k <= 1.0001; k += 0.085) {
        S.tmp.set(p.x, p.y + height, p.z).addScaledVector(S.right, side * k).addScaledVector(S.fwd, -4.4 * k);
        if (S.tmp.y < heightAt(S.tmp.x, S.tmp.z) + 0.45) { dist = Math.max(1.2, 4.4 * k - 0.5); break; }
      }
      S.want.set(p.x, p.y + height, p.z).addScaledVector(S.right, side).addScaledVector(S.fwd, -dist);
      // keep the camera above the ground and out of the canyon walls
      const floor = heightAt(S.want.x, S.want.z) + 0.6;
      if (S.want.y < floor) S.want.y = floor;
      S.pos.lerp(S.want, Math.min(1, dt * 14));
      S.look.copy(S.pos).addScaledVector(S.fwd, 10);
    }
    camera.position.copy(S.pos);
    if (S.shake > 0) camera.position.add(S.tmp.set(Math.sin(S.t * 71) * S.shake * 0.3, Math.sin(S.t * 53) * S.shake * 0.3, 0));
    camera.lookAt(S.look);

    // shadow camera follows the action
    if (sun.current) {
      const focus = phaseRef.current === "extract" ? BEACON : { x: p.x, z: p.z };
      const fy = heightAt(focus.x, focus.z);
      sun.current.position.set(focus.x + SUN_DIR.x * 60, fy + SUN_DIR.y * 60, focus.z + SUN_DIR.z * 60);
      sun.current.target.position.set(focus.x, fy, focus.z);
      sun.current.target.updateMatrixWorld();
    }
  });

  const shadowSize = props.quality === "high" ? 2048 : 1024;
  return (
    <>
      <directionalLight
        ref={sun}
        color="#ffc29a"
        intensity={2.6}
        castShadow={props.quality === "high"}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={36}
        shadow-camera-bottom={-36}
        shadow-camera-near={1}
        shadow-camera-far={160}
        shadow-bias={-0.0006}
        shadow-normalBias={0.04}
      />
      <hemisphereLight args={["#b9a0d8", "#5a2a20", 0.85]} />
    </>
  );
}

function ReadySignal({ onReady }: { onReady: () => void }) {
  useEffect(() => { onReady(); }, [onReady]);
  return null;
}

/** Records a frame-rate sample for PROGRESS.md (dev hook reads it). */
function FrameStats() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const get = useThree((s) => s.get);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    // dev-only: lets an automated check time renders and per-frame callbacks (the browser pane throttles rAF)
    (window as unknown as Record<string, unknown>).__reclaimGl = { gl, scene, camera, get };
  }, [gl, scene, camera, get]);
  useFrame((_, dt) => {
    const w = window as unknown as { __reclaimFps?: { frames: number; time: number; calls: number; tris: number } };
    const f = (w.__reclaimFps ??= { frames: 0, time: 0, calls: 0, tris: 0 });
    f.frames++;
    f.time += dt;
    f.calls = gl.info.render.calls;
    f.tris = gl.info.render.triangles;
  });
  return null;
}

// memo: the app re-renders ~10×/s for the HUD; without this every HUD tick re-rendered the whole 3D scene tree
// (measured ~50 ms of React work per frame on an M4 MacBook Air — the main cause of choppy play).
export default memo(function LandingZoneStage(props: StageProps) {
  return (
    <Canvas
      shadows
      camera={{ position: [0, 60, 120], fov: 62, near: 0.1, far: 2000 }}
      dpr={props.quality === "high" ? [1, 1.75] : [1, 1.25]}
      gl={{ antialias: props.quality === "high", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0, outputColorSpace: THREE.SRGBColorSpace, powerPreference: "high-performance" }}
    >
      <fogExp2 attach="fog" args={[FOG, 0.0085]} />
      <Sky />
      <SkyBodies />
      <Suspense fallback={null}>
        <Environment files="/assets/reclaim/hdri/kiara_9_dusk_1k.hdr" environmentIntensity={0.45} />
        <Terrain quality={props.quality} />
        <Ridges />
        <Outpost />
        <Barrier sim={props.sim} />
        <Conduits sim={props.sim} />
        <Beacon sim={props.sim} />
        <FloatingDebris count={props.quality === "high" ? 46 : 24} />
        <Dust sim={props.sim} count={props.quality === "high" ? 600 : 250} />
        <Dropship phase={props.phase} paused={props.paused} />
        <PlayerActor sim={props.sim} visible={props.phase !== "descent"} />
        <Enemies sim={props.sim} />
        <EventFx sim={props.sim} />
        <ReadySignal onReady={props.onReady} />
      </Suspense>
      <Director {...props} />
      <FrameStats />
      {props.bloom && props.quality === "high" && <Bloom strength={0.7} radius={0.45} threshold={0.82} />}
    </Canvas>
  );
});


export { SPAWN };
// Fetch every model and texture up front: React 19 suspends siblings one at a time, which would otherwise
// turn ~25 small downloads into a slow waterfall.
export const LZ_MODELS = ["Rock_Large", "Rock", "Base_Large", "Building_L", "Pickup_Crate", "Metal_Support", "Spaceship",
  "Geodesic_Dome", "Roof_Radar", "Solar_Panel_Structure", "House_Pod", "Rover", "Solar_Panel_Ground", "Tree_Spikes", "Tree_Lava", "Roof_Antenna",
  "Hero_Operative", "Android_Trooper", "Weapon_SMG", "Weapon_AR", "Weapon_Launcher"];
for (const n of LZ_MODELS) useGLTF.preload(MODEL(n));
useTexture.preload(["/assets/reclaim/textures/cracked_red_ground_diff_1k.jpg", "/assets/reclaim/textures/cracked_red_ground_nor_gl_1k.jpg",
  "/assets/reclaim/textures/cracked_red_ground_rough_1k.jpg", "/assets/reclaim/textures/aerial_rocks_02_diff_1k.jpg"]);
