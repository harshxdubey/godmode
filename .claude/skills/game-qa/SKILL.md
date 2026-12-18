---
name: game-qa
description: Automated testing, visual inspection and gameplay verification for GODMODE. Use before calling any phase done: run the test/lint/typecheck/build gates, drive the game in a browser, capture screenshots, and record honest evidence.
---

# game-qa

## Workflow
1. Gates: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` — all must pass.
2. Browser: start the dev server (`preview_start` name `godmode-dev`), or the Playwright MCP (`claude mcp add playwright -- npx @playwright/mcp@latest`) in a new session, or the `webapp-testing` skill (Python Playwright).
3. Drive real input (keyboard/mouse/taps) through each objective; use the dev-only `window.__reclaim` hook only for time-warp and state reads, never in production builds.
4. Capture screenshots at 1280×800 and 375×812 into `docs/reclaim-screens/`; read the console for errors.
5. Regression: Free Destruction, Conquest and The Final Incursion still load and respond.
6. Write only observed results into PROGRESS.md (fps, bugs, what was not verified).
## Acceptance
- Zero console errors; every listed objective reached by real input at least once; screenshots match what PROGRESS.md claims.
