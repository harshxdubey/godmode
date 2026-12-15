"use client";

// The hero planet: surface shader (day/night/specular/rim), independent cloud shell,
// and an outer Fresnel atmosphere. Display-only — it reads `damage` from game state.

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { atmosphereFragment, atmosphereVertex, earthFragment, earthVertex } from "./shaders";
import type { EarthTextures } from "./textures";

export const EARTH_RADIUS = 1;
export const ATMOSPHERE_SCALE = 1.12;
export const AXIAL_TILT = THREE.MathUtils.degToRad(23.4);
/** Fixed world-space sun direction (upper right, slightly toward camera). */
export const SUN_DIR = new THREE.Vector3(1, 0.35, 0.55).normalize();

interface Props {
  textures: EarthTextures;
  segments: number;
  /** 0 healthy … 1 destroyed; derived from engine health. */
  damage: number;
  reducedMotion: boolean;
}

export function Earth({ textures, segments, damage, reducedMotion }: Props) {
  const surfaceRef = useRef<THREE.Mesh>(null);
  const cloudsRef = useRef<THREE.Mesh>(null);
  const surfaceMatRef = useRef<THREE.ShaderMaterial>(null);

  const surfaceUniforms = useMemo(
    () => ({
      uDay: { value: textures.day },
      uNight: { value: textures.night },
      uSpecular: { value: textures.specular ?? textures.day },
      uHasSpecular: { value: textures.specular ? 1 : 0 },
      uSunDir: { value: SUN_DIR },
      uDamage: { value: 0 },
    }),
    [textures],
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
    const dt = Math.min(delta, 0.1); // avoid jumps after tab switch
    const speed = reducedMotion ? 0.2 : 1;
    const surface = surfaceRef.current;
    const clouds = cloudsRef.current;
    const mat = surfaceMatRef.current;
    if (surface) surface.rotation.y += dt * 0.045 * speed;
    if (clouds) clouds.rotation.y += dt * 0.058 * speed;
    // ease damage tint toward target
    if (mat) {
      const u = mat.uniforms.uDamage;
      u.value += (damage - u.value) * Math.min(1, dt * 2.5);
    }
  });

  return (
    <group rotation={[0, 0, AXIAL_TILT]}>
      <mesh ref={surfaceRef} rotation={[0, -1.2, 0]}>
        <sphereGeometry args={[EARTH_RADIUS, segments, segments / 2]} />
        <shaderMaterial ref={surfaceMatRef} vertexShader={earthVertex} fragmentShader={earthFragment} uniforms={surfaceUniforms} />
      </mesh>

      <mesh ref={cloudsRef} rotation={[0, -1.2, 0]}>
        <sphereGeometry args={[EARTH_RADIUS * 1.008, segments, segments / 2]} />
        <meshStandardMaterial
          color="#ffffff"
          alphaMap={textures.clouds}
          transparent
          opacity={0.9}
          depthWrite={false}
          roughness={1}
          metalness={0}
        />
      </mesh>

      <mesh scale={ATMOSPHERE_SCALE}>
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
