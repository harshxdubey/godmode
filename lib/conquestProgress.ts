// Browser-only Conquest progress: unlocked levels, best score and best stars per level.
// localStorage is editable by the player — these are personal records, not a verified leaderboard.

import { useSyncExternalStore } from "react";
import type { AttemptResult, LevelId } from "@/sandbox/conquest";

export interface LevelRecord {
  bestScore: number;
  bestStars: number;
}
export interface ConquestProgress {
  unlocked: LevelId; // highest level the player may start
  records: Partial<Record<LevelId, LevelRecord>>;
}

const KEY = "godmode:conquest-progress";
const EMPTY: ConquestProgress = { unlocked: 1, records: {} };
const listeners = new Set<() => void>();
let cache: ConquestProgress | null = null;
let memory: ConquestProgress = EMPTY; // fallback when storage is blocked

function load(): ConquestProgress {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as ConquestProgress) : EMPTY;
    cache = v && (v.unlocked === 1 || v.unlocked === 2 || v.unlocked === 3) && typeof v.records === "object" ? v : EMPTY;
  } catch {
    cache = memory;
  }
  return cache;
}

function save(p: ConquestProgress) {
  cache = p;
  memory = p;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode: keep in memory */
  }
  listeners.forEach((l) => l());
}

/** Records a won attempt. Returns whether it beat the previous best score. */
export function recordWin(r: AttemptResult): { newBest: boolean } {
  const p = load();
  const prev = p.records[r.level];
  const newBest = !prev || r.score > prev.bestScore;
  const unlocked = Math.max(p.unlocked, Math.min(3, r.level + 1)) as LevelId;
  save({
    unlocked,
    records: {
      ...p.records,
      [r.level]: { bestScore: Math.max(prev?.bestScore ?? 0, r.score), bestStars: Math.max(prev?.bestStars ?? 0, r.stars) },
    },
  });
  return { newBest };
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useConquestProgress(): ConquestProgress {
  return useSyncExternalStore(subscribe, load, () => EMPTY);
}
