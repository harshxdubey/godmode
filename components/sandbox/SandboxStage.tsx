"use client";

// Client-only (loaded with next/dynamic ssr:false): creates the GPU-backed damage field and the
// effects engine for one quality level, renders the planet scene with them, and disposes them.

import { useEffect, useState } from "react";
import type { Quality } from "@/lib/graphics";
import { DamageField } from "@/components/scene/damage/DamageField";
import { ENGINE_BUDGETS, EffectsEngine } from "@/components/scene/effects/EffectsEngine";
import { SandboxEffects, type SandboxSceneApi } from "@/components/scene/effects/SandboxEffects";
import PlanetScene from "@/components/scene/PlanetScene";
import type { SurfaceHit } from "@/components/scene/Earth";

interface Props {
  quality: Quality;
  timeScale: number;
  recenterToken: number;
  onSurfaceTap: (hit: SurfaceHit) => void;
  onReady: (api: SandboxSceneApi | null) => void;
}

const MAX_LIVE_CRATERS = { low: 16, high: 32 } as const;

export default function SandboxStage({ quality, timeScale, recenterToken, onSurfaceTap, onReady }: Props) {
  // One set of GPU resources per quality level (the parent remounts this component on change).
  const [damage] = useState(() => new DamageField(MAX_LIVE_CRATERS[quality], quality === "high" ? 2048 : 1024));
  const [engine] = useState(() => new EffectsEngine(damage, ENGINE_BUDGETS[quality]));

  useEffect(() => {
    return () => {
      engine.dispose();
      damage.dispose();
    };
  }, [engine, damage]);

  return (
    <PlanetScene
      health={100}
      quality={quality}
      fill={0.97}
      damageField={damage}
      timeScale={timeScale}
      onSurfaceTap={onSurfaceTap}
      recenterToken={recenterToken}
      fallback={
        <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-slate-300">
          The Destruction Sandbox needs 3D graphics (WebGL), which this device or browser doesn’t provide.
          Guardian vs CHAOS still works in 2D.
        </div>
      }
    >
      <SandboxEffects engine={engine} damage={damage} timeScale={timeScale} onReady={onReady} />
    </PlanetScene>
  );
}
