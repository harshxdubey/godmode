// Real-world population on the planet surface (Natural Earth country borders + population estimates).
//
// Each country's estimated population is spread evenly over its land cells (0.5° grid, weighted by true
// cell area). A strike removes a share of the people in every cell it covers, so destroying part of India
// kills that proportion of India's real population. Ocean cells hold nobody.
// Limitation (stated honestly in the UI docs): density inside a country is uniform, not city-accurate.

import type { Vec3 } from "../geo";
import { COUNTRIES, GRID_H, GRID_W, GRID_RLE, WORLD_POPULATION } from "./worldGrid";

export { COUNTRIES, WORLD_POPULATION };

const CELL_DEG = 180 / GRID_H;
const DEG = Math.PI / 180;

/** Country index per cell (0 = none). Decoded once per page. */
let decoded: Uint8Array | null = null;
function countryGrid(): Uint8Array {
  if (decoded) return decoded;
  const bin = typeof atob === "function" ? atob(GRID_RLE) : Buffer.from(GRID_RLE, "base64").toString("binary");
  const out = new Uint8Array(GRID_W * GRID_H);
  let i = 0;
  let o = 0;
  while (i < bin.length) {
    const v = bin.charCodeAt(i++);
    let run = 0;
    let shift = 0;
    for (;;) {
      const b = bin.charCodeAt(i++);
      run |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
    }
    out.fill(v, o, o + run);
    o += run;
  }
  decoded = out;
  return out;
}

/** Planet-local direction (SphereGeometry convention, see sandbox/geo.ts) → latitude/longitude in degrees. */
export function dirToLatLon(dir: Vec3): { lat: number; lon: number } {
  const [x, y, z] = dir;
  const len = Math.hypot(x, y, z) || 1;
  const theta = Math.acos(Math.max(-1, Math.min(1, y / len)));
  let phi = Math.atan2(z, -x);
  if (phi < 0) phi += Math.PI * 2;
  return { lat: 90 - theta / DEG, lon: phi / DEG - 180 };
}

function cellOf(lat: number, lon: number): number {
  const r = Math.min(GRID_H - 1, Math.max(0, Math.floor((90 - lat) / CELL_DEG)));
  let lo = lon;
  while (lo < -180) lo += 360;
  while (lo >= 180) lo -= 360;
  const c = Math.min(GRID_W - 1, Math.max(0, Math.floor((lo + 180) / CELL_DEG)));
  return r * GRID_W + c;
}

export interface CountryInfo {
  index: number; // 1-based, matches the grid
  name: string;
  iso: string;
  population: number; // source estimate
  continent: string;
  subregion: string;
}

export function countryInfo(index: number): CountryInfo | null {
  const c = COUNTRIES[index - 1];
  if (!c) return null;
  return { index, name: c[0], iso: c[1], population: c[2], continent: c[3], subregion: c[4] };
}

export interface StrikeResult {
  killed: number;
  /** Country that lost the most people in this strike (0 = none, e.g. open ocean). */
  country: number;
  countryKilled: number;
}

/** Shape of a strike: full effect in the inner half, fading to nothing at 1.6× the radius. */
function falloff(t: number): number {
  if (t <= 0.5) return 1;
  if (t >= 1.6) return 0;
  const k = 1 - (t - 0.5) / 1.1;
  return k * k;
}

export class PopulationGrid {
  private readonly base: Float64Array;
  readonly people: Float64Array;
  private readonly remainingByCountry: Float64Array;
  private readonly rowLat: Float64Array;
  private total: number;

  constructor() {
    const grid = countryGrid();
    const n = COUNTRIES.length;
    this.rowLat = new Float64Array(GRID_H);
    const rowWeight = new Float64Array(GRID_H);
    for (let r = 0; r < GRID_H; r++) {
      this.rowLat[r] = 90 - (r + 0.5) * CELL_DEG;
      rowWeight[r] = Math.cos(this.rowLat[r] * DEG); // true cell area ∝ cos(latitude)
    }
    const area = new Float64Array(n + 1);
    for (let i = 0; i < grid.length; i++) if (grid[i]) area[grid[i]] += rowWeight[(i / GRID_W) | 0];
    this.base = new Float64Array(grid.length);
    for (let i = 0; i < grid.length; i++) {
      const k = grid[i];
      if (k && area[k] > 0) this.base[i] = (COUNTRIES[k - 1][2] * rowWeight[(i / GRID_W) | 0]) / area[k];
    }
    this.people = new Float64Array(this.base);
    this.remainingByCountry = new Float64Array(n + 1);
    for (let k = 1; k <= n; k++) this.remainingByCountry[k] = COUNTRIES[k - 1][2];
    this.total = WORLD_POPULATION;
  }

  get alive(): number {
    return Math.max(0, Math.round(this.total));
  }

  remaining(country: number): number {
    return Math.max(0, Math.round(this.remainingByCountry[country] ?? 0));
  }

  countryAt(dir: Vec3): number {
    const { lat, lon } = dirToLatLon(dir);
    return countryGrid()[cellOf(lat, lon)];
  }

  /**
   * Remove `severity` (0–1) of the people inside `radius` (radians of arc) around `dir`, fading outward.
   * Deterministic. Returns how many people died and which country lost the most.
   */
  strike(dir: Vec3, radius: number, severity: number): StrikeResult {
    const sev = Math.max(0, Math.min(1, severity));
    if (sev <= 0 || radius <= 0) return { killed: 0, country: 0, countryKilled: 0 };
    const grid = countryGrid();
    const { lat, lon } = dirToLatLon(dir);
    const reach = radius * 1.6;
    const reachDeg = reach / DEG;
    const lat0 = lat * DEG;
    const sinLat0 = Math.sin(lat0);
    const cosLat0 = Math.cos(lat0);
    const rTop = Math.max(0, Math.floor((90 - Math.min(90, lat + reachDeg)) / CELL_DEG));
    const rBot = Math.min(GRID_H - 1, Math.floor((90 - Math.max(-90, lat - reachDeg)) / CELL_DEG));
    const perCountry = new Map<number, number>();
    let killed = 0;
    for (let r = rTop; r <= rBot; r++) {
      const la = this.rowLat[r] * DEG;
      const cosLa = Math.cos(la);
      const sinLa = Math.sin(la);
      const span = cosLa < 1e-3 ? 180 : Math.min(180, reachDeg / Math.max(cosLa, 1e-3) + CELL_DEG);
      const cFrom = Math.floor((lon - span + 180) / CELL_DEG);
      const cTo = Math.floor((lon + span + 180) / CELL_DEG);
      const wrapAll = span >= 180;
      for (let cc = wrapAll ? 0 : cFrom; cc <= (wrapAll ? GRID_W - 1 : cTo); cc++) {
        const c = ((cc % GRID_W) + GRID_W) % GRID_W;
        const i = r * GRID_W + c;
        const p = this.people[i];
        if (p <= 0) continue;
        const lo = (-180 + (c + 0.5) * CELL_DEG) * DEG;
        const cosD = sinLat0 * sinLa + cosLat0 * cosLa * Math.cos(lo - lon * DEG);
        const d = Math.acos(Math.max(-1, Math.min(1, cosD)));
        const k = sev * falloff(d / radius);
        if (k <= 0) continue;
        const dead = p * k;
        this.people[i] = p - dead;
        killed += dead;
        const ci = grid[i];
        perCountry.set(ci, (perCountry.get(ci) ?? 0) + dead);
      }
    }
    let country = 0;
    let countryKilled = 0;
    for (const [ci, v] of perCountry) {
      this.remainingByCountry[ci] -= v;
      if (v > countryKilled) {
        country = ci;
        countryKilled = v;
      }
    }
    this.total -= killed;
    if (!country) country = this.countryAt(dir);
    return { killed: Math.round(killed), country, countryKilled: Math.round(countryKilled) };
  }

  reset() {
    this.people.set(this.base);
    for (let k = 1; k <= COUNTRIES.length; k++) this.remainingByCountry[k] = COUNTRIES[k - 1][2];
    this.total = WORLD_POPULATION;
  }
}
