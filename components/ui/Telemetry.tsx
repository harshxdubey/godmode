// Small mission-control readouts shared by every screen.

export function Readout({ label, value, unit, align = "left" }: { label: string; value: string; unit?: string; align?: "left" | "right" }) {
  return (
    <div className={align === "right" ? "text-right" : ""}>
      <div className="gm-label">{label}</div>
      <div className="gm-value mt-1 text-[13px] leading-none">
        {value}
        {unit && <span className="ml-1 text-[10px] text-[var(--gm-faint)]">{unit}</span>}
      </div>
    </div>
  );
}

/** Thin telemetry bar (integrity, energy). */
export function Meter({ value, max = 100, tone = "var(--gm-text)", label }: { value: number; max?: number; tone?: string; label: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 10) / 10} aria-valuemin={0} aria-valuemax={max}>
      <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: tone }} />
    </div>
  );
}

export function formatCoord(lat: number, lon: number): string {
  const la = `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? "N" : "S"}`;
  const lo = `${Math.abs(lon).toFixed(1)}°${lon >= 0 ? "E" : "W"}`;
  return `${la}  ${lo}`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `T+${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
