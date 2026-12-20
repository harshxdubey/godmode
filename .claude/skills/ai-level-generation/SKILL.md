---
name: ai-level-generation
description: Gemini "Level Architect" and "World Forge" for Cosmic Run — prompts, local RAG context, JSON blueprint schema, server-side API routes, repair/regeneration, adaptive difficulty and the labelled offline fallback. Use this whenever you work on `app/api/cosmic-run/*`, `lib/ai/*`, `sandbox/cosmic/blueprint.ts`, `sandbox/cosmic/rag/*`, AI-chosen boss patterns, adaptive difficulty, or anything where an AI influences a Cosmic Run level — even if the request only mentions "make the AI levels better" or "the AI returned garbage".
---

# ai-level-generation (Cosmic Run)

Core rule (same as Conquest defences, Doomsday events and Reclaim's commander): **the AI proposes, deterministic code
disposes.** Gemini may only return a JSON *blueprint* that picks segment types from a fixed library and sets bounded
integer knobs. It never writes code, never supplies URLs, asset names or file paths, and never sets physics, damage or
lives. Every blueprint is parsed, coerced, built and validated before anyone can play it.

## Standards

**Pipeline (server-side only)**
1. Client sends context to `app/api/cosmic-run/<route>` (world, difficulty 1–10, recent player stats, optional free
   text for World Forge). Validate the request body with zod; cap string lengths.
2. Server builds the prompt: system rules + JSON schema description + retrieved knowledge
   (`retrieve(buildArchitectQuery({ world, difficulty, notes }), { world, k })` from `sandbox/cosmic/rag/retrieve.ts`)
   + the allowed segment list for that world (`WORLD_SEGMENTS`, `WORLD_MANDATORY`, `WORLD_ENEMIES`,
   `BOSS_PATTERNS` from `sandbox/cosmic/blueprint.ts`). Ask for JSON only (`responseMimeType: "application/json"`).
3. Call Gemini through the provider in `lib/ai/*` (`@google/genai`, model from `GEMINI_MODEL`, key from
   `GEMINI_API_KEY`). Timeout ≈ 8 s, at most one retry. Never log the key, the full prompt with personal data, or
   player identifiers.
4. `coerceBlueprint(raw, world, seed)` clamps/strips unknown fields, then `parseBlueprint()` (zod
   `BlueprintSchema`) must succeed.
5. `buildLevel(blueprint)` → `validateLevel(level, { requireMandatory: true })`.
6. If validation fails, use `report.failingSegment` for a **bounded repair** (replace/soften that segment, max 3
   attempts), then one regeneration with the validator errors fed back, then the handcrafted fallback.
7. Respond with `{ source: "gemini" | "repaired" | "offline", blueprint, report summary, retrieved ids }`.

**Fallback and honesty**
- Missing key, network error, timeout, invalid JSON or failed validation → handcrafted level from
  `HANDCRAFTED` (`sandbox/cosmic/levels.ts`) labelled **"Offline Adventure"** in the UI. Offline play is never
  counted or described as live AI (CLAUDE.md rule 8).
- The HUD/evidence panel shows the true source, the retrieved knowledge ids, the designer note and validation stats.

**Adaptive difficulty**
- Inputs: deaths per segment, time, hits, crystals missed (from saved progress). Output: a difficulty 1–10 and short
  notes for the query. Change by at most ±1 per level and stay inside world limits (`diff.*` knowledge entries).
- The AI can only move knobs the schema allows (gap, enemies, hazards, speed, segment choice). Physics constants are
  never AI-tunable.

**Boss patterns**
- Void Titan phases are arrays of ids from `BOSS_PATTERNS` (`slam`, `shockwave`, `orbs`, `sweep`, `meteors`,
  `summon`), 1–4 per phase, plus `aggression` 1–3. Code owns timing, damage and telegraphs; unknown ids are dropped and
  `DEFAULT_BOSS` fills the gap.

**Security**
- Keys only in `.env.local` / Vercel env, never `NEXT_PUBLIC_`. Routes run on the server (`runtime` default Node).
- Treat model output as untrusted data: no `eval`, no dynamic import, no rendering of AI text as HTML. Names/notes are
  length-capped plain text.
- Rate-limit per client (simple in-memory token bucket) and refuse oversized bodies.

## Implementation procedure
1. Read `sandbox/cosmic/blueprint.ts`, `build.ts`, `validate.ts`, `levels.ts` and `sandbox/cosmic/rag/*`; check the
   existing provider pattern in `lib/ai/*` (create it there if missing — one small module that wraps `@google/genai`
   and returns `{ ok, text } | { ok: false, reason }`).
2. Write the prompt builder as a **pure** function (`(context, hits) => string`) so it is unit-testable; include the
   retrieved entry ids in the prompt and response.
3. Implement the route handler: zod request → prompt → provider → coerce → parse → build → validate → repair →
   fallback. Every branch returns a labelled `source`.
4. Add tests with a **fake provider** (no network): valid JSON accepted; garbage text, wrong world, unknown segment,
   out-of-range knobs, missing mandatory mechanics and unreachable layouts are all rejected or repaired; timeout →
   offline fallback; boss with an unknown pattern id is repaired.
5. Run multiple deterministic seeds through `buildLevel` + `validateLevel` (see `procedural-generation`).
6. If `GEMINI_API_KEY` is configured locally, make a small number of genuine requests and record the real outcome
   (source, validation result, retrieved ids) in `PROGRESS.md`. If it is not configured, say so — never fabricate.
7. Wire the UI: loading state, the source badge ("Live AI" / "Repaired AI" / "Offline Adventure"), and saving AI worlds
   to local progress.

## Acceptance tests
- [ ] `npx vitest run tests/cosmic` passes, including the fake-provider route tests and `tests/cosmic-rag.test.ts`.
- [ ] Invalid AI responses (non-JSON, schema violations, code/URLs in strings, unreachable layout) never reach play.
- [ ] With `GEMINI_API_KEY` unset, the route returns `source: "offline"` within the timeout and the UI shows
      "Offline Adventure".
- [ ] Response objects never contain the API key or raw prompt; `grep -rn "NEXT_PUBLIC_GEMINI" .` prints nothing.
- [ ] Same blueprint + seed builds an identical level (hash of tiles + entities equal across two builds).
- [ ] Real Gemini call (only if configured): the response is parsed, validated and its source/badge are recorded
      truthfully in `PROGRESS.md`.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` are clean.
