"use client";

// Conquest overlays: a short briefing before each attempt, then victory / failure / game-over.
// Deliberately brief: one line of goal, one tip, one big button. Gameplay is never interrupted
// while an attempt is running.

import Link from "next/link";
import type { ConquestProgress } from "@/lib/conquestProgress";
import { CAMPAIGN_LIVES, CONQUEST_LEVELS, LEVEL_IDS, cheapestCost, type ConquestState, type LevelId } from "@/sandbox/conquest";

const btnPrimary =
  "min-h-11 rounded-full border border-[#20BFFF] bg-[#20BFFF]/20 px-6 text-sm font-semibold text-white transition hover:bg-[#20BFFF]/35 active:scale-95";
const btnGhost = "min-h-11 rounded-full border border-white/20 px-5 text-sm text-slate-200 transition hover:border-white/45 active:scale-95";

export function Lives({ lives }: { lives: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`${lives} of ${CAMPAIGN_LIVES} lives left`}>
      {Array.from({ length: CAMPAIGN_LIVES }, (_, i) => (
        <span key={i} className={`text-[13px] leading-none ${i < lives ? "text-rose-400" : "text-white/15"}`}>♥</span>
      ))}
    </span>
  );
}

export function Stars({ n, size = "text-2xl" }: { n: number; size?: string }) {
  return (
    <span className={`flex justify-center gap-1 ${size}`} aria-label={`${n} of 3 stars`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= n ? "text-amber-300 drop-shadow-[0_0_8px_#fbbf2488]" : "text-white/15"}>★</span>
      ))}
    </span>
  );
}

interface Props {
  cq: ConquestState;
  progress: ConquestProgress;
  /** Victory panel waits until the destruction sequence has played. */
  showResult: boolean;
  newBest: boolean;
  onBegin: () => void;
  onRetry: () => void;
  onNext: () => void;
  onSelectLevel: (l: LevelId) => void;
  onRestartCampaign: () => void;
}

function Card({ children, tone = "#20BFFF" }: { children: React.ReactNode; tone?: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/30 p-5">
      <div
        className="pointer-events-auto w-full max-w-sm animate-[fadeIn_.35s_ease-out] rounded-2xl border bg-black/70 px-6 py-6 text-center backdrop-blur-md"
        style={{ borderColor: `${tone}55`, boxShadow: `0 0 40px ${tone}22` }}
      >
        {children}
      </div>
    </div>
  );
}

export function ConquestPanels({ cq, progress, showResult, newBest, onBegin, onRetry, onNext, onSelectLevel, onRestartCampaign }: Props) {
  const def = CONQUEST_LEVELS[cq.level];

  if (cq.status === "briefing") {
    return (
      <Card>
        <p className="text-[10px] uppercase tracking-[0.4em] text-[#20BFFF]">Conquest · Level {def.id}</p>
        <h2 className="mt-1 text-2xl font-light tracking-wide text-white">{def.name}</h2>
        <p className="mt-3 text-sm text-slate-300">{def.brief}</p>
        <div className="mt-4 flex items-center justify-center gap-5 text-xs text-slate-300">
          <span className="font-mono text-sky-200">⚡ {def.energy}</span>
          <Lives lives={cq.lives} />
        </div>
        <p className="mt-3 text-[12px] text-amber-200/85">✦ {def.tip}</p>
        <button type="button" onClick={onBegin} className={`${btnPrimary} mt-5 w-full`}>Begin</button>
        <div className="mt-4 flex justify-center gap-2" role="group" aria-label="Levels">
          {LEVEL_IDS.map((id) => {
            const l = CONQUEST_LEVELS[id];
            const open = l.available && id <= progress.unlocked;
            const best = progress.records[id]?.bestStars ?? 0;
            return (
              <button
                key={id}
                type="button"
                disabled={!open}
                onClick={() => onSelectLevel(id)}
                aria-pressed={cq.level === id}
                title={l.available ? l.name : `${l.name} — in development`}
                className={`flex min-h-12 w-20 flex-col items-center justify-center rounded-lg border text-[10px] ${
                  cq.level === id ? "border-[#20BFFF] text-white" : "border-white/10 text-slate-400"
                } ${open ? "" : "opacity-40"}`}
              >
                <span>{open ? `Level ${id}` : `🔒 ${id}`}</span>
                {open ? <Stars n={best} size="text-[10px]" /> : <span className="text-[9px]">{l.available ? "locked" : "coming"}</span>}
              </button>
            );
          })}
        </div>
      </Card>
    );
  }

  if (cq.status === "won" && showResult && cq.result) {
    const r = cq.result;
    const next = CONQUEST_LEVELS[(Math.min(3, cq.level + 1)) as LevelId];
    const best = progress.records[cq.level]?.bestScore ?? r.score;
    return (
      <Card tone="#fbbf24">
        <p className="text-[10px] uppercase tracking-[0.4em] text-amber-300">Planet destroyed</p>
        <h2 className="mt-1 text-xl font-light text-white">{def.name}</h2>
        <div className="mt-3"><Stars n={r.stars} size="text-4xl" /></div>
        <p className="mt-3 font-mono text-3xl text-white">{r.score.toLocaleString()}</p>
        {newBest ? <p className="text-[11px] uppercase tracking-[0.3em] text-amber-300">New personal best</p> : <p className="text-[11px] text-slate-400">Best {best.toLocaleString()}</p>}
        <p className="mt-3 text-xs text-slate-300">
          ⚡ {Math.round(r.energyLeft)} energy left · {Math.round(r.seconds)} s
        </p>
        <div className="mt-5 flex flex-col gap-2">
          {cq.level < 3 && next.available ? (
            <button type="button" onClick={onNext} className={btnPrimary}>Next planet →</button>
          ) : cq.level < 3 ? (
            <p className="rounded-lg border border-white/10 px-3 py-2 text-[12px] text-slate-300">
              Level {next.id} · <span className="text-white">{next.name}</span> is in development.
            </p>
          ) : null}
          <button type="button" onClick={onRetry} className={btnGhost}>↺ Replay for more stars</button>
          <Link href="/" className="text-xs text-slate-400 hover:text-white">Home</Link>
        </div>
      </Card>
    );
  }

  if (cq.status === "failed") {
    return (
      <Card tone="#f87171">
        <p className="text-[10px] uppercase tracking-[0.4em] text-rose-300">The planet survived</p>
        <h2 className="mt-1 text-xl font-light text-white">{cq.energy < cheapestCost() ? "Out of cosmic energy" : "Attempt abandoned"}</h2>
        <div className="mt-3 flex justify-center"><Lives lives={cq.lives} /></div>
        <p className="mt-3 text-sm text-slate-300">One life lost. Try cheaper, stronger combinations.</p>
        <p className="mt-2 text-[12px] text-amber-200/85">✦ {def.tip}</p>
        <button type="button" onClick={onRetry} className={`${btnPrimary} mt-5 w-full`}>↺ Retry Level {def.id}</button>
      </Card>
    );
  }

  if (cq.status === "game_over") {
    return (
      <Card tone="#f87171">
        <p className="text-[10px] uppercase tracking-[0.4em] text-rose-300">Campaign over</p>
        <h2 className="mt-1 text-xl font-light text-white">No lives left</h2>
        <p className="mt-3 text-sm text-slate-300">Your stars and best scores are kept.</p>
        <button type="button" onClick={onRestartCampaign} className={`${btnPrimary} mt-5 w-full`}>Start a new campaign</button>
        <Link href="/" className="mt-3 block text-xs text-slate-400 hover:text-white">Home</Link>
      </Card>
    );
  }

  return null;
}
