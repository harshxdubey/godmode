---
name: platformer-physics
description: Cosmic Run 2D platformer movement, jumping, gravity zones, collisions, moving/crumbling platforms and the reachability validator that shares the same physics. Use this whenever you touch `sandbox/cosmic/physics.ts`, player controls, jump feel, coyote time/buffer, ice, low gravity, up-drafts, power-up multipliers, stomping, knockback, tile collision, or anything in `sandbox/cosmic/validate.ts` — even for a "small tweak" to a speed or a hitbox, because every level is re-validated against these numbers.
---

# platformer-physics (Cosmic Run)

The 2D physics for Cosmic Run is a small, pure, fixed-step simulation. It is the single source of truth for movement:
the live Phaser game (`components/cosmic/*`) steps the player with `stepBody()`, and the level validator
(`sandbox/cosmic/validate.ts`) proves reachability by running the *same* `stepBody()` with the *same* `PHYS` constants.
(Reclaim's 3D physics is a different system — see `game-physics`.)

## Standards

**Purity and determinism**
- `sandbox/cosmic/physics.ts` imports nothing from Phaser, React or the DOM. No `Math.random`, no `Date`, no globals.
- Fixed step `DT = 1/60`. The renderer accumulates real time and calls `stepBody()` 0..N times per frame (cap at 5
  steps per frame so a background tab cannot spiral). Interpolate sprite positions for display only.
- Units are pixels and seconds; `TILE = 16`. Level data is in whole tiles; entities in px.
- Numbers live only in `PHYS`. Never hard-code a speed, gravity or jump value in a scene, an enemy or the builder —
  import `PHYS`. Power-ups and zones are *multipliers* passed through `StepEnv` (`gravityScale`, `jumpScale`) or
  `Zone.gravity`, never edits to `PHYS`.

**Movement model (current values — read `PHYS` for the truth)**
- Walk 96 px/s, run 150 px/s; ground accel 1100, decel 1400; air accel 900, air decel 420; ice accel 260, ice decel 95.
- Gravity 1500 px/s², max fall 430 px/s. Jump 455 px/s + up to 25 px/s run bonus; release multiplies upward speed by
  0.42 (variable height). Coyote 0.10 s, buffer 0.12 s — global and never reduced per level.
- Low gravity / Gravity Boots ×0.55 gravity, up-draft ×0.30, Jet Boost ×1.28 jump speed.
- Stomp bounce 330 px/s (430 held). Damage: knockback 120/220 px/s, 1.4 s invulnerability.
- Derived limits (apex, air time, reach in px and tiles) are computed in `sandbox/cosmic/rag/knowledge.ts` (`JUMP`,
  `jumpProfile()`, `safeGapTiles()`, `safeClimbTiles()`). Quote those, never re-type numbers into docs or prompts.

**Collision**
- Axis-separated: move X and resolve against solid tiles, then move Y. Falling checks solid tiles, one-way tiles
  (only if the feet were above the tile top last step) and dynamic `Surface`s (moving, crumbling, light-bridge).
- One-way surfaces are landed on only from above; riders are carried by `Surface.dx/dy` before input is applied.
- A `Surface` with `solid: false` (crumbled, bridge off) must drop its rider on the next step.
- Hazards: lava on contact, spikes only in the bottom part of their tile; `fellOut` when below the map.
- Enemy and pickup overlap uses `overlaps()` (centre-x / feet-y boxes). A stomp is: player falling (`vy > 0`) and the
  player's feet were above the enemy's top on the previous step. `spiker` is never stompable.

**Fairness rules the physics must keep**
- No tunnelling: max fall 430 px/s × DT ≈ 7 px < half a tile. If you raise `maxFall` above ~900 px/s, add sub-steps.
- A moving platform must never push the player into a wall without letting them stand or fall clear.
- Any change that lowers jump height or reach must be followed by re-validating every handcrafted level.

## Implementation procedure
1. Read `sandbox/cosmic/physics.ts` top to bottom and the `phys.*` / `move.*` entries in
   `sandbox/cosmic/rag/knowledge.ts` so you know the current numbers and derived limits.
2. Decide whether the change is (a) a constant, (b) a new multiplier/zone, (c) a new surface type, or (d) a bug in
   collision. Prefer (a)/(b): add a field to `PHYS` or a multiplier in `StepEnv` rather than a new branch.
3. Write or extend a vitest case first in the cosmic physics suite (e.g. apex height ≈ v²/2g within one frame, a
   running jump clears `safeGapTiles(JUMP.run)` tiles, ice slides further than ground, a one-way tile is passable from
   below, a crumbled surface drops its rider).
4. Make the change in `physics.ts` only. Keep `stepBody()` allocation-free per step (no new arrays/objects except the
   small result record).
5. If the change affects jump reach/height, run the validator over every handcrafted level (`HANDCRAFTED` in
   `sandbox/cosmic/levels.ts`) and the academy (`buildAcademy()`); fix levels by changing blueprints, not by
   special-casing the validator.
6. Wire the renderer: `components/cosmic/*` reads input → `MoveInput` (edge-detect `jumpPressed`), passes power-up
   multipliers via `StepEnv`, and plays `jump` / `land` / `hurt` animations from `StepResult` flags.
7. Update the knowledge text automatically (it is computed) and confirm `tests/cosmic-rag.test.ts` still passes.
8. Play it in the browser: walk, run, short hop, full jump, run-jump across the widest gap, stomp, take damage,
   ride a moving platform, slide on ice, float in low gravity.

## Acceptance tests
- [ ] `npx vitest run tests/cosmic` — all Cosmic suites pass (physics, validation, RAG, game state).
- [ ] `npx vitest run tests/cosmic-rag.test.ts` — "analytic apex agrees with the real fixed-step physics" passes,
      proving the derived jump numbers still match `stepBody()`.
- [ ] Every handcrafted level and the academy report `validateLevel(...).ok === true`.
- [ ] Same inputs from the same start give byte-identical body state after 600 steps (determinism test).
- [ ] No `Math.random`, `Date`, `phaser` or `document` in `sandbox/cosmic/physics.ts`
      (`grep -nE "Math.random|Date|phaser|document" sandbox/cosmic/physics.ts` prints nothing).
- [ ] `npm run typecheck` and `npm run lint` are clean.
- [ ] Browser check on `/cosmic-run` (desktop + mobile emulation): coyote jump works one frame after leaving a
      ledge; jump pressed just before landing fires; holding vs tapping jump visibly changes height; no jitter on
      moving platforms; frame time stays under 16.7 ms on desktop with the performance panel open.
