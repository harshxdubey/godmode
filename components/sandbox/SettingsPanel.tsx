"use client";

import { Sheet } from "@/components/ui/Sheet";
import type { Quality } from "@/lib/graphics";
import type { SandboxSettings } from "@/lib/sandboxSettings";

interface Props {
  settings: SandboxSettings;
  quality: Quality;
  onChange: (patch: Partial<SandboxSettings>) => void;
  onQuality: () => void;
  onTutorial: () => void;
  onClose: () => void;
}

function Switch({ on, onToggle, label, disabled }: { on: boolean; onToggle: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`gm-focus relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-300 disabled:opacity-35 ${on ? "bg-[var(--gm-accent)]" : "bg-white/15"}`}
    >
      <span className={`absolute top-[3px] h-6 w-6 rounded-full bg-white shadow transition-[left] duration-300 ease-[var(--gm-ease)] ${on ? "left-[23px]" : "left-[3px]"}`} />
    </button>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <span className="text-[14px] text-[var(--gm-dim)]">{label}</span>
      {children}
    </div>
  );
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <Row label={label}>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="gm-range w-32"
        aria-label={label}
      />
    </Row>
  );
}

/** Sound, comfort and graphics (saved in this browser). */
export function SettingsPanel({ settings, quality, onChange, onQuality, onTutorial, onClose }: Props) {
  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="divide-y divide-white/[0.06]">
        <Row label="Sound">
          <Switch label="Sound" on={!settings.muted} onToggle={() => onChange({ muted: !settings.muted })} />
        </Row>
        <Slider label="Volume" value={settings.volume} onChange={(v) => onChange({ volume: v })} />
        <Row label="City sounds and news">
          <Switch label="City sounds and news" on={settings.citySounds} disabled={settings.muted} onToggle={() => onChange({ citySounds: !settings.citySounds })} />
        </Row>
        <Slider label="Camera shake" value={settings.shake} onChange={(v) => onChange({ shake: v })} />
        <Slider label="Flashes" value={settings.flash} onChange={(v) => onChange({ flash: v })} />
        <Row label="Graphics">
          <div className="flex rounded-full bg-white/[0.07] p-0.5 text-[13px]" role="group" aria-label="Graphics quality">
            {(["low", "high"] as const).map((q) => (
              <button
                key={q}
                type="button"
                aria-pressed={quality === q}
                onClick={() => quality !== q && onQuality()}
                className={`min-h-8 rounded-full px-4 capitalize transition ${quality === q ? "bg-white/15 text-white" : "text-[var(--gm-faint)]"}`}
              >
                {q}
              </button>
            ))}
          </div>
        </Row>
        <Row label="Bloom">
          <Switch label="Bloom" on={settings.bloom} disabled={quality === "low"} onToggle={() => onChange({ bloom: !settings.bloom })} />
        </Row>
        <button type="button" onClick={onTutorial} className="flex min-h-12 w-full items-center text-left text-[14px] text-[var(--gm-accent)]">
          Show controls again
        </button>
      </div>
    </Sheet>
  );
}
