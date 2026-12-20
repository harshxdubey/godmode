"use client";

// Cosmic Run — the app shell: screens, flow, saving, AI level requests. The Phaser canvas sits underneath.
// Flow: Title → How to Play → Space Academy → Level 1 → Level 2 → Level 3 → Final Victory → Play Again (+ AI World Forge).

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cosmicAudio, type MusicTrack } from "@/lib/cosmicAudio";
import { defaultProgress, loadProgress, newId, pushPerf, recordResult, saveProgress, type CosmicProgress, type ForgedWorld, type SavedDesign } from "@/lib/cosmicProgress";
import { CAMPAIGN, parseBlueprint, type Blueprint, type CampaignWorld } from "@/sandbox/cosmic/blueprint";
import { buildAcademy, buildLevel, type LevelData } from "@/sandbox/cosmic/build";
import { LIVES, performanceSummary, TUTORIAL_STAGES, type GameEvent, type GameState } from "@/sandbox/cosmic/game";
import { WORLD_INFO } from "@/sandbox/cosmic/levels";
import { adaptiveKnobs, offlineBlueprint } from "@/sandbox/cosmic/architect";
import { finalizeLevel, validateLevel } from "@/sandbox/cosmic/validate";
import { GameCanvas, type GameHandle } from "./GameCanvas";
import type { Controller, View } from "./engine/CosmicScene";
import { EvidencePanel, Manual, Panel, PixelSprite, TexIcon, TouchControls, type LevelSourceInfo } from "./ui";
import "./cosmic.css";

type Screen =
  | "title" | "manual" | "map" | "intro" | "playing" | "paused" | "complete" | "gameover" | "academyDone" | "victory" | "forge" | "settings";

interface Run {
  world: CampaignWorld | "academy" | "forge";
  forgeId?: string;
  level: LevelData;
  info: LevelSourceInfo;
  lives: number;
  key: number;
}

interface Hud {
  hearts: number;
  lives: number;
  crystals: number;
  score: number;
  time: number;
  held: string | null;
  active: string | null;
  activeT: number;
  shield: boolean;
  stage: number;
  boss: { name: string; hp: number; max: number; phase: number } | null;
  deathsHere: number;
}

const DEFAULT_NAME = process.env.NODE_ENV === "development" ? "Harsh" : "Explorer";
const MUSIC: Record<string, MusicTrack> = { academy: "academy", lost: "lost", frozen: "frozen", inferno: "inferno", forge: "lost" };

const HINTS: Record<string, string> = {
  gap: "Sprint (Shift) before you jump — running jumps go much further.",
  pillars: "Take the pillars one at a time. Hold jump for height.",
  gap_platforms: "Short hops between ledges — tap jump instead of holding it.",
  moving_gap: "Wait for the platform to stop at your edge, then hop on.",
  crumble_bridge: "Crumbling tiles fall half a second after you land. Keep moving!",
  light_bridge: "Watch the light-bridge blink: cross right after it turns on.",
  enemy_patrol: "Jump ON enemies, never into them. Spiky ones: jump over.",
  flyer_zone: "Time your stomp as the bat dips low.",
  icicle_cave: "Icicles shake before they fall. Dash under them.",
  low_grav: "Low gravity: jump early and steer gently mid-air.",
  ice_run: "Ice is slippery — let go of the direction early to stop.",
  lava_river: "Hop stone to stone. Don't hold the direction too long.",
  flame_jets: "Flames flicker before they fire. Go right after they stop.",
  updraft: "Jump into the purple up-draft and float across.",
  rising_lava: "Climb fast — the lava only rises once you start!",
  meteor_field: "Red markers show where meteors land. Shelter under the rock.",
  boss: "Dodge until the Titan slumps down, then stomp its glowing core!",
  miniboss: "Jump over the Warden's charge, then stomp it while it's dizzy.",
};

function emptyHud(): Hud {
  return { hearts: 3, lives: 3, crystals: 0, score: 0, time: 0, held: null, active: null, activeT: 0, shield: false, stage: 0, boss: null, deathsHere: 0 };
}

export default function CosmicRunApp() {
  const [progress, setProgress] = useState<CosmicProgress>(defaultProgress);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<Screen>("title");
  const [manualNext, setManualNext] = useState<"academy" | "back" | "pause">("back");
  const [run, setRun] = useState<Run | null>(null);
  const [hud, setHud] = useState<Hud>(emptyHud);
  const [result, setResult] = useState<GameState["result"]>(null);
  const [evidence, setEvidence] = useState<LevelSourceInfo | null>(null);
  const [generating, setGenerating] = useState<{ world: CampaignWorld; status: string } | null>(null);
  const [touch, setTouch] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [game, setGame] = useState<GameHandle | null>(null);
  const [portrait, setPortrait] = useState(false);
  const progressRef = useRef(progress);
  const runRef = useRef<Run | null>(null);
  const deathsAt = useRef<Record<number, number>>({});

  const ctl = useRef<Controller>({
    input: { left: false, right: false, run: false, jump: false, jumpLatch: false, activateLatch: false },
    paused: true,
    reducedMotion: false,
  }).current;

  const commit = useCallback((p: CosmicProgress) => {
    progressRef.current = p;
    setProgress(p);
    saveProgress(p);
  }, []);

  // ---- load progress + device setup (effects only: no localStorage during render)
  useEffect(() => {
    const p = loadProgress();
    progressRef.current = p;
    setProgress(p);
    setLoaded(true);
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    setTouch(p.settings.touchControls === "on" || (p.settings.touchControls === "auto" && coarse));
    ctl.reducedMotion = p.settings.reducedMotion ?? window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cosmicAudio.setMusicVolume(p.settings.music);
    cosmicAudio.setSfxVolume(p.settings.sfx);
    const orient = () => setPortrait(window.innerHeight > window.innerWidth * 1.1);
    orient();
    window.addEventListener("resize", orient);
    return () => {
      window.removeEventListener("resize", orient);
      cosmicAudio.stopMusic(0.2);
    };
  }, [ctl]);

  const name = progress.name.trim() || DEFAULT_NAME;
  const music = useCallback((t: MusicTrack) => cosmicAudio.playMusic(t), []);
  const click = () => {
    cosmicAudio.unlock();
    cosmicAudio.sfx("click");
  };

  // ---- canvas views
  const show = useCallback((v: View) => game?.show(v), [game]);
  useEffect(() => {
    if (!game) return;
    if (screen === "title" || screen === "manual" || screen === "map" || screen === "forge" || screen === "settings") {
      if (!runRef.current) show({ kind: "title" });
    }
  }, [game, screen, show]);

  // ---- per-frame HUD (throttled) + events
  const lastHud = useRef(0);
  useEffect(() => {
    ctl.onFrame = (s) => {
      const now = performance.now();
      if (now - lastHud.current < 100) return;
      lastHud.current = now;
      const b = s.bosses.find((x) => x.active && !x.defeated);
      setHud({
        hearts: s.player.hearts,
        lives: s.lives,
        crystals: s.crystals,
        score: s.score,
        time: s.t,
        held: s.player.held,
        active: s.player.active?.kind ?? null,
        activeT: s.player.active?.t ?? 0,
        shield: s.player.shield,
        stage: s.tutorial?.stage ?? 0,
        boss: b ? { name: b.kind === "titan" ? "VOID TITAN" : "FROST WARDEN", hp: b.hp, max: b.maxHp, phase: b.phase } : null,
        deathsHere: s.stats.deaths,
      });
    };
    ctl.onEvents = (events: GameEvent[], s: GameState) => {
      for (const e of events) {
        if (e.type === "death") {
          const seg = s.level.spans.find((sp) => Math.floor(s.player.x / 16) >= sp.x0 && Math.floor(s.player.x / 16) <= sp.x1);
          if (seg) deathsAt.current[seg.index] = (deathsAt.current[seg.index] ?? 0) + 1;
          const n = seg ? deathsAt.current[seg.index] : 0;
          const hintLevel = s.mode === "campaign" ? adaptiveKnobs(s.level.world as CampaignWorld, progressRef.current.perf).hintLevel : 1;
          // NOVA hints after repeated failure at the same spot (sooner if the player has been struggling)
          if (seg && n >= (hintLevel >= 2 ? 1 : 2) && HINTS[seg.type]) setToast(`NOVA: ${HINTS[seg.type]}`);
        }
        if (e.type === "bossIntro") music("boss");
        if (e.type === "secret") setToast("NOVA: A secret area! Nice exploring!");
        if (e.type === "tutorialStage" && e.value !== undefined && e.value < TUTORIAL_STAGES.length) setToast(null);
        if (e.type === "complete" || e.type === "tutorialDone") finish(s);
        if (e.type === "gameover") lose(s);
      }
    };
  });

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // ---- keyboard
  useEffect(() => {
    const map = (code: string): keyof Controller["input"] | null => {
      if (code === "ArrowLeft" || code === "KeyA") return "left";
      if (code === "ArrowRight" || code === "KeyD") return "right";
      if (code === "Space" || code === "KeyW" || code === "ArrowUp") return "jump";
      if (code === "ShiftLeft" || code === "ShiftRight") return "run";
      return null;
    };
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (e.code === "Escape") {
        if (screen === "playing") pause();
        else if (screen === "paused") resume();
        return;
      }
      if (screen !== "playing") return;
      const k = map(e.code);
      if (k) {
        e.preventDefault();
        if (k === "jump" && !ctl.input.jump) ctl.input.jumpLatch = true;
        (ctl.input[k] as boolean) = true;
      }
      if (e.code === "KeyE") ctl.input.activateLatch = true;
    };
    const up = (e: KeyboardEvent) => {
      const k = map(e.code);
      if (k) (ctl.input[k] as boolean) = false;
    };
    const blur = () => Object.assign(ctl.input, { left: false, right: false, run: false, jump: false });
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  });

  // ---------------------------------------------------------------------------------------------------------------
  // Flow

  function startLevel(r: Run) {
    runRef.current = r;
    deathsAt.current = {};
    setRun(r);
    setResult(null);
    setHud({ ...emptyHud(), lives: r.lives });
    Object.assign(ctl.input, { left: false, right: false, run: false, jump: false, jumpLatch: false, activateLatch: false });
    ctl.paused = false;
    show({ kind: "level", level: r.level, mode: r.world === "academy" ? "academy" : r.world === "forge" ? "forge" : "campaign", lives: r.lives, key: r.key });
    music(MUSIC[r.world] ?? "lost");
    setScreen("playing");
    if (r.world === "academy") setToast(null);
  }

  function startAcademy() {
    click();
    startLevel({ world: "academy", level: buildAcademy(), info: { source: "offline", reason: "Handcrafted tutorial", evidence: null }, lives: 99, key: Date.now() });
  }

  function pause() {
    if (screen !== "playing") return;
    ctl.paused = true;
    cosmicAudio.setPaused(true);
    cosmicAudio.sfx("pause");
    setScreen("paused");
  }
  function resume() {
    ctl.paused = false;
    cosmicAudio.setPaused(false);
    setScreen("playing");
  }
  function quitToMap() {
    ctl.paused = true;
    cosmicAudio.setPaused(false);
    runRef.current = null;
    setRun(null);
    show({ kind: "title" });
    music("menu");
    setScreen(progressRef.current.tutorialDone ? "map" : "title");
  }

  function finish(s: GameState) {
    const r = runRef.current;
    if (!r) return;
    ctl.paused = true;
    let p = progressRef.current;
    if (r.world === "academy") {
      p = { ...p, tutorialDone: true };
      commit(p);
      cosmicAudio.playMusic("victory");
      window.setTimeout(() => setScreen("academyDone"), 900);
      return;
    }
    const res = s.result!;
    setResult(res);
    p = pushPerf(p, performanceSummary(s));
    if (r.world === "forge") {
      p = { ...p, forged: p.forged.map((f) => (f.id === r.forgeId ? { ...f, best: { bestScore: Math.max(f.best?.bestScore ?? 0, res.score), stars: Math.max(f.best?.stars ?? 0, res.stars), bestTime: res.time, crystals: res.crystals, completions: (f.best?.completions ?? 0) + 1 } } : f)) };
    } else {
      p = recordResult(p, r.world, res);
      const idx = CAMPAIGN.indexOf(r.world);
      p = { ...p, unlocked: Math.max(p.unlocked, Math.min(3, idx + 2)), finished: p.finished || r.world === "inferno" };
    }
    commit(p);
    cosmicAudio.playMusic("victory");
    // carry remaining lives into the next level
    runRef.current = { ...r, lives: Math.max(1, s.lives) };
    window.setTimeout(() => {
      if (r.world === "inferno") {
        show({ kind: "victory" });
        setScreen("victory");
      } else setScreen("complete");
    }, 1100);
  }

  function lose(s: GameState) {
    commit(pushPerf(progressRef.current, performanceSummary(s)));
    cosmicAudio.playMusic("gameover");
    window.setTimeout(() => setScreen("gameover"), 600);
  }

  // ---- AI Level Architect request (between levels only, never per frame)
  async function openLevel(world: CampaignWorld, opts: { redesign?: boolean; lives?: number } = {}) {
    click();
    const p = progressRef.current;
    const saved = p.designs[world];
    setScreen("intro");
    if (saved && !opts.redesign) {
      const lv = safeBuild(saved.blueprint);
      if (lv) {
        setRun({ world, level: lv, info: { source: saved.source, reason: `${saved.reason} (saved design, no new AI call)`, evidence: saved.evidence }, lives: opts.lives ?? LIVES, key: Date.now() });
        setGenerating(null);
        return;
      }
    }
    setRun(null);
    setGenerating({ world, status: "Gemini is designing your level…" });
    const seed = Math.floor(Math.random() * 1_000_000_000);
    let design: SavedDesign;
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 30_000);
      const res = await fetch("/api/cosmic-run/architect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ world, seed, perf: p.perf, prefs: { style: p.settings.style } }),
        signal: ctrl.signal,
      });
      window.clearTimeout(timer);
      const data = (await res.json()) as { source: "ai" | "offline"; reason: string; blueprint: Blueprint; evidence: unknown };
      design = { blueprint: data.blueprint, source: data.source, reason: data.reason, evidence: data.evidence, savedAt: Date.now() };
    } catch {
      const fb = offlineBlueprint(world, adaptiveKnobs(world, p.perf, { style: p.settings.style }));
      design = { blueprint: fb.blueprint!, source: "offline", reason: "Couldn't reach the AI server — handcrafted level", evidence: { validation: fb.report, repairs: fb.repairs }, savedAt: Date.now() };
    }
    // defence in depth: the client re-validates whatever it received with the same deterministic checks
    let level = safeBuild(design.blueprint);
    if (!level) {
      const fb = offlineBlueprint(world);
      design = { blueprint: fb.blueprint!, source: "offline", reason: "Received design failed local validation — handcrafted level", evidence: design.evidence, savedAt: Date.now() };
      level = fb.level!;
    }
    commit({ ...progressRef.current, designs: { ...progressRef.current.designs, [world]: design } });
    setGenerating(null);
    setRun({ world, level, info: { source: design.source, reason: design.reason, evidence: design.evidence }, lives: opts.lives ?? LIVES, key: Date.now() });
  }

  function nextLevel() {
    const r = runRef.current;
    if (!r || r.world === "academy" || r.world === "forge") return;
    const i = CAMPAIGN.indexOf(r.world);
    const next = CAMPAIGN[i + 1];
    if (next) void openLevel(next, { lives: r.lives });
  }

  // ---------------------------------------------------------------------------------------------------------------
  const gameObj = game?.game() ?? null;
  const showTitleBg = screen !== "playing" && screen !== "paused" && screen !== "complete" && screen !== "gameover" && screen !== "academyDone" && screen !== "victory";

  return (
    <main className="cr-root fixed inset-0 overflow-hidden bg-[#0d0b1e]" onPointerDown={() => cosmicAudio.unlock()}>
      <GameCanvas ctl={ctl} initial={{ kind: "title" }} onHandle={setGame} />
      {showTitleBg && <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgb(5_3_15/0.55)_100%)]" />}

      {screen === "title" && loaded && (
        <TitleScreen
          name={progress.name}
          placeholder={DEFAULT_NAME}
          progress={progress}
          onName={(n) => commit({ ...progressRef.current, name: n.slice(0, 16) })}
          onStart={() => {
            click();
            music("menu");
            if (!progress.tutorialDone) {
              setManualNext("academy");
              setScreen("manual");
            } else setScreen("map");
          }}
          onManual={() => {
            click();
            music("menu");
            setManualNext("back");
            setScreen("manual");
          }}
          onForge={() => {
            click();
            music("menu");
            setScreen("forge");
          }}
          onSettings={() => {
            click();
            setScreen("settings");
          }}
        />
      )}

      {screen === "manual" && (
        <div className="absolute inset-0 z-20">
          <Manual
            game={gameObj}
            doneLabel={manualNext === "academy" ? "Start training" : manualNext === "pause" ? "Back to game" : "Done"}
            onDone={() => {
              click();
              if (manualNext === "academy") startAcademy();
              else if (manualNext === "pause") setScreen("paused");
              else setScreen("title");
            }}
          />
        </div>
      )}

      {screen === "map" && (
        <MapScreen
          progress={progress}
          game={gameObj}
          onBack={() => setScreen("title")}
          onAcademy={startAcademy}
          onLevel={(w) => void openLevel(w)}
          onForge={() => setScreen("forge")}
        />
      )}

      {screen === "intro" && (
        <IntroScreen
          run={run}
          generating={generating}
          showEvidence={progress.settings.showEvidence}
          onEvidence={() => run && setEvidence(run.info)}
          onStart={() => {
            click();
            if (run) startLevel({ ...run, key: Date.now() });
          }}
          onRedesign={() => run && run.world !== "academy" && run.world !== "forge" && void openLevel(run.world, { redesign: true, lives: run.lives })}
          onBack={() => {
            setRun(null);
            setScreen("map");
          }}
        />
      )}

      {(screen === "playing" || screen === "paused") && run && (
        <HudBar hud={hud} run={run} game={gameObj} name={name} onPause={pause} touch={touch} />
      )}
      {screen === "playing" && run?.world === "academy" && <NovaTutorial stage={hud.stage} />}
      {screen === "playing" && toast && run?.world !== "academy" && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-30 w-[min(92vw,520px)] -translate-x-1/2">
          <div className="cr-bubble flex items-center gap-3 text-[15px]">
            <PixelSprite sheet="nova" frames={[4, 5, 6, 7]} fps={8} scale={2} />
            <span>{toast.replace(/^NOVA: /, "")}</span>
          </div>
        </div>
      )}
      {screen === "playing" && touch && portrait && (
        <div className="pointer-events-none absolute inset-x-0 top-24 z-30 flex justify-center">
          <div className="cr-bubble text-[15px]">Turn your phone sideways for the best view ↻</div>
        </div>
      )}
      {screen === "playing" && touch && <TouchControls press={(k, v) => { (ctl.input[k] as boolean) = v; }} hasPowerup={!!hud.held} onPause={pause} />}

      {screen === "paused" && run && (
        <Overlay>
          <Panel className="w-[min(92vw,380px)] p-6 text-center">
            <h2 className="mb-1 text-[28px] font-bold text-[#ffd66b]">Paused</h2>
            <p className="mb-4 text-[14px] opacity-80">{run.level.name}</p>
            <div className="flex flex-col gap-3">
              <button className="cr-btn green" onClick={() => { click(); resume(); }}>Resume</button>
              <button className="cr-btn alt" onClick={() => { click(); setManualNext("pause"); setScreen("manual"); }}>How to Play</button>
              {progress.settings.showEvidence && run.world !== "academy" && <button className="cr-btn ghost" onClick={() => setEvidence(run.info)}>AI evidence</button>}
              <button className="cr-btn ghost" onClick={() => { click(); cosmicAudio.setPaused(false); startLevel({ ...run, lives: run.world === "academy" ? 99 : LIVES, key: Date.now() }); }}>Restart level</button>
              <button className="cr-btn ghost" onClick={() => { click(); quitToMap(); }}>Quit to map</button>
            </div>
          </Panel>
        </Overlay>
      )}

      {screen === "academyDone" && (
        <Overlay>
          <Panel className="w-[min(92vw,520px)] p-7 text-center">
            <div className="mb-3 flex justify-center gap-4">
              <PixelSprite sheet="astro" frames={[23, 24, 25, 26]} fps={6} scale={4} />
              <PixelSprite sheet="nova" frames={[4, 5, 6, 7]} fps={8} scale={4} />
            </div>
            <h2 className="cr-title mb-3 text-[30px]">Training complete!</h2>
            <p className="mb-5 text-[19px] leading-snug">Training complete, {name}! You&apos;re ready. Let&apos;s explore the galaxy!</p>
            <p className="mb-5 text-[14px] opacity-80">You start the adventure with 3 full lives. ♥♥♥</p>
            <div className="flex flex-col gap-3">
              <button className="cr-btn green text-[20px]" onClick={() => { runRef.current = null; void openLevel("lost", { lives: LIVES }); }}>Start Level 1</button>
              <button className="cr-btn ghost" onClick={() => { click(); quitToMap(); }}>Galaxy map</button>
            </div>
          </Panel>
        </Overlay>
      )}

      {screen === "complete" && run && result && (
        <Overlay>
          <Panel className="w-[min(92vw,460px)] p-7 text-center">
            <h2 className="cr-title mb-1 text-[30px]">Level clear!</h2>
            <p className="mb-4 text-[15px] opacity-85">{run.level.name}</p>
            <div className="mb-4 text-[40px] tracking-[0.2em] text-[#ffd66b]" aria-label={`${result.stars} of 3 stars`}>
              {"★".repeat(result.stars)}<span className="opacity-25">{"★".repeat(3 - result.stars)}</span>
            </div>
            <div className="mb-5 grid grid-cols-2 gap-2 text-left text-[16px]">
              <div>Score</div><div className="text-right font-bold">{result.score.toLocaleString()}</div>
              <div>Crystals</div><div className="text-right font-bold">{result.crystals}/{result.crystalsTotal}</div>
              <div>Time</div><div className="text-right font-bold">{fmtTime(result.time)}</div>
              <div>Deaths</div><div className="text-right font-bold">{result.deaths}</div>
            </div>
            <div className="flex flex-col gap-3">
              {run.world !== "forge" && run.world !== "academy" && run.world !== "inferno" && <button className="cr-btn green text-[19px]" onClick={nextLevel}>Next level ▶</button>}
              <button className="cr-btn ghost" onClick={() => { click(); if (run.world === "forge") { quitToMap(); setScreen("forge"); } else quitToMap(); }}>{run.world === "forge" ? "Back to the Forge" : "Galaxy map"}</button>
            </div>
          </Panel>
        </Overlay>
      )}

      {screen === "gameover" && run && (
        <Overlay>
          <Panel className="w-[min(92vw,460px)] p-7 text-center">
            <PixelSprite sheet="astro" frames={[21, 22]} fps={4} scale={4} className="mx-auto mb-2" />
            <h2 className="cr-title mb-3 text-[32px]">Game Over</h2>
            <p className="mb-5 text-[16px] leading-snug">Astro ran out of lives. <b>Retry</b> restarts this level from the beginning with 3 fresh lives (same layout). Your unlocked levels and best scores are kept.</p>
            <div className="flex flex-col gap-3">
              <button className="cr-btn green text-[19px]" onClick={() => { click(); startLevel({ ...run, lives: LIVES, key: Date.now() }); }}>Retry</button>
              <button className="cr-btn ghost" onClick={() => { click(); runRef.current = null; setRun(null); show({ kind: "title" }); music("menu"); setScreen("title"); }}>Home</button>
            </div>
          </Panel>
        </Overlay>
      )}

      {screen === "victory" && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center p-4 pb-[max(20px,env(safe-area-inset-bottom))]">
          <Panel className="w-[min(94vw,560px)] p-6 text-center">
            <h2 className="cr-title mb-2 text-[30px]">The galaxy is saved!</h2>
            <p className="mb-4 text-[16px] leading-snug">With every crystal back in place, the ship purrs like new. Astro waves goodbye to NOVA&apos;s new alien friends and blasts off for home. (He&apos;ll be late for dinner. Again.)</p>
            <p className="mb-4 text-[14px] opacity-80">Total score: {Object.values(progress.records).reduce((n, r) => n + (r?.bestScore ?? 0), 0).toLocaleString()} · Stars: {Object.values(progress.records).reduce((n, r) => n + (r?.stars ?? 0), 0)}/9</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button className="cr-btn green" onClick={() => { runRef.current = null; void openLevel("lost", { redesign: true, lives: LIVES }); }}>Play again (new AI levels)</button>
              <button className="cr-btn alt" onClick={() => { click(); runRef.current = null; setRun(null); show({ kind: "title" }); setScreen("forge"); }}>AI World Forge</button>
              <button className="cr-btn ghost" onClick={() => { click(); runRef.current = null; setRun(null); show({ kind: "title" }); music("menu"); setScreen("title"); }}>Title</button>
            </div>
          </Panel>
        </div>
      )}

      {screen === "forge" && (
        <ForgeScreen
          progress={progress}
          onBack={() => setScreen(progress.tutorialDone ? "map" : "title")}
          onSave={(w) => commit({ ...progressRef.current, forged: [w, ...progressRef.current.forged.filter((f) => f.id !== w.id)].slice(0, 20) })}
          onDelete={(id) => commit({ ...progressRef.current, forged: progressRef.current.forged.filter((f) => f.id !== id) })}
          onRename={(id, n) => commit({ ...progressRef.current, forged: progressRef.current.forged.map((f) => (f.id === id ? { ...f, name: n } : f)) })}
          onPlay={(w) => {
            const lv = safeBuild(w.blueprint, true);
            if (!lv) return setToast("That world no longer validates.");
            click();
            startLevel({ world: "forge", forgeId: w.id, level: lv, info: { source: "ai", reason: `AI World Forge: “${w.description}”`, evidence: w.evidence }, lives: LIVES, key: Date.now() });
          }}
          onEvidence={(w) => setEvidence({ source: "ai", reason: `AI World Forge: “${w.description}”`, evidence: w.evidence })}
        />
      )}

      {screen === "settings" && (
        <SettingsScreen
          progress={progress}
          onChange={(s) => {
            const p = { ...progressRef.current, settings: { ...progressRef.current.settings, ...s } };
            commit(p);
            cosmicAudio.setMusicVolume(p.settings.music);
            cosmicAudio.setSfxVolume(p.settings.sfx);
            ctl.reducedMotion = p.settings.reducedMotion ?? window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            setTouch(p.settings.touchControls === "on" || (p.settings.touchControls === "auto" && window.matchMedia("(pointer: coarse)").matches));
          }}
          onReset={() => {
            commit(defaultProgress());
            setScreen("title");
          }}
          onBack={() => setScreen("title")}
        />
      )}

      {evidence && <EvidencePanel info={evidence} onClose={() => setEvidence(null)} />}
    </main>
  );
}

function safeBuild(bp: Blueprint, forge = false): LevelData | null {
  const parsed = parseBlueprint(bp);
  if (!parsed.ok) return null;
  try {
    const lv = buildLevel(parsed.blueprint);
    finalizeLevel(lv); // same deterministic pass the server ran
    return validateLevel(lv, { requireMandatory: !forge }).ok ? lv : null;
  } catch {
    return null;
  }
}

function fmtTime(t: number) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function Overlay({ children }: { children: React.ReactNode }) {
  return <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#05030f]/55 p-3">{children}</div>;
}

// ---------------------------------------------------------------------------------------------------------------

function TitleScreen(props: {
  name: string;
  placeholder: string;
  progress: CosmicProgress;
  onName: (n: string) => void;
  onStart: () => void;
  onManual: () => void;
  onForge: () => void;
  onSettings: () => void;
}) {
  const stars = Object.values(props.progress.records).reduce((n, r) => n + (r?.stars ?? 0), 0);
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-start justify-center gap-5 overflow-y-auto px-6 py-6 sm:px-14">
      <Link href="/" className="absolute left-4 top-3 text-[13px] tracking-[0.2em] text-white/70 hover:text-white">◀ GODMODE</Link>
      <div>
        <div className="mb-1 text-[13px] tracking-[0.35em] text-[#9ab8ff]">GODMODE PRESENTS</div>
        <h1 className="cr-title text-[52px] leading-[0.95] sm:text-[78px]">COSMIC<br />RUN</h1>
        <p className="mt-4 max-w-[380px] text-[17px] leading-snug text-[#fff7e8]/90">Astro crash-landed. His ship&apos;s energy crystals are scattered across three worlds. Grab them, stomp some aliens, get home for dinner.</p>
      </div>
      <label className="flex flex-col gap-1 text-[13px] tracking-[0.12em] text-[#9ab8ff]">
        NICKNAME (OPTIONAL)
        <input className="cr-input w-[240px]" value={props.name} placeholder={props.placeholder} maxLength={16} onChange={(e) => props.onName(e.target.value)} aria-label="Nickname" />
      </label>
      <div className="flex w-[min(100%,300px)] flex-col gap-3">
        <button className="cr-btn green text-[20px]" onClick={props.onStart}>{props.progress.tutorialDone ? "Continue Adventure" : "Start Adventure"}</button>
        <button className="cr-btn alt" onClick={props.onManual}>How to Play</button>
        <button className="cr-btn" onClick={props.onForge} disabled={!props.progress.tutorialDone} title={props.progress.tutorialDone ? "" : "Finish the Space Academy first"}>
          AI World Forge {props.progress.tutorialDone ? "" : "🔒"}
        </button>
        <button className="cr-btn ghost" onClick={props.onSettings}>Settings</button>
      </div>
      {stars > 0 && <div className="text-[15px] text-[#ffd66b]">★ {stars}/9 · {props.progress.totalCrystals} crystals collected</div>}
      {!props.progress.tutorialDone && <p className="text-[13px] opacity-70">Finish the Space Academy to unlock the AI World Forge.</p>}
    </div>
  );
}

function MapScreen({ progress, game, onBack, onAcademy, onLevel, onForge }: { progress: CosmicProgress; game: ReturnType<GameHandle["game"]>; onBack: () => void; onAcademy: () => void; onLevel: (w: CampaignWorld) => void; onForge: () => void }) {
  const accent: Record<CampaignWorld, string> = { lost: "#3fc26b", frozen: "#7fe8ff", inferno: "#ff6a3d" };
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto p-3">
      <Panel className="w-full max-w-[620px] p-5 sm:p-7">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[26px] font-bold text-[#ffd66b]">Galaxy map</h2>
          <button className="cr-btn ghost !min-h-0 !py-1 text-[14px]" onClick={onBack}>Back</button>
        </div>
        <div className="flex flex-col gap-3">
          <button className="cr-panel flex items-center justify-between gap-3 p-3 text-left hover:brightness-110" onClick={onAcademy}>
            <span className="flex items-center gap-3"><PixelSprite sheet="nova" frames={[0, 1, 2, 3]} fps={5} scale={3} /><span><b className="text-[18px]">Space Academy</b><br /><span className="text-[13px] opacity-75">Tutorial · replay anytime</span></span></span>
            <span className="text-[14px] text-[#7dffa0]">{progress.tutorialDone ? "✔ Done" : "Start"}</span>
          </button>
          {CAMPAIGN.map((w, i) => {
            const locked = i + 1 > progress.unlocked;
            const rec = progress.records[w];
            const d = progress.designs[w];
            return (
              <button key={w} disabled={locked} className="cr-panel flex items-center justify-between gap-3 p-3 text-left hover:brightness-110 disabled:opacity-50" onClick={() => onLevel(w)}>
                <span className="flex items-center gap-3">
                  <span className="flex h-[48px] w-[48px] items-center justify-center text-[22px] font-bold" style={{ background: accent[w], color: "#0b0918" }}>{i + 1}</span>
                  <span>
                    <b className="text-[18px]">{WORLD_INFO[w].title}</b>
                    <br />
                    <span className="text-[13px] opacity-75">{WORLD_INFO[w].difficulty}{d ? ` · ${d.source === "ai" ? "AI Designed" : "Offline Adventure"}: ${d.blueprint.name}` : " · new AI design"}</span>
                  </span>
                </span>
                <span className="text-right text-[15px]">{locked ? "🔒" : rec ? <span className="text-[#ffd66b]">{"★".repeat(rec.stars)}<span className="opacity-30">{"★".repeat(3 - rec.stars)}</span></span> : "Play"}</span>
              </button>
            );
          })}
          <button className="cr-btn alt mt-2" onClick={onForge}>AI World Forge</button>
        </div>
        <div className="mt-4 flex items-center gap-2 text-[13px] opacity-75"><TexIcon game={game} tex="crystal" scale={1} /> {progress.totalCrystals} crystals collected overall</div>
      </Panel>
    </div>
  );
}

function IntroScreen({ run, generating, showEvidence, onEvidence, onStart, onRedesign, onBack }: { run: Run | null; generating: { world: CampaignWorld; status: string } | null; showEvidence: boolean; onEvidence: () => void; onStart: () => void; onRedesign: () => void; onBack: () => void }) {
  const world = (run?.world ?? generating?.world ?? "lost") as CampaignWorld;
  const info = WORLD_INFO[world] ?? WORLD_INFO.lost;
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-3">
      <Panel className="w-full max-w-[520px] p-6 text-center sm:p-8">
        <div className="text-[13px] tracking-[0.3em] text-[#9ab8ff]">{info.subtitle.toUpperCase()} · {info.difficulty.toUpperCase()}</div>
        <h2 className="cr-title my-2 text-[34px]">{info.title}</h2>
        {generating || !run ? (
          <div className="py-6">
            <PixelSprite sheet="nova" frames={[4, 5, 6, 7]} fps={10} scale={4} className="mx-auto mb-3" />
            <p className="cr-blink text-[17px]">{generating?.status ?? "Preparing…"}</p>
            <p className="mt-2 text-[13px] opacity-70">Then a checker simulates every jump before you play.</p>
          </div>
        ) : (
          <>
            <p className="mb-2 text-[22px] font-bold">“{run.level.name}”</p>
            <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
              <span className={`cr-chip ${run.info.source === "ai" ? "ai" : "offline"}`}>{run.info.source === "ai" ? "AI DESIGNED" : "OFFLINE ADVENTURE"}</span>
            </div>
            <p className="mb-4 text-[13px] opacity-75">{run.info.reason}</p>
            <p className="mb-5 text-[15px] leading-snug">Lives: <b>{"♥".repeat(Math.min(run.lives, 9))}</b> ({run.lives}). Lose them all and you retry this level with 3 fresh lives.</p>
            <div className="flex flex-col gap-3">
              <button className="cr-btn green text-[20px]" onClick={onStart}>Start ▶</button>
              <div className="flex flex-wrap justify-center gap-3">
                {showEvidence && <button className="cr-btn ghost text-[14px]" onClick={onEvidence}>AI evidence</button>}
                <button className="cr-btn ghost text-[14px]" onClick={onRedesign}>Design a new level</button>
                <button className="cr-btn ghost text-[14px]" onClick={onBack}>Map</button>
              </div>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}

function HudBar({ hud, run, game, name, onPause, touch }: { hud: Hud; run: Run; game: ReturnType<GameHandle["game"]>; name: string; onPause: () => void; touch: boolean }) {
  const academy = run.world === "academy";
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className={i < hud.hearts ? "" : "opacity-25 grayscale"}><TexIcon game={game} tex="heart" scale={2} /></span>
            ))}
            {hud.shield && <span className="ml-1"><TexIcon game={game} tex="pu-shield" scale={2} title="Shield up" /></span>}
          </div>
          {!academy && <div className="text-[15px] font-bold [text-shadow:2px_2px_0_#0b0918]">{name.toUpperCase()} × {hud.lives}</div>}
        </div>
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-2 text-[16px] font-bold [text-shadow:2px_2px_0_#0b0918]">
            <span className={`cr-chip ${run.info.source === "ai" ? "ai" : "offline"} !text-[10px]`}>{run.info.source === "ai" ? "AI DESIGNED" : academy ? "TRAINING" : "OFFLINE ADVENTURE"}</span>
          </div>
          {hud.boss && (
            <div className="mt-1 w-[min(60vw,320px)]">
              <div className="mb-[2px] text-center text-[12px] tracking-[0.2em] [text-shadow:2px_2px_0_#0b0918]">{hud.boss.name}{hud.boss.name === "VOID TITAN" ? ` · PHASE ${hud.boss.phase + 1}` : ""}</div>
              <div className="h-[10px] border-2 border-[#0b0918] bg-[#2c2558]">
                <div className="h-full bg-[#ff4fd8]" style={{ width: `${(hud.boss.hp / hud.boss.max) * 100}%` }} />
              </div>
            </div>
          )}
        </div>
        <div className={`flex flex-col items-end gap-1 text-[16px] font-bold [text-shadow:2px_2px_0_#0b0918] ${touch ? "mr-12" : ""}`}>
          <div className="flex items-center gap-1"><TexIcon game={game} tex="crystal" scale={2} /> {hud.crystals}</div>
          <div>{hud.score.toLocaleString()}</div>
          <div className="text-[13px] opacity-80">{fmtTime(hud.time)}</div>
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-30 -translate-x-1/2">
        {(hud.held || hud.active) && (
          <div className="cr-panel flex items-center gap-2 px-3 py-1 text-[14px]">
            {hud.held && <><TexIcon game={game} tex={`pu-${hud.held}`} scale={2} /> <span>Press <b>E</b>{touch ? " / ★" : ""} to use</span></>}
            {hud.active && <span className="text-[#ffd66b]">{hud.active.toUpperCase()} {Math.ceil(hud.activeT)}s</span>}
          </div>
        )}
      </div>
      {!touch && (
        <button className="cr-btn ghost pointer-events-auto absolute bottom-3 right-3 z-30 !min-h-0 !px-3 !py-1 text-[13px]" onClick={onPause}>Esc · Pause</button>
      )}
    </>
  );
}

function NovaTutorial({ stage }: { stage: number }) {
  const st = TUTORIAL_STAGES[Math.min(stage, TUTORIAL_STAGES.length - 1)];
  return (
    <div className="pointer-events-none absolute left-1/2 top-20 z-30 w-[min(92vw,460px)] -translate-x-1/2">
      <div className="cr-bubble flex items-center gap-3">
        <PixelSprite sheet="nova" frames={[4, 5, 6, 7]} fps={8} scale={3} />
        <div>
          <div className="text-[11px] font-bold tracking-[0.2em] text-[#4b3aa8]">NOVA · STEP {Math.min(stage + 1, 8)}/8 · {st.title.toUpperCase()}</div>
          <div className="text-[17px] font-bold leading-tight">{st.hint}</div>
          <div className="mt-1 text-[13px]"><span className="cr-key !shadow-none">{st.keys}</span></div>
        </div>
      </div>
    </div>
  );
}

const FORGE_EXAMPLES = [
  "Create a purple planet with low gravity",
  "Create a relaxing level filled with crystals",
  "Make a difficult volcanic world with moving platforms",
  "Create an ice planet with meteor showers",
];

function ForgeScreen({ progress, onBack, onSave, onDelete, onRename, onPlay, onEvidence }: {
  progress: CosmicProgress;
  onBack: () => void;
  onSave: (w: ForgedWorld) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onPlay: (w: ForgedWorld) => void;
  onEvidence: (w: ForgedWorld) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<ForgedWorld | null>(null);
  async function forge(description: string) {
    cosmicAudio.unlock();
    cosmicAudio.sfx("select");
    setBusy(true);
    setError(null);
    setFresh(null);
    try {
      const res = await fetch("/api/cosmic-run/forge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description, seed: Math.floor(Math.random() * 1e9) }) });
      const data = (await res.json()) as { ok: boolean; error?: string; blueprint?: Blueprint; evidence?: unknown };
      if (!data.ok || !data.blueprint) setError(data.error ?? "The Forge couldn't make that world.");
      else {
        const w: ForgedWorld = { id: newId(), name: data.blueprint.name, description, blueprint: data.blueprint, evidence: data.evidence, createdAt: Date.now() };
        setFresh(w);
        onSave(w);
      }
    } catch {
      setError("Couldn't reach the AI server. Check your connection and try again.");
    }
    setBusy(false);
  }
  const accent: Record<string, string> = { lost: "#3fc26b", frozen: "#7fe8ff", inferno: "#ff6a3d" };
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto p-3">
      <Panel className="cr-scroll max-h-full w-full max-w-[640px] overflow-auto p-5 sm:p-7">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[26px] font-bold text-[#ffd66b]">AI World Forge</h2>
          <button className="cr-btn ghost !min-h-0 !py-1 text-[14px]" onClick={onBack}>Back</button>
        </div>
        <p className="mb-3 text-[15px] leading-snug">Describe an adventure. Gemini turns it into a level blueprint from pre-tested pieces, and the checker simulates every jump before you play.</p>
        <textarea className="cr-input mb-2 h-[84px] w-full resize-none" maxLength={300} value={text} placeholder="e.g. An ice planet with meteor showers and lots of secrets" onChange={(e) => setText(e.target.value)} aria-label="Describe your world" />
        <div className="mb-3 flex flex-wrap gap-2">
          {FORGE_EXAMPLES.map((ex) => (
            <button key={ex} className="bg-[#2c2558] px-2 py-1 text-[12px] hover:bg-[#3d3478]" onClick={() => setText(ex)}>{ex}</button>
          ))}
        </div>
        <button className="cr-btn green w-full text-[18px]" disabled={busy || text.trim().length < 3} onClick={() => void forge(text.trim())}>{busy ? "Forging…" : "Forge my world"}</button>
        {busy && <p className="cr-blink mt-2 text-center text-[14px]">Gemini is building your world…</p>}
        {error && <p className="mt-3 text-[15px] text-[#ff9a9a]">{error}</p>}
        {fresh && <p className="mt-3 text-[15px] text-[#7dffa0]">Forged “{fresh.name}” — saved below. Press Play!</p>}
        <h3 className="mb-2 mt-6 text-[18px] font-bold">Your worlds ({progress.forged.length})</h3>
        {progress.forged.length === 0 && <p className="text-[14px] opacity-70">Nothing forged yet.</p>}
        <div className="flex flex-col gap-2">
          {progress.forged.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center gap-2 bg-[#0d0b1e] p-2">
              <span className="h-[34px] w-[8px]" style={{ background: accent[w.blueprint.world] ?? "#888" }} />
              <input className="cr-input !py-1 text-[15px]" value={w.name} maxLength={40} onChange={(e) => onRename(w.id, e.target.value)} aria-label="World name" />
              <span className="min-w-0 flex-1 truncate text-[12px] opacity-70" title={w.description}>“{w.description}”{w.best ? ` · ★${w.best.stars}` : ""}</span>
              <button className="cr-btn green !min-h-0 !px-3 !py-1 text-[13px]" onClick={() => onPlay(w)}>Play</button>
              <button className="cr-btn ghost !min-h-0 !px-3 !py-1 text-[13px]" onClick={() => void forge(w.description)} disabled={busy}>Regenerate</button>
              <button className="cr-btn ghost !min-h-0 !px-3 !py-1 text-[13px]" onClick={() => onEvidence(w)}>Evidence</button>
              <button className="cr-btn ghost !min-h-0 !px-3 !py-1 text-[13px]" onClick={() => onDelete(w.id)} aria-label={`Delete ${w.name}`}>✕</button>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function SettingsScreen({ progress, onChange, onReset, onBack }: { progress: CosmicProgress; onChange: (s: Partial<CosmicProgress["settings"]>) => void; onReset: () => void; onBack: () => void }) {
  const s = progress.settings;
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto p-3">
      <Panel className="w-full max-w-[480px] p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[26px] font-bold text-[#ffd66b]">Settings</h2>
          <button className="cr-btn ghost !min-h-0 !py-1 text-[14px]" onClick={onBack}>Back</button>
        </div>
        <div className="flex flex-col gap-4 text-[16px]">
          <label className="flex items-center justify-between gap-3">Music <input type="range" min={0} max={1} step={0.05} value={s.music} onChange={(e) => onChange({ music: Number(e.target.value) })} className="w-[180px] accent-[#ff8a3d]" /></label>
          <label className="flex items-center justify-between gap-3">Sound effects <input type="range" min={0} max={1} step={0.05} value={s.sfx} onChange={(e) => { onChange({ sfx: Number(e.target.value) }); cosmicAudio.unlock(); cosmicAudio.sfx("crystal"); }} className="w-[180px] accent-[#ff8a3d]" /></label>
          <label className="flex items-center justify-between gap-3">Reduced motion
            <select className="cr-input !py-1 text-[15px]" value={s.reducedMotion === null ? "auto" : s.reducedMotion ? "on" : "off"} onChange={(e) => onChange({ reducedMotion: e.target.value === "auto" ? null : e.target.value === "on" })}>
              <option value="auto">System</option><option value="on">On</option><option value="off">Off</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">Touch controls
            <select className="cr-input !py-1 text-[15px]" value={s.touchControls} onChange={(e) => onChange({ touchControls: e.target.value as CosmicProgress["settings"]["touchControls"] })}>
              <option value="auto">Auto</option><option value="on">On</option><option value="off">Off</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">Play style (AI uses this)
            <select className="cr-input !py-1 text-[15px]" value={s.style} onChange={(e) => onChange({ style: e.target.value as CosmicProgress["settings"]["style"] })}>
              <option value="balanced">Balanced</option><option value="explorer">Explorer</option><option value="speedrunner">Speedrunner</option><option value="relaxed">Relaxed</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">Show AI evidence button <input type="checkbox" checked={s.showEvidence} onChange={(e) => onChange({ showEvidence: e.target.checked })} className="h-5 w-5 accent-[#ff8a3d]" /></label>
          <div className="mt-2 border-t-2 border-[#0b0918] pt-4">
            {!confirm ? (
              <button className="cr-btn ghost w-full" onClick={() => setConfirm(true)}>Reset saved progress</button>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-[14px]">This deletes your tutorial completion, unlocked levels, scores and forged worlds on this device. It can&apos;t be undone.</p>
                <div className="flex gap-2">
                  <button className="cr-btn flex-1" onClick={onReset}>Yes, reset</button>
                  <button className="cr-btn ghost flex-1" onClick={() => setConfirm(false)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
