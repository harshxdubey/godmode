"use client";

// Expandable AI command panel. The AI agent is NOT connected yet, and this panel says so plainly.
// Nothing here simulates AI. In the AI phase, the input will be sent to a server route that
// returns validated commands (see sandbox/commands.ts).

export function AiCommandPanel({ onClose }: { onClose: () => void }) {
  return (
    <section className="pointer-events-auto mb-2 rounded-xl border border-white/15 bg-black/70 p-3 backdrop-blur-sm" aria-label="AI command panel">
      <div className="flex items-center justify-between">
        <h2 className="text-[10px] uppercase tracking-[0.3em] text-[#20BFFF]">AI command</h2>
        <button type="button" onClick={onClose} className="min-h-[32px] px-2 text-xs text-slate-400 hover:text-white" aria-label="Close AI panel">
          ✕
        </button>
      </div>
      <textarea
        disabled
        rows={2}
        placeholder="e.g. “Rain three asteroids on the Sahara, then strike Tokyo.”"
        className="mt-2 w-full resize-none rounded-lg border border-white/10 bg-white/5 p-2 text-sm text-slate-300 placeholder:text-slate-500 disabled:cursor-not-allowed"
      />
      <p className="mt-2 text-[11px] leading-relaxed text-amber-200/80">
        Not connected yet. Natural-language commands will be handled by the school-approved AI model in the AI phase.
        Nothing in this panel is simulated.
      </p>
    </section>
  );
}
