// Destruction Sandbox simulation state — pure and deterministic.
// Completely separate from the Guardian engine: no shared state, no score storage.
// Statistics change ONLY when an impact actually lands (event-driven, never per frame).

import { isValidTarget, type SurfaceTarget } from "./geo";
import { MAX_REGION_RECORDS, SANDBOX_POWERS, START_POPULATION, isSandboxPowerId, type SandboxPowerId } from "./registry";

export type SurfaceKind = "land" | "ocean";

export interface DamageRegion {
  id: string;
  power: SandboxPowerId;
  target: SurfaceTarget;
  surface: SurfaceKind;
  radius: number;
  /** Simulation time (seconds) when it landed. */
  at: number;
}

export interface SandboxState {
  integrity: number; // 0–100 %
  population: number; // simulated people
  destroyed: boolean;
  impacts: number;
  regions: DamageRegion[];
  lastError: string | null;
}

export type SandboxAction =
  | { type: "IMPACT"; id: string; power: SandboxPowerId; target: SurfaceTarget; surface: SurfaceKind; at: number }
  | { type: "RESET" };

export function initialSandboxState(): SandboxState {
  return { integrity: 100, population: START_POPULATION, destroyed: false, impacts: 0, regions: [], lastError: null };
}

export type LaunchCheck = { ok: true } | { ok: false; error: string };

/** Validate a launch request before anything is animated. Unlimited actions — no cost. */
export function validateLaunch(power: unknown, target: unknown): LaunchCheck {
  if (!isSandboxPowerId(power)) return { ok: false, error: "Unknown power." };
  if (!SANDBOX_POWERS[power].implemented) return { ok: false, error: `${SANDBOX_POWERS[power].name} arrives in Phase ${SANDBOX_POWERS[power].phase}.` };
  if (!isValidTarget(target)) return { ok: false, error: "Invalid target on the planet surface." };
  return { ok: true };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function sandboxReducer(state: SandboxState, action: SandboxAction): SandboxState {
  switch (action.type) {
    case "RESET":
      return initialSandboxState();

    case "IMPACT": {
      const check = validateLaunch(action.power, action.target);
      if (!check.ok) return { ...state, lastError: check.error };
      if (action.surface !== "land" && action.surface !== "ocean") return { ...state, lastError: "Invalid surface type." };

      const def = SANDBOX_POWERS[action.power];
      const integrity = Math.max(0, round1(state.integrity - def.integrityDamage));
      const destroyed = integrity <= 0;
      const lossFrac = def.populationLoss[action.surface];
      const population = destroyed ? 0 : Math.max(0, state.population - Math.round(state.population * lossFrac));
      const region: DamageRegion = {
        id: action.id,
        power: action.power,
        target: action.target,
        surface: action.surface,
        radius: def.craterRadius,
        at: action.at,
      };
      const regions = [...state.regions, region].slice(-MAX_REGION_RECORDS);
      return { integrity, population, destroyed, impacts: state.impacts + 1, regions, lastError: null };
    }

    default:
      return state;
  }
}

export function formatPopulation(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} K`;
  return String(n);
}
