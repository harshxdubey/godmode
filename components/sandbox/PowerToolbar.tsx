"use client";

import { CATEGORIES, SANDBOX_POWERS, type PowerCategory, type SandboxPowerId } from "@/sandbox/registry";
import { PowerIcon } from "./PowerIcon";

interface Props {
  openCategory: PowerCategory | null;
  onToggleCategory: (c: PowerCategory) => void;
  selected: SandboxPowerId;
  onSelect: (id: SandboxPowerId) => void;
  /** Conquest: energy label per power (e.g. "20" or "4/s"). */
  costs?: Partial<Record<SandboxPowerId, string>>;
  /** Conquest: powers the player cannot afford right now are dimmed. */
  affordable?: (id: SandboxPowerId) => boolean;
  /** Categories not offered in this mode. */
  hidden?: PowerCategory[];
}

/** Short labels so every category fits on a 320px-wide phone. */
const SHORT_LABEL: Record<PowerCategory, string> = {
  cosmic: "Cosmic",
  energy: "Energy",
  destructive: "Destroy",
  defensive: "Defend",
  ai: "AI",
};

const CATEGORY_GLYPH: Record<PowerCategory, string> = {
  cosmic: "☄",
  energy: "⚡",
  destructive: "✸",
  defensive: "⛨",
  ai: "✦",
};

/** Bottom toolbar: category chips that expand a tray of illustrated square power tiles. */
export function PowerToolbar({ openCategory, onToggleCategory, selected, onSelect, costs, affordable, hidden = [] }: Props) {
  const powers = Object.values(SANDBOX_POWERS).filter((p) => p.category === openCategory);

  return (
    <div className="pointer-events-auto w-full">
      {openCategory && openCategory !== "ai" && (
        <div className="mb-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {powers.map((p) => {
            const isSel = selected === p.id;
            const locked = !p.implemented;
            const poor = affordable ? !affordable(p.id) : false;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelect(p.id)}
                aria-pressed={isSel}
                aria-label={`${p.name}${locked ? ` (coming in Phase ${p.phase})` : ""}`}
                title={p.description}
                className={`relative flex h-[76px] w-[76px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border bg-black/55 backdrop-blur-sm transition duration-200 active:scale-95 ${
                  isSel
                    ? "scale-[1.04] border-[#20BFFF] bg-[radial-gradient(circle_at_50%_35%,#20BFFF2e,#000000a0_70%)] shadow-[0_0_0_1px_#20BFFF,0_0_18px_#20BFFF66]"
                    : "border-white/15 hover:-translate-y-0.5 hover:border-white/35"
                } ${locked || poor ? "opacity-45" : ""}`}
              >
                <PowerIcon id={p.id} />
                <span className="px-0.5 text-center text-[10px] leading-none text-slate-200">{p.name}</span>
                {p.interaction === "hold" && (
                  <span className="absolute left-1 top-1 rounded bg-[#ff2d6a]/25 px-1 text-[8px] font-semibold tracking-wider text-rose-100">HOLD</span>
                )}
                {costs?.[p.id] && (
                  <span className={`absolute right-1 top-1 rounded px-1 font-mono text-[9px] ${poor ? "bg-rose-500/25 text-rose-200" : "bg-[#20BFFF]/20 text-sky-100"}`}>
                    ⚡{costs[p.id]}
                  </span>
                )}
                {locked && (
                  <span className="absolute right-1 top-1 rounded bg-white/10 px-1 text-[8px] font-semibold tracking-wider text-slate-300">
                    {p.phase}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <nav className="flex justify-between gap-1 sm:justify-center sm:gap-2" aria-label="Power categories">
        {CATEGORIES.filter((c) => c.id !== "defensive" && !hidden.includes(c.id)).map((c) => {
          const open = openCategory === c.id;
          const hasSelected = SANDBOX_POWERS[selected].category === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onToggleCategory(c.id)}
              aria-expanded={open}
              aria-label={c.name}
              className={`flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center rounded-lg px-1 text-[10px] uppercase tracking-[0.12em] transition sm:flex-none sm:px-4 ${
                open ? "bg-white/12 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span className={`text-base leading-none ${hasSelected ? "text-[#20BFFF]" : ""}`} aria-hidden>
                {CATEGORY_GLYPH[c.id]}
              </span>
              <span className="mt-1 truncate" title={c.name}>{SHORT_LABEL[c.id]}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
