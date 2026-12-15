"use client";

import { LEVELS, MAX_ENERGY, MAX_HEALTH, START_LIVES } from "@/engine/registry";
import type { GameState } from "@/engine/types";

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex justify-between text-[11px] uppercase tracking-wider text-slate-400">
        <span>{label}</span>
        <span className="font-mono text-slate-100">{value}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(value / max) * 100}%`, background: color }} />
      </div>
    </div>
  );
}

export function Hud({ state, highScore }: { state: GameState; highScore: number }) {
  const lvl = LEVELS[state.level];
  return (
    <header className="w-full rounded-2xl border border-white/10 bg-[#0b1224]/80 p-3 backdrop-blur">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="text-sm">
          <span className="font-semibold tracking-[0.2em] text-[#20BFFF]">GODMODE</span>
          <span className="ml-2 text-slate-300">
            Level {state.level} · {lvl.name}
          </span>
        </div>
        <div className="flex gap-4 text-xs text-slate-300">
          <span>
            Turn <b className="font-mono text-white">{Math.min(state.turn, lvl.turns)}/{lvl.turns}</b>
          </span>
          <span aria-label={`${state.lives} lives`}>
            Lives{" "}
            <b className="text-rose-400">
              {"♥".repeat(state.lives)}
              <span className="text-white/20">{"♥".repeat(Math.max(0, START_LIVES - state.lives))}</span>
            </b>
          </span>
          <span>
            Score <b className="font-mono text-white">{state.score}</b>
          </span>
          <span className="hidden sm:inline">
            Best <b className="font-mono text-white">{highScore}</b>
          </span>
        </div>
      </div>
      <div className="mt-2 flex gap-4">
        <Bar label="Health" value={state.health} max={MAX_HEALTH} color="linear-gradient(90deg,#22c55e,#86efac)" />
        <Bar label="Energy" value={state.energy} max={MAX_ENERGY} color="linear-gradient(90deg,#20BFFF,#8B5CF6)" />
      </div>
    </header>
  );
}
