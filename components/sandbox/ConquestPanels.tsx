"use client";

// Conquest overlays: mission briefing before an attempt, then the outcome. One goal line, the
// numbers that matter, one primary action. Gameplay is never interrupted while an attempt runs.

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Readout } from "@/components/ui/Telemetry";
import type { ConquestProgress } from "@/lib/conquestProgress";
import { CAMPAIGN_LIVES, CONQUEST_LEVELS, LEVEL_IDS, cheapestCost, type ConquestState, type LevelId } from "@/sandbox/conquest";

/** Campaign lives as three small capsules. */
export function Lives({ lives }: { lives: number }) {
  return (
    <span className="flex items-center gap-1" aria-label={`${lives} of ${CAMPAIGN_LIVES} lives left`}>
      {Array.from({ length: CAMPAIGN_LIVES }, (_, i) => (
        <span key={i} className={`h-[5px] w-4 rounded-full transition-colors duration-500 ${i < lives ? "bg-white" : "bg-white/15"}`} />
      ))}
    </span>
  );
}

export function Stars({ n, size = 28 }: { n: number; size?: number }) {
  return (
    <span className="flex justify-center gap-1.5" aria-label={`${n} of 3 stars`}>
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={`${i <= n ? "gm-star text-white drop-shadow-[0_0_12px_rgb(255_255_255/0.55)]" : "gm-rise text-white/12"}`}
          style={{ animationDelay: `${250 + i * 220}ms` }}
        >
          <Icon name="star" size={size} />
        </span>
      ))}
    </span>
  );
}

interface Props {
  cq: ConquestState;
  progress: ConquestProgress;
  /** Outcome waits until the destruction sequence has played. */
  showResult: boolean;
  newBest: boolean;
  onBegin: () => void;
  onRetry: () => void;
  onNext: () => void;
  onSelectLevel: (l: LevelId) => void;
  onRestartCampaign: () => void;
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-end justify-center bg-black/25 p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center sm:p-6">
      <div className="gm-surface gm-rise pointer-events-auto w-full max-w-[380px] rounded-[30px] px-7 pb-6 pt-7 text-center">{children}</div>
    </div>
  );
}

const mission = (id: number) => `Mission ${String(id).padStart(2, "0")}`;

export function ConquestPanels({ cq, progress, showResult, newBest, onBegin, onRetry, onNext, onSelectLevel, onRestartCampaign }: Props) {
  const def = CONQUEST_LEVELS[cq.level];

  if (cq.status === "briefing") {
    return (
      <Panel>
        <div className="gm-label">{mission(def.id)}</div>
        <h2 className="mt-2 text-[28px] font-light tracking-tight text-white">{def.name}</h2>
        <p className="mt-2 text-[15px] text-[var(--gm-dim)]">{def.brief}</p>

        <div className="mt-6 grid grid-cols-3 gap-2 border-y border-white/[0.07] py-4">
          <Readout label="Target" value={def.planetName} />
          <Readout label="Energy" value={String(def.energy)} />
          <div>
            <div className="gm-label">Lives</div>
            <div className="mt-2 flex justify-center"><Lives lives={cq.lives} /></div>
          </div>
        </div>
        <p className="mt-4 text-[13px] text-[var(--gm-faint)]">{def.tip}</p>

        <button type="button" onClick={onBegin} className="gm-primary gm-focus mt-6 w-full">Begin</button>

        {/* mission path */}
        <div className="mt-6 flex items-center justify-center" role="group" aria-label="Missions">
          {LEVEL_IDS.map((id, i) => {
            const l = CONQUEST_LEVELS[id];
            const open = l.available && id <= progress.unlocked;
            const best = progress.records[id]?.bestStars ?? 0;
            const current = cq.level === id;
            return (
              <div key={id} className="flex items-center">
                {i > 0 && <span className="h-px w-8 bg-white/12" />}
                <button
                  type="button"
                  disabled={!open}
                  onClick={() => onSelectLevel(id)}
                  aria-pressed={current}
                  aria-label={`${mission(id)}: ${l.name}${open ? "" : " (locked)"}`}
                  title={l.name}
                  className="flex h-12 w-12 flex-col items-center justify-center"
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full font-mono text-[12px] transition ${
                      current ? "bg-white text-black" : open ? "text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.3)]" : "text-[var(--gm-faint)] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]"
                    }`}
                  >
                    {open ? id : <Icon name="lock" size={13} />}
                  </span>
                  <span className="mt-1 flex gap-px">
                    {[1, 2, 3].map((s) => (
                      <span key={s} className={`h-[3px] w-[3px] rounded-full ${s <= best ? "bg-white" : "bg-white/12"}`} />
                    ))}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </Panel>
    );
  }

  if (cq.status === "won" && showResult && cq.result) {
    const r = cq.result;
    const next = CONQUEST_LEVELS[Math.min(3, cq.level + 1) as LevelId];
    const best = progress.records[cq.level]?.bestScore ?? r.score;
    const finale = cq.level === 3;
    return (
      <Panel>
        <div className={`gm-label ${finale ? "text-[var(--gm-accent)]" : ""}`}>{finale ? "Campaign complete" : `${def.planetName} destroyed`}</div>
        <div className="mt-4"><Stars n={r.stars} size={30} /></div>
        <div className="gm-value mt-5 text-[44px] font-light leading-none tracking-tight">{r.score.toLocaleString()}</div>
        <div className={`gm-label mt-2 ${newBest ? "text-[var(--gm-accent)]" : ""}`}>{newBest ? "New record" : `Record ${best.toLocaleString()}`}</div>

        <div className="mt-6 grid grid-cols-2 gap-2 border-y border-white/[0.07] py-4">
          <Readout label="Energy left" value={String(Math.round(r.energyLeft))} />
          <Readout label="Time" value={`${Math.round(r.seconds)}`} unit="s" />
        </div>

        <div className="mt-6 flex flex-col gap-1">
          {cq.level < 3 && next.available ? (
            <button type="button" onClick={onNext} className="gm-primary gm-focus w-full">Next · {next.planetName}</button>
          ) : (
            <button type="button" onClick={onRetry} className="gm-primary gm-focus w-full">Replay</button>
          )}
          {finale && <button type="button" onClick={onRestartCampaign} className="gm-secondary">New campaign</button>}
          {cq.level < 3 && !next.available && (
            <p className="mt-2 flex items-center justify-center gap-1.5 text-[12px] text-[var(--gm-faint)]">
              <Icon name="lock" size={12} /> {mission(next.id)} · {next.name} — in development
            </p>
          )}
          {cq.level < 3 && next.available && (
            <button type="button" onClick={onRetry} className="gm-secondary">Replay</button>
          )}
          <Link href="/" className="gm-secondary">Home</Link>
        </div>
      </Panel>
    );
  }

  if (cq.status === "failed") {
    const outOfEnergy = cq.energy < cheapestCost();
    return (
      <Panel>
        <div className="gm-label text-[var(--gm-alert)]">{outOfEnergy ? "Energy depleted" : "Attempt abandoned"}</div>
        <h2 className="mt-2 text-[26px] font-light tracking-tight text-white">{def.planetName} survived.</h2>
        <div className="mt-5 flex justify-center"><Lives lives={cq.lives} /></div>
        <p className="mt-5 text-[13px] text-[var(--gm-faint)]">{def.tip}</p>
        <button type="button" onClick={onRetry} className="gm-primary gm-focus mt-6 w-full">
          <Icon name="reset" size={18} /> Try again
        </button>
      </Panel>
    );
  }

  if (cq.status === "game_over") {
    return (
      <Panel>
        <div className="gm-label text-[var(--gm-alert)]">Campaign over</div>
        <h2 className="mt-2 text-[26px] font-light tracking-tight text-white">No lives left.</h2>
        <p className="mt-2 text-[14px] text-[var(--gm-dim)]">Stars and records are kept.</p>
        <button type="button" onClick={onRestartCampaign} className="gm-primary gm-focus mt-6 w-full">New campaign</button>
        <Link href="/" className="gm-secondary mt-1 w-full">Home</Link>
      </Panel>
    );
  }

  return null;
}
