"use client";

// Bangalore Strike Zone — the city-scale 3D stage (client only, loaded with next/dynamic ssr:false).
// It implements the same SandboxSceneApi as the planet stage, so SandboxApp's single action path,
// the power dock, sounds and settings drive it unchanged. Permanent damage lives in CityModel
// (owned by SandboxApp); this component renders it and plays the transient effects.

import { MapControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import type { MapControls as MapControlsImpl } from "three-stdlib";
import type { AimHandler, SurfaceHit } from "@/components/scene/Earth";
import { Bloom } from "@/components/scene/effects/Bloom";
import type { FxEvent } from "@/components/scene/effects/EffectsEngine";
import type { SandboxSceneApi } from "@/components/scene/effects/SandboxEffects";
import { QUALITY_PRESETS, useWebGLSupport, type Quality } from "@/lib/graphics";
import { cityTarget } from "@/sandbox/city/cityFrame";
import type { CityModel } from "@/sandbox/city/cityModel";
import { CityRenderer, SUN, VIEW } from "./cityRenderer";

interface Props {
  quality: Quality;
  model: CityModel;
  timeScale: number;
  recenterToken: number;
  onSurfaceTap: (hit: SurfaceHit) => void;
  onReady: (api: SandboxSceneApi | null) => void;
  onAim: AimHandler | null;
  onFx: (e: FxEvent) => void;
  bloom: boolean;
}


class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn("[GODMODE] city scene failed:", err);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export default function CityStage(props: Props) {
  const webgl = useWebGLSupport();
  const labelNodes = useRef<(HTMLDivElement | null)[]>([]);
  const preset = QUALITY_PRESETS[props.quality];
  const a = props.model.layout.anchor;
  const fallback = (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center">
      <span className="gm-label">No 3D graphics</span>
      <span className="max-w-xs text-[14px] text-[var(--gm-dim)]">GODMODE needs WebGL, which this browser or device does not provide.</span>
    </div>
  );
  if (!webgl) return fallback;
  const high = props.quality === "high";
  return (
    <Boundary fallback={fallback}>
      <div className="absolute inset-0">
        <Canvas
          key={props.quality}
          dpr={preset.dpr}
          shadows={high}
          gl={{ antialias: preset.antialias, powerPreference: "high-performance", alpha: false }}
          camera={{ fov: 38, near: 5, far: 16000, position: [a.x + VIEW.x, VIEW.y, a.z + VIEW.z] }}
          aria-label="Bangalore Strike Zone city map. Drag to pan, pinch or scroll to zoom, two fingers or right-drag to rotate."
          role="img"
        >
          <color attach="background" args={["#05070c"]} />
          <fog attach="fog" args={["#0b0e16", 2600, 7600]} />
          <Sky />
          <hemisphereLight args={["#8ea3cf", "#21170f", 0.55]} />
          <directionalLight
            position={SUN.clone().multiplyScalar(3000).toArray()}
            intensity={1.7}
            color="#ffc996"
            castShadow={high}
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-left={-1400}
            shadow-camera-right={1400}
            shadow-camera-top={1400}
            shadow-camera-bottom={-1400}
            shadow-camera-near={100}
            shadow-camera-far={7000}
            shadow-bias={-0.0004}
          />
          <directionalLight position={[1500, 1200, -1200]} intensity={0.28} color="#7f99d1" />
          <CityWorld {...props} high={high} labels={labelNodes} />
          {props.bloom && high && <Bloom strength={0.55} radius={0.42} threshold={0.82} />}
        </Canvas>
        <LabelLayer model={props.model} nodes={labelNodes} />
      </div>
    </Boundary>
  );
}

function Sky() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { uSun: { value: SUN } },
        vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uSun; varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, -0.2, 1.0);
            vec3 col = mix(vec3(0.09, 0.08, 0.12), vec3(0.015, 0.02, 0.04), smoothstep(0.0, 0.45, h));
            float sun = pow(max(dot(normalize(vec3(vDir.x, 0.0, vDir.z)), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0), 6.0);
            col += vec3(0.38, 0.17, 0.08) * sun * (1.0 - smoothstep(0.0, 0.25, h));
            gl_FragColor = vec4(col, 1.0);
          }`,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh material={mat} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[12000, 32, 16]} />
    </mesh>
  );
}

function CityWorld({ model, high, timeScale, recenterToken, onSurfaceTap, onReady, onAim, onFx, labels }: Props & { high: boolean; labels: React.RefObject<(HTMLDivElement | null)[]> }) {
  const L = model.layout;
  const shakeRef = useRef<THREE.Group>(null);
  // one set of GPU resources + effects per stage instance (remounted per quality level)
  const [r] = useState(() => new CityRenderer(model, high));

  useEffect(() => {
    r.setFxListener(onFx);
  }, [r, onFx]);
  useEffect(() => () => r.dispose(), [r]);
  useEffect(() => {
    if (shakeRef.current) r.setShakeTarget(shakeRef.current);
    onReady(r.api);
    return () => onReady(null);
  }, [r, onReady]);

  useFrame((state, delta) => r.frame(Math.min(delta, 0.1), timeScale, state.camera, state.size.height));

  const { cx, cz } = r.centre;

  return (
    <>
      <group ref={shakeRef}>
        {/* land beyond the zone, fading into the haze so the map never ends at a cliff */}
        <mesh geometry={r.outerGeo} position={[0, -0.3, 0]}>
          <meshStandardMaterial color="#17150f" roughness={1} />
        </mesh>
        <mesh geometry={r.groundGeo} material={r.groundMaterial} rotation-x={-Math.PI / 2} position={[cx, 0, cz]} receiveShadow={high} />
        {r.lakes.map((g, i) => (
          <mesh key={i} geometry={g} material={r.water} position={[0, 0.6, 0]} />
        ))}
        <primitive object={r.buildings} />
        <primitive object={r.trees} />
        <MesaMarker x={L.anchor.x} z={L.anchor.z} />
      </group>
      <primitive object={r.fxRoot} />
      <LabelTracker model={model} nodes={labels} />
      <CityControls model={model} recenterToken={recenterToken} aiming={!!onAim} />
      <CityPointer model={model} buildings={r.buildings} onSurfaceTap={onSurfaceTap} onAim={onAim} />
    </>
  );
}

function MesaMarker({ x, z }: { x: number; z: number }) {
  const ring = useRef<THREE.Mesh>(null);
  const beam = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const k = (t % 2.4) / 2.4;
    if (ring.current) {
      ring.current.scale.setScalar(40 + 90 * k);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    }
    if (beam.current) (beam.current.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.05 * Math.sin(t * 2);
  });
  return (
    <group position={[x, 0, z]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 2, 0]}>
        <ringGeometry args={[0.94, 1, 64]} />
        <meshBasicMaterial color="#4da8ff" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={beam} position={[0, 160, 0]}>
        <cylinderGeometry args={[1.2, 1.2, 320, 8, 1, true]} />
        <meshBasicMaterial color="#4da8ff" transparent opacity={0.18} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}

/** Projects each label's 3D anchor to the screen every frame and moves its DOM node (no React work per frame). */
function LabelTracker({ model, nodes }: { model: CityModel; nodes: React.RefObject<(HTMLDivElement | null)[]> }) {
  const v = useRef(new THREE.Vector3());
  useFrame(({ camera, size }) => {
    const list = nodes.current;
    if (!list) return;
    model.layout.labels.forEach((l, i) => {
      const el = list[i];
      if (!el) return;
      const p = v.current.set(l.x, l.kind === "landmark" ? 60 : 10, l.z).project(camera);
      const visible = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1;
      el.style.opacity = visible ? "1" : "0";
      el.style.transform = `translate(-50%, -50%) translate(${((p.x + 1) / 2) * size.width}px, ${((1 - p.y) / 2) * size.height}px)`;
    });
  });
  return null;
}

function LabelLayer({ model, nodes }: { model: CityModel; nodes: React.RefObject<(HTMLDivElement | null)[]> }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[1] overflow-hidden" aria-hidden>
      {model.layout.labels.map((l, i) => (
        <div
          key={l.text}
          ref={(el) => {
            if (nodes.current) nodes.current[i] = el;
          }}
          className="absolute left-0 top-0 whitespace-nowrap opacity-0 transition-opacity duration-300"
        >
          {l.kind === "landmark" ? (
            <div className="flex items-center gap-1.5 rounded-full bg-black/35 px-2 py-0.5 backdrop-blur-[2px]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--gm-accent)] shadow-[0_0_8px_var(--gm-accent)]" />
              <span className="gm-label text-[10px] text-white/90">{l.text}</span>
            </div>
          ) : (
            <span className={`gm-label text-[9px] ${l.kind === "water" ? "text-[#9fd0e6]/75" : "text-white/45"}`}>{l.text}</span>
          )}
        </div>
      ))}
    </div>
  );
}

function CityControls({ model, recenterToken, aiming }: { model: CityModel; recenterToken: number; aiming: boolean }) {
  const ref = useRef<MapControlsImpl>(null);
  const get = useThree((s) => s.get);
  const { x0, x1, z0, z1 } = model.layout.bounds;
  const a = model.layout.anchor;
  const anim = useRef({ t: 1, fromT: new THREE.Vector3(), fromP: new THREE.Vector3(), toT: new THREE.Vector3(), toP: new THREE.Vector3() });
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const c = ref.current;
    if (!c) return;
    const an = anim.current;
    an.fromT.copy(c.target);
    an.fromP.copy(get().camera.position);
    an.toT.set(a.x, 0, a.z);
    an.toP.copy(an.toT).add(VIEW);
    an.t = 0;
  }, [recenterToken, get, a.x, a.z]);

  useFrame((state, delta) => {
    const c = ref.current;
    if (!c) return;
    const cam = state.camera;
    const an = anim.current;
    if (an.t < 1) {
      an.t = Math.min(1, an.t + delta / 0.9);
      const e = 1 - Math.pow(1 - an.t, 3);
      c.target.lerpVectors(an.fromT, an.toT, e);
      cam.position.lerpVectors(an.fromP, an.toP, e);
      c.update();
    }
    // keep the view over the zone
    const t = c.target;
    const cx = Math.max(x0, Math.min(x1, t.x)), cz = Math.max(z0, Math.min(z1, t.z));
    if (cx !== t.x || cz !== t.z || t.y !== 0) {
      cam.position.x += cx - t.x;
      cam.position.z += cz - t.z;
      t.set(cx, 0, cz);
    }
  });

  return (
    <MapControls
      ref={ref}
      makeDefault
      target={[a.x, 0, a.z]}
      enableDamping
      dampingFactor={0.08}
      screenSpacePanning={false}
      minDistance={140}
      maxDistance={3600}
      minPolarAngle={0.12}
      maxPolarAngle={1.22}
      enablePan={!aiming}
      enableRotate={!aiming}
      zoomSpeed={1.05}
    />
  );
}

/** Taps and laser drags, picked with cheap math (ground plane; buildings only for a tap). */
function CityPointer({
  model, buildings, onSurfaceTap, onAim,
}: { model: CityModel; buildings: THREE.InstancedMesh; onSurfaceTap: (hit: SurfaceHit) => void; onAim: AimHandler | null }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const tapRef = useRef(onSurfaceTap);
  const aimRef = useRef(onAim);
  useEffect(() => {
    tapRef.current = onSurfaceTap;
    aimRef.current = onAim;
  });

  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitP = new THREE.Vector3();
    const { x0, x1, z0, z1 } = model.layout.bounds;
    const pick = (e: PointerEvent, precise: boolean): SurfaceHit | null => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      let p: THREE.Vector3 | null = null;
      if (precise) {
        const hits = ray.intersectObject(buildings, false);
        if (hits.length) p = hits[0].point;
      }
      if (!p) p = ray.ray.intersectPlane(plane, hitP);
      if (!p || p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) return null;
      return { ...cityTarget(p.x, p.z), worldPoint: [p.x, p.y, p.z] };
    };
    const down = new Map<number, { x: number; y: number; t: number }>();
    let aiming = -1;
    const onDown = (e: PointerEvent) => {
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
      if (aimRef.current && e.isPrimary && down.size === 1) {
        aiming = e.pointerId;
        aimRef.current("start", pick(e, false));
      }
    };
    const onMove = (e: PointerEvent) => {
      if (aiming === e.pointerId && aimRef.current) aimRef.current("move", pick(e, false));
    };
    const onUp = (e: PointerEvent) => {
      const d = down.get(e.pointerId);
      const many = down.size > 1;
      down.delete(e.pointerId);
      if (aiming === e.pointerId) {
        aiming = -1;
        aimRef.current?.("end", null);
        return;
      }
      if (!d || many || e.type === "pointercancel") return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 600) return;
      const hit = pick(e, true);
      if (hit) tapRef.current(hit);
    };
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [gl, camera, buildings, model]);

  return null;
}
