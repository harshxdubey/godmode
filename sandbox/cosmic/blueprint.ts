// Cosmic Run — the level BLUEPRINT: the only thing an AI (Gemini) is allowed to produce.
//
// A blueprint is a short JSON document that picks pre-tested terrain SEGMENTS from a fixed library and sets a few
// bounded knobs on each. It can never contain code, URLs, asset names or file paths. The deterministic builder
// (build.ts) turns it into tiles + entities, and the validator (validate.ts) proves it is playable before anyone plays.

import { z } from "zod";

export const WORLDS = ["academy", "lost", "frozen", "inferno"] as const;
export type WorldId = (typeof WORLDS)[number];
export type CampaignWorld = Exclude<WorldId, "academy">;
export const CAMPAIGN: CampaignWorld[] = ["lost", "frozen", "inferno"];

export const SEGMENT_TYPES = [
  "flat",
  "steps_up",
  "steps_down",
  "gap",
  "gap_platforms",
  "pillars",
  "moving_gap",
  "crumble_bridge",
  "light_bridge",
  "bonus_blocks",
  "secret_climb",
  "enemy_patrol",
  "flyer_zone",
  "icicle_cave",
  "low_grav",
  "ice_run",
  "lava_river",
  "flame_jets",
  "updraft",
  "rising_lava",
  "meteor_field",
  "waterfall",
  "checkpoint",
  "rest",
  "miniboss",
  "boss",
] as const;
export type SegmentType = (typeof SEGMENT_TYPES)[number];

export const POWERUPS = ["shield", "jet", "magnet", "boots"] as const;
export type PowerupKind = (typeof POWERUPS)[number];

export const ENEMY_KINDS = ["blob", "hopper", "robot", "crawler", "iceBat", "magma", "spiker", "emberBat"] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];

export const BOSS_PATTERNS = ["slam", "shockwave", "orbs", "sweep", "meteors", "summon"] as const;
export type BossPattern = (typeof BOSS_PATTERNS)[number];

/** Which segment types each world may use. Anything else is rejected/repaired. */
export const WORLD_SEGMENTS: Record<WorldId, readonly SegmentType[]> = {
  academy: ["flat", "gap", "moving_gap", "checkpoint", "rest", "steps_up", "steps_down"],
  lost: [
    "flat", "steps_up", "steps_down", "gap", "gap_platforms", "pillars", "moving_gap", "crumble_bridge",
    "bonus_blocks", "secret_climb", "enemy_patrol", "flyer_zone", "waterfall", "checkpoint", "rest",
  ],
  frozen: [
    "flat", "steps_up", "steps_down", "gap", "gap_platforms", "pillars", "moving_gap", "light_bridge",
    "bonus_blocks", "secret_climb", "enemy_patrol", "flyer_zone", "icicle_cave", "low_grav", "ice_run",
    "checkpoint", "rest", "miniboss",
  ],
  inferno: [
    "flat", "steps_up", "steps_down", "gap", "gap_platforms", "pillars", "moving_gap", "crumble_bridge",
    "bonus_blocks", "secret_climb", "enemy_patrol", "flyer_zone", "lava_river", "flame_jets", "updraft",
    "rising_lava", "meteor_field", "checkpoint", "rest", "boss",
  ],
};

/** Mechanics every version of a world MUST contain (the world keeps its identity whatever the AI picks). */
export const WORLD_MANDATORY: Record<WorldId, readonly SegmentType[]> = {
  academy: [],
  lost: ["gap", "moving_gap", "enemy_patrol", "bonus_blocks", "secret_climb", "checkpoint"],
  frozen: ["low_grav", "ice_run", "icicle_cave", "moving_gap", "flyer_zone", "light_bridge", "secret_climb", "checkpoint", "miniboss"],
  inferno: ["rising_lava", "crumble_bridge", "flame_jets", "updraft", "enemy_patrol", "checkpoint", "boss"],
};

export const WORLD_ENEMIES: Record<WorldId, readonly EnemyKind[]> = {
  academy: ["robot"],
  lost: ["blob", "hopper"],
  frozen: ["crawler", "iceBat"],
  inferno: ["magma", "spiker", "emberBat"],
};

/** Minimum number of checkpoints per world (the builder also adds one before every boss). */
export const MIN_CHECKPOINTS: Record<WorldId, number> = { academy: 1, lost: 1, frozen: 1, inferno: 2 };

/** Budgets the validator enforces (performance + sanity). */
export const BUDGET = {
  maxSegments: 40,
  maxWidthTiles: 460,
  maxEnemies: 40,
  maxCrystals: 160,
  maxMovers: 24,
  maxHazards: 40,
};

const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const SegmentSchema = z.object({
  type: z.enum(SEGMENT_TYPES),
  /** length of the segment in tiles (meaning depends on type) */
  length: int(3, 28).optional(),
  /** gap width in tiles for gap-like segments */
  gap: int(1, 9).optional(),
  /** height change in tiles (steps / ledges) */
  height: int(-4, 4).optional(),
  enemies: int(0, 4).optional(),
  enemyKind: z.enum(ENEMY_KINDS).optional(),
  crystals: int(0, 12).optional(),
  /** hazard intensity: number of flame jets / icicles / meteors etc. */
  hazards: int(0, 4).optional(),
  /** moving platform speed tier */
  speed: int(1, 3).optional(),
  powerup: z.enum(POWERUPS).optional(),
});
export type Segment = z.infer<typeof SegmentSchema>;

export const BossSchema = z.object({
  /** attack patterns per phase, chosen from the approved list */
  phases: z.array(z.array(z.enum(BOSS_PATTERNS)).min(1).max(4)).length(3),
  /** 1 = forgiving telegraphs, 3 = faster patterns (still telegraphed) */
  aggression: int(1, 3),
});
export type BossConfig = z.infer<typeof BossSchema>;

export const BlueprintSchema = z.object({
  version: z.literal(1),
  name: z.string().min(1).max(40),
  world: z.enum(WORLDS),
  seed: int(0, 2_000_000_000),
  difficulty: int(1, 10),
  segments: z.array(SegmentSchema).min(3).max(BUDGET.maxSegments),
  boss: BossSchema.optional(),
  /** short designer note (shown in the AI evidence panel, never executed) */
  notes: z.string().max(400).optional(),
});
export type Blueprint = z.infer<typeof BlueprintSchema>;

/** Defaults per segment type, used by the builder and by repair. */
export const SEGMENT_DEFAULTS: Record<SegmentType, Required<Pick<Segment, "length">> & Partial<Segment>> = {
  flat: { length: 8 },
  steps_up: { length: 6, height: 2 },
  steps_down: { length: 6, height: -2 },
  gap: { length: 6, gap: 3 },
  gap_platforms: { length: 12, gap: 8 },
  pillars: { length: 12, gap: 8 },
  moving_gap: { length: 12, gap: 7, speed: 1 },
  crumble_bridge: { length: 12, gap: 7 },
  light_bridge: { length: 12, gap: 7 },
  bonus_blocks: { length: 10 },
  secret_climb: { length: 12 },
  enemy_patrol: { length: 12, enemies: 2 },
  flyer_zone: { length: 12, enemies: 2 },
  icicle_cave: { length: 14, hazards: 3 },
  low_grav: { length: 16, gap: 7 },
  ice_run: { length: 14 },
  lava_river: { length: 14, gap: 9 },
  flame_jets: { length: 14, hazards: 2 },
  updraft: { length: 14, gap: 8 },
  rising_lava: { length: 16, height: 4 },
  meteor_field: { length: 16, hazards: 3 },
  waterfall: { length: 10 },
  checkpoint: { length: 5 },
  rest: { length: 6 },
  miniboss: { length: 24 },
  boss: { length: 28 },
};

/** Parse untrusted JSON into a blueprint. Never throws; returns errors as strings. */
export function parseBlueprint(raw: unknown): { ok: true; blueprint: Blueprint } | { ok: false; errors: string[] } {
  const r = BlueprintSchema.safeParse(raw);
  if (r.success) return { ok: true, blueprint: r.data };
  return {
    ok: false,
    errors: r.error.issues.slice(0, 12).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
  };
}

/**
 * Coerce sloppy model output toward the schema before strict parsing: clamp numbers, drop unknown segment types and
 * unknown keys. This is the first, cheapest repair step. It never invents content beyond safe defaults.
 */
export function coerceBlueprint(raw: unknown, world: WorldId, seed: number): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const o = raw as Record<string, unknown>;
  const clampInt = (v: unknown, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : undefined;
  const allowed = new Set<string>(WORLD_SEGMENTS[world]);
  const segs = Array.isArray(o.segments) ? o.segments : [];
  const segments = segs
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object" && allowed.has(String((s as Record<string, unknown>).type)))
    .slice(0, BUDGET.maxSegments)
    .map((s) => {
      const out: Record<string, unknown> = { type: s.type };
      const put = (k: string, min: number, max: number) => {
        const v = clampInt(s[k], min, max);
        if (v !== undefined) out[k] = v;
      };
      put("length", 3, 28);
      put("gap", 1, 9);
      put("height", -4, 4);
      put("enemies", 0, 4);
      put("crystals", 0, 12);
      put("hazards", 0, 4);
      put("speed", 1, 3);
      if (typeof s.enemyKind === "string" && (WORLD_ENEMIES[world] as readonly string[]).includes(s.enemyKind)) out.enemyKind = s.enemyKind;
      if (typeof s.powerup === "string" && (POWERUPS as readonly string[]).includes(s.powerup)) out.powerup = s.powerup;
      return out;
    });
  let boss: unknown = undefined;
  if (o.boss && typeof o.boss === "object") {
    const b = o.boss as Record<string, unknown>;
    const phases = Array.isArray(b.phases) ? b.phases : [];
    const clean = [0, 1, 2].map((i) => {
      const p = Array.isArray(phases[i]) ? (phases[i] as unknown[]) : [];
      const ok = p.filter((x): x is BossPattern => typeof x === "string" && (BOSS_PATTERNS as readonly string[]).includes(x)).slice(0, 4);
      return ok.length ? ok : DEFAULT_BOSS.phases[i];
    });
    boss = { phases: clean, aggression: clampInt(b.aggression, 1, 3) ?? 2 };
  }
  return {
    version: 1,
    name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 40) : "Uncharted Sector",
    world,
    seed: clampInt(o.seed, 0, 2_000_000_000) ?? seed,
    difficulty: clampInt(o.difficulty, 1, 10) ?? 5,
    segments,
    boss,
    notes: typeof o.notes === "string" ? o.notes.slice(0, 400) : undefined,
  };
}

export const DEFAULT_BOSS: BossConfig = {
  phases: [
    ["slam", "shockwave"],
    ["orbs", "slam", "summon"],
    ["meteors", "sweep", "orbs"],
  ],
  aggression: 2,
};
