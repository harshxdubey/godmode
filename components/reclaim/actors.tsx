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
import { buildDrone, dressAndroid, dressVanguard, ensureGrip, HERO_RIM, mountWeapon, prepareSource, rimOf, WEAPON_FINISH } from "./characters";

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

/** Clones a GLB scene (skeleton-safe), scales it to a target height, sets shadows, then lets `dress` restyle it and
 * bone-attach gear while the clone is still in its rest pose. `bulk` widens the frame (heavy enemies). */
function useFittedClone(url: string, height: number, dress?: (holder: THREE.Group) => void, bulk = 1) {
  const gltf = useGLTF(url);
  return useMemo(() => {
    prepareSource(gltf.scene);
    const root = cloneSkinned(gltf.scene);
    root.updateMatrixWorld(true); // Quaternius rigs carry a ×100 armature node: measure in world space
    const box = new THREE.Box3().setFromObject(root, true);
    const size = box.getSize(new THREE.Vector3());
    const s = height / Math.max(0.001, size.y);
    root.scale.set(s * bulk, s, s * bulk);
    root.position.y = -box.min.y * s;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // skinned bounds don't follow animation
      mesh.material = (mesh.material as THREE.MeshStandardMaterial).clone();
    });
    const holder = new THREE.Group();
    holder.add(root);
    dress?.(holder);
    return { holder, root, clips: gltf.animations };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf, height, bulk]);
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

// ---------------------------------------------------------------- player: "Vanguard"
const HERO_MODEL = "Hero_Operative";
export function PlayerActor({ sim, visible = true }: { sim: RefObject<MissionState>; visible?: boolean }) {
  const smg = useGLTF(MODEL("Weapon_SMG"));
  const { holder, root, clips } = useFittedClone(MODEL(HERO_MODEL), 1.8, (h) => {
    dressVanguard(h);
    mountWeapon(h, smg.scene, 0.52, { finish: WEAPON_FINISH.hero, rim: HERO_RIM, flip: true, roll: true });
  });
  const anim = useRef<Animator | null>(null);
  const last = useRef({ seq: 0, hitUntil: 0, t: 0, flash: 0, rollUntil: 0 });
  useEffect(() => {
    anim.current = new Animator(root, clips);
    anim.current.loop("Idle_Gun_Pointing");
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
      if (e.type === "playerHit" && !e.shield && p.down <= 0) { a.once("HitRecieve", 1.5); L.hitUntil = L.t + 0.3; }
      if (e.type === "playerHit") L.flash = 0.18;
      if (e.type === "down") a.once("Death", 1);
      if (e.type === "dodge") { a.once("Roll", 1.9, 0.06); L.rollUntil = L.t + 0.42; }
      if (e.type === "respawn") a.loop("Idle_Gun_Pointing", 1, 0.05);
    }
    // shield impacts light the cyan rim
    L.flash = Math.max(0, L.flash - dt);
    const f = L.flash * 2.4; // a short cyan rim pulse, not a full-body flare
    for (const m of mats) rimOf(m)?.uFlash.value.setRGB(f * 0.15, f * 0.7, f);
    if (p.down > 0 || L.t < L.hitUntil || L.t < L.rollUntil) { a.update(dt); return; }
    // movement relative to where the hero faces: forward / back / strafe clips
    const speed = Math.hypot(p.vx, p.vz);
    const fwd = p.vx * Math.sin(p.yaw) + p.vz * Math.cos(p.yaw);
    const side = -p.vx * Math.cos(p.yaw) + p.vz * Math.sin(p.yaw);
    if (!p.onGround) a.loop("Idle_Gun_Pointing", 1, 0.2);
    else if (speed > 1.2) {
      const rate = Math.max(0.75, speed / 6.5);
      if (Math.abs(side) > Math.abs(fwd) * 1.2) a.loop(side > 0 ? "Run_Right" : "Run_Left", rate, 0.16);
      else if (fwd < -0.5) a.loop("Run_Back", rate, 0.16);
      else a.loop(p.firing ? "Run_Shoot" : "Run", rate, 0.16);
    } else a.loop(p.firing ? "Idle_Gun_Shoot" : "Idle_Gun_Pointing", 1, 0.2); // battle-ready: weapon up
    a.update(dt);
  });
  return <primitive ref={holderRef} object={holder} />;
}

// ---------------------------------------------------------------- enemies
// Sentinels (guardians) and the Warden share an android frame at different scales and finishes; drones are built in code.
const ANDROID_MODEL = "Android_Trooper";
const ENEMY_HEIGHT = { drone: 1.5, guardian: 2.75, warden: 6.2 } as const;
const BULK = { guardian: 1.14, warden: 1.3 } as const;

export function EnemyActor({ sim, id, kind }: { sim: RefObject<MissionState>; id: number; kind: Enemy["kind"] }) {
  if (kind === "drone") return <DroneActor sim={sim} id={id} />;
  return <AndroidActor sim={sim} id={id} kind={kind} />;
}

function AndroidActor({ sim, id, kind }: { sim: RefObject<MissionState>; id: number; kind: "guardian" | "warden" }) {
  const ar = useGLTF(MODEL("Weapon_AR"));
  const launcher = useGLTF(MODEL("Weapon_Launcher"));
  const { holder, root, clips } = useFittedClone(MODEL(ANDROID_MODEL), ENEMY_HEIGHT[kind], (h) => {
    dressAndroid(h, kind);
    ensureGrip(h);
    mountWeapon(h, kind === "warden" ? launcher.scene : ar.scene, kind === "warden" ? 2.6 : 1.15, { finish: WEAPON_FINISH[kind], rim: kind === "warden" ? "#c27dff" : "#ff6a3d", flip: true, roll: true });
  }, BULK[kind]);
  const anim = useRef<Animator | null>(null);
  const st = useRef({ state: "", attack: "", sink: 0 });
  const aura = useMemo(() => {
    if (kind !== "warden") return null;
    // fresnel aura (shield wall): only the rim glows, so the Warden stays readable inside it
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 24),
      new THREE.ShaderMaterial({
        uniforms: { uStrength: { value: 0 } },
        vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }",
        fragmentShader: "uniform float uStrength; varying vec3 vN; varying vec3 vV; void main(){ float r = pow(1.0 - abs(dot(normalize(vN), vV)), 2.5); gl_FragColor = vec4(vec3(0.9, 0.3, 2.4) * r * uStrength, r * uStrength); }",
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
    );
    m.scale.set(2.9, 3.9, 2.9);
    m.name = "warden-aura";
    m.position.y = 3.1;
    return m;
  }, [kind]);
  useEffect(() => {
    anim.current = new Animator(root, clips);
    anim.current.loop("Idle_Gun");
    if (aura) holder.add(aura);
    return () => {
      anim.current?.mixer.stopAllAction();
      if (aura) { holder.remove(aura); aura.geometry.dispose(); (aura.material as THREE.Material).dispose(); }
    };
  }, [root, clips, aura, holder]);

  const holderRef = useRef<THREE.Group>(null);
  const matsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const auraRef = useRef<THREE.Mesh | null>(null);
  useEffect(() => {
    matsRef.current = collectMaterials(holderRef.current);
    auraRef.current = (holderRef.current?.getObjectByName("warden-aura") as THREE.Mesh) ?? null;
  }, [holder, aura]);
  useFrame((_, dt) => {
    const s = sim.current, a = anim.current, holder = holderRef.current, mats = matsRef.current, aura = auraRef.current;
    if (!s || !a || !holder) return;
    const e = s.enemies.find((x) => x.id === id);
    if (!e) { holder.visible = false; return; }
    const S = st.current;
    holder.visible = true;
    if (e.state === "dead") S.sink = Math.max(0, e.deadFor - 2.2) * 0.8;
    holder.position.set(e.x, e.y - S.sink, e.z);
    holder.rotation.y = e.yaw;
    // hit flash and attack telegraph light the faction rim — readable, never a white-out under bloom
    const flash = e.hitFlash > 0 ? 1 : 0;
    const tele = e.state === "windup" ? 0.5 + 0.5 * Math.sin(s.t * 30) : 0;
    const r = flash * 0.42 + tele * 0.7; // sustained fire keeps hitFlash on: keep it a rim accent
    for (const m of mats) rimOf(m)?.uFlash.value.setRGB(r, r * (kind === "warden" ? 0.45 : 0.35), r * (kind === "warden" ? 1 : 0.25));
    if (aura) {
      const mat = aura.material as THREE.ShaderMaterial;
      mat.uniforms.uStrength.value = (s.wardenShield > 0 ? 1.6 + 0.3 * Math.sin(s.t * 8) : 0.3 + 0.1 * Math.sin(s.t * 3)) * (e.state === "dead" ? 0 : 1);
    }
    const key = e.state + e.attack;
    if (key !== S.state + S.attack) {
      S.state = e.state;
      S.attack = e.attack;
      if (e.state === "dead") a.once("Death", kind === "warden" ? 0.7 : 1);
      else if (e.state === "windup") {
        if (kind === "guardian") a.once(e.attack === "smash" ? "Punch_Right" : "Idle_Gun_Pointing", e.attack === "smash" ? 0.9 : 1);
        else a.once(e.attack === "slam" ? "Sword_Slash" : "Idle_Gun_Pointing", e.attack === "slam" ? 0.75 : 1);
      } else if (e.state === "recover" && (e.attack === "orb" || e.attack === "volley")) a.once("Gun_Shoot", 1.2);
    }
    if (e.state === "move" || e.state === "spawn" || (e.state === "recover" && kind !== "warden" && e.attack === "smash")) {
      const moving = Math.hypot(e.vx, e.vz) > 0.5 || e.state === "move";
      if (kind === "guardian") a.loop(moving ? "Walk" : "Idle_Gun", 1.05, 0.2);
      else a.loop(e.state === "spawn" ? "Idle_Neutral" : "Walk", 0.62, 0.3);
    }
    a.update(dt);
  });
  return <primitive ref={holderRef} object={holder} />;
}

function DroneActor({ sim, id }: { sim: RefObject<MissionState>; id: number }) {
  const rig = useMemo(() => buildDrone(), []);
  const rootRef = useRef<THREE.Group>(null);
  const parts = useRef<{ tilt: THREE.Object3D | null; rotors: THREE.Object3D[]; mats: THREE.MeshStandardMaterial[]; eye: THREE.MeshStandardMaterial | null }>({ tilt: null, rotors: [], mats: [], eye: null });
  const st = useRef({ t: 0, spin: 0, tx: 0, tz: 0, fallV: 0, fallY: 0, dead: false, roll: 0 });
  useEffect(() => {
    const r = rootRef.current;
    if (!r) return;
    parts.current = {
      tilt: r.getObjectByName("drone-tilt") ?? null,
      rotors: r.children[0]?.children.filter((c) => c.name === "drone-rotor") ?? [],
      mats: collectMaterials(r),
      eye: collectMaterials(r).find((m) => m.name === "drone-eye") ?? null,
    };
  }, [rig]);
  useEffect(() => () => { rig.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); }, [rig]);
  useFrame((_, dt) => {
    const s = sim.current, r = rootRef.current, P = parts.current, S = st.current;
    if (!s || !r || !P.tilt) return;
    const e = s.enemies.find((x) => x.id === id);
    if (!e) { r.visible = false; return; }
    r.visible = true;
    S.t += dt;
    if (e.state === "dead") {
      // lose lift: tumble and drop onto the sand, then sink
      if (!S.dead) { S.dead = true; S.fallY = e.y; S.fallV = 0; }
      const ground = heightAt(e.x, e.z) + 0.25;
      S.fallV += 14 * dt;
      S.fallY = Math.max(ground - Math.max(0, e.deadFor - 2.5) * 0.6, S.fallY - S.fallV * dt);
      S.roll += dt * (S.fallY > ground ? 7 : 0);
      r.position.set(e.x, S.fallY, e.z);
      P.tilt.rotation.set(S.roll * 0.6, 0, S.roll);
      for (const m of P.mats) rimOf(m)?.uFlash.value.setRGB(0, 0, 0);
      P.eye?.setValues({ emissiveIntensity: Math.max(0, 0.9 - e.deadFor * 1.5) });
      return;
    }
    S.dead = false;
    r.position.set(e.x, e.y + Math.sin(S.t * 2.3 + id) * 0.08, e.z);
    r.rotation.y = e.yaw;
    // bank into the direction of travel
    const fwd = e.vx * Math.sin(e.yaw) + e.vz * Math.cos(e.yaw);
    const side = -e.vx * Math.cos(e.yaw) + e.vz * Math.sin(e.yaw);
    S.tx += (fwd * 0.06 - S.tx) * Math.min(1, dt * 5);
    S.tz += (-side * 0.08 - S.tz) * Math.min(1, dt * 5);
    P.tilt.rotation.set(S.tx, 0, S.tz);
    const tele = e.state === "windup";
    S.spin += dt * (tele ? 70 : 38);
    for (const rot of P.rotors) rot.rotation.set(0, S.spin, 0);
    P.eye?.setValues({ emissiveIntensity: tele ? 2.4 + 1.6 * Math.sin(s.t * 40) : 0.9 });
    const fl = e.hitFlash > 0 ? 0.6 : 0;
    for (const m of P.mats) rimOf(m)?.uFlash.value.setRGB(fl, fl * 0.3, fl * 0.2);
  });
  return <primitive ref={rootRef} object={rig.root} />;
}

for (const n of [HERO_MODEL, ANDROID_MODEL, "Weapon_SMG", "Weapon_AR", "Weapon_Launcher"]) useGLTF.preload(MODEL(n));
