"use client";

import { LEVELS } from "@/engine/registry";
import type { GameState } from "@/engine/types";
import { TurnReport } from "@/components/game/TurnReport";

interface Props {
  state: GameState;
  highScore: number;
  newBest: boolean;
  onContinue: () => void;
  onRestart: () => void;
}

const COPY = {
  turn_result: { title: "Turn survived", tone: "text-emerald-300", cta: "Next turn" },
  level_complete: { title: "Level cleared!", tone: "text-[#20BFFF]", cta: "Next level" },
  life_lost: { title: "Planet destroyed — life lost", tone: "text-rose-400", cta: "Retry level" },
  game_over: { title: "Game over", tone: "text-rose-400", cta: null },
  victory: { title: "Victory — the universe is saved", tone: "text-amber-300", cta: null },
} as const;

export function ResultPanel({ state, highScore, newBest, onContinue, onRestart }: Props) {
  const phase = state.phase as keyof typeof COPY;
  const c = COPY[phase];
  const finished = phase === "game_over" || phase === "victory";
  const lastLevelScore = state.levelScores.at(-1);

  return (
    <section role="status" className="w-full rounded-2xl border border-white/10 bg-[#0b1224]/90 p-4">
      <h2 className={`text-xl font-bold ${c.tone}`}>{c.title}</h2>
      {state.lastResult && <div className="mt-2"><TurnReport result={state.lastResult} /></div>}

      {phase === "level_complete" && lastLevelScore !== undefined && (
        <p className="mt-3 text-sm text-slate-300">
          Level {state.level} points: <b className="font-mono text-white">{lastLevelScore}</b>. Next:{" "}
          <b>{LEVELS[(state.level + 1) as 2 | 3].name}</b>.
        </p>
      )}
      {phase === "life_lost" && (
        <p className="mt-3 text-sm text-slate-300">
          {state.lives} {state.lives === 1 ? "life" : "lives"} left. You restart Level {state.level} at full health and energy; points
          from this attempt are discarded.
        </p>
      )}
      {finished && (
        <div className="mt-3 rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-slate-300">
          <p>
            Final score: <b className="font-mono text-2xl text-white">{state.score}</b>
            {newBest && <span className="ml-2 rounded bg-amber-400/20 px-2 py-0.5 text-xs font-semibold text-amber-300">New practice best!</span>}
          </p>
          <p className="mt-1">
            Levels completed: {state.levelScores.length} / 3
            {state.levelScores.length > 0 && <> ({state.levelScores.join(" + ")})</>} · Practice best:{" "}
            <span className="font-mono">{highScore}</span>
          </p>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {c.cta && (
          <button type="button" onClick={onContinue} autoFocus
            className="min-h-[48px] rounded-xl bg-gradient-to-r from-[#20BFFF] to-[#8B5CF6] px-6 font-semibold text-white hover:brightness-110">
            {c.cta}
          </button>
        )}
        <button type="button" onClick={onRestart} autoFocus={finished}
          className={`min-h-[48px] rounded-xl px-6 font-semibold ${finished ? "bg-gradient-to-r from-[#20BFFF] to-[#8B5CF6] text-white" : "border border-white/15 text-slate-300 hover:border-white/40"}`}>
          {finished ? "Play again" : "Restart run"}
        </button>
      </div>
    </section>
  );
}
