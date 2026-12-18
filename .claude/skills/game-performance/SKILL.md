---
name: game-performance
description: GPU optimisation, asset compression and mobile performance for 3D modes. Use when frame rate drops, adding many objects/particles, adding assets, or before any release.
---

# game-performance

## Standards
- Budgets (gameplay): ≤ 150 draw calls, ≤ 400k triangles, ≤ 25 MB downloaded for a territory, 60 fps desktop / ≥ 30 fps mid-range phone.
- Instancing for repeated props (rocks, debris, particles); pooled projectiles/particles (no allocation per shot).
- Shadows: one directional light, 1024 map, tight frustum following the player; off on Low quality.
- DPR capped at 1.75 (High) / 1.25 (Low); Bloom on High only. Reuse the existing graphics quality setting (`lib/graphics.ts`).
- Assets: GLB from CC0 packs; check size with `ls -la`; compress with glTF Transform (`npx @gltf-transform/cli optimize in.glb out.glb --texture-compress webp`) only if a file exceeds 1 MB.
- No per-frame React state updates — keep simulation in refs and update HUD at ≤ 10 Hz.
## Acceptance
- Measure fps with `renderer.info` + rAF timing in the browser pane (note the pane throttles when hidden) and record numbers in PROGRESS.md.
