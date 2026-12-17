// All city buildings in ONE instanced mesh (one draw call). Per-instance state (health, burn, ice,
// seed) drives the shader: lit windows at dusk, fire glowing inside burning buildings, frost, and
// collapse — a damaged building loses floors, a destroyed one becomes a low rubble heap sitting in
// whatever crater is under it.

import * as THREE from "three";
import type { CityLayout } from "@/sandbox/city/bangaloreLayout";
import type { CityModel } from "@/sandbox/city/cityModel";

export function makeBuildings(L: CityLayout, shadows: boolean) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const n = L.buildings.length;
  const state = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  state.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aState", state);

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 });
  const uniforms = { uTime: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aState;\nvarying vec4 vState;\nvarying vec3 vObj;\nvarying vec3 vObjN;")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        vState = aState;
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vObj = position * sc;
        vObjN = normal;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform float uTime;
        varying vec4 vState;
        varying vec3 vObj;
        varying vec3 vObjN;
        float bh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        float health = vState.x, burn = vState.y, frost = vState.z, seed = vState.w;
        float side = 1.0 - step(0.5, abs(vObjN.y));
        float along = abs(vObjN.x) > 0.5 ? vObj.z : vObj.x;
        vec2 cell = vec2(floor(along / 3.4 + 50.0), floor(vObj.y / 3.2));
        vec2 f = fract(vec2(along / 3.4, vObj.y / 3.2));
        float win = side * step(0.22, f.x) * step(f.x, 0.78) * step(0.32, f.y) * step(f.y, 0.78) * step(0.5, cell.y); // no windows on the ground floor
        float rubble = 1.0 - step(0.06, health);
        win *= 1.0 - rubble;
        diffuseColor.rgb *= 1.0 - win * 0.45;
        // roofs a touch darker, ground floor grime
        diffuseColor.rgb *= mix(1.0, 0.82, 1.0 - side) * mix(0.8, 1.0, smoothstep(0.0, 3.0, vObj.y));
        // scorch and rubble
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.05, 0.045), clamp(burn * 0.85, 0.0, 0.9));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.18, 0.16) * (0.6 + 0.6 * bh(floor(vObj.xz * 0.7) + seed)), rubble * 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.9, 0.97), frost * 0.75);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        float lit = step(0.6, bh(cell + seed * 31.7)) * step(0.55, health) * (1.0 - burn) * (1.0 - frost);
        totalEmissiveRadiance += vec3(1.0, 0.74, 0.42) * win * lit * 0.85;
        // fire inside burning buildings (flickers), embers on hot rubble
        float flick = 0.65 + 0.35 * sin(uTime * 9.0 + seed * 40.0 + cell.y * 1.7) * sin(uTime * 5.3 + cell.x);
        float fire = smoothstep(0.12, 0.5, burn) * (1.0 - frost) * step(0.02, health);
        totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * win * fire * flick * 2.2;
        totalEmissiveRadiance += vec3(1.0, 0.3, 0.05) * rubble * smoothstep(0.3, 1.0, burn) * bh(floor(vObj.xz * 1.3) + seed) * 0.9 * (1.0 - frost);`,
      );
  };
  mat.customProgramCacheKey = () => "city-buildings-v1";

  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  mesh.frustumCulled = false;
  return { mesh, state, uniforms };
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const T = new THREE.Vector3();
const C = new THREE.Color();
const Y = new THREE.Vector3(0, 1, 0);

/** Writes the instances for the given building indices (all when `which` is null). */
export function writeBuildings(
  mesh: THREE.InstancedMesh,
  state: THREE.InstancedBufferAttribute,
  model: CityModel,
  which: number[] | null,
) {
  const L = model.layout;
  const list = which ?? L.buildings.map((_, i) => i);
  for (const i of list) {
    const b = L.buildings[i];
    const hp = model.health[i];
    const seed = ((i * 2654435761) >>> 0) / 4294967296;
    const g = model.groundAt(b.x, b.z);
    let h: number, w = b.w, d = b.d;
    if (hp <= 0.06) {
      h = 1.6 + seed * 3.2; // rubble heap, spread a little wider
      w *= 1.15;
      d *= 1.15;
    } else h = Math.max(3, b.h * (0.25 + 0.75 * hp));
    Q.setFromAxisAngle(Y, b.rot);
    T.set(b.x, -Math.max(0, g.depth) * (hp <= 0.06 ? 1 : 0.6), b.z);
    S.set(w, h, d);
    M.compose(T, Q, S);
    mesh.setMatrixAt(i, M);
    C.setHex(b.color);
    mesh.setColorAt(i, C);
    state.setXYZW(i, hp, model.burn[i], model.ice[i], seed);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  state.needsUpdate = true;
}
