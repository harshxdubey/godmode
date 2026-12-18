---
name: game-level-design
description: Environments, obstacles, missions, checkpoints and campaign progression for Reclaim territories. Use when laying out a territory, writing objectives, placing enemies/cover, or changing unlock rules on the planet map.
---

# game-level-design

## Standards
- One territory = data file (`sandbox/reclaim/territories.ts`): spawn, objectives in order, waves, cover, barriers, checkpoints, capture zone.
- Flow per territory: landing → short safe traversal (teaches movement) → first fight → obstacle/puzzle (energy barrier powered by pylons) → checkpoint → escalating waves → mini-boss → capture beacon (stand in zone) → extraction cinematic.
- Sight lines: the next objective is always visible or marked by a single beacon light; no text arrows.
- Map states: occupied (red) → contested (amber, while playing/after partial) → liberated (green). Liberating unlocks neighbours listed in `links`.
- Progress persisted in `localStorage` key `godmode:reclaim-progress` (effects/handlers only), separate from other modes.
## Acceptance
- Tests: unlock graph, liberation persists, checkpoint restores state, every objective is completable by the test bot.
