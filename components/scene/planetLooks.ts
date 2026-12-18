"use client";

// Fictional Conquest worlds (levels 2–3). Their surface maps are generated procedurally in the browser
// (seeded, deterministic — the same planet every time), so no extra assets are downloaded or licensed.
// They plug into the same planet shader, damage field and effects as Earth.

import * as THREE from "three";
import type { EarthTextures } from "./textures";

export type PlanetKind = "earth" | "mars_like" | "alien" | "veyra" | "veyra_omega";

export interface PlanetLook {
  /** Atmosphere rim colour. */
  atmosphere: string;
  atmosphereIntensity: number;
  cloudColor: string;
  cloudOpacity: number;
  /** Cloud shell speed relative to the surface. */
  cloudSpeed: number;
  /** Luminous rings (level 3). */
  rings: boolean;
  tiltDeg: number;
}

export const PLANET_LOOKS: Record<PlanetKind, PlanetLook> = {
  earth: { atmosphere: "#4aa8ff", atmosphereIntensity: 1.15, cloudColor: "#ffffff", cloudOpacity: 0.9, cloudSpeed: 1.3, rings: false, tiltDeg: 23.4 },
  // "Cindra" — a rust-red desert world under a thin dusty atmosphere
  mars_like: { atmosphere: "#ff9b63", atmosphereIntensity: 0.85, cloudColor: "#e8b48c", cloudOpacity: 0.35, cloudSpeed: 1.6, rings: false, tiltDeg: 25.2 },
  // "Nyxara" — a violet world with bioluminescent fault lines and bright rings
  alien: { atmosphere: "#9b7bff", atmosphereIntensity: 1.25, cloudColor: "#c9b8ff", cloudOpacity: 0.28, cloudSpeed: 2.2, rings: true, tiltDeg: 18 },
  // Doomsday Protocol: "Veyra" — a living ocean world — and "Veyra-Ω", the same world in the other reality,
  // its seas darkened and its crust split by crimson fissures. Same geography, two fates.
  veyra: { atmosphere: "#5ab4ff", atmosphereIntensity: 1.2, cloudColor: "#ffffff", cloudOpacity: 0.85, cloudSpeed: 1.4, rings: false, tiltDeg: 19 },
  veyra_omega: { atmosphere: "#c23a6a", atmosphereIntensity: 1.1, cloudColor: "#b89aa8", cloudOpacity: 0.5, cloudSpeed: 1.9, rings: false, tiltDeg: -19 },
};

// ---- deterministic noise (3D value noise sampled on the sphere, so the maps wrap seamlessly) ----
function hash3(x: number, y: number, z: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144269504) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, z: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz, seed);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}
function fbm3(x: number, y: number, z: number, seed: number, oct = 5) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, z * f, seed + i * 17); f *= 2.03; a *= 0.5; }
  return s;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (e0: number, e1: number, x: number) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

type Painter = (x: number, y: number, z: number, lat: number) => { day: [number, number, number]; night: [number, number, number]; cloud: number; spec?: number };

function crater(seed: number, n: number) {
  // deterministic crater list on the sphere
  const list: { x: number; y: number; z: number; r: number }[] = [];
  for (let i = 0; i < n; i++) {
    const u = hash3(i, 1, 2, seed) * 2 - 1, t = hash3(i, 3, 4, seed) * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    list.push({ x: s * Math.cos(t), y: u, z: s * Math.sin(t), r: 0.015 + Math.pow(hash3(i, 5, 6, seed), 4) * 0.09 });
  }
  return list;
}

const MARS_CRATERS = crater(71, 90);
const marsPainter: Painter = (x, y, z, lat) => {
  const n = fbm3(x * 2.2, y * 2.2, z * 2.2, 11);
  const fine = fbm3(x * 9, y * 9, z * 9, 23, 3);
  const dark = smooth(0.48, 0.62, fbm3(x * 1.4 + 5, y * 1.4, z * 1.4, 31)); // basalt plains
  let r = mix(0.74, 0.36, dark), g = mix(0.36, 0.17, dark), b = mix(0.2, 0.1, dark);
  const k = 0.8 + 0.4 * n + 0.15 * (fine - 0.5);
  r *= k; g *= k; b *= k;
  // a great canyon along the equator
  const canyon = Math.exp(-(((y - 0.06 * Math.sin(x * 6 + z * 3)) / 0.025) ** 2)) * smooth(-0.2, 0.4, x);
  r *= 1 - 0.45 * canyon; g *= 1 - 0.5 * canyon; b *= 1 - 0.45 * canyon;
  // craters: dark floors, bright rims
  for (const c of MARS_CRATERS) {
    const d = Math.acos(clamp01((x * c.x + y * c.y + z * c.z + 1) / 2) * 2 - 1) / c.r;
    if (d < 1.4) {
      const floor = d < 1 ? 0.8 + 0.12 * d : 1;
      const rim = Math.exp(-(((d - 1) / 0.12) ** 2)) * 0.09;
      r = r * floor + rim * 0.9; g = g * floor + rim * 0.55; b = b * floor + rim * 0.35;
    }
  }
  // polar caps
  const cap = smooth(0.86, 0.92, lat + 0.03 * (fine - 0.5));
  r = mix(r, 0.93, cap); g = mix(g, 0.9, cap); b = mix(b, 0.86, cap);
  const dust = smooth(0.55, 0.72, fbm3(x * 3 + 9, y * 5, z * 3, 41, 4));
  return { day: [r, g, b], night: [0, 0, 0], cloud: dust * 0.55 };
};

const alienPainter: Painter = (x, y, z, lat) => {
  const n = fbm3(x * 2, y * 2, z * 2, 101);
  const hi = smooth(0.45, 0.6, n);
  const sea = smooth(0.42, 0.36, n); // low basins hold a dark glassy sea
  let r = mix(0.2, 0.45, hi), g = mix(0.1, 0.24, hi), b = mix(0.3, 0.52, hi);
  const fine = fbm3(x * 10, y * 10, z * 10, 131, 3);
  const k = 0.85 + 0.3 * fine;
  r *= k; g *= k; b *= k;
  r = mix(r, 0.05, sea); g = mix(g, 0.13, sea); b = mix(b, 0.28, sea);
  // crystal flats: pale lilac streaks
  const streak = smooth(0.62, 0.7, fbm3(x * 5 + 3, y * 1.5, z * 5, 151, 4));
  r = mix(r, 0.78, streak * 0.5); g = mix(g, 0.7, streak * 0.5); b = mix(b, 0.92, streak * 0.5);
  // bioluminescent fault lines (ridged noise) glow on the night side
  const ridge = 1 - Math.abs(fbm3(x * 4, y * 4, z * 4, 171, 4) - 0.5) * 2;
  const vein = smooth(0.975, 0.996, ridge) * (1 - sea * 0.7) * 0.55;
  const cyan = hash3(Math.floor(x * 4), Math.floor(y * 4), Math.floor(z * 4), 9) > 0.5;
  const night: [number, number, number] = cyan ? [0.15 * vein, 0.95 * vein, 0.9 * vein] : [0.9 * vein, 0.25 * vein, 0.95 * vein];
  const band = smooth(0.5, 0.75, fbm3(x * 2 + 1, y * 9, z * 2, 191, 4)) * (1 - smooth(0.7, 0.95, lat));
  return { day: [r, g, b], night, cloud: band * 0.6 };
};

// ---- Veyra and Veyra-Ω: one geography (same seeds), two realities ----
function veyraBase(x: number, y: number, z: number, lat: number) {
  const n = fbm3(x * 1.6, y * 1.6, z * 1.6, 211);
  const detail = fbm3(x * 7, y * 7, z * 7, 223, 4);
  const h = n + 0.12 * (detail - 0.5);
  const land = smooth(0.505, 0.53, h);
  const shelf = smooth(0.44, 0.505, h) * (1 - land);
  const mountain = smooth(0.6, 0.72, h);
  const ice = smooth(0.8, 0.88, lat + 0.05 * (detail - 0.5));
  return { h, land, shelf, mountain, ice, detail };
}
const veyraPainter: Painter = (x, y, z, lat) => {
  const b = veyraBase(x, y, z, lat);
  const deep: [number, number, number] = [0.02, 0.07, 0.2], shallow: [number, number, number] = [0.05, 0.26, 0.42];
  let r = mix(deep[0], shallow[0], b.shelf), g = mix(deep[1], shallow[1], b.shelf), bl = mix(deep[2], shallow[2], b.shelf);
  // land: green lowlands, ochre uplands, grey peaks
  const dry = smooth(0.45, 0.65, fbm3(x * 3 + 7, y * 3, z * 3, 241, 4)) * (1 - smooth(0.5, 0.8, lat));
  let lr = mix(0.16, 0.55, dry), lg = mix(0.3, 0.45, dry), lb = mix(0.12, 0.28, dry);
  lr = mix(lr, 0.5, b.mountain); lg = mix(lg, 0.48, b.mountain); lb = mix(lb, 0.46, b.mountain);
  const k = 0.85 + 0.3 * b.detail;
  r = mix(r, lr * k, b.land); g = mix(g, lg * k, b.land); bl = mix(bl, lb * k, b.land);
  r = mix(r, 0.92, b.ice); g = mix(g, 0.95, b.ice); bl = mix(bl, 0.98, b.ice);
  // night: sparse settlement lights along the coasts (fictional — no real geography)
  const coast = b.land * (1 - b.mountain) * smooth(0.505, 0.56, b.h) * (1 - smooth(0.56, 0.62, b.h));
  const lights = coast * smooth(0.6, 0.8, fbm3(x * 22, y * 22, z * 22, 251, 3)) * (1 - b.ice);
  const cloud = smooth(0.5, 0.72, fbm3(x * 3.2 + 2, y * 4.5, z * 3.2, 261, 5));
  return { day: [r, g, bl], night: [1.0 * lights, 0.72 * lights, 0.4 * lights], cloud, spec: (1 - b.land) * (1 - b.ice) * 0.55 };
};
const veyraOmegaPainter: Painter = (x, y, z, lat) => {
  const b = veyraBase(x, y, z, lat);
  // wine-dark seas, ash-grey continents, crimson fissures that glow on the night side
  let r = mix(0.06, 0.16, b.shelf), g = mix(0.02, 0.05, b.shelf), bl = mix(0.06, 0.12, b.shelf);
  const k = 0.75 + 0.35 * b.detail;
  r = mix(r, 0.3 * k, b.land); g = mix(g, 0.26 * k, b.land); bl = mix(bl, 0.27 * k, b.land);
  r = mix(r, 0.42, b.mountain * b.land); g = mix(g, 0.36, b.mountain * b.land); bl = mix(bl, 0.38, b.mountain * b.land);
  r = mix(r, 0.62, b.ice * 0.8); g = mix(g, 0.58, b.ice * 0.8); bl = mix(bl, 0.64, b.ice * 0.8);
  const ridge = 1 - Math.abs(fbm3(x * 3.2, y * 3.2, z * 3.2, 271, 4) - 0.5) * 2;
  const fissure = smooth(0.965, 0.993, ridge) * (0.5 + 0.5 * b.land);
  r = mix(r, 0.75, fissure * 0.6); g = mix(g, 0.12, fissure * 0.6); bl = mix(bl, 0.16, fissure * 0.6);
  const ember = fissure * 0.9;
  const cloud = smooth(0.52, 0.75, fbm3(x * 3.2 + 2, y * 4.5, z * 3.2, 281, 5)) * 0.8;
  return { day: [r, g, bl], night: [1.0 * ember, 0.18 * ember, 0.3 * ember], cloud, spec: (1 - b.land) * 0.35 };
};

const PAINTERS: Record<Exclude<PlanetKind, "earth">, Painter> = { mars_like: marsPainter, alien: alienPainter, veyra: veyraPainter, veyra_omega: veyraOmegaPainter };

function paint(kind: Exclude<PlanetKind, "earth">, w: number, h: number): { day: HTMLCanvasElement; night: HTMLCanvasElement; clouds: HTMLCanvasElement; spec: HTMLCanvasElement | null } {
  const mk = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const day = mk(), night = mk(), clouds = mk();
  const di = new ImageData(w, h), ni = new ImageData(w, h), ci = new ImageData(w, h), si = new ImageData(w, h);
  let hasSpec = false;
  const painter = PAINTERS[kind];
  for (let py = 0; py < h; py++) {
    const th = ((py + 0.5) / h) * Math.PI; // 0 north pole … π south
    const y = Math.cos(th), s = Math.sin(th);
    for (let px = 0; px < w; px++) {
      // same convention as sandbox/geo dirToUv: u = φ/2π with φ = atan2(z, −x)
      const ph = ((px + 0.5) / w) * Math.PI * 2;
      const x = -s * Math.cos(ph), z = s * Math.sin(ph);
      const o = painter(x, y, z, Math.abs(y));
      const i = (py * w + px) * 4;
      di.data[i] = clamp01(o.day[0]) * 255; di.data[i + 1] = clamp01(o.day[1]) * 255; di.data[i + 2] = clamp01(o.day[2]) * 255; di.data[i + 3] = 255;
      ni.data[i] = clamp01(o.night[0]) * 255; ni.data[i + 1] = clamp01(o.night[1]) * 255; ni.data[i + 2] = clamp01(o.night[2]) * 255; ni.data[i + 3] = 255;
      const cl = clamp01(o.cloud) * 255;
      ci.data[i] = ci.data[i + 1] = ci.data[i + 2] = cl; ci.data[i + 3] = 255;
      if (o.spec !== undefined) hasSpec = true;
      si.data[i] = si.data[i + 1] = si.data[i + 2] = clamp01(o.spec ?? 0) * 255; si.data[i + 3] = 255;
    }
  }
  day.getContext("2d")!.putImageData(di, 0, 0);
  night.getContext("2d")!.putImageData(ni, 0, 0);
  clouds.getContext("2d")!.putImageData(ci, 0, 0);
  let spec: HTMLCanvasElement | null = null;
  if (hasSpec) {
    spec = mk();
    spec.getContext("2d")!.putImageData(si, 0, 0);
  }
  return { day, night, clouds, spec };
}

const cache = new Map<string, Promise<EarthTextures>>();

/** Procedural maps for a fictional world, generated once per page (≈0.2–0.5 s) and shared. */
export function loadPlanetTextures(kind: Exclude<PlanetKind, "earth">, anisotropy: number): Promise<EarthTextures> {
  const key = `${kind}-${anisotropy}`;
  let p = cache.get(key);
  if (!p) {
    p = new Promise<EarthTextures>((resolve) => {
      // yield a frame first so the "Acquiring target" label paints before the CPU work
      requestAnimationFrame(() => {
        const c = paint(kind, 1024, 512);
        const tex = (cv: HTMLCanvasElement, srgb: boolean) => {
          const t = new THREE.CanvasTexture(cv);
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.anisotropy = anisotropy;
          return t;
        };
        // a black specular map tells the shader there is no Earth-style ocean glint
        const spec = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
        spec.needsUpdate = true;
        resolve({ day: tex(c.day, true), night: tex(c.night, true), clouds: tex(c.clouds, false), specular: c.spec ? tex(c.spec, false) : kind === "mars_like" ? spec : null, missing: [] });
      });
    });
    cache.set(key, p);
  }
  return p;
}
