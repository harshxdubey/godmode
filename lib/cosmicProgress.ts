// Cosmic Run — saved progress for guest players (localStorage). GODMODE has no sign-in service, so there is no cloud
// sync; nothing personal is stored beyond the optional nickname the player types.
// Access localStorage ONLY inside effects / event handlers (Next.js prerender rule, see CLAUDE.md).

import type { Blueprint, CampaignWorld } from "@/sandbox/cosmic/blueprint";
import type { PerformanceSummary } from "@/sandbox/cosmic/game";

export interface LevelRecord {
  bestScore: number;
  stars: number;
  bestTime: number;
  crystals: number;
  completions: number;
}

export interface SavedDesign {
  blueprint: Blueprint;
  source: "ai" | "offline";
  reason: string;
  evidence: unknown;
  savedAt: number;
}

export interface ForgedWorld {
  id: string;
  name: string;
  description: string;
  blueprint: Blueprint;
  evidence: unknown;
  createdAt: number;
  best?: LevelRecord;
}

export interface CosmicSettings {
  music: number;
  sfx: number;
  reducedMotion: boolean | null; // null = follow the system setting
  touchControls: "auto" | "on" | "off";
  showEvidence: boolean;
  style: "balanced" | "explorer" | "speedrunner" | "relaxed";
}

export interface CosmicProgress {
  version: 1;
  name: string;
  tutorialDone: boolean;
  /** highest campaign level unlocked: 1 = Lost Planet ... 3 = Inferno */
  unlocked: number;
  finished: boolean;
  records: Partial<Record<CampaignWorld | "academy", LevelRecord>>;
  totalCrystals: number;
  perf: PerformanceSummary[];
  designs: Partial<Record<CampaignWorld, SavedDesign>>;
  forged: ForgedWorld[];
  settings: CosmicSettings;
}

const KEY = "godmode.cosmicRun.v1";

export function defaultProgress(): CosmicProgress {
  return {
    version: 1,
    name: "",
    tutorialDone: false,
    unlocked: 1,
    finished: false,
    records: {},
    totalCrystals: 0,
    perf: [],
    designs: {},
    forged: [],
    settings: { music: 0.6, sfx: 0.8, reducedMotion: null, touchControls: "auto", showEvidence: true, style: "balanced" },
  };
}

export function loadProgress(): CosmicProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultProgress();
    const p = JSON.parse(raw) as Partial<CosmicProgress>;
    const d = defaultProgress();
    return { ...d, ...p, settings: { ...d.settings, ...(p.settings ?? {}) }, records: p.records ?? {}, designs: p.designs ?? {}, forged: p.forged ?? [], perf: p.perf ?? [] };
  } catch {
    return defaultProgress();
  }
}

export function saveProgress(p: CosmicProgress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // storage full or disabled: progress just isn't persisted
  }
}

export function recordResult(
  p: CosmicProgress,
  world: CampaignWorld | "academy",
  r: { score: number; stars: number; time: number; crystals: number },
): CosmicProgress {
  const prev = p.records[world];
  const rec: LevelRecord = {
    bestScore: Math.max(prev?.bestScore ?? 0, r.score),
    stars: Math.max(prev?.stars ?? 0, r.stars),
    bestTime: prev?.bestTime ? Math.min(prev.bestTime, r.time) : r.time,
    crystals: Math.max(prev?.crystals ?? 0, r.crystals),
    completions: (prev?.completions ?? 0) + 1,
  };
  return { ...p, records: { ...p.records, [world]: rec }, totalCrystals: p.totalCrystals + r.crystals };
}

export function pushPerf(p: CosmicProgress, s: PerformanceSummary): CosmicProgress {
  return { ...p, perf: [...p.perf, s].slice(-6) };
}

/** A tiny id for forged worlds, generated in an event handler (never during render). */
export function newId() {
  return Math.random().toString(36).slice(2, 10);
}
