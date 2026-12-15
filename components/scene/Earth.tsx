"use client";

// The hero planet: surface shader (day/night/specular/rim + persistent damage), independent cloud
// shell (with holes blasted over live craters), and an outer Fresnel atmosphere.
// Display-only: it never changes game state. Taps are reported via onSurfaceTap.

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { SurfaceTarget, Vec3 } from "@/sandbox/geo";
import { dirToUv } from "@/sandbox/geo";
import { emptyDamageUniforms, type DamageField } from "./damage/DamageField";
import { atmosphereFragment, atmosphereVertex, earthFragment, earthVertex } from "./shaders";
import type { EarthTextures } from "./textures";

export const EARTH_RADIUS = 1;
export const ATMOSPHERE_SCALE = 1.12;
export const AXIAL_TILT = THREE.MathUtils.degToRad(23.4);
/** Fixed world-space sun direction (upper right, slightly toward camera). */
export const SUN_DIR = new THREE.Vector3(1, 0.35, 0.55).normalize();

/** A tap is an attack only if the pointer barely moved, was quick, and no pinch happened. */
const TAP_MAX_MOVE_PX = 8;
const TAP_MAX_MS = 450;

export interface SurfaceHit extends SurfaceTarget {
  worldPoint: Vec3;
}

interface Props {
  textures: EarthTextures;
  segments: number;
  /** 0 healthy … 1 destroyed; derived from engine health. */
  damage: number;
  reducedMotion: boolean;
  surfaceRef: RefObject<THREE.Mesh | null>;
  damageField?: DamageField | null;
  /** 0 = paused, 1 = normal. */
  timeScale?: number;
  onSurfaceTap?: (hit: SurfaceHit) => void;
}

const noRaycast = () => null;

export function Earth({ textures, segments, damage, reducedMotion, surfaceRef, damageField, timeScale = 1, onSurfaceTap }: Props) {
  const cloudsRef = useRef<THREE.Mesh>(null);
  const surfaceMatRef = useRef<THREE.ShaderMaterial>(null);
  const maxCraters = damageField?.max ?? 1;

  const damageUniforms = useMemo(() => damageField?.uniforms ?? emptyDamageUniforms(1), [damageField]);

  const surfaceUniforms = useMemo(
    () => ({
      uDay: { value: textures.day },
      uNight: { value: textures.night },
      uSpecular: { value: textures.specular ?? textures.day },
      uHasSpecular: { value: textures.specular ? 1 : 0 },
      uSunDir: { value: SUN_DIR },
      uDamage: { value: 0 },
      ...damageUniforms, // shared objects: DamageField updates .value in place
    }),
    [textures, damageUniforms],
  );
  const defines = useMemo(() => ({ MAX_CRATERS: maxCraters }), [maxCraters]);

  // Clouds: blast holes over live craters (computed in world space, so it lines up even though
  // the cloud shell rotates at a different speed from the surface).
  const cloudCompile = useMemo(
    () => (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uCraterWorld = damageUniforms.uCraterWorld;
      shader.uniforms.uCraterCount = damageUniforms.uCraterCount;
      shader.defines = { ...(shader.defines ?? {}), MAX_CRATERS: maxCraters };
      shader.vertexShader = "varying vec3 vCloudDir;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n vCloudDir = normalize(mat3(modelMatrix) * position);",
      );
      shader.fragmentShader =
        "varying vec3 vCloudDir;\nuniform vec4 uCraterWorld[MAX_CRATERS];\nuniform int uCraterCount;\n" +
        shader.fragmentShader.replace(
          "#include <alphamap_fragment>",
          `#include <alphamap_fragment>
          float hole = 1.0;
          for (int i = 0; i < MAX_CRATERS; i++) {
            if (i >= uCraterCount) break;
            vec4 c = uCraterWorld[i];
            float d = acos(clamp(dot(normalize(vCloudDir), c.xyz), -1.0, 1.0));
            hole *= smoothstep(c.w * 0.8, c.w * 2.2, d);
          }
          diffuseColor.a *= hole;`,
        );
    },
    [damageUniforms, maxCraters],
  );

  const atmosphereUniforms = useMemo(
    () => ({
      uSunDir: { value: SUN_DIR },
      uColor: { value: new THREE.Color("#4aa8ff") },
      uIntensity: { value: 1.15 },
      // sqrt(1 - (1/shellScale)^2): where the planet's limb falls on the shell
      uLimb: { value: Math.sqrt(1 - 1 / (ATMOSPHERE_SCALE * ATMOSPHERE_SCALE)) },
    }),
    [],
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1) * timeScale; // avoid jumps after tab switch
    const speed = reducedMotion ? 0.2 : 1;
    const surface = surfaceRef.current;
    const clouds = cloudsRef.current;
    const mat = surfaceMatRef.current;
    if (surface) surface.rotation.y += dt * 0.045 * speed;
    if (clouds) clouds.rotation.y += dt * 0.058 * speed;
    if (mat) {
      const u = mat.uniforms.uDamage;
      u.value += (damage - u.value) * Math.min(1, Math.min(delta, 0.1) * 2.5);
      // R3F clones scalar uniforms when the material is built (arrays/textures stay shared),
      // so copy the live crater count and simulation clock across every frame.
      mat.uniforms.uCraterCount.value = damageUniforms.uCraterCount.value;
      mat.uniforms.uTime.value = damageUniforms.uTime.value;
    }
  });

  // ---- tap vs drag vs pinch discrimination ----
  const get = useThree((s) => s.get);
  const pointers = useRef(new Set<number>());
  const gesture = useRef({ x: 0, y: 0, t: 0, multi: false });
  useEffect(() => {
    const el = get().gl.domElement;
    const down = (e: PointerEvent) => {
      pointers.current.add(e.pointerId);
      if (pointers.current.size > 1) gesture.current.multi = true; // pinch/rotate gesture
    };
    const up = (e: PointerEvent) => pointers.current.delete(e.pointerId);
    el.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      el.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, [get]);

  const handleDown = (e: ThreeEvent<PointerEvent>) => {
    if (!onSurfaceTap) return;
    gesture.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, t: performance.now(), multi: pointers.current.size > 1 };
  };

  const handleUp = (e: ThreeEvent<PointerEvent>) => {
    if (!onSurfaceTap || !surfaceRef.current) return;
    const g = gesture.current;
    const moved = Math.hypot(e.nativeEvent.clientX - g.x, e.nativeEvent.clientY - g.y);
    if (g.multi || moved > TAP_MAX_MOVE_PX || performance.now() - g.t > TAP_MAX_MS) return; // drag/pinch: camera only
    e.stopPropagation();
    const local = surfaceRef.current.worldToLocal(e.point.clone()).normalize();
    const dir: Vec3 = [local.x, local.y, local.z];
    onSurfaceTap({ dir, uv: dirToUv(dir), worldPoint: [e.point.x, e.point.y, e.point.z] });
  };

  return (
    <group rotation={[0, 0, AXIAL_TILT]}>
      <mesh ref={surfaceRef} rotation={[0, -1.2, 0]} onPointerDown={handleDown} onPointerUp={handleUp}>
        <sphereGeometry args={[EARTH_RADIUS, segments, segments / 2]} />
        <shaderMaterial
          key={maxCraters /* recompile when the crater budget changes */}
          ref={surfaceMatRef}
          vertexShader={earthVertex}
          fragmentShader={earthFragment}
          uniforms={surfaceUniforms}
          defines={defines}
        />
      </mesh>

      <mesh ref={cloudsRef} rotation={[0, -1.2, 0]} raycast={noRaycast}>
        <sphereGeometry args={[EARTH_RADIUS * 1.008, segments, segments / 2]} />
        <meshStandardMaterial
          key={`clouds-${maxCraters}`}
          color="#ffffff"
          alphaMap={textures.clouds}
          transparent
          opacity={0.9}
          depthWrite={false}
          roughness={1}
          metalness={0}
          onBeforeCompile={cloudCompile}
          customProgramCacheKey={() => `clouds-holes-${maxCraters}`}
        />
      </mesh>

      <mesh scale={ATMOSPHERE_SCALE} raycast={noRaycast}>
        <sphereGeometry args={[EARTH_RADIUS, segments, segments / 2]} />
        <shaderMaterial
          vertexShader={atmosphereVertex}
          fragmentShader={atmosphereFragment}
          uniforms={atmosphereUniforms}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
