"use client";

// R3F bridge for the EffectsEngine: drives it every frame (no React state), applies camera
// shake to the scene root, and hands an imperative API to the sandbox UI via onReady.

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import * as THREE from "three";
import type { MeteorPlan } from "@/sandbox/actions";
import type { Vec2, Vec3 } from "@/sandbox/geo";
import type { SurfaceKind } from "@/sandbox/state";
import type { DamageField } from "../damage/DamageField";
import { usePlanet } from "../PlanetContext";
import type { EarthTextures } from "../textures";
import type { BlackHoleStart } from "./BlackHoleFx";
import type { EffectsEngine, FxEvent, ImpactEvent, ImpactGate } from "./EffectsEngine";
import type { SandboxPowerId } from "@/sandbox/registry";
import type { LaserStart } from "./LaserFx";
import type { MeltdownStart } from "./MeltdownFx";

export interface SceneStats {
  asteroids: number;
  pendingMeteors: number;
  particles: number;
  debris: number;
  craters: number;
  burns: number;
  freezes: number;
  laser: boolean;
  blackHole: boolean;
  meltdown: boolean;
  destroyed: boolean;
  emissionScale: number;
  avgFrameMs: number;
  simTime: number;
}

export interface SandboxSceneApi {
  /** Returns false if every asteroid slot is busy. */
  launchAsteroid(id: string, dir: Vec3, radius: number, onImpact: (e: ImpactEvent) => void): boolean;
  /** Schedule every meteor of a deterministic plan; onImpact fires once per landed meteor. */
  launchShower(id: string, plan: MeteorPlan[], radius: number, onImpact: (index: number, dir: Vec3, e: ImpactEvent) => void): void;
  /** Freeze a region; returns how many hot spots were visibly quenched. */
  freeze(dir: Vec3, radius: number): number;
  laserStart(o: LaserStart): boolean;
  laserAim(dir: Vec3 | null): void;
  laserStop(): void;
  startBlackHole(o: BlackHoleStart): boolean;
  startMeltdown(o: MeltdownStart): boolean;
  /** Play the destruction sequence (only once until reset). */
  destroy(): void;
  /** Show the already-destroyed remnant without replaying the sequence (stage rebuilt). */
  showRemnant(): void;
  setIntegrity(v: number): void;
  setFxSettings(s: { shake: number; flash: number }): void;
  /** Land/ocean from the day map at a UV (deterministic for a given texture). */
  classifySurface(uv: Vec2): SurfaceKind;
  /** Clear all visual damage, effects and pending attacks. */
  reset(): void;
  stats(): SceneStats;
  /** Dev/testing: planet-local direction currently facing the camera (offset by lat/lon degrees). */
  facing(dLat?: number, dLon?: number): Vec3 | null;
  /**
   * Conquest defences: `gate` decides the fate of incoming rocks; `blocks` tells sustained powers and
   * freeze whether the shield stops their surface damage right now. Pass nulls to switch defences off.
   */
  setDefences(gate: ImpactGate | null, blocks: ((power: SandboxPowerId) => boolean) | null): void;
}

interface Props {
  engine: EffectsEngine;
  damage: DamageField;
  timeScale: number;
  onReady: (api: SandboxSceneApi | null) => void;
  onFx?: (e: FxEvent) => void;
}

/** Samples the day map once into a small CPU image for land/ocean lookups. */
function makeClassifier(textures: EarthTextures | null): (uv: Vec2) => SurfaceKind {
  const img = textures?.day.image as CanvasImageSource | undefined;
  if (!img) return () => "land";
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return () => "land";
  g.drawImage(img, 0, 0, W, H);
  const data = g.getImageData(0, 0, W, H).data;
  return ([u, v]) => {
    const x = Math.min(W - 1, Math.max(0, Math.floor(u * W)));
    const y = Math.min(H - 1, Math.max(0, Math.floor((1 - v) * H)));
    const i = (y * W + x) * 4;
    const r = data[i], gg = data[i + 1], b = data[i + 2];
    return b > r * 1.25 && b > gg * 0.95 && r < 110 ? "ocean" : "land";
  };
}

export function SandboxEffects({ engine, damage, timeScale, onReady, onFx }: Props) {
  const { surfaceRef, rootRef, textures } = usePlanet();
  const get = useThree((s) => s.get);

  useEffect(() => {
    engine.setFxListener(onFx ?? null);
    return () => engine.setFxListener(null);
  }, [engine, onFx]);

  useEffect(() => {
    const { gl, scene, camera } = get();
    engine.prewarm(gl, scene, camera);
  }, [engine, get]);

  useEffect(() => {
    const classify = makeClassifier(textures);
    onReady({
      launchAsteroid(id, dir, radius, onImpact) {
        const surface = surfaceRef.current;
        if (!surface) return false;
        return engine.launchAsteroid({ id, dir, radius, surface, camera: get().camera, onImpact });
      },
      launchShower(id, plan, radius, onImpact) {
        plan.forEach((m, i) => {
          engine.scheduleMeteor(m.delay, () => {
            const surface = surfaceRef.current;
            if (!surface) return false;
            return engine.launchAsteroid({
              id: `${id}-${i}`, dir: m.dir, radius: radius * m.size, surface, camera: get().camera,
              size: m.size, small: true, onImpact: (e) => onImpact(i, e.dir, e),
            });
          });
        });
      },
      setDefences(gate, blocks) {
        engine.gate = gate;
        damage.blockFn = blocks;
      },
      freeze(dir, radius) {
        const surface = surfaceRef.current;
        return surface ? engine.ice.freeze(dir, radius, surface) : 0;
      },
      laserStart: (o) => engine.laser.start(o),
      laserAim: (dir) => engine.laser.aimAt(dir),
      laserStop: () => engine.laser.stop("release"),
      startBlackHole: (o) => engine.blackHole.start(o),
      startMeltdown: (o) => engine.meltdown.start(o),
      destroy: () => engine.destruction.start(),
      showRemnant: () => engine.destruction.showRemnant(),
      setIntegrity: (v) => engine.setIntegrity(v),
      setFxSettings: (s) => engine.setFxSettings(s.shake, s.flash),
      classifySurface: classify,
      reset() {
        engine.reset();
        damage.reset();
        damage.setTime(0);
      },
      facing(dLat = 0, dLon = 0) {
        const surface = surfaceRef.current;
        if (!surface) return null;
        const cam = get().camera;
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
        const toCam = cam.position.clone().normalize();
        const k = Math.PI / 180;
        const w = toCam.multiplyScalar(Math.cos(dLat * k) * Math.cos(dLon * k))
          .add(up.multiplyScalar(Math.sin(dLat * k)))
          .add(right.multiplyScalar(Math.sin(dLon * k) * Math.cos(dLat * k)))
          .normalize();
        const local = surface.worldToLocal(w.add(surface.getWorldPosition(new THREE.Vector3()))).normalize();
        return [local.x, local.y, local.z];
      },
      stats: () => ({
        asteroids: engine.activeAsteroids,
        pendingMeteors: engine.pendingMeteors,
        particles: engine.liveParticles,
        debris: engine.liveDebris,
        craters: damage.count,
        burns: damage.uniforms.uBurnCount.value,
        freezes: damage.uniforms.uFreezeCount.value,
        laser: engine.laser.active,
        blackHole: engine.blackHole.active,
        meltdown: engine.meltdown.active,
        destroyed: engine.destroyed,
        emissionScale: Math.round(engine.emissionScale * 100) / 100,
        avgFrameMs: Math.round(engine.avgFrameMs * 10) / 10,
        simTime: Math.round(engine.simTime * 100) / 100,
      }),
    });
    return () => onReady(null);
  }, [engine, damage, textures, surfaceRef, get, onReady]);

  useFrame((state, delta) => {
    engine.update(delta, timeScale, surfaceRef.current, state.camera, state.gl.domElement.height);
    damage.setTime(engine.simTime);
    damage.update(surfaceRef.current);
    const root = rootRef.current;
    if (root) root.position.copy(engine.shakeOffset);
  });

  return <primitive object={engine.group} />;
}
