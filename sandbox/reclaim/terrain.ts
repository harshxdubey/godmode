// Landing Zone terrain: one analytic height function shared by the renderer (mesh displacement) and the
// physics (ground contact), so what you see is exactly what you stand on. Deterministic, no randomness.
//
// Layout (metres, +z = south where the dropship lands, −z = north toward the capture beacon):
//   z  62 … 40  landing basin        z 40 … 18  occupied outpost
//   z  18 …  4  canyon gate (energy barrier at z = 10)
//   z   4 … −50 the plaza, the Warden's arena and the capture beacon (z = −35)

const fract = (v: number) => v - Math.floor(v);
function hash2(x: number, z: number) {
  return fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453123);
}
function noise2(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm2(x: number, z: number, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f + i * 19.3, z * f - i * 7.7); f *= 2.07; a *= 0.5; }
  return s;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export const BOUNDS = { zMin: -50, zMax: 62 };

/** Half-width of the walkable corridor at a given z. */
export function corridorHalfWidth(z: number): number {
  // blend between section widths so the walls curve instead of stepping
  const basin = 24, outpost = 27, gate = 12.5, plaza = 29;
  let w = basin;
  w += (outpost - w) * smooth(42, 36, z);
  w += (gate - w) * smooth(20, 15, z);
  w += (plaza - w) * smooth(7, 1, z);
  // a gentle meander so the canyon isn't ruler-straight
  return w + Math.sin(z * 0.11) * 1.4;
}

/** Ground height (metres) at world x, z. */
export function heightAt(x: number, z: number): number {
  const dunes = (fbm2(x * 0.045, z * 0.045) - 0.5) * 2.4 + Math.sin(x * 0.07 + z * 0.04) * 0.35;
  const w = corridorHalfWidth(z);
  const out = Math.abs(x) - w;
  // canyon walls: steep rise beyond the corridor, broken up by rock noise
  const wall = out > -3 ? smooth(-3, 7, out) * (9 + fbm2(x * 0.08, z * 0.08) * 9) + Math.max(0, out - 7) * 0.55 : 0;
  // the north and south ends close off too
  const endN = smooth(BOUNDS.zMin + 6, BOUNDS.zMin - 4, z) * 18;
  const endS = smooth(BOUNDS.zMax - 4, BOUNDS.zMax + 8, z) * 16;
  // a raised plateau for the capture beacon
  const dx = x, dz = z + 35;
  const plateau = 0.9 * smooth(9, 5, Math.sqrt(dx * dx + dz * dz));
  return dunes + wall + endN + endS + plateau;
}

/** Surface normal by central differences (for slope shading and placing props). */
export function normalAt(x: number, z: number): [number, number, number] {
  const e = 0.5;
  const hx = heightAt(x + e, z) - heightAt(x - e, z);
  const hz = heightAt(x, z + e) - heightAt(x, z - e);
  const nx = -hx, ny = 2 * e, nz = -hz;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}

/** Keeps a point inside the walkable corridor. Returns the clamped x, z. */
export function clampToCorridor(x: number, z: number, radius = 0.6): [number, number] {
  const cz = Math.max(BOUNDS.zMin + 2 + radius, Math.min(BOUNDS.zMax - 2 - radius, z));
  const w = corridorHalfWidth(cz) - 1.2 - radius;
  return [Math.max(-w, Math.min(w, x)), cz];
}
