---
name: game-combat
description: Fictional energy combat — blaster, charged shots, shields, cosmic abilities, robotic enemy types, mini-boss patterns and damage numbers. Use when changing weapons, damage, enemies, AI behaviour states or balance.
---

# game-combat

## Standards
- All numbers live in one table (`sandbox/reclaim/combat.ts`); the renderer only reads state.
- Player: health 100, shield 60 (regen after 3 s without damage), energy 100 for abilities. Blaster: hitscan-like fast bolt, heat instead of ammo.
- Abilities: Nova Pulse (radial knockback + damage), Phase Dodge. Each has energy cost + cooldown.
- Enemy types: Drone (flying, strafes, weak), Trooper/Guardian (heavy, slow, melee + shield), Warden mech mini-boss (phases at 66% and 33%: volley → ground slam → summon drones).
- Enemies use a small state machine: idle → alert → chase/strafe → attack (wind-up telegraph ≥ 0.4 s) → recover. Telegraphs must be visible.
- Fictional robots only, no gore; destroyed robots spark and collapse.
## Acceptance
- Tests: damage hits shield before health, shield regen delay, ability costs/cooldowns, boss phase transitions, enemy can't attack during recover, a scripted "competent player" bot clears the Landing Zone and an idle bot dies.
