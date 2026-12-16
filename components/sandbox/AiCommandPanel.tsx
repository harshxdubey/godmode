"use client";

// AI Power Forge entry. The AI is NOT connected yet, and the sheet says so in one line.
// Nothing here simulates AI.

import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";

export function AiCommandPanel({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Power Forge" onClose={onClose}>
      <div className="mt-2 flex items-start gap-3 rounded-2xl bg-white/[0.05] p-3">
        <Icon name="forge" size={18} className="mt-0.5 shrink-0 text-[var(--gm-faint)]" />
        <textarea
          disabled
          rows={3}
          placeholder="Describe a power to invent…"
          className="w-full resize-none bg-transparent text-[15px] text-white placeholder:text-[var(--gm-faint)] disabled:cursor-not-allowed"
        />
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-[var(--gm-faint)]">Arrives with the AI update. Not connected yet — nothing here is simulated.</p>
    </Sheet>
  );
}
