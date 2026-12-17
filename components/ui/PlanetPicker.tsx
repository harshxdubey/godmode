"use client";

import { Icon } from "./Icon";
import { CITIES, PLANETS } from "./planets";

/**
 * The Kalpa Sector city is hidden from the public build until its street layout and landmark placement
 * are independently fictionalised (today only the names are fictional). Set NEXT_PUBLIC_SHOW_CITY=1
 * (not a secret) to show it in a local/dev build. The dev hook can still select it for testing.
 */
const SHOW_CITY = process.env.NEXT_PUBLIC_SHOW_CITY === "1";
import { Sheet } from "./Sheet";

type TargetId = "earth" | "kalpa";

interface Props {
  onClose: () => void;
  /** The target on screen now. */
  current?: TargetId;
  /** Free Destruction: pick a target. Omitted → the list is information only. */
  onSelect?: (id: TargetId) => void;
}

function Row({
  name, swatch, stats, available, selected, onClick, square = false,
}: { name: string; swatch: string; stats: string; available: boolean; selected: boolean; onClick?: () => void; square?: boolean }) {
  const body = (
    <>
      <span className={`h-10 w-10 shrink-0 shadow-[0_0_18px_rgb(120_170_255/0.15)] ${square ? "rounded-xl" : "rounded-full"}`} style={{ background: swatch }} />
      <div className="min-w-0 flex-1 text-left">
        <div className="text-[15px] text-white">{name}</div>
        <div className="gm-label mt-1 truncate normal-case tracking-[0.06em]">{stats}</div>
      </div>
      {!available ? (
        <Icon name="lock" size={16} className="text-[var(--gm-faint)]" />
      ) : selected ? (
        <span className="h-2 w-2 rounded-full bg-[var(--gm-accent)]" aria-label="Selected" />
      ) : (
        <span className="h-2 w-2 rounded-full border border-white/25" aria-hidden />
      )}
    </>
  );
  return (
    <li className={available ? "" : "opacity-45"}>
      {available && onClick ? (
        <button type="button" onClick={onClick} className="gm-focus flex w-full items-center gap-4 py-3.5" aria-pressed={selected}>
          {body}
        </button>
      ) : (
        <div className="flex items-center gap-4 py-3.5">{body}</div>
      )}
    </li>
  );
}

export function PlanetPicker({ onClose, current = "earth", onSelect }: Props) {
  const fmt = (stats: { value: string; unit?: string }[]) => stats.map((s) => `${s.value}${s.unit ? ` ${s.unit}` : ""}`).join("  ·  ");
  return (
    <Sheet title="Targets" onClose={onClose}>
      <div className="gm-label mt-2">Planets</div>
      <ul className="mt-1 divide-y divide-white/[0.06]">
        {PLANETS.map((p) => (
          <Row
            key={p.id}
            name={p.name}
            swatch={p.swatch}
            stats={fmt(p.stats)}
            available={p.available}
            selected={p.id === current}
            onClick={p.id === "earth" && onSelect ? () => onSelect("earth") : undefined}
          />
        ))}
      </ul>
      {SHOW_CITY && <>
      <div className="gm-label mt-5">Cities</div>
      <ul className="mt-1 divide-y divide-white/[0.06]">
        {CITIES.map((c) => (
          <Row
            key={c.id}
            name={c.name}
            swatch={c.swatch}
            stats={onSelect ? fmt(c.stats) : "Free Destruction only"}
            available={!!onSelect}
            selected={c.id === current}
            onClick={onSelect ? () => onSelect(c.id) : undefined}
            square
          />
        ))}
      </ul>
      </>}
    </Sheet>
  );
}
