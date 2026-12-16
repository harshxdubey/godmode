# ChatGPT brief — catch-up since the product direction change (16 Dec 2026)

**Status:** Everything below is built, tested and live at https://godmode-livid.vercel.app. All checks pass: 76/76 tests, typecheck, lint, build.

## 1. Product refactor + Conquest Level 1 (your direction-change prompt, Steps A–D)
- **Guardian vs CHAOS removed:** route, menus, threat cards, practice CHAOS, and its engine and 26 tests. It's archived in Git (tag `guardian-archive`), and the shared seeded RNG is kept.
- **Two modes on one engine:** Free Destruction (`/sandbox`) and Conquest (`/conquest`). Same 3D planet, powers, effects and permanent damage.
- **Conquest rules** (`sandbox/conquest.ts`, pure and deterministic):
  - 3 lives; ⚡360 energy per attempt.
  - Costs: asteroid 20, meteor shower 30, black hole 40, freeze 8, meltdown 50, laser 4/s; all scale with intensity.
  - Win = planet destroyed. Lose = no affordable attack left, nothing still active, planet alive. A two-tap "abandon" also exists.
  - A retry restores the planet and its energy. Score plus 1–3 stars from energy left and speed. Local records and level unlocking.
- **Level 1 "The First Collapse"** (Earth, no defences) is playable. Levels 2–3 are shown as locked.
- **Scripted playtests:**

| Strategy | Result |
|---|---|
| Asteroids only | Loses (Earth at 28%) |
| Mixed powers | Wins, 1 star |
| Ice + fire combos | Wins, 3 stars |

- No AI in Conquest yet. The planetary-defence registry is designed but not built.

## 2. UI redesign: "Less interface. More universe." (Apple × NASA mission control)
- **Design system:** one translucent surface style, deep-space black, cool whites, one blue accent, mission-control telemetry type, smooth motion (respects reduced motion).
- **Icons:** an original monoline icon set replaces all emoji and text buttons. All six power icons are re-illustrated.
- **Home:** full-screen planet, two buttons (Conquest, Free Destruction) and real Earth telemetry.
- **In-game:**
  - Top telemetry: integrity, population, and energy/lives in Conquest.
  - Right rail: re-centre, pause, speed, reset/abandon.
  - Bottom: one dock of power icons (thumb zone), with the Power Forge at the end.
- **Panels:** bottom sheets for settings, planet selection and the Power Forge (honestly labelled "not connected").
- **Conquest screens:** mission briefing with a mission path, and result screens with stars.
- **Tutorial:** 3 steps that advance when the player actually strikes or changes power.

## 3. Phone sound fix (confirmed working by the owner on iPhone)
- **Cause:** iOS didn't accept the old unlock event, the silent switch muted web audio, and the home-screen app didn't resume after the background.
- **Fixed:** unlock on tap/click; iOS "playback" audio session; a silent first sound; resume when the app returns.

## 4. Deep planetary deformation
- **Depth:** damage can go 0.30 of the radius deep (was 0.085).
- **Layers:** crust → mantle → glowing lower mantle → molten outer core → churning inner core.
- **Laser:** held on one spot it drills steadily (measured 0.05 → 0.30 R in 6 s) and widens into a funnel.
- **Black hole:** basin about 2.7× deeper. **Asteroids:** craters about 2× deeper.
- **Outflow:** lava rivers flow outward over land; on the ocean, seawater foams and pours into the hole, with steam.
- Visual only: gameplay numbers are unchanged. 60 fps on desktop.

## 5. Real-world population + regional voices
- **Data:** Natural Earth country borders and population estimates (public domain; download approved by the owner), built into a half-degree world grid. 177 countries; world start 7.65 B (mostly 2019 estimates).
- **How strikes kill:** each strike kills a proportional share of the real people under it. Measured with one medium asteroid: India −190 M (14%), USA −15 M (4.6%), Australia −1.4 M (5.7%).
- **HUD:** shows "COUNTRY −killed · remaining left".
- **City sounds (synthesised):** crowd roar plus regional traffic: dense car horns (e.g. India), US sirens, European hi-lo sirens.
- **Voices:** people cry out in the local language through the device's built-in speech voices, with 30 language profiles. For example Hindi, US/Australian/UK English, Filipino, Swahili, Zulu, Amharic, Mandarin, Japanese, Spanish, Portuguese, French, Arabic and Russian.
  - Missing languages fall back to a similar voice or stay silent.
  - Setting: "Voices on the ground" (on/off).
  - No recordings; nothing AI-generated.

## Known issues / not verified
- Voices haven't been heard on the owner's iPhone yet; Filipino and Swahili usually fall back to Indonesian.
- Device voices sound like clear text-to-speech, not real screaming. That would need licensed recordings (ask before downloading).
- Population is spread evenly inside each country, not by city.
- Phone performance with the new lava/water effects is not measured.
- Conquest Level 1 has no human playtest feedback on fun or balance yet.
- Two actions in the same instant could both pass the energy check (energy never goes below 0).
- Dev-only: once, after a hot reload, the planet stayed blank until a refresh.
- Not yet: Conquest Levels 2–3, planetary defences, any Gemini AI (defence choice, AI Power Forge).

## Suggested next step
- Owner feedback on Level 1 and the voices on his phone.
- Then Conquest Level 2: a red, Mars-like planet with visible, deterministic planetary defences (shields, weak points, adaptive resistance), built on the prepared defence registry.
