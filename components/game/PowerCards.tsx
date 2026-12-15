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

/** Player picks 1–2 powers (or Pass), sees cost + predicted damage, then confirms. */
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
    <section className="w-full rounded-2xl border border-white/10 bg-[#0b1224]/80 p-3">
      <h2 className="text-xs font-semibold uppercase tracking-[0.25em] text-[#20BFFF]">
        Choose a defence <span className="normal-case tracking-normal text-slate-400">(up to {MAX_POWERS_PER_TURN})</span>
      </h2>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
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
              className={`min-h-[64px] rounded-xl border p-2 text-left transition active:scale-[0.98] ${
                isSel
                  ? "border-[#20BFFF] bg-[#20BFFF]/15 shadow-[0_0_18px_#20BFFF55]"
                  : "border-white/10 bg-white/[0.03] hover:border-white/30"
              } ${tooExpensive ? "opacity-45" : ""}`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-slate-100">{p.name}</span>
                <span className="rounded bg-black/40 px-1.5 font-mono text-xs text-[#9fdcff]">{p.cost}⚡</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{p.description}</p>
              {helps && <p className="mt-0.5 text-[10px] font-medium text-emerald-300">Works on this threat</p>}
              {p.heal && <p className="mt-0.5 text-[10px] font-medium text-sky-300">Heals if you survive</p>}
            </button>
          );
        })}
      </div>

      {/* Sticky on phones so Confirm is always reachable without scrolling. */}
      <div className="sticky bottom-0 -mx-3 -mb-3 mt-3 flex flex-col gap-2 rounded-b-2xl border-t border-white/10 bg-[#0b1224]/95 p-3 backdrop-blur sm:static sm:mx-0 sm:mb-0 sm:flex-row sm:items-center sm:justify-between sm:border-0 sm:bg-transparent sm:p-0">
        <div className="text-sm text-slate-300" aria-live="polite">
          {selected.length === 0 ? (
            "Tap a power card to select it."
          ) : (
            <>
              Cost <b className="font-mono text-white">{cost}</b> / {energy} energy · predicted damage{" "}
              <b className="font-mono text-rose-300">{predicted}</b>
            </>
          )}
          {check && !check.ok && <div className="text-amber-300">{check.error}</div>}
          {error && <div className="text-rose-300">{error}</div>}
        </div>
        <button
          type="button"
          disabled={!check?.ok}
          onClick={() => check?.ok && onConfirm(check.actions)}
          className="min-h-[48px] rounded-xl bg-gradient-to-r from-[#20BFFF] to-[#8B5CF6] px-6 font-semibold text-white shadow-lg transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Confirm defence
        </button>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Natural-language commands (“shield the planet from the flare”) arrive with the AI in Phase 4.</p>
    </section>
  );
}
