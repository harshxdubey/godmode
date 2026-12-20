@AGENTS.md

# GODMODE — The AI Universe Sandbox

Persistent instructions for Claude Code in this repository. Read this first in every session.

## Source of truth
- Spec: `GODMODE_Complete_Build_Blueprint.pdf` (v1.0, 15 Dec 2026). Kept outside the repo
  (`~/Downloads/`) — do not commit private course material.
- Plan: `IMPLEMENTATION_PLAN.md`. Status and evidence: `PROGRESS.md`.

## Workflow rules (agreed with the owner)
1. Work one phase at a time (phases 1–7 in the plan). Stop at each checkpoint and wait for explicit approval.
2. Before starting a phase: read `PROGRESS.md`, confirm the previous phase still works (`npm test`, `npm run typecheck`, `npm run lint`).
3. Preserve working features. Prefer the smallest targeted fix over rewrites.
4. Never fabricate test results, screenshots or user feedback. Record only real, observed evidence in `PROGRESS.md`.
5. Never expose secrets: keys live only in `.env.local` (git-ignored) and in Vercel env vars. Never use `NEXT_PUBLIC_` for secrets. Never log secrets or personal data.
6. Do not spend money without the owner's explicit approval. **Auto-deploy (owner's standing instruction, 16 Dec 2026):**
   every finished version that passes tests, typecheck, lint and build is committed and deployed to production
   (https://godmode-livid.vercel.app) automatically, then verified live; report it in the ChatGPT brief. Never deploy
   failing or half-finished work; roll back if the live check fails. Paid features/billing still need explicit approval.
7. Explain manual steps in plain, beginner-friendly language. The owner is a beginner.
8. Offline/practice play must always be visibly labelled and never counted as live AI.
9. **ChatGPT brief — every time.** Whenever changes have been made (code, deploy, docs), the reply must START with a heading
   "ChatGPT brief" followed by a short, copy-paste-ready brief for the owner to give ChatGPT (the planner): phase/status,
   what changed, actual test results, what's live vs local, limitations, next step. Keep it short. Also save it in `docs/`.

## Architecture principles
- **Two modes, one game (16 Dec 2026).** Guardian vs CHAOS was removed (Git tag `guardian-archive`). Free Destruction
  (`/sandbox`) and Conquest (`/conquest`) both render `SandboxApp` (`mode` prop). Conquest rules live only in
  `sandbox/conquest.ts` (pure reducer: energy, lives, win/lose, score, stars); power data and energy costs only in
  `sandbox/registry.ts`. Every action goes through `validateAction()` → `tryRun()` → `runAction()`.
- **Deterministic rules own the truth.** AI (later) may only *propose* validated action/defence ids; code computes damage,
  energy, lives and score. Planetary defences must be visible in 3D and change gameplay numbers — never text-only.
- Next.js 16 with `cacheComponents`: never call `Math.random()`, `Date.now()` or `crypto.randomUUID()` during render in client components. Generate seeds/IDs inside event handlers or effects.
- `localStorage` access only inside effects / handlers (`lib/conquestProgress.ts`).
- **Sandbox damage (Phase 3C):** permanent damage lives ONLY in the canonical grid `sandbox/planetDamage.ts`
  (owned by `SandboxApp`, survives quality changes, cleared only by reset). Effects stamp it through
  `DamageField` (`addCrater/addTrench/addErosion/addFractures/addFreeze`). Live uniform lists are temporary heat
  only. Never allocate a texture/mesh per attack; never read GPU data back per frame.
- **Planetary defences (Milestone 2):** all rules in `sandbox/defences.ts` (pure). Abilities are used ONLY through
  `legalDefenceChoices()` → `applyDefenceChoice()`; an AI may propose an id, never numbers. Defences can never heal,
  exceed the shield max or regeneration budget, or block the core meltdown. Today a scripted director picks (HUD says
  "Scripted"). Visuals in `components/scene/defence/`; balance harness `sandbox/balance.ts` + `tests/defences.test.ts`.
- **Doomsday Protocol (story mode, `/doomsday`):** mission rules only in `sandbox/doomsday/incursion.ts` (pure);
  chapters/lore in `sandbox/doomsday/chapters.ts`; two independent worlds (own damage grid + effects engine each) in
  `components/doomsday/`. Story events only via `legalStoryEvents()` → `applyStoryEvent()` (AI in D4 may pick an id,
  never numbers). Progress in `lib/doomsdayProgress.ts`, separate from Conquest. **Owner (18 Dec 2026): do not deploy
  Doomsday publicly without explicit approval** — this overrides auto-deploy for this expansion.
- **Doomsday: Reclaim (`/reclaim`, third-person campaign):** pure deterministic mission sim in
  `sandbox/reclaim/mission.ts` (1/60 s substeps), analytic terrain `sandbox/reclaim/terrain.ts` shared by physics and
  rendering, territories/progress rules in `sandbox/reclaim/territories.ts`, commander in `sandbox/reclaim/commander.ts`
  (`legalCommanderChoices()` → `applyCommanderChoice()`; scripted fallback labelled SCRIPTED). Rendering in
  `components/reclaim/` (cast art direction in `components/reclaim/characters.ts`: palettes, rim shader, bone-attached
  gear; three.js strips dots from bone names, so use `ShoulderL`, not `Shoulder.L`). React Compiler lint: mutate three.js objects only through JSX refs (`xRef.current`) inside
  `useFrame`, never memo values or props. CC0 assets only, logged in `ASSET_LICENSES.md`. R1–R3 and the character redesign deployed on owner approval (19 Dec 2026); **each later Reclaim
  phase still needs explicit deploy approval.**
- **Cosmic Run (`/cosmic-run`, Phaser 4 2D platformer):** pure deterministic sim in `sandbox/cosmic/` (60 Hz):
  `physics.ts` (shared by game AND validator), `blueprint.ts` (26 segment types, zod schema), `build.ts` (blueprint →
  LevelData), `validate.ts` (simulated-jump reachability), `game.ts` (rules, bosses, tutorial), `architect.ts`
  (adaptive knobs, prompt, repair loop, offline fallback), `rag/` (local BM25 knowledge). Gemini only via
  `lib/ai/gemini.ts` (server-only) and `app/api/cosmic-run/{architect,forge}`; the model returns a blueprint id-list,
  never code/URLs/assets; AI requests happen only between levels. Rendering in `components/cosmic/` (CosmicScene draws
  the sim; React overlays in `CosmicRunApp.tsx`); art is code-painted (`art/chars`, `art/env`). Progress in
  `lib/cosmicProgress.ts`. Labels "AI Designed" / "Offline Adventure" must stay truthful. **Not deployed — needs
  owner approval** (the Cosmic Run brief overrides auto-deploy).
- **Phase 4 AI provider:** Gemini (`@google/genai`, free tier). Env: `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`.
  Never ask for the key in chat; no paid tools/billing without the owner's permission.

## Layout
```
app/                 routes: / (home), /sandbox, /conquest, /doomsday, /reclaim (Doomsday: Reclaim), /cosmic-run
components/home/     home screen
components/doomsday/ Doomsday Protocol app, 3D stage (two worlds), rift visuals
sandbox/doomsday/    Doomsday mission rules, chapters, balance harness
components/reclaim/  Reclaim map, Landing Zone scene, actors, FX, app/HUD
components/cosmic/   Cosmic Run Phaser scene, UI overlays, pixel art
sandbox/cosmic/      Cosmic Run physics, builder, validator, game rules, AI architect, RAG
lib/ai/              server-only Gemini client
sandbox/reclaim/     Reclaim mission sim, terrain, territories, commander
public/assets/reclaim/ CC0 models/HDRI/textures (see ASSET_LICENSES.md)
.claude/skills/      Anthropic + project game-* skills
components/sandbox/  SandboxApp (both modes), HUD, toolbar, Conquest panels, debug panel
components/scene/    R3F planet, shaders, damage field, effects engine
sandbox/             registry, actions, reducer, planetDamage, conquest rules
engine/rng.ts        seeded RNG (the rest of the old Guardian engine is archived in Git)
lib/                 browser helpers (graphics, audio, conquest progress)
tests/               vitest suites
```

## Commands
```
npm run dev        # local dev server (http://localhost:3000)
npm run lint
npm run typecheck
npm test           # vitest, deterministic
npm run build
```
