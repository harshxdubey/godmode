"use client";

import { useState } from "react";
import { bestReduction, totalCost } from "@/engine/damage";
import { MAX_POWERS_PER_TURN, POWERS, POWER_IDS } from "@/engine/registry";
import type { PowerId, ResolvedThreat } from "@/engine/types";
import { validateActions } from "@/engine/validation";

interface Props {
  energy: number;
  threats: ResolvedThreat[];
  error: string | null;
  onConfirm: (actions: PowerId[]) => void;
}

/** Compact power dock: pick 1–2 powers (or Pass), see cost + predicted damage, confirm. */
export function PowerCards({ energy, threats, error, onConfirm }: Props) {
  const [selected, setSelected] = useState<PowerId[]>([]);

  const toggle = (id: PowerId) => {
    setSelected((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (id === "pass") return ["pass"];
      const withoutPass = cur.filter((x) => x !== "pass");
      if (withoutPass.length >= MAX_POWERS_PER_TURN) return [withoutPass[1], id];
      return [...withoutPass, id];
    });
  };

  const cost = totalCost(selected);
  const check = selected.length ? validateActions(selected, energy) : null;
  // Preview uses the same engine functions as resolution, so numbers always match.
  const predicted = threats.reduce((s, t) => s + Math.round(t.baseDamage * (1 - bestReduction(t, selected).reduction)), 0);

  return (
    <section className="w-full">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[10px] uppercase tracking-[0.35em] text-[#20BFFF]">Defence · up to {MAX_POWERS_PER_TURN}</h2>
        <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500">
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 align-middle" /> counters threat
        </span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-9">
        {POWER_IDS.map((id) => {
          const p = POWERS[id];
          const isSel = selected.includes(id);
          const tooExpensive = !isSel && p.cost > energy - cost;
          const helps = threats.some((t) => (p.reductions[t.type] ?? 0) > 0);
          return (
            <button
              key={id}
              type="button"
              onClick={() => toggle(id)}
              aria-pressed={isSel}
              title={p.description}
              className={`flex min-h-[48px] flex-col justify-center border px-2 py-1.5 text-left transition active:scale-[0.98] ${
                isSel ? "border-[#20BFFF] bg-[#20BFFF]/10" : "border-white/10 hover:border-white/30"
              } ${tooExpensive ? "opacity-40" : ""}`}
            >
              <span className="flex items-center gap-1.5 text-[13px] text-slate-100">
                {helps && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-label="counters this threat" />}
                {p.heal && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" aria-label="heals if you survive" />}
                <span className="truncate">{p.name}</span>
              </span>
              <span className="font-mono text-[11px] text-slate-400">{p.cost} ⚡</span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-[2.5em] text-xs text-slate-400" aria-live="polite">
          {selected.length === 0 ? (
            "Tap a power to see what it does and its cost."
          ) : (
            <>
              <div className="text-slate-300">{selected.map((id) => POWERS[id].description).join("  ·  ")}</div>
              Cost <span className="font-mono text-slate-100">{cost}</span>/{energy} · predicted damage{" "}
              <span className="font-mono text-rose-300">{predicted}</span>
            </>
          )}
          {check && !check.ok && <div className="text-amber-300">{check.error}</div>}
          {error && <div className="text-rose-300">{error}</div>}
        </div>
        <button
          type="button"
          disabled={!check?.ok}
          onClick={() => check?.ok && onConfirm(check.actions)}
          className="min-h-[48px] shrink-0 bg-[#20BFFF] px-8 text-sm font-semibold uppercase tracking-[0.2em] text-[#02030a] transition enabled:hover:bg-[#5fd2ff] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-500"
        >
          Confirm
        </button>
      </div>
    </section>
  );
}
