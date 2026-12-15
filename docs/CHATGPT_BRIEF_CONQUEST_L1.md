# ChatGPT brief — Product refactor + Conquest Level 1 (16 Dec 2026)

**Status:** Steps A–D done. Stopped for the owner's playtest. Local only, NOT deployed (owner approval required). Live site still runs the old Phase 3C version.

**Changed**
- Guardian vs CHAOS removed: route, menus, threat/defence UI, practice CHAOS, Guardian engine and its 26 tests. Archived in Git (tag `guardian-archive`). `engine/rng.ts` kept.
- Home screen now offers two modes: **Conquest** (`/conquest`) and **Free Destruction** (`/sandbox`). Both use the same 3D planet, powers, effects and permanent damage engine (`SandboxApp mode="conquest" | "free"`).
- Conquest rules in `sandbox/conquest.ts` (pure, deterministic):
  - 3 lives; ⚡360 per attempt.
  - Costs: asteroid 20, meteor shower 30, black hole 40, freeze 8, meltdown 50, laser 4/s. All scale with intensity.
  - Win = planet destroyed. Score and 1–3 stars come from energy left and speed.
  - Lose = out of affordable attacks while the planet is alive and nothing is in flight. A two-tap give-up also exists.
  - Retry restores the planet and its energy. 0 lives → campaign over.
  - Local records: best score, best stars, unlocked level.
- Level 1 "The First Collapse" (Earth, no defences) is playable. Levels 2–3 are shown as locked ("coming"), and their defence ids are listed in the config.

**Tests (real)**
- 69/69 tests: 14 new Conquest tests, plus the 2 Guardian isolation tests replaced by Conquest isolation tests.
- Typecheck, lint and build are clean.

**Scripted browser playtests**

| Strategy | Result |
|---|---|
| Asteroids only | Failed, Earth left at 28% |
| Mixed powers | Won, 1 star, ⚡30 left |
| Freeze + meteor combos | Won, 3 stars, ⚡138 left, 38 s |

- Give-up ×2 led to "Campaign over"; a new campaign restored 3 lives and kept the stars.
- Laser energy drain measured exactly.
- Free Destruction is unchanged.

**Limitations**
- No human or real-phone playtest yet.
- No AI in Conquest. Planetary defences and Levels 2–3 are not built.

**Next**
- The owner plays Level 1 and gives feedback on balance and fun.
- Then Step E: the defence registry with visible, deterministic test defences, and Level 2.
- Deploy only on approval.
