---
name: procedural-generation
description: Deterministic Cosmic Run level construction — the segment library, seeded builder (blueprint → tiles + entities), reachability validator, bounded repair, budgets and multi-seed regression sweeps. Use this whenever you add or change a terrain segment, the builder in `sandbox/cosmic/build.ts`, validation in `sandbox/cosmic/validate.ts`, handcrafted blueprints in `sandbox/cosmic/levels.ts`, seeds/RNG, or anything that changes what a level looks like for a given blueprint — even a "tiny" tweak to a segment's spacing.
---

# procedural-generation (Cosmic Run)

Levels are assembled from a library of pre-tested **segments**. A blueprint (handcrafted or AI-designed — see
`ai-level-generation`) lists segments with bounded knobs; the builder turns it into a `LevelData` deterministically and
the validator proves it is playable with the real physics (see `platformer-physics`).

## Standards

**Determinism**
- `sandbox/cosmic/build.ts` is pure: no Phaser, no DOM, no `Math.random`, no `Date`. Randomness only from the seeded
  RNG in `engine/rng.ts` (`nextRandom`) seeded from `blueprint.seed`. Same blueprint ⇒ byte-identical level.
- Iterate in a fixed order (arrays, not object key order from untrusted input). No floating-point accumulation that
  depends on frame timing.

**Segment library contract** (each type in `SEGMENT_TYPES`, defaults in `SEGMENT_DEFAULTS`)
- A segment starts and ends on safe, flat, standable ground at a known height so any two segments can be joined.
- It consumes only its own knobs (`length`, `gap`, `height`, `enemies`, `enemyKind`, `crystals`, `hazards`, `speed`,
  `powerup`) and clamps them to what is physically fair: gaps ≤ `safeGapTiles()` for the active gravity, ledges ≤
  `safeClimbTiles()` (both in `sandbox/cosmic/rag/knowledge.ts`), wider only with a low-gravity zone, platform or
  up-draft inside the segment.
- Moving platforms dwell ≥ 0.6 s at endpoints; crumble delays exceed the time to jump off; flame-jet safe windows
  ≥ 1.2 s; icicles shake before falling; rising lava is slower than a steady climb and starts after a checkpoint.
- Checkpoints sit on ≥ 3 tiles of solid flat ground, never above/next to hazards or on moving/crumbling surfaces;
  one before each hard section and every ~40–60 tiles; the builder adds one before every boss arena.
- Enemies only from `WORLD_ENEMIES[world]`; patrol ranges fit on the floor they walk; flyers leave clearance.
- Secrets (`secret_climb`, `bonus_blocks`) are signposted and never required for the exit.
- Each segment records a `SegmentSpan` so validation failures map back to a blueprint index (`failingSegment`).

**Validation** (`validateLevel(level, { requireMandatory })`)
- Reachability is simulated with `stepBody()` from many standing nodes using a fan of walk/run/jump/hold inputs; a
  route counts only if no frame touches a hazard. Exit, every checkpoint, boss arena and every non-secret crystal
  must be reachable from spawn.
- Structural checks: world-mandatory mechanics present (`WORLD_MANDATORY`), minimum checkpoints
  (`MIN_CHECKPOINTS`), budgets (`BUDGET`: segments, width, enemies, crystals, movers, hazards), boss patterns from
  `BOSS_PATTERNS`, block contents valid, spawn not inside solids or hazards.
- Validation must be fast enough to run on the server per request (target < 300 ms for a full level) and is always run
  again on the client before play.

**Repair**
- Bounded and deterministic: soften the failing segment (narrow the gap, lower the ledge, remove an enemy/hazard,
  swap for `flat`/`rest`), re-build and re-validate, at most a few attempts. Never "fix" a level by weakening a
  validator check.

## Implementation procedure
1. Read `blueprint.ts` (types, schema, world tables), `build.ts` (segment builders), `validate.ts` and `levels.ts`.
2. To add a segment: add the id to `SEGMENT_TYPES`, defaults to `SEGMENT_DEFAULTS`, allow it in `WORLD_SEGMENTS`
   for the right worlds, implement its builder in `build.ts` honouring the contract above, and describe it in a
   knowledge entry (`sandbox/cosmic/rag/knowledge.ts`) so the AI knows when to use it.
3. Write tests first: the segment alone between two `flat`s validates at min and max knobs; it never emits
   entities outside its span; the same seed gives the same output.
4. Re-run every handcrafted blueprint and the academy through build + validate.
5. Run a seed sweep: for each world, ≥ 50 seeds × difficulties 1–10 of randomly composed (seeded) blueprints →
   coerce → build → validate → repair. Report pass rate, repair rate, worst validation time. Any non-repairable
   failure is a bug in a segment, not in the sweep.
6. Look at a few generated levels in the browser (debug overlay showing segment spans and validator nodes).

## Acceptance tests
- [ ] `npx vitest run tests/cosmic` passes (builder determinism, every segment at min/max knobs, handcrafted levels,
      academy, seed sweep, repair).
- [ ] Every `HANDCRAFTED` level and `buildAcademy()` validate with `requireMandatory: true`.
- [ ] Seed sweep: 100 % of generated levels either validate or are repaired to valid; 0 unreachable exits shipped.
- [ ] Building the same blueprint twice gives identical tile arrays and entity lists (deep equality).
- [ ] `grep -nE "Math.random|Date\\.now|new Date" sandbox/cosmic/build.ts sandbox/cosmic/validate.ts` prints nothing.
- [ ] Validation of the longest handcrafted level takes < 300 ms in the test run (measure, don't guess).
- [ ] Browser: each world plays start → exit with no blind jumps, no softlocks, and checkpoints restore correctly.
- [ ] `npm run typecheck`, `npm run lint` clean.
