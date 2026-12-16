# ChatGPT brief — UI redesign "Less interface. More universe." (16 Dec 2026)

**Status:** Visual/UX redesign done and **deployed on the owner's approval** to https://godmode-livid.vercel.app (together with Conquest Level 1); verified live. Gameplay, damage engine and Conquest rules unchanged.

**Changed**
- **One design system:**
  - Colours: deep-space black, cool whites, one restrained blue accent.
  - One translucent surface style, with no gradients, borders or glassmorphism.
  - Mission-control telemetry type and smooth motion (respects reduced motion).
- **Icons:** an original icon set replaces every emoji and text button. All six power icons are re-illustrated in one lit style.
- **Home:** a full-screen planet, a small GODMODE wordmark and real Earth telemetry (radius, gravity, day). Two buttons in thumb reach: Conquest and Free Destruction.
- **In game:**
  - Top: integrity and population (energy and lives in Conquest).
  - Right: a slim rail for re-centre, pause, speed and reset/abandon.
  - Bottom: one icon dock of powers (the Forge sits at its end) and a small selected-power bar with intensity, cost and aim/rotate.
  - Large screens add a mission clock and the last impact's coordinates.
- **Panels:** sheets for settings (graphics moved in here), planets (Earth plus 2 locked worlds) and the Power Forge (honestly labelled "not connected"). They are bottom sheets on phones.
- **Conquest screens:** a mission briefing with a mission path; results with stars, score and record.
- **Tutorial:** 3 coach marks that advance when the player actually strikes or changes power; it can be replayed from settings.

**Tests**
- 69/69 tests; typecheck, lint and build are clean.
- Browser checks on desktop and 375×812 phone emulation: a real tap still spends energy and causes damage, and the tutorial advances.

**Limitations**
- No real-device or VoiceOver test yet.
- One dev-only blank planet after a hot reload; a normal load is fine.

**Next**
- The owner reviews the look on screen and on a phone.
- Approve a deploy, then continue to Conquest Level 2.
