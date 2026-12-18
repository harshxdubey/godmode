# GODMODE — Implementation Plan

> **Product direction change (16 Dec 2026, owner).** Guardian vs CHAOS is removed (archived in Git:
> tag `guardian-archive` = `pre-conquest`). GODMODE is now ONE destruction game with two modes:
> **Free Destruction** (`/sandbox`, unlimited) and **Conquest** (`/conquest`, 3-level campaign). The old Phase 4
> (adaptive CHAOS opponent) is cancelled. Sections below the line marked *History* describe the earlier plan.

## Doomsday: Reclaim — third-person campaign (18 Dec 2026, branch `reclaim-r1-r3`)

Planet Aether Prime, six territories. Inspired by (never copied from) XCOM 2, Halo, Returnal, Titanfall 2, Destiny 2,
Dead Space. Only CC0 assets (`ASSET_LICENSES.md`). No public deploy without owner approval.
- **R1 · Foundation** — skills, assets, licences, campaign map, territory states, persistence. ✅ local
- **R2 · Landing Zone** — terrain, outpost, player controller, combat, enemies, Warden, checkpoints. ✅ local
- **R3 · Loop + polish** — descent/extract cinematics, results, XP/equipment, liberation reveal, mobile controls. ✅ local,
  **awaiting owner review** (stop point).
- **R4 · Remaining territories** — Fallen City, Energy Nexus, Forbidden Forest, Imperial Shipyard, Emperor's Citadel,
  one at a time, each reviewed. Only after R1–R3 approval.
- **R5 · Live Alien Commander** — Gemini picks only from `legalCommanderChoices()`; server route; RAG over local
  lore/rules; scripted fallback stays and stays labelled.
- **R6 · QA, performance on real phones, deploy** — only with owner approval.

## Doomsday Protocol — story mode expansion (18 Dec 2026)

Original story inspired by cosmic-scale incursion comics; no third-party characters, art, logos or music.
- **D1 · Chapter I "The Final Incursion"** — home entry, real-time cinematic, two independent worlds, rift, countdown,
  gravity/pulse/stabilizer + six powers on fragments, win/alt/lose endings, collision sequence, mobile. ✅ built locally,
  awaiting owner review (not deployed).
- **D2 · Chapter II "The Galactic Siege"** — alien world, mothership, instanced fleets, shield generators, reinforcements.
  After D1 approval.
- **D3 · Chapter III "The Last Reality"** — fragmented world, the Architect (holographic interface), branching endings.
- **D4 · AI story intelligence** — Gemini story director choosing only from the legal event lists, RAG over a local
  lore/rules knowledge base, developer debug panel. Note from the owner's brief: if the mandatory hackathon AI is
  still incomplete, it comes before D2/D3.

## Current plan — Conquest

Order agreed with the owner (stop after D for review):
- **A. Remove Guardian safely** ✅ — routes, menus, threat cards, defensive-power UI, practice CHAOS, Guardian engine
  and its 26 engine tests removed. Kept: `engine/rng.ts` (used by the sandbox). Guardian isolation tests replaced by
  Conquest isolation tests.
- **B. Home screen** ✅ — Conquest and Free Destruction over the live planet.
- **C. Level 1** ✅ — energy, lives, scoring, stars, win/lose, local records, on the unchanged sandbox engine.
- **D. Playtest Level 1** ✅ (scripted playtests through the real validated path, see PROGRESS) — **awaiting owner playtest.**
- **E. Architecture for L2/L3** — next, only after approval.

### Conquest rules (code: `sandbox/conquest.ts`, the single source of campaign numbers)
- Same planet, powers, damage rules and permanent damage grid as Free Destruction. Conquest only adds a layer.
- 3 campaign lives. Each attempt gets the level's energy budget (L1: ⚡360).
- Energy cost per power at intensity 2 (scaled by intensity 0.6 / 1 / 1.5, like damage), from `sandbox/registry.ts`:
  asteroid 20 · meteor shower 30 · black hole 40 · freeze 8 · core meltdown 50 · laser 4 per second of fire.
- **Win:** planet destroyed (integrity 0) → score = 1000×level + 5×energy left + speed bonus + 250×stars.
  Stars by energy left: ≥30 % = 3, ≥12 % = 2, otherwise 1.
- **Lose:** planet alive, nothing in flight or burning, and not even the cheapest attack affordable (checked twice a
  second, must hold 1.5 s). A two-tap "give up" also exists. A failed attempt costs a life; retry restores the planet
  and its energy. 0 lives → campaign over (stars and records kept).
- Records (unlocked level, best score, best stars) in browser storage — personal, not a verified leaderboard.
- Level 1 balance intent: plain asteroid spam cannot win (18 asteroids → 72 %); sensible mixes win with 1–2 stars;
  ice + heat combos (thermal shock, steam blast) are the route to 3 stars.

### Levels 2–3 (designed, not built)
| Level | Planet | How it must be attacked differently |
|---|---|---|
| 2 · The Last Defence | Mars-like | Visible shield panels block impacts on covered regions; weak points exposed; adaptive resistance raises the cost of a power the player repeats |
| 3 · The Immortal World | Alien | Regenerating shields, orbiting defence satellites (destroy them first), meteor deflection countermeasure |

### Planetary defences (replace CHAOS)
- Bounded registry of legal defences (ids already listed per level in `CONQUEST_LEVELS[].defences`). Each defence:
  visible 3D effect + a rule effect on gameplay numbers, readable telegraph before it activates, a counter.
- Fairness limits enforced in code: never invincible, never erase structural damage, capped shields, never changes rules.
- First implementation: clearly labelled deterministic test defences. Later, Gemini may *choose* among legal defences
  (inputs: recent attacks, damage, shields, past responses, available abilities, player strategy, level). Not faked.
- AI Power Forge (Gemini + RAG): retained for later; starts only after the campaign is approved.

---

## History (plan before the direction change)

Derived from `GODMODE_Complete_Build_Blueprint.pdf` v1.0. Phases follow the blueprint (pp. 10–11).
Each phase ends at a checkpoint; work stops there until the owner approves.

## Architecture (data flow, blueprint p. 6)

```
PLAYER / UI  ── text or tap, state + runId/turnId
     │
SERVER API + RETRIEVAL (Phase 4)  ── validate request, pick top 3–5 knowledge entries
     │
LLM: Interpreter / CHAOS (Phase 4)  ── proposes action JSON or threat JSON
     │
SCHEMA + RULE VALIDATOR  ── zod + registry rules; rejects unknown IDs, unaffordable, stale
     │
GAME ENGINE (engine/)  ── health, energy, lives, points, next turn (deterministic)
     │
3D SCENE + HUD  ── renders the engine's TurnResult; never computes gameplay
```

Until a school-approved AI provider is configured, a **seeded practice opponent** plays CHAOS and is labelled
"Practice opponent — offline, not AI" everywhere.

## Technology (pinned)
| Area | Choice |
|---|---|
| Framework | Next.js 16.5.1 (App Router), React 19.3.1, TypeScript 5.9.3 |
| Styling | Tailwind CSS 4.3.3 |
| Tests | Vitest 5.1.2 |
| 3D (Phase 2) | three, @react-three/fiber, @react-three/drei |
| Validation (Phase 4) | zod |
| State | React `useReducer` over the pure engine (Zustand only if needed later) |
| Hosting (Phase 5) | Vercel — only with owner approval |

## Game rules implemented in the engine (blueprint pp. 3–4)
- 3 lives per run; health 100 and energy 100 at each level start or retry.
- Levels: L1 First Contact 3 turns (meteor, solar; one threat) · L2 Cosmic Warfare 4 turns (adds gravity, freeze) · L3 Last Universe 5 turns (all four; selected dual-threat turns, combined base capped at 65).
- Base damage ranges L1 18–28, L2 24–38, L3 28–42; severity low/medium/high = min/mid/max.
- Player picks 1–2 distinct powers (or Pass alone). Costs charged before resolution. Per threat, strongest matching reduction applies (no stacking); residual rounded with `Math.round`, summed, clamped 0–100.
- If alive: repair +25 HP (capped 100), then +10 energy (capped 100).
- Invalid/unaffordable commands don't advance the turn or spend energy.
- Health 0 → lose a life, retry level from turn 1 at full health/energy, discard incomplete level points. No lives → game over.
- Level cleared → award `100 × turns + 5 × health + 2 × energy` once. Clearing L3 = victory.
- Restart clears the run but keeps the high score (localStorage; practice and live scores separate).

**Design decision (spec ambiguity):** when a dual threat's base damage exceeds 65, the *second* threat's base is
reduced so the combined base equals exactly 65. Deterministic and documented in `engine/damage.ts`.

## Phases

### Phase 1 · Foundation  ← current
- Inspect environment; scaffold pinned Next.js TS app; scripts: lint/typecheck/test/build; CLAUDE.md, this plan, PROGRESS.md, `.gitignore`, `.env.example`.
- Engine: typed registry, levels, lives, energy, deterministic damage, scoring, seeded practice opponent, pure reducer.
- UI: welcome + instructions, HUD, threat panel, power cards with cost + confirm, Pass, turn result, level complete, life lost, game over, victory, restart, high score. Placeholder (CSS) planet.
- Tests: damage, cost, lives, scoring, retry, restart, invalid commands, survival path per level.
- **Checkpoint:** play all three levels or lose; restart; tests pass; `npm run dev` works.

### Phase 2 · Basic 3D scene
R3F canvas, textured rotating Earth (licensed 2K maps from Solar System Scope, CC BY 4.0 — owner downloads), cloud shell, atmosphere rim, procedural stars, touch orbit/zoom, quality switch, WebGL fallback. Gameplay unchanged.
**Checkpoint:** real-time 3D; mobile touch works; no broken assets/WebGL crash.

### Phase 3 · Visual effects
Engine events → meteor trajectory/impact, shield bubble, deflection, solar flare, ice, repair glow, pulse ring, slow-time, heat tint; damage marks; pooled particles; optional licensed sound with mute.
**Checkpoint:** every power/threat has a matching visible effect; UI agrees with engine; no double resolution; mute works.

#### Phase 3C · Persistent planetary destruction (done, awaiting visual approval)
Canonical damage grid `sandbox/planetDamage.ts` (512×256: height, char, fracture, ice; crust removal derived from depth),
owned by `SandboxApp` so it survives quality changes; uploaded as one reused RGBA8 DataTexture; vertex displacement
(dense sandbox mesh) + slope-based relief shading; layered crust → mantle → molten interior; cloud holes and night-light
loss from the map; integrity-driven deterioration. Live crater/burn lists now hold only temporary heat and are compacted
once cool. Debug panel with `?debug=1`.

### Phase 4 · Runtime AI + RAG (mandatory)
**Provider decided by owner (16 Dec 2026): Google Gemini Developer API, free tier**, official `@google/genai` SDK,
structured JSON output; env `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, `GEMINI_MODEL` (preferred `gemini-3.5-flash-lite`,
subject to a real availability test). Owner sets the key in `.env.local` / Vercel himself — never pasted in chat.
Order: one minimal live request → AI Power Forge → adaptive CHAOS opponent + local RAG → AI challenges. No paid tools,
no billing, no per-frame calls, 429 handled gracefully. Server-side provider adapter, `/api/command` and `/api/opponent` routes, zod schemas + rule validation, 30–50 knowledge entries with keyword/tag retrieval (top 3–5), debug panel (retrieved IDs, sanitized JSON, latency, outcome), input limit 500 chars, timeout, one retry, rate limiting, stale-response guards, labelled offline practice fallback. Text command bar. Test 20 varied inputs, injection, retrieval on/off.
**Checkpoint:** live model returns valid actions; defence history changes CHAOS choices; retrieval trace visible.

### Phase 5 · Deploy core (needs owner approval)
lint/typecheck/test/build, GitHub repo, Vercel import, env vars in Vercel, README, ASSET_CREDITS.md. Verify on a real phone.

### Phase 6 · User testing and refinement
Real consented sessions only; fix highest-impact issues; before/after evidence. No fabricated testers.

### Phase 7 · Stretch
Cosmic Sandbox and Genesis modes, isolated state and scores. Guardian mode must stay unchanged.

## Owner inputs needed (blocking only when that phase starts)
- Phase 2: texture files (I'll give exact download steps).
- Phase 4: school-approved AI provider, model name and API key (entered by you into `.env.local`, never pasted in chat).
- Phase 5: GitHub + Vercel accounts and approval to deploy.
