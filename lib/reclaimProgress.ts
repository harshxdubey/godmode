"use client";

// Doomsday: Reclaim campaign progress (per browser). Separate from Conquest and Doomsday Protocol progress.
// Read only inside effects/handlers or through the hook (useSyncExternalStore), never during server render.

import { useSyncExternalStore } from "react";
import { EMPTY_PROGRESS, applyOutcome, parseProgress, type MissionOutcome, type ReclaimProgress, type TerritoryId } from "@/sandbox/reclaim/territories";

const KEY = "godmode:reclaim-progress";
const listeners = new Set<() => void>();
let cacheRaw: string | null | undefined;
let cache: ReclaimProgress = EMPTY_PROGRESS;

function read(): ReclaimProgress {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    /* storage blocked */
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    cache = raw ? parseProgress(JSON.parse(raw)) : EMPTY_PROGRESS;
  } catch {
    cache = EMPTY_PROGRESS;
  }
  return cache;
}

export function readReclaimProgress() {
  return read();
}

/** Stores a finished mission. Returns the territories this unlocked and whether it set a new best. */
export function recordMission(id: TerritoryId, outcome: MissionOutcome) {
  const r = applyOutcome(read(), id, outcome);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(r.progress));
  } catch {
    cacheRaw = null;
    cache = r.progress;
  }
  listeners.forEach((l) => l());
  return r;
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

export function useReclaimProgress(): ReclaimProgress {
  return useSyncExternalStore(subscribe, read, () => EMPTY_PROGRESS);
}
