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
import { PLANET_LOOKS, type PlanetLook } from "./planetLooks";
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

/** Continuous aiming (laser): start on press, move while dragging (null = off the planet), end on release. */
export type AimPhase = "start" | "move" | "end";
export type AimHandler = (phase: AimPhase, hit: SurfaceHit | null) => void;

interface Props {
  textures: EarthTextures;
  segments: number;
  /** Surface mesh resolution (higher in the sandbox so craters deform the geometry). Defaults to segments. */
  surfaceSegments?: number;
  /** 0 healthy … 1 destroyed; derived from engine health. */
  damage: number;
  reducedMotion: boolean;
  surfaceRef: RefObject<THREE.Mesh | null>;
  damageField?: DamageField | null;
  /** 0 = paused, 1 = normal. */
  timeScale?: number;
  /** Debug: false holds the planet's spin (repeatable screenshots). */
  spin?: boolean;
  onSurfaceTap?: (hit: SurfaceHit) => void;
  /** Attack mode for hold powers: drags aim instead of tapping (camera rotation is disabled by the scene). */
  onAim?: AimHandler | null;
  /** Atmosphere, clouds and tilt of the world (Earth by default; fictional Conquest worlds otherwise). */
  look?: PlanetLook;
}

const noRaycast = () => null;

export function Earth({ textures, segments, surfaceSegments, damage, reducedMotion, surfaceRef, damageField, timeScale = 1, spin = true, onSurfaceTap, onAim, look = PLANET_LOOKS.earth }: Props) {
  const cloudsRef = useRef<THREE.Mesh>(null);
  const surfaceMatRef = useRef<THREE.ShaderMaterial>(null);
  const atmoMatRef = useRef<THREE.ShaderMaterial>(null);
  const budget = damageField?.budget ?? { craters: 1, burns: 1, freezes: 1 };
  const maxCraters = budget.craters;
  const budgetKey = `${budget.craters}-${budget.burns}-${budget.freezes}`;

  const damageUniforms = useMemo(() => damageField?.uniforms ?? emptyDamageUniforms(), [damageField]);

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
  const defines = useMemo(
    () => ({ MAX_CRATERS: budget.craters, MAX_BURNS: budget.burns, MAX_FREEZE: budget.freezes }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [budgetKey],
  );

  // Clouds: blast holes over live craters (computed in world space, so it lines up even though
  // the cloud shell rotates at a different speed from the surface).
  const cloudCompile = useMemo(
    () => (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uCraterWorld = damageUniforms.uCraterWorld;
      shader.uniforms.uCraterCount = damageUniforms.uCraterCount;
      shader.uniforms.uFx = damageUniforms.uFx;
      shader.uniforms.uDamageMap = damageUniforms.uDamageMap;
      shader.uniforms.uSurfaceInv = damageUniforms.uSurfaceInv;
      shader.defines = { ...(shader.defines ?? {}), MAX_CRATERS: maxCraters };
      shader.vertexShader = "varying vec3 vCloudDir;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n vCloudDir = normalize(mat3(modelMatrix) * position);",
      );
      shader.fragmentShader =
        "varying vec3 vCloudDir;\nuniform vec4 uCraterWorld[MAX_CRATERS];\nuniform int uCraterCount;\nuniform vec4 uFx;\nuniform sampler2D uDamageMap;\nuniform mat3 uSurfaceInv;\n" +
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
          // permanent holes over every damaged region (from the damage map, in planet-local space)
          vec3 sl = normalize(uSurfaceInv * normalize(vCloudDir));
          float th = acos(clamp(sl.y, -1.0, 1.0));
          float ph = atan(sl.z, -sl.x);
          if (ph < 0.0) ph += 6.2831853;
          vec4 dmc = texture2D(uDamageMap, vec2(ph / 6.2831853, 1.0 - th / 3.1415927));
          float sev = max(max(dmc.g * 0.9, dmc.b * 0.6), clamp((0.502 - dmc.r) * 12.0, 0.0, 1.0));
          hole *= 1.0 - 0.95 * smoothstep(0.2, 0.65, sev);
          diffuseColor.a *= hole * uFx.y * (1.0 - 0.6 * uFx.z);`,
        );
    },
    [damageUniforms, maxCraters],
  );

  const atmosphereUniforms = useMemo(
    () => ({
      uSunDir: { value: SUN_DIR },
      uColor: { value: new THREE.Color(look.atmosphere) },
      uIntensity: { value: look.atmosphereIntensity },
      // sqrt(1 - (1/shellScale)^2): where the planet's limb falls on the shell
      uLimb: { value: Math.sqrt(1 - 1 / (ATMOSPHERE_SCALE * ATMOSPHERE_SCALE)) },
      uAtmoTint: { value: new THREE.Vector4(0.29, 0.66, 1, 0) },
      uDecay: { value: 0 },
    }),
    [look],
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1) * timeScale; // avoid jumps after tab switch
    const speed = (reducedMotion ? 0.2 : 1) * (spin ? 1 : 0);
    const surface = surfaceRef.current;
    const clouds = cloudsRef.current;
    const mat = surfaceMatRef.current;
    if (surface) surface.rotation.y += dt * 0.045 * speed;
    if (clouds) clouds.rotation.y += dt * 0.045 * look.cloudSpeed * speed;
    if (mat) {
      const u = mat.uniforms.uDamage;
      u.value += (damage - u.value) * Math.min(1, Math.min(delta, 0.1) * 2.5);
      // The material may hold copies of scalar/vector uniforms (arrays and textures stay shared),
      // so copy the live damage state across every frame. Cheap: a handful of numbers.
      for (const key in damageUniforms) {
        const src = damageUniforms[key].value;
        const dst = mat.uniforms[key];
        if (!dst || dst === damageUniforms[key]) continue;
        if (typeof src === "number") dst.value = src;
        else if (src instanceof THREE.Vector4 && dst.value !== src) (dst.value as THREE.Vector4).copy(src);
      }
    }
    const atmo = atmoMatRef.current;
    if (atmo) {
      (atmo.uniforms.uAtmoTint.value as THREE.Vector4).copy(damageUniforms.uAtmoTint.value);
      atmo.uniforms.uDecay.value = damageUniforms.uFx.value.z;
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

  // ---- attack (aim) mode for hold powers ----
  const aiming = useRef(false);
  const toHit = (point: THREE.Vector3): SurfaceHit | null => {
    const surface = surfaceRef.current;
    if (!surface) return null;
    const local = surface.worldToLocal(point.clone()).normalize();
    const dir: Vec3 = [local.x, local.y, local.z];
    return { dir, uv: dirToUv(dir), worldPoint: [point.x, point.y, point.z] };
  };
  useEffect(() => {
    if (!onAim) return;
    const stop = () => {
      if (!aiming.current) return;
      aiming.current = false;
      onAim("end", null);
    };
    const multi = () => {
      if (pointers.current.size > 1) stop(); // a second finger means pinch/zoom, never fire
    };
    const el = get().gl.domElement;
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
    el.addEventListener("pointerdown", multi);
    return () => {
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
      el.removeEventListener("pointerdown", multi);
      stop();
    };
  }, [onAim, get]);

  const handleDown = (e: ThreeEvent<PointerEvent>) => {
    if (onAim) {
      if (pointers.current.size > 1) return;
      e.stopPropagation();
      const hit = toHit(e.point);
      if (!hit) return;
      aiming.current = true;
      onAim("start", hit);
      return;
    }
    if (!onSurfaceTap) return;
    gesture.current = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, t: performance.now(), multi: pointers.current.size > 1 };
  };

  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    if (!onAim || !aiming.current) return;
    onAim("move", toHit(e.point));
  };
  const handleOut = () => {
    if (onAim && aiming.current) onAim("move", null); // dragged off the planet: beam idles
  };

  const handleUp = (e: ThreeEvent<PointerEvent>) => {
    if (onAim || !onSurfaceTap || !surfaceRef.current) return;
    const g = gesture.current;
    const moved = Math.hypot(e.nativeEvent.clientX - g.x, e.nativeEvent.clientY - g.y);
    if (g.multi || moved > TAP_MAX_MOVE_PX || performance.now() - g.t > TAP_MAX_MS) return; // drag/pinch: camera only
    e.stopPropagation();
    const local = surfaceRef.current.worldToLocal(e.point.clone()).normalize();
    const dir: Vec3 = [local.x, local.y, local.z];
    onSurfaceTap({ dir, uv: dirToUv(dir), worldPoint: [e.point.x, e.point.y, e.point.z] });
  };

  return (
    <group rotation={[0, 0, THREE.MathUtils.degToRad(look.tiltDeg)]}>
      <mesh
        ref={surfaceRef}
        rotation={[0, -1.2, 0]}
        onPointerDown={handleDown}
        onPointerUp={handleUp}
        onPointerMove={handleMove}
        onPointerOut={handleOut}
      >
        <sphereGeometry args={[EARTH_RADIUS, surfaceSegments ?? segments, (surfaceSegments ?? segments) / 2]} />
        <shaderMaterial
          key={budgetKey /* recompile when the damage budget changes */}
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
          color={look.cloudColor}
          alphaMap={textures.clouds}
          transparent
          opacity={look.cloudOpacity}
          depthWrite={false}
          roughness={1}
          metalness={0}
          onBeforeCompile={cloudCompile}
          customProgramCacheKey={() => `clouds-holes-map-${maxCraters}`}
        />
      </mesh>

      <mesh scale={ATMOSPHERE_SCALE} raycast={noRaycast}>
        <sphereGeometry args={[EARTH_RADIUS, segments, segments / 2]} />
        <shaderMaterial
          ref={atmoMatRef}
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
