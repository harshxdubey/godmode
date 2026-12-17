// Destruction Sandbox player settings (sound, shake, flashes, bloom), persisted per browser.

import { useSyncExternalStore } from "react";

export interface SandboxSettings {
  muted: boolean;
  volume: number; // 0–1
  shake: number; // 0–1 camera shake strength
  flash: number; // 0–1 flash brightness
  bloom: boolean; // High quality only
  citySounds: boolean; // horns, sirens, fire brigade, car alarms and the breaking-news sting after strikes on built-up places
}

export const DEFAULT_SETTINGS: SandboxSettings = { muted: false, volume: 0.7, shake: 1, flash: 1, bloom: true, citySounds: true };

const KEY = "godmode:sandbox-settings";
const listeners = new Set<() => void>();
let cacheRaw: string | null | undefined;
let cache: SandboxSettings = DEFAULT_SETTINGS;

const clamp01 = (n: unknown, d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d);

function read(): SandboxSettings {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    /* storage blocked */
  }
  if (raw === cacheRaw) return cache; // stable snapshot for useSyncExternalStore
  cacheRaw = raw;
  try {
    const p = raw ? (JSON.parse(raw) as Partial<SandboxSettings>) : {};
    cache = {
      muted: typeof p.muted === "boolean" ? p.muted : DEFAULT_SETTINGS.muted,
      volume: clamp01(p.volume, DEFAULT_SETTINGS.volume),
      shake: clamp01(p.shake, DEFAULT_SETTINGS.shake),
      flash: clamp01(p.flash, DEFAULT_SETTINGS.flash),
      bloom: typeof p.bloom === "boolean" ? p.bloom : DEFAULT_SETTINGS.bloom,
      citySounds: typeof p.citySounds === "boolean" ? p.citySounds : DEFAULT_SETTINGS.citySounds,
    };
  } catch {
    cache = DEFAULT_SETTINGS;
  }
  return cache;
}

export function updateSettings(patch: Partial<SandboxSettings>) {
  const next = { ...read(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    cacheRaw = null; // storage blocked (reads return null): keep the new values in memory
    cache = next;
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSandboxSettings(): SandboxSettings {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_SETTINGS);
}
