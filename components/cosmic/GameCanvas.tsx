"use client";

// Hosts the single Phaser game for Cosmic Run. Pixel-perfect: the canvas is zoomed by an INTEGER factor chosen so the
// view is at least ~200 px tall and ~330 px wide (boss arenas are 24 tiles = 384 px), recomputed on every resize.

import { useEffect, useRef } from "react";
import type * as PhaserNS from "phaser";
import type { Controller, View } from "./engine/CosmicScene";

export interface GameHandle {
  show(view: View): void;
  game(): PhaserNS.Game | null;
}

export function pixelZoom(w: number, h: number) {
  let zoom = Math.max(1, Math.min(Math.floor(h / 200), Math.floor(w / 330)));
  // never show more than ~1 level height (levels are 320 px tall; backgrounds are painted for that range)
  if (h / zoom > 310) zoom = Math.ceil(h / 310);
  return { zoom, width: Math.ceil(w / zoom), height: Math.ceil(h / zoom) };
}

export function GameCanvas({ ctl, initial, onHandle }: { ctl: Controller; initial: View; onHandle: (h: GameHandle) => void }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let game: PhaserNS.Game | null = null;
    let disposed = false;
    let ro: ResizeObserver | null = null;
    (async () => {
      const Phaser = await import("phaser");
      const { CosmicScene } = await import("./engine/CosmicScene");
      if (disposed) return;
      const size = pixelZoom(el.clientWidth || 800, el.clientHeight || 450);
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: el,
        pixelArt: true,
        roundPixels: true,
        antialias: false,
        backgroundColor: "#0d0b1e",
        audio: { noAudio: true },
        scale: { mode: Phaser.Scale.NONE, width: size.width, height: size.height, zoom: size.zoom },
        fps: { target: 60 },
      });
      game.scene.add("cosmic", CosmicScene, true, { ctl, view: initial });
      const handle: GameHandle = {
        show(view) {
          const sc = game?.scene.getScene("cosmic") as InstanceType<typeof CosmicScene> | null;
          if (!sc) return;
          // already showing the title backdrop: don't restart (a restart mid-preload would queue the images twice)
          if (view.kind === "title" && sc.view.kind === "title") return;
          sc.scene.restart({ ctl, view });
        },
        game: () => game,
      };
      onHandle(handle);
      ro = new ResizeObserver(() => {
        if (!game) return;
        const s = pixelZoom(el.clientWidth, el.clientHeight);
        game.scale.setZoom(s.zoom);
        game.scale.resize(s.width, s.height);
      });
      ro.observe(el);
    })();
    return () => {
      disposed = true;
      ro?.disconnect();
      game?.destroy(true);
      game = null;
    };
    // the game is created once; the controller object is mutated, never replaced
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} className="absolute inset-0 overflow-hidden [&_canvas]:[image-rendering:pixelated]" />;
}
