// Graphics quality setting (low/high), persisted per browser.
// Default: "low" on touch/small devices, "high" elsewhere.

import { useSyncExternalStore } from "react";

export type Quality = "low" | "high";

const KEY = "godmode:quality";
const listeners = new Set<() => void>();

function detectDefault(): Quality {
  try {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const small = Math.min(window.screen.width, window.screen.height) < 768;
    return coarse || small ? "low" : "high";
  } catch {
    return "high";
  }
}

function read(): Quality {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "low" || v === "high") return v;
  } catch {
    /* storage blocked */
  }
  return detectDefault();
}

export function setQuality(q: Quality) {
  try {
    window.localStorage.setItem(KEY, q);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useQuality(): Quality {
  return useSyncExternalStore(subscribe, read, () => "high");
}

// ---- reduced motion ----
function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

// ---- WebGL support (checked once). Add ?webgl=0 to the URL to test the fallback. ----
let webglCache: boolean | null = null;
function detectWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  try {
    if (new URLSearchParams(window.location.search).get("webgl") === "0") return (webglCache = false);
    const c = document.createElement("canvas");
    webglCache = !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    webglCache = false;
  }
  return webglCache;
}
export function useWebGLSupport(): boolean {
  return useSyncExternalStore(
    () => () => {},
    detectWebGL,
    () => true,
  );
}

/** Per-quality render budget. Keep all perf knobs in one place. */
export const QUALITY_PRESETS = {
  low: { dpr: [1, 1.25] as [number, number], segments: 64, surfaceSegments: 192, stars: 2500, antialias: false, anisotropy: 2 },
  high: { dpr: [1, 2] as [number, number], segments: 128, surfaceSegments: 320, stars: 7000, antialias: true, anisotropy: 8 },
} as const;
