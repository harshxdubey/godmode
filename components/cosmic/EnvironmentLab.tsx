"use client";

// DEV-ONLY environment lab: parallax skies, autotiled sample terrain and every environment item per world.
// Keys: 1–4 worlds (academy, lost, frozen, inferno), 5 title sky, P pause auto-scroll, ←/→ pan.
import { useEffect, useRef } from "react";
import * as Phaser from "phaser";
import {
  DECOR_COUNT,
  createParallax,
  groundFrame,
  iceFrame,
  preloadEnvironment,
  registerEnvironment,
  type Parallax,
  type ParallaxWorld,
  type WorldId,
} from "./art/environment";

const W = 400;
const H = 225;
const COLS = 50;
const ROWS = 14;
const WORLD_W = 1700;
const ORDER: ParallaxWorld[] = ["academy", "lost", "frozen", "inferno", "title"];

type Cell = "." | "#" | "I" | "-" | "B" | "?" | "U" | "^" | "L" | "l" | "W" | "w" | "F";

function sampleMap(): Cell[][] {
  const m: Cell[][] = Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill("."));
  const fill = (c: Cell, x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) m[y][x] = c;
  };
  fill("#", 0, 10, 9, 13);
  fill("#", 3, 9, 7, 9);
  fill("#", 2, 6, 5, 6); // 1-high floating ledge
  fill("-", 11, 8, 14, 8); // one-way
  fill("^", 10, 13, 15, 13); // spike pit
  fill("#", 17, 7, 17, 13); // pillar
  fill("#", 18, 11, 24, 13);
  m[7][19] = "B";
  m[7][20] = "?";
  m[7][21] = "U";
  m[7][22] = "B";
  fill("#", 25, 11, 25, 13);
  fill("L", 26, 12, 29, 12);
  fill("l", 26, 13, 29, 13);
  fill("#", 30, 11, 41, 13);
  fill("I", 33, 10, 38, 13);
  fill("#", 27, 5, 29, 6); // 2-high floating island
  m[7][36] = "#"; // lone block
  fill("#", 42, 13, 49, 13);
  fill("W", 42, 12, 46, 12);
  fill("w", 42, 13, 46, 13);
  fill("#", 41, 4, 46, 4); // ledge feeding the waterfall
  fill("F", 44, 5, 44, 11);
  fill("#", 47, 9, 49, 13);
  return m;
}

class EnvLabScene extends Phaser.Scene {
  private worldIdx = 1;
  private bg: Parallax | null = null;
  private level: Phaser.GameObjects.GameObject[] = [];
  private paused = false;
  private camX = 0;
  private dir = 1;
  private keys?: Record<string, Phaser.Input.Keyboard.Key>;
  private title?: Phaser.GameObjects.Text;

  constructor() {
    super("cosmic-env-lab");
  }

  preload() {
    preloadEnvironment(this);
  }

  create() {
    registerEnvironment(this);
    this.cameras.main.setBounds(0, 0, WORLD_W, H);
    const kb = this.input.keyboard;
    if (kb) {
      this.keys = kb.addKeys("ONE,TWO,THREE,FOUR,FIVE,P,LEFT,RIGHT") as Record<string, Phaser.Input.Keyboard.Key>;
      const map: [string, number][] = [
        ["ONE", 0],
        ["TWO", 1],
        ["THREE", 2],
        ["FOUR", 3],
        ["FIVE", 4],
      ];
      for (const [k, i] of map) this.keys[k].on("down", () => this.setWorld(i));
      this.keys.P.on("down", () => (this.paused = !this.paused));
    }
    this.title = this.add
      .text(4, 3, "", { fontFamily: "monospace", fontSize: "16px", color: "#ffffff", stroke: "#1a1426", strokeThickness: 4 })
      .setScale(0.5)
      .setScrollFactor(0)
      .setDepth(100);
    this.setWorld(this.worldIdx);
    // expose for automated screenshots
    (window as unknown as { __envLab?: unknown }).__envLab = {
      setWorld: (i: number) => this.setWorld(i),
      tex: (k: string) => (this.textures.exists(k) ? this.textures.get(k).getSourceImage() : null),
      setCam: (x: number) => {
        this.paused = true;
        this.camX = x;
      },
    };
  }

  private label(x: number, y: number, s: string) {
    const t = this.add
      .text(x, y, s, { fontFamily: "monospace", fontSize: "14px", color: "#ffffff", stroke: "#1a1426", strokeThickness: 4, resolution: 2 })
      .setScale(0.5)
      .setOrigin(0.5, 0)
      .setDepth(20);
    this.level.push(t);
  }

  private setWorld(i: number) {
    this.worldIdx = i;
    this.bg?.destroy();
    for (const o of this.level) o.destroy();
    this.level = [];
    const pw = ORDER[i];
    this.bg = createParallax(this, pw);
    const world: WorldId = pw === "title" ? "lost" : pw;
    this.title?.setText(`ENV LAB — ${pw.toUpperCase()}  [1-4 worlds, 5 title, P pause, ←/→ pan]`);
    this.buildTerrain(world);
    this.buildGallery(world);
  }

  private buildTerrain(world: WorldId) {
    const m = sampleMap();
    const solid = (x: number, y: number) => {
      if (x < 0 || x >= COLS) return true;
      if (y < 0 || y >= ROWS) return y >= ROWS;
      return m[y][x] === "#" || m[y][x] === "I";
    };
    const add = (o: Phaser.GameObjects.GameObject) => this.level.push(o);
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        const c = m[y][x];
        const px = x * 16;
        const py = y * 16;
        if (c === "#" || c === "I") {
          const mask = (solid(x, y - 1) ? 1 : 0) | (solid(x + 1, y) ? 2 : 0) | (solid(x, y + 1) ? 4 : 0) | (solid(x - 1, y) ? 8 : 0);
          const key = c === "#" ? `ground-${world}` : `ice-${world}`;
          const frame = c === "#" ? groundFrame(world, mask, x, y) : iceFrame(mask, x, y);
          add(this.add.image(px, py, key, frame).setOrigin(0, 0));
        } else if (c === "-") {
          const left = m[y][x - 1] !== "-";
          const right = m[y][x + 1] !== "-";
          add(this.add.image(px, py, `oneway-${world}`, left ? 0 : right ? 2 : 1).setOrigin(0, 0));
        } else if (c === "B") add(this.add.image(px, py, `breakable-${world}`).setOrigin(0, 0));
        else if (c === "?") add(this.add.sprite(px, py, "bonus").setOrigin(0, 0).play("bonus-shine"));
        else if (c === "U") add(this.add.image(px, py, "used").setOrigin(0, 0));
        else if (c === "^") add(this.add.image(px, py, `spikes-${world}`).setOrigin(0, 0));
        else if (c === "L") add(this.add.sprite(px, py, "lava").setOrigin(0, 0).play("lava-surface"));
        else if (c === "l") add(this.add.image(px, py, "lava", 4).setOrigin(0, 0));
        else if (c === "W") add(this.add.sprite(px, py, "water").setOrigin(0, 0).play("water-surface").setDepth(5));
        else if (c === "w") add(this.add.image(px, py, "water-deep").setOrigin(0, 0).setDepth(5));
        else if (c === "F") add(this.add.sprite(px, py, "waterfall").setOrigin(0, 0).play("waterfall-flow"));
      }
    // a few decor props on the ground
    const decor: [number, number, number][] = [
      [1, 10, 0],
      [8, 10, 1],
      [19, 11, 2],
      [23, 11, 3],
      [31, 11, 4],
      [40, 11, 5],
      [48, 9, 6],
      [4, 9, 7],
    ];
    for (const [tx, ty, f] of decor.slice(0, DECOR_COUNT[world])) add(this.add.image(tx * 16 + 8, ty * 16, `decor-${world}`, f).setOrigin(0.5, 1).setDepth(1));
    add(this.add.sprite(36 * 16 + 8, 7 * 16 - 1, "crystal").setOrigin(0.5, 1).play("crystal-spin"));
    add(this.add.sprite(12 * 16 + 8, 8 * 16 - 1, "crystal").setOrigin(0.5, 1).play("crystal-spin"));
  }

  private buildGallery(world: WorldId) {
    const add = (o: Phaser.GameObjects.GameObject) => this.level.push(o);
    const x0 = 820;
    // gallery floor
    const floorY = 13;
    for (let x = Math.floor(x0 / 16) - 1; x < WORLD_W / 16; x++) {
      const mask = 2 | 4 | (x > Math.floor(x0 / 16) - 1 ? 8 : 0);
      add(this.add.image(x * 16, floorY * 16, `ground-${world}`, groundFrame(world, mask, x, floorY)).setOrigin(0, 0));
    }
    const wi = ["academy", "lost", "frozen", "inferno"].indexOf(world);
    type Entry = { label: string; tex: string; frame?: number; anim?: string };
    const rowA: Entry[] = [
      { label: "crystal", tex: "crystal", anim: "crystal-spin" },
      { label: "crystal-big", tex: "crystal-big" },
      { label: "heart", tex: "heart", anim: "heart-beat" },
      { label: "pu-shield", tex: "pu-shield", anim: "pu-shield-bob" },
      { label: "pu-jet", tex: "pu-jet", anim: "pu-jet-bob" },
      { label: "pu-magnet", tex: "pu-magnet", anim: "pu-magnet-bob" },
      { label: "pu-boots", tex: "pu-boots", anim: "pu-boots-bob" },
      { label: "bonus", tex: "bonus", anim: "bonus-shine" },
      { label: "used", tex: "used" },
      { label: "breakable", tex: `breakable-${world}` },
      { label: "spikes", tex: `spikes-${world}` },
      { label: "cp-off", tex: "checkpoint", anim: "checkpoint-off" },
      { label: "cp-on", tex: "checkpoint", anim: "checkpoint-on" },
      { label: "portal", tex: "portal", anim: "portal-swirl" },
      { label: "locked", tex: "portal-locked" },
      { label: "sign", tex: "sign-arrow" },
      { label: "marker", tex: "marker", anim: "marker-pulse" },
      { label: "ship 0", tex: "ship", frame: 0 },
      { label: "ship 1", tex: "ship", frame: 1 },
      { label: "ship-fly", tex: "ship", anim: "ship-fly" },
    ];
    const rowB: Entry[] = [
      { label: "platform", tex: "platform", frame: wi },
      { label: "crumble0", tex: "crumble", frame: 0 },
      { label: "crumble1", tex: "crumble", frame: 1 },
      { label: "crumble2", tex: "crumble", frame: 2 },
      { label: "bridge", tex: "bridge", frame: 0 },
      { label: "bridge off", tex: "bridge", frame: 1 },
      { label: "icicle", tex: "icicle", frame: 0 },
      { label: "falling", tex: "icicle", frame: 1 },
      { label: "shatter", tex: "icicle", frame: 2 },
      { label: "meteor", tex: "meteor", anim: "meteor-burn" },
      { label: "warning", tex: "meteor-warning", anim: "meteor-warning-blink" },
      { label: "flame", tex: "flame", anim: "flame-jet" },
      { label: "vent", tex: "flame", anim: "flame-off" },
      { label: "updraft", tex: "updraft", anim: "updraft-rise" },
      { label: "oneway", tex: `oneway-${world}`, frame: 1 },
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((f) => ({ label: `p${f}`, tex: "particles", frame: f })),
    ];
    const place = (row: Entry[], baseY: number) => {
      let x = x0;
      row.forEach((e, idx) => {
        const fr = this.textures.getFrame(e.tex, e.frame ?? 0);
        if (!fr) return;
        const w = Math.max(fr.width + 8, 34);
        const cx = x + w / 2;
        const s = this.add.sprite(cx, baseY, e.tex, e.frame ?? 0).setOrigin(0.5, 1).setDepth(10);
        if (e.anim) s.play(e.anim);
        add(s);
        this.label(cx, baseY + 2 + (idx % 2) * 7, e.label);
        x += w;
      });
      return x;
    };
    place(rowA, 118);
    place(rowB, 182);
  }

  update(_t: number, dt: number) {
    if (this.keys?.LEFT.isDown) {
      this.paused = true;
      this.camX -= dt * 0.25;
    }
    if (this.keys?.RIGHT.isDown) {
      this.paused = true;
      this.camX += dt * 0.25;
    }
    if (!this.paused) {
      this.camX += this.dir * dt * 0.03;
      if (this.camX > WORLD_W - W) this.dir = -1;
      if (this.camX < 0) this.dir = 1;
    }
    this.camX = Math.max(0, Math.min(WORLD_W - W, this.camX));
    const cam = this.cameras.main;
    cam.scrollX = Math.round(this.camX);
    this.bg?.update(cam.scrollX, cam.scrollY);
  }
}

export default function EnvironmentLab() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: W,
      height: H,
      zoom: 3,
      pixelArt: true,
      roundPixels: true,
      backgroundColor: "#0b0a1a",
      scene: [EnvLabScene],
    });
    return () => game.destroy(true);
  }, []);
  return (
    <main style={{ minHeight: "100vh", background: "#0b0a1a", color: "#cfc8f0", padding: 12, fontFamily: "monospace" }}>
      <p style={{ margin: "0 0 8px" }}>Cosmic Run — environment lab (dev only). Keys: 1–4 worlds · 5 title sky · P pause · ←/→ pan</p>
      <div ref={host} />
    </main>
  );
}
