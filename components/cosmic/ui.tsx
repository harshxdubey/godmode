"use client";

// Cosmic Run — shared pixel UI pieces (DOM side).

import { useEffect, useRef, useState, type ReactNode } from "react";
import type * as PhaserNS from "phaser";
import { allSheets } from "./art/chars/sheets";
import type { Raster } from "./art/chars/raster";
import type { InputState } from "./engine/CosmicScene";

// ---------------------------------------------------------------------------------------------------------------
// Animated sprite straight from the character rasters (no Phaser needed): used by the manual's demonstrations.

let SHEETS: Map<string, Raster[]> | null = null;
function sheet(name: string) {
  if (!SHEETS) SHEETS = new Map(allSheets().map((s) => [s.name, s.frames]));
  return SHEETS.get(name) ?? [];
}

export function PixelSprite({ sheet: name, frames, fps = 8, scale = 3, flip = false, className = "" }: { sheet: string; frames: readonly number[]; fps?: number; scale?: number; flip?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const fr = sheet(name);
    if (!cv || !fr.length) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let i = 0;
    const draw = () => {
      const r = fr[frames[i % frames.length]] ?? fr[0];
      ctx.clearRect(0, 0, cv.width, cv.height);
      for (let y = 0; y < r.h; y++)
        for (let x = 0; x < r.w; x++) {
          const c = r.get(x, y);
          if (!c) continue;
          ctx.fillStyle = c;
          ctx.fillRect(flip ? r.w - 1 - x : x, y, 1, 1);
        }
      i++;
    };
    draw();
    if (reduce || frames.length < 2) return;
    const id = window.setInterval(draw, 1000 / fps);
    return () => window.clearInterval(id);
  }, [name, frames, fps, flip]);
  const r = sheet(name)[0];
  return (
    <canvas
      ref={ref}
      width={r?.w ?? 16}
      height={r?.h ?? 16}
      className={className}
      style={{ width: (r?.w ?? 16) * scale, height: (r?.h ?? 16) * scale, imageRendering: "pixelated" }}
    />
  );
}

/** A frame of any Phaser texture (items, power-ups, hearts) copied into a DOM canvas. */
export function TexIcon({ game, tex, frame = 0, scale = 2, title }: { game: PhaserNS.Game | null; tex: string; frame?: number | string; scale?: number; title?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    if (!game) return;
    let tries = 0;
    let raf = 0;
    const paint = () => {
      const t = game.textures.exists(tex) ? game.textures.get(tex) : null;
      const f = t?.get(frame);
      if (!t || !f || f.name === "__BASE" && t.frameTotal > 1) {
        if (tries++ < 120) raf = requestAnimationFrame(paint);
        return;
      }
      const src = t.getSourceImage() as CanvasImageSource;
      const cv = ref.current;
      if (!cv) return;
      cv.width = f.cutWidth;
      cv.height = f.cutHeight;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
      setSize([f.cutWidth, f.cutHeight]);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [game, tex, frame]);
  return <canvas ref={ref} title={title} aria-label={title} style={{ width: size[0] * scale || undefined, height: size[1] * scale || undefined, imageRendering: "pixelated" }} />;
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`cr-panel ${className}`}>{children}</div>;
}

export function Key({ children }: { children: ReactNode }) {
  return <span className="cr-key text-[13px]">{children}</span>;
}

// ---------------------------------------------------------------------------------------------------------------
// AI evidence panel: shows exactly what the Level Architect / Forge did. Never contains secrets.

export interface LevelSourceInfo {
  source: "ai" | "offline";
  reason: string;
  evidence: unknown;
}

function Section({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="border-t-2 border-[#0b0918] py-2">
      <summary className="cursor-pointer text-[14px] font-bold text-[#ffd66b]">{title}</summary>
      <div className="mt-2 text-[13px] leading-snug">{children}</div>
    </details>
  );
}

export function EvidencePanel({ info, onClose }: { info: LevelSourceInfo; onClose: () => void }) {
  const ev = (info.evidence ?? {}) as Record<string, unknown>;
  const val = (ev.validation ?? null) as { ok: boolean; checks: { name: string; ok: boolean; detail: string }[]; stats: Record<string, number> } | null;
  const req = (ev.request ?? {}) as Record<string, unknown>;
  const pre = (v: unknown) => <pre className="cr-scroll max-h-56 overflow-auto whitespace-pre-wrap break-words bg-[#0d0b1e] p-2 text-[11px] leading-tight">{typeof v === "string" ? v : JSON.stringify(v, null, 2)}</pre>;
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onPointerDown={(e) => e.stopPropagation()}>
      <Panel className="cr-scroll max-h-full w-full max-w-[720px] overflow-auto p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-[20px] font-bold">AI Evidence</h2>
          <button className="cr-btn ghost !min-h-0 !px-3 !py-1 text-[14px]" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[14px]">
          <span className={`cr-chip ${info.source === "ai" ? "ai" : "offline"}`}>{info.source === "ai" ? "AI DESIGNED" : "OFFLINE ADVENTURE"}</span>
          <span>{info.reason}</span>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-3">
          <div>Model: <b>{String(ev.model ?? "none (no AI call)")}</b></div>
          <div>Response time: <b>{ev.responseMs ? `${ev.responseMs} ms` : "—"}</b></div>
          <div>Validation: <b className={val?.ok ? "text-[#7dffa0]" : "text-[#ff8a8a]"}>{val ? (val.ok ? "PASSED" : "FAILED") : "—"}</b></div>
          {val?.stats && <div>Simulated jumps: <b>{val.stats.simulations?.toLocaleString()}</b></div>}
          {val?.stats && <div>Reachable spots: <b>{val.stats.reachedNodes}/{val.stats.standNodes}</b></div>}
          {val?.stats && <div>Crystals reachable: <b>{val.stats.crystalsReachable}/{val.stats.crystalsRequired}</b></div>}
        </div>
        <Section title="Generation request" open>
          {req.knobs ? pre({ world: req.world, seed: req.seed, difficultyTarget: req.difficultyTarget, adaptation: (req.knobs as { reasons?: string[] }).reasons }) : pre({ description: req.description, seed: req.seed })}
        </Section>
        <Section title={`Retrieved knowledge (${(ev.retrieved as unknown[] | undefined)?.length ?? 0} RAG entries)`} open>
          <div className="flex flex-wrap gap-1">
            {((ev.retrieved as { id: string; score: number }[]) ?? []).map((r) => (
              <span key={r.id} className="bg-[#2c2558] px-2 py-[1px]">{r.id} <span className="opacity-60">{r.score}</span></span>
            ))}
          </div>
        </Section>
        <Section title="Validation checks">
          <ul className="space-y-[2px]">
            {(val?.checks ?? []).map((c) => (
              <li key={c.name}>
                <span className={c.ok ? "text-[#7dffa0]" : "text-[#ff8a8a]"}>{c.ok ? "✔" : "✘"}</span> {c.name} — <span className="opacity-75">{c.detail}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title={`Repairs (${(ev.repairs as unknown[] | undefined)?.length ?? 0})`}>{pre(ev.repairs ?? [])}</Section>
        <Section title="Applied gameplay elements">{pre(ev.applied ?? {})}</Section>
        {typeof ev.rawResponse === "string" && <Section title="Raw model response (blueprint JSON)">{pre(ev.rawResponse)}</Section>}
        {typeof req.prompt === "string" && <Section title="Full prompt sent to Gemini">{pre(req.prompt)}</Section>}
        {Array.isArray(ev.attempts) && <Section title="API attempts">{pre(ev.attempts)}</Section>}
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// How to Play — short, visual pages.

export function Manual({ game, onDone, doneLabel }: { game: PhaserNS.Game | null; onDone: () => void; doneLabel: string }) {
  const [page, setPage] = useState(0);
  const pages: { title: string; body: ReactNode }[] = [
    {
      title: "Move",
      body: (
        <Demo sprite={<PixelSprite sheet="astro" frames={[10, 11, 12, 13, 14, 15]} fps={12} scale={4} />}>
          <p><Key>A</Key> <Key>D</Key> or <Key>←</Key> <Key>→</Key> to walk. Hold <Key>Shift</Key> to sprint.</p>
          <p className="opacity-75">Phone: the ◀ ▶ buttons.</p>
        </Demo>
      ),
    },
    {
      title: "Jump",
      body: (
        <Demo sprite={<PixelSprite sheet="astro" frames={[0, 16, 17, 18, 19, 20]} fps={6} scale={4} />}>
          <p><Key>Space</Key> <Key>W</Key> or <Key>↑</Key> to jump. Hold it to jump higher, tap for a hop.</p>
          <p className="opacity-75">Sprint first to jump further.</p>
        </Demo>
      ),
    },
    {
      title: "Crystals",
      body: (
        <Demo sprite={<span className="cr-float inline-block"><TexIcon game={game} tex="crystal-big" scale={4} /></span>}>
          <p>Touch energy crystals to collect them. Astro needs them to fix his ship!</p>
          <p className="opacity-75">Big crystals are worth 5. Collect 70% for a star.</p>
        </Demo>
      ),
    },
    {
      title: "Stomp enemies",
      body: (
        <Demo sprite={<span className="flex items-end gap-2"><PixelSprite sheet="blob" frames={[0, 1, 2, 3]} fps={6} scale={4} /><PixelSprite sheet="spiker" frames={[0, 1, 2, 3]} fps={6} scale={4} /></span>}>
          <p>Jump ON an enemy&apos;s head to defeat it. Touching it from the side hurts.</p>
          <p className="text-[#ff9a9a]">Spiky enemies can&apos;t be stomped: jump over them!</p>
        </Demo>
      ),
    },
    {
      title: "Danger",
      body: (
        <Demo sprite={<span className="flex items-end gap-2"><TexIcon game={game} tex="spikes-lost" scale={4} /><TexIcon game={game} tex="lava" scale={4} /><TexIcon game={game} tex="icicle" scale={4} /></span>}>
          <p>Spikes, flames, icicles and meteors cost a heart. Lava and bottomless pits cost a life.</p>
          <p className="opacity-75">Red markers warn you where meteors will land.</p>
        </Demo>
      ),
    },
    {
      title: "Lives & checkpoints",
      body: (
        <Demo sprite={<span className="flex items-end gap-2"><TexIcon game={game} tex="heart" scale={4} /><TexIcon game={game} tex="checkpoint" frame={1} scale={3} /></span>}>
          <p>You have <b>3 hearts</b> per life and <b>3 lives</b>. Touch a beacon to save your spot.</p>
          <p className="opacity-75">Lose all lives = Game Over: you retry that level with 3 fresh lives. Unlocked levels stay unlocked.</p>
        </Demo>
      ),
    },
    {
      title: "Power-ups",
      body: (
        <Demo sprite={<span className="flex items-end gap-2">{["shield", "jet", "magnet", "boots"].map((k) => <TexIcon key={k} game={game} tex={`pu-${k}`} scale={3} />)}</span>}>
          <p>Grab one, then press <Key>E</Key> (or ★) to use it.</p>
          <p className="opacity-75">Shield blocks 1 hit · Jet Boost jumps higher · Star Magnet pulls crystals · Gravity Boots float. 10 s each.</p>
        </Demo>
      ),
    },
    {
      title: "The portal",
      body: (
        <Demo sprite={<span className="cr-float inline-block"><TexIcon game={game} tex="portal" scale={2} /></span>}>
          <p>Reach the dimensional portal at the end of each level. In the Inferno, beat the Void Titan to open it.</p>
          <p className="opacity-75"><Key>Esc</Key> pauses. This manual is in the pause menu.</p>
        </Demo>
      ),
    },
    {
      title: "AI-made worlds",
      body: (
        <Demo sprite={<PixelSprite sheet="nova" frames={[4, 5, 6, 7]} fps={8} scale={5} />}>
          <p>Before each level, Gemini designs a new layout from pre-tested pieces. A checker then <b>simulates every jump</b> to prove it&apos;s fair.</p>
          <p className="opacity-75">It adapts: fall in pits a lot → shorter gaps. Breeze through → tougher combos. Love exploring → more secrets. If the AI is offline you get a handcrafted &quot;Offline Adventure&quot;.</p>
        </Demo>
      ),
    },
  ];
  const p = pages[page];
  return (
    <div className="flex h-full w-full items-center justify-center p-3">
      <Panel className="w-full max-w-[560px] p-5 sm:p-7">
        <div className="mb-1 text-[12px] tracking-[0.2em] text-[#9ab8ff]">HOW TO PLAY · {page + 1}/{pages.length}</div>
        <h2 className="mb-4 text-[26px] font-bold text-[#ffd66b]">{p.title}</h2>
        <div className="min-h-[170px]">{p.body}</div>
        <div className="mt-5 flex items-center justify-between gap-3">
          <button className="cr-btn ghost" onClick={() => (page === 0 ? onDone() : setPage(page - 1))}>{page === 0 ? "Skip" : "Back"}</button>
          <div className="flex gap-1" aria-hidden>
            {pages.map((_, i) => <span key={i} className={`h-2 w-2 ${i === page ? "bg-[#ffd66b]" : "bg-[#3d3478]"}`} />)}
          </div>
          <button className="cr-btn" onClick={() => (page === pages.length - 1 ? onDone() : setPage(page + 1))}>{page === pages.length - 1 ? doneLabel : "Next"}</button>
        </div>
      </Panel>
    </div>
  );
}

function Demo({ sprite, children }: { sprite: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="flex h-[110px] min-w-[130px] items-end justify-center bg-[#0d0b1e] px-3 pb-2 shadow-[inset_0_-6px_0_#3a2f6b]">{sprite}</div>
      <div className="space-y-2 text-[16px] leading-snug">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Touch controls

export function TouchControls({ press, hasPowerup, onPause }: { press: (k: keyof InputState, v: boolean) => void; hasPowerup: boolean; onPause: () => void }) {
  const [held, setHeld] = useState<Record<string, boolean>>({});
  const bind = (id: string, on: () => void, off: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      on();
      setHeld((h) => ({ ...h, [id]: true }));
    },
    onPointerUp: () => {
      off();
      setHeld((h) => ({ ...h, [id]: false }));
    },
    onPointerCancel: () => {
      off();
      setHeld((h) => ({ ...h, [id]: false }));
    },
  });
  return (
    <>
      <div className="absolute bottom-[max(14px,env(safe-area-inset-bottom))] left-4 z-30 flex gap-3">
        <button aria-label="Move left" className={`cr-touch ${held.l ? "on" : ""}`} {...bind("l", () => press("left", true), () => press("left", false))}>◀</button>
        <button aria-label="Move right" className={`cr-touch ${held.r ? "on" : ""}`} {...bind("r", () => press("right", true), () => press("right", false))}>▶</button>
      </div>
      <div className="absolute bottom-[max(14px,env(safe-area-inset-bottom))] right-4 z-30 flex items-end gap-3">
        <button aria-label="Use power-up" className={`cr-touch !h-[52px] !w-[52px] !text-[18px] ${hasPowerup ? "" : "opacity-40"}`} {...bind("p", () => press("activateLatch", true), () => {})}>★</button>
        <button aria-label="Jump" className={`cr-touch !h-[76px] !w-[76px] ${held.j ? "on" : ""}`} {...bind("j", () => { press("jump", true); press("jumpLatch", true); }, () => press("jump", false))}>▲</button>
      </div>
      <button aria-label="Pause" className="cr-touch absolute right-3 top-3 z-30 !h-[44px] !w-[44px] !text-[16px]" onPointerDown={(e) => { e.preventDefault(); onPause(); }}>II</button>
    </>
  );
}
