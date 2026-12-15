# GODMODE — The AI Universe Sandbox

A browser planet-defence game for the Mesa AI Gaming Hackathon. Protect your planet from CHAOS across three levels
using powers (and, from Phase 4, natural-language commands interpreted by AI).

> Current status: **Phase 1** — playable game loop with a labelled **practice opponent (not AI)** and a placeholder
> planet. See `PROGRESS.md` for verified status and `IMPLEMENTATION_PLAN.md` for the roadmap.

## Run it locally
```bash
npm install
npm run dev        # open http://localhost:3000
```

## Checks
```bash
npm test           # engine unit tests
npm run typecheck
npm run lint
npm run build
```

## Project layout
- `engine/` — deterministic rules (registry, damage, scoring, opponent, reducer). Single source of truth for numbers.
- `components/` — game UI. Visuals only display engine results.
- `lib/` — browser helpers (high-score storage).
- `tests/` — Vitest suites.

## Secrets
Copy `.env.example` to `.env.local` and fill it in locally (Phase 4). `.env.local` is git-ignored. Never use `NEXT_PUBLIC_` for keys.
