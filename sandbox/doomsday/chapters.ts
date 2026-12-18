// DOOMSDAY PROTOCOL — original story mode. Chapter definitions and the short narrative transmissions.
// All names, worlds and lore are original to GODMODE. The text is scripted (not AI) and labelled so.

import type { Ending } from "./incursion";

export type ChapterId = 1 | 2 | 3;

export interface ChapterDef {
  id: ChapterId;
  numeral: string;
  title: string;
  /** Built and playable in this build. */
  available: boolean;
  objective: string;
}

export const CHAPTERS: Record<ChapterId, ChapterDef> = {
  1: { id: 1, numeral: "I", title: "The Final Incursion", available: true, objective: "Seal the rift before the worlds collide" },
  2: { id: 2, numeral: "II", title: "The Galactic Siege", available: false, objective: "Break the fleet before it takes the rift" },
  3: { id: 3, numeral: "III", title: "The Last Reality", available: false, objective: "Face the Architect" },
};
export const CHAPTER_IDS: ChapterId[] = [1, 2, 3];

/** The two worlds of Chapter I: one planet, two realities. */
export const WORLDS = [
  { name: "Veyra", tag: "Our reality" },
  { name: "Veyra-Ω", tag: "The other reality" },
] as const;

export interface ChapterRecord {
  ending: Ending;
  bestScore: number;
  bestStars: number;
}
export type DoomsdayRecords = Partial<Record<ChapterId, ChapterRecord>>;

export function chapterUnlocked(id: ChapterId, records: DoomsdayRecords): boolean {
  if (!CHAPTERS[id].available) return false;
  if (id === 1) return true;
  const prev = records[(id - 1) as ChapterId];
  return !!prev && (prev.ending === "sealed" || prev.ending === "sacrifice");
}

/** Opening cinematic: seconds into the sequence → transmission. */
export const OPENING_TRANSMISSIONS: { at: number; until: number; text: string }[] = [
  { at: 4.5, until: 8.5, text: "Two realities. One inevitable collision." },
  { at: 9.5, until: 13.5, text: "The boundary between universes is collapsing." },
  { at: 14.5, until: 18.5, text: "Your intervention is our final chance." },
];
export const CINEMATIC_SECONDS = 21;

/** Short in-mission transmissions, keyed by what happened. */
export const TRANSMISSIONS = {
  begin: "Seal the rift. Keep them apart.",
  fragment: "Unstable fragment. Shoot it down.",
  firstImpact: "Fragment impact. The rift feeds on it.",
  rift_surge: "Rift surge — the Architect is pushing back.",
  fragment_storm: "Fragment storm inbound.",
  boundary_tremor: "Boundary tremor. They're closing faster.",
  close: "Distance critical.",
  halfway: "Stability rising. Hold the line.",
} as const;

export const ENDINGS: Record<Ending, { title: string; line: string }> = {
  sealed: { title: "Incursion prevented", line: "The rift is sealed. Both realities endure." },
  sacrifice: { title: "One world remains", line: "Veyra-Ω is gone. The rift lost its anchor — and closed." },
  collision: { title: "Incursion", line: "The worlds met. Two realities became none." },
  fusion: { title: "The boundary failed", line: "Time ran out. The realities fused." },
  exhausted: { title: "Power spent", line: "Nothing left to give. The worlds kept falling." },
};
