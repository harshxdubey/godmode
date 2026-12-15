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
  level_complete: { title: "Level cleared", tone: "text-[#20BFFF]", cta: "Next level" },
  life_lost: { title: "Planet destroyed — life lost", tone: "text-rose-400", cta: "Retry level" },
  game_over: { title: "Game over", tone: "text-rose-400", cta: null },
  victory: { title: "Victory — the universe is saved", tone: "text-amber-300", cta: null },
} as const;

const primary =
  "min-h-[48px] bg-[#20BFFF] px-8 text-sm font-semibold uppercase tracking-[0.2em] text-[#02030a] hover:bg-[#5fd2ff]";
const secondary =
  "min-h-[48px] border border-white/15 px-6 text-xs uppercase tracking-[0.2em] text-slate-300 hover:border-white/40";

export function ResultPanel({ state, highScore, newBest, onContinue, onRestart }: Props) {
  const phase = state.phase as keyof typeof COPY;
  const c = COPY[phase];
  const finished = phase === "game_over" || phase === "victory";
  const lastLevelScore = state.levelScores.at(-1);

  return (
    <section role="status" className="w-full">
      <h2 className={`text-lg font-light tracking-wide ${c.tone}`}>{c.title}</h2>
      {state.lastResult && <div className="mt-1"><TurnReport result={state.lastResult} /></div>}

      {phase === "level_complete" && lastLevelScore !== undefined && (
        <p className="mt-2 text-sm text-slate-300">
          Level {state.level} points: <span className="font-mono text-white">{lastLevelScore}</span>. Next:{" "}
          {LEVELS[(state.level + 1) as 2 | 3].name}.
        </p>
      )}
      {phase === "life_lost" && (
        <p className="mt-2 text-sm text-slate-300">
          {state.lives} {state.lives === 1 ? "life" : "lives"} left. Level {state.level} restarts at full health and energy; points
          from this attempt are discarded.
        </p>
      )}
      {finished && (
        <div className="mt-2 text-sm text-slate-300">
          <p>
            Final score <span className="ml-1 font-mono text-2xl text-white">{state.score}</span>
            {newBest && <span className="ml-3 text-xs uppercase tracking-[0.2em] text-amber-300">New practice best</span>}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Levels completed {state.levelScores.length}/3
            {state.levelScores.length > 0 && <> ({state.levelScores.join(" + ")})</>} · Practice best{" "}
            <span className="font-mono">{highScore}</span>
          </p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {c.cta && (
          <button type="button" onClick={onContinue} autoFocus className={primary}>
            {c.cta}
          </button>
        )}
        <button type="button" onClick={onRestart} autoFocus={finished} className={finished ? primary : secondary}>
          {finished ? "Play again" : "Restart run"}
        </button>
      </div>
    </section>
  );
}
