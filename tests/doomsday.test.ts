import { describe, expect, it } from "vitest";
import { PLAYERS, fragmentCost, simulateIncursion } from "../sandbox/doomsday/balance";
import {
  applyStoryEvent, approachSpeed, beginMission, chargePower, declareExhausted, deployStabilizer, gravityPush, INCURSION,
  initialIncursion, isExhausted, legalStoryEvents, missionResult, pulseRift, refund, reportIntegrity, scriptedStoryChoice,
  shatterFragment, stabilizing, stepIncursion, STORY_EVENTS, type IncursionState,
} from "../sandbox/doomsday/incursion";
import { CHAPTERS, chapterUnlocked, CHAPTER_IDS } from "../sandbox/doomsday/chapters";

const play = () => beginMission(initialIncursion());
const run = (s: IncursionState, seconds: number, dt = 0.25) => {
  for (let t = 0; t < seconds && s.status === "playing"; t += dt) s = stepIncursion(s, dt);
  return s;
};
const ok = <T,>(r: { ok: true; state: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe("Doomsday — Chapter I rules", () => {
  it("nothing moves during the cinematic; Begin starts the countdown", () => {
    const s = initialIncursion();
    expect(stepIncursion(s, 5)).toBe(s);
    const p = play();
    expect(p.status).toBe("playing");
    expect(stepIncursion(p, 2).t).toBeCloseTo(2);
  });

  it("countdown progresses and the worlds close in on their own", () => {
    const s = run(play(), 10);
    expect(s.t).toBeCloseTo(10);
    expect(s.distance).toBeLessThan(INCURSION.startDistance);
    expect(s.rift).toBeGreaterThan(INCURSION.startRift);
  });

  it("idle play ends in a collision before the countdown", () => {
    const s = run(play(), 200);
    expect(s.status).toBe("collision");
    expect(s.distance).toBeLessThanOrEqual(INCURSION.collideDistance);
    expect(s.t).toBeLessThan(INCURSION.duration);
  });

  it("surviving to zero without sealing the rift is a loss (fusion)", () => {
    let s = play();
    for (let t = 0; t < 200 && s.status === "playing"; t += 0.5) {
      s = { ...s, distance: INCURSION.startDistance, energy: s.energy }; // test hook: hold distance
      s = stepIncursion(s, 0.5);
    }
    expect(s.status).toBe("fusion");
  });

  it("gravity separates the worlds and strains the rift; it has a cooldown and a cost", () => {
    const s0 = run(play(), 5);
    const s1 = ok(gravityPush(s0, 0));
    expect(s1.energy).toBe(s0.energy - INCURSION.gravity.cost);
    expect(s1.rift).toBeGreaterThan(s0.rift);
    expect(gravityPush(s1, 1).ok).toBe(false); // cooldown
    const free = run({ ...s0 }, INCURSION.gravity.seconds);
    const pushed = run(s1, INCURSION.gravity.seconds);
    expect(pushed.distance - free.distance).toBeCloseTo(INCURSION.gravity.push, 1);
  });

  it("an energy pulse weakens the rift; repeated pulses lose strength (the rift adapts)", () => {
    const s0 = play();
    const a = ok(pulseRift(s0));
    const dropA = s0.rift - a.rift;
    expect(dropA).toBeCloseTo(INCURSION.pulse.strength);
    const b = ok(pulseRift(stepIncursion(a, INCURSION.pulse.cooldown)));
    const dropB = stepIncursion(a, INCURSION.pulse.cooldown).rift - b.rift;
    expect(dropB).toBeLessThan(dropA * 0.7);
    expect(pulseRift(b).ok).toBe(false); // cooldown
  });

  it("the stabilization field slows the approach and the rift for a bounded time", () => {
    const s0 = run(play(), 3);
    const s1 = ok(deployStabilizer(s0));
    expect(stabilizing(s1)).toBe(true);
    expect(approachSpeed(s1)).toBeCloseTo(approachSpeed(s0) * INCURSION.stabilize.slowApproach);
    expect(deployStabilizer(s1).ok).toBe(false);
    const s2 = run(s1, INCURSION.stabilize.duration + 0.5);
    expect(stabilizing(s2)).toBe(false);
  });

  it("fragments spawn on schedule, strike their world if ignored, and shatter when hit", () => {
    let s = run(play(), INCURSION.fragment.first + 0.5);
    const f = s.fragments.find((x) => x.alive)!;
    expect(f).toBeTruthy();
    const shot = ok(shatterFragment(s, f.id, fragmentCost("asteroid")));
    expect(shot.fragments.find((x) => x.id === f.id)!.alive).toBe(false);
    expect(shot.rift).toBeLessThan(s.rift);
    expect(shatterFragment(shot, f.id, 30).ok).toBe(false); // already gone
    s = run(s, INCURSION.fragment.travel + 1);
    expect(s.events.some((e) => e.kind === "fragment_impact" && e.id === f.id)).toBe(true);
  });

  it("energy cannot be bypassed: every paid action is refused without enough energy", () => {
    const broke = { ...play(), energy: 10 };
    expect(pulseRift(broke).ok).toBe(false);
    expect(gravityPush(broke, 0).ok).toBe(false);
    expect(deployStabilizer(broke).ok).toBe(false);
    expect(chargePower(broke, 20).ok).toBe(false);
    expect(chargePower(broke, -5).ok).toBe(false);
    expect(chargePower(broke, Number.NaN).ok).toBe(false);
    expect(refund(broke, 1e9).energy).toBe(INCURSION.energy);
    expect(isExhausted(broke, 8)).toBe(false); // 10 still buys the cheapest power (8)
    expect(isExhausted({ ...broke, energy: 5 }, 8)).toBe(true);
    expect(declareExhausted(broke).status).toBe("exhausted");
  });

  it("the two worlds keep independent integrity; damage only goes down; a destroyed world is the sacrifice ending", () => {
    let s = play();
    s = reportIntegrity(s, 0, 80);
    expect(s.integrity).toEqual([80, 100]);
    s = reportIntegrity(s, 0, 95); // cannot heal
    expect(s.integrity[0]).toBe(80);
    const d = s.distance;
    s = reportIntegrity(s, 1, 90, true); // kinetic impact nudges it away
    expect(s.distance).toBeGreaterThan(d);
    s = reportIntegrity(s, 1, 0);
    expect(s.status).toBe("sacrifice");
    expect(missionResult(s)!.stars).toBe(1);
  });

  it("sealing the rift wins with a score and stars; nothing changes after the end", () => {
    const s = ok(pulseRift({ ...play(), rift: 2 }));
    expect(s.status).toBe("sealed");
    const r = missionResult(s)!;
    expect(r.ending).toBe("sealed");
    expect(r.stars).toBe(3);
    expect(stepIncursion(s, 10)).toBe(s);
    expect(pulseRift(s).ok).toBe(false);
  });

  it("a reset is a clean slate", () => {
    const a = initialIncursion();
    const b = initialIncursion();
    expect(a).toEqual(b);
    expect(a.fragments).toHaveLength(0);
    expect(a.events).toHaveLength(0);
  });
});

describe("Doomsday — story events (AI-ready validation)", () => {
  it("only legal event ids are accepted; unknown or early events change nothing", () => {
    const s = play();
    expect(applyStoryEvent(s, "delete_planet").ok).toBe(false);
    expect(applyStoryEvent(s, { id: "rift_surge" }).ok).toBe(false);
    expect(applyStoryEvent(s, "rift_surge").ok).toBe(false); // too early
    expect(legalStoryEvents(s)).toEqual([]);
  });

  it("events never touch energy, the countdown, integrity or the score; uses and spacing are bounded", () => {
    let s = run(play(), 60);
    s = { ...s, distance: INCURSION.startDistance, rift: 50 }; // keep it alive for the test
    const before = { energy: s.energy, t: s.t, integrity: s.integrity };
    const after = ok(applyStoryEvent(s, "rift_surge"));
    expect(after.energy).toBe(before.energy);
    expect(after.t).toBe(before.t);
    expect(after.integrity).toEqual(before.integrity);
    expect(after.rift).toBeGreaterThan(s.rift);
    expect(applyStoryEvent(after, "boundary_tremor").ok).toBe(false); // spacing
    const later = { ...after, t: after.t + STORY_EVENTS.rift_surge.spacing, storyUsed: { rift_surge: 2 } };
    expect(legalStoryEvents(later)).not.toContain("rift_surge"); // used up
  });

  it("no event in the final seconds; a tremor can never cause the collision by itself", () => {
    const late = { ...play(), t: INCURSION.duration - 10 };
    expect(legalStoryEvents(late)).toEqual([]);
    const near = { ...play(), t: 40, distance: INCURSION.collideDistance + 0.4 };
    const r = ok(applyStoryEvent(near, "boundary_tremor"));
    expect(r.distance).toBeGreaterThan(INCURSION.collideDistance);
  });

  it("the scripted director only ever picks legal events", () => {
    let s = play();
    for (let t = 0; t < 170; t += 0.5) {
      s = { ...stepIncursion(s, 0.5), distance: INCURSION.startDistance };
      const c = scriptedStoryChoice(s);
      if (c) {
        expect(legalStoryEvents(s)).toContain(c);
        s = ok(applyStoryEvent(s, c));
      }
    }
  });
});

describe("Doomsday — balance (headless playthroughs)", () => {
  const results = Object.fromEntries(Object.entries(PLAYERS).map(([k, p]) => [k, simulateIncursion(p)]));

  it("at least two different strategies seal the rift", () => {
    const sealed = Object.entries(results).filter(([, r]) => r.ending === "sealed").map(([k]) => k);
    expect(sealed.length).toBeGreaterThanOrEqual(2);
  });

  it("the alternative ending (sacrifice) is reachable", () => {
    expect(results.sacrifice.ending).toBe("sacrifice");
  });

  it("doing nothing, spamming pulses or only using gravity loses", () => {
    for (const k of ["idle", "pulseSpam", "gravityOnly"]) expect(["collision", "fusion", "exhausted"]).toContain(results[k].ending);
  });

  it("winning takes real effort: the best scripted player needs over a minute", () => {
    const wins = Object.values(results).filter((r) => r.ending === "sealed");
    expect(Math.min(...wins.map((r) => r.seconds))).toBeGreaterThan(50);
  });
});

describe("Doomsday — chapters and progression", () => {
  it("Chapter I is open; II and III stay locked until built and earned", () => {
    expect(CHAPTER_IDS).toEqual([1, 2, 3]);
    expect(CHAPTERS[1].available).toBe(true);
    expect(chapterUnlocked(1, {})).toBe(true);
    expect(chapterUnlocked(2, {})).toBe(false);
    expect(chapterUnlocked(2, { 1: { ending: "sealed", bestScore: 1, bestStars: 3 } })).toBe(CHAPTERS[2].available);
  });
});

describe("Doomsday — layout (mobile and desktop)", () => {
  it("portrait stacks the worlds vertically, landscape side by side; the rift stays between them", async () => {
    const { worldAxis, worldPosition } = await import("../components/doomsday/layout");
    const phone = worldAxis(375 / 812);
    const desk = worldAxis(1280 / 800);
    expect(Math.abs(phone.y)).toBeGreaterThan(Math.abs(phone.x));
    expect(Math.abs(desk.x)).toBeGreaterThan(Math.abs(desk.y));
    const a = worldPosition(0, INCURSION.startDistance, phone);
    const b = worldPosition(1, INCURSION.startDistance, phone);
    expect(a.distanceTo(b)).toBeCloseTo(INCURSION.startDistance);
    expect(a.clone().add(b).length()).toBeCloseTo(0); // the rift (origin) is midway
    expect(worldPosition(1, 8, phone, 0).length()).toBe(0); // before emerging, world B sits inside the rift
  });
});
