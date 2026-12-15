"use client";

// R3F bridge for the EffectsEngine: drives it every frame (no React state), applies camera
// shake to the scene root, and hands an imperative API to the sandbox UI via onReady.

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import type * as THREE from "three";
import type { SurfaceKind } from "@/sandbox/state";
import type { Vec2, Vec3 } from "@/sandbox/geo";
import type { DamageField } from "../damage/DamageField";
import { usePlanet } from "../PlanetContext";
import type { EarthTextures } from "../textures";
import type { EffectsEngine, ImpactEvent } from "./EffectsEngine";

export interface SandboxSceneApi {
  /** Returns false if every asteroid slot is busy. */
  launchAsteroid(id: string, dir: Vec3, radius: number, onImpact: (e: ImpactEvent) => void): boolean;
  /** Land/ocean from the day map at a UV (deterministic for a given texture). */
  classifySurface(uv: Vec2): SurfaceKind;
  /** Clear all visual damage, particles and pending attacks. */
  reset(): void;
  stats(): { asteroids: number; particles: number; debris: number; craters: number; emissionScale: number; avgFrameMs: number; simTime: number; liveCraterUniform: number | null };
}

interface Props {
  engine: EffectsEngine;
  damage: DamageField;
  timeScale: number;
  onReady: (api: SandboxSceneApi | null) => void;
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

export function SandboxEffects({ engine, damage, timeScale, onReady }: Props) {
  const { surfaceRef, rootRef, textures } = usePlanet();
  const get = useThree((s) => s.get);

  useEffect(() => {
    const classify = makeClassifier(textures);
    onReady({
      launchAsteroid(id, dir, radius, onImpact) {
        const surface = surfaceRef.current;
        if (!surface) return false;
        return engine.launchAsteroid({ id, dir, radius, surface, camera: get().camera, onImpact });
      },
      classifySurface: classify,
      reset() {
        engine.reset();
        damage.reset();
        damage.setTime(0);
      },
      stats: () => ({
        asteroids: engine.activeAsteroids,
        particles: engine.liveParticles,
        debris: engine.liveDebris,
        craters: damage.count,
        emissionScale: Math.round(engine.emissionScale * 100) / 100,
        avgFrameMs: Math.round(engine.avgFrameMs * 10) / 10,
        simTime: Math.round(engine.simTime * 10) / 10,
        liveCraterUniform: (surfaceRef.current?.material as THREE.ShaderMaterial | undefined)?.uniforms?.uCraterCount?.value ?? null,
      }),
    });
    return () => onReady(null);
  }, [engine, damage, textures, surfaceRef, get, onReady]);

  useFrame((state, delta) => {
    const cam = state.camera as THREE.PerspectiveCamera;
    engine.update(delta, timeScale, surfaceRef.current, state.gl.domElement.height, cam.fov);
    damage.setTime(engine.simTime);
    damage.update(surfaceRef.current);
    const root = rootRef.current;
    if (root) root.position.copy(engine.shakeOffset);
  });

  return <primitive object={engine.group} />;
}
