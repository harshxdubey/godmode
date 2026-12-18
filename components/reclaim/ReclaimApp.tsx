"use client";

// Doomsday: Reclaim. Flow: planet map (R1) → dive → dropship descent → third-person mission (R2/R3)
// → extraction → back to orbit, where the territory turns green and its neighbours open.
// Desktop: WASD move · mouse aim (click to lock) · left click or F fire · Space jump · Shift dodge · Q Nova · Esc pause.
// Touch: left thumb moves, right thumb drags to aim, buttons fire / jump / dodge / Nova (aim assist is stronger).

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import { useQuality, useWebGLSupport } from "@/lib/graphics";
import { ReclaimAudio } from "@/lib/reclaimAudio";
import { readReclaimProgress, recordMission, useReclaimProgress } from "@/lib/reclaimProgress";
import { updateSettings, useSandboxSettings } from "@/lib/sandboxSettings";
import {
  NO_INPUT, OBJECTIVES, TUNING, createMission, missionResult,
  type MissionInput, type MissionState,
} from "@/sandbox/reclaim/mission";
import {
  EQUIPMENT, TERRITORIES, rankOf, territory, territoryStatus, unlockedEquipment,
  type TerritoryId, type TerritoryStatus,
} from "@/sandbox/reclaim/territories";
import type { CameraControl, StagePhase } from "./LandingZone";

const CampaignMap = dynamic(() => import("./CampaignMap"), { ssr: false });
const LandingZoneStage = dynamic(() => import("./LandingZone"), { ssr: false });

type Phase = "map" | "dive" | "descent" | "play" | "extract" | "result";

interface Hud {
  health: number; shield: number; shieldMax: number; energy: number; heat: number; overheated: boolean;
  lives: number; objective: number; capture: number; conduits: { hits: number; lit: number }[];
  boss: { hp: number; max: number; phase: number; shielded: boolean } | null;
  novaReady: boolean; dodgeReady: boolean; down: boolean; time: number;
  commander: string | null; commanderSource: "scripted" | "ai";
}
const hudOf = (s: MissionState): Hud => {
  const w = s.enemies.find((e) => e.id === s.wardenId && e.state !== "dead" && e.state !== "spawn");
  return {
    health: s.player.health, shield: s.player.shield, shieldMax: s.player.shieldMax, energy: s.player.energy, heat: s.player.heat,
    overheated: s.player.overheated > 0, lives: s.lives, objective: s.objective, capture: s.capture,
    conduits: s.conduits.map((c) => ({ hits: c.hits, lit: c.lit })),
    boss: w ? { hp: w.hp, max: w.maxHp, phase: w.phase, shielded: s.wardenShield > 0 } : null,
    novaReady: s.player.novaCooldown <= 0 && s.player.energy >= TUNING.nova.cost, dodgeReady: s.player.dodgeCooldown <= 0,
    down: s.player.down > 0, time: s.t, commander: s.commanderLine, commanderSource: s.commanderSource,
  };
};

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function ReclaimApp() {
  const quality = useQuality();
  const webgl = useWebGLSupport();
  const settings = useSandboxSettings();
  const progress = useReclaimProgress();
  const statuses = useMemo(() => Object.fromEntries(TERRITORIES.map((t) => [t.id, territoryStatus(progress, t.id)])) as Record<TerritoryId, TerritoryStatus>, [progress]);

  const [phase, setPhase] = useState<Phase>("map");
  const [selected, setSelected] = useState<TerritoryId | null>(null);
  const [returnFrom, setReturnFrom] = useState<TerritoryId | null>(null);
  const [fromStatuses, setFromStatuses] = useState<Partial<Record<TerritoryId, TerritoryStatus>> | null>(null);
  const [mapKey, setMapKey] = useState(0);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const [hud, setHud] = useState<Hud | null>(null);
  const [toast, setToast] = useState<{ n: number; text: string } | null>(null);
  const [hitMark, setHitMark] = useState(0);
  const [hurt, setHurt] = useState(0);
  const [result, setResult] = useState<null | (ReturnType<typeof missionResult> & { unlocked: TerritoryId[]; newBest: boolean; newGear: string[] })>(null);
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true);
  const [locked, setLocked] = useState(false);

  const sim = useRef<MissionState>(createMission(1));
  const input = useRef<MissionInput>({ ...NO_INPUT });
  const cam = useRef<CameraControl>({ yaw: Math.PI, pitch: -0.08 });
  const warp = useRef(1);
  const audio = useRef<ReclaimAudio | null>(null);
  const keys = useRef(new Set<string>());
  const stick = useRef({ id: -1, ox: 0, oy: 0, x: 0, y: 0, lookId: -1, lx: 0, ly: 0 });
  const knob = useRef<HTMLDivElement>(null);
  const stageWrap = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const ended = useRef(false);

  useEffect(() => {
    const a = new ReclaimAudio();
    audio.current = a;
    return () => a.dispose();
  }, []);
  useEffect(() => { audio.current?.setVolume(settings.volume, settings.muted); }, [settings.volume, settings.muted]);

  // warm the surface scene (code + models) as soon as a territory is picked
  useEffect(() => {
    if (selected) void import("./LandingZone");
  }, [selected]);

  // ---- starting a mission ----
  const descend = useCallback(() => {
    if (!selected) return;
    audio.current?.unlock();
    setPhase("dive");
  }, [selected]);
  const startMission = useCallback(() => {
    const eq = unlockedEquipment(readReclaimProgress().xp);
    // seed chosen in a handler, never during render
    sim.current = createMission((Date.now() & 0xffff) | 1, eq);
    cam.current = { yaw: Math.PI, pitch: -0.08 };
    input.current = { ...NO_INPUT };
    seq.current = 0;
    ended.current = false;
    setResult(null);
    setToast(null); // no stale "Warden has landed" from the previous attempt
    setHud(hudOf(sim.current));
    setPaused(false);
    setPhase("descent");
    audio.current?.unlock();
    audio.current?.dropship();
    audio.current?.startAmbience();
  }, []);
  const onDived = useCallback(() => { setReady(false); startMission(); }, [startMission]);
  const onDescentDone = useCallback(() => setPhase("play"), []);
  const onReady = useCallback(() => setReady(true), []);

  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    const s = sim.current;
    const id: TerritoryId = "landing_zone";
    const r = missionResult(s, territory(id).xp);
    const before = readReclaimProgress();
    const rec = recordMission(id, { won: r.won, stars: r.stars, time: r.time, xp: r.xp });
    const had = new Set(unlockedEquipment(before.xp));
    const newGear = unlockedEquipment(rec.progress.xp).filter((g) => !had.has(g)).map((g) => EQUIPMENT.find((e) => e.id === g)!.name);
    setFromStatuses(Object.fromEntries(TERRITORIES.map((t) => [t.id, territoryStatus(before, t.id)])));
    setResult({ ...r, unlocked: rec.unlocked, newBest: rec.newBest, newGear });
    if (document.pointerLockElement) void document.exitPointerLock();
    audio.current?.stopAmbience();
    if (r.won) { audio.current?.liberation(); setPhase("extract"); }
    else { audio.current?.defeat(); setPhase("result"); }
  }, []);
  const onExtractDone = useCallback(() => setPhase("result"), []);

  const backToOrbit = useCallback(() => {
    setReturnFrom(result?.won ? "landing_zone" : null);
    setSelected(result?.won ? null : "landing_zone");
    setMapKey((k) => k + 1);
    setPhase("map");
  }, [result]);

  // ---- per-frame bridge: input from keys/stick, events to audio, HUD at ~10 Hz ----
  useEffect(() => {
    if (phase !== "play" && phase !== "descent") return;
    let raf = 0, lastHud = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = sim.current, inp = input.current, c = cam.current, k = keys.current, st = stick.current;
      // camera-relative movement
      let f = 0, r = 0;
      if (k.has("KeyW") || k.has("ArrowUp")) f += 1;
      if (k.has("KeyS") || k.has("ArrowDown")) f -= 1;
      if (k.has("KeyD") || k.has("ArrowRight")) r += 1;
      if (k.has("KeyA") || k.has("ArrowLeft")) r -= 1;
      if (st.id >= 0) { f += -st.y; r += st.x; }
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -Math.cos(c.yaw), rz = Math.sin(c.yaw);
      inp.mx = fx * f + rx * r;
      inp.mz = fz * f + rz * r;
      inp.assist = touch ? 0.14 : 0.035;
      // events → sound, HUD feedback
      const a = audio.current;
      for (const e of s.events) {
        if (e.seq <= seq.current) continue;
        seq.current = e.seq;
        switch (e.type) {
          case "shot": a?.blaster(); break;
          case "enemyShot": a?.enemyShot(e.kind !== "drone"); break;
          case "hit": if (e.kind !== "ground" && e.kind !== "cover") { a?.hit(); setHitMark((n) => n + 1); } break;
          case "kill": a?.explosion(e.kind !== "drone"); break;
          case "playerHit": a?.playerHit(e.shield); setHurt((n) => n + 1); break;
          case "shieldBreak": a?.shieldBreak(); break;
          case "nova": a?.nova(); break;
          case "dodge": a?.dodge(); break;
          case "jump": a?.jump(); break;
          case "land": a?.land(); break;
          case "overheat": a?.overheat(); break;
          case "telegraph": a?.telegraph(e.kind !== "drone"); break;
          case "slam": a?.slam(); break;
          case "wardenDrop": a?.slam(); setToast({ n: e.seq, text: "The Warden has landed" }); break;
          case "conduit": a?.conduit(e.lit); break;
          case "barrierDown": a?.barrierDown(); setToast({ n: e.seq, text: "Barrier down" }); break;
          case "checkpoint": setToast({ n: e.seq, text: "Checkpoint" }); break;
          case "objective": a?.objective(); break;
          case "respawn": setToast({ n: e.seq, text: "Redeployed at checkpoint" }); break;
          case "won": case "lost": finish(); break;
        }
      }
      const combat = s.enemies.some((e) => e.state !== "dead" && e.state !== "spawn") ? 1 : 0;
      a?.setCombat(combat);
      if (now - lastHud > 100) { lastHud = now; setHud(hudOf(s)); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, touch, finish]);

  // ---- keyboard + mouse ----
  useEffect(() => {
    if (phase !== "play") return;
    const down = (e: KeyboardEvent) => {
      if (e.code === "Escape" || e.code === "KeyP") { setPaused((p) => !p); return; }
      if (["Space", "ShiftLeft", "ShiftRight", "KeyQ", "KeyE", "KeyF"].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      keys.current.add(e.code);
      const inp = input.current;
      if (e.code === "Space") inp.jump = true;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") inp.dodge = true;
      if (e.code === "KeyQ" || e.code === "KeyE") inp.nova = true;
      if (e.code === "KeyF") inp.fire = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.code);
      if (e.code === "KeyF") input.current.fire = false;
    };
    const move = (e: MouseEvent) => {
      if (!document.pointerLockElement) return;
      const c = cam.current;
      c.yaw -= e.movementX * 0.0024;
      c.pitch = Math.max(-0.75, Math.min(0.55, c.pitch - e.movementY * 0.0022));
    };
    // Left click fires whether or not the mouse is captured: pointer lock can fail on some laptops/browsers, or be
    // released with Esc, and shooting must never depend on it. Clicks on HUD buttons don't fire.
    const mdown = (e: MouseEvent) => {
      if (e.button !== 0 || pausedRef.current) return;
      const t = e.target as HTMLElement | null;
      if (!document.pointerLockElement && (!t || !stageWrap.current?.contains(t) || t.closest("button"))) return;
      input.current.fire = true;
    };
    const mup = (e: MouseEvent) => { if (e.button === 0) input.current.fire = false; };
    const lockChange = () => {
      const l = !!document.pointerLockElement;
      setLocked(l);
      if (!l) { input.current.fire = false; keys.current.clear(); }
    };
    const blur = () => { keys.current.clear(); input.current.fire = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("mousemove", move);
    window.addEventListener("mousedown", mdown);
    window.addEventListener("mouseup", mup);
    window.addEventListener("blur", blur);
    document.addEventListener("pointerlockchange", lockChange);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mousedown", mdown);
      window.removeEventListener("mouseup", mup);
      window.removeEventListener("blur", blur);
      document.removeEventListener("pointerlockchange", lockChange);
    };
  }, [phase]);

  useEffect(() => { audio.current?.setPaused(paused); if (paused && document.pointerLockElement) void document.exitPointerLock(); }, [paused]);

  const requestLock = useCallback(() => {
    if (touch || phase !== "play" || paused) return;
    audio.current?.unlock();
    void stageWrap.current?.requestPointerLock?.();
  }, [touch, phase, paused]);

  // ---- touch: left half = move stick, right half = look ----
  const onTouchStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" || phase !== "play") return;
    audio.current?.unlock();
    const st = stick.current;
    const left = e.clientX < window.innerWidth * 0.45;
    if (left && st.id < 0) { st.id = e.pointerId; st.ox = e.clientX; st.oy = e.clientY; st.x = st.y = 0; }
    else if (!left && st.lookId < 0) { st.lookId = e.pointerId; st.lx = e.clientX; st.ly = e.clientY; }
    if (knob.current && left) { knob.current.style.opacity = "1"; knob.current.style.transform = `translate(${st.ox - 60}px, ${st.oy - 60}px)`; }
  };
  const onTouchMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = stick.current;
    if (e.pointerId === st.id) {
      const dx = e.clientX - st.ox, dy = e.clientY - st.oy, l = Math.hypot(dx, dy), m = Math.min(1, l / 55);
      st.x = l ? (dx / l) * m : 0; st.y = l ? (dy / l) * m : 0;
      const dot = knob.current?.firstElementChild as HTMLElement | null;
      if (dot) dot.style.transform = `translate(${st.x * 38}px, ${st.y * 38}px)`;
    } else if (e.pointerId === st.lookId) {
      const c = cam.current;
      c.yaw -= (e.clientX - st.lx) * 0.006;
      c.pitch = Math.max(-0.75, Math.min(0.55, c.pitch - (e.clientY - st.ly) * 0.005));
      st.lx = e.clientX; st.ly = e.clientY;
    }
  };
  const onTouchEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = stick.current;
    if (e.pointerId === st.id) { st.id = -1; st.x = st.y = 0; if (knob.current) knob.current.style.opacity = "0"; }
    if (e.pointerId === st.lookId) st.lookId = -1;
  };

  // ---- dev-only automation hook (never in production builds) ----
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as Record<string, unknown>).__reclaim = {
      state: () => sim.current,
      input: input.current,
      cam: cam.current,
      warp: (k: number) => { warp.current = k; },
      phase: () => phase,
    };
  }, [phase]);

  const s = hud;
  const obj = s ? OBJECTIVES[s.objective] : null;
  const rank = rankOf(progress.xp);
  const sel = selected ? territory(selected) : null;
  const selStatus = selected ? statuses[selected] : null;
  const inMission = phase === "descent" || phase === "play" || phase === "extract" || (phase === "result" && !!result);

  if (!webgl) {
    return (
      <main className="fixed inset-0 grid place-items-center bg-black p-8 text-center text-white/80">
        <p>Doomsday: Reclaim needs WebGL, which this browser has turned off. <Link className="underline" href="/">Back home</Link></p>
      </main>
    );
  }

  return (
    <main className="gm-app rc-root fixed inset-0 overflow-hidden bg-black text-white select-none">
      {/* ---------------- orbit / campaign map ---------------- */}
      {(phase === "map" || phase === "dive") && (
        <div className="absolute inset-0">
          <CampaignMap
            key={mapKey}
            statuses={statuses}
            selected={selected}
            onSelect={(id) => phase === "map" && setSelected(id)}
            diveTo={phase === "dive" ? selected : null}
            onDived={onDived}
            returnFrom={returnFrom}
            fromStatuses={fromStatuses}
            quality={quality}
          />
          <div className={`pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_50%,rgb(0_0_0/0.7)_100%)] transition-opacity duration-700 ${phase === "dive" ? "opacity-0" : ""}`} />
          {phase === "dive" && <div className="rc-dive-flash pointer-events-none absolute inset-0" />}
          <header className={`absolute inset-x-0 top-0 flex items-start justify-between px-5 pt-[max(16px,env(safe-area-inset-top))] sm:px-8 sm:pt-7 transition-opacity ${phase === "dive" ? "opacity-0" : ""}`}>
            <div className="flex items-center gap-4">
              <Link href="/" className="gm-icon-btn gm-focus" aria-label="Home"><Icon name="back" size={18} /></Link>
              <div>
                <p className="rc-label">Doomsday · Reclaim</p>
                <h1 className="text-[15px] font-light tracking-[0.32em]">AETHER PRIME</h1>
              </div>
            </div>
            <div className="text-right">
              <p className="rc-label">Rank {rank}</p>
              <p className="font-mono text-[13px] text-white/80">{progress.xp.toLocaleString()} XP</p>
            </div>
          </header>
          {phase === "map" && (
            <section className="absolute inset-x-0 bottom-0 px-5 pb-[max(22px,env(safe-area-inset-bottom))] sm:left-8 sm:right-auto sm:w-[380px] sm:px-0 sm:pb-10">
              {sel && selStatus ? (
                <div className="rc-panel gm-rise">
                  <div className="flex items-center justify-between">
                    <p className="rc-label" data-status={selStatus}>{selStatus === "occupied" ? "Occupied" : selStatus === "contested" ? "Contested · front line" : "Liberated"}</p>
                    <button type="button" className="text-white/50 hover:text-white" onClick={() => setSelected(null)} aria-label="Close"><Icon name="close" size={16} /></button>
                  </div>
                  <h2 className="mt-1 text-[22px] font-light tracking-[0.08em]">{sel.name}</h2>
                  <p className="text-[13px] text-white/55">{sel.biome}</p>
                  {progress.territories[sel.id]?.liberated && (
                    <p className="mt-2 flex items-center gap-1 text-[12px] text-white/70">
                      {[0, 1, 2].map((i) => <Icon key={`st-${i}`} name="star" size={12} className={i < (progress.territories[sel.id]?.bestStars ?? 0) ? "text-[#4dffa0]" : "text-white/20"} />)}
                      <span className="ml-2 font-mono">best {clock(progress.territories[sel.id]?.bestTime ?? 0)}</span>
                    </p>
                  )}
                  <div className="mt-4">
                    {selStatus === "occupied" ? (
                      <p className="text-[13px] text-white/55">Liberate a neighbouring territory to open a way in.</p>
                    ) : sel.playable ? (
                      <button type="button" className="rc-cta gm-focus" onClick={descend}>
                        {selStatus === "liberated" ? "Replay" : "Descend"} <Icon name="chevron" size={16} />
                      </button>
                    ) : (
                      <p className="text-[13px] text-white/55">Front line open — this territory&apos;s mission isn&apos;t built yet (Phase R4).</p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rc-panel gm-rise">
                  <p className="text-[13px] leading-relaxed text-white/70">
                    The Empire holds Aether Prime. Choose a territory on the planet to begin the liberation.
                  </p>
                  <div className="mt-3 flex gap-4 text-[11px] tracking-[0.12em] text-white/60">
                    <span className="flex items-center gap-1.5"><i className="rc-dot" data-status="occupied" />OCCUPIED</span>
                    <span className="flex items-center gap-1.5"><i className="rc-dot" data-status="contested" />CONTESTED</span>
                    <span className="flex items-center gap-1.5"><i className="rc-dot" data-status="liberated" />LIBERATED</span>
                  </div>
                  {unlockedEquipment(progress.xp).length > 0 && (
                    <p className="mt-3 text-[11px] text-white/50">Equipped: {unlockedEquipment(progress.xp).map((g) => EQUIPMENT.find((e) => e.id === g)!.name).join(" · ")}</p>
                  )}
                  <button type="button" className="rc-cta gm-focus mt-4" onClick={() => setSelected("landing_zone")}>
                    Landing Zone <Icon name="chevron" size={16} />
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* ---------------- surface mission ---------------- */}
      {inMission && (
        <div
          ref={stageWrap}
          className="absolute inset-0"
          style={{ touchAction: "none" }}
          onClick={requestLock}
          onPointerDown={onTouchStart}
          onPointerMove={onTouchMove}
          onPointerUp={onTouchEnd}
          onPointerCancel={onTouchEnd}
        >
          <LandingZoneStage
            sim={sim}
            input={input}
            cam={cam}
            warp={warp}
            phase={(phase === "result" ? (result?.won ? "extract" : "play") : phase) as StagePhase}
            paused={paused || phase === "result"}
            quality={quality}
            bloom={settings.bloom}
            onDescentDone={onDescentDone}
            onExtractDone={onExtractDone}
            onReady={onReady}
          />
          {!ready && <div className="absolute inset-0 grid place-items-center bg-black"><p className="rc-label animate-pulse">Entering atmosphere</p></div>}
          {phase === "descent" && (
            <>
              <div className="dd-letterbox pointer-events-none absolute inset-0" />
              <div className="pointer-events-none absolute inset-x-0 bottom-[18%] text-center">
                <p className="rc-label">Aether Prime · Landing Zone</p>
                <p className="mt-2 text-[20px] font-light tracking-[0.3em]">TAKE BACK THE SAND</p>
              </div>
              <button type="button" className="gm-surface gm-focus absolute bottom-6 right-6 rounded-full px-5 py-2 text-[13px]" onClick={onDescentDone}>Skip</button>
            </>
          )}
          {phase === "play" && s && (
            <>
              {/* damage vignette */}
              <div key={`hurt-${hurt}`} className={`rc-hurt pointer-events-none absolute inset-0 ${s.health < 30 ? "rc-critical" : ""}`} />
              {/* objective + commander (top centre) */}
              <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center gap-1 pt-[max(14px,env(safe-area-inset-top))]" style={touch ? { paddingTop: "max(64px, calc(env(safe-area-inset-top) + 50px))" } : undefined}>
                <p className="rc-objective">{obj?.text}</p>
                {obj?.id === "conduits" && (
                  <div className="flex gap-2">
                    {s.conduits.map((c, i) => <i key={`cd-${i}`} className="rc-pip" data-on={c.lit > 0 || undefined} style={{ ["--k" as string]: c.lit > 0 ? 1 : c.hits / TUNING.conduit.hitsToLight }} />)}
                  </div>
                )}
                {s.boss && (
                  <div className="rc-boss mt-2">
                    <p className="rc-label">WARDEN{s.boss.shielded ? " · AEGIS" : ""}</p>
                    <div className="rc-bar"><i style={{ width: `${(s.boss.hp / s.boss.max) * 100}%` }} /></div>
                  </div>
                )}
                {s.commander && (
                  <p key={s.commander} className="rc-commander mt-1">
                    <span>ALIEN COMMANDER · {s.commanderSource === "ai" ? "LIVE AI" : "SCRIPTED"}</span> “{s.commander}”
                  </p>
                )}
              </div>
              {toast && <p key={`toast-${toast.n}`} className="rc-toast pointer-events-none absolute inset-x-0 top-[22%] text-center">{toast.text}</p>}
              {/* crosshair with heat arc */}
              <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                <svg width="54" height="54" viewBox="0 0 54 54" className={s.overheated ? "rc-overheat" : ""}>
                  <circle cx="27" cy="27" r="2" fill="white" opacity="0.9" />
                  <circle cx="27" cy="27" r="20" fill="none" stroke="white" strokeOpacity="0.12" strokeWidth="2" />
                  <circle cx="27" cy="27" r="20" fill="none" stroke={s.overheated ? "#ff3b4e" : s.heat > 70 ? "#ffb547" : "#7ff0ff"} strokeWidth="2"
                    strokeDasharray={`${(s.heat / 100) * 125.6} 125.6`} transform="rotate(-90 27 27)" strokeLinecap="round" />
                  <path key={`hm-${hitMark}`} className="rc-hitmark" d="M17 17l5 5M37 17l-5 5M17 37l5-5M37 37l-5-5" stroke="white" strokeWidth="2" strokeLinecap="round" />
                </svg>
                {obj?.id === "capture" && s.capture > 0 && (
                  <p className="mt-2 text-center font-mono text-[12px] text-[#4dffa0]">{Math.round(s.capture * 100)}%</p>
                )}
              </div>
              {/* vitals (bottom left, on the body like a suit readout) */}
              <div className="pointer-events-none absolute bottom-[max(18px,env(safe-area-inset-bottom))] left-5 w-[200px] sm:left-8 sm:w-[240px]" style={touch ? { bottom: "auto", top: "max(16px, env(safe-area-inset-top))", width: 150 } : undefined}>
                <div className="flex items-center gap-2">
                  {Array.from({ length: TUNING.player.lives }, (_, i) => <i key={`life-${i}`} className="rc-life" data-on={i < s.lives || undefined} />)}
                  <span className="ml-auto font-mono text-[11px] text-white/50">{clock(s.time)}</span>
                </div>
                <div className="rc-bar rc-shield mt-2"><i style={{ width: `${(s.shield / s.shieldMax) * 100}%` }} /></div>
                <div className="rc-bar rc-health mt-1"><i style={{ width: `${s.health}%` }} /></div>
                <div className="rc-bar rc-energy mt-1"><i style={{ width: `${s.energy}%` }} /></div>
              </div>
              {!touch && !locked && !paused && (s.objective === 0 || s.time < 12) && (
                <div className="pointer-events-none absolute inset-x-0 bottom-[30%] text-center">
                  <p className="rc-hint">Click or F to fire · mouse to aim · WASD move · Space jump · Shift dodge · Q Nova</p>
                </div>
              )}
              {/* top-right: pause / sound */}
              <div className="absolute right-4 top-[max(12px,env(safe-area-inset-top))] flex gap-2 sm:right-6">
                <button type="button" className="gm-icon-btn gm-focus" aria-label={settings.muted ? "Unmute" : "Mute"} onClick={(e) => { e.stopPropagation(); updateSettings({ muted: !settings.muted }); }}>
                  <Icon name={settings.muted ? "mute" : "sound"} size={18} />
                </button>
                <button type="button" className="gm-icon-btn gm-focus" aria-label="Pause" onClick={(e) => { e.stopPropagation(); setPaused(true); }}>
                  <Icon name="pause" size={18} />
                </button>
              </div>
              {/* touch controls */}
              {touch && (
                <>
                  <div ref={knob} className="rc-stick pointer-events-none" style={{ opacity: 0 }}><i /></div>
                  <div className="absolute bottom-[max(20px,env(safe-area-inset-bottom))] right-4 grid grid-cols-2 gap-3" onPointerDown={(e) => e.stopPropagation()}>
                    <button type="button" className="rc-tbtn" data-ready={s.novaReady || undefined} onPointerDown={() => { input.current.nova = true; }}>NOVA</button>
                    <button type="button" className="rc-tbtn" data-ready={s.dodgeReady || undefined} onPointerDown={() => { input.current.dodge = true; }}>DODGE</button>
                    <button type="button" className="rc-tbtn" onPointerDown={() => { input.current.jump = true; }}>JUMP</button>
                    <button type="button" className="rc-tbtn rc-fire" onPointerDown={() => { input.current.fire = true; }} onPointerUp={() => { input.current.fire = false; }} onPointerCancel={() => { input.current.fire = false; }} onPointerLeave={() => { input.current.fire = false; }}>FIRE</button>
                  </div>
                </>
              )}
              {paused && (
                <div className="absolute inset-0 grid place-items-center bg-black/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()}>
                  <div className="rc-panel w-[300px] text-center">
                    <p className="rc-label">Paused</p>
                    <button type="button" className="rc-cta gm-focus mt-4 w-full justify-center" onClick={() => setPaused(false)}>Resume</button>
                    <button type="button" className="gm-surface gm-focus mt-2 w-full rounded-full py-3 text-[14px]" onClick={startMission}>Restart mission</button>
                    <button type="button" className="gm-surface gm-focus mt-2 w-full rounded-full py-3 text-[14px]" onClick={() => { setResult(null); setReturnFrom(null); setPhase("map"); audio.current?.stopAmbience(); }}>Abort to orbit</button>
                  </div>
                </div>
              )}
            </>
          )}
          {phase === "extract" && (
            <div className="pointer-events-none absolute inset-x-0 bottom-[22%] text-center">
              <p className="rc-label" data-status="liberated">Territory liberated</p>
              <p className="mt-2 text-[22px] font-light tracking-[0.3em]">LANDING ZONE IS FREE</p>
            </div>
          )}
          {phase === "result" && result && (
            <div className="absolute inset-0 grid place-items-center bg-black/55 p-5 backdrop-blur-sm">
              <div className="rc-panel gm-rise w-full max-w-[380px]">
                <p className="rc-label" data-status={result.won ? "liberated" : "occupied"}>{result.won ? "Liberated" : "Mission failed"}</p>
                <h2 className="mt-1 text-[24px] font-light tracking-[0.1em]">{result.won ? "Landing Zone" : "The garrison holds"}</h2>
                {result.won && (
                  <p className="mt-2 flex gap-1">{[0, 1, 2].map((i) => <Icon key={`rs-${i}`} name="star" size={18} className={i < result.stars ? "text-[#4dffa0]" : "text-white/20"} />)}{result.newBest && <span className="ml-2 text-[11px] tracking-[0.14em] text-[#4dffa0]">NEW BEST</span>}</p>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-y-2 font-mono text-[13px]">
                  <dt className="text-white/50">Time</dt><dd className="text-right">{clock(result.time)}</dd>
                  <dt className="text-white/50">Robots destroyed</dt><dd className="text-right">{result.kills}</dd>
                  <dt className="text-white/50">Accuracy</dt><dd className="text-right">{Math.round(result.accuracy * 100)}%</dd>
                  <dt className="text-white/50">Redeploys</dt><dd className="text-right">{result.deaths}</dd>
                  <dt className="text-white/50">XP</dt><dd className="text-right text-[#7ff0ff]">+{result.xp}</dd>
                </dl>
                {result.newGear.length > 0 && <p className="mt-3 text-[12px] text-[#ffb547]">Unlocked: {result.newGear.join(", ")}</p>}
                {result.unlocked.length > 0 && <p className="mt-1 text-[12px] text-white/70">Front line opened: {result.unlocked.map((u) => territory(u).name).join(", ")}</p>}
                {!result.won && <p className="mt-3 text-[12px] text-white/55">Tip: Shift to dodge the Warden&apos;s slam, or jump over its shockwave. Q clears nearby fire.</p>}
                <div className="mt-5 flex flex-col gap-2">
                  {result.won ? (
                    <button type="button" className="rc-cta gm-focus justify-center" onClick={backToOrbit}>Return to orbit <Icon name="chevron" size={16} /></button>
                  ) : (
                    <button type="button" className="rc-cta gm-focus justify-center" onClick={startMission}>Try again</button>
                  )}
                  {!result.won && <button type="button" className="gm-surface gm-focus rounded-full py-3 text-[14px]" onClick={backToOrbit}>Back to orbit</button>}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      <span className="sr-only" aria-live="polite">{phase === "play" && obj ? obj.text : ""}</span>
    </main>
  );
}
