# GODMODE — The AI Universe Sandbox

A browser game collection built for the Mesa School of Business AI Gaming Hackathon.

**Play it live:** https://godmode-livid.vercel.app

| Mode | Route | What it is |
|---|---|---|
| **Cosmic Run** | `/cosmic-run` | 16-bit side-scrolling platformer. Gemini designs every level, and a checker simulates the jumps to prove each level is fair. Includes an AI World Forge (describe a level, then play it). |
| Doomsday Protocol | `/doomsday` | Story mode: defend two worlds from an incursion. |
| Doomsday: Reclaim | `/reclaim` | Third-person campaign across alien territories. |
| Conquest | `/conquest` | Three-level planet-destruction challenge with energy, lives and stars. |
| Free Destruction | `/sandbox` | Real-time 3D planet sandbox with persistent damage. |

## Cosmic Run: how the AI is used
- Between levels (never during play), the server sends Gemini the world rules, the most relevant entries from a
  local knowledge base (RAG, BM25, no paid embeddings) and difficulty settings adapted from the player's last runs.
- Gemini returns a **JSON blueprint** made of 26 pre-tested level pieces. It never returns code, URLs or file paths.
- A deterministic builder makes the level. A validator then **simulates jumps with the game's own physics** to
  prove that the exit, the checkpoints, the boss arenas and every required crystal can be reached.
- Bad designs are repaired (bounded) or regenerated once. If that still fails, a handcrafted level is used.
- The HUD always says **AI Designed** or **Offline Adventure**, and an evidence panel shows the model, the timing,
  the retrieved knowledge, the validation checks and the raw response.

Code: `sandbox/cosmic/` holds the rules, physics, builder, validator and AI pipeline. `app/api/cosmic-run/` holds the
server routes, `components/cosmic/` the Phaser rendering and UI, and `lib/ai/gemini.ts` the server-only Gemini client.

## Run it locally
```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY for live AI levels
npm run dev                  # open http://localhost:3000
```
Without a key, Cosmic Run still works with its handcrafted "Offline Adventure" levels.

## Checks
```bash
npm test           # Vitest suites (deterministic)
npm run typecheck
npm run lint
npm run build
```

## Docs
- `PROGRESS.md`: verified status and test evidence for every phase.
- `ASSET_LICENSES.md`: every third-party asset and its licence (CC0 / OFL). All characters and music are original.
- `docs/cosmic-run/`: screenshots and real AI responses.

## Secrets
API keys live only in `.env.local` (git-ignored) and in Vercel environment variables. Never use `NEXT_PUBLIC_` for keys.
