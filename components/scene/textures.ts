"use client";

// Loads licensed Earth textures from /public/textures. If a file is missing,
// a clearly-procedural placeholder is generated so the scene still works.
// All textures are disposed on unmount.

import { useEffect, useState } from "react";
import * as THREE from "three";
import { loadPlanetTextures, type PlanetKind } from "./planetLooks";

export const TEXTURE_FILES = {
  day: "/textures/2k_earth_daymap.jpg",
  night: "/textures/2k_earth_nightmap.jpg",
  clouds: "/textures/2k_earth_clouds.jpg",
} as const;
// No specular map is shipped (the licensed set we use has it only as a .tif), so it is not
// requested at all — this removes the old harmless 404. The shader derives an ocean mask instead.

export interface EarthTextures {
  day: THREE.Texture;
  night: THREE.Texture;
  clouds: THREE.Texture;
  specular: THREE.Texture | null;
  /** Which maps fell back to procedural placeholders. */
  missing: string[];
}

// ---- procedural fallback (deterministic value noise) ----
function hash(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, oct = 5) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += amp * noise(x * f, y * f); f *= 2; amp *= 0.5; }
  return s;
}

function proceduralTexture(kind: "day" | "night" | "clouds"): THREE.Texture {
  const w = 512, h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const lat = Math.abs(y / h - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      // wrap horizontally by sampling noise on a cylinder
      const ang = (x / w) * Math.PI * 2;
      const nx = Math.cos(ang) * 2.2, nz = Math.sin(ang) * 2.2;
      const land = fbm(nx + 10, y / 40 + nz) ;
      const i = (y * w + x) * 4;
      let r = 0, g = 0, b = 0;
      if (kind === "day") {
        if (lat > 0.88) { r = g = b = 235; }
        else if (land > 0.52) { r = 70 + land * 60; g = 95 + land * 50; b = 45; }
        else { r = 8; g = 30 + land * 30; b = 70 + land * 60; }
      } else if (kind === "night") {
        const city = land > 0.55 && hash(x, y) > 0.93 ? 255 : 0;
        r = city; g = city * 0.8; b = city * 0.45;
      } else {
        const c = fbm(nx * 1.7 + 3, y / 22 + nz * 1.7, 4);
        r = g = b = Math.max(0, Math.min(255, (c - 0.45) * 700));
      }
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = kind === "clouds" ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  return tex;
}

async function load(url: string, srgb: boolean, anisotropy: number): Promise<THREE.Texture | null> {
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = anisotropy;
    return tex;
  } catch {
    return null; // 404 or decode failure → caller falls back
  }
}

/**
 * Earth textures are loaded ONCE per page (per anisotropy level) and shared by every stage instance.
 * Before this, each rebuild of the 3D view — graphics-quality switch, coming back from the city, a dev hot
 * reload — re-downloaded and decoded all three 2k maps and drew no planet until they arrived (the
 * "blank planet" seen after hot reloads; seconds on a slow phone). A shared texture re-uploads itself
 * into a new WebGL context automatically, so remounts now render immediately.
 */
const cache = new Map<number, Promise<EarthTextures>>();

export function loadEarthTextures(anisotropy: number): Promise<EarthTextures> {
  let p = cache.get(anisotropy);
  if (!p) {
    p = (async () => {
      const [day, night, clouds] = await Promise.all([
        load(TEXTURE_FILES.day, true, anisotropy),
        load(TEXTURE_FILES.night, true, anisotropy),
        load(TEXTURE_FILES.clouds, false, anisotropy),
      ]);
      const missing: string[] = [];
      if (!day) missing.push("day");
      if (!night) missing.push("night");
      if (!clouds) missing.push("clouds");
      return {
        day: day ?? proceduralTexture("day"),
        night: night ?? proceduralTexture("night"),
        clouds: clouds ?? proceduralTexture("clouds"),
        specular: null,
        missing,
      };
    })();
    cache.set(anisotropy, p);
  }
  return p;
}

export function useEarthTextures(anisotropy: number): EarthTextures | null {
  return useWorldTextures("earth", anisotropy);
}

/** Textures for any world: Earth's licensed maps, or a fictional world's procedural maps (both cached per page). */
export function useWorldTextures(planet: PlanetKind, anisotropy: number): EarthTextures | null {
  const [state, setState] = useState<{ key: string; tex: EarthTextures } | null>(null);
  const key = `${planet}-${anisotropy}`;
  useEffect(() => {
    let alive = true;
    const p = planet === "earth" ? loadEarthTextures(anisotropy) : loadPlanetTextures(planet, anisotropy);
    p.then((tex) => {
      if (alive) setState({ key, tex });
    });
    return () => {
      alive = false; // shared textures are kept for the page's lifetime; nothing to dispose here
    };
  }, [planet, anisotropy, key]);
  return state && state.key === key ? state.tex : null; // never show the previous world's maps
}

