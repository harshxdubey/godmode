// AI-ready command layer (NOT AI itself). A future server-side agent will translate natural
// language into a list of these commands; this module validates them against the action registry.
// Commands are plain data — never code — and every field is checked before anything runs.
// An LLM cannot raycast, so commands target the planet by latitude/longitude.

import { validateAction, type PowerAction } from "./actions";
import { targetFromLatLon } from "./geo";
import { INTENSITY_FACTOR, SANDBOX_POWERS, type SandboxPowerId } from "./registry";

export interface SandboxCommand {
  power: SandboxPowerId;
  target: { lat: number; lon: number };
  /** Optional, 1–3 (registry default when omitted). */
  intensity?: number;
  /** Seconds; required for the laser, optional for other sustained powers, forbidden for impacts. */
  duration?: number;
}

export const MAX_COMMANDS_PER_REQUEST = 6;

export type CommandCheck = { ok: true; commands: PowerAction[] } | { ok: false; error: string };

/** Validate untrusted (e.g. model-generated) command JSON. Never executes anything itself. */
export function validateCommands(input: unknown, ctx: { destroyed?: boolean } = {}): CommandCheck {
  if (!Array.isArray(input) || input.length === 0) return { ok: false, error: "Expected a non-empty list of commands." };
  if (input.length > MAX_COMMANDS_PER_REQUEST) return { ok: false, error: `At most ${MAX_COMMANDS_PER_REQUEST} commands per request.` };
  const out: PowerAction[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Command must be an object." };
    const { power, target, intensity, duration } = raw as Partial<SandboxCommand>;
    const lat = target?.lat, lon = target?.lon;
    if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon))
      return { ok: false, error: "Target needs numeric lat and lon." };
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return { ok: false, error: "Target lat/lon out of range." };
    // A held laser has no natural end for a model: it must say how long to fire.
    if (power === "laser" && duration === undefined) return { ok: false, error: "Laser commands need a duration in seconds." };
    const check = validateAction({ power, target: targetFromLatLon(lat, lon), intensity, duration }, ctx);
    if (!check.ok) return check;
    out.push(check.action);
  }
  return { ok: true, commands: out };
}

/** Registry description for a future model prompt (built from the registry, never hand-copied). */
export function describePowersForModel() {
  return Object.values(SANDBOX_POWERS)
    .filter((p) => p.implemented)
    .map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      targeting: "lat/lon on the planet surface",
      intensity: { ...p.intensity, damageMultiplier: INTENSITY_FACTOR },
      durationSeconds: p.duration,
      damage:
        p.delivery === "impact"
          ? { per: "event", integrityPercent: p.integrityDamage, populationFraction: p.populationLoss }
          : { per: "second", integrityPercent: p.integrityDamage, populationFraction: p.populationLoss },
    }));
}
