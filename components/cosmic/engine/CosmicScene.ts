// Cosmic Run — the Phaser scene. It only DRAWS the pure simulation in sandbox/cosmic/game.ts and plays sounds/particles
// for its events; all rules live in the sim. Loaded client-side only (Phaser touches window on import).

import * as Phaser from "phaser";
import { cosmicAudio, type SfxId } from "@/lib/cosmicAudio";
import { ANIM, registerCharacters } from "@/components/cosmic/art/characters";
import { createParallax, DECOR_COUNT, groundFrame, iceFrame, preloadEnvironment, registerEnvironment, type Parallax } from "@/components/cosmic/art/environment";
import type { EnemyKind, WorldId } from "@/sandbox/cosmic/blueprint";
import type { LevelData } from "@/sandbox/cosmic/build";
import { createGame, enemySpec, stepGame, type GameEvent, type GameMode, type GameState } from "@/sandbox/cosmic/game";
import { DT, PHYS, T, TILE, tileAt } from "@/sandbox/cosmic/physics";

export type View =
  | { kind: "title" }
  | { kind: "level"; level: LevelData; mode: GameMode; lives: number; key: number }
  | { kind: "victory" };

export interface InputState {
  left: boolean;
  right: boolean;
  run: boolean;
  jump: boolean;
  jumpLatch: boolean;
  activateLatch: boolean;
}

export interface Controller {
  input: InputState;
  paused: boolean;
  reducedMotion: boolean;
  /** called after every rendered frame (keep it cheap) */
  onFrame?: (s: GameState) => void;
  onEvents?: (events: GameEvent[], s: GameState) => void;
  onReady?: () => void;
}

const WORLD_INDEX: Record<WorldId, number> = { academy: 0, lost: 1, frozen: 2, inferno: 3 };

const SFX: Partial<Record<GameEvent["type"], SfxId>> = {
  jump: "jump",
  land: "land",
  crystal: "crystal",
  bigCrystal: "crystal",
  stomp: "stomp",
  hurt: "hurt",
  death: "lifeLost",
  checkpoint: "checkpoint",
  portal: "portal",
  powerup: "powerup",
  powerupActivate: "powerupActivate",
  shieldBreak: "shieldBreak",
  bump: "bump",
  break: "break",
  heart: "heart",
  bossHit: "bossHit",
  bossPhase: "bossPhase",
  bossIntro: "bossRoar",
  meteorImpact: "meteor",
  icicleFall: "icicle",
  lavaStart: "lavaBurst",
  tutorialStage: "nova",
  secret: "select",
};

interface Particle {
  s: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  g: number;
  life: number;
  max: number;
}

export class CosmicScene extends Phaser.Scene {
  ctl!: Controller;
  view: View = { kind: "title" };
  sim: GameState | null = null;
  acc = 0;
  parallax: Parallax | null = null;
  map: Phaser.Tilemaps.Tilemap | null = null;
  layer: Phaser.Tilemaps.TilemapLayer | null = null;
  gids: Record<string, number> = {};
  player: Phaser.GameObjects.Sprite | null = null;
  shieldFx: Phaser.GameObjects.Graphics | null = null;
  nova: Phaser.GameObjects.Sprite | null = null;
  sprites = new Map<string, Phaser.GameObjects.Sprite | Phaser.GameObjects.Image>();
  bonusSprites = new Map<number, Phaser.GameObjects.Sprite>();
  lavaSprites: { body: Phaser.GameObjects.TileSprite; top: Phaser.GameObjects.TileSprite }[] = [];
  fx!: Phaser.GameObjects.Graphics;
  particles: Particle[] = [];
  pool: Phaser.GameObjects.Image[] = [];
  lastJump = false;
  arenaLock = false;
  titleT = 0;
  titleActors: Phaser.GameObjects.Sprite[] = [];

  constructor() {
    super({ key: "cosmic" });
  }

  init(data: { ctl: Controller; view: View }) {
    if (data?.ctl) this.ctl = data.ctl;
    if (data?.view) this.view = data.view;
  }

  preload() {
    // textures are global to the game: only queue the image loads the first time (scene restarts reuse them)
    if (!this.textures.exists("crx-clouds")) preloadEnvironment(this);
  }

  create() {
    registerCharacters(this);
    registerEnvironment(this);
    this.cameras.main.setRoundPixels(true);
    this.sprites.clear();
    this.bonusSprites.clear();
    this.lavaSprites = [];
    this.particles = [];
    this.pool = [];
    this.titleActors = [];
    this.sim = null;
    this.acc = 0;
    this.arenaLock = false;
    if (this.view.kind === "level") this.buildLevel(this.view.level, this.view.mode, this.view.lives);
    else this.buildBackdrop(this.view.kind);
    this.fx = this.add.graphics().setDepth(40);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.parallax?.destroy();
      this.parallax = null;
    });
    // dev-only hook for automated play-tests and screenshots (never in production builds)
    if (process.env.NODE_ENV !== "production") (window as unknown as { __cosmic?: CosmicScene }).__cosmic = this;
    this.ctl.onReady?.();
  }

  // -------------------------------------------------------------------------------------------------------------

  buildBackdrop(kind: "title" | "victory") {
    this.parallax = createParallax(this, "title");
    const cam = this.cameras.main;
    cam.setBounds(0, 0, 100000, 240);
    const h = this.scale.height;
    const groundY = Math.round(h * 0.82);
    // a strip of alien ground to stand on
    const g = this.add.tileSprite(0, groundY, this.scale.width, h - groundY + 16, "ground-lost", groundFrame("lost", 2 | 8 | 4, 0, 0)).setOrigin(0, 0).setScrollFactor(0).setDepth(5);
    const top = this.add.tileSprite(0, groundY, this.scale.width, 16, "ground-lost", groundFrame("lost", 2 | 4 | 8, 1, 0)).setOrigin(0, 0).setScrollFactor(0).setDepth(6);
    this.scale.on("resize", () => {
      g.setSize(this.scale.width, this.scale.height - groundY + 16);
      top.setSize(this.scale.width, 16);
    });
    const cx = Math.round(this.scale.width * (kind === "title" ? 0.68 : 0.5));
    const ship = this.add.sprite(cx + 34, groundY, "ship", kind === "title" ? 0 : 1).setOrigin(0.5, 1).setDepth(8);
    const astro = this.add.sprite(cx - 10, groundY, "astro").setOrigin(0.5, 1).setDepth(9).play(kind === "title" ? ANIM.astroIdle : ANIM.astroVictory);
    const nova = this.add.sprite(cx - 30, groundY - 30, "nova").setDepth(9).play(ANIM.novaFloat);
    for (let i = 0; i < 6; i++) {
      const d = this.add.image(((i * 97) % Math.max(1, this.scale.width - 20)) + 10, groundY, "decor-lost", i % DECOR_COUNT.lost).setOrigin(0.5, 1).setDepth(7);
      if (Math.abs(d.x - cx) < 60) d.setVisible(false);
    }
    this.titleActors = [astro, ship, nova];
  }

  buildLevel(level: LevelData, mode: GameMode, lives: number) {
    this.sim = createGame(level, mode, lives);
    const world = level.world;
    this.parallax = createParallax(this, world);
    const W = level.grid.w;
    const H = level.grid.h;
    const cam = this.cameras.main;
    cam.setBounds(0, 0, W * TILE, H * TILE);
    if (H * TILE < this.scale.height) cam.setBounds(0, H * TILE - this.scale.height, W * TILE, this.scale.height);

    // tilemap with one tileset per texture
    this.map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: W, height: H });
    const tilesets: Phaser.Tilemaps.Tileset[] = [];
    let gid = 1;
    for (const key of [`ground-${world}`, `ice-${world}`, `oneway-${world}`, `breakable-${world}`, "used", `spikes-${world}`, "lava-deep", "water-deep"]) {
      if (!this.textures.exists(key)) continue;
      const ts = this.map.addTilesetImage(key, key, TILE, TILE, 0, 0, gid);
      if (!ts) continue;
      tilesets.push(ts);
      this.gids[key] = gid;
      gid += Math.max(1, ts.total);
    }
    this.layer = this.map.createBlankLayer("main", tilesets, 0, 0) ?? null;
    this.layer?.setDepth(10);
    for (let x = 0; x < W; x++) {
      let inLava = false;
      for (let y = 0; y < H; y++) {
        const k = level.grid.tiles[y * W + x];
        if (k === T.LAVA) inLava = true;
        this.drawTile(x, y, inLava && k === T.SOLID);
      }
    }

    // decor + scenery
    for (const d of level.decor) this.add.image(d.x, d.y, `decor-${world}`, d.frame % DECOR_COUNT[world]).setOrigin(0.5, 1).setDepth(8);
    for (const wf of level.waterfalls) {
      for (let y = wf.y0; y < wf.y1; y += 16) this.add.sprite(wf.x, y, "waterfall").setOrigin(0.5, 0).setDepth(7).play("waterfall-flow");
    }
    for (const sg of level.signs) this.add.image(sg.x, sg.y, "sign-arrow").setOrigin(0.5, 1).setDepth(8).setTint(0xffe080);
    if (world === "lost" && mode === "campaign") this.add.sprite(level.spawn.x - 40, level.spawn.y, "ship", 0).setOrigin(0.5, 1).setDepth(8);
    for (const z of level.zones) {
      if (z.kind !== "updraft") continue;
      for (let x = z.x + 8; x < z.x + z.w; x += 24) {
        for (let y = 40; y < H * TILE; y += 56) this.add.sprite(x, y + ((x * 7) % 30), "updraft").setDepth(6).setAlpha(0.7).play({ key: "updraft-rise", startFrame: Math.floor(x / 24) % 3 });
      }
    }
    level.checkpoints.forEach((c, i) => this.add.sprite(c.x, c.y, "checkpoint").setOrigin(0.5, 1).setDepth(9).play("checkpoint-off").setName(`cp${i}`));
    const portal = this.add.sprite(level.exit.x, level.exit.y, "portal").setOrigin(0.5, 1).setDepth(9).play(level.exitLocked ? "portal-locked" : "portal-swirl");
    this.sprites.set("portal", portal);
    for (const m of level.markers) this.sprites.set(`mk${m.stage}`, this.add.sprite(m.x, m.y, "marker").setOrigin(0.5, 1).setDepth(9).play("marker-pulse").setVisible(false));
    this.lavaSprites = level.risingLava.map((l) => ({
      body: this.add.tileSprite(l.x0, l.startY + 8, l.x1 - l.x0, H * TILE, "lava-deep").setOrigin(0, 0).setDepth(30).setAlpha(0.95),
      top: this.add.tileSprite(l.x0, l.startY - 8, l.x1 - l.x0, 16, "lava-deep").setOrigin(0, 0).setDepth(30),
    }));

    // player + companion
    this.player = this.add.sprite(level.spawn.x, level.spawn.y, "astro").setOrigin(0.5, 1).setDepth(20).play(ANIM.astroIdle);
    this.shieldFx = this.add.graphics().setDepth(21);
    this.nova = this.add.sprite(level.spawn.x - 20, level.spawn.y - 30, "nova").setDepth(21).play(ANIM.novaFloat);
    cam.startFollow(this.player, true, 0.12, 0.1, 0, 60);
    cam.setDeadzone(40, 28);
  }

  drawTile(x: number, y: number, lavaBody = false) {
    const sim = this.sim;
    if (!sim || !this.layer) return;
    const g = sim.grid;
    const world = sim.level.world;
    const k = g.tiles[y * g.w + x];
    this.layer.removeTileAt(x, y);
    const old = this.bonusSprites.get(y * g.w + x);
    if (old && k !== T.BONUS) {
      old.destroy();
      this.bonusSprites.delete(y * g.w + x);
    }
    const key = `s${x}:${y}`;
    const oldS = this.sprites.get(key);
    if (oldS) {
      oldS.destroy();
      this.sprites.delete(key);
    }
    const same = (tx: number, ty: number) => {
      if (tx < 0 || tx >= g.w || ty >= g.h) return true;
      if (ty < 0) return false;
      const n = g.tiles[ty * g.w + tx];
      return n === T.SOLID || n === T.ICE;
    };
    const mask = () => (same(x, y - 1) ? 1 : 0) | (same(x + 1, y) ? 2 : 0) | (same(x, y + 1) ? 4 : 0) | (same(x - 1, y) ? 8 : 0);
    const put = (tex: string, frame: number) => {
      const base = this.gids[tex];
      if (base) this.layer!.putTileAt(base + frame, x, y);
    };
    if (lavaBody) return put("lava-deep", 0);
    switch (k) {
      case T.SOLID: {
        // gate tiles (tutorial force-fields / boss arena walls) are drawn as energy barriers, not ground
        const orig = tileAt(sim.level.grid, x, y);
        if (orig !== T.SOLID) {
          const s = this.add.sprite(x * TILE + 8, y * TILE + 8, "particles", 7).setDepth(11).setScale(2, 2).setTint(0x7fe8ff).setAlpha(0.8);
          this.sprites.set(key, s);
          return;
        }
        return put(`ground-${world}`, groundFrame(world, mask(), x, y));
      }
      case T.ICE:
        return put(`ice-${world}`, iceFrame(mask(), x, y));
      case T.ONEWAY: {
        const l = tileAt(g, x - 1, y) === T.ONEWAY;
        const r = tileAt(g, x + 1, y) === T.ONEWAY;
        return put(`oneway-${world}`, !l ? 0 : !r ? 2 : 1);
      }
      case T.BREAKABLE:
        return put(`breakable-${world}`, 0);
      case T.USED:
        return put("used", 0);
      case T.SPIKES:
        return put(`spikes-${world}`, 0);
      case T.BONUS: {
        if (!this.bonusSprites.has(y * g.w + x)) this.bonusSprites.set(y * g.w + x, this.add.sprite(x * TILE, y * TILE, "bonus").setOrigin(0, 0).setDepth(11).play("bonus-shine"));
        return;
      }
      case T.LAVA: {
        this.sprites.set(key, this.add.sprite(x * TILE, y * TILE, "lava").setOrigin(0, 0).setDepth(11).play("lava-surface"));
        return;
      }
      case T.WATER: {
        this.sprites.set(key, this.add.sprite(x * TILE, y * TILE, "water").setOrigin(0, 0).setDepth(11).setAlpha(0.9).play("water-surface"));
        return;
      }
    }
  }

  redrawAround(tx: number, ty: number) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) this.drawTile(tx + dx, ty + dy);
  }

  // -------------------------------------------------------------------------------------------------------------

  update(_time: number, deltaMs: number) {
    const cam = this.cameras.main;
    if (this.view.kind !== "level") {
      this.titleT += deltaMs / 1000;
      cam.scrollX += deltaMs * (this.view.kind === "victory" ? 0.06 : 0.012);
      this.parallax?.update(cam.scrollX, 0);
      const [astro, ship, nova] = this.titleActors;
      if (nova) nova.y = Math.round(this.scale.height * 0.82 - 30 + Math.sin(this.titleT * 2) * 3);
      if (this.view.kind === "victory" && ship && astro) {
        // repair sparkle, then lift-off and fly off into the galaxy
        if (this.titleT > 2.2) {
          astro.setVisible(false);
          if (ship.anims.currentAnim?.key !== "ship-fly") ship.play("ship-fly");
          const t = this.titleT - 2.2;
          ship.x = Math.round(this.scale.width * 0.5 + t * t * 18);
          ship.y = Math.round(this.scale.height * 0.82 - t * t * 10 - t * 8);
        } else if (Math.floor(this.titleT * 8) % 3 === 0) {
          this.spark(ship.x + (Math.sin(this.titleT * 9) * 20), ship.y - 14, 1, 0xfff1a8);
        }
      }
      this.updateParticles(deltaMs / 1000);
      return;
    }
    const s = this.sim;
    if (!s) return;
    if (!this.ctl.paused) {
      this.acc = Math.min(this.acc + deltaMs / 1000, 5 * DT);
      while (this.acc >= DT) {
        this.acc -= DT;
        const i = this.ctl.input;
        const jumpPressed = i.jumpLatch || (i.jump && !this.lastJump);
        this.lastJump = i.jump;
        i.jumpLatch = false;
        const activatePressed = i.activateLatch;
        i.activateLatch = false;
        stepGame(s, { left: i.left, right: i.right, run: i.run, jumpHeld: i.jump, jumpPressed, activatePressed });
        if (s.events.length) {
          this.handleEvents(s.events, s);
          this.ctl.onEvents?.(s.events, s);
          s.events.length = 0;
        }
      }
    }
    this.render(s, deltaMs / 1000);
    this.ctl.onFrame?.(s);
  }

  handleEvents(events: GameEvent[], s: GameState) {
    const rm = this.ctl.reducedMotion;
    for (const e of events) {
      const id = SFX[e.type];
      if (id) cosmicAudio.sfx(id, { pitch: e.type === "crystal" ? 1 + (s.crystals % 5) * 0.03 : undefined });
      switch (e.type) {
        case "crystal":
        case "bigCrystal":
          this.spark(e.x!, e.y!, e.type === "bigCrystal" ? 10 : 4, 0x9ff6ff);
          break;
        case "stomp":
        case "enemyDefeat": {
          const p = this.add.sprite(e.x!, (e.y ?? 0) + (e.type === "stomp" ? 8 : 0), "poof").setDepth(25).play(ANIM.poofBurst);
          p.once("animationcomplete", () => p.destroy());
          break;
        }
        case "land":
          this.dust(e.x!, e.y!, 3);
          break;
        case "jump":
          if (e.kind === "jet") this.spark(e.x!, e.y!, 5, 0xffa040);
          break;
        case "break":
          for (let i = 0; i < 6; i++) this.emit(e.x!, e.y!, (i - 2.5) * 40, -120 - i * 15, 0, 0xc8946a, 0.7, 600);
          break;
        case "bump":
        case "gate":
        case "tutorialStage":
          break;
        case "checkpoint": {
          const cp = s.level.checkpoints.findIndex((c) => c.x === e.x && c.y === e.y);
          (this.children.getByName(`cp${cp}`) as Phaser.GameObjects.Sprite | null)?.play("checkpoint-on");
          this.spark(e.x!, e.y! - 20, 8, 0x9fffb0);
          break;
        }
        case "meteorImpact":
          for (let i = 0; i < 8; i++) this.emit(e.x!, e.y!, (i - 3.5) * 30, -90 - (i % 3) * 40, 2, 0xff8a3d, 0.6, 500);
          break;
        case "icicleShatter":
          for (let i = 0; i < 5; i++) this.emit(e.x!, e.y!, (i - 2) * 35, -80, 4, 0xbff2ff, 0.5, 600);
          break;
        case "hurt":
        case "shieldBreak":
          this.spark(e.x!, e.y! - 10, 6, e.type === "hurt" ? 0xff6b8a : 0x7fe8ff);
          break;
        case "bossHit":
          this.spark(e.x!, e.y!, 14, 0xffffff);
          break;
        case "bossDefeated":
          for (let i = 0; i < 30; i++) this.emit(e.x!, e.y! - 30, Math.cos(i) * (40 + i * 4), Math.sin(i) * (40 + i * 4) - 60, 5, 0xffd6ff, 1.4, 300);
          break;
        case "death":
          this.spark(e.x!, e.y! - 10, 10, 0xffffff);
          break;
      }
      if (!rm && (e.type === "hurt" || e.type === "meteorImpact" || e.type === "slam" || e.type === "bossHit" || e.type === "bossDefeated" || e.type === "death")) {
        this.cameras.main.shake(e.type === "bossDefeated" ? 600 : 160, e.type === "bossDefeated" ? 0.012 : 0.006);
      }
      if (e.type === "break" || e.type === "bump" || e.type === "gate" || e.type === "tutorialStage" || e.type === "bossDefeated" || e.type === "respawn") {
        // tile grid changed: redraw the affected tiles
        if (e.x !== undefined && e.y !== undefined && (e.type === "break" || e.type === "bump")) this.redrawAround(Math.floor(e.x / TILE), Math.floor(e.y / TILE) - (e.type === "bump" ? 1 : 0));
        else this.redrawGates(s);
      }
    }
  }

  redrawGates(s: GameState) {
    for (const g of s.level.gates) for (let ty = g.ty0; ty <= g.ty1; ty++) this.drawTile(g.tx, ty);
    for (const b of s.bosses) {
      const fy = Math.floor(b.arena.floorY / TILE);
      const lx = Math.floor(b.arena.x0 / TILE) - 1;
      const rx = Math.floor(b.arena.x1 / TILE);
      for (let ty = 0; ty < fy; ty++) {
        this.drawTile(lx, ty);
        this.drawTile(rx, ty);
      }
    }
  }

  // ---- tiny particle system (pooled images from the "particles" sheet)
  emit(x: number, y: number, vx: number, vy: number, frame: number, tint: number, life: number, g = 400) {
    if (this.ctl.reducedMotion && this.particles.length > 20) return;
    const img = this.pool.pop() ?? this.add.image(0, 0, "particles", frame);
    img.setFrame(frame).setPosition(x, y).setTint(tint).setAlpha(1).setVisible(true).setDepth(26);
    this.particles.push({ s: img, vx, vy, g, life, max: life });
  }
  spark(x: number, y: number, n: number, tint: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.emit(x, y, Math.cos(a) * 60, Math.sin(a) * 60 - 30, i % 2 ? 1 : 5, tint, 0.45, 120);
    }
  }
  dust(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) this.emit(x + (i - 1) * 4, y - 2, (i - 1) * 30, -20, 0, 0xffffff, 0.35, 0);
  }
  updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy += p.g * dt;
      p.s.x += p.vx * dt;
      p.s.y += p.vy * dt;
      p.s.setAlpha(Math.max(0, p.life / p.max));
      if (p.life <= 0) {
        p.s.setVisible(false);
        this.pool.push(p.s);
        this.particles.splice(i, 1);
      }
    }
  }

  // -------------------------------------------------------------------------------------------------------------

  sprite(key: string, make: () => Phaser.GameObjects.Sprite): Phaser.GameObjects.Sprite {
    let s = this.sprites.get(key) as Phaser.GameObjects.Sprite | undefined;
    if (!s) {
      s = make();
      this.sprites.set(key, s);
    }
    return s;
  }

  render(s: GameState, dt: number) {
    const p = s.player;
    const world = s.level.world;
    const t = s.t;
    const fx = this.fx;
    fx.clear();

    // ---- player
    const ps = this.player!;
    ps.setPosition(Math.round(p.x), Math.round(p.y));
    ps.setFlipX(p.facing < 0);
    let anim: string = ANIM.astroIdle;
    if (p.victory) anim = ANIM.astroVictory;
    else if (!p.alive || p.hurtT > 0) anim = ANIM.astroHurt;
    else if (!p.onGround) anim = p.vy < 0 ? ANIM.astroJump : ANIM.astroFall;
    else if (p.landT > 0) anim = ANIM.astroLand;
    else if (Math.abs(p.vx) > PHYS.walkSpeed + 10) anim = ANIM.astroRun;
    else if (Math.abs(p.vx) > 8) anim = ANIM.astroWalk;
    if (ps.anims.currentAnim?.key !== anim) ps.play(anim);
    ps.setAlpha(p.invuln > 0 && p.alive ? (Math.floor(t * 14) % 2 ? 0.35 : 1) : 1);
    ps.setTint(p.active ? (p.active.kind === "jet" ? 0xffd0a0 : p.active.kind === "boots" ? 0xd8c8ff : 0xfff0a0) : 0xffffff);
    ps.setAngle(!p.alive ? Math.sin(t * 20) * 20 : 0);
    // shield bubble / power-up glow
    const sg = this.shieldFx!;
    sg.clear();
    if (p.shield) {
      sg.lineStyle(1, 0x7fe8ff, 0.6 + Math.sin(t * 6) * 0.3);
      sg.strokeCircle(Math.round(p.x), Math.round(p.y - 10), 13);
    }
    if (p.active && Math.floor(t * 20) % 3 === 0) this.emit(p.x + (Math.sin(t * 13) * 6), p.y - 4, 0, -20, p.active.kind === "magnet" ? 5 : 1, p.active.kind === "jet" ? 0xffa040 : p.active.kind === "magnet" ? 0xfff1a8 : 0xc8a8ff, 0.4, 0);
    // NOVA floats behind Astro
    const nv = this.nova!;
    nv.x += (p.x - p.facing * 18 - nv.x) * Math.min(1, dt * 4);
    nv.y += (p.y - 34 + Math.sin(t * 2.5) * 3 - nv.y) * Math.min(1, dt * 4);
    nv.setFlipX(p.x < nv.x);
    nv.setPosition(Math.round(nv.x), Math.round(nv.y));
    if (s.tutorial && nv.anims.currentAnim?.key !== ANIM.novaTalk) nv.play(ANIM.novaTalk);

    // ---- items
    for (const it of s.level.items) {
      const key = `i${it.id}`;
      if (s.collected.has(it.id)) {
        const sp = this.sprites.get(key);
        if (sp) {
          sp.destroy();
          this.sprites.delete(key);
        }
        continue;
      }
      const sp = this.sprite(key, () => this.makeItem(it.kind, it.x, it.y));
      let x = it.x;
      let y = it.y + Math.sin(t * 3 + it.id) * 1.5;
      if (p.active?.kind === "magnet" && (it.kind === "crystal" || it.kind === "bigCrystal")) {
        const dx = p.x - x;
        const dy = p.y - 9 - y;
        if (dx * dx + dy * dy < 80 * 80) {
          x += dx * 0.35;
          y += dy * 0.35;
        }
      }
      sp.setPosition(Math.round(x), Math.round(y));
    }
    for (const it of s.spawnedItems) {
      const key = `si${it.id}`;
      if (s.collected.has(it.id)) {
        this.sprites.get(key)?.destroy();
        this.sprites.delete(key);
        continue;
      }
      this.sprite(key, () => this.makeItem(it.kind, it.x, it.y)).setPosition(Math.round(it.x), Math.round(it.y));
    }

    // ---- enemies
    for (const e of s.enemies) {
      const key = `e${e.id}`;
      const spec = enemySpec(e.kind);
      if (!e.alive && e.deadT > 0.5) {
        const sp = this.sprites.get(key);
        if (sp) {
          sp.destroy();
          this.sprites.delete(key);
        }
        continue;
      }
      const sp = this.sprite(key, () => this.add.sprite(e.x, e.y, e.kind).setOrigin(0.5, spec.flyer ? 0.5 : 1).setDepth(18));
      sp.setPosition(Math.round(e.x), Math.round(e.y));
      sp.setFlipX(e.dir < 0);
      const a = !e.alive ? `${e.kind}-squash` : e.kind === "hopper" ? (e.onGround ? "hopper-idle" : "hopper-jump") : spec.flyer ? `${e.kind}-fly` : `${e.kind}-walk`;
      if (sp.anims.currentAnim?.key !== a) sp.play(a);
      sp.setAlpha(!e.alive ? Math.max(0, 1 - e.deadT * 2) : 1);
    }

    // ---- movers
    s.movers.forEach((m) => {
      const key = `m${m.id}`;
      if (m.kind === "move") {
        this.sprite(key, () => this.add.sprite(m.x, m.y, "platform", WORLD_INDEX[world]).setOrigin(0, 0).setDepth(12)).setPosition(Math.round(m.x), Math.round(m.y));
      } else if (m.kind === "crumble") {
        const sp = this.sprite(key, () => this.add.sprite(m.x, m.y, "crumble", 0).setOrigin(0, 0).setDepth(12));
        sp.setFrame(m.state === 0 ? 0 : m.state === 1 ? 1 + (Math.floor(t * 20) % 2) : 2);
        sp.setAlpha(m.state === 2 ? 0.15 : 1);
        sp.setPosition(Math.round(m.x + (m.state === 1 ? Math.sin(t * 60) : 0)), Math.round(m.y));
      } else {
        const sp = this.sprite(key, () => this.add.sprite(m.x, m.y, "bridge", 0).setOrigin(0, 0).setDepth(12));
        sp.setFrame(m.solid ? 0 : 1);
        sp.setAlpha(!m.solid ? 0.35 : m.state === 1 ? (Math.floor(t * 16) % 2 ? 0.5 : 1) : 1);
      }
    });

    // ---- hazards
    for (const f of s.level.flames) {
      const c = (t + f.offset) % (f.on + f.off);
      const on = c < f.on;
      const warn = !on && c > f.on + f.off - 0.45;
      const sp = this.sprite(`f${f.id}`, () => this.add.sprite(f.x, f.y, "flame").setOrigin(0.5, 1).setDepth(17));
      const a = on ? "flame-jet" : "flame-off";
      if (sp.anims.currentAnim?.key !== a) sp.play(a);
      sp.setAlpha(warn ? (Math.floor(t * 20) % 2 ? 0.6 : 1) : 1);
    }
    for (const ic of s.icicles) {
      const sp = this.sprite(`ic${ic.id}`, () => this.add.sprite(ic.x, ic.y, "icicle", 0).setOrigin(0.5, 0).setDepth(16));
      sp.setFrame(ic.state === "fall" ? 1 : ic.state === "gone" ? 2 : 0);
      sp.setVisible(!(ic.state === "gone" && ic.t > 0.3));
      sp.setPosition(Math.round(ic.x + (ic.state === "shake" ? Math.sin(t * 70) : 0)), Math.round(ic.y));
    }
    s.level.risingLava.forEach((l, i) => {
      const ls = this.lavaSprites[i];
      if (!ls) return;
      const y = Math.round(s.lava[i].y);
      ls.top.setPosition(l.x0, y - 2);
      ls.body.setPosition(l.x0, y + 6);
      ls.top.tilePositionX = t * 8;
      if (s.lava[i].started && Math.floor(t * 10) % 4 === 0) this.emit(l.x0 + ((t * 977) % (l.x1 - l.x0)), y, 0, -40, 2, 0xffa040, 0.6, -10);
    });

    // ---- projectiles + telegraphs
    const live = new Set<string>();
    for (const q of s.projectiles) {
      const key = `q${q.id}`;
      live.add(key);
      if (q.kind === "meteor") {
        if (q.warn > 0) {
          fx.fillStyle(0xff3040, Math.floor(t * 12) % 2 ? 0.9 : 0.4);
          fx.fillRect(Math.round(q.x - 8), q.targetY - 3, 16, 3);
        }
        this.sprite(key, () => this.add.sprite(q.x, q.y, "meteor").setDepth(28).play("meteor-burn")).setPosition(Math.round(q.x), Math.round(q.y)).setVisible(q.warn <= 0);
      } else if (q.kind === "hand") {
        if (q.warn > 0) {
          fx.fillStyle(0x200010, 0.5);
          fx.fillEllipse(Math.round(q.x), q.targetY - 1, 26 - q.warn * 10, 5);
        }
        const sp = this.sprite(key, () => this.add.sprite(q.x, q.y, "titanHand").setDepth(28).play(ANIM.titanHandFist));
        sp.setPosition(Math.round(q.x), Math.round(q.y)).setVisible(true);
      } else if (q.kind === "orb") {
        fx.fillStyle(0x2a0a40, 1);
        fx.fillCircle(Math.round(q.x), Math.round(q.y), 5);
        fx.fillStyle(0xd070ff, q.warn > 0 ? 0.4 : 1);
        fx.fillCircle(Math.round(q.x), Math.round(q.y), 3);
      } else if (q.kind === "shockwave") {
        if (q.warn <= 0) {
          fx.fillStyle(0xffd0ff, 0.9);
          fx.fillRect(Math.round(q.x - 7), Math.round(q.y - 4), 14, 4);
          fx.fillStyle(0xa040ff, 0.8);
          fx.fillRect(Math.round(q.x - 5), Math.round(q.y - 8), 10, 4);
        }
      } else if (q.kind === "beam") {
        const b = s.bosses[0];
        const ax0 = b ? b.arena.x0 : q.x - 200;
        const ax1 = b ? b.arena.x1 : q.x + 200;
        if (q.warn > 0) {
          fx.fillStyle(0xff4060, Math.floor(t * 12) % 2 ? 0.7 : 0.25);
          fx.fillRect(ax0, Math.round(q.y), ax1 - ax0, 1);
        } else {
          fx.fillStyle(0xff80c0, 0.95);
          fx.fillRect(Math.round(q.x - 6), Math.round(q.y - 3), 12, 6);
          fx.fillStyle(0xffffff, 1);
          fx.fillRect(Math.round(q.x - 4), Math.round(q.y - 1), 8, 2);
        }
      }
    }
    for (const [key, sp] of this.sprites) {
      if (key.startsWith("q") && !live.has(key)) {
        sp.destroy();
        this.sprites.delete(key);
      }
    }

    // ---- bosses
    for (const b of s.bosses) {
      const key = `boss${b.kind}`;
      if (b.state === "dead") {
        this.sprites.get(key)?.setVisible(false);
        continue;
      }
      if (b.kind === "warden") {
        const sp = this.sprite(key, () => this.add.sprite(b.x, b.y, "frostWarden").setOrigin(0.5, 1).setDepth(19));
        sp.setPosition(Math.round(b.x), Math.round(b.y)).setFlipX(b.dir < 0);
        const a = b.state === "charge" || b.state === "windup" ? ANIM.frostWardenCharge : b.state === "stunned" ? ANIM.frostWardenStunned : b.state === "hurt" || b.state === "dying" ? ANIM.frostWardenHurt : ANIM.frostWardenIdle;
        if (sp.anims.currentAnim?.key !== a) sp.play(a);
        sp.setAlpha(b.state === "dying" ? Math.max(0, 1 - b.t / 1.6) : 1);
        if (b.state === "windup") sp.x += Math.sin(t * 60) * 1;
      } else {
        const sp = this.sprite(key, () => this.add.sprite(b.x, b.y, "voidTitan").setOrigin(0.5, 1).setDepth(19));
        sp.setPosition(Math.round(b.x), Math.round(b.y + 10));
        const phaseAnim = [ANIM.voidTitanP1, ANIM.voidTitanP2, ANIM.voidTitanP3][b.phase] ?? ANIM.voidTitanP1;
        const a =
          b.state === "dying" ? ANIM.voidTitanDeath : b.state === "stunned" ? ANIM.voidTitanStunned : b.state === "hurt" ? ANIM.voidTitanHurt : b.state === "telegraph" ? ANIM.voidTitanAttack : phaseAnim;
        if (sp.anims.currentAnim?.key !== a) sp.play(a);
        sp.setVisible(b.state !== "wait" || true);
        if (b.state === "telegraph" && Math.floor(t * 10) % 2 === 0) this.emit(b.x + Math.sin(t * 7) * 20, b.y - 30, 0, -30, 7, 0xe080ff, 0.4, 0);
      }
    }

    // ---- portal state + tutorial marker
    const portal = this.sprites.get("portal") as Phaser.GameObjects.Sprite | undefined;
    if (portal) {
      const a = s.exitLocked ? "portal-locked" : "portal-swirl";
      if (portal.anims.currentAnim?.key !== a) portal.play(a);
    }
    if (s.tutorial) {
      for (const m of s.level.markers) this.sprites.get(`mk${m.stage}`)?.setVisible(m.stage === s.tutorial.stage);
    }

    // boss fights: frame the whole arena; resume following once the boss is beaten (or the player respawns outside)
    const cam = this.cameras.main;
    const fight = s.bosses.find((b) => b.active && b.state !== "dead");
    if (fight && !this.arenaLock) {
      this.arenaLock = true;
      cam.stopFollow();
      const cx = (fight.arena.x0 + fight.arena.x1) / 2;
      cam.pan(cx, fight.arena.floorY - cam.height / 2 + 40, this.ctl.reducedMotion ? 0 : 700, "Sine.easeInOut");
    } else if (!fight && this.arenaLock) {
      this.arenaLock = false;
      cam.startFollow(this.player!, true, 0.12, 0.1, 0, 60);
    }
    this.updateParticles(dt);
    this.parallax?.update(cam.scrollX, cam.scrollY);
  }

  makeItem(kind: string, x: number, y: number): Phaser.GameObjects.Sprite {
    const d = 15;
    switch (kind) {
      case "crystal":
        return this.add.sprite(x, y, "crystal").setDepth(d).play({ key: "crystal-spin", startFrame: Math.floor(x / 16) % 6 });
      case "bigCrystal":
        return this.add.sprite(x, y, "crystal-big").setDepth(d);
      case "heart":
        return this.add.sprite(x, y, "heart").setDepth(d).play("heart-beat");
      default:
        return this.add.sprite(x, y, `pu-${kind}`).setDepth(d).play(`pu-${kind}-bob`);
    }
  }
}

/** Enemy kinds exported for the manual's sprite demos. */
export const DEMO_ENEMIES: EnemyKind[] = ["blob", "hopper", "crawler", "iceBat", "magma", "spiker", "emberBat"];
