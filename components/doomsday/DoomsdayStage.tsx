"use client";

// Doomsday Protocol 3D stage (load with next/dynamic, ssr: false). Two complete worlds in one scene, each
// with its OWN damage field, effects engine and planet context — so every existing power, crater, burn,
// freeze and the destruction sequence work on each world independently — plus the dimensional rift,
// the real-time opening cinematic camera, and a frame ticker that drives the mission simulation.
// Display-only: the app owns all game state and hands this stage a view snapshot to read each frame.

import { OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { QUALITY_PRESETS, useReducedMotion, useWebGLSupport, type Quality } from "@/lib/graphics";
import { DamageField } from "@/components/scene/damage/DamageField";
import { Bloom } from "@/components/scene/effects/Bloom";
import { ENGINE_BUDGETS, EffectsEngine, type FxEvent } from "@/components/scene/effects/EffectsEngine";
import { SandboxEffects, type SandboxSceneApi } from "@/components/scene/effects/SandboxEffects";
import { Earth, SUN_DIR, type AimHandler, type SurfaceHit } from "@/components/scene/Earth";
import { PlanetContext } from "@/components/scene/PlanetContext";
import { PLANET_LOOKS, type PlanetKind } from "@/components/scene/planetLooks";
import { useWorldTextures } from "@/components/scene/textures";
import type { PlanetDamage } from "@/sandbox/planetDamage";
import type { Vec3 } from "@/sandbox/geo";
import { INCURSION, type WorldIndex } from "@/sandbox/doomsday/incursion";
import { RiftVisuals, type FragmentView } from "./RiftVisuals";
import { worldAxis, worldPosition } from "./layout";

export type StagePhase = "title" | "cinematic" | "playing" | "ending";

/** What the stage reads every frame (owned and mutated by the app; never React state). */
export interface DoomsdayView {
  phase: StagePhase;
  /** Seconds into the opening cinematic. */
  cineT: number;
  /** Displayed distance between the worlds (eased by the app). */
  distance: number;
  rift: number;
  open: number;
  field: number;
  lightning: number;
  /** World B (the other reality) emerging through the rift, 0…1. */
  emerge: number;
  fragments: { id: number; world: WorldIndex; progress: number; lane: number; alive: boolean }[];
  flash: number;
  shake: number;
  /** Change to re-frame the camera on the play view. */
  recenter: number;
  timeScale: number;
}

export interface WorldApi extends SandboxSceneApi {
  /** Planet-local direction of the point on this world facing the rift. */
  towardRift(): Vec3 | null;
}

export interface StageApi {
  worlds: [WorldApi | null, WorldApi | null];
  wave(kind: "pulse" | "gravity" | "seal" | "stabilize", world?: WorldIndex): void;
  burstAtFragment(id: number): void;
}

interface Props {
  quality: Quality;
  /** 0 = paused. */
  timeScale: number;
  grids: [PlanetDamage, PlanetDamage];
  view: React.RefObject<DoomsdayView>;
  integrity: React.RefObject<[number, number]>;
  bloom: boolean;
  onTick: (dt: number) => void;
  onReady: (api: StageApi | null) => void;
  onWorldTap: (world: WorldIndex, hit: SurfaceHit) => void;
  onWorldAim: [AimHandler, AimHandler] | null;
  onFragmentTap: (id: number) => void;
  onRiftTap: () => void;
  onFx: (e: FxEvent) => void;
}

const KINDS: [PlanetKind, PlanetKind] = ["veyra", "veyra_omega"];
const FIELD_BUDGETS = {
  low: { craters: 12, burns: 32, freezes: 6 },
  high: { craters: 24, burns: 48, freezes: 12 },
} as const;
const TAP_MAX_MOVE_PX = 10;
const TAP_MAX_MS = 450;
/** Screen-space radius (CSS px) that counts as tapping a fragment. */
const FRAGMENT_TAP_PX = 44;


class StageErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("[GODMODE] Doomsday scene failed:", err);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// ---------------- one world ----------------

function WorldSlot({
  index, quality, timeScale, grid, view, integrity, onApi, onTap, onAim, onFx,
}: {
  index: WorldIndex;
  quality: Quality;
  timeScale: number;
  grid: PlanetDamage;
  view: React.RefObject<DoomsdayView>;
  integrity: React.RefObject<[number, number]>;
  onApi: (i: WorldIndex, api: WorldApi | null) => void;
  onTap: (i: WorldIndex, hit: SurfaceHit) => void;
  onAim: AimHandler | null;
  onFx: (e: FxEvent) => void;
}) {
  const preset = QUALITY_PRESETS[quality];
  const reducedMotion = useReducedMotion();
  const textures = useWorldTextures(KINDS[index], preset.anisotropy);
  const surfaceRef = useRef<THREE.Mesh>(null);
  const rootRef = useRef<THREE.Group>(null);
  const placeRef = useRef<THREE.Group>(null);
  const ctx = useMemo(() => ({ surfaceRef, rootRef, textures }), [textures]);
  const [damage] = useState(() => new DamageField(FIELD_BUDGETS[quality], grid));
  const [engine] = useState(() => new EffectsEngine(damage, ENGINE_BUDGETS[quality]));
  const size = useThree((s) => s.size);
  const [health, setHealth] = useState(0);

  useEffect(() => () => {
    engine.dispose();
    damage.dispose();
  }, [engine, damage]);

  const onReady = useMemo(
    () => (api: SandboxSceneApi | null) => {
      if (!api) return onApi(index, null);
      onApi(index, {
        ...api,
        towardRift() {
          const s = surfaceRef.current;
          const place = placeRef.current;
          if (!s || !place) return null;
          const p = place.getWorldPosition(new THREE.Vector3());
          // the point on the surface facing the origin (the rift), in planet-local space
          const target = p.clone().multiplyScalar(-1).normalize().add(p);
          const local = s.worldToLocal(target).normalize();
          return [local.x, local.y, local.z];
        },
      });
    },
    [onApi, index],
  );

  const axis = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const v = view.current;
    const g = placeRef.current;
    if (!g || !v) return;
    worldAxis(size.width / size.height, axis);
    worldPosition(index, v.distance, axis, v.emerge, g.position);
    const sc = index === 1 ? Math.max(0.001, v.emerge) : 1;
    g.scale.setScalar(sc);
    g.visible = index === 0 || v.emerge > 0.01;
    const integ = integrity.current?.[index] ?? 100;
    const h = Math.round((1 - integ / 100) * 20) / 20;
    if (h !== health) setHealth(h);
  });

  return (
    <group ref={placeRef}>
      <PlanetContext.Provider value={ctx}>
        <group ref={rootRef}>
          {textures && (
            <Earth
              textures={textures}
              segments={preset.segments}
              surfaceSegments={preset.surfaceSegments}
              damage={health}
              reducedMotion={reducedMotion}
              surfaceRef={surfaceRef}
              damageField={damage}
              timeScale={timeScale}
              onSurfaceTap={(hit) => onTap(index, hit)}
              onAim={onAim}
              look={PLANET_LOOKS[KINDS[index]]}
            />
          )}
          {textures && <SandboxEffects engine={engine} damage={damage} timeScale={timeScale} onReady={onReady} onFx={onFx} />}
        </group>
      </PlanetContext.Provider>
    </group>
  );
}

// ---------------- rift + fragments ----------------

function RiftLayer({
  view, onFragmentTap, onRiftTap, apiRef,
}: {
  view: React.RefObject<DoomsdayView>;
  onFragmentTap: (id: number) => void;
  onRiftTap: () => void;
  apiRef: React.RefObject<{ wave: StageApi["wave"]; burst: StageApi["burstAtFragment"] } | null>;
}) {
  const [rift] = useState(() => new RiftVisuals());
  const size = useThree((s) => s.size);
  const reducedMotion = useReducedMotion();
  const scratchRef = useRef({ axis: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), frags: [] as FragmentView[], t: 0 });
  const down = useRef({ x: 0, y: 0, t: 0 });

  useEffect(() => () => rift.dispose(), [rift]);

  // Fragments are small and fast: pick them in screen space with a generous radius (thumb-sized), before the
  // 3D handlers see the tap. A hit returns true from onFragmentTap's caller so the world below is not struck.
  const get = useThree((s) => s.get);
  useEffect(() => {
    const el = get().gl.domElement;
    const start = { x: 0, y: 0, t: 0, n: 0 };
    const v3 = new THREE.Vector3();
    const down = (e: PointerEvent) => {
      start.n++;
      Object.assign(start, { x: e.clientX, y: e.clientY, t: performance.now() });
    };
    const up = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_MAX_MOVE_PX || performance.now() - start.t > TAP_MAX_MS) return;
      const rect = el.getBoundingClientRect();
      const cam = get().camera;
      let best: { id: number; d: number } | null = null;
      for (const f of scratchRef.current.frags) {
        v3.copy(f.pos).project(cam);
        if (v3.z > 1) continue;
        const sx = rect.left + ((v3.x + 1) / 2) * rect.width;
        const sy = rect.top + ((1 - v3.y) / 2) * rect.height;
        const d = Math.hypot(sx - e.clientX, sy - e.clientY);
        if (d <= FRAGMENT_TAP_PX && (!best || d < best.d)) best = { id: f.id, d };
      }
      if (best) onFragmentTap(best.id);
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointerup", up, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointerup", up, true);
    };
  }, [get, onFragmentTap]);

  const fragmentPos = (f: DoomsdayView["fragments"][number], out: THREE.Vector3) => {
    const v = view.current!;
    const scratch = scratchRef.current;
    worldAxis(size.width / size.height, scratch.axis);
    const w = worldPosition(f.world, v.distance, scratch.axis, v.emerge, new THREE.Vector3());
    // start: on the rift, offset along its length; end: the world's atmosphere facing the rift
    const perp = new THREE.Vector3(-scratch.axis.y, scratch.axis.x, 0.25).normalize();
    const start = perp.multiplyScalar(f.lane * 0.9);
    const end = w.clone().add(w.clone().multiplyScalar(-1).normalize().multiplyScalar(1.16));
    const k = f.progress * f.progress * (3 - 2 * f.progress);
    out.copy(start).lerp(end, k);
    out.z += Math.sin(Math.PI * k) * 0.6; // arc towards the camera so the path reads
    return out;
  };

  useEffect(() => {
    apiRef.current = {
      wave(kind, world) {
        const v = view.current!;
        const scratch = scratchRef.current;
        worldAxis(size.width / size.height, scratch.axis);
        if (kind === "gravity" && world !== undefined) {
          const p = worldPosition(world, v.distance, scratch.axis, v.emerge, new THREE.Vector3());
          rift.wave(p, scratch.axis, "#7cc8ff", 2.6, 1.0);
          rift.wave(p, scratch.axis, "#ffffff", 1.8, 0.7);
          return;
        }
        const color = kind === "pulse" ? "#d7b8ff" : kind === "seal" ? "#ffffff" : "#7ff0ff";
        rift.wave(new THREE.Vector3(), scratch.axis, color, kind === "seal" ? 9 : 3.2, kind === "seal" ? 1.8 : 1.0);
        if (kind === "pulse") rift.wave(new THREE.Vector3(), scratch.axis, "#ff4d6d", 2.2, 0.8);
      },
      burst(id) {
        const f = view.current?.fragments.find((x) => x.id === id);
        if (f) rift.burst(fragmentPos(f, new THREE.Vector3()));
      },
    };
    return () => {
      apiRef.current = null;
    };
  });

  useFrame((state, delta) => {
    const v = view.current;
    if (!v) return;
    const scratch = scratchRef.current;
    scratch.t += Math.min(delta, 0.1);
    worldAxis(size.width / size.height, scratch.axis);
    worldPosition(0, v.distance, scratch.axis, 1, scratch.a);
    worldPosition(1, v.distance, scratch.axis, v.emerge, scratch.b);
    scratch.frags.length = 0;
    for (const f of v.fragments) {
      if (!f.alive) continue;
      scratch.frags.push({ id: f.id, alive: true, pos: fragmentPos(f, new THREE.Vector3()) });
    }
    rift.update({
      t: scratch.t, dt: Math.min(delta, 0.1), camera: state.camera, open: v.open, strength: v.rift, field: v.field,
      a: scratch.a, b: scratch.b, scaleA: 1, scaleB: Math.max(0.001, v.emerge), lightning: v.lightning, axis: scratch.axis,
      fragments: scratch.frags, flash: v.flash, reducedMotion,
    });
  });

  const isTap = (e: ThreeEvent<PointerEvent>) => {
    const d = down.current;
    return Math.hypot(e.nativeEvent.clientX - d.x, e.nativeEvent.clientY - d.y) <= TAP_MAX_MOVE_PX && performance.now() - d.t <= TAP_MAX_MS;
  };
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    down.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, t: performance.now() };
  };

  return (
    <>
      <primitive object={rift.group} />
      <primitive
        object={rift.riftHit}
        onPointerDown={onDown}
        onPointerUp={(e: ThreeEvent<PointerEvent>) => {
          if (!isTap(e) || (view.current?.open ?? 0) < 0.3) return;
          e.stopPropagation();
          onRiftTap();
        }}
      />
    </>
  );
}

// ---------------- camera: cinematic keyframes, then free orbit ----------------

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

function DirectorCamera({ view, aiming }: { view: React.RefObject<DoomsdayView>; aiming: boolean }) {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const reducedMotion = useReducedMotion();
  const mode = useRef<StagePhase | null>(null);
  const seenRecenter = useRef(0);
  const settle = useRef(0);
  const tmp = useMemo(() => ({ axis: new THREE.Vector3(), pos: new THREE.Vector3(), look: new THREE.Vector3(), a: new THREE.Vector3(), lookAt: new THREE.Vector3() }), []);

  /** Where the camera looks in play: a little above the rift, so the scene sits between the HUD and the dock. */
  const aim = (out: THREE.Vector3) => out.set(0, size.width / size.height >= 1 ? 0.3 : 1.15, 0);
  /** The play view: both worlds and the rift in frame, a little above and in front. */
  const playPose = (out: THREE.Vector3) => {
    const cam = get().camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    // start distance + atmosphere + room for the HUD above and the dock below (fixed framing: the worlds visibly close in)
    const along = INCURSION.startDistance / 2 + (aspect >= 1 ? 1.3 : 2.9);
    const across = 1.6;
    const d = aspect >= 1 ? Math.max(along / (tanV * aspect), across / tanV) : Math.max(along / tanV, across / (tanV * aspect));
    return out.set(0.1, 0.32, 1).normalize().multiplyScalar(d * 0.92).add(aim(tmp.look));
  };

  useFrame((state, delta) => {
    const v = view.current;
    if (!v) return;
    const cam = state.camera;
    const controls = get().controls as OrbitControlsImpl | null;
    worldAxis(size.width / size.height, tmp.axis);
    const play = playPose(tmp.pos.clone());

    if (v.phase === "title" || v.phase === "cinematic") {
      mode.current = v.phase;
      if (controls) controls.enabled = false;
      const t = v.cineT;
      // keyframes: close on Veyra → the rift tears open → pull back as Veyra-Ω emerges → wide on both
      const a = worldPosition(0, v.distance, tmp.axis, 1, tmp.a);
      const k1 = a.clone().add(new THREE.Vector3(0.6, 0.35, 3.1));
      const look1 = a.clone();
      const k2 = a.clone().multiplyScalar(0.45).add(new THREE.Vector3(0.4, 0.7, 6.2));
      const look2 = a.clone().multiplyScalar(0.45);
      const k3 = play.clone().multiplyScalar(1.12).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.25);
      const k4 = play.clone();
      let pos: THREE.Vector3, look: THREE.Vector3;
      if (t < 8) {
        const f = ease(t / 8);
        pos = k1.clone().add(new THREE.Vector3(0, 0, 1.2 * (1 - f))); // slow push-in
        look = look1;
      } else if (t < 12) {
        const f = ease((t - 8) / 4);
        pos = k1.clone().lerp(k2, f);
        look = look1.clone().lerp(look2, f);
      } else if (t < 17) {
        const f = ease((t - 12) / 5);
        pos = k2.clone().lerp(k3, f);
        look = look2.clone().lerp(new THREE.Vector3(), f);
      } else {
        const f = ease((t - 17) / 4);
        pos = k3.clone().lerp(k4, f);
        look = new THREE.Vector3().lerp(aim(tmp.look), f);
      }
      cam.position.copy(pos);
      tmp.lookAt.copy(look);
      cam.lookAt(tmp.lookAt);
      return;
    }

    // entering play (after the cinematic or a skip/replay): settle onto the play pose, then hand over
    if (mode.current !== "playing" && mode.current !== "ending") {
      mode.current = v.phase;
      settle.current = 1;
      if (controls) {
        controls.target.copy(aim(tmp.look));
        const d = play.length();
        controls.minDistance = d * 0.45;
        controls.maxDistance = d * 1.6;
      }
    }
    mode.current = v.phase;
    if (v.recenter !== seenRecenter.current) {
      seenRecenter.current = v.recenter;
      settle.current = 1;
    }
    if (settle.current > 0) {
      const k = Math.min(1, delta * (reducedMotion ? 6 : 2.4));
      cam.position.lerp(play, k);
      cam.lookAt(aim(tmp.look));
      if (controls) controls.target.copy(aim(tmp.look));
      if (cam.position.distanceTo(play) < 0.01) settle.current = 0;
    }
    if (controls) {
      controls.enabled = settle.current === 0;
      controls.enableRotate = !aiming;
    }
  });

  useEffect(() => {
    const oc = get().controls as OrbitControlsImpl | null;
    if (!oc) return;
    const stop = () => {
      settle.current = 0;
    };
    oc.addEventListener("start", stop);
    return () => oc.removeEventListener("start", stop);
  });

  return null;
}

/** Camera shake and the simulation tick (one place, once per frame). */
function Ticker({ view, onTick, shakeRoot }: { view: React.RefObject<DoomsdayView>; onTick: (dt: number) => void; shakeRoot: React.RefObject<THREE.Group | null> }) {
  const t = useRef(0);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    onTick(dt);
    t.current += dt;
    const s = view.current?.shake ?? 0;
    const g = shakeRoot.current;
    if (g) g.position.set(Math.sin(t.current * 47) * s, Math.cos(t.current * 39) * s * 0.8, Math.sin(t.current * 31 + 1) * s * 0.5);
  });
  return null;
}

// ---------------- the stage ----------------

export default function DoomsdayStage(props: Props) {
  const { quality, timeScale, grids, view, integrity, bloom, onTick, onReady, onWorldTap, onWorldAim, onFragmentTap, onRiftTap, onFx } = props;
  const webgl = useWebGLSupport();
  const reducedMotion = useReducedMotion();
  const preset = QUALITY_PRESETS[quality];
  const shakeRoot = useRef<THREE.Group>(null);
  const worlds = useRef<[WorldApi | null, WorldApi | null]>([null, null]);
  const riftApi = useRef<{ wave: StageApi["wave"]; burst: StageApi["burstAtFragment"] } | null>(null);

  const publish = useMemo(
    () => () =>
      onReady({
        worlds: worlds.current,
        wave: (k, w) => riftApi.current?.wave(k, w),
        burstAtFragment: (id) => riftApi.current?.burst(id),
      }),
    [onReady],
  );
  const onApi = useMemo(
    () => (i: WorldIndex, api: WorldApi | null) => {
      worlds.current = (i === 0 ? [api, worlds.current[1]] : [worlds.current[0], api]) as [WorldApi | null, WorldApi | null];
      publish();
    },
    [publish],
  );
  useEffect(() => () => onReady(null), [onReady]);

  if (!webgl) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center">
        <span className="gm-label">No 3D graphics</span>
        <span className="max-w-xs text-[14px] text-[var(--gm-dim)]">Doomsday Protocol needs WebGL, which this browser or device does not provide.</span>
      </div>
    );
  }

  return (
    <StageErrorBoundary fallback={<div className="absolute inset-0 flex items-center justify-center"><span className="gm-label">The 3D scene failed to start.</span></div>}>
      <div className="absolute inset-0">
        <Canvas
          dpr={preset.dpr}
          gl={{ antialias: preset.antialias, powerPreference: "high-performance", alpha: false }}
          camera={{ fov: 40, near: 0.1, far: 500, position: [0, 0.5, 18] }}
          onCreated={({ gl }) => gl.setClearColor("#010105")}
          aria-label="Two worlds pulled together through a dimensional rift. Tap a world, the rift or a fragment to act."
          role="img"
        >
          <ambientLight intensity={0.02} />
          <directionalLight position={SUN_DIR.clone().multiplyScalar(10)} intensity={2.6} color="#fff3e6" />
          {/* a dim crimson back light from the rift */}
          <pointLight position={[0, 0, 0]} intensity={2.5} distance={9} color="#ff2a50" decay={1.6} />
          <Stars radius={120} depth={80} count={preset.stars} factor={3.4} saturation={0} fade speed={reducedMotion ? 0 : 0.3} />
          <group ref={shakeRoot}>
            <WorldSlot index={0} quality={quality} timeScale={timeScale} grid={grids[0]} view={view} integrity={integrity} onApi={onApi} onTap={onWorldTap} onAim={onWorldAim?.[0] ?? null} onFx={onFx} />
            <WorldSlot index={1} quality={quality} timeScale={timeScale} grid={grids[1]} view={view} integrity={integrity} onApi={onApi} onTap={onWorldTap} onAim={onWorldAim?.[1] ?? null} onFx={onFx} />
            <RiftLayer view={view} onFragmentTap={onFragmentTap} onRiftTap={onRiftTap} apiRef={riftApi} />
          </group>
          <OrbitControls
            makeDefault
            enablePan={false}
            enableDamping
            dampingFactor={0.08}
            rotateSpeed={0.5}
            zoomSpeed={1}
            touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }}
          />
          <DirectorCamera view={view} aiming={!!onWorldAim} />
          <Ticker view={view} onTick={onTick} shakeRoot={shakeRoot} />
          {bloom && quality === "high" && <Bloom strength={0.55} threshold={0.8} />}
        </Canvas>
      </div>
    </StageErrorBoundary>
  );
}
