---
name: game-physics
description: Character movement, gravity, jumping, dodging and collisions for third-person play. Use when touching the player controller, terrain height, colliders, projectiles hitting things, or enemy movement.
---

# game-physics

## Standards
- Deterministic, fixed-step simulation (60 Hz substeps, dt clamped to 1/20) in pure TypeScript under `sandbox/reclaim/` — no rendering imports, unit-testable.
- Terrain is an analytic height function `heightAt(x,z)` shared by renderer and physics, so they can never disagree.
- Colliders: player capsule as a circle (radius) + height; obstacles as circles or axis-aligned boxes; push-out resolution, then slide along walls.
- Gravity 24 m/s², jump velocity 9 m/s, coyote time 0.1 s, jump buffer 0.12 s, dodge = 0.35 s burst with 0.25 s invulnerability, 0.8 s cooldown.
- Projectiles are swept segments tested against circles/spheres each step (no tunnelling).
- Rapier was evaluated: a full rigid-body engine (+wasm download) is not needed for kinematic characters on a heightfield; revisit if ragdolls or stacked physics props are needed.
## Acceptance
- Tests: falling lands on terrain, cannot walk through obstacles, jump height ≈ v²/2g, dodge i-frames block damage, projectile at max speed hits a thin target.
