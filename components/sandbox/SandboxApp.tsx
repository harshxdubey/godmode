"use client";

// Destruction Sandbox: full-screen planet + floating HUD + bottom power toolbar.
// React state holds only the deterministic simulation stats and UI choices. All per-frame
// animation lives in the effects engine; React hears about an impact once, when it lands, and about
// sustained powers in fixed quanta of simulation time (≤ 4 updates per second per effect).
//
// Every power goes through ONE path: validateAction() → runAction(). The future AI agent will call
// the same runAction() with validated commands — it can never run anything that is not in the registry.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { AimHandler, SurfaceHit } from "@/components/scene/Earth";
import type { FxEvent } from "@/components/scene/effects/EffectsEngine";
import type { SandboxSceneApi } from "@/components/scene/effects/SandboxEffects";
import { QUALITY_PRESETS, setQuality, useQuality } from "@/lib/graphics";
import { SandboxAudio } from "@/lib/sandboxAudio";
import { updateSettings, useSandboxSettings } from "@/lib/sandboxSettings";
import { planMeteorShower, validateAction, type PowerAction } from "@/sandbox/actions";
import { dirToUv, targetFromLatLon, uvToLatLon, type Vec3 } from "@/sandbox/geo";
import { SANDBOX_POWERS, freezeRadius, intensityFactor, type SandboxPowerId } from "@/sandbox/registry";
import { PlanetDamage } from "@/sandbox/planetDamage";
import { PopulationGrid, countryInfo } from "@/sandbox/geo/population";
import { sectorLayout } from "@/sandbox/city/sectorLayout";
import { cityTarget, dirToCity, radiusToMetres } from "@/sandbox/city/cityFrame";
import { CityModel, type BlastKind } from "@/sandbox/city/cityModel";
import { cityStyleFor } from "@/lib/regionSounds";
import { formatPopulation, initialSandboxState, sandboxReducer } from "@/sandbox/state";
import { recordWin, useConquestProgress } from "@/lib/conquestProgress";
import {
  CONQUEST_LEVELS, canAfford, conquestReducer, type ConquestAction, energyCost, initialConquest, isOutOfOptions, laserCostPerSecond, resultFor,
  type LevelId,
} from "@/sandbox/conquest";
import {
  DEFENCES, aliveSatellites, applyDefenceChoice, blackHolePull, defenceSummary, initialDefence, potentialDamage, registerUse, resolveHit, shieldBlocks,
  stepDefence, type DefenceState, type HitResult,
} from "@/sandbox/defences";
import type { ImpactGate } from "@/components/scene/effects/EffectsEngine";
import type { PlanetKind } from "@/components/scene/planetLooks";
import { ConquestPanels, Lives } from "./ConquestPanels";
import { DamageDebugPanel } from "./DamageDebugPanel";
import { Icon } from "@/components/ui/Icon";
import { PlanetPicker } from "@/components/ui/PlanetPicker";
import { Meter, Readout, formatClock, formatCoord } from "@/components/ui/Telemetry";
import { setTutorialDone, useTutorialDone } from "@/lib/tutorial";
import { AiCommandPanel } from "./AiCommandPanel";
import { PowerDock } from "./PowerDock";
import { SettingsPanel } from "./SettingsPanel";
import { Tutorial } from "./Tutorial";

const SandboxStage = dynamic(() => import("./SandboxStage"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <span className="gm-label gm-pulse">Acquiring target</span>
    </div>
  ),
});

const CityStage = dynamic(() => import("@/components/city/CityStage"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center">
      <span className="gm-label gm-pulse">Acquiring sector</span>
    </div>
  ),
});

const EMPTY_CITY_STATUS = { integrity: 100, damaged: 0, collapsed: 0, buildings: 0, infrastructure: 100, strikes: 0 };
/** Structural numbers the HUD shows for the city (no people in the model). */
function cityStatusOf(m: CityModel) {
  return { integrity: m.integrity, damaged: m.damaged, collapsed: m.collapsed, buildings: m.buildingCount, infrastructure: m.infrastructure, strikes: 0 };
}

export type TargetId = "earth" | "kalpa";

const SPEEDS = [0.5, 1, 2] as const;
const SHIELD_TONE = "#8fe3ff";
const ABILITY_SHORT: Partial<Record<string, string>> = { heat_sink: "Heat sink", kinetic_deflector: "Deflector", shield_recharge: "Recharge" };
/** Two-word counter hints shown when a planet uses an ability (the rules are in sandbox/defences.ts). */
const ABILITY_HINT: Partial<Record<string, string>> = { heat_sink: "freeze breaks it", kinetic_deflector: "rocks bounce", shield_recharge: "" };
const DESTROYED_OVERLAY_DELAY_MS = 4200;


function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

const DEFAULT_INTENSITY = Object.fromEntries(
  Object.values(SANDBOX_POWERS).map((p) => [p.id, p.intensity.default]),
) as Record<SandboxPowerId, number>;

export type GameMode = "free" | "conquest";

/**
 * One game, two modes. FREE DESTRUCTION: unlimited powers. CONQUEST: the same planet, powers and
 * permanent damage engine, plus cosmic energy, lives, levels, score and stars (sandbox/conquest.ts).
 */
export function SandboxApp({ mode = "free" }: { mode?: GameMode }) {
  const conquest = mode === "conquest";
  const [sim, dispatch] = useReducer(sandboxReducer, undefined, initialSandboxState);
  // Conquest state lives in a synchronous store: every check-and-charge sees the result of the previous one, even
  // when two attacks fire in the same instant (React state alone would show both the same, stale energy).
  const [cq, setCq] = useState(() => initialConquest(1));
  const cqRef = useRef(cq);
  const planetKind: PlanetKind = conquest ? CONQUEST_LEVELS[cq.level].planet : "earth";
  const cqDispatch = useCallback((a: ConquestAction) => {
    cqRef.current = conquestReducer(cqRef.current, a);
    setCq(cqRef.current);
    return cqRef.current;
  }, []);
  const progress = useConquestProgress();
  const [newBest, setNewBest] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [selected, setSelected] = useState<SandboxPowerId>("asteroid");
  const [intensity, setIntensity] = useState(DEFAULT_INTENSITY);
  const [forgeOpen, setForgeOpen] = useState(false);
  const tutorialDone = useTutorialDone();
  const [aimMode, setAimMode] = useState<"attack" | "rotate">("attack");
  const [paused, setPaused] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [recenterToken, setRecenterToken] = useState(0);
  const [planetMenu, setPlanetMenu] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; n: number } | null>(null);
  // Conquest planetary defences (levels 2–3): a synchronous store like the energy store, read by the 3D layer
  // and the impact gate every frame / hit; the HUD gets a compact summary a few times per second.
  const defRef = useRef<DefenceState | null>(null);
  const [defHud, setDefHud] = useState<ReturnType<typeof defenceSummary> | null>(null);
  const rawById = useRef(new Map<string, number>());
  const [seenImpacts, setSeenImpacts] = useState(0);
  const [showDestroyed, setShowDestroyed] = useState(false);
  const [firing, setFiring] = useState(false);
  const quality = useQuality();
  const settings = useSandboxSettings();
  const [audio] = useState(() => new SandboxAudio());
  // Canonical permanent planet damage: owned here (not by the 3D stage) so it survives quality changes.
  const [grid] = useState(() => new PlanetDamage());
  // Real-world people on the surface (country borders + population estimates); owned here like the damage grid.
  const [people] = useState(() => new PopulationGrid());
  // Kalpa Sector (Free Destruction only): built the first time it is selected, then kept so its
  // damage survives switching back and forth.
  const [target, setTarget] = useState<TargetId>("earth");
  const [city, setCity] = useState<CityModel | null>(null);
  const [cityStatus, setCityStatus] = useState(EMPTY_CITY_STATUS);
  // strike readout: where it hit and what it did to the structures (no casualty figures anywhere)
  const [strikeInfo, setStrikeInfo] = useState<{ name: string; main: string; sub: string; n: number } | null>(null);
  const strikeReport = useRef({ key: "", hit: 0, collapsed: 0, strikes: 0, t: 0 });
  const [debug, setDebug] = useState(false);
  const [spin, setSpin] = useState(true);
  const apiRef = useRef<SandboxSceneApi | null>(null);
  const destroyTriggered = useRef(false);
  // latest values for stable callbacks (updated after render, read only in handlers)
  const live = useRef({ selected, intensity, destroyed: false, integrity: 100, cq, conquest, citySounds: true, target: "earth" as TargetId, city: null as CityModel | null, planet: "earth" as PlanetKind });

  const def = SANDBOX_POWERS[selected];
  const holdPower = def.interaction === "hold";
  const timeScale = paused ? 0 : SPEEDS[speedIdx];

  useEffect(() => {
    live.current = { selected, intensity, destroyed: sim.destroyed, integrity: sim.integrity, cq, conquest, citySounds: settings.citySounds, target, city, planet: planetKind };
  }, [selected, intensity, sim.destroyed, sim.integrity, cq, conquest, settings.citySounds, target, city, planetKind]);

  const say = useCallback((msg: string) => setToast((t) => ({ msg, n: (t?.n ?? 0) + 1 })), []);
  /** Planet simulation actions. Ignored while the city is the target (CityModel owns the city's numbers). */
  const record = useCallback((a: Parameters<typeof sandboxReducer>[1]) => {
    if (live.current.target === "earth") dispatch(a);
  }, []);


  // the struck-country readout fades a few seconds after the last strike
  useEffect(() => {
    if (!strikeInfo) return;
    const t = setTimeout(() => setStrikeInfo(null), 4500);
    return () => clearTimeout(t);
  }, [strikeInfo]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Interaction bonuses (thermal shock / steam blast) come from the deterministic reducer.
  if (sim.impacts !== seenImpacts) {
    setSeenImpacts(sim.impacts);
    if (sim.lastBonus) setToast((t) => ({ msg: sim.lastBonus!, n: (t?.n ?? 0) + 1 }));
  }

  // ---------- Conquest defences (levels 2–3) ----------
  const simNow = () => apiRef.current?.stats().simTime ?? 0;
  /** Brief readout when a defence changed what a hit did (absorbed / intercepted / deflected / resisted). */
  const noteOutcome = useCallback((r: HitResult) => {
    const now = performance.now();
    const rep = strikeReport.current;
    const what =
      r.outcome === "shield" ? ["Shield", "Absorbed"] : r.outcome === "intercept" ? ["Satellite", "Intercepted"]
      : r.outcome === "deflect" ? ["Deflector", "Deflected"] : r.scale < 0.75 ? ["Adapted", `−${Math.round((1 - r.scale) * 100)}%`] : null;
    if (!what) return;
    if (rep.key === what[0] && now - rep.t < 900) return; // at most ~1 update per second per kind
    Object.assign(rep, { key: what[0], hit: 0, collapsed: 0, strikes: 0, t: now });
    setStrikeInfo((cur) => ({ name: what[0], main: what[1], sub: "", n: (cur?.n ?? 0) + 1 }));
  }, []);
  /** Run one hit through the defences (null = no defences: full damage). Updates the store. */
  const defend = useCallback(
    (power: SandboxPowerId, dir: Vec3, raw: number): HitResult | null => {
      const d = defRef.current;
      if (!d || cqRef.current.status !== "playing") return null;
      const r = resolveHit(d, power, dir, raw, simNow());
      defRef.current = r.state;
      noteOutcome(r);
      return r;
    },
    [noteOutcome],
  );
  /** Engine hook: decides the fate of each incoming rock as it reaches the defence line. */
  const gate = useCallback<ImpactGate>(
    (power, dir, id) => {
      const raw = rawById.current.get(id) ?? SANDBOX_POWERS[power].integrityDamage;
      rawById.current.delete(id);
      const r = defend(power, dir, raw);
      return r ? { outcome: r.outcome, scale: r.scale } : { outcome: "surface", scale: 1 };
    },
    [defend],
  );
  const blocks = useCallback((power: SandboxPowerId) => {
    const d = defRef.current;
    return !!d && cqRef.current.status === "playing" && shieldBlocks(d, power);
  }, []);

  const onReady = useCallback((api: SandboxSceneApi | null) => {
    apiRef.current = api;
    if (!api) return;
    // a rebuilt stage (quality change) picks up the current planet: same damage grid, integrity, remnant
    api.setIntegrity(live.current.integrity);
    if (live.current.destroyed) api.showRemnant();
    // Conquest defences hook into the new stage's engine (Free Destruction: none)
    if (live.current.conquest) api.setDefences(gate, blocks);
    else api.setDefences(null, null);
  }, [gate, blocks]);

  const onFx = useCallback((e: FxEvent) => audio.cue(e), [audio]);

  /**
   * Apply a strike to the current target. City: buildings and roads under it take damage (CityModel),
   * the readout shows buildings hit/collapsed, and the city is heard (horns, sirens, rumble — no voices).
   * Earth: the planet's population model is updated (global counter only) and the struck region is named.
   * Returns the planet-model loss for the reducer (0 in the city).
   */
  const strikeSurface = useCallback(
    (dir: Vec3, radius: number, severity: number, kind: BlastKind): number => {
      const { target: tgt, city: cm } = live.current;
      const now = performance.now();
      const rep = strikeReport.current;
      if (tgt === "kalpa" && cm) {
        const { x, z } = dirToCity(dir);
        // the planet-scale meltdown and black hole would cover the whole 2.4 km zone; keep them local
        const scale = kind === "melt" ? 0.4 : kind === "pull" ? 0.6 : 1;
        const r = cm.blast(x, z, radiusToMetres(radius) * scale, severity, kind);
        setCityStatus((st) => ({ ...cityStatusOf(cm), strikes: st.strikes + (kind === "crush" || kind === "freeze" ? 1 : 0) }));
        for (const name of r.fallen) say(`${name} destroyed.`);
        if (r.hit === 0) return 0;
        if (rep.key === r.place && now - rep.t < 3000) {
          rep.hit += r.hit;
          rep.collapsed += r.collapsed;
        } else Object.assign(rep, { key: r.place, hit: r.hit, collapsed: r.collapsed, strikes: 0 });
        rep.t = now;
        setStrikeInfo((cur) => ({
          name: r.place,
          main: `${rep.hit.toLocaleString("en-US")} ${rep.hit === 1 ? "building" : "buildings"} hit`,
          sub: rep.collapsed > 0 ? `${rep.collapsed.toLocaleString("en-US")} collapsed` : "",
          n: (cur?.n ?? 0) + 1,
        }));
        if (r.hit >= 5 && live.current.citySounds) {
          audio.city("horns", Math.min(1, Math.max(0, (Math.log10(r.hit) - 0.7) / 2))); // 5 → 0, 500 → 1
          if (r.collapsed >= 150) audio.news(); // a major collapse makes the news
        }
        return 0;
      }
      if (live.current.destroyed || live.current.planet !== "earth") return 0; // fictional worlds: no countries, no people
      const r = people.strike(dir, radius, severity);
      if (!r.country) return r.killed;
      if (rep.key === `c${r.country}` && now - rep.t < 3000) rep.strikes++;
      else Object.assign(rep, { key: `c${r.country}`, hit: 0, collapsed: 0, strikes: 1 });
      rep.t = now;
      const info = countryInfo(r.country)!;
      setStrikeInfo((cur) => ({ name: info.name, main: rep.strikes > 1 ? `${rep.strikes} strikes` : "Impact", sub: "", n: (cur?.n ?? 0) + 1 }));
      if (r.killed >= 1000 && live.current.citySounds) {
        // how loud the region sounds scales with how built-up the struck ground is (internal only, never shown)
        audio.city(cityStyleFor(info.iso, info.continent), Math.min(1, Math.max(0, (Math.log10(r.killed) - 3) / 5)));
        if (r.killed >= 2_000_000) audio.news();
      }
      return r.killed;
    },
    [people, audio, say],
  );

  // ---------- the single execution path for every power ----------
  const sustain = useCallback(
    (id: string, power: SandboxPowerId, level: number) => (seconds: number, dir: Vec3) => {
      const api = apiRef.current;
      if (!api) return;
      const uv = dirToUv(dir);
      // surface under the beam / black hole / meltdown, per second of simulation time
      const f = 0.7 + 0.3 * level;
      const [radius, perSecond] =
        power === "laser" ? [SANDBOX_POWERS.laser.craterRadius * f * 1.5, 0.5] : power === "black_hole" ? [0.35, 0.1 * f] : [0.6, 0.04 * f];
      // Conquest defences: the black hole swallows satellites near it; the laser builds resistance while it fires;
      // the shield absorbs the damage (no surface record) or resistance / heat sink scale it.
      let scale = 1;
      if (defRef.current && cqRef.current.status === "playing") {
        const at = api.stats().simTime;
        if (power === "black_hole") defRef.current = blackHolePull(defRef.current, dir, at);
        if (power === "laser") defRef.current = registerUse(defRef.current, "laser", dir, at, potentialDamage("laser", level, seconds), false);
        const r = defend(power, dir, SANDBOX_POWERS[power].integrityDamage * intensityFactor(level) * seconds);
        if (r && r.outcome !== "surface") return power === "laser" ? chargeLaser() : undefined;
        scale = r?.scale ?? 1;
      }
      const killed = strikeSurface(dir, radius, 1 - Math.pow(1 - perSecond, seconds), power === "laser" ? "burn" : power === "black_hole" ? "pull" : "melt");
      record({
        type: "SUSTAINED", id, power, seconds, intensity: level,
        target: { dir, uv }, surface: api.classifySurface(uv), at: api.stats().simTime, killed, scale,
      });
      chargeLaser();
      function chargeLaser() {
        if (!(live.current.conquest && power === "laser")) return;
        const after = cqDispatch({ type: "SPEND", amount: seconds * laserCostPerSecond(level) });
        if (after.energy <= 0.05) {
          api!.laserStop();
          setToast((t) => ({ msg: "Out of energy — the beam cuts out.", n: (t?.n ?? 0) + 1 }));
        }
      }
      // (Conquest: the laser pays per second of fire — chargeLaser above — and cuts out when the energy is gone.)
    },
    [strikeSurface, record, cqDispatch, defend],
  );

  const runAction = useCallback(
    (a: PowerAction): string | null => {
      const api = apiRef.current;
      if (!api) return "The planet is still loading.";
      const id = newId();
      const p = SANDBOX_POWERS[a.power];
      const { dir, uv } = a.target;
      const at = () => api.stats().simTime;
      switch (a.power) {
        case "asteroid": {
          const surface = api.classifySurface(uv);
          const r = p.craterRadius * (0.7 + 0.15 * a.intensity);
          rawById.current.set(id, p.integrityDamage * intensityFactor(a.intensity));
          const ok = api.launchAsteroid(id, dir, r, (e) => {
            if (e.outcome !== "surface") return; // stopped by a defence: no crater, no damage
            const killed = strikeSurface(dir, r, Math.min(0.9, 0.55 + 0.1 * a.intensity), "crush"); // the crater and its blast ring
            record({ type: "IMPACT", id, power: "asteroid", target: a.target, surface, at: at(), intensity: a.intensity, killed, scale: e.scale });
          });
          if (!ok) rawById.current.delete(id);
          return ok ? null : "Too many asteroids in flight — wait a moment.";
        }
        case "meteor_shower": {
          const plan = planMeteorShower(a.target, a.intensity, Math.floor(Math.random() * 2 ** 31));
          plan.forEach((_, i) => rawById.current.set(`${id}-${i}`, p.integrityDamage * intensityFactor(a.intensity)));
          api.launchShower(id, plan, p.craterRadius, (i, _dir, e) => {
            if (e.outcome !== "surface") return;
            const m = plan[i];
            const killed = strikeSurface(m.target.dir, p.craterRadius, 0.35 + 0.1 * a.intensity, "crush");
            record({
              type: "IMPACT", id: `${id}-${i}`, power: "meteor_shower", target: m.target,
              surface: api.classifySurface(m.target.uv), at: at(), intensity: a.intensity, killed, scale: e.scale,
            });
          });
          return null;
        }
        case "freeze": {
          api.freeze(dir, freezeRadius(a.intensity)); // the 3D layer reads the shield state before the hit below drains it
          const fr = defend("freeze", dir, p.integrityDamage * intensityFactor(a.intensity));
          if (fr && fr.outcome !== "surface") return null; // the cold hit the shield (its weakness)
          const killed = strikeSurface(dir, freezeRadius(a.intensity), 0.15 + 0.05 * a.intensity, "freeze"); // flash-frozen
          record({ type: "IMPACT", id, power: "freeze", target: a.target, surface: api.classifySurface(uv), at: at(), intensity: a.intensity, killed, scale: fr?.scale ?? 1 });
          return null;
        }
        case "black_hole":
          return api.startBlackHole({ id, dir, intensity: a.intensity, duration: a.duration!, onSustain: sustain(id, "black_hole", a.intensity) })
            ? null
            : "A black hole is already active.";
        case "core_meltdown":
          return api.startMeltdown({ id, dir, intensity: a.intensity, duration: a.duration!, onSustain: sustain(id, "core_meltdown", a.intensity) })
            ? null
            : "A meltdown is already in progress.";
        case "laser": {
          // Command form (future AI): fire at a fixed point for the given duration.
          const ok = api.laserStart({ id, dir, intensity: a.intensity, maxSeconds: a.duration!, onSustain: sustain(id, "laser", a.intensity) });
          return ok ? null : "The laser cannot fire right now.";
        }
      }
    },
    [sustain, strikeSurface, record, defend],
  );

  /** Conquest gate in front of runAction: the attempt must be running and the power affordable. */
  const tryRun = useCallback(
    (a: PowerAction): string | null => {
      if (!live.current.conquest) return runAction(a);
      const c = cqRef.current;
      if (c.status !== "playing") return "Press Begin to start the attempt.";
      const hold = SANDBOX_POWERS[a.power].interaction === "hold";
      const need = `Not enough energy — ${SANDBOX_POWERS[a.power].name} needs ${hold ? `${laserCostPerSecond(a.intensity)}/s` : energyCost(a.power, a.intensity)}.`;
      if (hold) {
        // the laser drains per second while it fires (SPEND in sustain); here it only needs a quarter-second's worth
        if (!canAfford(c, laserCostPerSecond(a.intensity) * 0.25)) return need;
        const e = runAction(a);
        if (!e && defRef.current) defRef.current = registerUse(defRef.current, a.power, a.target.dir, simNow(), 0); // resistance builds per second of fire
        return e;
      }
      // atomic: charge first (refused if not affordable), launch, refund if the launch itself was refused
      const cost = energyCost(a.power, a.intensity);
      if (cqDispatch({ type: "CHARGE", amount: cost }) === c) return need;
      // adaptive resistance and counters register BEFORE the effect lands (a freeze breaks a heat sink first)
      const prevDef = defRef.current;
      if (prevDef) defRef.current = registerUse(prevDef, a.power, a.target.dir, simNow(), potentialDamage(a.power, a.intensity, a.duration ?? undefined));
      const err = runAction(a);
      if (err) {
        cqDispatch({ type: "REFUND", amount: cost });
        defRef.current = prevDef; // nothing launched: nothing learned
      }
      return err;
    },
    [runAction, cqDispatch],
  );

  const onSurfaceTap = useCallback(
    (hit: SurfaceHit) => {
      audio.unlock();
      const { selected: power, intensity: lv, destroyed } = live.current;
      if (SANDBOX_POWERS[power].interaction === "hold") return say("Switch to ⌖ Attack mode, then hold and drag to fire.");
      const check = validateAction({ power, target: { dir: hit.dir, uv: hit.uv }, intensity: lv[power] }, { destroyed });
      if (!check.ok) {
        audio.ui("deny");
        return say(check.error);
      }
      const err = tryRun(check.action);
      if (err) {
        audio.ui("deny");
        say(err);
      }
    },
    [audio, tryRun, say],
  );

  // Laser: hold-and-drag in attack mode. Stable identity so re-renders never interrupt a held beam.
  const onAim: AimHandler = useCallback(
    (phase, hit) => {
      const api = apiRef.current;
      if (!api) return;
      if (phase === "end") {
        api.laserStop();
        setFiring(false);
        return;
      }
      if (phase === "move") return api.laserAim(hit ? hit.dir : null);
      audio.unlock();
      const { intensity: lv, destroyed } = live.current;
      if (!hit) return;
      const check = validateAction({ power: "laser", target: { dir: hit.dir, uv: hit.uv }, intensity: lv.laser }, { destroyed });
      if (!check.ok) return say(check.error);
      const isCq = live.current.conquest;
      const c = cqRef.current;
      if (isCq && c.status !== "playing") return say("Press Begin to start the attempt.");
      if (isCq && !canAfford(c, laserCostPerSecond(check.action.intensity) * 0.25)) {
        audio.ui("deny");
        return say(`Not enough energy — the laser needs ${laserCostPerSecond(check.action.intensity)}/s.`);
      }
      const id = newId();
      if (isCq && defRef.current) defRef.current = registerUse(defRef.current, "laser", hit.dir, simNow(), 0);
      const ok = api.laserStart({
        id, dir: hit.dir, intensity: check.action.intensity,
        maxSeconds: SANDBOX_POWERS.laser.duration!.max,
        onSustain: sustain(id, "laser", check.action.intensity),
        onEnd: (reason) => {
          setFiring(false);
          if (reason === "overheat") say("Laser overheated — release and hold again.");
        },
      });
      if (ok) setFiring(true);
    },
    [audio, say, sustain],
  );

  const aimEnabled = holdPower && aimMode === "attack" && !paused && !sim.destroyed;

  // ---------- side effects that keep visuals/audio in sync with state ----------
  useEffect(() => {
    apiRef.current?.setIntegrity(sim.integrity);
  }, [sim.integrity]);

  useEffect(() => {
    if (!sim.destroyed || destroyTriggered.current) return;
    destroyTriggered.current = true; // the sequence plays exactly once per planet
    apiRef.current?.destroy();
    const at = apiRef.current?.stats().simTime ?? 0;
    const win = setTimeout(() => {
      const c = cqRef.current;
      if (!live.current.conquest || c.status !== "playing") return;
      setNewBest(recordWin(resultFor(c, at)).newBest); // personal records (browser storage)
      cqDispatch({ type: "WIN", at });
    }, 0);
    const t = setTimeout(() => setShowDestroyed(true), DESTROYED_OVERLAY_DELAY_MS);
    return () => {
      clearTimeout(win);
      clearTimeout(t);
    };
  }, [sim.destroyed, cqDispatch]);

  // Conquest lose condition: planet alive, nothing still in flight or burning, and not even the
  // cheapest attack is affordable. Checked twice a second (never per frame); must hold for 1.5 s.
  useEffect(() => {
    if (!conquest || cq.status !== "playing") return;
    let strikes = 0;
    const t = setInterval(() => {
      const api = apiRef.current;
      if (!api) return;
      const s = api.stats();
      const active = s.asteroids > 0 || s.pendingMeteors > 0 || s.laser || s.blackHole || s.meltdown;
      strikes = isOutOfOptions(cqRef.current, !live.current.destroyed, active) ? strikes + 1 : 0;
      if (strikes >= 3) cqDispatch({ type: "FAIL", at: s.simTime });
    }, 500);
    return () => clearInterval(t);
  }, [conquest, cq.status, cqDispatch]);

  // Conquest defences tick 4× a second while an attempt runs: regeneration, resistance decay, ability expiry
  // and the SCRIPTED director (deterministic rules, not AI). New events become short toasts.
  const defSeq = useRef(0);
  useEffect(() => {
    if (!conquest || cq.status !== "playing") return;
    defSeq.current = defRef.current?.seq ?? 0;
    const t = setInterval(() => {
      const d0 = defRef.current;
      const api = apiRef.current;
      if (!d0 || !api) return;
      const d = stepDefence(d0, api.stats().simTime);
      defRef.current = d;
      for (const e of d.events) {
        if (e.seq <= defSeq.current) continue;
        if (e.type === "ability") say(`${DEFENCES[e.id].name} · ${ABILITY_HINT[e.id] ?? ""}`.replace(/ · $/, ""));
        else if (e.type === "countered") say(`${DEFENCES[e.id].name} broken.`);
        else if (e.type === "shield_collapse") say("Shield down.");
        else if (e.type === "shield_restore") say(e.source === "regen" ? "Shield regenerating." : "Shield recharged.");
        else if (e.type === "satellite_destroyed") say(`Satellite destroyed · ${aliveSatellites(d)} left.`);
      }
      defSeq.current = d.seq;
      setDefHud(defenceSummary(d));
    }, 250);
    return () => clearInterval(t);
  }, [conquest, cq.status, say]);

  useEffect(() => {
    audio.setVolume(settings.volume, settings.muted);
  }, [audio, settings.volume, settings.muted]);

  useEffect(() => {
    apiRef.current?.setFxSettings({ shake: settings.shake, flash: settings.flash });
  });

  useEffect(() => {
    audio.setPaused(paused);
    if (paused) {
      apiRef.current?.laserStop(); // the laser never keeps firing through a pause
    }
  }, [audio, paused]);

  useEffect(() => () => audio.dispose(), [audio]);

  // ---------- UI actions ----------
  const reset = (silent = false) => {
    if (target === "kalpa" && city) {
      apiRef.current?.reset();
      audio.stopAll();
      city.reset();
      setCityStatus(cityStatusOf(city));
      strikeReport.current = { key: "", hit: 0, collapsed: 0, strikes: 0, t: 0 };
      setStrikeInfo(null);
      setFiring(false);
      if (!silent) say("Sector restored.");
      return;
    }
    apiRef.current?.reset();
    audio.stopAll();
    people.reset();
    defRef.current = null;
    rawById.current.clear();
    setDefHud(null);
    strikeReport.current = { key: "", hit: 0, collapsed: 0, strikes: 0, t: 0 };
    setStrikeInfo(null);
    dispatch({ type: "RESET" });
    destroyTriggered.current = false;
    setShowDestroyed(false);
    setFiring(false);
    setConfirmQuit(false);
    if (!silent) say("Planet restored.");
  };

  // ---------- target: Earth or the Kalpa Sector (Free Destruction) ----------
  const chooseTarget = (id: TargetId) => {
    setPlanetMenu(false);
    if (id === target || conquest) return;
    apiRef.current?.laserStop();
    audio.stopAll();
    setFiring(false);
    setStrikeInfo(null);
    strikeReport.current = { key: "", hit: 0, collapsed: 0, strikes: 0, t: 0 };
    if (id === "kalpa" && !city) {
      const m = new CityModel(sectorLayout());
      setCity(m);
      setCityStatus(cityStatusOf(m));
    }
    setTarget(id);
    say(id === "kalpa" ? "Kalpa Sector — Aurora Institute." : "Earth.");
  };

  const chooseRef = useRef<(id: TargetId) => void>(() => {});
  useEffect(() => {
    chooseRef.current = chooseTarget;
  });

  // ---------- Conquest flow ----------
  const beginAttempt = () => {
    audio.unlock();
    audio.ui("select");
    reset(true); // every attempt starts on an untouched planet
    const at = apiRef.current?.stats().simTime ?? 0;
    cqDispatch({ type: "BEGIN", at });
    defRef.current = initialDefence(cqRef.current.level, at); // levels 2–3: full shield, satellites, no resistance
    setDefHud(defRef.current ? defenceSummary(defRef.current) : null);
  };
  const retryLevel = () => {
    reset(true);
    setNewBest(false);
    cqDispatch({ type: "RETRY" });
  };
  const nextLevel = () => {
    reset(true);
    setNewBest(false);
    cqDispatch({ type: "NEXT_LEVEL" });
  };
  const selectLevel = (level: LevelId) => cqDispatch({ type: "SELECT_LEVEL", level });
  const restartCampaign = () => {
    reset(true);
    setNewBest(false);
    cqDispatch({ type: "RESTART_CAMPAIGN" });
  };
  const giveUp = () => {
    if (!confirmQuit) {
      setConfirmQuit(true);
      return say("Tap the flag again to abandon — costs a life.");
    }
    setConfirmQuit(false);
    apiRef.current?.laserStop();
    cqDispatch({ type: "FAIL", at: apiRef.current?.stats().simTime ?? 0 });
  };

  const selectPower = (id: SandboxPowerId) => {
    audio.unlock();
    const p = SANDBOX_POWERS[id];
    if (!p.implemented) {
      audio.ui("deny");
      return say(`${p.name} is not available yet.`);
    }
    audio.ui("select");
    apiRef.current?.laserStop();
    setSelected(id);
    if (p.interaction === "hold") {
      setAimMode("attack");
      say("Hold and drag across the planet to fire.");
    }
  };

  const toggleQuality = () => {
    // The 3D stage is rebuilt for the new quality level. Permanent damage lives in `grid` and in the
    // simulation, so the planet keeps every crater; only effects in progress (beam, black hole,
    // meltdown, meteors still in flight) are stopped.
    apiRef.current?.laserStop();
    apiRef.current = null;
    audio.stopAll();
    setQuality(quality === "high" ? "low" : "high");
    say("Graphics updated. Damage kept.");
  };

  // Dev-only debug hook used for automated browser checks (never in production builds).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__godmodeSandbox = {
      sim: () => sim,
      scene: () => apiRef.current?.stats() ?? null,
      damage: () => grid.stats(),
      damageAt: (dir: Vec3) => grid.sample(dir),
      holdSpin: (hold: boolean) => setSpin(!hold),
      /** Steer an active laser exactly as a pointer drag does (onAim → laserAim). */
      laserAim: (dir: Vec3 | null) => apiRef.current?.laserAim(dir),
      /** Surface target facing the camera, offset by degrees (for repeatable screenshots). */
      facing: (dLat = 0, dLon = 0) => {
        const dir = apiRef.current?.facing(dLat, dLon);
        return dir ? { dir, uv: dirToUv(dir) } : null;
      },
      audio: () => ({ state: audio.state, loops: audio.activeLoops, played: { ...audio.played } }),
      /** Same validated path the future AI will use. */
      act: (input: unknown) => {
        const c = validateAction(input, { destroyed: sim.destroyed });
        return c.ok ? (tryRun(c.action) ?? "ok") : c.error;
      },
      conquest: () => cqRef.current,
      /** Conquest defences: compact summary + recent events (levels 2–3). */
      defence: () => (defRef.current ? { ...defenceSummary(defRef.current), events: defRef.current.events.slice(-8), seq: defRef.current.seq } : null),
      /** Dev only: let the defences choose an ability now (same validation an AI would go through). */
      defenceChoose: (id: string) => {
        const d = defRef.current;
        if (!d) return "no defences";
        const r = applyDefenceChoice(d, id, simNow(), "scripted");
        if (r.ok) defRef.current = r.state;
        return r.ok ? "ok" : r.error;
      },
      people: () => ({ alive: people.alive }),
      strike: () => strikeInfo,
      target: () => target,
      chooseTarget: (id: TargetId) => chooseRef.current(id),
      city: () => (city ? cityStatusOf(city) : null),
      /** A city target in metres from the Aurora Institute (x east, z south), for act(). */
      cityTarget: (x: number, z: number) => cityTarget(x, z),
    };
  }, [sim, audio, tryRun, grid, people, strikeInfo, target, city]);

  // Sound on phones: iOS only lets audio start from touchend / click / key events (not pointerdown),
  // and a home-screen web app returning from the background needs its audio resumed.
  useEffect(() => {
    const unlock = () => audio.unlock();
    const opts = { capture: true, passive: true } as const;
    const events = ["touchend", "click", "keydown"] as const;
    events.forEach((e) => document.addEventListener(e, unlock, opts));
    const onVisible = () => document.visibilityState === "visible" && audio.wake();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      events.forEach((e) => document.removeEventListener(e, unlock, opts));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [audio]);

  // Debug panel: only with ?debug=1 in the address bar. Never part of the default player UI.
  useEffect(() => {
    const t = setTimeout(() => setDebug(new URLSearchParams(window.location.search).get("debug") === "1"), 0);
    return () => clearTimeout(t);
  }, []);

  // Deterministic calibration scenario for the debug panel: fixed targets, same validated path as players.
  const runScenario = useCallback(() => {
    const steps: { power: SandboxPowerId; lat: number; lon: number; intensity: number }[] = [
      { power: "asteroid", lat: 15, lon: -20, intensity: 3 },
      { power: "asteroid", lat: 15, lon: -20, intensity: 3 },
      { power: "asteroid", lat: 15, lon: -20, intensity: 3 },
      { power: "meteor_shower", lat: -10, lon: -45, intensity: 2 },
      { power: "freeze", lat: 35, lon: -55, intensity: 2 },
    ];
    steps.forEach((st, i) =>
      setTimeout(() => {
        const c = validateAction({ power: st.power, target: targetFromLatLon(st.lat, st.lon), intensity: st.intensity }, { destroyed: live.current.destroyed });
        if (c.ok) runAction(c.action);
      }, i * 700),
    );
  }, [runAction]);
  const sceneStats = useCallback(() => apiRef.current?.stats() ?? null, []);
  const getDefence = useCallback(() => defRef.current, []);
  const getDestroyed = useCallback(() => live.current.destroyed, []);

  const level = intensity[selected];
  const lastRegion = sim.regions.length ? sim.regions[sim.regions.length - 1] : null;
  const lastHit = lastRegion ? uvToLatLon(lastRegion.target.uv) : null;
  const isCity = target === "kalpa" && !!city;
  const shownIntegrity = isCity ? cityStatus.integrity : sim.integrity;
  const integrityTone = shownIntegrity > 50 ? "var(--gm-text)" : shownIntegrity > 20 ? "var(--gm-warn)" : "var(--gm-alert)";
  const cqDef = CONQUEST_LEVELS[cq.level];
  const showTutorial = !tutorialDone && !debug && (!conquest || cq.status === "playing") && !sim.destroyed;
  const selectedCost = holdPower ? laserCostPerSecond(level) : energyCost(selected, level);
  const canPay = (id: SandboxPowerId) =>
    cq.energy + 1e-9 >= (SANDBOX_POWERS[id].interaction === "hold" ? laserCostPerSecond(intensity[id]) * 0.25 : energyCost(id, intensity[id]));

  return (
    <main className="gm-app fixed inset-0 overflow-hidden bg-[var(--gm-bg)] text-[var(--gm-text)]" onPointerDownCapture={() => audio.unlock()}>
      {/* The planet is the interface. Everything else floats, small, at the edges.
          A new Conquest world fades up from the dark (the stage is rebuilt for it). */}
      <div key={planetKind} className={`absolute inset-0 ${conquest && planetKind !== "earth" ? "gm-world-in" : ""}`}>
        {isCity ? (
          <CityStage
            key={`city-${quality}`}
            quality={quality}
            model={city!}
            timeScale={timeScale}
            recenterToken={recenterToken}
            onSurfaceTap={onSurfaceTap}
            onReady={onReady}
            onAim={aimEnabled ? onAim : null}
            onFx={onFx}
            bloom={settings.bloom}
          />
        ) : (
          <SandboxStage
            key={`${quality}-${planetKind}`}
            planet={planetKind}
            level={conquest ? cq.level : 1}
            getDefence={getDefence}
            getTime={simNow}
            getDestroyed={getDestroyed}
            quality={quality}
            grid={grid}
            spin={spin}
            timeScale={timeScale}
            recenterToken={recenterToken}
            onSurfaceTap={onSurfaceTap}
            onReady={onReady}
            onAim={aimEnabled ? onAim : null}
            onFx={onFx}
            bloom={settings.bloom}
          />
        )}
      </div>

      {debug && (
        <div className="pointer-events-none absolute left-2 top-28 z-30">
          <DamageDebugPanel grid={grid} stats={sceneStats} segments={QUALITY_PRESETS[quality].surfaceSegments} onScenario={runScenario} spin={spin} onToggleSpin={() => setSpin((v) => !v)} />
        </div>
      )}

      {/* ---------- top: navigation + vital telemetry ---------- */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 px-3 pt-[max(10px,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
        <Link href="/" className="gm-icon-btn gm-surface" aria-label="Home">
          <Icon name="back" size={20} />
        </Link>

        <div className="gm-fade flex min-w-0 items-start gap-3 pt-1 sm:gap-8" aria-label="Telemetry">
          {conquest && (
            <div className="hidden sm:block">
              <div className="gm-label">Mission {String(cq.level).padStart(2, "0")}</div>
              <div className="mt-1.5"><Lives lives={cq.lives} /></div>
            </div>
          )}
          <div className="w-[7.25rem] sm:w-32">
            <div className="flex items-baseline justify-between gap-2">
              <span className="gm-label">{isCity ? "Structure" : "Integrity"}</span>
              <span className="gm-value text-[12px]" style={{ color: integrityTone }}>{shownIntegrity.toFixed(1)}</span>
            </div>
            <div className="mt-1.5"><Meter value={shownIntegrity} label={isCity ? "Structural integrity: share of building volume standing" : "Planet integrity"} tone={integrityTone} /></div>
          </div>
          {conquest ? (
            <div className="w-[7.25rem] sm:w-32">
              <div className="flex items-baseline justify-between">
                <span className="gm-label">Energy</span>
                <span className="gm-value text-[12px] text-[var(--gm-accent)]">{Math.floor(cq.energy)}</span>
              </div>
              <div className="mt-1.5"><Meter value={cq.energy} max={cqDef.energy} label="Cosmic energy" tone="var(--gm-accent)" /></div>
            </div>
          ) : null}
          {conquest && defHud && (
            <div className="hidden w-28 sm:block">
              <div className="flex items-baseline justify-between gap-2">
                <span className="gm-label">Shield</span>
                <span className="gm-value text-[12px]" style={{ color: SHIELD_TONE }}>{Math.round(defHud.shield)}</span>
              </div>
              <div className="mt-1.5"><Meter value={defHud.shield} label="Planetary shield" tone={SHIELD_TONE} /></div>
            </div>
          )}
          {conquest ? null : (
            isCity ? (
              <div className="w-[5.5rem] sm:w-28">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="gm-label">Roads</span>
                  <span className="gm-value text-[12px]">{cityStatus.infrastructure.toFixed(1)}</span>
                </div>
                <div className="mt-1.5"><Meter value={cityStatus.infrastructure} label="Infrastructure integrity: road and street network usable" tone="var(--gm-accent)" /></div>
              </div>
            ) : (
              <div className="w-[5.5rem] sm:w-28">
                <div className="gm-label whitespace-nowrap">Population</div>
                <div className="gm-value mt-1 text-[12px]" aria-label="Simulated population">{formatPopulation(sim.population)}</div>
              </div>
            )
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!conquest && (
            <button type="button" className="gm-icon-btn gm-surface" onClick={() => setPlanetMenu(true)} aria-label="Targets">
              <Icon name="planet" size={20} />
            </button>
          )}
          <button type="button" className="gm-icon-btn gm-surface" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <Icon name={settings.muted ? "mute" : "settings"} size={20} />
          </button>
        </div>
      </header>
      {conquest && (
        <div className="pointer-events-none absolute inset-x-0 top-[max(62px,calc(env(safe-area-inset-top)+52px))] z-10 flex items-center justify-center gap-4 sm:hidden">
          <Lives lives={cq.lives} />
          {defHud && (
            <div className="w-16" aria-label={`Shield ${Math.round(defHud.shield)} percent`}>
              <Meter value={defHud.shield} label="Planetary shield" tone={SHIELD_TONE} />
            </div>
          )}
        </div>
      )}
      {conquest && defHud && cq.status === "playing" && <DefenceStatus hud={defHud} />}

      {/* strike readout: the struck region or city place, and the structural damage done (no casualty figures) */}
      {strikeInfo && (
        <div
          key={strikeInfo.name}
          className={`gm-fade pointer-events-none absolute inset-x-0 z-10 flex justify-center ${
            conquest && defHud && cq.status === "playing"
              ? "top-[max(112px,calc(env(safe-area-inset-top)+102px))] sm:top-[100px]"
              : "top-[max(84px,calc(env(safe-area-inset-top)+74px))] sm:top-[92px]"
          }`}
          aria-live="polite"
        >
          <div className="flex items-baseline gap-3 text-center">
            <span className="gm-label text-white/80">{strikeInfo.name}</span>
            <span className="gm-value text-[12px] text-[var(--gm-alert)]">{strikeInfo.main}</span>
            {strikeInfo.sub && <span className="gm-value text-[11px] text-[var(--gm-faint)]">{strikeInfo.sub}</span>}
          </div>
        </div>
      )}

      {/* ---------- right rail: time and camera ---------- */}
      <div className="gm-surface pointer-events-auto absolute right-3 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-0.5 rounded-full p-1 sm:right-6">
        <button type="button" className="gm-icon-btn" onClick={() => setRecenterToken((t) => t + 1)} aria-label="Re-centre camera" title="Re-centre">
          <Icon name="recenter" size={20} />
        </button>
        <button type="button" className="gm-icon-btn" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Resume" : "Pause"} title={paused ? "Resume" : "Pause"}>
          <Icon name={paused ? "play" : "pause"} size={20} />
        </button>
        <button type="button" className="gm-icon-btn" onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)} aria-label={`Simulation speed ${SPEEDS[speedIdx]}x`} title="Time scale">
          <span className="gm-value text-[12px]">{SPEEDS[speedIdx]}×</span>
        </button>
        {conquest ? (
          cq.status === "playing" && (
            <button type="button" className={`gm-icon-btn ${confirmQuit ? "text-[var(--gm-alert)]" : ""}`} onClick={giveUp} aria-label="Abandon attempt" title="Abandon attempt">
              <Icon name="flag" size={20} />
            </button>
          )
        ) : (
          <button type="button" className="gm-icon-btn" onClick={() => reset()} aria-label="Reset planet" title="Restore planet">
            <Icon name="reset" size={20} />
          </button>
        )}
      </div>

      {/* ---------- lower left: mission telemetry (larger screens) ---------- */}
      <div className="pointer-events-none absolute bottom-[max(24px,env(safe-area-inset-bottom))] left-6 z-10 hidden gap-7 lg:flex">
        <MissionClock api={apiRef} paused={paused} />
        {isCity ? (
          <>
            <Readout label="Zone" value="Kalpa Sector" />
            <Readout label="Damaged" value={`${cityStatus.damaged.toLocaleString("en-US")} / ${cityStatus.buildings.toLocaleString("en-US")}`} />
            <Readout label="Collapsed" value={cityStatus.collapsed.toLocaleString("en-US")} />
            <Readout label="Strikes" value={String(cityStatus.strikes)} />
          </>
        ) : (
          <>
            <Readout label="Last impact" value={lastHit ? formatCoord(lastHit.lat, lastHit.lon) : "—"} />
            <Readout label="Strikes" value={String(sim.impacts)} />
          </>
        )}
      </div>

      {paused && (
        <div className="pointer-events-none absolute inset-x-0 top-[38%] z-10 text-center">
          <span className="gm-label gm-pulse text-[11px] text-white/70">Paused</span>
        </div>
      )}

      {showTutorial && <Tutorial strikes={sim.impacts + Math.floor(sim.sustainedSeconds)} selected={selected} />}

      {/* ---------- results ---------- */}
      {conquest && (
        <ConquestPanels
          cq={cq}
          progress={progress}
          showResult={showDestroyed}
          newBest={newBest}
          onBegin={beginAttempt}
          onRetry={retryLevel}
          onNext={nextLevel}
          onSelectLevel={selectLevel}
          onRestartCampaign={restartCampaign}
        />
      )}
      {!conquest && showDestroyed && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
          <div className="gm-surface gm-rise pointer-events-auto w-full max-w-[340px] rounded-[28px] px-7 py-7 text-center">
            <div className="gm-label text-[var(--gm-alert)]">Target destroyed</div>
            <h2 className="mt-2 text-[26px] font-light tracking-tight text-white">Earth is gone.</h2>
            <div className="mt-6 grid grid-cols-3 gap-2">
              <Readout label="Strikes" value={String(sim.impacts)} />
              <Readout label="Beam" value={`${Math.round(sim.sustainedSeconds)}`} unit="s" />
              <Readout label="Life" value="0" />
            </div>
            <button type="button" onClick={() => reset()} className="gm-primary gm-focus mt-7 w-full">
              <Icon name="reset" size={18} /> Restore planet
            </button>
          </div>
        </div>
      )}

      {/* ---------- bottom: power + dock (thumb zone) ---------- */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-6">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
          <p className="min-h-7 text-center" aria-live="polite">
            {toast && (
              <span key={toast.n} className="gm-surface gm-rise inline-block rounded-full px-4 py-1.5 text-[13px] text-white">
                {toast.msg}
              </span>
            )}
          </p>

          <div className={`gm-surface pointer-events-auto flex items-center gap-1 rounded-full py-1 pl-4 pr-1 transition-shadow ${firing ? "shadow-[0_0_0_1px_#ff3d71,0_0_24px_#ff3d7155]" : ""}`}>
            <span className="text-[13px] font-medium text-white">{def.name}</span>
            {conquest && (
              <span className={`gm-value ml-2 flex items-center gap-0.5 text-[12px] ${canPay(selected) ? "text-[var(--gm-accent)]" : "text-[var(--gm-alert)]"}`}>
                <Icon name="bolt" size={11} />
                {selectedCost}
                {holdPower && <span className="text-[10px] text-[var(--gm-faint)]">/s</span>}
              </span>
            )}
            <span className="mx-2 h-4 w-px bg-white/12" />
            <span className="flex items-center" role="group" aria-label="Intensity">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    audio.ui("toggle");
                    setIntensity((cur) => ({ ...cur, [selected]: n }));
                  }}
                  aria-label={`Intensity ${n}`}
                  aria-pressed={level === n}
                  className="flex h-10 w-7 items-center justify-center"
                >
                  <span
                    className={`block w-[3px] rounded-full transition-all duration-300 ${n <= level ? "bg-white" : "bg-white/20"}`}
                    style={{ height: 6 + n * 4 }}
                  />
                </button>
              ))}
            </span>
            {holdPower && (
              <>
                <span className="mx-1 h-4 w-px bg-white/12" />
                {(["attack", "rotate"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      audio.ui("toggle");
                      apiRef.current?.laserStop();
                      setAimMode(m);
                    }}
                    aria-pressed={aimMode === m}
                    aria-label={m === "attack" ? "Aim mode: drag to fire" : "Rotate mode: drag to turn the planet"}
                    title={m === "attack" ? "Aim" : "Rotate"}
                    className={`gm-icon-btn h-10 w-10 ${aimMode === m ? "text-[var(--gm-accent)]" : "text-[var(--gm-faint)]"}`}
                  >
                    <Icon name={m === "attack" ? "target" : "orbit"} size={19} />
                  </button>
                ))}
              </>
            )}
          </div>

          <PowerDock
            selected={selected}
            onSelect={selectPower}
            affordable={conquest ? canPay : undefined}
            resist={conquest && defHud ? defHud.resist : undefined}
            onForge={conquest ? undefined : () => setForgeOpen(true)}
          />
        </div>
      </div>

      {/* ---------- sheets ---------- */}
      {planetMenu && <PlanetPicker current={target} onSelect={chooseTarget} onClose={() => setPlanetMenu(false)} />}
      {forgeOpen && <AiCommandPanel onClose={() => setForgeOpen(false)} />}
      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          quality={quality}
          onChange={updateSettings}
          onQuality={toggleQuality}
          onTutorial={() => {
            setSettingsOpen(false);
            setTutorialDone(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
}

/** Mission elapsed time in simulation seconds (respects pause and time scale). Polled twice a second. */
function MissionClock({ api, paused }: { api: React.RefObject<SandboxSceneApi | null>; paused: boolean }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT(api.current?.stats().simTime ?? 0), 500);
    return () => clearInterval(id);
  }, [api]);
  return <Readout label={paused ? "Holding" : "Mission time"} value={formatClock(t)} />;
}

/**
 * Compact defence telemetry (Conquest levels 2–3): active planetary abilities with seconds left, orbital
 * satellites still alive, and a permanent label that these defences are scripted rules, not AI.
 */
function DefenceStatus({ hud }: { hud: ReturnType<typeof defenceSummary> }) {
  const sats = hud.level === 3 ? 4 : 0;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[max(84px,calc(env(safe-area-inset-top)+74px))] z-10 flex justify-center px-3 sm:top-[72px]">
      <div className="flex max-w-full items-center gap-2.5 sm:gap-3" aria-label="Planetary defences">
        {hud.active.map((a) => (
          <span key={a.id} className="gm-label gm-pulse rounded-full px-2 py-0.5 text-[10px] text-white shadow-[inset_0_0_0_1px_rgb(143_227_255/0.45)]">
            {ABILITY_SHORT[a.id] ?? DEFENCES[a.id].name} {Math.ceil(a.left)}
          </span>
        ))}
        {sats > 0 && (
          <span className="flex items-center gap-1" aria-label={`${hud.satellites} of ${sats} satellites`} title="Orbital satellites">
            {Array.from({ length: sats }, (_, i) => (
              <span key={i} className={`h-1.5 w-1.5 rotate-45 ${i < hud.satellites ? "bg-[#7dffb0]" : "bg-white/15"}`} />
            ))}
          </span>
        )}
        <span className="gm-label whitespace-nowrap text-[9px] text-[var(--gm-faint)]" title="Deterministic rules, not AI">
          Scripted<span className="hidden sm:inline"> defences</span>
        </span>
      </div>
    </div>
  );
}
