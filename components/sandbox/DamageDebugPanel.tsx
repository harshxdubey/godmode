"use client";

// Developer calibration panel for the permanent damage system. Shown ONLY with ?debug=1.
// Reads the canonical grid and scene stats twice a second (never per frame) and previews the map.

import { useEffect, useRef, useState } from "react";
import type { SceneStats } from "@/components/scene/effects/SandboxEffects";
import { MAX_DEPTH, type DamageStats, type PlanetDamage } from "@/sandbox/planetDamage";

type View = "channels" | "depth";

interface Props {
  grid: PlanetDamage;
  stats: () => SceneStats | null;
  segments: number;
  onScenario: () => void;
  spin: boolean;
  onToggleSpin: () => void;
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

export function DamageDebugPanel({ grid, stats, segments, onScenario, spin, onToggleSpin }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View>("channels");
  const [info, setInfo] = useState<{ d: DamageStats; s: SceneStats | null } | null>(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const draw = () => {
      setInfo({ d: grid.stats(), s: stats() });
      const c = canvasRef.current;
      const g = c?.getContext("2d");
      if (!c || !g) return;
      const img = g.createImageData(grid.w, grid.h);
      const b = grid.bytes;
      for (let row = 0; row < grid.h; row++) {
        const src = (grid.h - 1 - row) * grid.w; // grid rows run south → north; draw north up
        for (let col = 0; col < grid.w; col++) {
          const i = (src + col) * 4;
          const o = (row * grid.w + col) * 4;
          if (view === "depth") {
            const h = b[i] - 128; // < 0 crater, > 0 rim
            img.data[o] = h > 0 ? h * 2 : 0;
            img.data[o + 1] = h < 0 ? Math.min(255, -h * 2) : 0;
            img.data[o + 2] = h < 0 ? Math.min(255, -h * 4) : 0;
          } else {
            img.data[o] = b[i + 1]; // char
            img.data[o + 1] = b[i + 2]; // fracture
            img.data[o + 2] = b[i + 3]; // ice
          }
          img.data[o + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    };
    draw();
    const t = setInterval(draw, 500);
    return () => clearInterval(t);
  }, [grid, stats, view]);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="pointer-events-auto rounded-md bg-black/70 px-2 py-1 font-mono text-[10px] text-amber-300">
        DEBUG
      </button>
    );
  }
  const d = info?.d;
  const s = info?.s;
  return (
    <div className="pointer-events-auto w-[272px] rounded-lg border border-amber-400/40 bg-black/80 p-2 font-mono text-[10px] leading-4 text-slate-200 backdrop-blur">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-bold text-amber-300">DAMAGE DEBUG (dev only)</span>
        <button type="button" onClick={() => setOpen(false)} className="px-1 text-slate-400">✕</button>
      </div>
      <canvas ref={canvasRef} width={grid.w} height={grid.h} className="h-[128px] w-full rounded border border-white/10 [image-rendering:pixelated]" />
      <div className="mt-1 flex gap-1">
        {(["channels", "depth"] as View[]).map((v) => (
          <button key={v} type="button" onClick={() => setView(v)} className={`rounded px-1.5 ${view === v ? "bg-amber-400/30 text-amber-200" : "bg-white/5"}`}>
            {v === "channels" ? "R char · G fracture · B ice" : "depth (cyan) · rims (red)"}
          </button>
        ))}
      </div>
      {d && (
        <div className="mt-1 grid grid-cols-2 gap-x-2">
          <span>affected surface</span><span>{pct(d.affected)}</span>
          <span>crust removed</span><span>{pct(d.exposed)}</span>
          <span>fractured</span><span>{pct(d.fractured)}</span>
          <span>ice cover</span><span>{pct(d.iceCover)}</span>
          <span>max depth</span><span>{(d.maxDepth * 100).toFixed(2)}% R ({Math.round((d.maxDepth / MAX_DEPTH) * 100)}% max)</span>
          <span>stamps</span><span>{d.stamps}</span>
          <span>checksum</span><span>{d.checksum}</span>
          <span>grid</span><span>{grid.w}×{grid.h} RGBA8</span>
          <span>surface mesh</span><span>{segments}×{segments / 2}</span>
          {s && (
            <>
              <span>FPS (avg)</span><span>{s.avgFrameMs > 0 ? Math.round(1000 / s.avgFrameMs) : "–"}</span>
              <span>effects</span>
              <span>
                {s.asteroids} rocks · {s.pendingMeteors} queued · {s.particles} particles · {s.debris} debris
                {s.laser ? " · laser" : ""}{s.blackHole ? " · black hole" : ""}{s.meltdown ? " · meltdown" : ""}
              </span>
              <span>live heat spots</span><span>{s.craters} craters · {s.burns} burns · {s.freezes} ice</span>
            </>
          )}
        </div>
      )}
      <button type="button" onClick={onToggleSpin} className="mt-1.5 w-full rounded bg-white/5 py-1">
        {spin ? "Hold planet rotation" : "Resume planet rotation"}
      </button>
      <button type="button" onClick={onScenario} className="mt-1.5 w-full rounded bg-amber-500/20 py-1 text-amber-200 hover:bg-amber-500/30">
        Run deterministic sample scenario
      </button>
    </div>
  );
}
