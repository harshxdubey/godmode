// Headless playthroughs of Chapter I with the real rules (sandbox/doomsday/incursion.ts).
// Scripted test players decide once per second of mission time — roughly a person's pace.
// Simplifications (documented): planet damage uses potentialDamage() for whole powers at intensity 2;
// fragments are hit the moment a player decides to; no travel time for the powers themselves.

import { energyCost } from "../conquest";
import { potentialDamage } from "../defences";
import type { SandboxPowerId } from "../registry";
import {
  applyStoryEvent, beginMission, chargePower, deployStabilizer, gravityPush, initialIncursion, INCURSION, isExhausted,
  declareExhausted, missionResult, pulseRift, reportIntegrity, scriptedStoryChoice, shatterFragment, stabilizing,
  stepIncursion, type IncursionState, type MissionResult,
} from "./incursion";

/** Energy to hit a fragment with a power (any of the six; minimum 30 so it is a real choice). */
export function fragmentCost(power: SandboxPowerId): number {
  return Math.max(30, energyCost(power, 2));
}

export type Player = (s: IncursionState) => IncursionState;
const DT = 0.25;
const DECIDE_EVERY = 1;

export function simulateIncursion(player: Player, maxSeconds = INCURSION.duration + 5): MissionResult & { state: IncursionState } {
  let s = beginMission(initialIncursion());
  let next = 0;
  let seenImpacts = 0;
  for (let t = 0; t < maxSeconds && s.status === "playing"; t += DT) {
    s = stepIncursion(s, DT);
    // fragment impacts damage the struck world (the planet model's job in the app: an intensity-2 asteroid)
    const impacts = s.events.filter((e) => e.kind === "fragment_impact" && e.seq > seenImpacts);
    for (const e of impacts) {
      if (e.kind !== "fragment_impact") continue;
      seenImpacts = e.seq;
      s = reportIntegrity(s, e.world, s.integrity[e.world] - potentialDamage("asteroid", 2));
    }
    const story = scriptedStoryChoice(s);
    if (story) {
      const r = applyStoryEvent(s, story);
      if (r.ok) s = r.state;
    }
    if (s.status !== "playing") break;
    if (s.t >= next) {
      s = player(s);
      next = s.t + DECIDE_EVERY;
    }
    if (isExhausted(s, 8)) s = declareExhausted(s);
  }
  return { ...missionResult(s)!, state: s };
}

const tryDo = (s: IncursionState, r: { ok: true; state: IncursionState } | { ok: false }) => (r.ok ? r.state : s);
const aliveFragments = (s: IncursionState) => s.fragments.filter((f) => f.alive);

export const PLAYERS: Record<string, Player> = {
  /** Watches. */
  idle: (s) => s,
  /** Pulses the rift every time it can — the rift adapts and the energy runs dry. */
  pulseSpam: (s) => tryDo(s, pulseRift(s)),
  /** Only pushes the worlds apart. */
  gravityOnly: (s) => (s.distance < 6 ? tryDo(s, gravityPush(s, s.t % 2 < 1 ? 0 : 1)) : s),
  /** Pulse-led and patient: waits for the rift to settle between pulses, field only when the worlds near, shoots fragments. */
  patient: (s) => {
    let n = s;
    const f = aliveFragments(n)[0];
    if (f && n.t - f.born > 4) n = tryDo(n, shatterFragment(n, f.id, fragmentCost("meteor_shower")));
    if (!stabilizing(n) && n.distance < 5.5) n = tryDo(n, deployStabilizer(n));
    if (n.distance < 3.6) n = tryDo(n, gravityPush(n, 1));
    if (n.heat < 0.05) n = tryDo(n, pulseRift(n));
    return n;
  },
  /** Hasty: pulses again before the rift settles (the rift adapts) and pays full price for everything. */
  hasty: (s) => {
    let n = s;
    const f = aliveFragments(n)[0];
    if (f && n.t - f.born > 3) n = tryDo(n, shatterFragment(n, f.id, fragmentCost("asteroid")));
    if (!stabilizing(n) && n.distance < 6.8) n = tryDo(n, deployStabilizer(n));
    if (n.distance < 4.2) n = tryDo(n, gravityPush(n, 0));
    if (n.heat < 0.5) n = tryDo(n, pulseRift(n));
    return n;
  },
  /** Holds the line with gravity and the field, clears fragments, and pulses only when the rift has had time to settle. */
  guardian: (s) => {
    let n = s;
    for (const f of aliveFragments(n)) n = tryDo(n, shatterFragment(n, f.id, fragmentCost("freeze")));
    if (!stabilizing(n)) n = tryDo(n, deployStabilizer(n));
    if (n.distance < 5) n = tryDo(n, gravityPush(n, n.t % 2 < 1 ? 0 : 1));
    if (n.heat < 0.15) n = tryDo(n, pulseRift(n));
    return n;
  },
  /** Gives up one world: core meltdown and asteroids on Veyra-Ω while the field buys time. */
  sacrifice: (s) => {
    let n = s;
    if (!stabilizing(n)) n = tryDo(n, deployStabilizer(n));
    if (n.distance < 4) n = tryDo(n, gravityPush(n, 0));
    // one meltdown at a time (12 s each in the real engine), asteroids in between
    const power: SandboxPowerId = Math.floor(n.t) % 12 === 0 ? "core_meltdown" : "asteroid";
    if (power === "asteroid" && Math.floor(n.t) % 3 !== 0) return n;
    const r = chargePower(n, energyCost(power, 2));
    if (r.ok) n = reportIntegrity(r.state, 1, r.state.integrity[1] - potentialDamage(power, 2), power === "asteroid");
    return n;
  },
};
