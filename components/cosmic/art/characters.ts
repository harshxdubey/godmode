// Cosmic Run — character sprites (hero, companion, enemies, bosses). Everything is painted procedurally at boot from
// shaded pixel parts (see chars/raster.ts) — no binary files, crisp nearest-neighbour art, consistent outline/palette.
//
// Usage (in a Phaser scene's create): registerCharacters(this); sprite.play(ANIM.astroRun)
// All sprites face RIGHT in their source frames and stand on the bottom row of the frame (anchor bottom-centre:
// sprite.setOrigin(0.5, 1)). Flyers (nova, iceBat, emberBat), the Void Titan and its hands float — anchor as you like.

import type * as Phaser from "phaser";
import { addAnim } from "./pixel";
import { registerRasters } from "./chars/raster";
import { allSheets } from "./chars/sheets";
import { ASTRO_FRAMES } from "./chars/astro";
import {
  BLOB_FRAMES,
  CRAWLER_FRAMES,
  EMBERBAT_FRAMES,
  HOPPER_FRAMES,
  ICEBAT_FRAMES,
  MAGMA_FRAMES,
  NOVA_FRAMES,
  POOF_FRAMES,
  ROBOT_FRAMES,
  SPIKER_FRAMES,
} from "./chars/enemies";
import { HAND_FRAMES, TITAN_FRAMES, WARDEN_FRAMES } from "./chars/bosses";

/** Animation keys — use these instead of string literals. */
export const ANIM = {
  astroIdle: "astro-idle",
  astroWalk: "astro-walk",
  astroRun: "astro-run",
  astroJump: "astro-jump",
  astroFall: "astro-fall",
  astroLand: "astro-land",
  astroHurt: "astro-hurt",
  astroVictory: "astro-victory",

  novaFloat: "nova-float",
  novaTalk: "nova-talk",

  blobWalk: "blob-walk",
  blobSquash: "blob-squash",
  hopperIdle: "hopper-idle",
  hopperJump: "hopper-jump",
  hopperSquash: "hopper-squash",
  robotWalk: "robot-walk",
  robotSquash: "robot-squash",
  crawlerWalk: "crawler-walk",
  crawlerSquash: "crawler-squash",
  iceBatFly: "iceBat-fly",
  iceBatSquash: "iceBat-squash",
  magmaWalk: "magma-walk",
  magmaSquash: "magma-squash",
  spikerWalk: "spiker-walk",
  spikerSquash: "spiker-squash",
  emberBatFly: "emberBat-fly",
  emberBatSquash: "emberBat-squash",
  poofBurst: "poof-burst",

  frostWardenIdle: "frostWarden-idle",
  frostWardenCharge: "frostWarden-charge",
  frostWardenHurt: "frostWarden-hurt",
  frostWardenStunned: "frostWarden-stunned",

  voidTitanP1: "voidTitan-p1",
  voidTitanP2: "voidTitan-p2",
  voidTitanP3: "voidTitan-p3",
  voidTitanAttack: "voidTitan-attack",
  voidTitanStunned: "voidTitan-stunned",
  voidTitanHurt: "voidTitan-hurt",
  voidTitanDeath: "voidTitan-death",

  titanHandOpen: "titanHand-open",
  titanHandFist: "titanHand-fist",
  titanHandSlam: "titanHand-slam",
} as const;

export type AnimKey = (typeof ANIM)[keyof typeof ANIM];

/** Texture keys with their square frame size (px). */
export const CHARACTER_SIZES = {
  astro: 24,
  nova: 16,
  blob: 16,
  hopper: 16,
  robot: 16,
  crawler: 16,
  iceBat: 16,
  magma: 16,
  spiker: 16,
  emberBat: 16,
  poof: 16,
  frostWarden: 32,
  voidTitan: 64,
  titanHand: 24,
} as const;

export type CharacterKey = keyof typeof CHARACTER_SIZES;
export const CHARACTER_KEYS = Object.keys(CHARACTER_SIZES) as CharacterKey[];

/** [animKey, texture, frames, fps, repeat] */
const ANIM_DEFS: [AnimKey, CharacterKey, readonly number[], number, number][] = [
  [ANIM.astroIdle, "astro", ASTRO_FRAMES.idle, 4, -1],
  [ANIM.astroWalk, "astro", ASTRO_FRAMES.walk, 10, -1],
  [ANIM.astroRun, "astro", ASTRO_FRAMES.run, 14, -1],
  [ANIM.astroJump, "astro", ASTRO_FRAMES.jump, 12, -1],
  [ANIM.astroFall, "astro", ASTRO_FRAMES.fall, 8, -1],
  [ANIM.astroLand, "astro", ASTRO_FRAMES.land, 10, 0],
  [ANIM.astroHurt, "astro", ASTRO_FRAMES.hurt, 12, -1],
  [ANIM.astroVictory, "astro", ASTRO_FRAMES.victory, 6, -1],

  [ANIM.novaFloat, "nova", NOVA_FRAMES.float, 5, -1],
  [ANIM.novaTalk, "nova", NOVA_FRAMES.talk, 8, -1],

  [ANIM.blobWalk, "blob", BLOB_FRAMES.walk, 6, -1],
  [ANIM.blobSquash, "blob", BLOB_FRAMES.squash, 1, 0],
  [ANIM.hopperIdle, "hopper", HOPPER_FRAMES.idle, 3, -1],
  [ANIM.hopperJump, "hopper", HOPPER_FRAMES.jump, 8, -1],
  [ANIM.hopperSquash, "hopper", HOPPER_FRAMES.squash, 1, 0],
  [ANIM.robotWalk, "robot", ROBOT_FRAMES.walk, 6, -1],
  [ANIM.robotSquash, "robot", ROBOT_FRAMES.squash, 1, 0],
  [ANIM.crawlerWalk, "crawler", CRAWLER_FRAMES.walk, 6, -1],
  [ANIM.crawlerSquash, "crawler", CRAWLER_FRAMES.squash, 1, 0],
  [ANIM.iceBatFly, "iceBat", ICEBAT_FRAMES.fly, 10, -1],
  [ANIM.iceBatSquash, "iceBat", ICEBAT_FRAMES.squash, 1, 0],
  [ANIM.magmaWalk, "magma", MAGMA_FRAMES.walk, 5, -1],
  [ANIM.magmaSquash, "magma", MAGMA_FRAMES.squash, 1, 0],
  [ANIM.spikerWalk, "spiker", SPIKER_FRAMES.walk, 6, -1],
  [ANIM.spikerSquash, "spiker", SPIKER_FRAMES.squash, 1, 0],
  [ANIM.emberBatFly, "emberBat", EMBERBAT_FRAMES.fly, 12, -1],
  [ANIM.emberBatSquash, "emberBat", EMBERBAT_FRAMES.squash, 1, 0],
  [ANIM.poofBurst, "poof", POOF_FRAMES.burst, 16, 0],

  [ANIM.frostWardenIdle, "frostWarden", WARDEN_FRAMES.idle, 4, -1],
  [ANIM.frostWardenCharge, "frostWarden", WARDEN_FRAMES.charge, 10, -1],
  [ANIM.frostWardenHurt, "frostWarden", WARDEN_FRAMES.hurt, 12, -1],
  [ANIM.frostWardenStunned, "frostWarden", WARDEN_FRAMES.stunned, 4, -1],

  [ANIM.voidTitanP1, "voidTitan", TITAN_FRAMES.p1, 5, -1],
  [ANIM.voidTitanP2, "voidTitan", TITAN_FRAMES.p2, 6, -1],
  [ANIM.voidTitanP3, "voidTitan", TITAN_FRAMES.p3, 8, -1],
  [ANIM.voidTitanAttack, "voidTitan", TITAN_FRAMES.attack, 6, -1],
  [ANIM.voidTitanStunned, "voidTitan", TITAN_FRAMES.stunned, 6, -1],
  [ANIM.voidTitanHurt, "voidTitan", TITAN_FRAMES.hurt, 14, -1],
  [ANIM.voidTitanDeath, "voidTitan", TITAN_FRAMES.death, 8, 0],

  [ANIM.titanHandOpen, "titanHand", HAND_FRAMES.open, 1, 0],
  [ANIM.titanHandFist, "titanHand", HAND_FRAMES.fist, 1, 0],
  [ANIM.titanHandSlam, "titanHand", HAND_FRAMES.slam, 10, 0],
];

/** Paint every character texture and create every animation. Idempotent (safe to call from several scenes). */
export function registerCharacters(scene: Phaser.Scene): void {
  const missing = CHARACTER_KEYS.some((k) => !scene.textures.exists(k));
  if (missing) for (const sheet of allSheets()) registerRasters(scene, sheet.name, sheet.frames);
  for (const [key, tex, frames, fps, repeat] of ANIM_DEFS) addAnim(scene, key, tex, [...frames], fps, repeat);
}
