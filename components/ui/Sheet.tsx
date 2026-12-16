"use client";

import { useEffect } from "react";
import { Icon } from "./Icon";

/**
 * Floating panel: a bottom sheet on phones (thumb reach), a small popover at the top right on
 * larger screens. Tap outside or the close button to dismiss.
 */
export function Sheet({ title, onClose, children, side = "right" }: { title: string; onClose: () => void; children: React.ReactNode; side?: "right" | "left" }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-black/30 sm:bg-transparent" onClick={onClose} />
      <section
        className={`gm-surface gm-rise absolute inset-x-2 bottom-2 rounded-[28px] px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 sm:inset-x-auto sm:bottom-auto sm:top-[max(72px,calc(env(safe-area-inset-top)+64px))] sm:w-[320px] sm:rounded-3xl sm:pb-5 ${
          side === "right" ? "sm:right-5" : "sm:left-5"
        }`}
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-white/20 sm:hidden" />
        <header className="flex items-center justify-between">
          <h2 className="gm-label">{title}</h2>
          <button type="button" onClick={onClose} className="gm-icon-btn -mr-3 h-10 w-10 text-[var(--gm-dim)]" aria-label={`Close ${title}`}>
            <Icon name="close" size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
