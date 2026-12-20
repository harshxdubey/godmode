// Cosmic Run — environment art entry point: terrain tiles, items/props, decor and parallax skies.
//
// Usage in a scene:
//   preload() { preloadEnvironment(this); }
//   create()  { registerEnvironment(this); const bg = createParallax(this, "lost"); ... bg.update(cam.scrollX, cam.scrollY) }
//
// CC0 sources used (ansimuz): sunnyland/tileset.png (ground 9-slice, recoloured per world), sunnyland/shrooms.png +
// rock.png (Lost Planet decor), sunnyland-woods/bg-clouds|bg-mountains|bg-trees.png and space/parallax-space-*.png
// (parallax, recoloured). Everything else is original pixel art painted in code.

import type * as Phaser from "phaser";
import { imageBuf } from "./env/common";
import { registerDecor } from "./env/decor";
import { registerItems } from "./env/items";
import { PARALLAX_IMAGES } from "./env/parallax";
import { registerTerrain } from "./env/terrain";

export type { WorldId } from "./env/common";
export { WORLD_IDS } from "./env/common";
export { groundFrame, iceFrame } from "./env/terrain";
export { DECOR_COUNT } from "./env/decor";
export { createParallax, type Parallax, type ParallaxWorld } from "./env/parallax";

const IMAGES: Record<string, string> = {
  "crx-sunny-tiles": "/assets/cosmic-run/sunnyland/tileset.png",
  "crx-sunny-shrooms": "/assets/cosmic-run/sunnyland/shrooms.png",
  "crx-sunny-rock": "/assets/cosmic-run/sunnyland/rock.png",
  ...PARALLAX_IMAGES,
};

/** Queue every image the environment needs. Safe to call from several scenes. */
export function preloadEnvironment(scene: Phaser.Scene): void {
  for (const [key, url] of Object.entries(IMAGES)) if (!scene.textures.exists(key)) scene.load.image(key, url);
}

/** Build every generated / recoloured texture and animation (idempotent; call in create()). */
export function registerEnvironment(scene: Phaser.Scene): void {
  if (scene.textures.exists("ground-inferno") && scene.anims.exists("marker-pulse")) return;
  registerTerrain(scene, imageBuf(scene, "crx-sunny-tiles"));
  registerItems(scene);
  registerDecor(scene, imageBuf(scene, "crx-sunny-shrooms"), imageBuf(scene, "crx-sunny-rock"));
}
