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
- **Deterministic engine owns the truth.** `engine/` is pure TypeScript with no React, no randomness except the seeded RNG passed in state. AI (Phase 4) may only *propose* action IDs / threat IDs + severity; code validates and computes all health, damage, energy, lives and score.
- **One registry.** All power costs/reductions, threat IDs and level rules live in `engine/registry.ts`. UI, tests, AI prompts and RAG must read from it — never duplicate numbers.
- **Visuals never compute gameplay.** Effects render the `TurnResult` the engine produced.
- Next.js 16 with `cacheComponents`: never call `Math.random()`, `Date.now()` or `crypto.randomUUID()` during render in client components. Generate seeds/IDs inside event handlers or effects.
- `localStorage` access only inside effects / handlers (`lib/storage.ts`).
- **Sandbox damage (Phase 3C):** permanent damage lives ONLY in the canonical grid `sandbox/planetDamage.ts`
  (owned by `SandboxApp`, survives quality changes, cleared only by reset). Effects stamp it through
  `DamageField` (`addCrater/addTrench/addErosion/addFractures/addFreeze`). Live uniform lists are temporary heat
  only. Never allocate a texture/mesh per attack; never read GPU data back per frame.
- **Phase 4 AI provider:** Gemini (`@google/genai`, free tier). Env: `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`.
  Never ask for the key in chat; no paid tools/billing without the owner's permission.

## Layout
```
app/                 routes (welcome + game on "/"), API routes later (app/api/*)
components/game/     planet (placeholder now, R3F in Phase 2), HUD, threat panel, power cards
components/ui/       screens: welcome, results, overlays
engine/              types, registry, rng, damage, scoring, practice opponent, game reducer
ai/                  (Phase 4) provider adapter, prompts, zod schemas, retrieval
knowledge/           (Phase 4) sourced science + labelled fictional game-rule JSON
lib/                 browser helpers (storage)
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
