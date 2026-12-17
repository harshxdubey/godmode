"use client";

import { Icon } from "@/components/ui/Icon";
import { SANDBOX_POWERS, type SandboxPowerId } from "@/sandbox/registry";
import { PowerIcon } from "./PowerIcon";

/** Display order: impacts first, then beams and gravity, then planet-scale. */
export const DOCK_ORDER: SandboxPowerId[] = ["asteroid", "meteor_shower", "laser", "freeze", "black_hole", "core_meltdown"];

interface Props {
  selected: SandboxPowerId;
  onSelect: (id: SandboxPowerId) => void;
  /** Conquest: powers the player cannot afford are dimmed. */
  affordable?: (id: SandboxPowerId) => boolean;
  /** Free Destruction: the AI Power Forge entry. */
  onForge?: () => void;
  /** Conquest levels 2–3: the planet's adaptive resistance to each power, in percent. */
  resist?: Partial<Record<string, number>>;
}

const RESIST_TINT: Record<SandboxPowerId, string> = {
  asteroid: "#ffb36b", meteor_shower: "#ff8a5c", black_hole: "#b48cff", laser: "#ff4d6d", freeze: "#bfe8ff", core_meltdown: "#ff6a2a",
};

/** One thumb-reachable row of illustrated powers. No categories, no labels: the icon is the button. */
export function PowerDock({ selected, onSelect, affordable, onForge, resist }: Props) {
  return (
    <nav className="gm-surface pointer-events-auto mx-auto flex w-max max-w-full items-center gap-0.5 overflow-x-auto rounded-[26px] p-1.5 [scrollbar-width:none]" aria-label="Powers">
      {DOCK_ORDER.map((id) => {
        const p = SANDBOX_POWERS[id];
        const isSel = id === selected;
        const poor = affordable ? !affordable(id) : false;
        const res = resist?.[id] ?? 0;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            aria-pressed={isSel}
            aria-label={res > 0 ? `${p.name}, resisted ${res}%` : p.name}
            title={res > 0 ? `${p.name} · resisted ${res}%` : p.name}
            data-tutorial={id === "meteor_shower" ? "dock" : undefined}
            className={`gm-focus relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[20px] transition duration-300 ease-[var(--gm-ease)] active:scale-90 sm:h-14 sm:w-14 ${
              isSel ? "bg-white/[0.13]" : "hover:bg-white/[0.06]"
            } ${poor ? "opacity-30" : ""}`}
          >
            <PowerIcon id={id} className={`h-8 w-8 transition-transform duration-300 sm:h-9 sm:w-9 ${isSel ? "scale-110" : ""}`} />
            {res > 0 && (
              // adaptive resistance: a ring in the power's colour, stronger as the planet adapts
              <span
                aria-hidden
                className="pointer-events-none absolute inset-1 rounded-[17px] transition-opacity duration-500"
                style={{ boxShadow: `inset 0 0 0 1.5px ${RESIST_TINT[id]}`, opacity: Math.min(1, 0.25 + res / 80) }}
              />
            )}
            <span className={`absolute bottom-1 h-[3px] w-[3px] rounded-full bg-[var(--gm-accent)] transition-opacity ${isSel ? "opacity-100" : "opacity-0"}`} />
          </button>
        );
      })}
      {onForge && (
        <>
          <span className="mx-1 h-7 w-px shrink-0 bg-white/10" />
          <button type="button" onClick={onForge} aria-label="Power Forge" title="Power Forge" className="gm-icon-btn h-12 w-12 shrink-0 text-[var(--gm-dim)] sm:h-14 sm:w-14">
            <Icon name="forge" size={22} />
          </button>
        </>
      )}
    </nav>
  );
}
