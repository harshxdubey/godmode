"use client";

import { PRACTICE_OPPONENT_LABEL } from "@/engine/practiceOpponent";
import { THREATS } from "@/engine/registry";
import type { ResolvedThreat } from "@/engine/types";
import { SEVERITY_LABEL, THREAT_STYLE } from "./theme";

export function ThreatPanel({ threats }: { threats: ResolvedThreat[] }) {
  return (
    <section aria-live="polite" className="w-full rounded-2xl border border-white/10 bg-[#0b1224]/80 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.25em] text-rose-300">CHAOS attacks</h2>
        <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
          {PRACTICE_OPPONENT_LABEL}
        </span>
      </div>
      <ul className="mt-2 flex flex-col gap-2 sm:flex-row">
        {threats.map((t) => {
          const s = THREAT_STYLE[t.type];
          return (
            <li key={t.type} className="flex flex-1 items-center gap-3 rounded-xl border p-2" style={{ borderColor: `${s.color}66`, background: `${s.color}14` }}>
              <span className="text-2xl" aria-hidden style={{ color: s.color }}>{s.icon}</span>
              <div className="min-w-0">
                <div className="font-semibold" style={{ color: s.color }}>{THREATS[t.type].name}</div>
                <div className="text-xs text-slate-300">
                  {SEVERITY_LABEL[t.severity]} severity · <b className="font-mono text-white">{t.baseDamage}</b> base damage
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
