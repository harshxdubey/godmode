# ChatGPT brief — Doomsday: Reclaim R1–R3 (18 Dec 2026)

**Phase/status:** R1–R3 built locally and committed on branch `reclaim-r1-r3` (checkpoint tag `pre-reclaim`).
**Not deployed.** Stopped for owner review before any other territory or public deploy.

**What changed**
- New mode `/reclaim` with a home-screen tile. A third-person sci-fi campaign on planet Aether Prime with 6
  territories. The map colours are red (occupied), amber (contested) and green (liberated).
- **Landing Zone is fully playable.** The mission runs:
  1. Descent cinematic
  2. Clear the outpost
  3. Conduit puzzle (lowers the barrier)
  4. Gate (checkpoint)
  5. Commander wave
  6. Warden mini-boss (3 phases)
  7. Capture the beacon
  8. Extraction
  9. Results: XP, stars and an equipment unlock
  10. Return to orbit, where the territory turns green on the map
- **Controls:** run, jump, dodge, aim, blaster with heat, Nova, shield and lives. Desktop and touch are both supported.
- **Alien Commander:** it may only pick from a legal list, and code validates each pick. Today the picks are
  scripted and labelled SCRIPTED. There are no Gemini calls yet.
- **Assets** (all logged in `ASSET_LICENSES.md`):
  - 46 Quaternius CC0 models
  - a Poly Haven CC0 HDRI and 2 PBR texture sets
  - procedural audio
- **Skills:** 3 official Anthropic skills and 10 project `game-*` skills in `.claude/skills/`. Playwright MCP is registered.

**Actual test results**
- 154/154 tests pass, including 21 new Reclaim tests.
- Typecheck, lint and build are clean.
- **Browser bot:** a bot driven through real key events completed the full mission twice: 2:33 (2 stars), then
  1:50 (3 stars, 0 deaths).
- **Phone emulation (375×812):** the map fits, and the touch stick and buttons work.
- **Regression:** Free Destruction, Conquest and Doomsday still load.
- **Render cost:** about 11 ms per frame at 2240×1400 on a desktop GPU, with 89 draw calls.

**Live vs local:** everything is local only. The live site is unchanged.

**Limitations**
- **Not built yet:**
  - Gemini commander and RAG (planned R5)
  - the 5 other territories (map only)
- **Not checked by a person:**
  - Balance was tuned using bots only.
  - Audio has not been listened to.
  - Real phone fps has not been measured.
- **Not used:**
  - Kenney assets (need a manual download click)
  - Mixamo (needs an Adobe login)
  - Rapier, postprocessing and glTF Transform (not needed)

**Next step:** the owner plays `/reclaim` locally and approves it or lists changes. Then R4 (Fallen City) or R5
(live Gemini commander), plus deploy approval.

## Update — playtest fixes (18 Dec 2026)
- **Shooting on a laptop.** A mouse click now always fires, even when the game doesn't have mouse capture. F also fires.
- **Choppy, stop-start play fixed.** Measured on the owner's M4 MacBook Air:
  - Cause: every HUD update re-rendered the whole 3D scene.
  - Before: about 10 fps in dev, 15 fps in production.
  - After: 60 fps in both, including combat. A full mission averaged 59.7 fps.
- **Checks:** 154/154 tests pass; typecheck, lint and build are clean. Still local only, not deployed.

## Update — deployed (19 Dec 2026)
- On the owner's approval, Reclaim R1–R3 is merged into `main` (`942cb21`) and **live** at
  https://godmode-livid.vercel.app/reclaim.
- **Live check:**
  - All 5 routes return 200.
  - The full path works: home tile → map → descent → mission.
  - 60 fps in combat, with no console errors.
  - Dev/test hooks are off.
- **Next:** the owner playtests live. Later phases still need approval: R4 (other territories), R5 (Gemini commander).
