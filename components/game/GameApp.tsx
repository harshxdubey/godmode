"use client";

// Top-level client game. Holds GameState and feeds actions through the pure engine reducer.
// Layout: full-bleed 3D planet (hero) + thin HUD overlay + bottom control dock.
// The scene stays mounted from the welcome screen into play, so textures load once.

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { gameReducer, initialState, type GameAction } from "@/engine/game";
import type { GameState, PowerId } from "@/engine/types";
import { setQuality, useQuality } from "@/lib/graphics";
import { saveHighScore, useHighScore } from "@/lib/storage";
import { ResultPanel } from "@/components/ui/ResultPanel";
import { WelcomeScreen } from "@/components/ui/WelcomeScreen";
import { Hud } from "./Hud";
import { PlaceholderPlanet } from "./PlaceholderPlanet";
import { PowerCards } from "./PowerCards";
import { ThreatPanel } from "./ThreatPanel";

// WebGL code runs only in the browser.
const PlanetScene = dynamic(() => import("@/components/scene/PlanetScene"), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 flex items-center justify-center text-[11px] uppercase tracking-[0.3em] text-slate-500">
      Loading planet…
    </div>
  ),
});

export function GameApp() {
  const [state, setState] = useState<GameState>(initialState);
  const [newBest, setNewBest] = useState(false);
  const highScore = useHighScore("practice");
  const quality = useQuality();

  const dispatch = (action: GameAction) => {
    const next = gameReducer(state, action);
    if (next === state) return;
    // Persist a personal best once the run ends (practice score bucket).
    if ((next.phase === "game_over" || next.phase === "victory") && state.phase !== next.phase) {
      setNewBest(saveHighScore("practice", next.score));
    }
    if (action.type === "START_RUN" || action.type === "RESTART") setNewBest(false);
    setState(next);
  };

  const startRun = () => {
    // Randomness only inside event handlers (Next.js cacheComponents rule).
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) | 0;
    const runId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(seed);
    dispatch({ type: "START_RUN", seed, runId });
  };

  const welcome = state.phase === "welcome";
  const awaiting = state.phase === "awaiting_action";

  // 2D fallback, memoised so the memoised scene doesn't re-render needlessly.
  const fallback = useMemo(
    () => (
      <div className="absolute inset-0 flex items-center justify-center p-6">
        <PlaceholderPlanet health={state.health} threats={state.currentThreats} lastResult={state.lastResult} showThreat={awaiting} />
      </div>
    ),
    [state.health, state.currentThreats, state.lastResult, awaiting],
  );

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden bg-[#02030a]">
      {/* Scene: the hero, takes all space above the dock */}
      <div className="relative min-h-0 flex-1">
        {/* In play, the scene starts below the HUD so the planet is never covered; the camera re-frames on resize. */}
        <div className={welcome ? "absolute inset-0" : "absolute inset-x-0 bottom-0 top-[76px] sm:top-[84px]"}>
          <PlanetScene health={state.health} quality={quality} fallback={fallback} />
        </div>
        {welcome ? (
          <WelcomeScreen onStart={startRun} highScore={highScore} />
        ) : (
          <>
            <Hud
              state={state}
              highScore={highScore}
              quality={quality}
              onToggleQuality={() => setQuality(quality === "high" ? "low" : "high")}
            />
          </>
        )}
      </div>

      {/* Control dock */}
      {!welcome && (
        <div className="max-h-[52%] shrink-0 overflow-y-auto border-t border-white/10 bg-[#03050c] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          <div className="mx-auto max-w-5xl">
            {awaiting ? (
              <>
                <ThreatPanel threats={state.currentThreats} />
                <PowerCards
                  key={`${state.runId}-${state.level}-${state.turn}-${state.lives}`}
                  energy={state.energy}
                  threats={state.currentThreats}
                  error={state.error}
                  onConfirm={(actions: PowerId[]) => dispatch({ type: "SUBMIT_ACTIONS", actions })}
                />
                <div className="mt-1 text-right">
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "RESTART" })}
                    className="text-[10px] uppercase tracking-[0.2em] text-slate-600 hover:text-slate-300"
                  >
                    Restart run
                  </button>
                </div>
              </>
            ) : (
              <ResultPanel
                state={state}
                highScore={highScore}
                newBest={newBest}
                onContinue={() => dispatch({ type: "CONTINUE" })}
                onRestart={() => dispatch({ type: "RESTART" })}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
