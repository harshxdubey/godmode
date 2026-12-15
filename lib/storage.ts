// Browser-only high score storage. Practice and live-AI scores are kept separate.
// Note: localStorage is editable by the player — this is a personal best, not a verified leaderboard.

import { useSyncExternalStore } from "react";
import type { OpponentKind } from "@/engine/types";

type ScoreKind = OpponentKind | "live_ai";

const key = (kind: ScoreKind) => `godmode:highscore:${kind}`;
const listeners = new Set<() => void>();

function read(kind: ScoreKind): number {
  try {
    const n = Number(window.localStorage.getItem(key(kind)));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0; // storage blocked (private mode etc.)
  }
}

/** Saves only if higher. Returns true when a new personal best was set. */
export function saveHighScore(kind: ScoreKind, score: number): boolean {
  if (score <= read(kind)) return false;
  try {
    window.localStorage.setItem(key(kind), String(Math.floor(score)));
  } catch {
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useHighScore(kind: ScoreKind): number {
  return useSyncExternalStore(
    subscribe,
    () => read(kind),
    () => 0, // server render: unknown
  );
}
