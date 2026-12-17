// Bangalore Strike Zone: a ~2.4 km × 2.4 km city map centred on Mesa School of Business (Arekere,
// Bannerghatta Road). Original, stylised layout INSPIRED by the real area: the anchors below were
// placed by reading positions off a satellite screenshot the owner supplied (≈0.7 m per screenshot
// pixel, Mesa = origin). No map tiles or map data are shipped. Everything between the anchors —
// blocks, lots, small streets, building heights — is generated procedurally (seeded, deterministic)
// with the street directions seen in the area. Not survey-accurate.
//
// Units: metres. x = east, z = south (screen down), origin = Mesa School of Business.

import { nextRandom } from "../../engine/rng";

export type P2 = [number, number];
export type RoadClass = "arterial" | "major" | "collector" | "street";
export type BuildingKind = "house" | "commercial" | "apartment" | "tower" | "industrial" | "school" | "landmark";

export interface Road {
  name?: string;
  cls: RoadClass;
  width: number;
  pts: P2[];
}

export interface Area {
  kind: "water" | "park" | "open" | "campus";
  name?: string;
  pts: P2[];
}

export interface Building {
  x: number;
  z: number;
  w: number; // along the rotated x axis
  d: number; // along the rotated z axis
  rot: number; // radians, rotation about +y
  h: number; // metres
  floors: number;
  people: number; // estimated occupants (floor area based — not census data)
  kind: BuildingKind;
  color: number; // 0xRRGGBB
  landmark?: string; // landmark id
}

export interface Landmark {
  id: string;
  name: string;
  /** Short HUD label. */
  short: string;
  x: number;
  z: number;
}

export interface MapLabel {
  text: string;
  x: number;
  z: number;
  kind: "landmark" | "road" | "water" | "district";
}

export interface CityLayout {
  id: "bangalore";
  name: string;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  /** Starting camera anchor (Mesa). */
  anchor: { x: number; z: number };
  roads: Road[];
  /** Generated local streets (block edges). */
  streets: Road[];
  areas: Area[];
  /** Ground under each generated district (for the base map). */
  districts: { pts: P2[]; tone: "dense" | "apartments" | "towers" | "industrial" }[];
  buildings: Building[];
  trees: { x: number; z: number; s: number }[];
  landmarks: Landmark[];
  labels: MapLabel[];
}

export const BOUNDS = { x0: -1200, x1: 1200, z0: -1100, z1: 1300 };

// ---------------- real-area anchors (from the screenshot; see header) ----------------

/** Bannerghatta Main Road — the north–south spine (≈30 m, six lanes + median). */
const BANNERGHATTA: P2[] = [
  [290, -1300], [52, -224], [28, -122], [0, -24.5], [-35, 94.5], [-63, 206.5], [-84, 318.5], [-105, 437.5], [-119, 549.5], [-300, 1360],
];

const ROADS: Road[] = [
  { name: "Bannerghatta Main Road", cls: "arterial", width: 30, pts: BANNERGHATTA },
  { name: "BDA 80 Feet Road", cls: "major", width: 24, pts: [[-55, 249], [70, 254], [210, 241.5], [350, 227.5], [553, 234.5], [1300, 250]] },
  { name: "Arakere Bannerghatta Road", cls: "collector", width: 11, pts: [[-22, 8], [-140, 12.6], [-238, 22], [-336, 38.5], [-420, 66.5], [-640, 120], [-1300, 150]] },
  { name: "Hulimavu Main Road", cls: "collector", width: 12, pts: [[-95, 444], [35, 486.5], [175, 521.5], [500, 600], [1300, 700]] },
  { name: "Arekere Main Road", cls: "collector", width: 12, pts: [[48, -215], [224, -203], [385, -150.5], [553, -122.5], [1300, -90]] },
  { name: "MS Ramaiah City Main Road", cls: "collector", width: 11, pts: [[-1300, 420], [-770, 353.5], [-490, 294], [-300, 270], [-70, 260]] },
  { name: "Kothnur Cross Road", cls: "collector", width: 10, pts: [[-1300, 900], [-630, 528.5], [-490, 416.5], [-420, 300]] },
  { name: "Gate-3 Road", cls: "collector", width: 9, pts: [[-760, -90], [-644, -84], [-525, -73.5], [-400, -60], [-130, -40], [-30, -28]] },
  { name: "S City Road", cls: "collector", width: 9, pts: [[-640, -112], [-525, -105], [-420, -150], [-300, -190], [30, -170]] },
  { name: "Chowdeshwari Road", cls: "collector", width: 9, pts: [[300, 0], [455, 38.5], [553, 66.5], [1300, 160]] },
  { name: "Arekere Layout Road", cls: "collector", width: 9, pts: [[160, -190], [161, -122], [175, -25], [190, 40], [205, 120], [215, 232]] },
  { name: "Kuvempu Road", cls: "collector", width: 9, pts: [[-210, 160], [-200, 300], [-215, 420], [-260, 620], [-300, 1300]] },
  { name: "Arekere Gate Road", cls: "collector", width: 10, pts: [[-85, 330], [-300, 330], [-640, 360]] },
];

const ARKERE_LAKE: P2[] = [
  [-14, 276.5], [70, 269.5], [182, 290.5], [210, 318.5], [195, 350], [182, 374.5], [126, 402.5], [49, 409.5], [-7, 388.5], [-35, 346.5], [-30, 300],
];

const AREAS: Area[] = [
  { kind: "park", name: "Arekere Lake park", pts: [[-45, 262], [80, 255], [200, 275], [232, 316], [215, 385], [135, 425], [40, 432], [-25, 410], [-55, 345]] },
  { kind: "water", name: "Arekere Lake", pts: ARKERE_LAKE },
  { kind: "water", name: "Arekere Lake (south pond)", pts: [[-55, 382], [-25, 378], [-18, 420], [-40, 432], [-60, 410]] },
  { kind: "park", name: "South City park", pts: [[-574, -143.5], [-427, -182], [-427, -94.5], [-518, -91], [-574, -122.5]] },
  { kind: "water", name: "Puttenahalli Lake", pts: [[-1200, -330], [-1020, -360], [-880, -300], [-905, -215], [-1040, -190], [-1200, -230]] },
  { kind: "park", name: "Puttenahalli Lake bank", pts: [[-1200, -360], [-1010, -395], [-850, -310], [-880, -185], [-1050, -160], [-1200, -200]] },
  { kind: "open", name: "Open plot", pts: [[-280, 38.5], [-168, 28], [-168, 150.5], [-273, 150.5]] },
  { kind: "campus", name: "Mesa School of Business", pts: [[6, 0], [70, 14], [62, 64], [-2, 52]] },
];

const LANDMARKS: Landmark[] = [
  { id: "mesa", name: "Mesa School of Business", short: "MESA", x: 32, z: 30 },
  { id: "lvrj", name: "LV/RJ Twins Building", short: "LV/RJ TWINS", x: -133, z: 371 },
  { id: "metrovista", name: "Hotel Metrovista", short: "METROVISTA", x: -40, z: -150 },
  { id: "shahi", name: "Shahi Exports Unit 12", short: "SHAHI", x: 80, z: 192 },
  { id: "aradhana", name: "Aradhana Academy", short: "ARADHANA", x: -395, z: 185 },
];

const LABELS: MapLabel[] = [
  { text: "Mesa School of Business", x: 32, z: 30, kind: "landmark" },
  { text: "LV/RJ Twins", x: -133, z: 371, kind: "landmark" },
  { text: "Arekere Lake", x: 95, z: 340, kind: "water" },
  { text: "Bannerghatta Rd", x: 12, z: -420, kind: "road" },
  { text: "BDA 80 Ft Rd", x: 470, z: 232, kind: "road" },
  { text: "South City", x: -580, z: 20, kind: "district" },
];

// ---------------- geometry helpers ----------------

export function pointInPoly(x: number, z: number, pts: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function distToPolyline(x: number, z: number, pts: P2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

/** x of Bannerghatta Road's centre line at a given z (for splitting the map east/west). */
export function bannerghattaX(z: number): number {
  for (let i = 0; i < BANNERGHATTA.length - 1; i++) {
    const [ax, az] = BANNERGHATTA[i];
    const [bx, bz] = BANNERGHATTA[i + 1];
    if (z >= az && z <= bz) return ax + ((z - az) / (bz - az || 1)) * (bx - ax);
  }
  return z < BANNERGHATTA[0][1] ? BANNERGHATTA[0][0] : BANNERGHATTA[BANNERGHATTA.length - 1][0];
}

const ROAD_ANGLE = Math.atan2(-(BANNERGHATTA[3][0] - BANNERGHATTA[1][0]), BANNERGHATTA[3][1] - BANNERGHATTA[1][1]); // ≈ 0.22 rad

// ---------------- procedural districts ----------------

interface Style {
  tone: "dense" | "apartments" | "towers" | "industrial";
  blockU: number;
  blockV: number;
  street: number;
  rows: 1 | 2;
  lotW: [number, number];
  depthFill: [number, number];
  gap: [number, number];
  floors: [number, number][]; // [floors, weight]
  kind: BuildingKind;
  palette: number[];
  empty: number;
}

// Bangalore houses: mostly white/cream plaster, with pastel pinks, yellows, greens and blues, and bare grey concrete
const HOUSE_PALETTE = [
  0xefece4, 0xe8e2d6, 0xd9d4c7, 0xe3dccb, 0xcfc7b6, 0xf0e3b5, 0xe6d3b3, 0xe8c9c9, 0xdcc3b8,
  0xc7d8c4, 0xc9d6e8, 0xb9c4cc, 0xa9a49a, 0x9c9a94, 0xd2b8a0, 0xf2f2ef,
];

const STYLES: Record<string, Style> = {
  dense: {
    tone: "dense", blockU: 96, blockV: 50, street: 8, rows: 2, lotW: [8, 14], depthFill: [0.72, 0.92], gap: [0.8, 2.2],
    floors: [[1, 8], [2, 24], [3, 30], [4, 22], [5, 10], [6, 4]], kind: "house", palette: HOUSE_PALETTE, empty: 0.06,
  },
  apartments: {
    tone: "apartments", blockU: 130, blockV: 62, street: 10, rows: 1, lotW: [18, 24], depthFill: [0.55, 0.7], gap: [9, 14],
    floors: [[6, 20], [7, 30], [8, 30], [9, 15], [10, 5]], kind: "apartment", palette: [0xd8d8d2, 0xcfd2d4, 0xe0dccf, 0xd2d0c8], empty: 0.02,
  },
  towers: {
    tone: "towers", blockU: 120, blockV: 96, street: 12, rows: 2, lotW: [22, 28], depthFill: [0.5, 0.62], gap: [18, 26],
    floors: [[14, 20], [16, 30], [18, 25], [20, 15], [22, 10]], kind: "tower", palette: [0xc8ccd0, 0xb9c2c9, 0xd5d7d6, 0xc2c6c2], empty: 0.05,
  },
  industrial: {
    tone: "industrial", blockU: 150, blockV: 64, street: 10, rows: 1, lotW: [36, 60], depthFill: [0.7, 0.85], gap: [6, 10],
    floors: [[1, 60], [2, 40]], kind: "industrial", palette: [0x9aa3a8, 0xa9b0a8, 0x8e979c, 0xb3b7b2], empty: 0.05,
  },
};

interface DistrictDef {
  name: string;
  style: Style;
  angle: number;
  contains: (x: number, z: number) => boolean;
  bbox: { x0: number; x1: number; z0: number; z1: number };
  poly?: P2[];
}

const SOUTH_CITY: P2[] = [[-780, -320], [-380, -320], [-380, 170], [-780, 170]];
const EAST_APTS: P2[] = [[12, 44], [152, 44], [160, 138], [16, 140]];
const SHAHI: P2[] = [[18, 156], [152, 150], [156, 226], [20, 230]];
const SPECIAL = [SOUTH_CITY, EAST_APTS, SHAHI];
const inSpecial = (x: number, z: number) => SPECIAL.some((p) => pointInPoly(x, z, p));

const box = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1 });
const { x0: BX0, x1: BX1, z0: BZ0, z1: BZ1 } = BOUNDS;

const DISTRICTS: DistrictDef[] = [
  { name: "South City", style: STYLES.towers, angle: 0.2, poly: SOUTH_CITY, contains: (x, z) => pointInPoly(x, z, SOUTH_CITY), bbox: box(-780, -380, -320, 170) },
  { name: "Arekere apartments", style: STYLES.apartments, angle: ROAD_ANGLE, poly: EAST_APTS, contains: (x, z) => pointInPoly(x, z, EAST_APTS), bbox: box(12, 160, 44, 140) },
  { name: "Shahi Exports", style: STYLES.industrial, angle: -0.03, poly: SHAHI, contains: (x, z) => pointInPoly(x, z, SHAHI), bbox: box(18, 156, 150, 230) },
  // dense residential quadrants split by Bannerghatta Road and BDA 80 Feet Road (street directions from the area)
  { name: "Arekere north-west", style: STYLES.dense, angle: 0.19, contains: (x, z) => x < bannerghattaX(z) && z < 250 && !inSpecial(x, z), bbox: box(BX0, 300, BZ0, 250) },
  { name: "Arekere north-east", style: STYLES.dense, angle: 0.24, contains: (x, z) => x >= bannerghattaX(z) && z < 240 && !inSpecial(x, z), bbox: box(-100, BX1, BZ0, 240) },
  { name: "MS Ramaiah City side", style: STYLES.dense, angle: 0.3, contains: (x, z) => x < bannerghattaX(z) && z >= 250, bbox: box(BX0, 0, 250, BZ1) },
  { name: "Hulimavu", style: STYLES.dense, angle: -0.05, contains: (x, z) => x >= bannerghattaX(z) && z >= 240, bbox: box(-150, BX1, 240, BZ1) },
];

export const NEIGHBOURHOODS = DISTRICTS.map((d) => d.name);

function rotate(u: number, v: number, a: number): P2 {
  const c = Math.cos(a), s = Math.sin(a);
  return [u * c - v * s, u * s + v * c];
}

class Rand {
  constructor(private s: number) {}
  next() {
    const [v, n] = nextRandom(this.s);
    this.s = n;
    return v;
  }
  range([a, b]: [number, number]) {
    return a + (b - a) * this.next();
  }
  pick<T>(arr: T[]) {
    return arr[Math.floor(this.next() * arr.length)];
  }
  weighted(w: [number, number][]) {
    const total = w.reduce((t, [, x]) => t + x, 0);
    let r = this.next() * total;
    for (const [v, x] of w) {
      r -= x;
      if (r < 0) return v;
    }
    return w[w.length - 1][0];
  }
}

const FLOOR_M = 3.2;

function blocked(x: number, z: number, radius: number): boolean {
  if (x < BX0 + 10 || x > BX1 - 10 || z < BZ0 + 10 || z > BZ1 - 10) return true;
  for (const r of ROADS) if (distToPolyline(x, z, r.pts) < r.width / 2 + radius + 3) return true;
  for (const a of AREAS) if (pointInPoly(x, z, a.pts)) return true;
  for (const l of LANDMARKS) if (Math.hypot(x - l.x, z - l.z) < 45 + radius) return true;
  return false;
}

function occupants(kind: BuildingKind, w: number, d: number, floors: number): number {
  const area = w * d * floors;
  // ≈ 70 m² of floor per resident (walls, stairs, shops, vacancy included); offices/sheds by day-time workers
  const perPerson = kind === "industrial" ? 25 : kind === "commercial" ? 45 : 70;
  return Math.max(1, Math.round(area / perPerson));
}

function generateDistrict(def: DistrictDef, rnd: Rand, buildings: Building[], streets: Road[], trees: CityLayout["trees"]) {
  const st = def.style;
  const a = def.angle;
  // grid covering the bbox in the rotated frame
  const corners: P2[] = [
    [def.bbox.x0, def.bbox.z0], [def.bbox.x1, def.bbox.z0], [def.bbox.x0, def.bbox.z1], [def.bbox.x1, def.bbox.z1],
  ].map(([x, z]) => rotate(x, z, -a));
  const u0 = Math.min(...corners.map((c) => c[0])), u1 = Math.max(...corners.map((c) => c[0]));
  const v0 = Math.min(...corners.map((c) => c[1])), v1 = Math.max(...corners.map((c) => c[1]));
  const su = st.blockU + st.street, sv = st.blockV + st.street;
  for (let bu = Math.floor(u0 / su) * su; bu < u1; bu += su) {
    for (let bv = Math.floor(v0 / sv) * sv; bv < v1; bv += sv) {
      const [cx, cz] = rotate(bu + st.blockU / 2, bv + st.blockV / 2, a);
      if (!def.contains(cx, cz)) continue;
      // block edges become local streets (drawn on the base map)
      const edge = (ua: number, va: number, ub: number, vb: number) => {
        const p = rotate(ua, va, a), q = rotate(ub, vb, a);
        const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
        if (def.contains(mx, mz) && !AREAS.some((ar) => ar.kind !== "campus" && pointInPoly(mx, mz, ar.pts))) {
          streets.push({ cls: "street", width: st.street, pts: [p, q] });
        }
      };
      const hs = st.street / 2;
      edge(bu - hs, bv - hs, bu + st.blockU + hs, bv - hs);
      edge(bu - hs, bv - hs, bu - hs, bv + st.blockV + hs);
      // lots: one or two rows along u
      const rowDepth = st.blockV / st.rows;
      for (let row = 0; row < st.rows; row++) {
        let u = bu + 1;
        while (u < bu + st.blockU - 4) {
          const lw = Math.min(rnd.range(st.lotW), bu + st.blockU - u);
          if (lw < 6) break;
          const fw = lw - rnd.range(st.gap) * (st.rows === 1 ? 1 : 0.5);
          const fd = rowDepth * rnd.range(st.depthFill);
          const lu = u + lw / 2;
          // back-to-back rows: buildings face the street on each side of the block
          const lv = row === 0 ? bv + fd / 2 + 1 : bv + st.blockV - fd / 2 - 1;
          const [x, z] = rotate(lu, lv, a);
          u += lw;
          if (rnd.next() < st.empty) {
            if (rnd.next() < 0.6) trees.push({ x, z, s: 3 + rnd.next() * 3 });
            continue;
          }
          if (fw < 4 || fd < 4 || !def.contains(x, z) || blocked(x, z, Math.hypot(fw, fd) * 0.35)) continue;
          let floors = rnd.weighted(st.floors);
          let kind = st.kind;
          let palette = st.palette;
          // commercial strip along Bannerghatta Road: taller shops/offices
          if (st.tone === "dense" && Math.abs(x - bannerghattaX(z)) < 90) {
            floors = Math.min(9, floors + 1 + Math.floor(rnd.next() * 3));
            kind = "commercial";
            palette = [0xd6d8d8, 0xc8ced2, 0xe2dfd6, 0xbfc8cf, 0xd8cfc0];
          }
          const h = floors * FLOOR_M + (st.tone === "industrial" ? 4 : 1.2);
          buildings.push({
            x, z, w: Math.max(4, fw), d: Math.max(4, fd), rot: -a, h, floors,
            people: occupants(kind, fw, fd, floors), kind, color: rnd.pick(palette),
          });
          // a tree in some back yards
          if (st.tone === "dense" && rnd.next() < 0.18) {
            const [tx, tz] = rotate(lu + (rnd.next() - 0.5) * lw * 0.6, bv + st.blockV / 2, a);
            if (!blocked(tx, tz, 1)) trees.push({ x: tx, z: tz, s: 3 + rnd.next() * 3.5 });
          }
        }
      }
    }
  }
}

function landmarkBuildings(): Building[] {
  const r = -ROAD_ANGLE;
  const b = (x: number, z: number, w: number, d: number, floors: number, kind: BuildingKind, color: number, landmark: string, people: number, rot = r): Building => ({
    x, z, w, d, rot, floors, h: floors * FLOOR_M + 2, kind, color, landmark, people,
  });
  return [
    // Mesa School of Business: main academic block + annex, set back from Bannerghatta Road
    b(30, 26, 46, 26, 6, "landmark", 0xf2f0ea, "mesa", 420),
    b(40, 52, 24, 16, 4, "landmark", 0xe9e6de, "mesa", 120),
    // LV/RJ Twins Building: two identical towers on the west side of the road
    b(-130, 356, 20, 20, 13, "landmark", 0xdfe3e6, "lvrj", 260),
    b(-138, 388, 20, 20, 13, "landmark", 0xdfe3e6, "lvrj", 260),
    // Hotel Metrovista
    b(-40, -150, 18, 30, 6, "commercial", 0xd9d2c4, "metrovista", 140),
    // Shahi Exports garment unit (large sheds)
    b(70, 182, 70, 34, 2, "industrial", 0xa7aeb0, "shahi", 520, 0.03),
    b(95, 214, 54, 18, 2, "industrial", 0x9ea6a8, "shahi", 260, 0.03),
    // Aradhana Academy
    b(-395, 185, 40, 18, 3, "school", 0xe4dccb, "aradhana", 300, -0.28),
  ];
}

let cached: CityLayout | null = null;

/** Builds (once per page) the deterministic Bangalore layout. */
export function bangaloreLayout(): CityLayout {
  if (cached) return cached;
  const rnd = new Rand(0x6d657361); // "mesa"
  const buildings: Building[] = landmarkBuildings();
  const streets: Road[] = [];
  const trees: CityLayout["trees"] = [];
  for (const d of DISTRICTS) generateDistrict(d, rnd, buildings, streets, trees);
  // landmarks shouldn't be crowded by generated lots
  // parks, lake banks and the Bannerghatta median get trees
  for (const ar of AREAS.filter((a) => a.kind === "park")) {
    const xs = ar.pts.map((p) => p[0]), zs = ar.pts.map((p) => p[1]);
    const [ax0, ax1, az0, az1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let i = 0; i < ((ax1 - ax0) * (az1 - az0)) / 220; i++) {
      const x = ax0 + rnd.next() * (ax1 - ax0), z = az0 + rnd.next() * (az1 - az0);
      if (pointInPoly(x, z, ar.pts) && !AREAS.some((w) => w.kind === "water" && pointInPoly(x, z, w.pts))) trees.push({ x, z, s: 4 + rnd.next() * 4 });
    }
  }
  for (let z = BZ0 + 20; z < BZ1 - 20; z += 22) {
    const x = bannerghattaX(z);
    if (rnd.next() < 0.8) trees.push({ x, z, s: 3.5 + rnd.next() * 2 }); // median
  }
  const districts = DISTRICTS.filter((d) => d.poly).map((d) => ({ pts: d.poly!, tone: d.style.tone }));
  cached = {
    id: "bangalore",
    name: "Bangalore Strike Zone",
    bounds: BOUNDS,
    anchor: { x: 30, z: 30 },
    roads: ROADS,
    streets,
    areas: AREAS,
    districts,
    buildings,
    trees,
    landmarks: LANDMARKS,
    labels: LABELS,
  };
  return cached;
}

/** Human name for a place on the map (for the strike readout). */
export function placeName(x: number, z: number): string {
  let best: Landmark | null = null;
  let bd = Infinity;
  for (const l of LANDMARKS) {
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < bd) {
      bd = d;
      best = l;
    }
  }
  if (best && bd < 70) return best.name;
  if (pointInPoly(x, z, ARKERE_LAKE)) return "Arekere Lake";
  if (distToPolyline(x, z, BANNERGHATTA) < 25) return "Bannerghatta Road";
  if (distToPolyline(x, z, ROADS[1].pts) < 20) return "BDA 80 Feet Road";
  if (pointInPoly(x, z, SOUTH_CITY)) return "L&T South City";
  if (z > 420 && x > bannerghattaX(z)) return "Hulimavu";
  if (z > 250 && x < bannerghattaX(z)) return "MS Ramaiah City";
  return "Arekere";
}

export function isWater(x: number, z: number): boolean {
  return AREAS.some((a) => a.kind === "water" && pointInPoly(x, z, a.pts));
}
