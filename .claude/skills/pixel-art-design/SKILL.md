---
name: pixel-art-design
description: Art direction and production rules for Cosmic Run's 16-bit pixel art — Astro, NOVA, enemies, bosses, tiles, parallax backgrounds, collectibles, HUD and title screen — painted in code under `components/cosmic/art/` or loaded from licensed packs in `public/assets/cosmic-run/`. Use this whenever you create or change any Cosmic Run sprite, palette, tileset, background, UI icon or visual effect, review whether the game "looks premium", or fix blurry/scaled pixels — even if the request only says "make it look better".
---

# pixel-art-design (Cosmic Run)

Goal: the game must read as a handcrafted 16-bit platformer (colourful, nostalgic, crisp), never as primitives or
emoji. All character designs are **original** — inspired by the era, never traced or copied from Nintendo or any
other commercial sprite.

## Standards

**Pixel grid**
- One art pixel = one texture pixel. Tiles are 16×16. Astro's frame is 24×24 (see `CHARACTER_SIZES` in
  `components/cosmic/art/characters.ts`); small enemies 16–24 px, bosses up to 96 px.
- Render with nearest-neighbour: Phaser `pixelArt: true` / `roundPixels: true`, `imageSmoothingEnabled = false` on
  every canvas, CSS `image-rendering: pixelated` on the game canvas. Scale only by whole numbers (×2, ×3, ×4); letterbox
  the remainder instead of fractional scaling.
- Never rotate or non-uniformly scale pixel sprites at runtime except for effects that are clearly not "the art"
  (particles, screen flashes). Use authored frames for turns, squash and stretch.
- Camera positions are rounded to whole pixels before rendering.

**Palette and outline**
- Each sprite uses a small palette (≤ 16 colours) with 3–4 shades per material (shadow, base, light, highlight).
  Light comes from the top-left everywhere.
- 1 px dark outline on characters, enemies, collectibles and interactive objects (selective outlining allowed on the
  lit side). Backgrounds have no outline and lower contrast so the playfield pops.
- Hue-shift shadows (cooler, toward blue/purple) and highlights (warmer) rather than just darkening.
- World palettes: Lost Planet greens/teal + warm earth; Frozen Moon pale blues, white, violet aurora; Inferno Galaxy
  basalt, orange-red lava, violet sky; Space Academy steel grey + cyan holograms. Hazards are always the
  highest-contrast elements in their scene, and also differ in shape (spikes, flames) — colour is never the only cue.

**Astro (mascot)**
- White spacesuit with orange accents, rounded helmet, blue reflective visor with one highlight pixel, small jetpack
  on the back. Big head (≈ 40 % of height) for an expressive silhouette that reads at 1× scale.
- Must be recognisable as a black silhouette. Faces right in source frames, feet on the bottom row (anchor
  bottom-centre), so `setFlipX()` handles left.

**Environment**
- Tiles autotile edges (top grass/snow/crust caps, inner corners, ledge ends) so no flat-colour rectangles appear.
- At least 3 parallax layers per world (far sky + planets/stars, mid mountains/structures, near foliage/props) with
  scroll factors around 0.1 / 0.35 / 0.7; the playfield layer is 1.0.
- Animated environment: water, lava, waterfalls and crystals cycle 4–8 frames; ambient particles (fireflies, snow,
  embers, meteors) are cheap pooled sprites.

**Sources and licences**
- Procedural art lives in `components/cosmic/art/` (`pixel.ts` string-row painter, `chars/raster.ts` shaded parts,
  `env/`). It is versioned in Git and needs no binary files.
- Downloaded packs go in `public/assets/cosmic-run/<pack>/` only if the licence allows redistribution in a public
  repo (CC0 or explicit permission), with an entry in `ASSET_LICENSES.md` (source URL, author, licence, files used).
  Never download from unverified mirrors. If a licence is unclear, paint it procedurally instead.

## Implementation procedure
1. Read `components/cosmic/art/pixel.ts`, `characters.ts` and the existing `chars/` and `env/` modules; reuse their
   palette constants and helpers instead of new ones.
2. Sketch the silhouette first (one colour) at real size, then block in base colours, then shading, then outline,
   then highlights. Keep every frame the same size and anchor.
3. Author frames as data (string rows or part rasters) and register them once at boot (`addSheet`/`addCanvasSheet`).
   Textures must be registered idempotently (`textures.exists` guard).
4. Add animation keys to the `ANIM` constant (see the `sprite-animation` skill for timing).
5. Preview in the Character Lab (`components/cosmic/CharacterLab.tsx`) at ×1 and ×4 on light and dark backgrounds.
6. Place in a real level and check readability against every world's background and during motion.
7. Record any external asset in `ASSET_LICENSES.md`.

## Acceptance tests
- [ ] `npm run typecheck`, `npm run lint`, `npx vitest run tests/cosmic` pass.
- [ ] Browser: zoom a screenshot of `/cosmic-run` to 400 % — no anti-aliased edges, no half pixels, no
      blurry scaling; all sprites share the same pixel size.
- [ ] Silhouette test: Astro, each enemy and each collectible remain distinguishable when filled black.
- [ ] Hazard readability: in a greyscale screenshot, spikes/lava/flames remain identifiable by shape.
- [ ] No sprite uses more than 16 colours (count unique colours in the painted canvas in a quick script or test).
- [ ] Each world screenshot shows ≥ 3 parallax layers moving at different speeds while the camera scrolls.
- [ ] `ASSET_LICENSES.md` lists every file under `public/assets/cosmic-run/` with a licence that permits it.
- [ ] Screenshots of title screen, tutorial, three worlds and boss are taken from the real running game (never mocked).
