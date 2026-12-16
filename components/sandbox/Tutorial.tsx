"use client";

// Three contextual coach marks, each dismissed by doing the thing it describes.
//   1. Tap the planet   → advances on the first strike
//   2. Choose a power   → advances when the selected power changes
//   3. Rotate and zoom  → "Got it"
// Never blocks the planet: the marks float, and the planet stays interactive underneath.

import { useState } from "react";
import { setTutorialDone } from "@/lib/tutorial";

interface Props {
  /** strikes so far (impacts + sustained fire) */
  strikes: number;
  selected: string;
}

const STEPS = [
  { title: "Tap the planet", body: "Strike anywhere on the surface." },
  { title: "Choose a power", body: "Each one leaves a different scar." },
  { title: "Drag to rotate", body: "Pinch or scroll to zoom." },
] as const;

export function Tutorial({ strikes, selected }: Props) {
  const [base] = useState({ strikes, selected });
  const [manual, setManual] = useState(0);
  // derived progress: the player's own actions move the tutorial on
  let step = manual;
  if (step === 0 && strikes > base.strikes) step = 1;
  if (step === 1 && selected !== base.selected) step = 2;
  if (step >= STEPS.length) return null;
  const s = STEPS[step];
  const atDock = step === 1;

  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      {step === 0 && (
        <span className="absolute left-1/2 top-1/2 -ml-8 -mt-8 h-16 w-16 rounded-full border border-white/50 gm-pulse" aria-hidden />
      )}
      <div
        key={step}
        className={`gm-surface gm-rise pointer-events-auto absolute left-1/2 flex w-[min(320px,calc(100vw-32px))] -translate-x-1/2 items-center gap-3 rounded-2xl py-3 pl-4 pr-2 ${
          atDock ? "bottom-[calc(max(16px,env(safe-area-inset-bottom))+150px)]" : "top-[calc(50%+56px)]"
        }`}
        role="status"
      >
        <span className="gm-value text-[11px] text-[var(--gm-faint)]">{step + 1}/3</span>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-medium text-white">{s.title}</div>
          <div className="text-[12px] text-[var(--gm-dim)]">{s.body}</div>
        </div>
        <button
          type="button"
          onClick={() => (step === STEPS.length - 1 ? setTutorialDone(true) : setManual(step + 1))}
          className="min-h-10 shrink-0 rounded-full px-3 text-[13px] text-[var(--gm-accent)]"
        >
          {step === STEPS.length - 1 ? "Got it" : "Next"}
        </button>
        <button type="button" onClick={() => setTutorialDone(true)} className="sr-only focus:not-sr-only">Skip tutorial</button>
      </div>
    </div>
  );
}
