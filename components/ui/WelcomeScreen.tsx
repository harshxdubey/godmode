"use client";

import Link from "next/link";
import { LEVELS, START_LIVES } from "@/engine/registry";
import { PRACTICE_OPPONENT_LABEL } from "@/engine/practiceOpponent";

/** Title overlay shown over the live 3D planet. */
export function WelcomeScreen({ onStart, highScore }: { onStart: () => void; highScore: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-end bg-[linear-gradient(to_top,#02030af2_0%,#02030ab3_45%,transparent_75%)] p-5 sm:justify-center sm:bg-[linear-gradient(to_right,#02030af2_0%,#02030a99_40%,transparent_65%)] sm:p-12">
      <div className="pointer-events-auto max-w-md">
        <Link href="/" className="mb-4 inline-block text-[11px] uppercase tracking-[0.25em] text-slate-400 hover:text-white">← All modes</Link>
        <p className="text-[10px] uppercase tracking-[0.45em] text-slate-400">Guardian vs CHAOS</p>
        <h1 className="mt-2 text-5xl font-extralight tracking-[0.3em] text-white sm:text-6xl">GODMODE</h1>
        <p className="mt-2 text-sm text-slate-400">Your imagination. Your universe. Your rules.</p>

        <ul className="mt-5 space-y-1.5 text-[13px] leading-relaxed text-slate-300">
          <li>CHAOS strikes your planet every turn: meteors, solar flares, gravity waves, deep freeze.</li>
          <li>Choose one or two different powers — or Pass for free — then confirm.</li>
          <li>Powers cost energy; you recover 10 after every turn you survive.</li>
          <li>Level score: 100 × turns + 5 × health + 2 × energy.</li>
          <li>Health at 0 costs a life and restarts the level. {START_LIVES} lives per run.</li>
          <li>
            {Object.values(LEVELS).map((l, i) => (
              <span key={l.level}>
                {i > 0 && " → "}
                {l.name} <span className="text-slate-500">({l.turns})</span>
              </span>
            ))}
          </li>
          <li className="text-slate-500">Drag to rotate the planet · pinch or scroll to zoom.</li>
        </ul>

        <p className="mt-4 border-l-2 border-amber-400/60 pl-3 text-[11px] text-amber-200/80">
          CHAOS is currently a {PRACTICE_OPPONENT_LABEL.toLowerCase()}. The real AI opponent and natural-language
          commands arrive in a later phase.
        </p>

        <div className="mt-6 flex items-center gap-5">
          <button
            type="button"
            onClick={onStart}
            className="min-h-[52px] bg-[#20BFFF] px-10 text-sm font-semibold uppercase tracking-[0.25em] text-[#02030a] transition hover:bg-[#5fd2ff] active:scale-[0.98]"
          >
            Start practice run
          </button>
          <span className="text-[11px] uppercase tracking-[0.2em] text-slate-500">
            Best <span className="font-mono text-slate-300">{highScore}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
