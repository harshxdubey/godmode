// Doomsday: Reclaim — Landing Zone mission simulation. Pure TypeScript: no rendering, no browser, no Math.random.
// The 3D scene reads this state every frame; tests drive it directly with scripted inputs.
//
// For speed it MUTATES the state object it's given (it's a 60 Hz action sim, not a UI reducer). Call
// stepMission() with fixed substeps (see SUBSTEP). Everything numeric lives in TUNING so balance is in one place.

import { nextRandom } from "@/engine/rng";
import { applyCommanderChoice, scriptedCommander, type CommanderBeat, type CommanderChoiceId, type PlayerProfile } from "./commander";
import { clampToCorridor, heightAt } from "./terrain";
import type { EquipmentId } from "./territories";

export const SUBSTEP = 1 / 60;

export const TUNING = {
  player: {
    health: 100, shield: 60, energy: 100, energyRegen: 9,
    speed: 7.4, accelGround: 42, accelAir: 12, gravity: 24, jumpSpeed: 8.8, coyote: 0.1, jumpBuffer: 0.12,
    radius: 0.55, shieldDelay: 3, shieldRegen: 22,
    dodgeSpeed: 17, dodgeTime: 0.32, dodgeIframes: 0.3, dodgeCooldown: 0.85,
    respawnDelay: 2.4, respawnIframes: 2, lives: 3,
  },
  blaster: { interval: 0.13, speed: 90, life: 0.85, damage: 12, heatPerShot: 6.5, overheatLock: 1.3, cool: 40, coolDelay: 0.22 },
  nova: { cost: 45, cooldown: 7, radius: 7.5, damage: 50, knockback: 11 },
  drone: { hp: 42, speed: 6.5, orbit: 11, hover: 3.2, windup: 0.55, fireEvery: 1.4, boltSpeed: 24, damage: 9, xp: 15, radius: 0.9 },
  guardian: { hp: 210, speed: 3.0, reach: 2.6, smashRange: 3.3, windup: 0.7, recover: 0.9, damage: 22, orbEvery: 3.2, orbSpeed: 16, orbDamage: 18, xp: 40, radius: 1.25 },
  warden: { hp: 1100, speed: 2.4, windup: 0.85, recover: 1.0, volley: 3, volleySpeed: 26, volleyDamage: 11, slamRange: 8.5, slamWindup: 1.0, slamDamage: 26, xp: 200, radius: 2.2, shieldWall: 6 },
  capture: { radius: 5.5, seconds: 8, decay: 0.35 },
  conduit: { hitsToLight: 4, litSeconds: 5 },
};

export type EnemyKind = "drone" | "guardian" | "warden";
export type EnemyState = "spawn" | "move" | "windup" | "recover" | "dead";
export type WardenAttack = "volley" | "slam";

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number; y: number; z: number;
  vx: number; vz: number;
  yaw: number;
  hp: number; maxHp: number;
  state: EnemyState;
  t: number;
  cooldown: number;
  orbCooldown: number;
  orbit: number;
  attack: WardenAttack | "shot" | "smash" | "orb";
  phase: 1 | 2 | 3;
  hitFlash: number;
  deadFor: number;
}

export type BoltKind = "blaster" | "drone" | "orb" | "warden";
export interface Bolt {
  id: number;
  owner: "player" | "enemy";
  kind: BoltKind;
  x: number; y: number; z: number;
  dx: number; dy: number; dz: number;
  speed: number; life: number; damage: number; radius: number;
}

export interface Obstacle { x: number; z: number; r: number; h: number }
export interface Conduit { id: number; x: number; y: number; z: number; hits: number; lit: number }

export type ObjectiveId = "advance" | "clear_outpost" | "conduits" | "gate" | "plaza" | "warden" | "capture";
export const OBJECTIVES: { id: ObjectiveId; text: string }[] = [
  { id: "advance", text: "Advance to the outpost" },
  { id: "clear_outpost", text: "Destroy the outpost garrison" },
  { id: "conduits", text: "Overload both conduits together" },
  { id: "gate", text: "Pass the gate" },
  { id: "plaza", text: "Hold the plaza" },
  { id: "warden", text: "Destroy the Warden" },
  { id: "capture", text: "Capture the beacon" },
];

export type MissionEvent =
  | { type: "shot"; x: number; y: number; z: number }
  | { type: "enemyShot"; kind: BoltKind; x: number; y: number; z: number }
  | { type: "hit"; x: number; y: number; z: number; kind: EnemyKind | "conduit" | "ground" | "cover" }
  | { type: "kill"; kind: EnemyKind; x: number; y: number; z: number }
  | { type: "playerHit"; amount: number; shield: boolean }
  | { type: "shieldBreak" }
  | { type: "nova"; x: number; y: number; z: number }
  | { type: "dodge" }
  | { type: "jump" }
  | { type: "land" }
  | { type: "overheat" }
  | { type: "conduit"; id: number; lit: boolean }
  | { type: "barrierDown" }
  | { type: "checkpoint" }
  | { type: "telegraph"; kind: EnemyKind; attack: string; id: number }
  | { type: "slam"; x: number; y: number; z: number; radius: number }
  | { type: "wardenDrop"; x: number; y: number; z: number }
  | { type: "objective"; index: number }
  | { type: "commander"; id: CommanderChoiceId; source: "scripted" | "ai" }
  | { type: "down" }
  | { type: "respawn" }
  | { type: "won" }
  | { type: "lost" };
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
export type SeqEvent = MissionEvent & { seq: number };

export interface PlayerState {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number;
  onGround: boolean;
  sinceGround: number;
  jumpBuffer: number;
  health: number; shield: number; shieldMax: number; energy: number;
  heat: number; overheated: number; sinceShot: number; fireCooldown: number;
  dodge: number; dodgeCooldown: number; iframes: number; dodgeDx: number; dodgeDz: number;
  novaCooldown: number;
  down: number;
  /** Seconds since the player last took damage (shield regenerates after a delay). */
  sinceHit: number;
  moving: number;
  firing: boolean;
  aimX: number; aimY: number; aimZ: number;
}

export interface MissionStats {
  shots: number; hits: number; kills: number; killDistanceSum: number;
  damageTaken: number; deaths: number; dodges: number; novas: number;
  kindKills: Record<EnemyKind, number>;
}

export interface MissionState {
  t: number;
  rng: number;
  status: "playing" | "won" | "lost";
  objective: number;
  player: PlayerState;
  lives: number;
  checkpoint: { x: number; z: number; objective: number };
  enemies: Enemy[];
  bolts: Bolt[];
  conduits: Conduit[];
  barrierUp: boolean;
  capture: number;
  captureWaves: number;
  wardenId: number | null;
  wardenShield: number;
  wardenVolley: number;
  commanderSource: "scripted" | "ai";
  commanderLine: string | null;
  commanderLog: { beat: CommanderBeat; id: CommanderChoiceId; source: "scripted" | "ai" }[];
  obstacles: Obstacle[];
  equipment: EquipmentId[];
  stats: MissionStats;
  events: SeqEvent[];
  seq: number;
  nextId: number;
}

export interface MissionInput {
  /** World-space move direction (length ≤ 1). */
  mx: number; mz: number;
  /** World-space aim direction (unit vector). */
  ax: number; ay: number; az: number;
  fire: boolean;
  jump: boolean;
  dodge: boolean;
  nova: boolean;
  /** Aim-assist cone half-angle in radians (bigger on touch screens). */
  assist: number;
}
export const NO_INPUT: MissionInput = { mx: 0, mz: 0, ax: 0, ay: 0, az: -1, fire: false, jump: false, dodge: false, nova: false, assist: 0 };

// ---- level layout ----
export const SPAWN = { x: 0, z: 54 };
export const DROPSHIP = { x: 4.5, z: 58 };
export const OUTPOST_Z = 40;
export const BARRIER_Z = 10;
export const GATE_PASS_Z = 3;
export const PLAZA = { x: 0, z: -14 };
export const WARDEN_DROP = { x: 0, z: -22 };
export const BEACON = { x: 0, z: -35 };

/** Cover: rocks, crates and outpost structures (cylinder colliders). The renderer places models on these. */
export const OBSTACLES: Obstacle[] = [
  // landing basin rocks
  { x: -11, z: 50, r: 2.2, h: 3 }, { x: 13, z: 46, r: 1.8, h: 2.4 }, { x: -5, z: 44, r: 1.2, h: 1.6 },
  // outpost structures and crates
  { x: -14, z: 31, r: 3.6, h: 5 }, { x: 15, z: 29, r: 3.2, h: 6 }, { x: -4, z: 30, r: 1.1, h: 1.4 }, { x: 5, z: 27, r: 1.1, h: 1.4 },
  { x: 0, z: 22, r: 1.5, h: 1.8 }, { x: -9, z: 21, r: 1.2, h: 1.5 }, { x: 9, z: 21, r: 1.2, h: 1.5 },
  // plaza cover
  { x: -8, z: -6, r: 1.6, h: 2 }, { x: 8, z: -9, r: 1.6, h: 2 }, { x: -15, z: -16, r: 2.4, h: 3 }, { x: 16, z: -19, r: 2.4, h: 3 },
  { x: -5, z: -21, r: 1.2, h: 1.5 }, { x: 6, z: -24, r: 1.2, h: 1.5 }, { x: -13, z: -30, r: 2, h: 2.6 }, { x: 13, z: -31, r: 2, h: 2.6 },
];
export const CONDUITS: { x: number; z: number }[] = [{ x: -8.5, z: 14.5 }, { x: 8.5, z: 14.5 }];

const OUTPOST_WAVE: [EnemyKind, number, number][] = [["drone", -6, 26], ["drone", 7, 24], ["drone", 0, 18], ["guardian", 0, 24]];
const PLAZA_WAVES: Record<"drone_swarm" | "guardian_line" | "mixed_assault", [EnemyKind, number, number][]> = {
  drone_swarm: [["drone", -14, -14], ["drone", 14, -12], ["drone", -8, -22], ["drone", 8, -24], ["drone", 0, -18], ["guardian", 0, -26]],
  guardian_line: [["guardian", -9, -18], ["guardian", 9, -18], ["guardian", 0, -24], ["drone", 0, -14]],
  mixed_assault: [["drone", -12, -14], ["drone", 12, -14], ["drone", 0, -22], ["guardian", -6, -24], ["guardian", 6, -24]],
};

// ---- helpers ----
function emit(s: MissionState, e: DistributiveOmit<SeqEvent, "seq">) {
  s.seq++;
  s.events.push({ ...e, seq: s.seq } as SeqEvent);
  if (s.events.length > 64) s.events.splice(0, s.events.length - 64);
}
function rand(s: MissionState) {
  const [v, n] = nextRandom(s.rng);
  s.rng = n;
  return v;
}
const ground = (x: number, z: number) => heightAt(x, z);
const len2 = (x: number, z: number) => Math.hypot(x, z);

function profile(s: MissionState): PlayerProfile {
  const st = s.stats;
  return { shots: st.shots, hits: st.hits, avgKillDistance: st.kills ? st.killDistanceSum / st.kills : 0, dodges: st.dodges, novas: st.novas };
}

export function createMission(seed = 1, equipment: EquipmentId[] = []): MissionState {
  const shieldMax = TUNING.player.shield + (equipment.includes("reinforced_shield") ? 25 : 0);
  return {
    t: 0,
    rng: seed | 0,
    status: "playing",
    objective: 0,
    player: {
      x: SPAWN.x, y: ground(SPAWN.x, SPAWN.z), z: SPAWN.z, vx: 0, vy: 0, vz: 0, yaw: Math.PI, onGround: true, sinceGround: 0, jumpBuffer: 0,
      health: TUNING.player.health, shield: shieldMax, shieldMax, energy: TUNING.player.energy,
      heat: 0, overheated: 0, sinceShot: 9, fireCooldown: 0,
      dodge: 0, dodgeCooldown: 0, iframes: 0, dodgeDx: 0, dodgeDz: 0, novaCooldown: 0, down: 0, sinceHit: 99, moving: 0, firing: false,
      aimX: 0, aimY: 0, aimZ: -1,
    },
    lives: TUNING.player.lives,
    checkpoint: { x: SPAWN.x, z: SPAWN.z, objective: 0 },
    enemies: [],
    bolts: [],
    conduits: CONDUITS.map((c, i) => ({ id: i, x: c.x, z: c.z, y: ground(c.x, c.z) + 2.2, hits: 0, lit: 0 })),
    barrierUp: true,
    capture: 0,
    captureWaves: 0,
    wardenId: null,
    wardenShield: 0,
    wardenVolley: TUNING.warden.volley,
    commanderSource: "scripted",
    commanderLine: null,
    commanderLog: [],
    obstacles: OBSTACLES,
    equipment,
    stats: { shots: 0, hits: 0, kills: 0, killDistanceSum: 0, damageTaken: 0, deaths: 0, dodges: 0, novas: 0, kindKills: { drone: 0, guardian: 0, warden: 0 } },
    events: [],
    seq: 0,
    nextId: 1,
  };
}

function spawnEnemy(s: MissionState, kind: EnemyKind, x: number, z: number): Enemy {
  const T = TUNING[kind];
  const e: Enemy = {
    id: s.nextId++, kind, x, z, y: ground(x, z) + (kind === "drone" ? TUNING.drone.hover + 6 : kind === "warden" ? 30 : 0),
    vx: 0, vz: 0, yaw: 0, hp: T.hp, maxHp: T.hp, state: "spawn", t: kind === "warden" ? 1.6 : 0.8,
    cooldown: 1 + rand(s) * 1.2, orbCooldown: 2 + rand(s) * 2, orbit: rand(s) * Math.PI * 2, attack: "shot", phase: 1, hitFlash: 0, deadFor: 0,
  };
  s.enemies.push(e);
  return e;
}
const spawnWave = (s: MissionState, wave: [EnemyKind, number, number][]) => wave.forEach(([k, x, z]) => spawnEnemy(s, k, x, z));
export const aliveEnemies = (s: MissionState) => s.enemies.filter((e) => e.state !== "dead");

/** Records a commander decision. `proposed` may come from an AI; anything illegal falls back to the scripted pick. */
export function commanderDecide(s: MissionState, beat: CommanderBeat, proposed?: unknown): CommanderChoiceId {
  const fromAi = proposed !== undefined ? applyCommanderChoice(beat, proposed) : null;
  const choice = fromAi ?? applyCommanderChoice(beat, scriptedCommander(beat, profile(s)))!;
  const source = fromAi ? "ai" : "scripted";
  s.commanderSource = source;
  s.commanderLine = choice.line;
  s.commanderLog.push({ beat, id: choice.id, source });
  emit(s, { type: "commander", id: choice.id, source });
  return choice.id;
}

function setObjective(s: MissionState, index: number) {
  s.objective = index;
  emit(s, { type: "objective", index });
  const id = OBJECTIVES[index]?.id;
  if (id === "clear_outpost") spawnWave(s, OUTPOST_WAVE);
  if (id === "plaza") {
    const pick = commanderDecide(s, "plaza_wave") as keyof typeof PLAZA_WAVES;
    spawnWave(s, PLAZA_WAVES[pick]);
  }
  if (id === "warden") {
    const w = spawnEnemy(s, "warden", WARDEN_DROP.x, WARDEN_DROP.z);
    s.wardenId = w.id;
  }
}

function saveCheckpoint(s: MissionState, x: number, z: number) {
  s.checkpoint = { x, z, objective: s.objective };
  emit(s, { type: "checkpoint" });
}

// ---- damage ----
function damagePlayer(s: MissionState, amount: number) {
  const p = s.player;
  if (p.iframes > 0 || p.down > 0 || s.status !== "playing") return;
  let rest = amount;
  const hadShield = p.shield > 0;
  if (p.shield > 0) {
    const a = Math.min(p.shield, rest);
    p.shield -= a;
    rest -= a;
    if (p.shield <= 0) emit(s, { type: "shieldBreak" });
  }
  p.health = Math.max(0, p.health - rest);
  p.sinceHit = 0;
  s.stats.damageTaken += amount;
  emit(s, { type: "playerHit", amount, shield: hadShield && rest === 0 });
  if (p.health <= 0) {
    p.down = TUNING.player.respawnDelay;
    s.stats.deaths++;
    s.lives--;
    emit(s, { type: "down" });
    if (s.lives <= 0) {
      s.status = "lost";
      emit(s, { type: "lost" });
    }
  }
}

function damageEnemy(s: MissionState, e: Enemy, amount: number) {
  if (e.state === "dead") return;
  let dmg = amount;
  if (e.kind === "warden" && s.wardenShield > 0) dmg *= 0.35;
  e.hp -= dmg;
  e.hitFlash = 0.12;
  if (e.hp <= 0) {
    e.hp = 0;
    e.state = "dead";
    e.deadFor = 0;
    const p = s.player;
    s.stats.kills++;
    s.stats.kindKills[e.kind]++;
    s.stats.killDistanceSum += len2(e.x - p.x, e.z - p.z);
    emit(s, { type: "kill", kind: e.kind, x: e.x, y: e.y, z: e.z });
  } else if (e.kind === "warden") {
    const phase: 1 | 2 | 3 = e.hp > e.maxHp * 0.66 ? 1 : e.hp > e.maxHp * 0.33 ? 2 : 3;
    if (phase !== e.phase) {
      e.phase = phase;
      if (phase === 2) {
        const tactic = commanderDecide(s, "warden_phase2");
        if (tactic === "summon_drones") spawnWave(s, [["drone", e.x - 6, e.z + 2], ["drone", e.x + 6, e.z + 2]]);
        if (tactic === "shield_wall") s.wardenShield = TUNING.warden.shieldWall;
        if (tactic === "rapid_volley") s.wardenVolley = 5;
      }
      if (phase === 3) spawnWave(s, [["drone", e.x - 5, e.z - 3], ["drone", e.x + 5, e.z - 3]]);
    }
  }
}

function centreY(e: Enemy) {
  return e.kind === "drone" ? e.y : e.kind === "guardian" ? e.y + 1.4 : e.y + 2.8;
}

function fireBolt(s: MissionState, owner: Bolt["owner"], kind: BoltKind, x: number, y: number, z: number, dx: number, dy: number, dz: number, speed: number, damage: number, life = 3, radius = 0.25) {
  const l = Math.hypot(dx, dy, dz) || 1;
  s.bolts.push({ id: s.nextId++, owner, kind, x, y, z, dx: dx / l, dy: dy / l, dz: dz / l, speed, life, damage, radius });
  if (s.bolts.length > 160) s.bolts.splice(0, s.bolts.length - 160);
}

function aimAtPlayer(s: MissionState, x: number, y: number, z: number, spread: number): [number, number, number] {
  const p = s.player;
  const tx = p.x + p.vx * 0.25, ty = p.y + 1.1, tz = p.z + p.vz * 0.25;
  let dx = tx - x, dy = ty - y, dz = tz - z;
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l; dy /= l; dz /= l;
  dx += (rand(s) - 0.5) * spread; dy += (rand(s) - 0.5) * spread * 0.5; dz += (rand(s) - 0.5) * spread;
  return [dx, dy, dz];
}

function collideCircle(x: number, z: number, r: number, obstacles: Obstacle[]): [number, number] {
  for (const o of obstacles) {
    const dx = x - o.x, dz = z - o.z;
    const d = Math.hypot(dx, dz);
    const min = o.r + r;
    if (d < min && d > 1e-6) {
      x = o.x + (dx / d) * min;
      z = o.z + (dz / d) * min;
    }
  }
  return [x, z];
}

/** The barrier is a wall across the canyon at BARRIER_Z while it is up. */
function barrierClamp(s: MissionState, z: number, prevZ: number, r: number) {
  if (!s.barrierUp) return z;
  if (prevZ >= BARRIER_Z && z < BARRIER_Z + r) return BARRIER_Z + r;
  if (prevZ < BARRIER_Z && z > BARRIER_Z - r) return BARRIER_Z - r;
  return z;
}

// ---- player ----
function stepPlayer(s: MissionState, inp: MissionInput, dt: number) {
  const P = TUNING.player, B = TUNING.blaster, p = s.player;
  const eq = s.equipment;
  if (p.down > 0) {
    p.down -= dt;
    p.vx = p.vz = 0;
    if (p.down <= 0 && s.status === "playing") respawn(s);
    return;
  }
  p.iframes = Math.max(0, p.iframes - dt);
  p.dodgeCooldown = Math.max(0, p.dodgeCooldown - dt);
  p.novaCooldown = Math.max(0, p.novaCooldown - dt);
  p.energy = Math.min(P.energy, p.energy + P.energyRegen * dt);
  p.sinceHit += dt;
  if (p.sinceHit > P.shieldDelay) p.shield = Math.min(p.shieldMax, p.shield + P.shieldRegen * dt);

  // aim
  const al = Math.hypot(inp.ax, inp.ay, inp.az) || 1;
  p.aimX = inp.ax / al; p.aimY = inp.ay / al; p.aimZ = inp.az / al;

  // move
  let mx = inp.mx, mz = inp.mz;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  p.moving = Math.min(1, ml);
  if (inp.dodge && p.dodgeCooldown <= 0 && p.dodge <= 0) {
    let dx = mx, dz = mz;
    if (Math.hypot(dx, dz) < 0.1) { dx = -p.aimX; dz = -p.aimZ; } // no stick: hop backwards
    const l = Math.hypot(dx, dz) || 1;
    p.dodgeDx = dx / l; p.dodgeDz = dz / l;
    p.dodge = P.dodgeTime;
    p.iframes = Math.max(p.iframes, P.dodgeIframes);
    p.dodgeCooldown = P.dodgeCooldown * (eq.includes("phase_boots") ? 0.7 : 1);
    s.stats.dodges++;
    emit(s, { type: "dodge" });
  }
  if (p.dodge > 0) {
    p.dodge -= dt;
    p.vx = p.dodgeDx * P.dodgeSpeed;
    p.vz = p.dodgeDz * P.dodgeSpeed;
  } else {
    const accel = p.onGround ? P.accelGround : P.accelAir;
    const tx = mx * P.speed, tz = mz * P.speed;
    const k = Math.min(1, accel * dt / P.speed);
    p.vx += (tx - p.vx) * k;
    p.vz += (tz - p.vz) * k;
  }

  // jump (buffered + coyote time)
  p.jumpBuffer = inp.jump ? P.jumpBuffer : Math.max(0, p.jumpBuffer - dt);
  p.sinceGround = p.onGround ? 0 : p.sinceGround + dt;
  if (p.jumpBuffer > 0 && p.sinceGround <= P.coyote) {
    p.vy = P.jumpSpeed;
    p.onGround = false;
    p.sinceGround = P.coyote + 1;
    p.jumpBuffer = 0;
    emit(s, { type: "jump" });
  }
  p.vy -= P.gravity * dt;

  const prevZ = p.z;
  let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
  [nx, nz] = collideCircle(nx, nz, P.radius, s.obstacles);
  nz = barrierClamp(s, nz, prevZ, P.radius);
  [nx, nz] = clampToCorridor(nx, nz, P.radius);
  p.x = nx; p.z = nz;
  p.y += p.vy * dt;
  const g = ground(p.x, p.z);
  if (p.y <= g) {
    if (!p.onGround && p.vy < -6) emit(s, { type: "land" });
    p.y = g;
    p.vy = 0;
    p.onGround = true;
  } else if (p.y > g + 0.05) {
    p.onGround = false;
  }

  // facing: toward aim while firing, otherwise toward movement
  const faceX = inp.fire ? p.aimX : Math.abs(p.vx) + Math.abs(p.vz) > 0.5 ? p.vx : p.aimX;
  const faceZ = inp.fire ? p.aimZ : Math.abs(p.vx) + Math.abs(p.vz) > 0.5 ? p.vz : p.aimZ;
  const want = Math.atan2(faceX, faceZ);
  let d = want - p.yaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  p.yaw += d * Math.min(1, dt * 14);

  // blaster (heat instead of ammo)
  p.fireCooldown = Math.max(0, p.fireCooldown - dt);
  p.sinceShot += dt;
  if (p.overheated > 0) {
    p.overheated -= dt;
    p.heat = Math.max(0, p.heat - B.cool * dt);
  } else if (p.sinceShot > B.coolDelay) {
    p.heat = Math.max(0, p.heat - B.cool * dt);
  }
  p.firing = inp.fire && p.overheated <= 0;
  if (p.firing && p.fireCooldown <= 0) {
    p.fireCooldown = B.interval;
    p.sinceShot = 0;
    p.heat += B.heatPerShot * (eq.includes("cooling_coils") ? 0.8 : 1);
    if (p.heat >= 100) {
      p.heat = 100;
      p.overheated = B.overheatLock;
      emit(s, { type: "overheat" });
    }
    const right = { x: -Math.cos(p.yaw), z: Math.sin(p.yaw) };
    const ox = p.x + right.x * 0.35 + p.aimX * 0.6, oy = p.y + 1.35, oz = p.z + right.z * 0.35 + p.aimZ * 0.6;
    const [dx, dy, dz] = assistedAim(s, ox, oy, oz, p.aimX, p.aimY, p.aimZ, inp.assist);
    fireBolt(s, "player", "blaster", ox, oy, oz, dx, dy, dz, B.speed, B.damage, B.life, 0.3);
    s.stats.shots++;
    emit(s, { type: "shot", x: ox, y: oy, z: oz });
  }

  // Nova Pulse: radial blast, knocks back and clears enemy bolts nearby
  const N = TUNING.nova;
  if (inp.nova && p.novaCooldown <= 0 && p.energy >= N.cost) {
    p.energy -= N.cost;
    p.novaCooldown = N.cooldown * (eq.includes("nova_capacitor") ? 0.75 : 1);
    s.stats.novas++;
    emit(s, { type: "nova", x: p.x, y: p.y + 1, z: p.z });
    for (const e of s.enemies) {
      if (e.state === "dead") continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > N.radius) continue;
      damageEnemy(s, e, N.damage * (1 - (d / N.radius) * 0.5));
      if (e.kind !== "warden" && d > 0.01) { e.vx += (dx / d) * N.knockback; e.vz += (dz / d) * N.knockback; }
    }
    for (const b of s.bolts) if (b.owner === "enemy" && Math.hypot(b.x - p.x, b.z - p.z) < N.radius) b.life = 0;
  }
}

/** Bends the aim toward the closest enemy/conduit inside a small cone (aim assist). */
function assistedAim(s: MissionState, ox: number, oy: number, oz: number, ax: number, ay: number, az: number, cone: number): [number, number, number] {
  if (cone <= 0) return [ax, ay, az];
  let best = cone, out: [number, number, number] = [ax, ay, az];
  const consider = (x: number, y: number, z: number) => {
    const dx = x - ox, dy = y - oy, dz = z - oz, d = Math.hypot(dx, dy, dz);
    if (d < 1 || d > 60) return;
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * ax + dy * ay + dz * az) / d)));
    if (ang < best) { best = ang; out = [dx / d, dy / d, dz / d]; }
  };
  for (const e of s.enemies) if (e.state !== "dead" && e.state !== "spawn") consider(e.x, centreY(e), e.z);
  if (OBJECTIVES[s.objective]?.id === "conduits") for (const c of s.conduits) consider(c.x, c.y, c.z);
  return out;
}

function respawn(s: MissionState) {
  const p = s.player, P = TUNING.player;
  const { x, z } = s.checkpoint;
  Object.assign(p, {
    x, z, y: ground(x, z), vx: 0, vy: 0, vz: 0, health: P.health, shield: p.shieldMax, energy: P.energy,
    heat: 0, overheated: 0, down: 0, iframes: P.respawnIframes, dodge: 0,
  });
  // clear nearby enemy fire so a respawn is never an instant death
  s.bolts = s.bolts.filter((b) => b.owner === "player");
  emit(s, { type: "respawn" });
}

// ---- enemies ----
function stepEnemy(s: MissionState, e: Enemy, dt: number) {
  const p = s.player;
  e.hitFlash = Math.max(0, e.hitFlash - dt);
  if (e.state === "dead") { e.deadFor += dt; return; }
  const dx = p.x - e.x, dz = p.z - e.z, dist = Math.hypot(dx, dz) || 1e-3;
  const targetYaw = Math.atan2(dx, dz);
  let dy = targetYaw - e.yaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  e.yaw += dy * Math.min(1, dt * (e.kind === "warden" ? 2.5 : 6));
  const playerTargetable = p.down <= 0;

  if (e.state === "spawn") {
    e.t -= dt;
    if (e.kind === "warden") {
      const g = ground(e.x, e.z);
      e.y = g + Math.max(0, 30 * (e.t / 1.6) ** 2);
      if (e.t <= 0) {
        e.y = g;
        emit(s, { type: "wardenDrop", x: e.x, y: g, z: e.z });
        emit(s, { type: "slam", x: e.x, y: g, z: e.z, radius: 6 });
        if (dist < 6) damagePlayer(s, 15);
        e.state = "move"; e.t = 0; e.cooldown = 1.5;
      }
    } else if (e.kind === "drone") {
      e.y += (ground(e.x, e.z) + TUNING.drone.hover - e.y) * Math.min(1, dt * 3);
      if (e.t <= 0) e.state = "move";
    } else if (e.t <= 0) e.state = "move";
    return;
  }

  // knockback decays
  e.vx *= Math.exp(-4 * dt);
  e.vz *= Math.exp(-4 * dt);
  let mx = 0, mz = 0, speed = 0;

  if (e.kind === "drone") {
    const D = TUNING.drone;
    e.orbit += dt * 0.55 * (e.id % 2 ? 1 : -1);
    const gx = p.x + Math.sin(e.orbit) * D.orbit, gz = p.z + Math.cos(e.orbit) * D.orbit;
    mx = gx - e.x; mz = gz - e.z; speed = D.speed;
    const hoverY = ground(e.x, e.z) + D.hover + Math.sin(s.t * 2 + e.id) * 0.4;
    e.y += (hoverY - e.y) * Math.min(1, dt * 3);
    if (e.state === "move") {
      e.cooldown -= dt;
      if (e.cooldown <= 0 && playerTargetable && dist < 32) { e.state = "windup"; e.t = D.windup; e.attack = "shot"; emit(s, { type: "telegraph", kind: "drone", attack: "shot", id: e.id }); }
    } else if (e.state === "windup") {
      e.t -= dt; speed *= 0.3;
      if (e.t <= 0) {
        const [ax, ay, az] = aimAtPlayer(s, e.x, e.y, e.z, 0.12);
        fireBolt(s, "enemy", "drone", e.x, e.y, e.z, ax, ay, az, D.boltSpeed, D.damage);
        emit(s, { type: "enemyShot", kind: "drone", x: e.x, y: e.y, z: e.z });
        e.state = "move"; e.cooldown = D.fireEvery + rand(s) * 0.8;
      }
    }
  } else if (e.kind === "guardian") {
    const G = TUNING.guardian;
    e.orbCooldown -= dt;
    if (e.state === "move") {
      if (dist > G.reach) { mx = dx; mz = dz; speed = G.speed; }
      e.cooldown -= dt;
      if (playerTargetable && dist < G.reach + 0.4 && e.cooldown <= 0) { e.state = "windup"; e.t = G.windup; e.attack = "smash"; emit(s, { type: "telegraph", kind: "guardian", attack: "smash", id: e.id }); }
      else if (playerTargetable && dist > 8 && dist < 30 && e.orbCooldown <= 0) { e.state = "windup"; e.t = 0.6; e.attack = "orb"; emit(s, { type: "telegraph", kind: "guardian", attack: "orb", id: e.id }); }
    } else if (e.state === "windup") {
      e.t -= dt;
      if (e.t <= 0) {
        if (e.attack === "smash") {
          emit(s, { type: "slam", x: e.x + Math.sin(e.yaw) * 1.6, y: e.y, z: e.z + Math.cos(e.yaw) * 1.6, radius: 2.6 });
          if (dist < G.smashRange && p.y - ground(p.x, p.z) < 1.2) {
            damagePlayer(s, G.damage);
            p.vx += (dx / dist) * 9; p.vz += (dz / dist) * 9;
          }
          e.cooldown = 1.2;
        } else {
          const [ax, ay, az] = aimAtPlayer(s, e.x, e.y + 2, e.z, 0.08);
          fireBolt(s, "enemy", "orb", e.x, e.y + 2, e.z, ax, ay, az, G.orbSpeed, G.orbDamage, 3.5, 0.45);
          emit(s, { type: "enemyShot", kind: "orb", x: e.x, y: e.y + 2, z: e.z });
          e.orbCooldown = G.orbEvery + rand(s);
        }
        e.state = "recover"; e.t = G.recover;
      }
    } else if (e.state === "recover") {
      e.t -= dt;
      if (e.t <= 0) e.state = "move";
    }
  } else {
    const W = TUNING.warden;
    s.wardenShield = Math.max(0, s.wardenShield - dt);
    const gap = [0, 1.6, 1.2, 0.9][e.phase];
    if (e.state === "move") {
      if (dist > 13) { mx = dx; mz = dz; speed = W.speed; }
      else if (dist < 7 && e.phase === 1) { mx = -dx; mz = -dz; speed = W.speed * 0.7; }
      e.cooldown -= dt;
      if (playerTargetable && e.cooldown <= 0) {
        e.attack = e.phase >= 2 && dist < W.slamRange ? "slam" : "volley";
        e.state = "windup";
        e.t = e.attack === "slam" ? W.slamWindup : W.windup;
        emit(s, { type: "telegraph", kind: "warden", attack: e.attack, id: e.id });
      }
    } else if (e.state === "windup") {
      e.t -= dt;
      if (e.t <= 0) {
        if (e.attack === "slam") {
          emit(s, { type: "slam", x: e.x, y: e.y, z: e.z, radius: W.slamRange });
          const airborne = p.y - ground(p.x, p.z) > 0.8;
          if (dist < W.slamRange && !airborne) {
            damagePlayer(s, W.slamDamage);
            p.vx += (dx / dist) * 12; p.vz += (dz / dist) * 12;
          }
          e.t = W.recover * 1.4;
        } else {
          const n = e.phase === 3 ? Math.max(5, s.wardenVolley) : s.wardenVolley;
          const ox = e.x + Math.sin(e.yaw) * 1.2, oy = e.y + 3.4, oz = e.z + Math.cos(e.yaw) * 1.2;
          const [ax, ay, az] = aimAtPlayer(s, ox, oy, oz, 0.03);
          const base = Math.atan2(ax, az);
          for (let i = 0; i < n; i++) {
            const a = base + (i - (n - 1) / 2) * 0.14;
            fireBolt(s, "enemy", "warden", ox, oy, oz, Math.sin(a), ay, Math.cos(a), W.volleySpeed, W.volleyDamage);
          }
          emit(s, { type: "enemyShot", kind: "warden", x: ox, y: oy, z: oz });
          e.t = W.recover;
        }
        e.state = "recover";
      }
    } else if (e.state === "recover") {
      e.t -= dt;
      if (e.t <= 0) { e.state = "move"; e.cooldown = gap; }
    }
  }

  // move with separation from other enemies, obstacles and corridor walls
  const ml = Math.hypot(mx, mz);
  if (ml > 0.01 && e.state !== "windup") { e.x += (mx / ml) * speed * dt; e.z += (mz / ml) * speed * dt; }
  e.x += e.vx * dt; e.z += e.vz * dt;
  for (const o of s.enemies) {
    if (o === e || o.state === "dead" || (o.kind === "drone") !== (e.kind === "drone")) continue;
    const ox = e.x - o.x, oz = e.z - o.z, d = Math.hypot(ox, oz), min = TUNING[e.kind].radius + TUNING[o.kind].radius;
    if (d < min && d > 1e-4) { e.x += (ox / d) * (min - d) * 0.5; e.z += (oz / d) * (min - d) * 0.5; }
  }
  const r = TUNING[e.kind].radius;
  if (e.kind !== "drone") {
    [e.x, e.z] = collideCircle(e.x, e.z, r, s.obstacles);
    e.y = ground(e.x, e.z);
  }
  const prevZ = e.z;
  [e.x, e.z] = clampToCorridor(e.x, e.z, r);
  if (e.kind !== "drone") e.z = barrierClamp(s, e.z, prevZ, r);
}

// ---- bolts ----
function stepBolts(s: MissionState, dt: number) {
  const p = s.player;
  for (const b of s.bolts) {
    if (b.life <= 0) continue;
    const steps = Math.max(1, Math.ceil((b.speed * dt) / 0.6)); // swept in short segments: no tunnelling
    const sdt = dt / steps;
    for (let k = 0; k < steps && b.life > 0; k++) {
      b.x += b.dx * b.speed * sdt; b.y += b.dy * b.speed * sdt; b.z += b.dz * b.speed * sdt;
      b.life -= sdt;
      if (b.y <= ground(b.x, b.z)) { b.life = 0; emit(s, { type: "hit", x: b.x, y: b.y, z: b.z, kind: "ground" }); break; }
      let blocked = false;
      for (const o of s.obstacles) {
        if (Math.hypot(b.x - o.x, b.z - o.z) < o.r * 0.85 && b.y < ground(o.x, o.z) + o.h) { blocked = true; break; }
      }
      if (blocked) { b.life = 0; emit(s, { type: "hit", x: b.x, y: b.y, z: b.z, kind: "cover" }); break; }
      if (s.barrierUp && Math.abs(b.z - BARRIER_Z) < 0.4) { b.life = 0; emit(s, { type: "hit", x: b.x, y: b.y, z: b.z, kind: "cover" }); break; }
      if (b.owner === "player") {
        for (const e of s.enemies) {
          if (e.state === "dead" || e.state === "spawn") continue;
          const R = TUNING[e.kind].radius + b.radius;
          if (Math.hypot(b.x - e.x, b.y - centreY(e), b.z - e.z) < R) {
            b.life = 0;
            s.stats.hits++;
            damageEnemy(s, e, b.damage);
            emit(s, { type: "hit", x: b.x, y: b.y, z: b.z, kind: e.kind });
            break;
          }
        }
        if (b.life > 0 && OBJECTIVES[s.objective]?.id === "conduits") {
          for (const c of s.conduits) {
            if (Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z) < 0.9 + b.radius) {
              b.life = 0;
              s.stats.hits++;
              if (c.lit <= 0) {
                c.hits++;
                if (c.hits >= TUNING.conduit.hitsToLight) { c.lit = TUNING.conduit.litSeconds; c.hits = 0; emit(s, { type: "conduit", id: c.id, lit: true }); }
              }
              emit(s, { type: "hit", x: b.x, y: b.y, z: b.z, kind: "conduit" });
              break;
            }
          }
        }
      } else if (p.down <= 0) {
        if (Math.hypot(b.x - p.x, b.y - (p.y + 1), b.z - p.z) < 0.7 + b.radius) {
          b.life = 0;
          damagePlayer(s, b.damage);
        }
      }
    }
  }
  s.bolts = s.bolts.filter((b) => b.life > 0);
}

// ---- objectives ----
function stepObjectives(s: MissionState, dt: number) {
  const p = s.player;
  const id = OBJECTIVES[s.objective]?.id;
  const next = () => setObjective(s, s.objective + 1);
  if (id === "advance" && p.z < OUTPOST_Z) next();
  else if (id === "clear_outpost" && aliveEnemies(s).length === 0) {
    saveCheckpoint(s, 0, 24);
    next();
  } else if (id === "conduits") {
    for (const c of s.conduits) if (c.lit > 0) { c.lit -= dt; if (c.lit <= 0) { c.lit = 0; emit(s, { type: "conduit", id: c.id, lit: false }); } }
    if (s.conduits.every((c) => c.lit > 0)) {
      s.barrierUp = false;
      emit(s, { type: "barrierDown" });
      next();
    }
  } else if (id === "gate" && p.z < GATE_PASS_Z) {
    saveCheckpoint(s, 0, 1);
    next();
  } else if (id === "plaza" && aliveEnemies(s).length === 0) {
    saveCheckpoint(s, 0, -8);
    next();
  } else if (id === "warden") {
    const w = s.enemies.find((e) => e.id === s.wardenId);
    if (w && w.state === "dead" && aliveEnemies(s).length === 0) {
      saveCheckpoint(s, 0, -26);
      next();
    }
  } else if (id === "capture") {
    const inZone = p.down <= 0 && Math.hypot(p.x - BEACON.x, p.z - BEACON.z) < TUNING.capture.radius;
    const C = TUNING.capture;
    s.capture = Math.max(0, Math.min(1, s.capture + (inZone ? dt / C.seconds : -dt * C.decay / C.seconds)));
    if (s.captureWaves === 0 && s.capture > 0.05) {
      s.captureWaves = 1;
      const pick = commanderDecide(s, "capture");
      spawnWave(s, pick === "flank_drones" ? [["drone", -16, -33], ["drone", 16, -33], ["drone", 0, -22]] : [["guardian", 0, -20], ["drone", -10, -28]]);
    }
    if (s.capture >= 1) {
      s.status = "won";
      emit(s, { type: "won" });
    }
  }
}

/** Advances the mission by dt seconds using fixed substeps. Returns the state (mutated). */
export function stepMission(s: MissionState, input: MissionInput, dt: number): MissionState {
  if (s.status !== "playing") return s;
  let left = Math.min(dt, 0.35); // the stage caps real frames at 0.1 s; larger values only come from the dev time-warp
  let first = true;
  while (left > 1e-6) {
    const h = Math.min(SUBSTEP, left);
    left -= h;
    // edge-triggered buttons fire on the first substep only
    const inp = first ? input : { ...input, jump: false, dodge: false, nova: false };
    first = false;
    s.t += h;
    stepPlayer(s, inp, h);
    for (const e of s.enemies) stepEnemy(s, e, h);
    stepBolts(s, h);
    stepObjectives(s, h);
    s.enemies = s.enemies.filter((e) => e.state !== "dead" || e.deadFor < 4);
    if (s.status !== "playing") break;
  }
  return s;
}

/** Results once the mission ends. Stars: liberate (1), no deaths (+1), under 7 minutes (+1). */
export function missionResult(s: MissionState, territoryXp: number) {
  const st = s.stats;
  const won = s.status === "won";
  const accuracy = st.shots ? st.hits / st.shots : 0;
  const stars = won ? 1 + (st.deaths === 0 ? 1 : 0) + (s.t < 420 ? 1 : 0) : 0;
  const killXp = st.kindKills.drone * TUNING.drone.xp + st.kindKills.guardian * TUNING.guardian.xp + st.kindKills.warden * TUNING.warden.xp;
  const xp = Math.round(killXp + (won ? territoryXp + Math.round(accuracy * 100) : 0));
  return { won, stars, time: s.t, xp, accuracy, kills: st.kills, deaths: st.deaths };
}
