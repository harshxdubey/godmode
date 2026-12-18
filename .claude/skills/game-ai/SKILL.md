---
name: game-ai
description: Gemini Alien Commander, adaptive enemies and local RAG for Reclaim. Use when adding or changing AI decisions, the legal-choice list, the validator, prompts, or lore documents.
---

# game-ai

## Standards (same pattern as Conquest defences and Doomsday story events)
- Code lists legal choices: `legalCommanderChoices(state)` → ids only (wave types, environmental events, boss abilities, side objectives).
- AI may only return one id (+ short in-fiction line). `applyCommanderChoice()` validates and applies; illegal/unknown ids are refused and the scripted fallback is used.
- Call Gemini at most at mission beats (wave start, checkpoint, boss phase) — never per shot or per frame; timeout 4 s; on failure fall back to the scripted commander.
- Local RAG: lore, enemy abilities and mission constraints in versioned markdown under `sandbox/reclaim/lore/`, retrieved by keyword/embedding and placed in the prompt.
- HUD shows "Scripted" or "Live AI" truthfully. Keys only server-side (`GEMINI_API_KEY`, never `NEXT_PUBLIC_`).
## Acceptance
- Tests: validator refuses unknown/illegal ids; fallback triggers on timeout; the AI can never change damage numbers.
