"use client";

import type { Quality } from "@/lib/graphics";
import type { SandboxSettings } from "@/lib/sandboxSettings";

interface Props {
  settings: SandboxSettings;
  quality: Quality;
  onChange: (patch: Partial<SandboxSettings>) => void;
  onClose: () => void;
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-slate-300">{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="w-28 accent-[#20BFFF]"
        aria-label={label}
      />
    </label>
  );
}

/** Sound, camera shake, flash and bloom controls (saved in this browser). */
export function SettingsPanel({ settings, quality, onChange, onClose }: Props) {
  return (
    <div className="pointer-events-auto absolute right-0 top-12 z-30 w-64 rounded-xl border border-white/15 bg-black/85 p-3 text-xs backdrop-blur-md">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-[0.25em] text-slate-400">Sound &amp; effects</span>
        <button type="button" onClick={onClose} aria-label="Close settings" className="h-7 w-7 rounded-full text-slate-400 hover:text-white">✕</button>
      </div>
      <label className="flex items-center justify-between py-1.5">
        <span className="text-slate-300">Sound</span>
        <button
          type="button"
          onClick={() => onChange({ muted: !settings.muted })}
          aria-pressed={!settings.muted}
          className={`min-h-7 rounded-full px-3 ${settings.muted ? "bg-white/10 text-slate-400" : "bg-[#20BFFF]/25 text-white"}`}
        >
          {settings.muted ? "Off" : "On"}
        </button>
      </label>
      <Slider label="Volume" value={settings.volume} onChange={(v) => onChange({ volume: v })} />
      <Slider label="Camera shake" value={settings.shake} onChange={(v) => onChange({ shake: v })} />
      <Slider label="Flashes" value={settings.flash} onChange={(v) => onChange({ flash: v })} />
      <label className="flex items-center justify-between py-1.5">
        <span className={quality === "high" ? "text-slate-300" : "text-slate-500"}>Bloom glow {quality === "low" && "(High GFX)"}</span>
        <button
          type="button"
          disabled={quality === "low"}
          onClick={() => onChange({ bloom: !settings.bloom })}
          aria-pressed={settings.bloom}
          className={`min-h-7 rounded-full px-3 disabled:opacity-40 ${settings.bloom ? "bg-[#20BFFF]/25 text-white" : "bg-white/10 text-slate-400"}`}
        >
          {settings.bloom ? "On" : "Off"}
        </button>
      </label>
      <p className="pt-1 text-[10px] leading-snug text-slate-500">All sounds are generated live in your browser. Lower shake and flashes if they are uncomfortable.</p>
    </div>
  );
}
