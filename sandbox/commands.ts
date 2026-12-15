// AI-ready command layer (NOT AI itself). A future server-side agent will translate natural
// language into a list of these commands; this module validates them against the registry.
// An LLM cannot raycast, so commands target the planet by latitude/longitude.

import { targetFromLatLon, type SurfaceTarget } from "./geo";
import { SANDBOX_POWERS, isSandboxPowerId, type SandboxPowerId } from "./registry";

export interface SandboxCommand {
  power: SandboxPowerId;
  target: { lat: number; lon: number };
}

export const MAX_COMMANDS_PER_REQUEST = 6;

export type CommandCheck =
  | { ok: true; commands: { power: SandboxPowerId; target: SurfaceTarget }[] }
  | { ok: false; error: string };

/** Validate untrusted (e.g. model-generated) command JSON. Never executes anything itself. */
export function validateCommands(input: unknown): CommandCheck {
  if (!Array.isArray(input) || input.length === 0) return { ok: false, error: "Expected a non-empty list of commands." };
  if (input.length > MAX_COMMANDS_PER_REQUEST) return { ok: false, error: `At most ${MAX_COMMANDS_PER_REQUEST} commands per request.` };
  const out: { power: SandboxPowerId; target: SurfaceTarget }[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "Command must be an object." };
    const { power, target } = raw as Partial<SandboxCommand>;
    if (!isSandboxPowerId(power)) return { ok: false, error: `Unknown power: ${String(power).slice(0, 40)}` };
    if (!SANDBOX_POWERS[power].implemented) return { ok: false, error: `${SANDBOX_POWERS[power].name} is not available yet.` };
    const lat = target?.lat, lon = target?.lon;
    if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon))
      return { ok: false, error: "Target needs numeric lat and lon." };
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return { ok: false, error: "Target lat/lon out of range." };
    out.push({ power, target: targetFromLatLon(lat, lon) });
  }
  return { ok: true, commands: out };
}

/** Compact registry description for a future model prompt (built from the registry, never hand-copied). */
export function describePowersForModel() {
  return Object.values(SANDBOX_POWERS)
    .filter((p) => p.implemented)
    .map((p) => ({ id: p.id, name: p.name, targeting: "lat/lon", description: p.description }));
}
