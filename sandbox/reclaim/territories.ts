// Doomsday: Reclaim — the campaign on Aether Prime. Pure data and rules (no browser, no rendering).
// Six territories on one planet. Liberating a territory unlocks its neighbours. Progress is a plain object so it
// can be saved to localStorage by lib/reclaimProgress.ts and tested here.

export type TerritoryId = "landing_zone" | "fallen_city" | "energy_nexus" | "forbidden_forest" | "imperial_shipyard" | "emperors_citadel";
export type TerritoryStatus = "occupied" | "contested" | "liberated";

export interface Territory {
  id: TerritoryId;
  name: string;
  biome: string;
  /** Centre on the planet, degrees. */
  lat: number;
  lon: number;
  /** Angular radius of the region, degrees. */
  radius: number;
  /** Territories this one unlocks once liberated. */
  links: TerritoryId[];
  /** Only territories with a built mission can be entered (R1–R3: Landing Zone only). */
  playable: boolean;
  xp: number;
}

export const TERRITORIES: Territory[] = [
  { id: "landing_zone", name: "Landing Zone", biome: "Desert outpost", lat: -8, lon: 18, radius: 17, links: ["fallen_city", "energy_nexus"], playable: true, xp: 400 },
  { id: "fallen_city", name: "Fallen City", biome: "Occupied city", lat: 22, lon: -12, radius: 16, links: ["forbidden_forest"], playable: false, xp: 500 },
  { id: "energy_nexus", name: "Energy Nexus", biome: "Reactor facility", lat: 18, lon: 52, radius: 15, links: ["imperial_shipyard"], playable: false, xp: 550 },
  { id: "forbidden_forest", name: "Forbidden Forest", biome: "Bioluminescent jungle", lat: 48, lon: -40, radius: 17, links: ["emperors_citadel"], playable: false, xp: 600 },
  { id: "imperial_shipyard", name: "Imperial Shipyard", biome: "Spacecraft yards", lat: 46, lon: 78, radius: 15, links: ["emperors_citadel"], playable: false, xp: 650 },
  { id: "emperors_citadel", name: "Emperor's Citadel", biome: "Final fortress", lat: 66, lon: 22, radius: 13, links: [], playable: false, xp: 1000 },
];

export const TERRITORY_IDS = TERRITORIES.map((t) => t.id);
export const territory = (id: TerritoryId) => TERRITORIES.find((t) => t.id === id)!;

export interface TerritoryRecord {
  liberated: boolean;
  bestStars: number;
  bestTime: number | null;
  attempts: number;
}

export interface ReclaimProgress {
  version: 1;
  xp: number;
  territories: Partial<Record<TerritoryId, TerritoryRecord>>;
}

export const EMPTY_PROGRESS: ReclaimProgress = { version: 1, xp: 0, territories: {} };

/** The first territory is always open; any other is open once a liberated territory links to it. */
export function isUnlocked(p: ReclaimProgress, id: TerritoryId): boolean {
  if (id === "landing_zone") return true;
  return TERRITORIES.some((t) => t.links.includes(id) && p.territories[t.id]?.liberated);
}

/** Red = still under occupation and locked; amber = the front line (unlocked, not yet freed); green = liberated. */
export function territoryStatus(p: ReclaimProgress, id: TerritoryId): TerritoryStatus {
  if (p.territories[id]?.liberated) return "liberated";
  return isUnlocked(p, id) ? "contested" : "occupied";
}

export interface MissionOutcome {
  won: boolean;
  stars: number;
  time: number;
  xp: number;
}

/** Pure: returns the new progress after a mission. A loss still counts an attempt but never removes liberation. */
export function applyOutcome(p: ReclaimProgress, id: TerritoryId, o: MissionOutcome): { progress: ReclaimProgress; unlocked: TerritoryId[]; newBest: boolean } {
  const prev = p.territories[id] ?? { liberated: false, bestStars: 0, bestTime: null, attempts: 0 };
  const before = new Set(TERRITORY_IDS.filter((t) => isUnlocked(p, t)));
  const rec: TerritoryRecord = {
    liberated: prev.liberated || o.won,
    bestStars: o.won ? Math.max(prev.bestStars, o.stars) : prev.bestStars,
    bestTime: o.won ? (prev.bestTime === null ? o.time : Math.min(prev.bestTime, o.time)) : prev.bestTime,
    attempts: prev.attempts + 1,
  };
  const newBest = o.won && (o.stars > prev.bestStars || prev.bestTime === null || o.time < prev.bestTime);
  const progress: ReclaimProgress = { ...p, xp: p.xp + Math.max(0, Math.round(o.xp)), territories: { ...p.territories, [id]: rec } };
  const unlocked = TERRITORY_IDS.filter((t) => !before.has(t) && isUnlocked(progress, t));
  return { progress, unlocked, newBest };
}

// ---- equipment: unlocked by total XP, always active once earned ----
export type EquipmentId = "cooling_coils" | "reinforced_shield" | "nova_capacitor" | "phase_boots";
export interface Equipment {
  id: EquipmentId;
  name: string;
  xp: number;
  effect: string;
}
export const EQUIPMENT: Equipment[] = [
  // spaced so the first liberation (~700–1000 XP) earns one item and later territories earn the rest
  { id: "cooling_coils", name: "Cooling Coils", xp: 500, effect: "Blaster heat −20%" },
  { id: "reinforced_shield", name: "Reinforced Shield", xp: 1400, effect: "Shield +25" },
  { id: "nova_capacitor", name: "Nova Capacitor", xp: 2600, effect: "Nova cooldown −25%" },
  { id: "phase_boots", name: "Phase Boots", xp: 4000, effect: "Dodge cooldown −30%" },
];
export const unlockedEquipment = (xp: number) => EQUIPMENT.filter((e) => xp >= e.xp).map((e) => e.id);

export const rankOf = (xp: number) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 60));

/** Sanitises anything read from storage. */
export function parseProgress(raw: unknown): ReclaimProgress {
  if (!raw || typeof raw !== "object") return EMPTY_PROGRESS;
  const r = raw as Partial<ReclaimProgress>;
  const out: ReclaimProgress = { version: 1, xp: typeof r.xp === "number" && r.xp >= 0 ? r.xp : 0, territories: {} };
  const t = r.territories && typeof r.territories === "object" ? r.territories : {};
  for (const id of TERRITORY_IDS) {
    const v = (t as Record<string, unknown>)[id] as Partial<TerritoryRecord> | undefined;
    if (!v || typeof v !== "object") continue;
    out.territories[id] = {
      liberated: v.liberated === true,
      bestStars: typeof v.bestStars === "number" ? Math.max(0, Math.min(3, v.bestStars)) : 0,
      bestTime: typeof v.bestTime === "number" ? v.bestTime : null,
      attempts: typeof v.attempts === "number" ? v.attempts : 0,
    };
  }
  return out;
}
