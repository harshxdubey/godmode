"use client";

// Reusable real-time planet scene. Load it with next/dynamic({ ssr: false }).
// It is DISPLAY-ONLY: it receives values derived from engine GameState and never changes them.
// Phase 3 effects (impacts, shields, ice, lava cracks, regeneration) plug in as `children`,
// which render inside the same Canvas, sharing the camera, lights and SUN_DIR.

import { OrbitControls, Stars } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Component, memo, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { QUALITY_PRESETS, useReducedMotion, useWebGLSupport, type Quality } from "@/lib/graphics";
import { CameraRig } from "./CameraRig";
import type { DamageField } from "./damage/DamageField";
import { Earth, SUN_DIR, type AimHandler, type SurfaceHit } from "./Earth";
import { PlanetContext } from "./PlanetContext";
import { PLANET_LOOKS, type PlanetKind } from "./planetLooks";
import { useWorldTextures } from "./textures";

export interface PlanetSceneProps {
  /** 0–100 from the engine. Drives a subtle visual damage tint only. */
  health: number;
  quality: Quality;
  /** Rendered instead of the canvas when WebGL is unavailable or crashes. */
  fallback: ReactNode;
  /** Phase 3 effect layers, rendered inside the Canvas (inside the shaking root). */
  children?: ReactNode;
  /** Fraction of the limiting viewport dimension the planet (with atmosphere) fills. */
  fill?: number;
  /** Sandbox only: persistent damage field rendered by the surface shader. */
  damageField?: DamageField | null;
  /** Sandbox only: 0 = paused, 1 = normal speed. */
  timeScale?: number;
  /** Sandbox only: called for a deliberate tap/click on the planet (never for drags/pinches). */
  onSurfaceTap?: (hit: SurfaceHit) => void;
  /** Change this number to smoothly re-centre the camera. */
  recenterToken?: number;
  /** Sandbox attack mode (hold powers): one-finger/mouse drags aim instead of rotating the camera. */
  onAim?: AimHandler | null;
  /** Debug: hold the planet's spin. */
  spin?: boolean;
  /** Which world to render (Earth by default; fictional Conquest worlds for levels 2–3). */
  planet?: PlanetKind;
}

class SceneErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("[GODMODE] 3D scene failed, using 2D fallback:", err);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function PlanetSceneInner({
  health, quality, fallback, children, fill, damageField, timeScale = 1, onSurfaceTap, recenterToken = 0, onAim = null, spin = true, planet = "earth",
}: PlanetSceneProps) {
  const webgl = useWebGLSupport();
  const reducedMotion = useReducedMotion();
  const preset = QUALITY_PRESETS[quality];
  const textures = useWorldTextures(planet, preset.anisotropy);
  const damage = Math.max(0, Math.min(1, 1 - health / 100));
  const surfaceRef = useRef<THREE.Mesh>(null);
  const rootRef = useRef<THREE.Group>(null);
  const ctx = useMemo(() => ({ surfaceRef, rootRef, textures }), [textures]);

  if (!webgl) return <>{fallback}</>;

  return (
    <SceneErrorBoundary fallback={fallback}>
      <div className="absolute inset-0">
        <Canvas
          key={quality /* remount so antialias/dpr changes apply */}
          dpr={preset.dpr}
          gl={{ antialias: preset.antialias, powerPreference: "high-performance", alpha: false }}
          camera={{ fov: 40, near: 0.1, far: 400, position: [0.6, 0.25, 14] }}
          onCreated={({ gl }) => gl.setClearColor("#02030a")}
          aria-label="Interactive 3D planet. Drag to rotate, pinch or scroll to zoom."
          role="img"
        >
          <ambientLight intensity={0.015} />
          <directionalLight position={SUN_DIR.clone().multiplyScalar(10)} intensity={2.6} color="#fff6ea" />
          <Stars radius={80} depth={60} count={preset.stars} factor={3.2} saturation={0} fade speed={reducedMotion ? 0 : 0.35} />
          <PlanetContext.Provider value={ctx}>
            <group ref={rootRef}>
              {textures && (
                <Earth
                  textures={textures}
                  segments={preset.segments}
                  surfaceSegments={damageField ? preset.surfaceSegments : preset.segments}
                  spin={spin}
                  damage={damage}
                  reducedMotion={reducedMotion}
                  surfaceRef={surfaceRef}
                  damageField={damageField}
                  timeScale={timeScale}
                  onSurfaceTap={onSurfaceTap}
                  onAim={onAim}
                  look={PLANET_LOOKS[planet]}
                />
              )}
              {textures && children}
            </group>
          </PlanetContext.Provider>
          <OrbitControls
            makeDefault
            enablePan={false}
            enableRotate={!onAim}
            enableDamping
            dampingFactor={0.08}
            rotateSpeed={0.55}
            zoomSpeed={1.1}
            touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }}
          />
          <CameraRig fill={fill} recenterToken={recenterToken} />
        </Canvas>
      </div>
      {!textures && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="gm-label gm-pulse">Acquiring target</span>
        </div>
      )}
      {textures && textures.missing.length > 0 && (
        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] uppercase tracking-[0.2em] text-amber-300/70">
          Procedural placeholder textures ({textures.missing.join(", ")}) — real maps not installed yet
        </div>
      )}
    </SceneErrorBoundary>
  );
}

/** Memoised: re-renders only when health/quality change, not on every UI interaction. */
const PlanetScene = memo(PlanetSceneInner);
export default PlanetScene;
