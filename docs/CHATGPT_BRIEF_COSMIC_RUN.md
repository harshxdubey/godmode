# ChatGPT brief — Cosmic Run (20 Dec 2026)

**Phase/status:** Cosmic Run, the new mode at `/cosmic-run`, is built, playable and deployed (20 Dec 2026). The code
is on GitHub.

**What changed**
- **Game:** a new 16-bit platformer built with Phaser 4. It has an original hero (Astro), a robot companion (NOVA),
  8 enemy types, the Frost Warden mini-boss and the Void Titan boss (3 phases you can counter).
- **Flow:** Title → How to Play → Space Academy tutorial (8 steps, ends with "Training complete, [name]! You're
  ready. Let's explore the galaxy!") → 3 worlds → victory flight → Play again.
- **Rules:** 3 hearts per life and 3 lives. Checkpoints, 4 power-ups (used with E), stars, secrets, and Game Over
  with Retry/Home.
- **Saving:** progress is saved in the browser.
- **Controls:** keyboard, plus touch buttons on phones.
- **Real AI:**
  - Gemini (`gemini-3.5-flash-lite`, server-only) designs each level *between* levels. It works from pre-tested
    pieces, a local RAG knowledge base and adaptive difficulty based on how the last runs went.
  - A checker simulates jumps with the real physics. Bad designs are repaired or replaced by a handcrafted
    "Offline Adventure", and the label always says which one you got.
  - The AI World Forge turns a sentence into a playable level that you can save, rename, replay or regenerate.
  - An AI evidence panel shows the model, timing, retrieved RAG entries, validation, repairs and the raw response.
- **Home page:** one new "COSMIC RUN" button. Nothing else on the site was redesigned.

**Real test results**
- `npm test`: 210/210 passed (56 of them are Cosmic Run tests). Typecheck, lint and production build all pass.
  The API key is not in the browser bundle.
- **Live Gemini calls:**
  - Architect: 3 levels, each in about 1.9–2.0 s, all validated.
  - Adaptation worked: after a struggling run, gaps were capped at 3 tiles, enemies limited, and a rest area and
    hints added.
  - Forge: 4 prompts, each answered in about 1.5–4.5 s, all valid.
- **Browser play-test:** the tutorial was completed. Lives, Game Over/Retry, saving, level complete, all 3 Titan
  phases, the victory flight, the Forge and mobile buttons all worked, at 60 fps. Seven bugs found this way were
  fixed, including a crash on any level with an updraft and the boss being off-screen.

**Live vs local:**
- **Deployed** on Harsh's approval (20 Dec 2026): https://godmode-livid.vercel.app/cosmic-run.
- Code is public at https://github.com/harshxdubey/godmode. The history was scanned first: no keys, no PDF.
- All modes return 200 live. The live game loads with no errors.
- The Gemini key is now in Vercel (21 Dec 2026, on Harsh's approval). Live check: **8/8 levels AI Designed**
  across all 3 worlds, and the Forge works.
- Two live-only problems were found and fixed first: a few unreachable crystals, and over-wide lava climbs.
  Tests now pass 212/212.

**Limitations**
- No human has played a whole level start to finish yet. To reach the bosses and the ending I used a dev-only
  teleport, and the boss rules themselves are unit-tested.
- The music and sound effects were never listened to by a human.
- Mobile was tested in emulation only.
- When the free Gemini tier is busy, the game falls back to the offline levels.

**Next step:** Harsh plays it and gives feedback.
