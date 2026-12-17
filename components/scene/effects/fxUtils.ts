// Small shared helpers for the effect modules (visual randomness only — never gameplay).

import * as THREE from "three";

export const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function radialTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const REF_Y = new THREE.Vector3(0, 1, 0);
const REF_X = new THREE.Vector3(1, 0, 0);
const t1 = new THREE.Vector3();
const t2 = new THREE.Vector3();

/**
 * Unit vector at angular distance `angle` from unit vector `center`, at compass `bearing`.
 * Used to place points on spreading rings (frost fronts) and inside caps (meltdown embers).
 */
export function dirAround(center: THREE.Vector3, angle: number, bearing: number, out: THREE.Vector3) {
  const ref = Math.abs(center.y) < 0.95 ? REF_Y : REF_X;
  t1.crossVectors(center, ref).normalize();
  t2.crossVectors(center, t1);
  const s = Math.sin(angle);
  return out
    .copy(center)
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(t1, Math.cos(bearing) * s)
    .addScaledVector(t2, Math.sin(bearing) * s)
    .normalize();
}

/** Random direction uniformly inside a cap of radius maxAngle around center. */
export function dirInCap(center: THREE.Vector3, maxAngle: number, out: THREE.Vector3) {
  return dirAround(center, maxAngle * Math.sqrt(Math.random()), Math.random() * Math.PI * 2, out);
}

/** Radius (planet radii) of the Conquest energy shield and of the satellite interception line. */
export const SHIELD_RADIUS = 1.17;
export const INTERCEPT_RADIUS = 1.38;
