// Pure sheet list (no Phaser / DOM) — shared by characters.ts and offline preview tooling.
import type { Raster } from "./raster";
import { buildAstro } from "./astro";
import { buildHand, buildTitan, buildWarden } from "./bosses";
import { buildBlob, buildCrawler, buildEmberBat, buildHopper, buildIceBat, buildMagma, buildNova, buildPoof, buildRobot, buildSpiker } from "./enemies";

export interface SheetDef {
  name: string;
  frames: Raster[];
}

export function allSheets(): SheetDef[] {
  return [
    { name: "astro", frames: buildAstro() },
    { name: "nova", frames: buildNova() },
    { name: "blob", frames: buildBlob() },
    { name: "hopper", frames: buildHopper() },
    { name: "robot", frames: buildRobot() },
    { name: "crawler", frames: buildCrawler() },
    { name: "iceBat", frames: buildIceBat() },
    { name: "magma", frames: buildMagma() },
    { name: "spiker", frames: buildSpiker() },
    { name: "emberBat", frames: buildEmberBat() },
    { name: "poof", frames: buildPoof() },
    { name: "frostWarden", frames: buildWarden() },
    { name: "voidTitan", frames: buildTitan() },
    { name: "titanHand", frames: buildHand() },
  ];
}
