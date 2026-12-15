"use client";

// Top-level client game. Holds GameState and feeds actions through the pure engine reducer.

import { useState } from "react";
import { gameReducer, initialState, type GameAction } from "@/engine/game";
import type { GameState, PowerId } from "@/engine/types";
import { saveHighScore, useHighScore } from "@/lib/storage";
import { WelcomeScreen } from "@/components/ui/WelcomeScreen";
import { ResultPanel } from "@/components/ui/ResultPanel";
import { Hud } from "./Hud";
import { PlaceholderPlanet } from "./PlaceholderPlanet";
import { PowerCards } from "./PowerCards";
import { ThreatPanel } from "./ThreatPanel";

export function GameApp() {
  const [state, setState] = useState<GameState>(initialState);
  const [newBest, setNewBest] = useState(false);
  const highScore = useHighScore("practice");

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

  if (state.phase === "welcome") {
    return <WelcomeScreen onStart={startRun} highScore={highScore} />;
  }

  const awaiting = state.phase === "awaiting_action";

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-3 sm:px-6 sm:py-5">
      <Hud state={state} highScore={highScore} />
      <div className="flex flex-1 flex-col gap-3 lg:flex-row lg:items-start">
        <div className="flex justify-center lg:sticky lg:top-4 lg:w-[45%]">
          <PlaceholderPlanet
            health={state.health}
            threats={state.currentThreats}
            lastResult={state.lastResult}
            showThreat={awaiting}
          />
        </div>
        <div className="flex flex-col gap-3 lg:flex-1">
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
          {awaiting && (
            <button
              type="button"
              onClick={() => dispatch({ type: "RESTART" })}
              className="self-end text-xs text-slate-500 underline-offset-2 hover:text-slate-300 hover:underline"
            >
              Restart run
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
