"use client";

// DEV-ONLY character lab: every Cosmic Run character texture playing every animation, plus the raw sheets.
import { useEffect, useRef, useState } from "react";
import * as Phaser from "phaser";
import { ANIM, CHARACTER_KEYS, registerCharacters } from "./art/characters";

const W = 200;
const ZOOM = 4;

type Label = { x: number; y: number; text: string };

class LabScene extends Phaser.Scene {
  constructor() {
    super("cosmic-character-lab");
  }

  create() {
    registerCharacters(this);
    const anims = Object.values(ANIM) as string[];
    let x = 6;
    let y = 10;
    let rowH = 0;
    // labels are rendered as crisp HTML on top of the (4×-upscaled) canvas
    const labels: Label[] = [];
    const label = (tx: number, ty: number, text: string) => labels.push({ x: tx, y: ty, text });

    for (const key of anims) {
      const anim = this.anims.get(key);
      if (!anim) continue;
      const tex = anim.frames[0].textureKey;
      const frame = this.textures.getFrame(tex, anim.frames[0].textureFrame);
      const fw = frame.width;
      const fh = frame.height;
      const cellW = Math.max(fw + 6, 52);
      if (x + cellW > W) {
        x = 6;
        y += rowH + 12;
        rowH = 0;
      }
      // ground line so we can check feet-on-floor
      this.add.rectangle(x + cellW / 2 - 4, y + fh + 0.5, fw + 6, 1, 0x3c3264).setOrigin(0.5, 0);
      const s = this.add.sprite(x + cellW / 2 - 4, y + fh, tex).setOrigin(0.5, 1);
      s.play(key);
      if (anim.repeat === 0) {
        this.time.addEvent({ delay: 1400, loop: true, callback: () => s.play(key) });
      }
      label(x, y + fh + 2, key);
      x += cellW;
      rowH = Math.max(rowH, fh + 4);
    }

    // raw sheets
    y += rowH + 24;
    label(6, y - 16, "SHEETS (every frame)");
    for (const key of CHARACTER_KEYS) {
      const fs = this.textures.getFrame(key, 0).height;
      const frames = this.textures.get(key).getFrameNames().length;
      const per = Math.max(1, Math.floor((W - 12) / (fs + 1)));
      for (let i = 0; i < frames; i++) {
        const col = i % per;
        const row = Math.floor(i / per);
        this.add.image(6 + col * (fs + 1), y + row * (fs + 1), key, i).setOrigin(0, 0);
      }
      label(6, y - 6, key);
      y += Math.ceil(frames / per) * (fs + 1) + 10;
    }
    this.scale.resize(W, Math.max(y + 10, 200));
    (this.game.registry.get("onLabels") as ((l: Label[]) => void) | undefined)?.(labels);
  }
}

export default function CharacterLab() {
  const host = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<Label[]>([]);
  useEffect(() => {
    if (!host.current) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host.current,
      width: W,
      height: 900,
      zoom: ZOOM,
      pixelArt: true,
      roundPixels: true,
      backgroundColor: "#1b1530",
      scene: [LabScene],
      callbacks: { preBoot: (g) => g.registry.set("onLabels", setLabels) },
    });
    return () => game.destroy(true);
  }, []);
  return (
    <main style={{ background: "#120e22", minHeight: "100vh", padding: 16, color: "#cfc8f0", fontFamily: "monospace" }}>
      <h1 style={{ fontSize: 14, margin: "0 0 8px" }}>Cosmic Run — character lab (dev only, 4× zoom)</h1>
      <div style={{ position: "relative", width: W * ZOOM }}>
        <div ref={host} />
        {labels.map((l) => (
          <span
            key={l.text + l.x + l.y}
            style={{ position: "absolute", left: l.x * ZOOM, top: l.y * ZOOM, fontSize: 11, color: "#b9b2e0", pointerEvents: "none" }}
          >
            {l.text}
          </span>
        ))}
      </div>
    </main>
  );
}
