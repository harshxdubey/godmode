// Doomsday Protocol scene layout (pure; shared by the stage and tests).
// The two worlds sit on a line through the rift: across the screen in landscape, top-to-bottom in portrait
// (phones), so both worlds and the rift fit between the HUD and the power dock.

import * as THREE from "three";
import type { WorldIndex } from "@/sandbox/doomsday/incursion";

export function worldAxis(aspect: number, out = new THREE.Vector3()) {
  return aspect >= 1 ? out.set(1, 0.16, -0.22).normalize() : out.set(0.22, 1, -0.2).normalize();
}

/** World i's centre for a given distance between the worlds; `emerge` scales world B in from the rift (cinematic). */
export function worldPosition(i: WorldIndex, distance: number, axis: THREE.Vector3, emerge = 1, out = new THREE.Vector3()) {
  return out.copy(axis).multiplyScalar((i === 0 ? -1 : 1) * (distance / 2) * (i === 1 ? emerge : 1));
}
