---
name: sprite-animation
description: Frame-based sprite animation for Cosmic Run in Phaser 4 — Astro's idle/walk/run/jump/fall/land/hurt/victory cycles, enemy and boss animations, collectible spins, environment loops, squash-and-stretch and hit feedback, all driven by the pure physics state. Use this whenever you add or change an animation key, frame timing, the animation state machine, boss telegraphs, particles tied to animation, or reduced-motion behaviour for Cosmic Run, even if the request just says the character "feels stiff".
---

# sprite-animation (Cosmic Run)

Animation is presentation only. The pure sim (`sandbox/cosmic/*`) decides *what* happens; the Phaser layer in
`components/cosmic/*` decides *how it looks*. An animation must never change gameplay timing, hitboxes or damage.
(3D Reclaim animation is covered by `game-animations`.)

## Standards

**Keys and registration**
- Every key is a constant in `ANIM` (`components/cosmic/art/characters.ts`); never use string literals in scenes.
- Register animations once per game with `addAnim()` from `components/cosmic/art/pixel.ts` (it is idempotent).
- Source frames face right; flip with `setFlipX(facing < 0)` from `Body.facing`.

**Astro state machine (derived from `Body` + `StepResult` each step, in this priority order)**
1. `victory` — level complete (locks input).
2. `hurt` — during the first ~0.3 s after damage; the whole 1.4 s invulnerability shows a blink (alpha toggle every
   ~80 ms), not a separate animation.
3. `jump` — `!onGround && vy < 0`.
4. `fall` — `!onGround && vy >= 0`.
5. `land` — one short (≈ 0.1 s) frame set when `StepResult.landed`, interruptible by any input.
6. `run` — on ground and `|vx| > walkSpeed + 10`.
7. `walk` — on ground and `|vx| > 8`.
8. `idle` — otherwise (blink/breathe, with an occasional look-around after ~4 s).
- Only call `sprite.play(key, true)` when the state changes; never restart an animation every frame.

**Timing guide**
- Idle 4–6 fps, walk 10–12 fps (4–6 frames), run 14–16 fps (6 frames), jump/fall 1–2 held frames, land 2 frames,
  victory 8 fps loop. Scale walk/run frame rate with speed (`anim.timeScale = |vx| / runSpeed` clamped 0.6–1.2) so
  feet do not skate.
- Enemies: 2–4 frame loops at 6–8 fps; flyers flap 10–12 fps. Defeat = squash frame + pooled particle puff.
- Crystals spin 6–8 frames at 10 fps; hearts/power-ups bob ±2 px on a sine (render-only).
- Bosses: every attack has a readable wind-up (≥ 0.5 s, pose + flash) before the active frames; the stunned/exposed
  core pose loops visibly for the whole stun window.

**Juice (render-only)**
- Squash/stretch via authored frames or a short scale tween on the container (≤ 15 %), never on the physics body.
- Dust puffs on jump/land, sparkle on pickup, impact flash on stomp, small camera shake on boss slams.
- Particle emitters are pooled and capped; no per-event allocation in the update loop.

**Reduced motion**
- Read `prefers-reduced-motion` (and the in-game setting) once at boot. When on: no camera shake, no full-screen
  flashes, fewer particles, parallax damped, but gameplay animation timings and telegraph durations are unchanged.

## Implementation procedure
1. Check `ANIM` and the existing frame builders in `components/cosmic/art/chars/` (e.g. `astro.ts`,
   `enemies.ts`, `sheets.ts`) to see which frames already exist.
2. Author missing frames following `pixel-art-design` (same canvas size and anchor for all frames of a sprite).
3. Add the key to `ANIM`, register it with `addAnim(scene, key, texture, frames, fps, repeat)`.
4. Add/extend a pure function that maps sim state to an animation key (e.g. `astroAnimFor(body, result, flags)`) so
   it can be unit-tested without Phaser.
5. In the scene, call it once per fixed step and play only on change; set flip from `facing`.
6. Add the juice (particles, tweens) behind the reduced-motion flag.
7. Review in the Character Lab (`components/cosmic/CharacterLab.tsx`) and then in a real level at ×1 game scale.

## Acceptance tests
- [ ] `npx vitest run tests/cosmic` passes, including a test for the state-mapping function: idle→walk→run on speed,
      jump when `vy<0`, fall when `vy>=0`, land on `landed`, hurt has priority over movement, victory over all.
- [ ] `npm run typecheck` and `npm run lint` are clean (no string-literal animation keys: `grep -n "play(\"" components/cosmic` prints nothing).
- [ ] Browser on `/cosmic-run`: walking and running feet do not slide; there is no one-frame flicker between jump and
      fall at the apex; landing frame shows on every landing; hurt blink lasts the full invulnerability.
- [ ] Every boss attack shows its wind-up before damage can occur (check each of `slam`, `shockwave`, `orbs`,
      `sweep`, `meteors`, `summon`).
- [ ] With `prefers-reduced-motion: reduce` emulated, there is no screen shake or flash, and the level is still
      completable with identical timing.
- [ ] Performance panel: no growth in particle/sprite count after 5 minutes of play (pools are reused).
