// Planet-surface coordinate helpers. "Local" = the planet surface mesh's own space
// (it rotates with the planet), so damage stored here stays attached to the same spot.
// Matches three.js SphereGeometry UV mapping, so uv/lat/lon all agree with the day map.

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export interface SurfaceTarget {
  /** Unit vector from planet centre to the hit point, in planet-local space. */
  dir: Vec3;
  /** Texture coordinates of the hit point (u: 0..1 east-west, v: 0..1 south-north). */
  uv: Vec2;
}

const TAU = Math.PI * 2;

export function isFiniteVec(v: unknown, n: number): boolean {
  return Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x));
}

export function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
}

/** Local direction → UV using SphereGeometry's convention (x = -cos φ sin θ, y = cos θ, z = sin φ sin θ). */
export function dirToUv(dir: Vec3): Vec2 {
  const [x, y, z] = normalize(dir);
  const theta = Math.acos(Math.max(-1, Math.min(1, y)));
  let phi = Math.atan2(z, -x);
  if (phi < 0) phi += TAU;
  return [phi / TAU, 1 - theta / Math.PI];
}

export function uvToDir(uv: Vec2): Vec3 {
  const phi = uv[0] * TAU;
  const theta = (1 - uv[1]) * Math.PI;
  return [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
}

/** Latitude/longitude in degrees (equirectangular day map: u = 0.5 is longitude 0). */
export function uvToLatLon(uv: Vec2): { lat: number; lon: number } {
  return { lat: (uv[1] - 0.5) * 180, lon: (uv[0] - 0.5) * 360 };
}

export function latLonToUv(lat: number, lon: number): Vec2 {
  let u = lon / 360 + 0.5;
  u = ((u % 1) + 1) % 1;
  return [u, Math.max(0, Math.min(1, lat / 180 + 0.5))];
}

export function targetFromLatLon(lat: number, lon: number): SurfaceTarget {
  const uv = latLonToUv(lat, lon);
  return { uv, dir: uvToDir(uv) };
}

/** A target is valid if it is finite, roughly unit length and uv is in range. */
export function isValidTarget(t: unknown): t is SurfaceTarget {
  if (!t || typeof t !== "object") return false;
  const { dir, uv } = t as SurfaceTarget;
  if (!isFiniteVec(dir, 3) || !isFiniteVec(uv, 2)) return false;
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (Math.abs(len - 1) > 0.02) return false;
  return uv[0] >= 0 && uv[0] <= 1 && uv[1] >= 0 && uv[1] <= 1;
}

/** Angular distance between two local directions (radians). */
export function arcDistance(a: Vec3, b: Vec3): number {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return Math.acos(Math.max(-1, Math.min(1, d)));
}
