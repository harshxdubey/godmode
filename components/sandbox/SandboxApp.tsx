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
import { dirToUv, targetFromLatLon, type Vec3 } from "@/sandbox/geo";
import { SANDBOX_POWERS, freezeRadius, type PowerCategory, type SandboxPowerId } from "@/sandbox/registry";
import { PlanetDamage } from "@/sandbox/planetDamage";
import { formatPopulation, initialSandboxState, sandboxReducer } from "@/sandbox/state";
import { recordWin, useConquestProgress } from "@/lib/conquestProgress";
import {
  CONQUEST_LEVELS, canAfford, conquestReducer, energyCost, initialConquest, isOutOfOptions, laserCostPerSecond, resultFor,
  type LevelId,
} from "@/sandbox/conquest";
import { ConquestPanels, Lives } from "./ConquestPanels";
import { DamageDebugPanel } from "./DamageDebugPanel";
import { AiCommandPanel } from "./AiCommandPanel";
import { PowerIcon } from "./PowerIcon";
import { PowerToolbar } from "./PowerToolbar";
import { SettingsPanel } from "./SettingsPanel";

const SandboxStage = dynamic(() => import("./SandboxStage"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center text-[11px] uppercase tracking-[0.3em] text-slate-500">
      Loading planet…
    </div>
  ),
});

const SPEEDS = [0.5, 1, 2] as const;
const DESTROYED_OVERLAY_DELAY_MS = 4200;

const hudBtn =
  "pointer-events-auto flex h-10 min-w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 px-3 text-sm text-slate-200 backdrop-blur-sm transition hover:border-white/40 active:scale-95";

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
  const [cq, cqDispatch] = useReducer(conquestReducer, undefined, () => initialConquest(1));
  const progress = useConquestProgress();
  const [newBest, setNewBest] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [selected, setSelected] = useState<SandboxPowerId>("asteroid");
  const [intensity, setIntensity] = useState(DEFAULT_INTENSITY);
  const [openCategory, setOpenCategory] = useState<PowerCategory | null>("cosmic");
  const [aimMode, setAimMode] = useState<"attack" | "rotate">("attack");
  const [paused, setPaused] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [recenterToken, setRecenterToken] = useState(0);
  const [planetMenu, setPlanetMenu] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; n: number } | null>(null);
  const [seenImpacts, setSeenImpacts] = useState(0);
  const [showDestroyed, setShowDestroyed] = useState(false);
  const [firing, setFiring] = useState(false);
  const quality = useQuality();
  const settings = useSandboxSettings();
  const [audio] = useState(() => new SandboxAudio());
  // Canonical permanent planet damage: owned here (not by the 3D stage) so it survives quality changes.
  const [grid] = useState(() => new PlanetDamage());
  const [debug, setDebug] = useState(false);
  const [spin, setSpin] = useState(true);
  const apiRef = useRef<SandboxSceneApi | null>(null);
  const destroyTriggered = useRef(false);
  // latest values for stable callbacks (updated after render, read only in handlers)
  const live = useRef({ selected, intensity, destroyed: false, integrity: 100, cq, conquest });

  const def = SANDBOX_POWERS[selected];
  const holdPower = def.interaction === "hold";
  const timeScale = paused ? 0 : SPEEDS[speedIdx];

  useEffect(() => {
    live.current = { selected, intensity, destroyed: sim.destroyed, integrity: sim.integrity, cq, conquest };
  }, [selected, intensity, sim.destroyed, sim.integrity, cq, conquest]);

  const say = useCallback((msg: string) => setToast((t) => ({ msg, n: (t?.n ?? 0) + 1 })), []);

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

  const onReady = useCallback((api: SandboxSceneApi | null) => {
    apiRef.current = api;
    if (!api) return;
    // a rebuilt stage (quality change) picks up the current planet: same damage grid, integrity, remnant
    api.setIntegrity(live.current.integrity);
    if (live.current.destroyed) api.showRemnant();
  }, []);

  const onFx = useCallback((e: FxEvent) => audio.cue(e), [audio]);

  // ---------- the single execution path for every power ----------
  const sustain = useCallback(
    (id: string, power: SandboxPowerId, level: number) => (seconds: number, dir: Vec3) => {
      const api = apiRef.current;
      if (!api) return;
      const uv = dirToUv(dir);
      dispatch({
        type: "SUSTAINED", id, power, seconds, intensity: level,
        target: { dir, uv }, surface: api.classifySurface(uv), at: api.stats().simTime,
      });
      // Conquest: the laser pays per second of fire; it cuts out when the energy is gone.
      const { conquest: isCq, cq: c } = live.current;
      if (isCq && power === "laser") {
        const cost = seconds * laserCostPerSecond(level);
        cqDispatch({ type: "SPEND", amount: cost });
        if (c.energy - cost <= 0.05) {
          api.laserStop();
          setToast((t) => ({ msg: "Out of energy — the beam cuts out.", n: (t?.n ?? 0) + 1 }));
        }
      }
    },
    [],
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
          const ok = api.launchAsteroid(id, dir, p.craterRadius * (0.7 + 0.15 * a.intensity), () =>
            dispatch({ type: "IMPACT", id, power: "asteroid", target: a.target, surface, at: at(), intensity: a.intensity }),
          );
          return ok ? null : "Too many asteroids in flight — wait a moment.";
        }
        case "meteor_shower": {
          const plan = planMeteorShower(a.target, a.intensity, Math.floor(Math.random() * 2 ** 31));
          api.launchShower(id, plan, p.craterRadius, (i) => {
            const m = plan[i];
            dispatch({
              type: "IMPACT", id: `${id}-${i}`, power: "meteor_shower", target: m.target,
              surface: api.classifySurface(m.target.uv), at: at(), intensity: a.intensity,
            });
          });
          return null;
        }
        case "freeze": {
          api.freeze(dir, freezeRadius(a.intensity));
          dispatch({ type: "IMPACT", id, power: "freeze", target: a.target, surface: api.classifySurface(uv), at: at(), intensity: a.intensity });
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
    [sustain],
  );

  /** Conquest gate in front of runAction: the attempt must be running and the power affordable. */
  const tryRun = useCallback(
    (a: PowerAction): string | null => {
      const { conquest: isCq, cq: c } = live.current;
      if (!isCq) return runAction(a);
      if (c.status !== "playing") return "Press Begin to start the attempt.";
      const hold = SANDBOX_POWERS[a.power].interaction === "hold";
      const cost = hold ? 0 : energyCost(a.power, a.intensity); // the laser drains per second instead
      if (!canAfford(c, hold ? laserCostPerSecond(a.intensity) * 0.25 : cost)) return `Not enough energy — ${SANDBOX_POWERS[a.power].name} needs ⚡${hold ? `${laserCostPerSecond(a.intensity)}/s` : cost}.`;
      const err = runAction(a);
      if (!err && cost > 0) cqDispatch({ type: "SPEND", amount: cost });
      return err;
    },
    [runAction],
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
      const { conquest: isCq, cq: c } = live.current;
      if (isCq && c.status !== "playing") return say("Press Begin to start the attempt.");
      if (isCq && !canAfford(c, laserCostPerSecond(check.action.intensity) * 0.25)) {
        audio.ui("deny");
        return say(`Not enough energy — the laser needs ⚡${laserCostPerSecond(check.action.intensity)}/s.`);
      }
      const id = newId();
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
      const c = live.current.cq;
      if (!live.current.conquest || c.status !== "playing") return;
      setNewBest(recordWin(resultFor(c, at)).newBest); // personal records (browser storage)
      cqDispatch({ type: "WIN", at });
    }, 0);
    const t = setTimeout(() => setShowDestroyed(true), DESTROYED_OVERLAY_DELAY_MS);
    return () => {
      clearTimeout(win);
      clearTimeout(t);
    };
  }, [sim.destroyed]);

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
      const { cq: c, destroyed } = live.current;
      strikes = isOutOfOptions(c, !destroyed, active) ? strikes + 1 : 0;
      if (strikes >= 3) cqDispatch({ type: "FAIL", at: s.simTime });
    }, 500);
    return () => clearInterval(t);
  }, [conquest, cq.status]);

  useEffect(() => {
    audio.setVolume(settings.volume, settings.muted);
  }, [audio, settings.volume, settings.muted]);

  useEffect(() => {
    apiRef.current?.setFxSettings({ shake: settings.shake, flash: settings.flash });
  });

  useEffect(() => {
    audio.setPaused(paused);
    if (paused) apiRef.current?.laserStop(); // the laser never keeps firing through a pause
  }, [audio, paused]);

  useEffect(() => () => audio.dispose(), [audio]);

  // ---------- UI actions ----------
  const reset = (silent = false) => {
    apiRef.current?.reset();
    audio.stopAll();
    dispatch({ type: "RESET" });
    destroyTriggered.current = false;
    setShowDestroyed(false);
    setFiring(false);
    setConfirmQuit(false);
    if (!silent) say("Planet restored.");
  };

  // ---------- Conquest flow ----------
  const beginAttempt = () => {
    audio.unlock();
    audio.ui("select");
    reset(true); // every attempt starts on an untouched planet
    cqDispatch({ type: "BEGIN", at: apiRef.current?.stats().simTime ?? 0 });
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
      return say("Tap ✕ again to give up this attempt (costs a life).");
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
    if (p.interaction === "hold") setAimMode("attack");
  };

  const toggleQuality = () => {
    // The 3D stage is rebuilt for the new quality level. Permanent damage lives in `grid` and in the
    // simulation, so the planet keeps every crater; only effects in progress (beam, black hole,
    // meltdown, meteors still in flight) are stopped.
    apiRef.current?.laserStop();
    apiRef.current = null;
    audio.stopAll();
    setQuality(quality === "high" ? "low" : "high");
    say("Graphics changed — damage kept, active effects stopped.");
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
      audio: () => ({ state: audio.state, loops: audio.activeLoops }),
      /** Same validated path the future AI will use. */
      act: (input: unknown) => {
        const c = validateAction(input, { destroyed: sim.destroyed });
        return c.ok ? (tryRun(c.action) ?? "ok") : c.error;
      },
      conquest: () => live.current.cq,
    };
  }, [sim, audio, tryRun, grid]);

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

  const costLabels = Object.fromEntries(
    Object.values(SANDBOX_POWERS).map((p) => [p.id, p.interaction === "hold" ? `${laserCostPerSecond(intensity[p.id])}/s` : String(energyCost(p.id, intensity[p.id]))]),
  ) as Record<SandboxPowerId, string>;

  const integrityColor = sim.integrity > 60 ? "#4ade80" : sim.integrity > 25 ? "#fbbf24" : "#f87171";
  const level = intensity[selected];
  const instruction = holdPower
    ? aimMode === "attack"
      ? "Hold and drag on Earth to fire · two fingers to zoom"
      : "Rotate mode: drag to turn the planet · switch to ⌖ to fire"
    : `${def.hint} · drag to rotate · pinch to zoom`;

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#02030a] text-slate-100" onPointerDownCapture={() => audio.unlock()}>
      {/* The 3D canvas is the gameplay surface; the HUD floats above it. */}
      <div className="absolute inset-0">
        <SandboxStage
          key={quality}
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
      </div>

      {debug && (
        <div className="pointer-events-none absolute left-2 top-28 z-30">
          <DamageDebugPanel grid={grid} stats={sceneStats} segments={QUALITY_PRESETS[quality].surfaceSegments} onScenario={runScenario} spin={spin} onToggleSpin={() => setSpin((v) => !v)} />
        </div>
      )}

      {/* ---------- top HUD ---------- */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-3 pt-[max(10px,env(safe-area-inset-top))] sm:px-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Link href="/" className={hudBtn} aria-label="Home">⌂</Link>
            <button type="button" className={hudBtn} onClick={() => setRecenterToken((t) => t + 1)} aria-label="Re-centre camera" title="Re-centre camera">◎</button>
            <button type="button" className={hudBtn} onClick={() => setPaused((p) => !p)} aria-label={paused ? "Resume" : "Pause"} aria-pressed={paused}>
              {paused ? "▶" : "❚❚"}
            </button>
            <button type="button" className={hudBtn} onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)} aria-label={`Simulation speed ${SPEEDS[speedIdx]}x`}>
              <span className="font-mono text-xs">{SPEEDS[speedIdx]}×</span>
            </button>
          </div>
          <div className="relative flex items-center gap-1.5">
            {!conquest && <button type="button" className={hudBtn} onClick={() => setPlanetMenu((m) => !m)} aria-expanded={planetMenu} aria-label="Choose planet">
              <span className="mr-1 inline-block h-3 w-3 rounded-full bg-[radial-gradient(circle_at_35%_35%,#7cc4ff,#1d4e89_60%,#0b1a2e)]" />
              <span className="hidden text-xs sm:inline">Earth</span>
            </button>}
            <button type="button" className={hudBtn} onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen} aria-label="Sound and effects settings">
              {settings.muted ? "🔇" : "⚙"}
            </button>
            {conquest ? (
              cq.status === "playing" && (
                <button type="button" className={`${hudBtn} ${confirmQuit ? "border-rose-400 text-rose-200" : ""}`} onClick={giveUp} aria-label="Give up this attempt">✕</button>
              )
            ) : (
              <button type="button" className={hudBtn} onClick={() => reset()} aria-label="Reset planet">↺</button>
            )}
            {planetMenu && (
              <div className="pointer-events-auto absolute right-0 top-12 w-48 rounded-xl border border-white/15 bg-black/80 p-2 text-xs backdrop-blur-sm">
                <div className="flex items-center justify-between rounded-lg bg-white/10 px-2 py-2">
                  <span>Earth</span><span className="text-[#20BFFF]">●</span>
                </div>
                <p className="px-2 pt-2 text-[11px] text-slate-400">More planets are planned for a later phase.</p>
              </div>
            )}
            {settingsOpen && <SettingsPanel settings={settings} quality={quality} onChange={updateSettings} onClose={() => setSettingsOpen(false)} />}
          </div>
        </div>

        {/* counters */}
        {conquest && (
          <div className="mt-2 flex items-center justify-center gap-3 text-[10px] uppercase tracking-[0.25em] text-slate-400">
            <span className="text-[#20BFFF]">L{cq.level}</span>
            <span className="hidden text-slate-300 sm:inline">{CONQUEST_LEVELS[cq.level].name}</span>
            <Lives lives={cq.lives} />
          </div>
        )}
        <div className="mt-2 flex items-center justify-center gap-5 text-[10px] uppercase tracking-[0.25em] text-slate-400">
          <div className="w-32">
            <div className="flex justify-between">
              <span>Integrity</span>
              <span className="font-mono tracking-normal text-slate-100">{Math.ceil(sim.integrity)}%</span>
            </div>
            <div className="mt-1 h-[3px] bg-white/10" role="progressbar" aria-label="Planet integrity" aria-valuenow={Math.round(sim.integrity * 10) / 10} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full transition-all duration-500" style={{ width: `${sim.integrity}%`, background: integrityColor }} />
            </div>
          </div>
          {conquest && (
            <div className="w-32">
              <div className="flex justify-between">
                <span>Energy</span>
                <span className="font-mono tracking-normal text-sky-100">⚡{Math.floor(cq.energy)}</span>
              </div>
              <div className="mt-1 h-[3px] bg-white/10" role="progressbar" aria-label="Cosmic energy" aria-valuenow={Math.floor(cq.energy)} aria-valuemin={0} aria-valuemax={CONQUEST_LEVELS[cq.level].energy}>
                <div className="h-full bg-[#20BFFF] shadow-[0_0_8px_#20BFFF] transition-all duration-300" style={{ width: `${(cq.energy / CONQUEST_LEVELS[cq.level].energy) * 100}%` }} />
              </div>
            </div>
          )}
          <div className={`text-right ${conquest ? "hidden sm:block" : ""}`}>
            <div>Civilization</div>
            <div className="font-mono text-[12px] tracking-normal text-slate-100" aria-label="Simulated population">{formatPopulation(sim.population)}</div>
          </div>
        </div>
        {paused && <p className="mt-2 text-center text-[10px] uppercase tracking-[0.3em] text-slate-400">Paused</p>}
      </div>

      {/* ---------- destroyed state ---------- */}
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
          <div className="pointer-events-auto rounded-2xl border border-rose-400/30 bg-black/60 px-6 py-5 text-center backdrop-blur-md">
            <p className="text-[10px] uppercase tracking-[0.35em] text-rose-300">Planet destroyed</p>
            <p className="mt-2 text-sm text-slate-300">Civilization 0 · {sim.impacts} impacts · {Math.round(sim.sustainedSeconds)} s of sustained fire</p>
            <button type="button" onClick={() => reset()} className="mt-4 min-h-11 rounded-full border border-[#20BFFF] bg-[#20BFFF]/15 px-5 text-sm text-white transition hover:bg-[#20BFFF]/30">
              ↺ Restore planet &amp; destroy again
            </button>
          </div>
        </div>
      )}

      {/* ---------- bottom: selected power + toolbar ---------- */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-3 pb-[max(10px,env(safe-area-inset-bottom))] sm:px-5">
        <div className="mx-auto max-w-3xl">
          <p className="mb-1.5 min-h-[1.25rem] text-center text-[11px] text-slate-300/90" aria-live="polite">
            {toast ? toast.msg : <span className="text-slate-500">{instruction}</span>}
          </p>

          {openCategory !== "ai" && (
            <div className="pointer-events-auto mb-2 flex items-center justify-center gap-2">
              <div className={`flex items-center gap-2 rounded-full border bg-black/55 py-1 pl-1.5 pr-3 backdrop-blur-sm transition ${firing ? "border-[#ff2d6a] shadow-[0_0_16px_#ff2d6a66]" : "border-white/15"}`}>
                <PowerIcon id={selected} className="h-6 w-6" />
                <span className="text-xs text-slate-100">{def.name}</span>
                {conquest && (
                  <span className="font-mono text-[10px] text-sky-200">
                    ⚡{holdPower ? `${laserCostPerSecond(level)}/s` : energyCost(selected, level)}
                  </span>
                )}
                <span className="ml-1 flex items-center gap-1" role="group" aria-label="Intensity">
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
                      className="flex h-9 w-7 items-end justify-center pb-1"
                    >
                      <span className={`block w-1.5 rounded-sm transition-all ${n <= level ? "bg-[#20BFFF]" : "bg-white/20"}`} style={{ height: 6 + n * 4 }} />
                    </button>
                  ))}
                </span>
              </div>
              {holdPower && (
                <div className="flex rounded-full border border-white/15 bg-black/55 p-0.5 text-[11px] backdrop-blur-sm" role="group" aria-label="Interaction mode">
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
                      className={`min-h-8 rounded-full px-3 transition ${aimMode === m ? (m === "attack" ? "bg-[#ff2d6a]/25 text-white" : "bg-white/15 text-white") : "text-slate-400"}`}
                    >
                      {m === "attack" ? "⌖ Attack" : "⟲ Rotate"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {openCategory === "ai" && <AiCommandPanel onClose={() => setOpenCategory(null)} />}
          <PowerToolbar
            openCategory={openCategory}
            onToggleCategory={(c) => {
              audio.unlock();
              audio.ui("toggle");
              setOpenCategory((cur) => (cur === c ? null : c));
            }}
            selected={selected}
            onSelect={selectPower}
            hidden={conquest ? ["ai"] : []}
            costs={conquest ? costLabels : undefined}
            affordable={conquest ? (id) => cq.energy + 1e-9 >= (SANDBOX_POWERS[id].interaction === "hold" ? laserCostPerSecond(intensity[id]) * 0.25 : energyCost(id, intensity[id])) : undefined}
          />
          <div className="mt-1 flex justify-end">
            <button type="button" onClick={toggleQuality} className="pointer-events-auto min-h-[28px] text-[9px] uppercase tracking-[0.2em] text-slate-500 hover:text-slate-300">
              GFX {quality}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
