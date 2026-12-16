"use client";

import { Icon } from "./Icon";
import { PLANETS } from "./planets";
import { Sheet } from "./Sheet";

export function PlanetPicker({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Planets" onClose={onClose}>
      <ul className="mt-1 divide-y divide-white/[0.06]">
        {PLANETS.map((p) => (
          <li key={p.id} className={`flex items-center gap-4 py-3.5 ${p.available ? "" : "opacity-45"}`}>
            <span className="h-10 w-10 shrink-0 rounded-full shadow-[0_0_18px_rgb(120_170_255/0.15)]" style={{ background: p.swatch }} />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] text-white">{p.name}</div>
              <div className="gm-label mt-1 truncate normal-case tracking-[0.06em]">
                {p.stats.map((s) => `${s.value}${s.unit ? ` ${s.unit}` : ""}`).join("  ·  ")}
              </div>
            </div>
            {p.available ? (
              <span className="h-2 w-2 rounded-full bg-[var(--gm-accent)]" aria-label="Selected" />
            ) : (
              <Icon name="lock" size={16} className="text-[var(--gm-faint)]" />
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
