---
name: game-animations
description: Character animation blending, state machines and camera transitions (orbit → descent → third-person). Use when wiring GLTF animation clips, AnimationMixer, crossfades, or cinematic camera moves.
---

# game-animations

## Standards
- Load with drei `useGLTF`; clone skinned models with `SkeletonUtils.clone` per instance; one `AnimationMixer` per character.
- Map clip names once (e.g. Quaternius `CharacterArmature|Run_Gun`) into logical states: idle, run, shoot, jump, land, hit, death.
- Crossfade 0.15–0.25 s between locomotion states; one-shots (hit, jump) use `LoopOnce` + `clampWhenFinished` and return to locomotion.
- Character yaw is smoothed (critically damped) toward the move/aim direction; never snap.
- Camera: spring arm over the right shoulder (offset ~0.6 right, 1.6 up, 4.2 back), collides with terrain, damped follow; aim mode pulls in.
- Cinematics are keyframed in code with easing, skippable, and never block input longer than they last.
## Acceptance
- No T-pose frames on load; no visible pop between states in a slowed recording; camera never goes under the terrain.
