import { describe, expect, it } from "vitest";
import { applyCommanderChoice, legalCommanderChoices, scriptedCommander } from "@/sandbox/reclaim/commander";
import {
  BARRIER_Z, BEACON, NO_INPUT, OBJECTIVES, TUNING, aliveEnemies, commanderDecide, createMission, missionResult, stepMission,
  type MissionInput, type MissionState,
} from "@/sandbox/reclaim/mission";
import { clampToCorridor, corridorHalfWidth, heightAt } from "@/sandbox/reclaim/terrain";
import {
  EMPTY_PROGRESS, TERRITORIES, applyOutcome, isUnlocked, parseProgress, rankOf, territoryStatus, unlockedEquipment,
} from "@/sandbox/reclaim/territories";

const DT = 1 / 30;
const run = (s: MissionState, input: Partial<MissionInput>, seconds: number) => {
  for (let t = 0; t < seconds; t += DT) stepMission(s, { ...NO_INPUT, ...input }, DT);
  return s;
};
const objectiveId = (s: MissionState) => OBJECTIVES[s.objective]?.id;

/** A competent scripted player: walks the route, shoots the nearest threat, dodges telegraphs, uses Nova. */
function botInput(s: MissionState, frame: number, opts: { aggressive?: boolean; aimError?: number } = {}): MissionInput {
  const p = s.player;
  const live = aliveEnemies(s).filter((e) => e.state !== "spawn");
  let target: { x: number; y: number; z: number } | null = null;
  let best = Infinity;
  for (const e of live) {
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d < best) { best = d; target = { x: e.x, y: e.kind === "drone" ? e.y : e.kind === "guardian" ? e.y + 1.4 : e.y + 2.8, z: e.z }; }
  }
  const id = objectiveId(s);
  if (id === "conduits") {
    const c = s.conduits.find((c) => c.lit <= 0);
    if (c) target = { x: c.x, y: c.y, z: c.z };
  }
  // where to walk
  let gx = p.x, gz = p.z;
  if (id === "advance") gz = 30;
  else if (id === "clear_outpost" || id === "plaza" || id === "warden") {
    if (target && best > 12) { gx = target.x; gz = target.z; }
    else if (target && best < 6) { gx = p.x - (target.x - p.x); gz = p.z - (target.z - p.z); } // back off
  } else if (id === "conduits") { gx = 0; gz = 19; }
  else if (id === "gate") { gx = 0; gz = -4; }
  else if (id === "capture") { gx = BEACON.x; gz = BEACON.z; }
  let mx = gx - p.x, mz = gz - p.z;
  const ml = Math.hypot(mx, mz);
  if (ml > 0.5) { mx /= ml; mz /= ml; } else { mx = mz = 0; }
  // strafe a little while fighting
  if (target && id !== "capture") { const side = Math.sin(frame / 40); mx += -mz * side * 0.5; mz += mx * side * 0.5; }
  let ax = 0, ay = 0, az = -1;
  if (target) {
    ax = target.x - p.x; ay = target.y - (p.y + 1.35); az = target.z - p.z;
    const l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l;
    // human-ish aim: a wobbling error so accuracy lands near a real player's
    const err = opts.aimError ?? 0.05;
    ax += Math.sin(frame * 0.37) * err; ay += Math.cos(frame * 0.23) * err * 0.6; az += Math.cos(frame * 0.31) * err;
  }
  const threatened = s.events.slice(-4).some((e) => e.type === "telegraph" && e.attack !== "shot");
  const crowd = live.filter((e) => e.kind !== "warden" && Math.hypot(e.x - p.x, e.z - p.z) < 6).length;
  return {
    mx, mz, ax, ay, az,
    fire: !!target && p.heat < 92,
    jump: threatened && frame % 2 === 0,
    dodge: threatened && frame % 3 === 0,
    nova: opts.aggressive !== false && crowd >= 2,
    assist: 0.06,
  };
}

function playBot(seed: number, seconds = 900, aimError = 0.05) {
  const s = createMission(seed);
  let frame = 0;
  for (let t = 0; t < seconds && s.status === "playing"; t += DT) stepMission(s, botInput(s, frame++, { aimError }), DT);
  return s;
}

describe("Reclaim: territories and progression", () => {
  it("starts with only the Landing Zone open (amber) and the rest occupied (red)", () => {
    expect(territoryStatus(EMPTY_PROGRESS, "landing_zone")).toBe("contested");
    for (const t of TERRITORIES.filter((t) => t.id !== "landing_zone")) expect(territoryStatus(EMPTY_PROGRESS, t.id)).toBe("occupied");
    expect(TERRITORIES).toHaveLength(6);
    expect(TERRITORIES.filter((t) => t.playable).map((t) => t.id)).toEqual(["landing_zone"]);
  });
  it("liberating the Landing Zone turns it green and unlocks its neighbours", () => {
    const r = applyOutcome(EMPTY_PROGRESS, "landing_zone", { won: true, stars: 2, time: 300, xp: 520 });
    expect(territoryStatus(r.progress, "landing_zone")).toBe("liberated");
    expect(r.unlocked.sort()).toEqual(["energy_nexus", "fallen_city"]);
    expect(isUnlocked(r.progress, "emperors_citadel")).toBe(false);
    expect(r.progress.xp).toBe(520);
    expect(r.newBest).toBe(true);
  });
  it("a later loss never removes liberation or best stars", () => {
    const a = applyOutcome(EMPTY_PROGRESS, "landing_zone", { won: true, stars: 3, time: 300, xp: 500 }).progress;
    const b = applyOutcome(a, "landing_zone", { won: false, stars: 0, time: 50, xp: 30 }).progress;
    expect(b.territories.landing_zone).toMatchObject({ liberated: true, bestStars: 3, bestTime: 300, attempts: 2 });
  });
  it("sanitises corrupt storage and unlocks equipment by XP", () => {
    expect(parseProgress("nope")).toEqual(EMPTY_PROGRESS);
    expect(parseProgress({ xp: -4, territories: { landing_zone: { liberated: "yes", bestStars: 9 } } }).territories.landing_zone).toMatchObject({ liberated: false, bestStars: 3 });
    expect(unlockedEquipment(0)).toEqual([]);
    expect(unlockedEquipment(450)).toEqual([]);
    expect(unlockedEquipment(1500)).toEqual(["cooling_coils", "reinforced_shield"]);
    expect(rankOf(0)).toBe(1);
    expect(rankOf(600)).toBeGreaterThan(rankOf(100));
  });
});

describe("Reclaim: terrain and movement", () => {
  it("the player stands on the terrain and can't leave the canyon", () => {
    const s = createMission(1);
    expect(s.player.y).toBeCloseTo(heightAt(s.player.x, s.player.z), 5);
    run(s, { mx: 1, mz: 0 }, 6);
    expect(Math.abs(s.player.x)).toBeLessThan(corridorHalfWidth(s.player.z));
    expect(s.player.y).toBeCloseTo(heightAt(s.player.x, s.player.z), 1);
    expect(clampToCorridor(500, 0)[0]).toBeLessThan(corridorHalfWidth(0));
  });
  it("jumping reaches about v²/2g and lands again", () => {
    const s = createMission(1);
    const g0 = s.player.y;
    let peak = 0;
    stepMission(s, { ...NO_INPUT, jump: true }, DT);
    for (let i = 0; i < 60; i++) { stepMission(s, NO_INPUT, DT); peak = Math.max(peak, s.player.y - g0); }
    const expected = TUNING.player.jumpSpeed ** 2 / (2 * TUNING.player.gravity);
    expect(peak).toBeGreaterThan(expected * 0.85);
    expect(peak).toBeLessThan(expected * 1.15);
    expect(s.player.onGround).toBe(true);
  });
  it("cover blocks walking through it", () => {
    const s = createMission(1);
    s.player.x = -11; s.player.z = 56; // rock at (-11, 50) r 2.2
    run(s, { mx: 0, mz: -1 }, 2);
    expect(Math.hypot(s.player.x + 11, s.player.z - 50)).toBeGreaterThanOrEqual(2.2 + TUNING.player.radius - 0.05);
  });
  it("the energy barrier stops the player until both conduits are overloaded", () => {
    const s = createMission(1);
    s.objective = OBJECTIVES.findIndex((o) => o.id === "conduits");
    s.player.x = 0; s.player.z = 14;
    run(s, { mx: 0, mz: -1 }, 3);
    expect(s.player.z).toBeGreaterThanOrEqual(BARRIER_Z);
  });
  it("dodge i-frames block damage", () => {
    const s = createMission(1);
    stepMission(s, { ...NO_INPUT, dodge: true, mx: 1 }, DT);
    const before = s.player.health + s.player.shield;
    s.bolts.push({ id: 999, owner: "enemy", kind: "drone", x: s.player.x, y: s.player.y + 1, z: s.player.z - 1, dx: 0, dy: 0, dz: 1, speed: 20, life: 1, damage: 20, radius: 0.25 });
    stepMission(s, NO_INPUT, 0.1);
    expect(s.player.health + s.player.shield).toBe(before);
  });
});

describe("Reclaim: combat", () => {
  it("damage hits the shield before health, and the shield regenerates after a delay", () => {
    const s = createMission(1);
    s.bolts.push({ id: 999, owner: "enemy", kind: "orb", x: s.player.x, y: s.player.y + 1, z: s.player.z - 1, dx: 0, dy: 0, dz: 1, speed: 20, life: 1, damage: 20, radius: 0.4 });
    stepMission(s, NO_INPUT, 0.1);
    expect(s.player.shield).toBe(TUNING.player.shield - 20);
    expect(s.player.health).toBe(100);
    run(s, {}, 2);
    expect(s.player.shield).toBe(TUNING.player.shield - 20);
    run(s, {}, 4);
    expect(s.player.shield).toBe(TUNING.player.shield);
  });
  it("a fast bolt hits a target without tunnelling", () => {
    const s = createMission(1);
    s.objective = 1;
    s.enemies = [];
    const e = { id: 50, kind: "drone" as const, x: 0, y: s.player.y + 1.35, z: s.player.z - 12, vx: 0, vz: 0, yaw: 0, hp: 30, maxHp: 30, state: "move" as const, t: 0, cooldown: 99, orbCooldown: 99, orbit: 0, attack: "shot" as const, phase: 1 as const, hitFlash: 0, deadFor: 0 };
    s.enemies.push(e);
    run(s, { fire: true, ax: 0, ay: 0, az: -1 }, 0.5);
    expect(s.stats.hits).toBeGreaterThan(0);
  });
  it("the blaster overheats and locks out", () => {
    const s = createMission(1);
    run(s, { fire: true, az: -1 }, 3);
    expect(s.events.some((e) => e.type === "overheat")).toBe(true);
  });
  it("Nova costs energy, has a cooldown and clears enemy bolts", () => {
    const s = createMission(1);
    s.bolts.push({ id: 999, owner: "enemy", kind: "drone", x: s.player.x + 3, y: s.player.y + 1, z: s.player.z, dx: 1, dy: 0, dz: 0, speed: 1, life: 5, damage: 5, radius: 0.25 });
    stepMission(s, { ...NO_INPUT, nova: true }, DT);
    expect(s.player.energy).toBeLessThan(TUNING.player.energy - TUNING.nova.cost + 1);
    expect(s.bolts.filter((b) => b.owner === "enemy")).toHaveLength(0);
    const e1 = s.player.energy;
    stepMission(s, { ...NO_INPUT, nova: true }, DT);
    expect(s.player.energy).toBeGreaterThan(e1 - 1); // still cooling down
  });
  it("the Warden changes phase as it takes damage and the commander picks a legal tactic", () => {
    const s = createMission(3);
    s.objective = OBJECTIVES.findIndex((o) => o.id === "plaza");
    s.enemies = [];
    stepMission(s, NO_INPUT, DT); // plaza cleared → warden objective
    const w = s.enemies.find((e) => e.kind === "warden")!;
    expect(w).toBeTruthy();
    run(s, {}, 2);
    w.hp = w.maxHp * 0.6;
    w.phase = 1;
    s.bolts.push({ id: 998, owner: "player", kind: "blaster", x: w.x, y: w.y + 2.8, z: w.z + 3, dx: 0, dy: 0, dz: -1, speed: 40, life: 1, damage: 1, radius: 0.3 });
    stepMission(s, NO_INPUT, 0.2);
    expect(w.phase).toBe(2);
    const last = s.commanderLog.at(-1)!;
    expect(last.beat).toBe("warden_phase2");
    expect(legalCommanderChoices("warden_phase2")).toContain(last.id);
  });
});

describe("Reclaim: Alien Commander validation", () => {
  it("refuses unknown or out-of-beat ids and falls back to the scripted pick", () => {
    expect(applyCommanderChoice("plaza_wave", "nuke_player")).toBeNull();
    expect(applyCommanderChoice("plaza_wave", "shield_wall")).toBeNull();
    expect(applyCommanderChoice("plaza_wave", 42)).toBeNull();
    expect(applyCommanderChoice("plaza_wave", "drone_swarm")?.id).toBe("drone_swarm");
    const s = createMission(1);
    const id = commanderDecide(s, "plaza_wave", "delete_everything");
    expect(s.commanderSource).toBe("scripted");
    expect(legalCommanderChoices("plaza_wave")).toContain(id);
    commanderDecide(s, "plaza_wave", "guardian_line");
    expect(s.commanderSource).toBe("ai");
  });
  it("the scripted commander adapts to the player's style", () => {
    expect(scriptedCommander("plaza_wave", { shots: 10, hits: 5, avgKillDistance: 22, dodges: 0, novas: 0 })).toBe("drone_swarm");
    expect(scriptedCommander("plaza_wave", { shots: 10, hits: 5, avgKillDistance: 5, dodges: 0, novas: 0 })).toBe("guardian_line");
    expect(scriptedCommander("warden_phase2", { shots: 10, hits: 8, avgKillDistance: 10, dodges: 0, novas: 0 })).toBe("shield_wall");
  });
});

describe("Reclaim: whole mission", () => {
  it("a competent bot liberates the Landing Zone through every objective", () => {
    const s = playBot(7);
    expect(s.status).toBe("won");
    const seen = s.events.length; // events are bounded; check the log of decisions instead
    expect(seen).toBeGreaterThan(0);
    expect(s.commanderLog.map((c) => c.beat)).toEqual(expect.arrayContaining(["plaza_wave", "warden_phase2", "capture"]));
    expect(s.stats.kindKills.warden).toBe(1);
    const r = missionResult(s, 400);
    expect(r.won).toBe(true);
    expect(r.stars).toBeGreaterThanOrEqual(1);
    expect(r.xp).toBeGreaterThan(400);
  });
  it("the bot wins across several seeds", () => {
    const wins = [1, 2, 3, 4, 5].map((seed) => playBot(seed).status === "won").filter(Boolean).length;
    expect(wins).toBeGreaterThanOrEqual(4);
  });
  it("a player who stands still in the fight loses all lives", () => {
    const s = createMission(1);
    s.player.z = 34; // walk into the outpost and do nothing
    run(s, {}, 400);
    expect(s.status).toBe("lost");
    expect(s.lives).toBe(0);
    expect(missionResult(s, 400)).toMatchObject({ won: false, stars: 0 });
  });
  it("dying respawns at the last checkpoint with full health", () => {
    const s = createMission(1);
    s.checkpoint = { x: 0, z: 24, objective: 1 };
    s.player.health = 1; s.player.shield = 0;
    s.bolts.push({ id: 997, owner: "enemy", kind: "orb", x: s.player.x, y: s.player.y + 1, z: s.player.z - 1, dx: 0, dy: 0, dz: 1, speed: 20, life: 1, damage: 30, radius: 0.4 });
    run(s, {}, 3);
    expect(s.lives).toBe(TUNING.player.lives - 1);
    expect(s.player.health).toBe(100);
    expect(s.player.z).toBeCloseTo(24, 0);
  });
  it("is deterministic for the same seed", () => {
    const a = playBot(11, 120), b = playBot(11, 120);
    expect(a.player.x).toBe(b.player.x);
    expect(a.stats).toEqual(b.stats);
  });
});
