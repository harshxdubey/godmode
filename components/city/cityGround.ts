// City ground: an original base map painted once into a canvas (roads, streets, lake, parks — no map
// tiles), plus a 256×256 damage texture from CityModel that the ground shader uses to sink craters,
// scorch, freeze and melt the terrain.

import * as THREE from "three";
import type { CityLayout, P2, Road } from "@/sandbox/city/sectorLayout";
import { CityModel, GROUND_N, MAX_GROUND_DEPTH, MAX_RIM } from "@/sandbox/city/cityModel";

const MAP_PX = 2048;

export function paintBaseMap(L: CityLayout): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = MAP_PX;
  const g = c.getContext("2d")!;
  const { x0, x1, z0, z1 } = L.bounds;
  const sx = MAP_PX / (x1 - x0), sz = MAP_PX / (z1 - z0);
  const P = ([x, z]: P2): P2 => [(x - x0) * sx, (z - z0) * sz];
  const poly = (pts: P2[]) => {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(...P(p)) : g.moveTo(...P(p))));
    g.closePath();
  };
  const line = (r: Road, color: string, extra = 0) => {
    g.strokeStyle = color;
    g.lineWidth = (r.width + extra) * sx;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    r.pts.forEach((p, i) => (i ? g.lineTo(...P(p)) : g.moveTo(...P(p))));
    g.stroke();
  };

  // bare ground, then district ground tones
  g.fillStyle = "#26231f";
  g.fillRect(0, 0, MAP_PX, MAP_PX);
  // fine grain so the ground never looks like flat plastic
  for (let i = 0; i < 60000; i++) {
    const v = 30 + Math.floor(Math.random() * 22);
    g.fillStyle = `rgba(${v},${v - 3},${v - 7},0.35)`;
    g.fillRect(Math.random() * MAP_PX, Math.random() * MAP_PX, 2, 2);
  }
  for (const d of L.districts) {
    g.fillStyle = d.tone === "towers" ? "#2b2a28" : d.tone === "industrial" ? "#2c2b29" : "#29272a";
    poly(d.pts);
    g.fill();
  }
  // areas
  for (const a of L.areas) {
    if (a.kind === "park") g.fillStyle = "#1e2a1d";
    else if (a.kind === "water") g.fillStyle = "#0a1f2a";
    else if (a.kind === "open") g.fillStyle = "#3a3126";
    else g.fillStyle = "#2f3134";
    poly(a.pts);
    g.fill();
  }
  // local streets, then the named roads on top (wider first)
  for (const s of L.streets) line(s, "#17181a");
  const order: Road["cls"][] = ["collector", "major", "arterial"];
  for (const cls of order) for (const r of L.roads.filter((x) => x.cls === cls)) line(r, "#0f1012", 3); // kerb shadow
  for (const cls of order) for (const r of L.roads.filter((x) => x.cls === cls)) line(r, cls === "arterial" ? "#1b1d20" : "#18191c");
  // lane markings and the Spine Road median
  for (const r of L.roads.filter((x) => x.cls !== "collector")) {
    g.setLineDash([10 * sx, 9 * sx]);
    line({ ...r, width: 0.35 }, "rgba(220,220,210,0.22)");
    g.setLineDash([]);
    if (r.cls === "arterial") line({ ...r, width: 3 }, "#22301f");
  }
  // Aurora Institute campus: the one highlighted place on the map (mission-control accent)
  const campus = L.areas.find((a) => a.kind === "campus");
  if (campus) {
    g.strokeStyle = "rgba(77,168,255,0.75)";
    g.lineWidth = 2.2;
    poly(campus.pts);
    g.stroke();
  }
  // lake shoreline
  for (const a of L.areas.filter((x) => x.kind === "water")) {
    g.strokeStyle = "rgba(120,170,190,0.25)";
    g.lineWidth = 2;
    poly(a.pts);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** RGBA8 damage texture: R depth (rim…max), G char, B ice, A melt. Row 0 = north edge. */
export function makeDamageTexture(): { tex: THREE.DataTexture; data: Uint8Array } {
  const data = new Uint8Array(GROUND_N * GROUND_N * 4);
  for (let i = 0; i < GROUND_N * GROUND_N; i++) data[i * 4] = Math.round((MAX_RIM / (MAX_GROUND_DEPTH + MAX_RIM)) * 255);
  const tex = new THREE.DataTexture(data, GROUND_N, GROUND_N, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { tex, data };
}

export function encodeDamage(model: CityModel, data: Uint8Array, tex: THREE.DataTexture) {
  const span = MAX_GROUND_DEPTH + MAX_RIM;
  for (let i = 0; i < GROUND_N * GROUND_N; i++) {
    const o = i * 4;
    data[o] = Math.round(((model.depth[i] + MAX_RIM) / span) * 255);
    data[o + 1] = Math.round(model.char[i] * 255);
    data[o + 2] = Math.round(model.groundIce[i] * 255);
    data[o + 3] = Math.round(model.melt[i] * 255);
  }
  tex.needsUpdate = true;
}

const DAMAGE_GLSL = /* glsl */ `
  uniform sampler2D uDamage;
  uniform float uSpan;
  uniform float uRim;
  uniform float uTexel;
  float gDepth(vec2 uv) { return texture2D(uDamage, uv).r * uSpan - uRim; }
`;

/** Ground material: standard lighting + crater displacement and damage shading. */
export function makeGroundMaterial(base: THREE.Texture, damage: THREE.Texture, size: { w: number; h: number }) {
  const m = new THREE.MeshStandardMaterial({ map: base, roughness: 0.96, metalness: 0 });
  const uniforms = {
    uDamage: { value: damage },
    uSpan: { value: MAX_GROUND_DEPTH + MAX_RIM },
    uRim: { value: MAX_RIM },
    uTexel: { value: 1 / GROUND_N },
    uTime: { value: 0 },
    uCell: { value: new THREE.Vector2(size.w / GROUND_N, size.h / GROUND_N) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${DAMAGE_GLSL}\nuniform vec2 uCell;\nvarying vec2 vDUv;\nvarying float vDepth;`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
        vec2 dUv = vec2(uv.x, 1.0 - uv.y);
        float hC = gDepth(dUv);
        float hE = gDepth(dUv + vec2(uTexel, 0.0)), hW = gDepth(dUv - vec2(uTexel, 0.0));
        float hN = gDepth(dUv - vec2(0.0, uTexel)), hS = gDepth(dUv + vec2(0.0, uTexel));
        // plane-local: x east, y north, z up; depth pushes down
        vec3 objectNormal = normalize(vec3((hE - hW) / (2.0 * uCell.x), (hN - hS) / (2.0 * uCell.y), 1.0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`,
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.z -= hC;\nvDUv = dUv;\nvDepth = hC;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform sampler2D uDamage;
        uniform float uTime;
        varying vec2 vDUv;
        varying float vDepth;
        float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
        vec4 dmg = texture2D(uDamage, vDUv);
        float n1 = gn(vDUv * 900.0), n2 = gn(vDUv * 220.0 + 7.0);
        // exposed earth in craters: red-brown laterite (Deccan soil), darker rock deeper down
        float dug = smoothstep(1.5, 6.0, vDepth);
        vec3 soil = mix(vec3(0.33, 0.16, 0.09), vec3(0.16, 0.11, 0.09), smoothstep(8.0, 40.0, vDepth)) * (0.75 + 0.5 * n1);
        diffuseColor.rgb = mix(diffuseColor.rgb, soil, dug);
        // scorch
        diffuseColor.rgb *= 1.0 - dmg.g * (0.78 + 0.2 * n2);
        // ice sheet
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.88, 0.95) * (0.85 + 0.2 * n1), smoothstep(0.05, 0.6, dmg.b));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        // molten floor of deep craters and laser cuts, flowing lava where the ground melts
        float flow = gn(vDUv * 160.0 + vec2(uTime * 0.05, -uTime * 0.03));
        float cracks = smoothstep(0.42, 0.5, gn(vDUv * 90.0 + 3.0)) * (1.0 - smoothstep(0.5, 0.58, gn(vDUv * 90.0 + 3.0)));
        float lava = dmg.a * (0.45 + 0.55 * flow) + smoothstep(18.0, 50.0, vDepth) * smoothstep(0.35, 0.8, flow) * 0.8 + dmg.a * cracks * 2.0;
        totalEmissiveRadiance += vec3(1.0, 0.38, 0.08) * lava * (1.0 - smoothstep(0.2, 0.7, dmg.b)) * 1.6;`,
      );
  };
  m.customProgramCacheKey = () => "city-ground-v1";
  return { material: m, uniforms };
}
