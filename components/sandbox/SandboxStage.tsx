"use client";

// Client-only (loaded with next/dynamic ssr:false): creates the GPU-backed damage field and the
// effects engine for one quality level, renders the planet scene with them, and disposes them.

import { useEffect, useState } from "react";
import type { Quality } from "@/lib/graphics";
import { DamageField } from "@/components/scene/damage/DamageField";
import { Bloom } from "@/components/scene/effects/Bloom";
import { ENGINE_BUDGETS, EffectsEngine, type FxEvent } from "@/components/scene/effects/EffectsEngine";
import { SandboxEffects, type SandboxSceneApi } from "@/components/scene/effects/SandboxEffects";
import PlanetScene from "@/components/scene/PlanetScene";
import type { AimHandler, SurfaceHit } from "@/components/scene/Earth";
import type { PlanetDamage } from "@/sandbox/planetDamage";
import type { DefenceState } from "@/sandbox/defences";
import type { PlanetKind } from "@/components/scene/planetLooks";
import { DefenceLayer } from "@/components/scene/defence/DefenceLayer";

interface Props {
  quality: Quality;
  /** Canonical permanent damage, shared by every quality level. */
  grid: PlanetDamage;
  timeScale: number;
  recenterToken: number;
  onSurfaceTap: (hit: SurfaceHit) => void;
  onReady: (api: SandboxSceneApi | null) => void;
  onAim: AimHandler | null;
  onFx: (e: FxEvent) => void;
  bloom: boolean;
  spin?: boolean;
  /** Which world (Earth in Free Destruction and Conquest level 1; fictional worlds for levels 2–3). */
  planet?: PlanetKind;
  /** Conquest level (defence visuals for 2–3) and per-frame getters for the defence state. */
  level?: 1 | 2 | 3;
  getDefence?: () => DefenceState | null;
  getTime?: () => number;
  getDestroyed?: () => boolean;
}

const FIELD_BUDGETS = {
  low: { craters: 16, burns: 40, freezes: 8 },
  high: { craters: 32, burns: 64, freezes: 16 },
} as const;

export default function SandboxStage({
  quality, grid, timeScale, recenterToken, onSurfaceTap, onReady, onAim, onFx, bloom, spin = true, planet = "earth", level = 1, getDefence, getTime, getDestroyed,
}: Props) {
  // One set of GPU resources per quality level (the parent remounts this component on change).
  const [damage] = useState(() => new DamageField(FIELD_BUDGETS[quality], grid));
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
      onAim={onAim}
      spin={spin}
      planet={planet}
      fallback={
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center">
          <span className="gm-label">No 3D graphics</span>
          <span className="max-w-xs text-[14px] text-[var(--gm-dim)]">GODMODE needs WebGL, which this browser or device does not provide.</span>
        </div>
      }
    >
      <SandboxEffects engine={engine} damage={damage} timeScale={timeScale} onReady={onReady} onFx={onFx} />
      {(level > 1 || planet !== "earth") && getDefence && getTime && getDestroyed && (
        <DefenceLayer planet={planet} level={level} getDefence={getDefence} getTime={getTime} getDestroyed={getDestroyed} />
      )}
      {bloom && quality === "high" && <Bloom />}
    </PlanetScene>
  );
}
