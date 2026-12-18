"use client";

// Doomsday Protocol progress (per browser). Separate from Conquest progress and from Free Destruction settings.
// Read only inside effects/handlers or through the hook (useSyncExternalStore), never during server render.

import { useSyncExternalStore } from "react";
import type { ChapterId, DoomsdayRecords } from "@/sandbox/doomsday/chapters";
import type { MissionResult } from "@/sandbox/doomsday/incursion";

const KEY = "godmode:doomsday-progress";
const EMPTY: DoomsdayRecords = {};
const listeners = new Set<() => void>();
let cacheRaw: string | null | undefined;
let cache: DoomsdayRecords = EMPTY;

function read(): DoomsdayRecords {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    /* storage blocked */
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    const p = raw ? (JSON.parse(raw) as DoomsdayRecords) : EMPTY;
    cache = p && typeof p === "object" ? p : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

/** Store a finished chapter; returns whether it beat the previous best score. */
export function recordChapter(id: ChapterId, r: MissionResult): { newBest: boolean } {
  const cur = read();
  const prev = cur[id];
  const better = !prev || r.score > prev.bestScore;
  const winning = r.ending === "sealed" || r.ending === "sacrifice";
  if (!winning && prev) return { newBest: false };
  const next: DoomsdayRecords = {
    ...cur,
    [id]: {
      // the best ending sticks: sealed beats sacrifice beats any loss
      ending: prev?.ending === "sealed" ? "sealed" : r.ending,
      bestScore: Math.max(prev?.bestScore ?? 0, r.score),
      bestStars: Math.max(prev?.bestStars ?? 0, r.stars),
    },
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    cacheRaw = null;
    cache = next;
  }
  listeners.forEach((l) => l());
  return { newBest: better && r.score > 0 };
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useDoomsdayProgress(): DoomsdayRecords {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
