"use client";

// Animated characters and fitted props for the Landing Zone. All models are CC0 Quaternius GLBs from
// public/assets/reclaim/models (see ASSET_LICENSES.md). Each character gets its own skeleton clone and
// AnimationMixer; logical states crossfade (0.18 s) so movement never pops.

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { heightAt } from "@/sandbox/reclaim/terrain";
import type { Enemy, MissionState } from "@/sandbox/reclaim/mission";

export const MODEL = (name: string) => `/assets/reclaim/models/${name}.glb`;

/** Crossfading animation player over a cloned skinned model. */
export class Animator {
  readonly mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: string | null = null;
  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const c of clips) this.actions.set(c.name.split("|").pop()!, this.mixer.clipAction(c));
  }
  has(name: string) {
    return this.actions.has(name);
  }
  /** Loops `name`, crossfading from the current clip. */
  loop(name: string, speed = 1, fade = 0.18) {
    const a = this.actions.get(name);
    if (!a) return;
    a.timeScale = speed;
    if (this.current === name) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    a.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(1).fadeIn(fade).play();
    prev?.fadeOut(fade);
    this.current = name;
  }
  /** Plays `name` once and holds the last frame (death, attacks). */
  once(name: string, speed = 1, fade = 0.12) {
    const a = this.actions.get(name);
    if (!a) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.timeScale = speed;
    a.setEffectiveWeight(1).fadeIn(fade).play();
    if (prev && prev !== a) prev.fadeOut(fade);
    this.current = name;
  }
  get playing() {
    return this.current;
  }
  update(dt: number) {
    this.mixer.update(dt);
  }
}

/** Clones a GLB scene (skeleton-safe), scales it to a target height and sets shadows. */
function useFittedClone(url: string, height: number, tint?: (m: THREE.MeshStandardMaterial) => void) {
  const gltf = useGLTF(url);
  return useMemo(() => {
    const root = cloneSkinned(gltf.scene);
    root.updateMatrixWorld(true); // Quaternius rigs carry a ×100 armature node: measure in world space
    const box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    const s = height / Math.max(0.001, size.y);
    root.scale.setScalar(s);
    root.position.y = -box.min.y * s;
    const mats: THREE.MeshStandardMaterial[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // skinned bounds don't follow animation
      const src = mesh.material as THREE.MeshStandardMaterial;
      const m = src.clone();
      tint?.(m);
      mesh.material = m;
      mats.push(m);
    });
    const holder = new THREE.Group();
    holder.add(root);
    return { holder, root, mats, clips: gltf.animations };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf, height]);
}

/** A static prop fitted to a footprint radius (or height) and sitting on the terrain. */
export function Prop({ name, x, z, radius, height, rotation = 0, sink = 0.15, emissive }: { name: string; x: number; z: number; radius?: number; height?: number; rotation?: number; sink?: number; emissive?: string }) {
  const gltf = useGLTF(MODEL(name));
  const obj = useMemo(() => {
    const root = gltf.scene.clone(true);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    const s = radius ? (radius * 2) / Math.max(size.x, size.z) : (height ?? 1) / Math.max(0.001, size.y);
    root.scale.setScalar(s);
    const c = box.getCenter(new THREE.Vector3());
    root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (emissive) {
        // occupied structures: darkened imperial steel with a faint hostile glow
        const m = (mesh.material as THREE.MeshStandardMaterial).clone();
        m.color.multiplyScalar(0.42);
        m.emissive = new THREE.Color(emissive);
        m.emissiveIntensity = 0.06;
        m.metalness = Math.max(m.metalness, 0.45);
        m.roughness = Math.min(m.roughness, 0.55);
        mesh.material = m;
      }
    });
    const g = new THREE.Group();
    g.add(root);
    return g;
  }, [gltf, radius, height, emissive]);
  return <primitive object={obj} position={[x, heightAt(x, z) - sink, z]} rotation={[0, rotation, 0]} />;
}

/** Materials of a fitted model (read from the attached scene graph, so frame loops can tint them). */
function collectMaterials(root: THREE.Object3D | null) {
  const out: THREE.MeshStandardMaterial[] = [];
  root?.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if ((o as THREE.Mesh).isMesh && m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) out.push(m as THREE.MeshStandardMaterial);
  });
  return out;
}

// ---------------------------------------------------------------- player
export function PlayerActor({ sim, visible = true }: { sim: RefObject<MissionState>; visible?: boolean }) {
  const { holder, root, clips } = useFittedClone(MODEL("Astronaut"), 1.8, (m) => {
    m.envMapIntensity = 0.8;
  });
  const anim = useRef<Animator | null>(null);
  const last = useRef({ seq: 0, hitUntil: 0, t: 0, flash: 0 });
  useEffect(() => {
    anim.current = new Animator(root, clips);
    anim.current.loop("Idle_Gun");
    return () => { anim.current?.mixer.stopAllAction(); };
  }, [root, clips]);

  const holderRef = useRef<THREE.Group>(null);
  const matsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  useEffect(() => { matsRef.current = collectMaterials(holderRef.current); }, [holder]);
  useFrame((_, dt) => {
    const s = sim.current, a = anim.current, holder = holderRef.current, mats = matsRef.current;
    if (!s || !a || !holder) return;
    const p = s.player, L = last.current;
    L.t += dt;
    holder.visible = visible;
    holder.position.set(p.x, p.y, p.z);
    holder.rotation.y = p.yaw;
    for (const e of s.events) {
      if (e.seq <= L.seq) continue;
      L.seq = e.seq;
      if (e.type === "playerHit" && !e.shield && p.down <= 0) { a.once("HitReact", 1.4); L.hitUntil = L.t + 0.35; }
      if (e.type === "playerHit") L.flash = 0.15;
      if (e.type === "down") a.once("Death", 1);
      if (e.type === "jump") a.once("Jump", 1.4);
      if (e.type === "respawn") a.loop("Idle_Gun", 1, 0.05);
    }
    // a brief cyan rim when the shield takes a hit
    L.flash = Math.max(0, L.flash - dt);
    for (const m of mats) m.emissive.setRGB(L.flash * 2, L.flash * 4, L.flash * 5);
    if (p.down > 0) { a.update(dt); return; }
    if (L.t < L.hitUntil) { a.update(dt); return; }
    const speed = Math.hypot(p.vx, p.vz);
    if (!p.onGround) {
      if (a.playing !== "Jump" || p.vy < 0) a.loop("Jump_Idle", 1, 0.25);
    } else if (p.dodge > 0) a.loop("Run", 2.2, 0.08);
    else if (speed > 1.2) a.loop(p.firing ? "Run_Gun_Shoot" : "Run_Gun", Math.max(0.7, speed / 6.5));
    else a.loop(p.firing ? "Idle_Gun" : "Idle_Gun");
    a.update(dt);
  });
  return <primitive ref={holderRef} object={holder} />;
}

// ---------------------------------------------------------------- enemies
// Guardians and the Warden share the Mech rig (a robot), at different sizes and colours; drones use the flying enemy.
const ENEMY_MODEL = { drone: "Enemy_Flying", guardian: "Mech", warden: "Mech" } as const;
const ENEMY_HEIGHT = { drone: 1.5, guardian: 2.8, warden: 5.8 } as const;
const HOSTILE = { drone: "#ff2a44", guardian: "#ff5a1f", warden: "#b04dff" } as const;

export function EnemyActor({ sim, id, kind }: { sim: RefObject<MissionState>; id: number; kind: Enemy["kind"] }) {
  const { holder, root, clips } = useFittedClone(MODEL(ENEMY_MODEL[kind]), ENEMY_HEIGHT[kind], (m) => {
    m.emissive = new THREE.Color(HOSTILE[kind]);
    m.emissiveIntensity = 0.12;
    m.color.multiplyScalar(kind === "warden" ? 0.75 : kind === "guardian" ? 0.55 : 0.85);
    m.metalness = Math.max(m.metalness, 0.35);
    m.roughness = Math.min(m.roughness, 0.6);
  });
  const anim = useRef<Animator | null>(null);
  const st = useRef({ state: "", attack: "", sink: 0, aura: null as THREE.Mesh | null });
  const aura = useMemo(() => {
    if (kind !== "warden") return null;
    // fresnel aura: only the rim glows, so the mech stays readable inside it
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 24),
      new THREE.ShaderMaterial({
        uniforms: { uStrength: { value: 0 } },
        vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }",
        fragmentShader: "uniform float uStrength; varying vec3 vN; varying vec3 vV; void main(){ float r = pow(1.0 - abs(dot(normalize(vN), vV)), 2.5); gl_FragColor = vec4(vec3(0.9, 0.3, 2.4) * r * uStrength, r * uStrength); }",
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    m.scale.set(3.4, 3.8, 3.4);
    m.name = "warden-aura";
    m.position.y = 2.8;
    return m;
  }, [kind]);
  useEffect(() => {
    anim.current = new Animator(root, clips);
    anim.current.loop(kind === "drone" ? "Flying_Idle" : "Idle");
    if (aura) holder.add(aura);
    return () => {
      anim.current?.mixer.stopAllAction();
      if (aura) { holder.remove(aura); aura.geometry.dispose(); (aura.material as THREE.Material).dispose(); }
    };
  }, [root, clips, kind, aura, holder]);

  const holderRef = useRef<THREE.Group>(null);
  const matsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const auraRef = useRef<THREE.Mesh | null>(null);
  useEffect(() => {
    matsRef.current = collectMaterials(holderRef.current).filter((m) => m.name !== "warden-aura");
    auraRef.current = (holderRef.current?.getObjectByName("warden-aura") as THREE.Mesh) ?? null;
  }, [holder, aura]);
  useFrame((_, dt) => {
    const s = sim.current, a = anim.current, holder = holderRef.current, mats = matsRef.current, aura = auraRef.current;
    if (!s || !a || !holder) return;
    const e = s.enemies.find((x) => x.id === id);
    if (!e) { holder.visible = false; return; }
    const S = st.current;
    holder.visible = true;
    // death: sink into the sand after the collapse
    if (e.state === "dead") S.sink = Math.max(0, e.deadFor - 2) * 0.8;
    holder.position.set(e.x, e.y - S.sink - (kind === "drone" ? ENEMY_HEIGHT.drone * 0.5 : 0), e.z);
    holder.rotation.y = e.yaw;
    // hit flash and attack telegraph: a hot rim, never a white-out (bloom amplifies this)
    const flash = e.hitFlash > 0 ? 0.55 : 0;
    const tele = e.state === "windup" ? 0.5 + 0.5 * Math.sin(s.t * 30) : 0;
    for (const m of mats) m.setValues({ emissiveIntensity: 0.1 + tele * 0.45 + flash });
    if (aura) {
      const mat = aura.material as THREE.ShaderMaterial;
      mat.uniforms.uStrength.value = (s.wardenShield > 0 ? 1.6 + 0.3 * Math.sin(s.t * 8) : 0.35 + 0.1 * Math.sin(s.t * 3)) * (e.state === "dead" ? 0 : 1);
    }
    const key = e.state + e.attack;
    if (key !== S.state + S.attack) {
      S.state = e.state;
      S.attack = e.attack;
      if (e.state === "dead") a.once("Death", 1);
      else if (e.state === "windup") {
        if (kind === "drone") a.once("Punch", 1.2);
        else if (kind === "guardian") a.once(e.attack === "smash" ? "Kick" : "Shoot_Small", e.attack === "smash" ? 1.0 : 1.2);
        else a.once(e.attack === "slam" ? "Jump" : "Shoot_Big", e.attack === "slam" ? 0.9 : 1.1);
      }
    }
    if (e.state === "move" || e.state === "spawn" || (e.state === "recover" && kind !== "warden")) {
      const moving = Math.hypot(e.vx, e.vz) > 0.5 || e.state === "move";
      if (kind === "drone") a.loop(moving ? "Fast_Flying" : "Flying_Idle");
      else if (kind === "guardian") a.loop(moving ? "Walk" : "Idle", 1.1);
      else a.loop(e.state === "spawn" ? "Jump_NoHeight" : "Walk", 0.8);
    } else if (e.state === "recover" && kind === "warden" && S.attack === "slam") {
      if (a.playing !== "Jump_Landing") a.once("Jump_Landing", 1);
    }
    a.update(dt);
  });
  return <primitive ref={holderRef} object={holder} />;
}

for (const n of ["Astronaut", "Mech", "Enemy_Flying"]) useGLTF.preload(MODEL(n));
