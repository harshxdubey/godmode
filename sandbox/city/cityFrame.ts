// Coordinate frame for city-scale maps.
//
// The whole game speaks in planet "directions" (unit vectors + uv), so the city maps its flat
// metres onto a small patch of a virtual sphere. That lets every existing power, validator and the
// meteor planner work unchanged. x = metres east, z = metres south (screen down); y = up.
//
// METRES_PER_RADIAN converts the registry's planet-scale radii into city metres: an asteroid's
// 0.075 rad crater becomes ~120 m, a meteor ~50 m, the laser ~35 m.

import type { SurfaceTarget, Vec2, Vec3 } from "../geo";
import { dirToUv, normalize, uvToDir } from "../geo";

export const METRES_PER_RADIAN = 1600;

// tangent frame at uv (0.5, 0.5): B = centre, E = east (+u), N = north (+v)
const B: Vec3 = [1, 0, 0];
const E: Vec3 = [0, 0, -1];
const N: Vec3 = [0, 1, 0];

/** City metres → planet-style direction (gnomonic projection around B). */
export function cityToDir(x: number, z: number): Vec3 {
  const a = x / METRES_PER_RADIAN;
  const b = -z / METRES_PER_RADIAN;
  return normalize([B[0] + E[0] * a + N[0] * b, B[1] + E[1] * a + N[1] * b, B[2] + E[2] * a + N[2] * b]);
}

/** Planet-style direction → city metres. */
export function dirToCity(dir: Vec3): { x: number; z: number } {
  const d = normalize(dir);
  const db = Math.max(1e-6, d[0] * B[0] + d[1] * B[1] + d[2] * B[2]);
  const a = (d[0] * E[0] + d[1] * E[1] + d[2] * E[2]) / db;
  const b = (d[0] * N[0] + d[1] * N[1] + d[2] * N[2]) / db;
  return { x: a * METRES_PER_RADIAN, z: -b * METRES_PER_RADIAN };
}

export function cityTarget(x: number, z: number): SurfaceTarget {
  const dir = cityToDir(x, z);
  return { dir, uv: dirToUv(dir) };
}

export function uvToCity(uv: Vec2): { x: number; z: number } {
  return dirToCity(uvToDir(uv));
}

/** Planet-scale radius (radians) → city metres. */
export const radiusToMetres = (r: number) => r * METRES_PER_RADIAN;
