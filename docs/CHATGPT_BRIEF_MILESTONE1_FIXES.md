# ChatGPT brief — Milestone 1 (critical fixes) — 17 Dec 2026

**Status:** Milestone 1 done, deployed to https://godmode-livid.vercel.app and checked live. Stopped for review. City expansion frozen.

**What changed**
1. **Energy bug fixed.** Conquest energy now lives in a synchronous store. A new `CHARGE` action checks and deducts energy in one step, and a new `REFUND` action returns the energy when a launch is refused. Real-app test with 120 energy: 60 attacks in the same instant → exactly 4 launched, energy 0.
2. **Blank planet found and fixed.** Every rebuild of the 3D view (quality switch, coming back from the city, hot reload) downloaded the Earth textures again and drew nothing until they arrived. They are now loaded once per page. Reproduced before the fix; after it the planet shows instantly.
3. **Fictional city.** The city is now the **Kalpa Sector**, a fictional district with a Bengaluru-inspired look. Landmarks: Aurora Institute, Twin Spires, Orbit Hotel, Loom Works, Lotus Academy, Mirror Lake, Spine Road and Ring Road. Only the names changed: the layout geometry is still the one originally sketched from a screenshot.
4. **No casualty statistics.** The city has no people. The HUD shows Structure %, Roads % (infrastructure integrity), buildings damaged out of 12,980, and buildings collapsed. Strike card example: "149 buildings hit / 12 collapsed". Earth's per-country death count was removed; only the planet's global population counter remains.
5. **Environmental sound only.** The voice-range crowd roar was replaced with structural rumble and debris bursts. Horns, sirens, fire brigade, car alarms and the news sting are kept. No speech.

**Tests (actual):** 91/91 tests (4 new), typecheck 0 errors, lint 0, build OK. Live check: asteroid on the Aurora Institute → Structure 99.4, Roads 99.0, 149 hit / 12 collapsed, no console errors.

**Limitations:** the blank-planet fix has not been tested on a real slow phone network. Older docs still use the old real names (historical records). The global population counter on Earth is kept.

**Next (after review):** Milestone 2, Conquest Level 2 (Mars-like planet, visible shields, counterable resistances) and Level 3 (regenerating shields, adaptive defences).
