"use client";

// Phase 1 placeholder planet (pure CSS). Replaced by a real-time R3F Earth in Phase 2.
// It only *displays* engine results; it never computes gameplay.

import type { ResolvedThreat, TurnResult } from "@/engine/types";
import { THREAT_STYLE } from "./theme";

interface Props {
  health: number;
  threats: ResolvedThreat[];
  lastResult: TurnResult | null;
  showThreat: boolean;
}

export function PlaceholderPlanet({ health, threats, lastResult, showThreat }: Props) {
  // Surface shifts from healthy blue-green toward scorched red as health drops.
  const hue = Math.round(150 + (health / 100) * 50); // 150..200 healthy, lower = warmer
  const damageHue = Math.round((health / 100) * 200);
  const aura = showThreat && threats[0] ? THREAT_STYLE[threats[0].type].color : "#20BFFF";
  const hitKey = lastResult ? `${lastResult.level}-${lastResult.turn}-${lastResult.totalDamage}` : "none";
  const wasHit = !!lastResult && lastResult.totalDamage > 0;

  return (
    <div className="relative flex aspect-square w-full max-w-[min(55vw,420px)] lg:max-w-[min(70vw,420px)] items-center justify-center">
      {/* threat aura */}
      <div
        className="absolute inset-0 rounded-full blur-2xl transition-colors duration-700 motion-safe:animate-pulse"
        style={{ background: `radial-gradient(circle, ${aura}55 0%, transparent 65%)` }}
      />
      {/* planet body */}
      <div
        key={hitKey}
        className={`relative h-[78%] w-[78%] rounded-full ${wasHit ? "planet-hit" : ""}`}
        role="img"
        aria-label={`Placeholder planet, health ${health} of 100`}
        style={{
          background: `
            radial-gradient(circle at 32% 30%, hsla(${hue},80%,75%,0.9) 0%, transparent 35%),
            radial-gradient(circle at 65% 60%, hsla(${damageHue},70%,35%,0.85) 0%, transparent 40%),
            radial-gradient(circle at 40% 70%, hsla(${hue - 40},60%,30%,0.9) 0%, transparent 45%),
            radial-gradient(circle at 50% 50%, hsl(${hue + 10},65%,32%) 0%, hsl(222,60%,10%) 75%)`,
          boxShadow: `inset -24px -18px 60px rgba(0,0,0,0.85), 0 0 60px ${aura}66, 0 0 2px #20BFFF`,
        }}
      >
        <div className="absolute inset-0 rounded-full planet-spin opacity-40"
          style={{ background: "repeating-linear-gradient(100deg, transparent 0 18px, rgba(255,255,255,0.10) 18px 22px)" }} />
      </div>
      <span className="pointer-events-none absolute bottom-1 rounded bg-black/50 px-2 py-0.5 text-[10px] uppercase tracking-widest text-slate-400">
        2D fallback · 3D graphics unavailable on this device
      </span>
    </div>
  );
}
