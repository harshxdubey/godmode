"use client";

// Destruction Sandbox: full-screen planet + floating HUD + bottom power toolbar.
// React state holds only the deterministic simulation stats and UI choices. All per-frame
// animation lives in the effects engine; React hears about an impact once, when it lands.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { SurfaceHit } from "@/components/scene/Earth";
import type { SandboxSceneApi } from "@/components/scene/effects/SandboxEffects";
import { setQuality, useQuality } from "@/lib/graphics";
import { SANDBOX_POWERS, type PowerCategory, type SandboxPowerId } from "@/sandbox/registry";
import { formatPopulation, initialSandboxState, sandboxReducer, validateLaunch } from "@/sandbox/state";
import { AiCommandPanel } from "./AiCommandPanel";
import { PowerToolbar } from "./PowerToolbar";

const SandboxStage = dynamic(() => import("./SandboxStage"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center text-[11px] uppercase tracking-[0.3em] text-slate-500">
      Loading planet…
    </div>
  ),
});

const SPEEDS = [0.5, 1, 2] as const;

const hudBtn =
  "pointer-events-auto flex h-10 min-w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 px-3 text-sm text-slate-200 backdrop-blur-sm transition hover:border-white/40 active:scale-95";

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

export function SandboxApp() {
  const [sim, dispatch] = useReducer(sandboxReducer, undefined, initialSandboxState);
  const [selected, setSelected] = useState<SandboxPowerId>("asteroid");
  const [openCategory, setOpenCategory] = useState<PowerCategory | null>("cosmic");
  const [paused, setPaused] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [recenterToken, setRecenterToken] = useState(0);
  const [planetMenu, setPlanetMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const quality = useQuality();
  const apiRef = useRef<SandboxSceneApi | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const timeScale = paused ? 0 : SPEEDS[speedIdx];

  const say = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const onReady = useCallback((api: SandboxSceneApi | null) => {
    apiRef.current = api;
  }, []);

  const onSurfaceTap = useCallback(
    (hit: SurfaceHit) => {
      const api = apiRef.current;
      if (!api) return;
      const target = { dir: hit.dir, uv: hit.uv };
      const check = validateLaunch(selected, target);
      if (!check.ok) return say(check.error);
      const id = newId();
      const surface = api.classifySurface(hit.uv);
      const def = SANDBOX_POWERS[selected];
      const ok = api.launchAsteroid(id, hit.dir, def.craterRadius, () =>
        dispatch({ type: "IMPACT", id, power: selected, target, surface, at: api.stats().simTime }),
      );
      if (!ok) say("Too many asteroids in flight — wait a moment.");
    },
    [selected, say],
  );

  const reset = () => {
    apiRef.current?.reset();
    dispatch({ type: "RESET" });
    say("Planet restored.");
  };

  const selectPower = (id: SandboxPowerId) => {
    const p = SANDBOX_POWERS[id];
    if (!p.implemented) return say(`${p.name} arrives in Phase ${p.phase}.`);
    setSelected(id);
  };

  const toggleQuality = () => {
    // The 3D stage is rebuilt for a new quality level, so visuals and stats reset together.
    apiRef.current = null;
    dispatch({ type: "RESET" });
    setQuality(quality === "high" ? "low" : "high");
    say("Graphics changed — planet restored.");
  };

  // Dev-only debug hook used for automated browser checks (never in production builds).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__godmodeSandbox = {
      sim: () => sim,
      scene: () => apiRef.current?.stats() ?? null,
    };
  }, [sim]);

  const integrityColor = sim.integrity > 60 ? "#4ade80" : sim.integrity > 25 ? "#fbbf24" : "#f87171";

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#02030a] text-slate-100">
      {/* The 3D canvas is the gameplay surface; the HUD floats above it. */}
      <div className="absolute inset-0">
        <SandboxStage
          key={quality}
          quality={quality}
          timeScale={timeScale}
          recenterToken={recenterToken}
          onSurfaceTap={onSurfaceTap}
          onReady={onReady}
        />
      </div>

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
            <button type="button" className={hudBtn} onClick={() => setPlanetMenu((m) => !m)} aria-expanded={planetMenu} aria-label="Choose planet">
              <span className="mr-1 inline-block h-3 w-3 rounded-full bg-[radial-gradient(circle_at_35%_35%,#7cc4ff,#1d4e89_60%,#0b1a2e)]" />
              <span className="text-xs">Earth</span>
            </button>
            <button type="button" className={hudBtn} onClick={reset} aria-label="Reset planet">↺</button>
            {planetMenu && (
              <div className="pointer-events-auto absolute right-0 top-12 w-48 rounded-xl border border-white/15 bg-black/80 p-2 text-xs backdrop-blur-sm">
                <div className="flex items-center justify-between rounded-lg bg-white/10 px-2 py-2">
                  <span>Earth</span><span className="text-[#20BFFF]">●</span>
                </div>
                <p className="px-2 pt-2 text-[11px] text-slate-400">More planets are planned for a later phase.</p>
              </div>
            )}
          </div>
        </div>

        {/* counters */}
        <div className="mt-2 flex items-center justify-center gap-5 text-[10px] uppercase tracking-[0.25em] text-slate-400">
          <div className="w-32">
            <div className="flex justify-between">
              <span>Integrity</span>
              <span className="font-mono tracking-normal text-slate-100">{sim.integrity.toFixed(0)}%</span>
            </div>
            <div className="mt-1 h-[3px] bg-white/10" role="progressbar" aria-label="Planet integrity" aria-valuenow={sim.integrity} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full transition-all duration-500" style={{ width: `${sim.integrity}%`, background: integrityColor }} />
            </div>
          </div>
          <div className="text-right">
            <div>Civilization</div>
            <div className="font-mono text-[12px] tracking-normal text-slate-100" aria-label="Simulated population">{formatPopulation(sim.population)}</div>
          </div>
        </div>
        {sim.destroyed && (
          <p className="mt-2 text-center text-xs uppercase tracking-[0.3em] text-rose-400">Planet integrity lost</p>
        )}
        {paused && <p className="mt-2 text-center text-[10px] uppercase tracking-[0.3em] text-slate-400">Paused</p>}
      </div>

      {/* ---------- bottom toolbar ---------- */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-3 pb-[max(10px,env(safe-area-inset-bottom))] sm:px-5">
        <div className="mx-auto max-w-3xl">
          <p className="mb-2 min-h-[1.25rem] text-center text-[11px] text-slate-300/90" aria-live="polite">
            {toast ?? (
              <span className="text-slate-500">
                Tap Earth to strike with <span className="text-slate-300">{SANDBOX_POWERS[selected].name}</span> · drag to rotate · pinch to zoom
              </span>
            )}
          </p>
          {openCategory === "ai" && <AiCommandPanel onClose={() => setOpenCategory(null)} />}
          <PowerToolbar
            openCategory={openCategory}
            onToggleCategory={(c) => setOpenCategory((cur) => (cur === c ? null : c))}
            selected={selected}
            onSelect={selectPower}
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
