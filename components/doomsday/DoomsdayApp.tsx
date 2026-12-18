"use client";

// DOOMSDAY PROTOCOL — Chapter I "The Final Incursion" (Phase D1).
// Owns every piece of mission state; the 3D stage only reads a view snapshot.
//   • Mission rules: sandbox/doomsday/incursion.ts (pure; one synchronous store — every check-and-charge
//     sees the previous result, like Conquest's energy store).
//   • Each world's damage/integrity: its own sandboxReducer state + PlanetDamage grid (independent worlds).
//   • Story: a scripted director picks from the legal event list (labelled "Scripted" — not AI).
// Free Destruction and Conquest are untouched: nothing here is shared mutable state with them.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AimHandler, SurfaceHit } from "@/components/scene/Earth";
import type { FxEvent } from "@/components/scene/effects/EffectsEngine";
import { PowerIcon } from "@/components/sandbox/PowerIcon";
import { Icon } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Telemetry";
import { recordChapter, useDoomsdayProgress } from "@/lib/doomsdayProgress";
import { DoomsdayAudio } from "@/lib/doomsdayAudio";
import { useQuality, useReducedMotion } from "@/lib/graphics";
import { SandboxAudio } from "@/lib/sandboxAudio";
import { updateSettings, useSandboxSettings } from "@/lib/sandboxSettings";
import { planMeteorShower, validateAction, type PowerAction } from "@/sandbox/actions";
import { energyCost, laserCostPerSecond, cheapestCost } from "@/sandbox/conquest";
import { fragmentCost } from "@/sandbox/doomsday/balance";
import {
  CHAPTERS, CHAPTER_IDS, CINEMATIC_SECONDS, ENDINGS, OPENING_TRANSMISSIONS, TRANSMISSIONS, WORLDS, chapterUnlocked,
} from "@/sandbox/doomsday/chapters";
import {
  INCURSION, applyStoryEvent, beginMission, chargePower, declareExhausted, deployStabilizer, gravityPush, initialIncursion,
  isExhausted, isOver, isVictory, missionResult, pulseRift, refund, reportIntegrity, scriptedStoryChoice, shatterFragment,
  stabilizing, stability, stepIncursion, timeLeft, type IncursionEvent, type IncursionState, type MissionResult, type WorldIndex,
} from "@/sandbox/doomsday/incursion";
import { dirToUv, type Vec3 } from "@/sandbox/geo";
import { PlanetDamage } from "@/sandbox/planetDamage";
import { SANDBOX_POWERS, SANDBOX_POWER_IDS, freezeRadius, type SandboxPowerId } from "@/sandbox/registry";
import { initialSandboxState, sandboxReducer, type SandboxAction, type SandboxState } from "@/sandbox/state";
import type { DoomsdayView, StageApi, StagePhase } from "./DoomsdayStage";

const DoomsdayStage = dynamic(() => import("./DoomsdayStage"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <span className="gm-label gm-pulse">Opening the rift</span>
    </div>
  ),
});

type Tool = "pulse" | "stabilize" | "gravity" | SandboxPowerId;
/** Doomsday uses one fixed power level (the HUD stays minimal). */
const LEVEL = 2;
const COLLAPSE_SECONDS = 4.6;
/** After a collision, let the destruction play longer before the panel covers it. */
const COLLISION_SECONDS = 7.5;

interface Hud {
  t: number;
  stability: number;
  separation: number;
  energy: number;
  integrity: [number, number];
  pulseIn: number;
  gravityIn: number;
  stabilizeIn: number;
  stabilizing: boolean;
  fragments: number;
}
const hudOf = (s: IncursionState): Hud => ({
  t: timeLeft(s),
  stability: stability(s),
  separation: Math.max(0, (s.distance - INCURSION.collideDistance) / (INCURSION.startDistance - INCURSION.collideDistance)) * 100,
  energy: s.energy,
  integrity: [...s.integrity] as [number, number],
  pulseIn: Math.max(0, s.pulseReadyAt - s.t),
  gravityIn: Math.max(0, s.gravityReadyAt - s.t),
  stabilizeIn: Math.max(0, s.stabilizeReadyAt - s.t),
  stabilizing: stabilizing(s),
  fragments: s.fragments.filter((f) => f.alive).length,
});

const TOOL_INFO: Record<"pulse" | "stabilize" | "gravity", { name: string; cost: number; hint: string }> = {
  pulse: { name: "Energy pulse", cost: INCURSION.pulse.cost, hint: "Tap the rift" },
  stabilize: { name: "Stabilizer", cost: INCURSION.stabilize.cost, hint: "Tap the rift" },
  gravity: { name: "Gravity well", cost: INCURSION.gravity.cost, hint: "Tap a world" },
};

let idSeq = 0;
const newId = () => `dd-${++idSeq}`;
/** Countdown as m:ss (no "T+" prefix — this one counts down). */
const clock = (sec: number) => {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const easeTo = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * Math.min(1, dt * rate);

export function DoomsdayApp() {
  const quality = useQuality();
  const settings = useSandboxSettings();
  const reducedMotion = useReducedMotion();
  const records = useDoomsdayProgress();
  const [grids] = useState(() => [new PlanetDamage(), new PlanetDamage()] as [PlanetDamage, PlanetDamage]);
  const [audio] = useState(() => new DoomsdayAudio());
  const [fxAudio] = useState(() => new SandboxAudio());
  const sim = useRef<IncursionState>(initialIncursion());
  const worlds = useRef<[SandboxState, SandboxState]>([initialSandboxState(), initialSandboxState()]);
  const integrity = useRef<[number, number]>([100, 100]);
  const view = useRef<DoomsdayView>({
    phase: "title", cineT: 0, distance: INCURSION.startDistance + 0.6, rift: INCURSION.startRift, open: 0, field: 0, lightning: 0,
    emerge: 0, fragments: [], flash: 0, shake: 0, recenter: 0, timeScale: 1,
  });
  const stage = useRef<StageApi | null>(null);
  const flashEl = useRef<HTMLDivElement>(null);
  const gradeEl = useRef<HTMLDivElement>(null);

  const [phase, setPhase] = useState<StagePhase>("title");
  const [hud, setHud] = useState<Hud>(() => hudOf(initialIncursion()));
  const [tool, setTool] = useState<Tool>("pulse");
  const [transmission, setTransmission] = useState<{ text: string; n: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [cineLine, setCineLine] = useState<string | null>(null);
  const [cineClock, setCineClock] = useState(false);
  const [result, setResult] = useState<MissionResult | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  const [newBest, setNewBest] = useState(false);
  const [paused, setPaused] = useState(false);
  const [firing, setFiring] = useState(false);

  // per-mission bookkeeping (refs: read/written only in handlers and the frame tick)
  const book = useRef({ seenSeq: 0, hudAt: 0, endT: 0, ended: false, destroyed: [false, false], said: new Set<string>(), exhaustedFor: 0, lastTick: -1, contact: false, shown: false, meteorSeed: 1, fragmentTapAt: -1e9 });
  const live = useRef({ tool, paused, flash: settings.flash, shake: settings.shake });
  useEffect(() => {
    live.current = { tool, paused, flash: settings.flash, shake: settings.shake };
  }, [tool, paused, settings.flash, settings.shake]);

  useEffect(() => {
    audio.setVolume(settings.volume, settings.muted);
    fxAudio.setVolume(settings.volume, settings.muted);
  }, [audio, fxAudio, settings.volume, settings.muted]);
  useEffect(() => () => {
    audio.dispose();
    fxAudio.dispose();
  }, [audio, fxAudio]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!transmission) return;
    const t = setTimeout(() => setTransmission(null), 3400);
    return () => clearTimeout(t);
  }, [transmission]);

  const say = useCallback((text: string) => setToast((t) => ({ text, n: (t?.n ?? 0) + 1 })), []);
  const transmit = useCallback((key: string, text: string, once = true) => {
    if (once && book.current.said.has(key)) return;
    book.current.said.add(key);
    setTransmission((t) => ({ text, n: (t?.n ?? 0) + 1 }));
  }, []);
  const deny = useCallback((text: string) => {
    audio.deny();
    say(text);
  }, [audio, say]);
  const flash = useCallback((amount: number, shake = 0) => {
    const v = view.current;
    v.flash = Math.max(v.flash, amount * live.current.flash);
    v.shake = Math.max(v.shake, shake * live.current.shake * (reducedMotion ? 0.3 : 1));
  }, [reducedMotion]);

  // ---------- each world's planet model (the only source of its damage numbers) ----------
  const recordWorld = useCallback((i: WorldIndex, a: SandboxAction, kinetic: boolean) => {
    const after = sandboxReducer(worlds.current[i], a);
    worlds.current[i] = after;
    integrity.current[i] = after.integrity;
    const api = stage.current?.worlds[i];
    api?.setIntegrity(after.integrity);
    sim.current = reportIntegrity(sim.current, i, after.integrity, kinetic);
    if (after.destroyed && !book.current.destroyed[i]) {
      book.current.destroyed[i] = true;
      api?.destroy();
    }
  }, []);

  const sustain = useCallback(
    (i: WorldIndex, id: string, power: SandboxPowerId) => (seconds: number, dir: Vec3) => {
      const api = stage.current?.worlds[i];
      if (!api) return;
      const uv = dirToUv(dir);
      if (power === "laser") {
        const r = chargePower(sim.current, seconds * laserCostPerSecond(LEVEL));
        if (!r.ok) {
          api.laserStop();
          return deny("Out of energy — the beam cuts out.");
        }
        sim.current = r.state;
      }
      recordWorld(i, { type: "SUSTAINED", id, power, seconds, intensity: LEVEL, target: { dir, uv }, surface: api.classifySurface(uv), at: api.stats().simTime, killed: 0 }, false);
    },
    [recordWorld, deny],
  );

  /** Launch a validated power at world i (energy is charged by the caller). */
  const runOnWorld = useCallback(
    (i: WorldIndex, a: PowerAction): string | null => {
      const api = stage.current?.worlds[i];
      if (!api) return "The world is still loading.";
      const id = newId();
      const p = SANDBOX_POWERS[a.power];
      const { dir, uv } = a.target;
      const at = () => api.stats().simTime;
      switch (a.power) {
        case "asteroid": {
          const r = p.craterRadius * (0.7 + 0.15 * a.intensity);
          const surface = api.classifySurface(uv);
          const ok = api.launchAsteroid(id, dir, r, () =>
            recordWorld(i, { type: "IMPACT", id, power: "asteroid", target: a.target, surface, at: at(), intensity: a.intensity, killed: 0 }, true),
          );
          return ok ? null : "Too many asteroids in flight — wait a moment.";
        }
        case "meteor_shower": {
          const plan = planMeteorShower(a.target, a.intensity, (book.current.meteorSeed = (book.current.meteorSeed * 48271) % 2147483647));
          api.launchShower(id, plan, p.craterRadius, (k) => {
            const m = plan[k];
            recordWorld(i, { type: "IMPACT", id: `${id}-${k}`, power: "meteor_shower", target: m.target, surface: api.classifySurface(m.target.uv), at: at(), intensity: a.intensity, killed: 0 }, true);
          });
          return null;
        }
        case "freeze":
          api.freeze(dir, freezeRadius(a.intensity));
          recordWorld(i, { type: "IMPACT", id, power: "freeze", target: a.target, surface: api.classifySurface(uv), at: at(), intensity: a.intensity, killed: 0 }, false);
          return null;
        case "black_hole":
          return api.startBlackHole({ id, dir, intensity: a.intensity, duration: a.duration!, onSustain: sustain(i, id, "black_hole") }) ? null : "A black hole is already active there.";
        case "core_meltdown":
          return api.startMeltdown({ id, dir, intensity: a.intensity, duration: a.duration!, onSustain: sustain(i, id, "core_meltdown") }) ? null : "A meltdown is already in progress there.";
        case "laser":
          return api.laserStart({ id, dir, intensity: a.intensity, maxSeconds: a.duration!, onSustain: sustain(i, id, "laser") }) ? null : "The laser cannot fire right now.";
      }
    },
    [recordWorld, sustain],
  );

  // ---------- mission flow ----------
  const handleEvent = useCallback(
    (e: IncursionEvent) => {
      const st = stage.current;
      switch (e.kind) {
        case "pulse":
          st?.wave("pulse");
          audio.pulse();
          flash(0.12, 0.01);
          break;
        case "gravity":
          st?.wave("gravity", e.world);
          audio.gravity();
          flash(0, 0.025);
          break;
        case "stabilize":
          st?.wave("stabilize");
          audio.stabilize();
          break;
        case "fragment_spawn":
          audio.lightning(0.5);
          transmit("fragment", TRANSMISSIONS.fragment);
          break;
        case "fragment_shatter":
          st?.burstAtFragment(e.id);
          audio.shatter();
          break;
        case "fragment_impact": {
          // the fragment strikes the face of its world turned towards the rift
          const api = st?.worlds[e.world];
          const dir = api?.towardRift();
          if (api && dir && !worlds.current[e.world].destroyed) {
            const id = newId();
            const uv = dirToUv(dir);
            const surface = api.classifySurface(uv);
            api.launchAsteroid(id, dir, SANDBOX_POWERS.asteroid.craterRadius, () =>
              recordWorld(e.world, { type: "IMPACT", id, power: "asteroid", target: { dir, uv }, surface, at: api.stats().simTime, intensity: LEVEL, killed: 0 }, false),
            );
          }
          transmit("impact", TRANSMISSIONS.firstImpact);
          break;
        }
        case "story":
          transmit(`story-${e.event}-${e.seq}`, TRANSMISSIONS[e.event], false);
          audio.lightning(1);
          flash(0.35, 0.03);
          break;
        case "end":
          break;
      }
    },
    [audio, flash, transmit, recordWorld],
  );

  const publishHud = useCallback(() => setHud(hudOf(sim.current)), []);

  const startMission = useCallback(() => {
    const v = view.current;
    sim.current = beginMission(initialIncursion());
    Object.assign(book.current, { seenSeq: 0, hudAt: 0, endT: 0, ended: false, said: new Set<string>(), exhaustedFor: 0, lastTick: -1, contact: false, shown: false });
    Object.assign(v, { phase: "playing", emerge: 1, open: 1, lightning: 0.6, distance: INCURSION.startDistance, rift: INCURSION.startRift, fragments: [], field: 0 });
    setCineLine(null);
    setCineClock(false);
    setPhase("playing");
    setResult(null);
    setShowEnd(false);
    setNewBest(false);
    audio.startDrone();
    transmit("begin", TRANSMISSIONS.begin);
    publishHud();
  }, [audio, transmit, publishHud]);

  const finish = useCallback(
    (s: IncursionState) => {
      const b = book.current;
      if (b.ended) return;
      b.ended = true;
      b.endT = 0;
      const r = missionResult(s);
      setResult(r);
      if (r) setNewBest(recordChapter(1, r).newBest);
      view.current.phase = "ending";
      setPhase("ending");
      setFiring(false);
      const ending = s.status;
      if (ending === "sealed") {
        audio.seal();
        stage.current?.wave("seal");
        flash(1, 0.04);
      } else if (ending === "sacrifice") {
        audio.seal();
        flash(0.6, 0.05);
      }
    },
    [audio, flash],
  );

  /** Dev-only time warp for automated checks in throttled browsers (1 in normal play; never in production). */
  const warp = useRef(1);
  const onTick = useCallback(
    (realDt: number) => {
      const dt = realDt * warp.current;
      const v = view.current;
      const b = book.current;
      if (live.current.paused) {
        v.timeScale = 0;
        return;
      }
      v.timeScale = 1;

      if (v.phase === "cinematic") {
        const t0 = v.cineT;
        const t = (v.cineT = Math.min(CINEMATIC_SECONDS, v.cineT + dt));
        // the rift tears open (8–11 s), Veyra-Ω emerges through it (10–15 s), they lock together (15+ s)
        v.open = Math.min(1, Math.max(0, (t - 8) / 3));
        v.emerge = Math.min(1, Math.max(0, (t - 10) / 5)) ** 1.5;
        v.lightning = t < 9 ? 0 : Math.min(1, (t - 9) / 3) * (0.6 + 0.4 * Math.abs(Math.sin(t * 7)));
        v.distance = INCURSION.startDistance + 0.6 * (1 - Math.min(1, Math.max(0, (t - 15) / 6)));
        const cue = (at: number, fn: () => void) => {
          if (t0 < at && t >= at) fn();
        };
        cue(0.1, () => audio.swell(8));
        cue(8, () => {
          audio.riftOpen();
          flash(0.25, 0.02);
        });
        cue(11, () => audio.lightning(1));
        cue(13.5, () => audio.lightning(0.8));
        cue(16, () => {
          audio.lightning(1);
          flash(0.3, 0.03);
          audio.startDrone();
        });
        const line = OPENING_TRANSMISSIONS.find((l) => t >= l.at && t < l.until)?.text ?? null;
        setCineLine((cur) => (cur === line ? cur : line));
        const clock = t >= 18.5;
        setCineClock((c) => (c === clock ? c : clock));
        for (const at of [18.5, 19.5, 20.5]) cue(at, () => audio.tick(true));
        if (t >= CINEMATIC_SECONDS) startMission();
      } else if (v.phase === "playing") {
        let s = stepIncursion(sim.current, dt);
        const story = scriptedStoryChoice(s);
        if (story) {
          const r = applyStoryEvent(s, story);
          if (r.ok) s = r.state;
        }
        // out of options: can't afford anything and nothing is still working for the player
        const busy = (stage.current?.worlds ?? []).some((w) => {
          const st = w?.stats();
          return !!st && (st.asteroids > 0 || st.pendingMeteors > 0 || st.laser || st.blackHole || st.meltdown);
        });
        b.exhaustedFor = isExhausted(s, cheapestCost()) && !busy ? b.exhaustedFor + dt : 0;
        if (b.exhaustedFor > 1.5) s = declareExhausted(s);
        sim.current = s;
        for (const e of s.events) {
          if (e.seq <= b.seenSeq) continue;
          b.seenSeq = e.seq;
          handleEvent(e);
        }
        s = sim.current; // handlers may have reported integrity (sacrifice)
        v.rift = s.rift;
        v.distance = easeTo(v.distance, s.distance, 4, dt);
        v.field = easeTo(v.field, stabilizing(s) ? 1 : 0, 3, dt);
        v.lightning = (0.35 + 0.65 * (s.rift / 100)) * (0.7 + 0.3 * Math.abs(Math.sin(s.t * 5.3)));
        v.fragments = s.fragments.map((f) => ({ id: f.id, world: f.world, lane: f.lane, alive: f.alive, progress: Math.min(1, (s.t - f.born) / (f.arrive - f.born)) }));
        const tension = 1 - (s.distance - INCURSION.collideDistance) / (INCURSION.startDistance - INCURSION.collideDistance);
        audio.setTension(Math.max(tension, (s.rift - 50) / 50));
        if (gradeEl.current) gradeEl.current.style.opacity = String(Math.min(0.85, Math.max(0, tension) * 0.9));
        const whole = Math.ceil(timeLeft(s));
        if (whole !== b.lastTick && whole <= 10 && whole > 0) audio.tick(true);
        b.lastTick = whole;
        if (s.distance < 3.4) transmit("close", TRANSMISSIONS.close);
        if (stability(s) >= 80) transmit("halfway", TRANSMISSIONS.halfway);
        b.hudAt -= dt;
        if (b.hudAt <= 0) {
          b.hudAt = 0.1;
          publishHud();
        }
        if (isOver(s)) {
          publishHud();
          finish(s);
        }
      } else if (v.phase === "ending") {
        b.endT += dt;
        const s = sim.current;
        const ending = s.status;
        if (ending === "sealed" || ending === "sacrifice") {
          v.open = easeTo(v.open, 0, 1.6, dt);
          v.lightning = easeTo(v.lightning, 0, 3, dt);
          v.field = easeTo(v.field, 0, 2, dt);
          v.fragments = [];
          if (ending === "sealed") v.distance = easeTo(v.distance, INCURSION.startDistance + 1.5, 0.5, dt);
        } else {
          // the incursion: the worlds fall into each other; on contact both break apart
          v.distance = Math.max(1.75, v.distance - dt * (0.6 + b.endT * 1.4));
          v.lightning = 1;
          v.open = Math.min(1.4, v.open + dt * 0.3);
          if (!b.contact && v.distance <= 2.0) {
            b.contact = true;
            audio.collision();
            flash(1, 0.09);
            for (const i of [0, 1] as const) {
              if (!b.destroyed[i]) {
                b.destroyed[i] = true;
                stage.current?.worlds[i]?.destroy();
              }
            }
          }
          if (b.contact) v.open = easeTo(v.open, 0, 0.8, dt);
        }
        if (b.endT > (ending === "sealed" || ending === "sacrifice" ? COLLAPSE_SECONDS : COLLISION_SECONDS) && !b.shown) {
          b.shown = true;
          setShowEnd(true);
        }
      }

      // flashes and shake decay in real time
      v.flash = Math.max(0, v.flash - dt * 1.8);
      v.shake = Math.max(0, v.shake - dt * 0.12);
      if (flashEl.current) flashEl.current.style.opacity = String(Math.min(1, v.flash));
    },
    [audio, flash, handleEvent, publishHud, startMission, transmit, finish],
  );

  // ---------- player input on the 3D scene ----------
  const onWorldTap = useCallback(
    (i: WorldIndex, hit: SurfaceHit) => {
      fxAudio.unlock();
      if (performance.now() - book.current.fragmentTapAt < 250) return; // that tap hit a fragment in front
      const s = sim.current;
      if (view.current.phase !== "playing" || s.status !== "playing") return;
      const tl = live.current.tool;
      if (tl === "gravity") {
        const r = gravityPush(s, i);
        if (!r.ok) return deny(r.error);
        sim.current = r.state;
        return;
      }
      if (tl === "pulse" || tl === "stabilize") return say("Tap the rift between the worlds.");
      if (tl === "laser") return say("Hold and drag on a world to fire the laser.");
      const check = validateAction({ power: tl, target: { dir: hit.dir, uv: hit.uv }, intensity: LEVEL }, { destroyed: worlds.current[i].destroyed });
      if (!check.ok) return deny(check.error);
      const cost = energyCost(tl, LEVEL);
      const paid = chargePower(s, cost);
      if (!paid.ok) return deny(paid.error);
      sim.current = paid.state;
      const err = runOnWorld(i, check.action);
      if (err) {
        sim.current = refund(sim.current, cost);
        deny(err);
      }
    },
    [fxAudio, deny, say, runOnWorld],
  );

  const onRiftTap = useCallback(() => {
    if (performance.now() - book.current.fragmentTapAt < 250) return;
    const s = sim.current;
    if (view.current.phase !== "playing" || s.status !== "playing") return;
    const tl = live.current.tool;
    if (tl === "pulse" || tl === "stabilize") {
      const r = tl === "pulse" ? pulseRift(s) : deployStabilizer(s);
      if (!r.ok) return deny(r.error);
      sim.current = r.state;
      return;
    }
    if (tl === "gravity") return say("Tap a world to push it away.");
    say("Powers strike worlds and fragments — use the pulse on the rift.");
  }, [deny, say]);

  const onFragmentTap = useCallback(
    (id: number) => {
      const s = sim.current;
      if (view.current.phase !== "playing" || s.status !== "playing") return;
      book.current.fragmentTapAt = performance.now();
      const tl = live.current.tool;
      if (tl === "gravity" || tl === "stabilize") return say("Shoot fragments with the pulse or any power.");
      const cost = tl === "pulse" ? INCURSION.pulse.cost : fragmentCost(tl);
      const r = shatterFragment(s, id, cost);
      if (!r.ok) return deny(r.error);
      sim.current = r.state;
    },
    [deny, say],
  );

  // laser: hold and drag on either world
  const aimFor = useCallback(
    (i: WorldIndex): AimHandler => (ph, hit) => {
      const api = stage.current?.worlds[i];
      if (!api) return;
      if (ph === "end") {
        api.laserStop();
        setFiring(false);
        return;
      }
      if (ph === "move") return api.laserAim(hit ? hit.dir : null);
      fxAudio.unlock();
      const s = sim.current;
      if (!hit || s.status !== "playing") return;
      const check = validateAction({ power: "laser", target: { dir: hit.dir, uv: hit.uv }, intensity: LEVEL }, { destroyed: worlds.current[i].destroyed });
      if (!check.ok) return deny(check.error);
      if (s.energy < laserCostPerSecond(LEVEL) * 0.25) return deny(`Not enough energy — the laser needs ${laserCostPerSecond(LEVEL)}/s.`);
      const id = newId();
      const ok = api.laserStart({
        id, dir: hit.dir, intensity: LEVEL, maxSeconds: SANDBOX_POWERS.laser.duration!.max, onSustain: sustain(i, id, "laser"),
        onEnd: (reason) => {
          setFiring(false);
          if (reason === "overheat") say("Laser overheated — release and hold again.");
        },
      });
      if (ok) setFiring(true);
    },
    [fxAudio, deny, say, sustain],
  );
  const aimHandlers = useMemo<[AimHandler, AimHandler]>(() => [aimFor(0), aimFor(1)], [aimFor]);
  const laserMode = tool === "laser" && phase === "playing" && !paused;

  const onStageReady = useCallback((api: StageApi | null) => {
    stage.current = api;
    for (const i of [0, 1] as const) {
      const w = api?.worlds[i];
      if (!w) continue;
      w.setDefences(null, null);
      w.setIntegrity(integrity.current[i]);
      w.setFxSettings({ shake: live.current.shake, flash: live.current.flash });
      if (book.current.destroyed[i]) w.showRemnant();
    }
  }, []);
  useEffect(() => {
    for (const w of stage.current?.worlds ?? []) w?.setFxSettings({ shake: settings.shake, flash: settings.flash });
  }, [settings.shake, settings.flash]);

  const onFx = useCallback((e: FxEvent) => fxAudio.cue(e), [fxAudio]);

  // Dev-only debug hook for automated browser checks (never in production builds). Every action goes through
  // the same handlers a tap uses.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__doomsday = {
      state: () => ({ ...sim.current, events: sim.current.events.length }),
      worlds: () => worlds.current.map((w) => ({ integrity: w.integrity, destroyed: w.destroyed, impacts: w.impacts })),
      scene: (i: WorldIndex) => stage.current?.worlds[i]?.stats() ?? null,
      warp: (k: number) => {
        warp.current = Math.max(0.1, Math.min(20, k));
      },
      tool: (t: Tool) => setTool(t),
      tapRift: () => onRiftTap(),
      tapFragment: (id?: number) => onFragmentTap(id ?? sim.current.fragments.find((f) => f.alive)?.id ?? -1),
      /** Tap world i at the point facing the camera's side of the rift (or a given dir). */
      tapWorld: (i: WorldIndex, dir?: Vec3) => {
        const d = dir ?? stage.current?.worlds[i]?.towardRift();
        if (d) onWorldTap(i, { dir: d, uv: dirToUv(d), worldPoint: [0, 0, 0] });
      },
    };
  }, [onRiftTap, onFragmentTap, onWorldTap]);

  // ---------- buttons ----------
  const begin = () => {
    audio.unlock();
    fxAudio.unlock();
    audio.setVolume(settings.volume, settings.muted);
    fxAudio.setVolume(settings.volume, settings.muted);
    Object.assign(view.current, { phase: "cinematic", cineT: 0 });
    setPhase("cinematic");
  };
  const skip = () => {
    view.current.cineT = CINEMATIC_SECONDS;
    audio.startDrone();
    startMission();
  };
  const replay = () => {
    audio.unlock();
    audio.stopDrone(0.2);
    for (const w of stage.current?.worlds ?? []) w?.reset();
    for (const g of grids) g.reset();
    worlds.current = [initialSandboxState(), initialSandboxState()];
    integrity.current = [100, 100];
    for (const w of stage.current?.worlds ?? []) w?.setIntegrity(100);
    book.current.destroyed = [false, false];
    view.current.recenter++;
    view.current.flash = 0;
    view.current.shake = 0;
    setPaused(false);
    audio.setPaused(false);
    startMission();
  };
  const togglePause = () => {
    const p = !paused;
    setPaused(p);
    audio.setPaused(p);
    fxAudio.setPaused(p);
  };
  const pickTool = (t: Tool) => {
    setTool(t);
    fxAudio.unlock();
    fxAudio.ui("select");
  };

  const ending = result?.ending ?? null;
  const playing = phase === "playing";
  const toolInfo = tool === "pulse" || tool === "stabilize" || tool === "gravity"
    ? TOOL_INFO[tool]
    : { name: SANDBOX_POWERS[tool].name, cost: tool === "laser" ? laserCostPerSecond(LEVEL) : energyCost(tool, LEVEL), hint: tool === "laser" ? "Hold and drag on a world" : "Tap a world or a fragment" };
  const cooldown = (t: Tool) => (t === "pulse" ? hud.pulseIn : t === "gravity" ? hud.gravityIn : t === "stabilize" ? hud.stabilizeIn : 0);
  const objective = hud.separation < 25 ? "Push the worlds apart" : hud.fragments > 0 ? "Shoot down the fragment" : CHAPTERS[1].objective;
  const unlockedII = chapterUnlocked(2, records);

  return (
    <main className="gm-app dd-app fixed inset-0 overflow-hidden bg-[#010105] text-[var(--gm-text)]">
      <div className="absolute inset-0">
        <DoomsdayStage
          quality={quality}
          grids={grids}
          timeScale={paused ? 0 : 1}
          view={view}
          integrity={integrity}
          bloom={settings.bloom}
          onTick={onTick}
          onReady={onStageReady}
          onWorldTap={onWorldTap}
          onWorldAim={laserMode ? aimHandlers : null}
          onFragmentTap={onFragmentTap}
          onRiftTap={onRiftTap}
          onFx={onFx}
        />
      </div>

      {/* film grade: vignette always, a crimson tint that deepens as the worlds close in */}
      <div className="dd-vignette pointer-events-none absolute inset-0" />
      <div ref={gradeEl} className="dd-danger pointer-events-none absolute inset-0 opacity-0" />
      <div ref={flashEl} className="pointer-events-none absolute inset-0 bg-white opacity-0" />

      {phase === "title" && <TitleCard onBegin={begin} records={records} unlockedII={unlockedII} />}

      {phase === "cinematic" && (
        <>
          <div className="dd-letterbox pointer-events-none absolute inset-0" />
          <div className="pointer-events-none absolute inset-x-0 bottom-[22%] flex justify-center px-8 text-center">
            {cineLine && (
              <p key={cineLine} className="dd-transmission max-w-xl text-[17px] font-light tracking-[0.04em] text-white/90 sm:text-[22px]">
                {cineLine}
              </p>
            )}
          </div>
          {cineClock && (
            <div className="dd-clock-in pointer-events-none absolute inset-x-0 top-[18%] flex flex-col items-center gap-2">
              <span className="dd-label">Incursion in</span>
              <span className="font-mono text-[44px] font-extralight tracking-[0.08em] text-white sm:text-[64px]">{clock(INCURSION.duration)}</span>
            </div>
          )}
          <button
            onClick={skip}
            className="gm-focus absolute bottom-[max(24px,env(safe-area-inset-bottom))] right-5 z-20 flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-black/40 px-5 text-[13px] tracking-[0.12em] text-white/80 backdrop-blur-md transition hover:text-white"
          >
            SKIP <Icon name="chevron" size={14} />
          </button>
        </>
      )}

      {(playing || phase === "ending") && (
        <>
          {/* top: back · countdown · pause/sound */}
          <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-4 pt-[max(14px,env(safe-area-inset-top))] sm:px-8 sm:pt-6">
            <Link href="/" aria-label="Home" className="gm-icon-btn gm-focus pointer-events-auto">
              <Icon name="back" size={18} />
            </Link>
            <div className="flex flex-col items-center gap-1.5">
              <span className="dd-label">I · The Final Incursion</span>
              <span className={`font-mono text-[34px] font-extralight leading-none tracking-[0.06em] sm:text-[44px] ${hud.t <= 30 ? "text-[#ff4d6d]" : "text-white"}`} aria-label="Time left">
                {clock(hud.t)}
              </span>
            </div>
            <div className="pointer-events-auto flex gap-2">
              <button onClick={() => updateSettings({ muted: !settings.muted })} aria-label={settings.muted ? "Unmute" : "Mute"} className="gm-icon-btn gm-focus">
                <Icon name={settings.muted ? "mute" : "sound"} size={18} />
              </button>
              {playing && (
                <button onClick={togglePause} aria-label={paused ? "Resume" : "Pause"} className="gm-icon-btn gm-focus">
                  <Icon name={paused ? "play" : "pause"} size={18} />
                </button>
              )}
            </div>
          </header>

          {/* mission telemetry: three thin meters, two world readouts */}
          <div className="pointer-events-none absolute inset-x-0 top-[max(92px,calc(env(safe-area-inset-top)+84px))] z-10 flex justify-center px-6 sm:top-[104px]">
            <div className="grid w-full max-w-[520px] grid-cols-3 gap-4 sm:gap-6">
              <Gauge label="Stability" value={`${Math.round(hud.stability)}%`} pct={hud.stability} tone={hud.stability >= 70 ? "#7ff0ff" : hud.stability >= 35 ? "#d7b8ff" : "#ff4d6d"} />
              <Gauge label="Separation" value={`${Math.round(hud.separation)}%`} pct={hud.separation} tone={hud.separation > 40 ? "#eef2f8" : hud.separation > 20 ? "#ffb44d" : "#ff4d6d"} />
              <Gauge label="Energy" value={`${Math.round(hud.energy)}`} pct={(hud.energy / INCURSION.energy) * 100} tone="#4da8ff" />
            </div>
          </div>
          <div className="pointer-events-none absolute inset-x-0 top-[max(140px,calc(env(safe-area-inset-top)+132px))] z-10 flex flex-col items-center gap-1.5 sm:top-[152px]">
            <div className="flex gap-5 font-mono text-[11px] tracking-[0.12em] text-white/60">
              <span><span className="text-[#7cc8ff]">{WORLDS[0].name.toUpperCase()}</span> {Math.round(hud.integrity[0])}%</span>
              <span><span className="text-[#ff6a86]">{WORLDS[1].name.toUpperCase()}</span> {Math.round(hud.integrity[1])}%</span>
            </div>
            {playing && (
              <span className="flex items-center gap-2 text-[11px] tracking-[0.08em] text-white/50">
                {objective}
                <span className="dd-label text-[9px] text-white/30" title="Deterministic story events, not AI">· Scripted</span>
              </span>
            )}
            {hud.stabilizing && playing && <span className="dd-label text-[#7ff0ff]">Field active</span>}
          </div>

          {/* transmissions and errors */}
          <div className="pointer-events-none absolute inset-x-0 bottom-[184px] z-10 flex flex-col items-center gap-2 px-6 text-center sm:bottom-[196px]">
            {transmission && playing && (
              <p key={`tx-${transmission.n}`} className="dd-transmission dd-rule text-[14px] font-light tracking-[0.04em] text-white/90 sm:text-[15px]">
                {transmission.text}
              </p>
            )}
            {toast && (
              <p key={`toast-${toast.n}`} className="gm-fade rounded-full bg-black/50 px-4 py-1.5 text-[12px] text-white/80 backdrop-blur-md">
                {toast.text}
              </p>
            )}
          </div>

          {playing && (
            <Dock tool={tool} onPick={pickTool} energy={hud.energy} cooldown={cooldown} toolInfo={toolInfo} firing={firing} />
          )}

          {paused && playing && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 bg-black/55 backdrop-blur-sm">
              <span className="dd-label">Paused</span>
              <button onClick={togglePause} className="gm-primary gm-focus px-10">Resume</button>
              <Link href="/" className="text-[13px] text-white/60 hover:text-white">Leave mission</Link>
            </div>
          )}

          {showEnd && ending && result && (
            <EndPanel result={result} newBest={newBest} onReplay={replay} unlockedII={unlockedII} />
          )}
        </>
      )}
    </main>
  );
}

// ---------------- pieces ----------------

function Gauge({ label, value, pct, tone }: { label: string; value: string; pct: number; tone: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="gm-label text-[9px]">{label}</span>
        <span className="font-mono text-[12px]" style={{ color: tone }}>{value}</span>
      </div>
      <div className="mt-1.5">
        <Meter value={pct} label={label} tone={tone} />
      </div>
    </div>
  );
}

function ToolGlyph({ id }: { id: "pulse" | "stabilize" | "gravity" }) {
  if (id === "pulse")
    return (
      <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden fill="none">
        <circle cx="24" cy="24" r="5" fill="#f2e6ff" />
        <circle cx="24" cy="24" r="10" stroke="#c7a2ff" strokeWidth="2" opacity="0.9" />
        <circle cx="24" cy="24" r="16" stroke="#9b6bff" strokeWidth="1.6" opacity="0.6" />
        <circle cx="24" cy="24" r="21" stroke="#ff4d6d" strokeWidth="1.2" opacity="0.35" />
      </svg>
    );
  if (id === "stabilize")
    return (
      <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden fill="none">
        <path d="M24 6 39.6 15v18L24 42 8.4 33V15z" stroke="#7ff0ff" strokeWidth="2" fill="rgba(127,240,255,0.08)" />
        <path d="M24 14 32.7 19v10L24 34l-8.7-5V19z" stroke="#7ff0ff" strokeWidth="1.4" opacity="0.55" />
        <circle cx="24" cy="24" r="2.6" fill="#e9feff" />
      </svg>
    );
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden fill="none">
      <circle cx="17" cy="24" r="7" fill="#2f6fb8" stroke="#9fd2ff" strokeWidth="1.2" />
      <path d="M28 16c5 2 8 5 8 8s-3 6-8 8" stroke="#7cc8ff" strokeWidth="2" strokeLinecap="round" />
      <path d="M33 12c6 3 10 7 10 12s-4 9-10 12" stroke="#7cc8ff" strokeWidth="1.4" strokeLinecap="round" opacity="0.5" />
      <path d="m34 28 2 4-4 1" stroke="#cfe9ff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Dock({
  tool, onPick, energy, cooldown, toolInfo, firing,
}: {
  tool: Tool;
  onPick: (t: Tool) => void;
  energy: number;
  cooldown: (t: Tool) => number;
  toolInfo: { name: string; cost: number; hint: string };
  firing: boolean;
}) {
  const btn = (t: Tool, glyph: React.ReactNode, label: string, cost: number) => {
    const cd = cooldown(t);
    const poor = energy < cost;
    const sel = tool === t;
    return (
      <button
        key={t}
        onClick={() => onPick(t)}
        aria-label={`${label}${cd > 0 ? `, recharging ${Math.ceil(cd)} seconds` : ""}`}
        aria-pressed={sel}
        className={`gm-focus relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition active:scale-95 sm:h-14 sm:w-14 ${
          sel ? "bg-white/14 ring-1 ring-white/50" : "hover:bg-white/8"
        } ${poor || cd > 0 ? "opacity-45" : ""}`}
      >
        {glyph}
        {cd > 0 && <span className="absolute -bottom-0.5 font-mono text-[9px] text-white/80">{Math.ceil(cd)}</span>}
      </button>
    );
  };
  return (
    <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 px-3 pb-[max(14px,env(safe-area-inset-bottom))]">
      <div className="pointer-events-none flex items-center gap-3 rounded-full border border-white/10 bg-black/45 px-4 py-2 text-[13px] backdrop-blur-xl">
        <span className="text-white">{toolInfo.name}</span>
        <span className="font-mono text-[12px] text-[#4da8ff]">⚡{toolInfo.cost}{tool === "laser" ? "/s" : ""}</span>
        <span className="text-white/45">{firing ? "Firing" : toolInfo.hint}</span>
      </div>
      <nav aria-label="Powers" className="dd-dock flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white/10 bg-black/45 p-1.5 backdrop-blur-xl">
        {btn("pulse", <ToolGlyph id="pulse" />, "Energy pulse", INCURSION.pulse.cost)}
        {btn("stabilize", <ToolGlyph id="stabilize" />, "Stabilizer", INCURSION.stabilize.cost)}
        {btn("gravity", <ToolGlyph id="gravity" />, "Gravity well", INCURSION.gravity.cost)}
        <span className="mx-1 h-7 w-px shrink-0 bg-white/15" aria-hidden />
        {SANDBOX_POWER_IDS.map((id) => btn(id, <PowerIcon id={id} className="h-8 w-8" />, SANDBOX_POWERS[id].name, id === "laser" ? laserCostPerSecond(LEVEL) : energyCost(id, LEVEL)))}
      </nav>
    </div>
  );
}

function TitleCard({ onBegin, records, unlockedII }: { onBegin: () => void; records: ReturnType<typeof useDoomsdayProgress>; unlockedII: boolean }) {
  const best = records[1];
  return (
    <div className="dd-title absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center">
      <div className="gm-rise flex flex-col items-center gap-4">
        <span className="dd-label tracking-[0.5em]">GODMODE</span>
        <h1 className="dd-wordmark text-[30px] font-extralight tracking-[0.32em] sm:text-[52px]">DOOMSDAY<br className="sm:hidden" /> PROTOCOL</h1>
        <span className="h-px w-24 bg-gradient-to-r from-transparent via-[#ff2a50] to-transparent" />
      </div>
      <ol className="gm-rise mt-10 flex flex-col gap-2 text-left" style={{ animationDelay: "180ms" }} aria-label="Chapters">
        {CHAPTER_IDS.map((id) => {
          const c = CHAPTERS[id];
          const open = id === 1 || (id === 2 && unlockedII);
          return (
            <li key={id} className={`flex items-baseline gap-4 ${open ? "text-white" : "text-white/30"}`}>
              <span className="w-8 font-mono text-[12px] text-white/40">{c.numeral}</span>
              <span className="text-[15px] tracking-[0.06em]">{c.title}</span>
              {id === 1 && best && <span className="font-mono text-[11px] text-[#d7b8ff]">{"★".repeat(best.bestStars)}</span>}
              {!c.available && <Icon name="lock" size={12} className="text-white/30" />}
            </li>
          );
        })}
      </ol>
      <button onClick={onBegin} className="dd-begin gm-focus gm-rise mt-12 min-h-12 rounded-full px-12 text-[14px] tracking-[0.24em] text-white" style={{ animationDelay: "320ms" }}>
        BEGIN
      </button>
      <Link href="/" className="gm-rise mt-6 text-[12px] tracking-[0.12em] text-white/40 hover:text-white/80" style={{ animationDelay: "380ms" }}>
        Back
      </Link>
    </div>
  );
}

function EndPanel({ result, newBest, onReplay, unlockedII }: { result: MissionResult; newBest: boolean; onReplay: () => void; unlockedII: boolean }) {
  const e = ENDINGS[result.ending];
  const won = isVictory(result.ending);
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/35 px-5 backdrop-blur-[2px]">
      <div className="gm-rise w-full max-w-[380px] rounded-[28px] border border-white/10 bg-[rgb(8_6_14/0.78)] p-7 text-center backdrop-blur-2xl">
        <span className={`dd-label ${won ? "text-[#7ff0ff]" : "text-[#ff4d6d]"}`}>{won ? "Chapter I complete" : "Mission failed"}</span>
        <h2 className="mt-3 text-[26px] font-light tracking-[0.02em] text-white">{e.title}</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-white/60">{e.line}</p>
        {won && (
          <>
            <div className="mt-5 flex justify-center gap-2" aria-label={`${result.stars} of 3 stars`}>
              {[0, 1, 2].map((i) => (
                <span key={i} className="gm-star text-[22px]" style={{ animationDelay: `${250 + i * 220}ms`, color: i < result.stars ? "#d7b8ff" : "rgb(255 255 255 / 0.15)" }}>★</span>
              ))}
            </div>
            <div className="mt-4 font-mono text-[34px] font-extralight text-white">{result.score.toLocaleString("en-US")}</div>
            {newBest && <div className="dd-label mt-1 text-[#d7b8ff]">New record</div>}
          </>
        )}
        <div className="mt-5 grid grid-cols-3 gap-2 font-mono text-[11px] text-white/55">
          <span>{Math.round(result.seconds)} s</span>
          <span>⚡{result.energyLeft}</span>
          <span>{Math.round(result.integrity[0])}% · {Math.round(result.integrity[1])}%</span>
        </div>
        <button onClick={onReplay} className="gm-primary gm-focus mt-7 w-full justify-center">{won ? "Play again" : "Try again"}</button>
        {won && (
          <div className="mt-3 flex items-center justify-center gap-2 text-[12px] text-white/35">
            <Icon name="lock" size={12} /> Chapter II · The Galactic Siege {unlockedII ? "" : "— coming soon"}
          </div>
        )}
        <Link href="/" className="mt-4 inline-block text-[13px] text-white/55 hover:text-white">Home</Link>
      </div>
    </div>
  );
}
