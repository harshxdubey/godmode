---
name: game-audio
description: Immersive environmental sound and cinematic effects for Reclaim using procedural Web Audio. Use when adding sounds, ambience, music stingers or mixing levels.
---

# game-audio

## Standards
- Synthesised with Web Audio (`lib/reclaimAudio.ts`) — no recordings unless a CC0 file is added and recorded in `ASSET_LICENSES.md`.
- Created lazily on first user gesture; one master gain + separate ambience/sfx buses; respects the global mute and pause.
- Ambience: filtered wind noise + low drone; combat adds a pulsing tension layer; liberation plays a rising chord.
- SFX: blaster (short FM zap), hit spark, shield hit, enemy shot, explosion (noise burst + low thump), dodge whoosh, ability boom, capture hum.
- Limit polyphony (max ~12 simultaneous voices); throttle repeated identical sounds to ≥ 40 ms.
## Acceptance
- No audio before the first click; no console errors when AudioContext is unavailable; mute persists.
