// DOOMSDAY PROTOCOL — Chapter I "The Final Incursion": the deterministic mission rules.
//
// Two worlds (A = Veyra, B = Veyra-Ω, its twin from the other reality) are pulled together through a
// dimensional rift. Pure and frame-rate independent: the app calls `stepIncursion(state, dt)` with
// simulation seconds and applies player actions through the functions below. Nothing here touches
// React, Three.js or the network, so tests and the balance harness run the exact same rules.
//
// Units: distance is between planet centres in scene units (planet radius 1, atmosphere 1.12);
// rift strength is 0–100 (reality stability = 100 − rift); energy is the Conquest energy unit.

export type WorldIndex = 0 | 1;
export type Ending = "sealed" | "sacrifice" | "collision" | "fusion" | "exhausted";
export type MissionStatus = "cinematic" | "playing" | Ending;

export const INCURSION = {
  /** Countdown until the boundary between the realities fails for good. */
  duration: 180,
  startDistance: 8,
  /** Atmospheres touch (2 × 1.12) — the worlds collide. */
  collideDistance: 2.3,
  startRift: 55,
  energy: 2300,
  /** Rift strength gained per second on its own, per live fragment, and per unit the worlds have closed. */
  riftGrowth: 0.35,
  fragmentGrowth: 0.5,
  proximityGrowth: 0.1,
  /** Closing speed (units/s) = approachBase × (0.5 + rift / 50). */
  approachBase: 0.03,
  pulse: { cost: 45, strength: 5, heatDecay: 0.2, cooldown: 1 },
  gravity: { cost: 70, push: 0.7, seconds: 1.6, cooldown: 2.5, strain: 1.5 },
  stabilize: { cost: 110, duration: 9, cooldown: 16, slowApproach: 0.25, slowGrowth: 0.2 },
  fragment: { first: 10, every: 11, max: 4, travel: 18, impactRift: 5, shatterRift: 2 },
  /** Asteroid/meteor impacts nudge the struck world away from the rift: units per point of integrity damage. */
  kineticNudge: 0.035,
} as const;

export interface Fragment {
  id: number;
  /** The world it is falling towards. */
  world: WorldIndex;
  born: number;
  arrive: number;
  /** Fixed per fragment (deterministic): where on the rift it tears loose, −1…1. */
  lane: number;
  alive: boolean;
}

export type IncursionEvent =
  | { seq: number; at: number; kind: "pulse"; drop: number }
  | { seq: number; at: number; kind: "gravity"; world: WorldIndex }
  | { seq: number; at: number; kind: "stabilize" }
  | { seq: number; at: number; kind: "fragment_spawn"; id: number; world: WorldIndex }
  | { seq: number; at: number; kind: "fragment_impact"; id: number; world: WorldIndex }
  | { seq: number; at: number; kind: "fragment_shatter"; id: number }
  | { seq: number; at: number; kind: "story"; event: StoryEventId }
  | { seq: number; at: number; kind: "end"; ending: Ending };

export interface IncursionState {
  status: MissionStatus;
  t: number;
  distance: number;
  rift: number;
  energy: number;
  spent: number;
  integrity: [number, number];
  /** Pulse fatigue: the rift adapts to rapid pulses (each pulse is divided by 1 + heat). */
  heat: number;
  pulseReadyAt: number;
  gravityReadyAt: number;
  stabilizeUntil: number;
  stabilizeReadyAt: number;
  /** Active gravity pushes: units per second until `until`. */
  pushes: { rate: number; until: number }[];
  fragments: Fragment[];
  nextFragmentAt: number;
  nextFragmentId: number;
  storyUsed: Partial<Record<StoryEventId, number>>;
  storyReadyAt: number;
  events: IncursionEvent[];
  seq: number;
  endedAt: number | null;
}

const MAX_EVENTS = 32;

export function initialIncursion(): IncursionState {
  return {
    status: "cinematic",
    t: 0,
    distance: INCURSION.startDistance,
    rift: INCURSION.startRift,
    energy: INCURSION.energy,
    spent: 0,
    integrity: [100, 100],
    heat: 0,
    pulseReadyAt: 0,
    gravityReadyAt: 0,
    stabilizeUntil: -1,
    stabilizeReadyAt: 0,
    pushes: [],
    fragments: [],
    nextFragmentAt: INCURSION.fragment.first,
    nextFragmentId: 1,
    storyUsed: {},
    storyReadyAt: 0,
    events: [],
    seq: 0,
    endedAt: null,
  };
}

export function beginMission(s: IncursionState): IncursionState {
  return s.status === "cinematic" ? { ...s, status: "playing" } : s;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const stability = (s: IncursionState) => Math.round((100 - s.rift) * 10) / 10;
export const timeLeft = (s: IncursionState) => Math.max(0, INCURSION.duration - s.t);
export const stabilizing = (s: IncursionState) => s.t < s.stabilizeUntil;
export const isOver = (s: IncursionState) => s.status !== "cinematic" && s.status !== "playing";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
function emit(s: IncursionState, e: DistributiveOmit<IncursionEvent, "seq" | "at">): IncursionState {
  const seq = s.seq + 1;
  const events = [...s.events, { ...e, seq, at: s.t } as IncursionEvent];
  return { ...s, seq, events: events.length > MAX_EVENTS ? events.slice(-MAX_EVENTS) : events };
}

function end(s: IncursionState, ending: Ending): IncursionState {
  if (isOver(s)) return s;
  return emit({ ...s, status: ending, endedAt: s.t }, { kind: "end", ending });
}

/** Closing speed right now (units/s, ≥ 0 before pushes). */
export function approachSpeed(s: IncursionState): number {
  const base = INCURSION.approachBase * (0.5 + s.rift / 50);
  return base * (stabilizing(s) ? INCURSION.stabilize.slowApproach : 1);
}

/** Rift growth per second right now (before pulses). */
export function riftGrowth(s: IncursionState): number {
  const alive = s.fragments.filter((f) => f.alive).length;
  const own = INCURSION.riftGrowth * (stabilizing(s) ? INCURSION.stabilize.slowGrowth : 1);
  return own + alive * INCURSION.fragmentGrowth + INCURSION.proximityGrowth * Math.max(0, INCURSION.startDistance - s.distance);
}

/** Deterministic lane in −1…1 for fragment n. */
function laneOf(n: number) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function spawnFragment(s: IncursionState): IncursionState {
  const id = s.nextFragmentId;
  const world: WorldIndex = id % 2 === 0 ? 1 : 0;
  const f: Fragment = { id, world, born: s.t, arrive: s.t + INCURSION.fragment.travel, lane: laneOf(id), alive: true };
  return emit({ ...s, fragments: [...s.fragments.filter((x) => x.alive), f], nextFragmentId: id + 1 }, { kind: "fragment_spawn", id, world });
}

/** Advance the mission by dt simulation seconds. */
export function stepIncursion(s0: IncursionState, dt: number): IncursionState {
  if (s0.status !== "playing" || dt <= 0) return s0;
  let s: IncursionState = { ...s0, t: s0.t + dt };
  // fragments: spawn on a fixed schedule (bounded), strike when they arrive
  const aliveCount = s.fragments.filter((f) => f.alive).length;
  if (s.t >= s.nextFragmentAt) {
    s = { ...s, nextFragmentAt: s.nextFragmentAt + INCURSION.fragment.every };
    if (aliveCount < INCURSION.fragment.max) s = spawnFragment(s);
  }
  for (const f of s.fragments) {
    if (f.alive && s.t >= f.arrive) {
      s = { ...s, fragments: s.fragments.map((x) => (x.id === f.id ? { ...x, alive: false } : x)), rift: Math.min(100, s.rift + INCURSION.fragment.impactRift) };
      s = emit(s, { kind: "fragment_impact", id: f.id, world: f.world });
    }
  }
  // rift and distance
  const push = s.pushes.reduce((n, p) => n + (s.t <= p.until ? p.rate : 0), 0);
  const distance = s.distance - approachSpeed(s) * dt + push * dt;
  const rift = clamp(s.rift + riftGrowth(s) * dt, 0, 100);
  s = {
    ...s,
    distance: Math.min(INCURSION.startDistance + 2, distance),
    rift,
    heat: Math.max(0, s.heat - INCURSION.pulse.heatDecay * dt),
    pushes: s.pushes.filter((p) => s.t <= p.until),
  };
  if (s.distance <= INCURSION.collideDistance) return end(s, "collision");
  if (s.t >= INCURSION.duration) return end(s, "fusion");
  return s;
}

// ---------------- player actions (each validated; a refused action changes nothing) ----------------

export type ActionResult = { ok: true; state: IncursionState } | { ok: false; error: string };

function pay(s: IncursionState, cost: number): IncursionState | null {
  if (s.status !== "playing") return null;
  if (s.energy + 1e-9 < cost) return null;
  return { ...s, energy: Math.max(0, s.energy - cost), spent: s.spent + cost };
}

/** Energy pulse into the rift. Weakens it; rapid pulses lose strength (the rift adapts). */
export function pulseRift(s: IncursionState): ActionResult {
  if (s.status !== "playing") return { ok: false, error: "The mission is not running." };
  if (s.t < s.pulseReadyAt) return { ok: false, error: "Pulse recharging." };
  const paid = pay(s, INCURSION.pulse.cost);
  if (!paid) return { ok: false, error: `Not enough energy — a pulse needs ${INCURSION.pulse.cost}.` };
  const drop = INCURSION.pulse.strength / (1 + s.heat);
  let n: IncursionState = { ...paid, rift: Math.max(0, paid.rift - drop), heat: paid.heat + 1, pulseReadyAt: s.t + INCURSION.pulse.cooldown };
  n = emit(n, { kind: "pulse", drop: Math.round(drop * 10) / 10 });
  return { ok: true, state: n.rift <= 0 ? end(n, "sealed") : n };
}

/** Gravity manipulation on one world: shove it away from the other. Strains the rift a little. */
export function gravityPush(s: IncursionState, world: WorldIndex): ActionResult {
  if (s.status !== "playing") return { ok: false, error: "The mission is not running." };
  if (s.t < s.gravityReadyAt) return { ok: false, error: "Gravity well recharging." };
  if (s.integrity[world] <= 0) return { ok: false, error: "That world is gone." };
  const paid = pay(s, INCURSION.gravity.cost);
  if (!paid) return { ok: false, error: `Not enough energy — gravity needs ${INCURSION.gravity.cost}.` };
  const g = INCURSION.gravity;
  const n: IncursionState = {
    ...paid,
    pushes: [...paid.pushes, { rate: g.push / g.seconds, until: s.t + g.seconds }],
    rift: Math.min(100, paid.rift + g.strain),
    gravityReadyAt: s.t + g.cooldown,
  };
  return { ok: true, state: emit(n, { kind: "gravity", world }) };
}

/** Stabilization field around the rift: slows the approach and the rift's growth for a while. */
export function deployStabilizer(s: IncursionState): ActionResult {
  if (s.status !== "playing") return { ok: false, error: "The mission is not running." };
  if (s.t < s.stabilizeReadyAt) return { ok: false, error: `Stabilizer recharging — ${Math.ceil(s.stabilizeReadyAt - s.t)} s.` };
  const paid = pay(s, INCURSION.stabilize.cost);
  if (!paid) return { ok: false, error: `Not enough energy — the field needs ${INCURSION.stabilize.cost}.` };
  const n = { ...paid, stabilizeUntil: s.t + INCURSION.stabilize.duration, stabilizeReadyAt: s.t + INCURSION.stabilize.cooldown };
  return { ok: true, state: emit(n, { kind: "stabilize" }) };
}

/** A cosmic power fired at an unstable fragment shatters it (the caller passes the power's energy cost). */
export function shatterFragment(s: IncursionState, id: number, cost: number): ActionResult {
  if (s.status !== "playing") return { ok: false, error: "The mission is not running." };
  const f = s.fragments.find((x) => x.id === id && x.alive);
  if (!f) return { ok: false, error: "That fragment is already gone." };
  if (!(cost >= 0) || !Number.isFinite(cost)) return { ok: false, error: "Invalid cost." };
  const paid = pay(s, cost);
  if (!paid) return { ok: false, error: `Not enough energy — that needs ${cost}.` };
  let n: IncursionState = {
    ...paid,
    fragments: paid.fragments.map((x) => (x.id === id ? { ...x, alive: false } : x)),
    rift: Math.max(0, paid.rift - INCURSION.fragment.shatterRift),
  };
  n = emit(n, { kind: "fragment_shatter", id });
  return { ok: true, state: n.rift <= 0 ? end(n, "sealed") : n };
}

/** A cosmic power used on a world: the app charges for it here (atomic), the planet model computes the damage. */
export function chargePower(s: IncursionState, cost: number): ActionResult {
  if (!(cost >= 0) || !Number.isFinite(cost)) return { ok: false, error: "Invalid cost." };
  const paid = pay(s, cost);
  return paid ? { ok: true, state: paid } : { ok: false, error: `Not enough energy — that needs ${Math.round(cost)}.` };
}

export function refund(s: IncursionState, amount: number): IncursionState {
  if (!(amount > 0)) return s;
  return { ...s, energy: Math.min(INCURSION.energy, s.energy + amount), spent: Math.max(0, s.spent - amount) };
}

/**
 * A world's integrity from its planet model (the only source of damage numbers). Integrity can only go down here.
 * Impacts push the struck world away (kinetic nudge). A world reduced to 0 breaks the rift's anchor: sacrifice ending.
 */
export function reportIntegrity(s: IncursionState, world: WorldIndex, value: number, kinetic = false): IncursionState {
  if (!Number.isFinite(value)) return s;
  const v = clamp(value, 0, 100);
  const lost = s.integrity[world] - v;
  if (lost <= 0) return s;
  const integrity: [number, number] = [...s.integrity];
  integrity[world] = v;
  let n: IncursionState = { ...s, integrity };
  if (kinetic && n.status === "playing") n = { ...n, distance: Math.min(INCURSION.startDistance + 2, n.distance + lost * INCURSION.kineticNudge) };
  return v <= 0 && n.status === "playing" ? end(n, "sacrifice") : n;
}

/** Out of options: cannot afford any action and nothing is helping right now (the app also checks effects in flight). */
export function isExhausted(s: IncursionState, cheapestPower: number): boolean {
  if (s.status !== "playing") return false;
  const cheapest = Math.min(INCURSION.pulse.cost, INCURSION.gravity.cost, INCURSION.stabilize.cost, cheapestPower);
  return s.energy + 1e-9 < cheapest && !stabilizing(s) && s.pushes.length === 0;
}

export function declareExhausted(s: IncursionState): IncursionState {
  return end(s, "exhausted");
}

// ---------------- story director (scripted today; the same legal list is what an AI may choose from) ----------------

export type StoryEventId = "rift_surge" | "fragment_storm" | "boundary_tremor";

export interface StoryEventDef {
  id: StoryEventId;
  /** Max uses per mission. */
  uses: number;
  /** Earliest mission time. */
  after: number;
  /** Never in the final seconds (no unwinnable last-second swings). */
  notInLast: number;
  /** Seconds before any other story event may follow. */
  spacing: number;
  label: string;
}

export const STORY_EVENTS: Record<StoryEventId, StoryEventDef> = {
  rift_surge: { id: "rift_surge", uses: 2, after: 45, notInLast: 40, spacing: 30, label: "Rift surge" },
  fragment_storm: { id: "fragment_storm", uses: 1, after: 70, notInLast: 50, spacing: 30, label: "Fragment storm" },
  boundary_tremor: { id: "boundary_tremor", uses: 2, after: 30, notInLast: 30, spacing: 30, label: "Boundary tremor" },
};

/** The bounded effect of each event. Fixed numbers: no event touches energy, the countdown, score or integrity. */
const STORY_EFFECT = { surgeRift: 6, stormFragments: 2, tremorDistance: 0.35 } as const;

export function legalStoryEvents(s: IncursionState): StoryEventId[] {
  if (s.status !== "playing" || s.t < s.storyReadyAt) return [];
  return (Object.values(STORY_EVENTS) as StoryEventDef[])
    .filter((d) => (s.storyUsed[d.id] ?? 0) < d.uses && s.t >= d.after && timeLeft(s) > d.notInLast)
    .map((d) => d.id);
}

/** Apply a story event by id. Anything not currently legal is refused (state unchanged). */
export function applyStoryEvent(s: IncursionState, id: unknown): ActionResult {
  if (typeof id !== "string" || !(id in STORY_EVENTS)) return { ok: false, error: "Unknown story event." };
  const ev = id as StoryEventId;
  if (!legalStoryEvents(s).includes(ev)) return { ok: false, error: "That event is not available now." };
  let n: IncursionState = { ...s, storyUsed: { ...s.storyUsed, [ev]: (s.storyUsed[ev] ?? 0) + 1 }, storyReadyAt: s.t + STORY_EVENTS[ev].spacing };
  if (ev === "rift_surge") n = { ...n, rift: Math.min(100, n.rift + STORY_EFFECT.surgeRift) };
  if (ev === "boundary_tremor") n = { ...n, distance: Math.max(INCURSION.collideDistance + 0.6, n.distance - STORY_EFFECT.tremorDistance) };
  if (ev === "fragment_storm") {
    for (let i = 0; i < STORY_EFFECT.stormFragments; i++) {
      if (n.fragments.filter((f) => f.alive).length >= INCURSION.fragment.max) break;
      n = spawnFragment(n);
    }
  }
  return { ok: true, state: emit(n, { kind: "story", event: ev }) };
}

/** Scripted director: a fixed, readable schedule. Clearly not AI — the HUD labels it "Scripted". */
export function scriptedStoryChoice(s: IncursionState): StoryEventId | null {
  const legal = legalStoryEvents(s);
  if (!legal.length) return null;
  if (s.t >= 50 && legal.includes("rift_surge") && !s.storyUsed.rift_surge) return "rift_surge";
  if (s.t >= 80 && legal.includes("fragment_storm")) return "fragment_storm";
  if (s.t >= 115 && legal.includes("boundary_tremor") && s.distance > 4) return "boundary_tremor";
  return null;
}

// ---------------- result ----------------

export interface MissionResult {
  ending: Ending;
  score: number;
  stars: 0 | 1 | 2 | 3;
  seconds: number;
  energyLeft: number;
  integrity: [number, number];
}

export function missionResult(s: IncursionState): MissionResult | null {
  if (!isOver(s) || s.status === "cinematic" || s.status === "playing") return null;
  const ending = s.status;
  const left = timeLeft(s);
  const base = Math.round(1000 + left * 12 + s.energy + (s.integrity[0] + s.integrity[1]) * 4);
  let stars: MissionResult["stars"] = 0;
  let score = 0;
  if (ending === "sealed") {
    score = base;
    const both = Math.min(s.integrity[0], s.integrity[1]);
    stars = both >= 85 && left >= 30 ? 3 : both >= 60 ? 2 : 1;
  } else if (ending === "sacrifice") {
    score = Math.round(base * 0.45);
    stars = 1;
  }
  return { ending, score, stars, seconds: Math.round(s.t * 10) / 10, energyLeft: Math.round(s.energy), integrity: [...s.integrity] as [number, number] };
}

export const isVictory = (e: Ending) => e === "sealed" || e === "sacrifice";
