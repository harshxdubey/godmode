# ChatGPT brief — phone sound fix + deep planetary deformation (16 Dec 2026)

**Status:** Done, tested, deployed to https://godmode-livid.vercel.app (auto-deploy rule) and checked live.

**Sound on phones**
- **Causes found in the code:**
  - Sound only started on a touch-down event, which iOS doesn't accept for starting audio.
  - The iPhone silent switch mutes web audio.
  - A home-screen web app returning from the background leaves its sound paused.
- **Fixes:**
  - Sound starts on tap, click or key press.
  - The page asks iOS for "playback" audio so it isn't silenced by the switch.
  - A silent sound plays inside the first tap; older iPhones get a silent keep-alive.
  - Sound resumes when the app comes back to the front.
- **Confirmed by the owner: sound now works on his phone.**

**Deeper destruction**
- **Depth limit:** wounds can now go 0.30 of the planet's radius deep (was 0.085), down to the core.
- **Layers:** crust → mantle → glowing lower mantle → molten outer core → churning inner core.
- **Laser:** held on one spot it keeps drilling (measured from 0.05 to 0.30 R in 6 s at intensity 3) and widens into a funnel.
- **Black hole:** scoops a basin about 2.7× deeper. **Asteroids:** craters about 2× deeper.
- **Outflow:** around deep wounds, lava rivers flow outward over land; on the ocean, seawater foams and pours in, with steam.
- Visual only: integrity, energy and Conquest rules are unchanged.

**Tests:** 71/71 tests (2 new); typecheck, lint and build are clean; 60 fps on desktop with deep wounds on screen.

**Next:** the owner checks sound and smoothness on his phone, then Conquest Level 2.
