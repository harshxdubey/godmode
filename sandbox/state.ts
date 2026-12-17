// Destruction Sandbox simulation state — pure and deterministic.
// Completely separate from the Guardian engine: no shared state, no score storage.
// Statistics change ONLY through these actions:
//   IMPACT    — one discrete event landed (asteroid, one meteor, a freeze)
//   SUSTAINED — a fixed quantum of simulation time of a continuous power (laser, black hole, meltdown)
//   RESET
// Visual code never computes damage; it reports events and elapsed simulation time.

import { arcDistance, isValidTarget, type SurfaceTarget } from "./geo";
import {
  HOT_SECONDS,
  MAX_REGION_RECORDS,
  SANDBOX_POWERS,
  START_POPULATION,
  STEAM_BLAST_DAMAGE,
  THERMAL_SHOCK_DAMAGE,
  THERMAL_SHOCK_MAX,
  freezeRadius,
  intensityFactor,
  isSandboxPowerId,
  type SandboxPowerId,
} from "./registry";

export type SurfaceKind = "land" | "ocean";

export interface DamageRegion {
  id: string;
  power: SandboxPowerId;
  target: SurfaceTarget;
  surface: SurfaceKind;
  radius: number;
  /** Simulation time (seconds) when it landed / was last updated. */
  at: number;
  /** A hot region that has been frozen (counts for thermal shock only once). */
  quenched?: boolean;
}

export interface SandboxState {
  integrity: number; // 0–100 %
  population: number; // simulated people
  destroyed: boolean;
  /** Simulation time when integrity first reached 0 (the destruction sequence plays once). */
  destroyedAt: number | null;
  impacts: number;
  /** Total simulation seconds of sustained powers applied. */
  sustainedSeconds: number;
  regions: DamageRegion[];
  /** Short description of the last interaction bonus (thermal shock / steam blast), for the HUD. */
  lastBonus: string | null;
  lastError: string | null;
}

export type SandboxAction =
  | {
      type: "IMPACT";
      id: string;
      power: SandboxPowerId;
      target: SurfaceTarget;
      surface: SurfaceKind;
      at: number;
      intensity?: number;
      /** Real people killed, from the population grid (sandbox/geo/population.ts). */
      killed?: number;
      /** Conquest defences: multiplier 0–1 on the integrity damage (adaptive resistance, heat sink). */
      scale?: number;
    }
  | {
      type: "SUSTAINED";
      id: string;
      power: SandboxPowerId;
      target: SurfaceTarget;
      surface: SurfaceKind;
      at: number;
      seconds: number;
      intensity?: number;
      /** Real people killed, from the population grid (sandbox/geo/population.ts). */
      killed?: number;
      /** Conquest defences: multiplier 0–1 on the integrity damage (adaptive resistance, heat sink). */
      scale?: number;
    }
  | { type: "RESET" };

export function initialSandboxState(): SandboxState {
  return {
    integrity: 100,
    population: START_POPULATION,
    destroyed: false,
    destroyedAt: null,
    impacts: 0,
    sustainedSeconds: 0,
    regions: [],
    lastBonus: null,
    lastError: null,
  };
}

export type LaunchCheck = { ok: true } | { ok: false; error: string };

/** Validate a launch request before anything is animated. Unlimited actions — no cost. */
export function validateLaunch(power: unknown, target: unknown, ctx: { destroyed?: boolean } = {}): LaunchCheck {
  if (!isSandboxPowerId(power)) return { ok: false, error: "Unknown power." };
  if (!SANDBOX_POWERS[power].implemented) return { ok: false, error: `${SANDBOX_POWERS[power].name} is not available yet.` };
  if (ctx.destroyed) return { ok: false, error: "The planet is destroyed. Restore it first." };
  if (!isValidTarget(target)) return { ok: false, error: "Invalid target on the planet surface." };
  return { ok: true };
}

const precise = (n: number) => Math.round(n * 1e6) / 1e6;
const HOT_POWERS: SandboxPowerId[] = ["asteroid", "meteor_shower", "laser"];

function validIntensity(power: SandboxPowerId, intensity: number | undefined): number | null {
  const r = SANDBOX_POWERS[power].intensity;
  if (intensity === undefined) return r.default;
  if (!Number.isInteger(intensity) || intensity < r.min || intensity > r.max) return null;
  return intensity;
}

/**
 * Apply integrity / population loss and the destroyed transition. When the action carries `killed`
 * (real people under the strike, from the population grid) that number is used; otherwise the
 * registry's global fraction (older callers, tests).
 */
function applyLoss(state: SandboxState, integrityLoss: number, popFraction: number, at: number, killed?: number) {
  const integrity = Math.max(0, precise(state.integrity - integrityLoss));
  const destroyed = integrity <= 0;
  const lost = typeof killed === "number" && Number.isFinite(killed) && killed >= 0 ? Math.round(killed) : Math.round(state.population * popFraction);
  const population = destroyed ? 0 : Math.max(0, state.population - lost);
  const destroyedAt = state.destroyedAt ?? (destroyed ? at : null);
  return { integrity, destroyed, population, destroyedAt };
}

/** Defence multiplier: absent = 1; must be a finite number in [0, 1] (defences can only reduce damage, never heal). */
function defenceScale(scale: number | undefined): number | null {
  if (scale === undefined) return 1;
  return Number.isFinite(scale) && scale >= 0 && scale <= 1 ? scale : null;
}

export function sandboxReducer(state: SandboxState, action: SandboxAction): SandboxState {
  switch (action.type) {
    case "RESET":
      return initialSandboxState();

    case "IMPACT": {
      const check = validateLaunch(action.power, action.target);
      if (!check.ok) return { ...state, lastError: check.error };
      const def = SANDBOX_POWERS[action.power];
      if (def.delivery !== "impact") return { ...state, lastError: `${def.name} is a continuous power, not a single impact.` };
      if (action.surface !== "land" && action.surface !== "ocean") return { ...state, lastError: "Invalid surface type." };
      if (!Number.isFinite(action.at)) return { ...state, lastError: "Invalid time." };
      const intensity = validIntensity(action.power, action.intensity);
      if (intensity === null) return { ...state, lastError: "Invalid intensity." };
      const f = intensityFactor(intensity);

      let regions = state.regions;
      let bonus = 0;
      let lastBonus: string | null = null;
      const radius = action.power === "freeze" ? freezeRadius(intensity) : def.craterRadius;

      if (action.power === "freeze") {
        // Thermal shock: freezing hot (recently molten) ground cracks the crust.
        let shocked = 0;
        regions = regions.map((r) => {
          if (
            shocked < THERMAL_SHOCK_MAX &&
            !r.quenched &&
            HOT_POWERS.includes(r.power) &&
            action.at - r.at <= HOT_SECONDS &&
            action.at >= r.at &&
            arcDistance(r.target.dir, action.target.dir) <= radius
          ) {
            shocked++;
            return { ...r, quenched: true };
          }
          return r;
        });
        if (shocked > 0) {
          bonus = shocked * THERMAL_SHOCK_DAMAGE;
          lastBonus = `Thermal shock ×${shocked}`;
        }
      } else if (HOT_POWERS.includes(action.power)) {
        // Steam blast: a hot impact landing inside frozen ground.
        const inIce = regions.some((r) => r.power === "freeze" && arcDistance(r.target.dir, action.target.dir) <= r.radius);
        if (inIce) {
          bonus = STEAM_BLAST_DAMAGE;
          lastBonus = "Steam blast";
        }
      }

      if (state.destroyed) {
        // Already destroyed: the event is counted but changes nothing else (no second destruction).
        return { ...state, impacts: state.impacts + 1, lastError: null };
      }

      const k = defenceScale(action.scale);
      if (k === null) return { ...state, lastError: "Invalid damage scale." };
      const loss = applyLoss(state, (def.integrityDamage * f + bonus) * k, def.populationLoss[action.surface] * f, action.at, action.killed);
      const region: DamageRegion = { id: action.id, power: action.power, target: action.target, surface: action.surface, radius, at: action.at };
      return {
        ...state,
        ...loss,
        impacts: state.impacts + 1,
        regions: [...regions, region].slice(-MAX_REGION_RECORDS),
        lastBonus, // null unless this impact triggered an interaction
        lastError: null,
      };
    }

    case "SUSTAINED": {
      const check = validateLaunch(action.power, action.target);
      if (!check.ok) return { ...state, lastError: check.error };
      const def = SANDBOX_POWERS[action.power];
      if (def.delivery !== "sustained" || !def.duration) return { ...state, lastError: `${def.name} is not a continuous power.` };
      if (action.surface !== "land" && action.surface !== "ocean") return { ...state, lastError: "Invalid surface type." };
      if (typeof action.seconds !== "number" || !Number.isFinite(action.seconds) || action.seconds <= 0 || action.seconds > def.duration.max)
        return { ...state, lastError: "Invalid sustained duration." };
      if (!Number.isFinite(action.at)) return { ...state, lastError: "Invalid time." };
      const intensity = validIntensity(action.power, action.intensity);
      if (intensity === null) return { ...state, lastError: "Invalid intensity." };
      if (state.destroyed) return { ...state, lastError: null };

      const f = intensityFactor(intensity);
      const popFraction = 1 - Math.pow(1 - def.populationLoss[action.surface] * f, action.seconds);
      const k = defenceScale(action.scale);
      if (k === null) return { ...state, lastError: "Invalid damage scale." };
      const loss = applyLoss(state, def.integrityDamage * f * action.seconds * k, popFraction, action.at, action.killed);

      // One region record per sustained effect id (updated in place) keeps records bounded.
      const region: DamageRegion = { id: action.id, power: action.power, target: action.target, surface: action.surface, radius: def.craterRadius, at: action.at };
      const last = state.regions[state.regions.length - 1];
      const regions =
        last && last.id === action.id
          ? [...state.regions.slice(0, -1), region]
          : [...state.regions.filter((r) => r.id !== action.id), region].slice(-MAX_REGION_RECORDS);

      return {
        ...state,
        ...loss,
        sustainedSeconds: precise(state.sustainedSeconds + action.seconds),
        regions,
        lastError: null,
      };
    }

    default:
      return state;
  }
}

export function formatPopulation(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} K`;
  return String(Math.round(n));
}
