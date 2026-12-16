// First-run controls tutorial: remembered per browser. Access only from effects/handlers/hooks.

import { useSyncExternalStore } from "react";

const KEY = "godmode:tutorial-v1";
const listeners = new Set<() => void>();
let memory = false;

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "done";
  } catch {
    return memory;
  }
}

export function setTutorialDone(done: boolean) {
  memory = done;
  try {
    if (done) window.localStorage.setItem(KEY, "done");
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** true once the player has finished or skipped the tutorial. Server render: treated as done. */
export function useTutorialDone(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}
