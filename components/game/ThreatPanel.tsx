"use client";

import { PRACTICE_OPPONENT_LABEL } from "@/engine/practiceOpponent";
import { THREATS } from "@/engine/registry";
import type { ResolvedThreat } from "@/engine/types";
import { SEVERITY_LABEL, THREAT_STYLE } from "./theme";

/** Incoming-threat readout at the top of the control dock (keeps the planet unobstructed). */
export function ThreatPanel({ threats }: { threats: ResolvedThreat[] }) {
  return (
    <section aria-live="polite" className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-white/5 pb-2">
      <h2 className="text-[10px] uppercase tracking-[0.4em] text-rose-300/80">CHAOS · incoming</h2>
      <ul className="flex flex-wrap gap-x-6">
        {threats.map((t) => {
          const s = THREAT_STYLE[t.type];
          return (
            <li key={t.type} className="text-base font-light tracking-wide sm:text-lg" style={{ color: s.color, textShadow: `0 0 18px ${s.color}88` }}>
              <span aria-hidden className="mr-1">{s.icon}</span>
              {THREATS[t.type].name}
              <span className="ml-2 align-middle text-[11px] uppercase tracking-[0.2em] text-slate-400">
                {SEVERITY_LABEL[t.severity]} · <span className="font-mono text-slate-100">{t.baseDamage}</span> dmg
              </span>
            </li>
          );
        })}
      </ul>
      <span className="text-[9px] uppercase tracking-[0.25em] text-amber-300/70 sm:ml-auto">{PRACTICE_OPPONENT_LABEL}</span>
    </section>
  );
}
