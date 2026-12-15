"use client";

import { POWERS, THREATS } from "@/engine/registry";
import type { TurnResult } from "@/engine/types";
import { THREAT_STYLE } from "./theme";

/** Exact breakdown of what the engine computed — the same numbers the HUD shows. */
export function TurnReport({ result }: { result: TurnResult }) {
  return (
    <div className="text-sm text-slate-300">
      <p>
        You used <b className="text-white">{result.actions.map((a) => POWERS[a].name).join(" + ")}</b> (−{result.energyCost} energy).
      </p>
      <ul className="mt-2 space-y-1">
        {result.threats.map((t) => (
          <li key={t.type}>
            <span style={{ color: THREAT_STYLE[t.type].color }}>{THREATS[t.type].name}</span>: {t.baseDamage} base
            {t.reducedBy ? ` − ${Math.round(t.reduction * 100)}% (${POWERS[t.reducedBy].name})` : " − no protection"} ={" "}
            <b className="font-mono text-rose-300">{t.damage}</b> damage
          </li>
        ))}
      </ul>
      <p className="mt-2">
        Health {result.healthBefore} → <b className="text-white">{result.healthAfter}</b>
        {result.healed > 0 && <span className="text-emerald-300"> (repaired +{result.healed})</span>} · Energy{" "}
        {result.energyBefore} → <b className="text-white">{result.energyAfter}</b>
        {result.energyRecovered > 0 && <span className="text-sky-300"> (+{result.energyRecovered} recovery)</span>}
      </p>
    </div>
  );
}
