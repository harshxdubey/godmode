"use client";

import { LEVELS, START_LIVES } from "@/engine/registry";
import { PRACTICE_OPPONENT_LABEL } from "@/engine/practiceOpponent";

export function WelcomeScreen({ onStart, highScore }: { onStart: () => void; highScore: number }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <div>
        <p className="text-xs uppercase tracking-[0.4em] text-slate-400">The AI Universe Sandbox</p>
        <h1 className="mt-2 bg-gradient-to-r from-[#20BFFF] via-white to-[#8B5CF6] bg-clip-text text-5xl font-black tracking-[0.15em] text-transparent sm:text-6xl">
          GODMODE
        </h1>
        <p className="mt-3 text-slate-300">Your imagination. Your universe. Your rules.</p>
      </div>

      <section className="w-full rounded-2xl border border-white/10 bg-[#0b1224]/80 p-5 text-left text-sm leading-relaxed text-slate-300">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.25em] text-[#20BFFF]">How to play — Guardian vs CHAOS</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>CHAOS attacks your planet each turn with a meteor, solar flare, gravity wave or deep freeze.</li>
          <li>Pick <b>one or two different powers</b> (or Pass for free), check the cost, then <b>Confirm</b>.</li>
          <li>Each power costs energy. You recover <b>10 energy</b> after every turn you survive.</li>
          <li>Survive every turn of a level to score: <b>100 × turns + 5 × health + 2 × energy</b>.</li>
          <li>
            If health hits 0 you lose a life and retry the level. You have <b>{START_LIVES} lives</b> for the whole run.
          </li>
          <li>
            Beat all three levels to win:{" "}
            {Object.values(LEVELS).map((l, i) => (
              <span key={l.level}>
                {i > 0 && " → "}
                <b>{l.name}</b> ({l.turns} turns)
              </span>
            ))}
            .
          </li>
        </ul>
        <p className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 p-2 text-xs text-amber-200">
          Current build: CHAOS is played by a <b>{PRACTICE_OPPONENT_LABEL.toLowerCase()}</b>. The real AI opponent and
          natural-language commands are added in a later phase. Practice scores are saved separately.
        </p>
      </section>

      <button
        type="button"
        onClick={onStart}
        className="min-h-[56px] rounded-2xl bg-gradient-to-r from-[#20BFFF] to-[#8B5CF6] px-10 text-lg font-bold text-white shadow-[0_0_30px_#20BFFF55] transition hover:brightness-110 active:scale-[0.98]"
      >
        Start practice run
      </button>
      <p className="text-xs text-slate-500">
        Practice best: <span className="font-mono text-slate-300">{highScore}</span> (saved in this browser only)
      </p>
    </main>
  );
}
