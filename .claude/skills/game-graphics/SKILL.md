---
name: game-graphics
description: Cinematic graphics for GODMODE Reclaim and other 3D modes — lighting, PBR materials, fog, HDRI sky, emissive energy, bloom and colour grading in React Three Fiber. Use when building or changing how a scene looks, adding shaders or materials, or judging visual quality from screenshots.
---

# game-graphics

## Standards
- Renderer: ACESFilmic tone mapping, sRGB output, `toneMappingExposure` 0.9–1.15. Bloom only via `components/scene/effects/Bloom.tsx` (threshold ≥ 0.8 so only emissives glow).
- Lighting rig per environment: one warm key `directionalLight` with shadows (map 1024 desktop / off on low), cool hemisphere fill, HDRI (`public/assets/reclaim/hdri`) for reflections only at low intensity (0.3–0.6), plus small emissive point lights at energy sources (max 4 dynamic lights).
- Ground: PBR (`map`, `normalMap`, `roughnessMap`), `RepeatWrapping`, anisotropy 4–8, colour textures set to `SRGBColorSpace`, data maps left linear.
- Atmosphere: `FogExp2` matched to the sky horizon colour; distant ridges as low-poly silhouettes inside the fog; a large planet/moon disc in the sky.
- Emissive energy: `MeshBasicMaterial`/`toneMapped=false` colours > 1.0 so bloom catches them; additive blending for beams and particles, never for solid surfaces.
- Palette (Apple × NASA): deep space black, rust desert, cyan resistance tech (#5ee7ff), crimson occupation (#ff3b4e), amber contested (#ffb547), liberation green (#4dffa0).
## Workflow
1. Block the composition from the gameplay camera first (foreground, midground, horizon).
2. Light it, then add fog, then materials, then particles, then bloom — check a screenshot after each.
3. Compare against `references/reclaim/REFERENCES.md` notes (inspiration only, never copy).
## Acceptance
- Screenshot at 1280×800 and 375×812 shows no flat-lit or untextured surfaces, a readable horizon, and the player silhouette clear against the background.
- No more than ~150 draw calls in gameplay (`gl.info.render.calls`).
