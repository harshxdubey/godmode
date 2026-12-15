Phase: 3A (Destruction Sandbox — interface, direct targeting, persistent asteroid damage) — complete locally, awaiting approval.

Local URL: http://localhost:3000/sandbox (home: /, old game: /guardian)
Public URL: https://godmode-livid.vercel.app — still shows Phase 2 (not redeployed).
Git: checkpoint tag `pre-phase-3` created before changes. Phase 3A NOT committed yet.
Note: the Solar Smash screenshot and video were not received by Claude; design follows the written spec with original visuals.

What Claude built:
- Routes: "/" mode select over the live planet, "/sandbox" new Destruction Sandbox, "/guardian" existing Guardian vs CHAOS (rules unchanged).
- Sandbox engine (pure, tested): power registry (6 powers, categories, tap/hold, implemented flag); planet coordinates (direction ↔ UV ↔ lat/lon); reducer for IMPACT/RESET (asteroid = −4% integrity, population −2% land / −0.6% ocean, destroyed at 0, unlimited actions, invalid actions rejected); AI-ready command validator (power + lat/lon). No AI implemented or faked.
- Targeting: raycast on the planet surface. A tap fires only if movement ≤ 8 px, press ≤ 450 ms and no pinch. Drag rotates the camera, pinch zooms.
- Persistent damage: the newest 32 craters (16 on Low) are rendered in the planet shader in planet-local 3D: dark bowl, rim, ejecta, molten core cooling over about 14 s, surface flash and a thin shockwave ring. Every crater is also baked into a scar texture, so damage never disappears. Seam-safe, overlaps accumulate, clouds get holes over craters, city lights go out.
- Effects engine (pooled, no per-frame React state): burning asteroid with trail and trajectory line, fire/spark particles (one draw call), instanced debris with gravity, flash sprites, camera shake, automatic effect reduction if frames get slow, full GPU disposal. Reset cancels asteroids still in flight.
- Interface:
  - Full-screen canvas with a floating HUD: home, re-centre camera, pause, speed 0.5/1/2×, planet selector (Earth only), reset, integrity bar and civilization counter.
  - Bottom toolbar with 5 expandable categories and illustrated square tiles; the selected tile is highlighted.
  - Locked 3B powers are labelled. The AI panel says "not connected yet".
  - iPhone safe areas handled.

Test / build output (actual):
- 41/41 tests pass (26 original + 15 new sandbox tests). Typecheck and lint clean, production build succeeds.
- Browser (real clicks, Apple M4 Mac):
  - Sahara tap → crater on the Sahara, classified land.
  - 2 drags → 0 attacks.
  - Crater stayed on the Sahara after rotating away and back.
  - 5 asteroids in flight at once.
  - Reset during flight → 0 impacts afterwards, all stats back to 100% / 8.10 B.
  - Pause freezes the sim clock.
  - 60 fps with 8 simultaneous impacts, worst frame 22 ms.
- Mobile emulation 375×812: Earth ≈ 88% of width, controls don't cover it, tap works.
- Guardian at /guardian still wins a full run (2700 = 925 + 970 + 805).
- Bugs fixed during testing:
  - R3F cloned shader number uniforms, so craters didn't render; fixed.
  - Shockwave rings were too thick; thinned.
  - Category labels overlapped on narrow phones; shortened.

What works: tap-to-strike asteroid, persistent molten craters, concurrent attacks, reset, pause/speed, new HUD and toolbar, both modes.
What does not exist yet: meteor shower, laser, freeze, black hole, core meltdown (locked, Phase 3B); sound; bloom post-processing; real AI.
Not verified: real phone (touch and frame rate), real human testers.
Errors: none (only the known optional specular-map 404).

Next intended phase: commit 3A → Phase 3B (meteor shower, laser hold, freeze, black hole, core meltdown, sound). Then AI + RAG with the school-approved API key. No deployment until approved.
