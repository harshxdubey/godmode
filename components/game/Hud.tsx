"use client";

import Link from "next/link";
import { LEVELS, MAX_ENERGY, MAX_HEALTH, START_LIVES } from "@/engine/registry";
import type { GameState } from "@/engine/types";
import type { Quality } from "@/lib/graphics";

function Meter({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex justify-between text-[10px] uppercase tracking-[0.25em] text-slate-400">
        <span>{label}</span>
        <span className="font-mono tracking-normal text-slate-100">{value}</span>
      </div>
      <div className="mt-1 h-[3px] bg-white/10" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <div className="h-full transition-all duration-500" style={{ width: `${(value / max) * 100}%`, background: color }} />
      </div>
    </div>
  );
}

interface Props {
  state: GameState;
  highScore: number;
  quality: Quality;
  onToggleQuality: () => void;
}

/** Minimal cinematic HUD overlaid on the scene. */
export function Hud({ state, highScore, quality, onToggleQuality }: Props) {
  const lvl = LEVELS[state.level];
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-10 px-4 pt-3 sm:px-6 sm:pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[11px] uppercase tracking-[0.25em] text-slate-400">
        <div>
          <Link href="/" className="pointer-events-auto font-semibold text-[#20BFFF] hover:text-white" aria-label="Home">⌂ Godmode</Link>
          <span className="mx-2 text-slate-600">/</span>
          <span className="text-slate-200">L{state.level} {lvl.name}</span>
          <span className="mx-2 text-slate-600">/</span>
          Turn <span className="font-mono text-slate-100">{Math.min(state.turn, lvl.turns)}/{lvl.turns}</span>
        </div>
        <div className="flex items-baseline gap-4">
          <span aria-label={`${state.lives} lives`}>
            <span className="tracking-normal text-rose-400">{"●".repeat(state.lives)}</span>
            <span className="tracking-normal text-white/15">{"●".repeat(Math.max(0, START_LIVES - state.lives))}</span>
          </span>
          <span>Score <span className="font-mono text-slate-100">{state.score}</span></span>
          <span className="hidden sm:inline">Best <span className="font-mono text-slate-100">{highScore}</span></span>
          <button
            type="button"
            onClick={onToggleQuality}
            className="pointer-events-auto min-h-[32px] border border-white/15 px-2 text-[10px] tracking-[0.2em] text-slate-300 hover:border-white/40"
            aria-label={`Graphics quality ${quality}. Click to switch.`}
          >
            GFX {quality === "high" ? "High" : "Low"}
          </button>
        </div>
      </div>
      <div className="mt-2 flex max-w-xl gap-5">
        <Meter label="Health" value={state.health} max={MAX_HEALTH} color="#4ade80" />
        <Meter label="Energy" value={state.energy} max={MAX_ENERGY} color="#20BFFF" />
      </div>
    </header>
  );
}
