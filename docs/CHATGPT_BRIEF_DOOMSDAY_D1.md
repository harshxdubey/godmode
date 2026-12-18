# ChatGPT brief — Doomsday Protocol, Phase D1 (Chapter I) — 18 Dec 2026

**Status:** D1 is built and checked locally and committed. **Not deployed** (the owner approves public deploys). Stopped for review.

**What changed**
- New third mode at `/doomsday`, shown as the cinematic top tile on Home. Free Destruction and Conquest are unchanged (re-checked).
- **Original story:** two realities are merging. Veyra (blue ocean world) and Veyra-Ω (the same world from the other reality, with crimson fissures) are pulled together through a rift.
- **21-second skippable real-time cinematic:** darkness, Veyra revealed, the rift tears open, Veyra-Ω emerges, red lightning, the three transmissions, then a 03:00 countdown. Procedural sound throughout.
- **Gameplay:** the two worlds are fully independent (each has its own damage, effects, rotation and atmosphere), and all six powers work on either world. You act by tapping the scene: an energy pulse on the rift (repeated pulses get weaker), a stabilizer field on the rift, or a gravity well on a world. The rift throws off unstable fragments, which you shoot down with any power; ignored fragments strike their world.
- **Endings:** sealed = win. Sacrifice = alternative ending, triggered when one world is destroyed. Collision, time-out or running out of energy = loss, with a collision sequence that reuses the destruction engine. Score, stars and a best result are saved separately from Conquest.
- **Story director:** story events (rift surge, fragment storm, tremor) can only be picked from a legal list and pass a validator. They never touch energy, time or score. The director is scripted for now and labelled "Scripted". This is where Gemini plugs in (D4).

**Tests (actual)**
- 133/133 tests pass (22 new); typecheck, lint and build are clean.
- **Headless runs:** 2 strategies seal the rift and the sacrifice ending is reachable. Idle, pulse-spam, gravity-only and hasty play all lose.
- **Real game (test bot):** at 1,900 energy it lost, so energy was raised to 2,300. It then sealed the rift at 103 s with 3 stars. Idle play collided at 85 s.
- **Real clicks checked:** pulse, gravity, asteroid on a world (damaged that world only), and a fragment shot on a phone-sized screen.

**Limitations**
- Most browser runs used a dev time-warp because the browser window was throttled.
- The sacrifice ending was tested headlessly only.
- Fixed power level in this mode.
- Phone frame rate is not measured; I couldn't listen to the audio myself.
- No Gemini or RAG yet; Chapters II–III are locked.

**Next:** owner reviews and plays D1, then approves (or not) a public deploy. Per the brief, the mandatory Gemini AI (D4) may need to come before D2.
