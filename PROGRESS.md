# GODMODE — Progress Log

Only real, observed evidence goes here. Nothing in this file is simulated.

| Phase | Status | Date |
|---|---|---|
| 1 · Foundation | ✅ Approved (git tag `phase-1`) | 15 Dec 2026 |
| 2 · Basic 3D scene | ✅ Built and tested with real textures; awaiting approval | 15 Dec 2026 |
| 3A · Sandbox UI, targeting, persistent asteroid damage | ✅ Approved, committed (tag `phase-3a`); not deployed | 15 Dec 2026 |
| 3B · All six powers, sound, destruction sequence, polish | ✅ Committed (tag `phase-3b`) and deployed on owner's request | 16 Dec 2026 |
| 3C · Real-time persistent planetary destruction | ✅ Committed (tag `phase-3c`) and deployed (owner's auto-deploy rule); awaiting visual approval | 16 Dec 2026 |
| Direction change · Guardian removed, Free Destruction + Conquest L1 | ✅ Deployed on owner approval (16 Dec) | 16 Dec 2026 |
| UI redesign · "Less interface. More universe." | ✅ Deployed on owner approval (16 Dec) | 16 Dec 2026 |
| Phone sound fix + deep planetary deformation | ✅ Deployed (auto-deploy rule) | 16 Dec 2026 |
| Real-world population + regional voices | ✅ Deployed (auto-deploy rule) | 16 Dec 2026 |
| Voices replaced by havoc sounds + news sting | ✅ Deployed (auto-deploy rule) | 16 Dec 2026 |
| Deeper damage + 3× tougher planet | ✅ Deployed (auto-deploy rule) | 16 Dec 2026 |
| Bangalore Strike Zone — first playable city (now the fictional Kalpa Sector) | ✅ Deployed (auto-deploy rule) | 17 Dec 2026 |
| Milestone 1 · Critical fixes (atomic energy, blank planet, fictional city, structural stats, environmental sound) | ✅ Deployed; approved by owner | 17 Dec 2026 |
| Milestone 2 · Conquest complete (L2 Cindra, L3 Nyxara, defence engine) | ✅ Deployed (auto-deploy rule); awaiting owner review | 17 Dec 2026 |
| Doomsday Protocol · Phase D1 (Chapter I: The Final Incursion) | ✅ Deployed with the owner's approval; awaiting playtest review | 18 Dec 2026 |
| Doomsday: Reclaim · R1–R3 (campaign map + Landing Zone, playable end to end) | ✅ Deployed with the owner's approval ("deploy it"); awaiting playtest review | 19 Dec 2026 |
| Reclaim · Character visual redesign (Vanguard, Sentinels, Seeker drones, Warden) | ✅ Deployed on owner approval ("Yes, deploy it") | 19 Dec 2026 |
| Cosmic Run · 16-bit platformer with Gemini-designed levels (`/cosmic-run`) | ✅ Deployed on owner approval; code public at https://github.com/harshxdubey/godmode | 20 Dec 2026 |
| 4 · Runtime AI (Gemini) — defence choice, Power Forge | ⏳ Later (old CHAOS opponent plan cancelled) | — |
| 5 · Deploy core | ⏳ Not started (needs approval) | — |
| 6 · User testing | ⏳ Not started | — |
| 7 · Stretch modes | ⏳ Not started | — |

---


## Cosmic Run · AI-designed 16-bit platformer — 20 Dec 2026 (deployed on owner approval)

**Deploy record (20 Dec 2026):**
- `cosmic-run` was merged into `main` (fast-forward), and the README was updated.
- Pushed to the public repo https://github.com/harshxdubey/godmode. Before pushing, the full history was scanned:
  no API key, no `.env` file, no spec PDF.
- Vercel production deployment `godmode-cexmkrq4s-harsh-43bb.vercel.app`, served at https://godmode-livid.vercel.app.
- **Live check:**
  - `/`, `/cosmic-run`, `/sandbox`, `/conquest`, `/doomsday` and `/reclaim` all return 200.
  - The dev lab pages return 404.
  - The home page links to Cosmic Run.
  - `/cosmic-run` renders with no console errors, and the dev hook is absent.
- **Live AI (21 Dec 2026, owner said "Yes, add the key"):**
  - `AI_PROVIDER`, `GEMINI_MODEL` and `GEMINI_API_KEY` were added to Vercel production. The key was marked
    sensitive and copied from `.env.local` without being printed.
  - First live run: Lost and Inferno were AI Designed, but Frozen fell back to offline 3 times out of 4, and
    Inferno about half the time. Both causes were found and fixed:
    1. 1–2 crystals per level that the jump simulation proved unreachable. They are now removed by a
       deterministic, bounded repair that is logged in the evidence.
    2. Height-3 rising-lava climbs that had stretched to 5-tile ledge gaps. The climb width is now capped.
       A regression test covers every height, length and starting ground.
  - Final live check on deployment `godmode-k6f25vq5w`: **8/8 architect requests AI Designed** (2 Lost, 3 Frozen,
    3 Inferno, all validated, model time about 2–4 s). The Forge also works live.
  - All modes return 200, and the key appears in no API response.
- `npm test`: 212/212 passed.

**What it is:** a new standalone mode at `/cosmic-run`. Astro the astronaut collects energy crystals across three
worlds with his robot companion NOVA. The flow is: Title → How to Play (9 pages) → Space Academy tutorial
(8 steps) → Lost Planet → Frozen Moon (Frost Warden mini-boss) → Inferno Galaxy (Void Titan, 3 phases) → victory
flight → Play again. There is also an AI World Forge and a Settings screen. The art and music are original, and a
few assets are CC0/OFL (see `ASSET_LICENSES.md`).

**How the AI works (real, server-side Gemini `gemini-3.5-flash-lite`):**
- **Before** each level (never during play), `/api/cosmic-run/architect` sends the model the world rules, the 10
  most relevant entries from a local RAG knowledge base (68 entries, BM25 search, no paid embeddings) and adaptive
  difficulty knobs computed from the player's last attempts.
- Gemini returns a JSON blueprint built from 26 pre-tested segment types, and its output is checked by a JSON
  schema plus zod.
- A deterministic builder turns the blueprint into a level. A validator then **simulates jumps with the real game
  physics** to prove that the exit, the checkpoints, the boss arenas and every required crystal can be reached.
- If that fails, there are up to 8 bounded repair passes and one regeneration that is told why it failed. After
  that, a handcrafted level is used, labelled "Offline Adventure".
- The UI shows "AI Designed" or "Offline Adventure" honestly, and an evidence panel shows the model, timing,
  retrieved RAG ids, validation checks, repairs, the raw response and the full prompt.

**Real AI results (observed on 20 Dec 2026, local dev server):**

| Request | Result | Model time | Validation |
|---|---|---|---|
| Architect, Lost Planet, seed 4242, no history | AI Designed "The Lost Planet Awakening", passed first time, 0 repairs | 2,024 ms | 147/147 spots, 31/31 crystals, 5,603 simulated jumps |
| Architect, Frozen Moon, history: 5 deaths, 4 pit falls, 5 enemy hits | AI Designed "Frozen Moon Caverns". Knobs: difficulty 5→3, gaps ≤3, ≤2 enemies per section, extra rest area, more hints, extra secret | 1,925 ms | 242/242 spots, 41/41 crystals (3 length repairs) |
| Architect, Inferno, history: flawless run | AI Designed "Inferno Galaxy Core", difficulty 9, Titan phases slam+orbs / sweep+shockwave+meteors / slam+summon+shockwave | 2,031 ms | 286/286 spots, 47/47 crystals (4 repairs) |
| Forge "Create a purple planet with low gravity" | "Purple Nebula Jump" (low gravity, 8-tile gap) | 1,708 ms | passed |
| Forge "Make a difficult volcanic world with moving platforms" | "Magma Core Ascent" with a Titan boss | 1,590 ms | passed |
| Forge "Create a relaxing level filled with crystals" | "Crystal Meadow" (0 enemies, 41 crystals) | 1,537 ms | passed |
| In-game Forge "Create an ice planet with meteor showers" | "Frosty Meteor Descent" (frozen world + meteor field), played | ≈4.5 s round trip | passed |

The full JSON for the first three is in `docs/cosmic-run/ai-examples/`.
- Fixed during this phase: Gemini first rejected our schema ("too many states", HTTP 400). The fix was to remove
  the numeric min/max bounds from the schema; zod still enforces them.
- The `-latest` model aliases return 404 for this key. The fallback models are now `gemini-3.1-flash-lite` and
  `gemini-3.5-flash`.

**Tests (real):**
- `npm test`: **210/210 passed, 12 files**. Cosmic Run alone has 56: physics/game rules 27, RAG 11, AI pipeline 18.
  The AI pipeline tests cover adaptive knobs, rejection of garbage output, repair of impossible gaps, stripping of
  code/URLs, multi-seed validation, and both API routes with Gemini mocked (including the offline fallback and
  "Forge never fakes a level").
- `npm run typecheck` and `npm run lint` are clean. `npm run build` passes.
- The Gemini key was checked to be absent from `.next/static`.

**Browser play-test (in-app browser, 20 Dec 2026):**
- The tutorial was completed end to end with scripted key presses (walk, jump, crystals, stomp, platform, shield
  with E, checkpoint respawn, portal). The exact message appeared: "Training complete, Harsh! You're ready. Let's
  explore the galaxy!"
- Level 1 lost lives correctly. NOVA's hint appeared after 2 deaths in the same spot. Game Over → Retry worked
  (3 fresh lives, same layout).
- Progress was saved: tutorial done, levels unlocked, best scores.
- Level complete, the Titan's 3 phases, the portal unlocking, the victory flight, the Forge, pause/quit, mobile
  touch buttons and the "turn your phone sideways" hint all worked.
- 60 fps at 1280×720 (Phaser `actualFps`).
- Existing routes `/sandbox`, `/conquest`, `/doomsday` and `/reclaim` still return HTTP 200.

**Bugs found by play-testing and fixed:**
1. The tutorial got stuck if you sprinted past a marker.
2. A crash when building any level with an updraft (fractional animation frame). This would have broken Inferno.
3. Boss arenas could sit at the top of the map, so the Titan was off-screen. Arenas are now stepped down to give headroom.
4. The view was too narrow (242 px) on tall windows, so the arena was cut off. There is a new zoom rule, and the
   camera now locks onto the arena.
5. Portrait windows showed a view taller than the level, leaving a background seam.
6. The camera showed too much dirt below the floor.
7. Background images were queued twice on the first scene restart.

**Screenshots (real, from the in-app browser):** `docs/cosmic-run/screenshots/01-title.jpg` … `16-mobile-touch.jpg`.
These cover the title, manual, tutorial, training complete, AI intro, evidence panel, the 3 levels, the Frost
Warden, the Void Titan, victory, Game Over, the Forge, a Forge level and mobile.

**Honest limitations:**
- No human has played a full level start to finish yet. My simple test bot fell into pits and slid off ice.
- To reach the bosses, the portal and the victory screen quickly I used a dev-only teleport, test invulnerability
  and a save-file unlock (the dev hook `window.__cosmic` is not in production builds).
- The boss rules themselves are covered by unit tests.
- The audio was checked by signal analysis only; nobody has listened to it yet.
- Mobile was tested in emulation only.
- At some window sizes the 24-tile arena is a little wider than the view (about 1 tile off each edge).
- Progress is saved per browser only (no accounts).
- The free Gemini tier has rate limits (we limit to 8 requests/min per player and 40/min overall). When it is
  busy, the game uses the offline levels.

---

## Reclaim · Character visual redesign — 19 Dec 2026 (deployed on owner approval)

Owner brief: replace the cartoonish cast with a stylized-realistic, premium hero-shooter look (inspired by the
polish of games like Valorant, never copied). The owner's reference image was used only for art direction.

**What changed**
- **Player "Vanguard":** new base — Quaternius CC0 sci-fi operative with real human proportions (was the chibi
  astronaut). Palette: navy suit, signal-teal jacket blocks, ceramic-white greaves. Added gear: glowing cyan visor
  band, comm earpiece, asymmetric pauldron with a teal stripe, energy pack with a light strip, compact energy SMG
  (CC0) re-gripped onto the hand. Animations: aim-ready idle (weapon up), shoot idle, run / run-shoot, **strafe
  left/right and backpedal** chosen from movement relative to facing, a real **dodge roll**, hit react, death.
- **Sentinel (guardian):** Quaternius CC0 SWAT body as an imperial android — gunmetal plates, red visor slit, no
  skin, wider frame, angled pauldrons with hot edges, hex chest reactor, twin-vent reactor pack, helmet crest, rifle.
  Punch for the smash, aim → fire for the orb shot.
- **Seeker drone:** new, built in code — faceted gunmetal hull, four rotor pods with spinning blades, red sensor
  eye, emitter barrel; banks into its movement, rotors spin up on the attack telegraph, tumbles and crashes on death.
- **Warden:** same android frame at 6.2 m with a 1.3× wider stance, obsidian + violet finish, larger spiked
  pauldrons, crown of blades, mantle plates, violet reactor core, launcher arm cannon, overhead slam animation,
  shield aura kept.
- **Shading:** crease-angle smooth normals (soft forms, crisp armour edges, no more faceted toy look) plus a fresnel
  **rim light per faction** (cyan hero, orange-red Sentinels, violet Warden, red drones). Hit flashes and attack
  telegraphs light the rim only, so armour keeps its colour under sustained fire.
- Dev-only lineup page `/reclaim/lineup` for art review (returns 404 in production builds).
- Small fix: a stale "The Warden has landed" toast no longer carries into a restarted mission.

**Real results**
- `npm test` 154/154, typecheck clean, lint clean, `npm run build` passed.
- Production build (`next start`), owner's MacBook Air (Apple M4), outpost fight while firing: **60.0 fps**,
  p95 frame 18.6 ms, 0 long frames. Dev mode in the plaza fight measured ~51 fps before gear shadow casting was
  removed (not re-measured in dev after).
- Screenshots: `docs/reclaim-characters/` — `00-before-*` (old cast), `01–03` real gameplay camera (outpost,
  plaza Sentinels, Warden), `10–13` lineup close-ups (Vanguard, Sentinel, drone, Warden).
- Licences: 5 new Quaternius models logged in `ASSET_LICENSES.md`. The hero base is listed CC-BY 3.0 on Poly
  Pizza but CC0 on the author's own pack page (Ultimate Modular Women Pack) — both recorded; Quaternius credited.

**Deployed (owner said "Yes, deploy it", 19 Dec 2026):** `reclaim-characters` fast-forwarded into `main` at
`0efbe5c` (tag `reclaim-characters-deploy`); cached Vercel CLI 69.4.0: `godmode-37kkbgjpw-harsh-43bb.vercel.app` →
Ready, aliased to https://godmode-livid.vercel.app. Live check: `/`, `/sandbox`, `/conquest`, `/doomsday`, `/reclaim`
all 200; all 5 new GLBs served (200); `/reclaim/lineup` 404 as intended; dev hooks not exposed; mission loaded with
the new Vanguard visible (`docs/reclaim-characters/20-live-vanguard.jpg`); 60.0 fps, p95 frame 17.6 ms, 0 long frames
while moving and firing; no console errors.

**Limitations (honest)**
- Still low-poly Quaternius bases restyled in code — a big step up in proportions and readability, but not
  hand-sculpted hero-shooter models with painted textures. Faces are simple at close range.
- Sentinels and the Warden share one android body (told apart by scale, palette, crown, pauldrons and weapon).
  The Warden's crown fins tilt with the head bone and look a little uneven from some angles.
- No jump animation exists on the new rig: airborne uses the aim pose.
- Weapon grip is reused from the model's built-in pistol; the rifle sits a little low on Sentinels in idle.
- The bigger-quality path (custom sculpted heroes/enemies) needs AI-generated or commissioned models, and
  owner approval for any account or cost.

## Doomsday: Reclaim · R1–R3 — 18–19 Dec 2026 (deployed 19 Dec on owner approval)

Third-person sci-fi campaign at `/reclaim`. Planet Aether Prime, six territories; only the **Landing Zone** is built
(owner rule: no other environments until the first is playable and reviewed). Checkpoint tag `pre-reclaim` = `a3069ed`.

**What exists**
- Campaign map: procedural planet, six territories (red occupied / amber contested / green liberated), selection
  card, dive-in camera, liberation reveal animation on return, XP / rank / equipment, progress in localStorage
  (`godmode:reclaim-progress`, separate from Conquest and Doomsday).
- Landing Zone mission: descent cinematic (skippable) → advance → clear outpost → light both conduits within 5 s
  (barrier drops) → pass the gate (checkpoint) → plaza wave chosen by the Alien Commander → Warden mini-boss
  (3 phases) → hold the beacon 8 s → extraction → results (time, kills, accuracy, redeploys, XP, stars, unlocks).
- Player: run, jump, dodge (i-frames), aim, blaster with heat, Nova shockwave, shield + regen, 3 lives, respawn at
  checkpoint. Enemies: drones, guardians, Warden (all robots, telegraphed attacks).
- Alien Commander: picks only from `legalCommanderChoices()`, validated by `applyCommanderChoice()`. Today it is a
  scripted fallback; the HUD says **SCRIPTED**. No Gemini call is made (not per shot, not per frame, not at all yet).
- Desktop controls (WASD, mouse + pointer lock, Space, Shift, Q, F, Esc) and touch controls (left stick, right look,
  FIRE / NOVA / DODGE / JUMP buttons). Procedural Web Audio (no downloaded sound files).
- Assets: 46 Quaternius CC0 GLBs, Poly Haven CC0 HDRI + 2 PBR texture sets — see `ASSET_LICENSES.md`.
  No commercial-game assets; reference notes only in `references/reclaim/REFERENCES.md`.
- Skills: `.claude/skills/` (3 official Anthropic skills + 10 project game-* skills). Playwright MCP registered.

**Real results**
- `npm test`: **154/154 passed** (9 files; `tests/reclaim.test.ts` 21 tests — territories, terrain, movement, combat,
  commander validation, full-mission bot runs: an aiming bot wins, a standing-still player loses).
- `npm run typecheck`: clean. `npm run lint`: clean. `npm run build`: passed, `/reclaim` prerendered static.
- Browser (dev server, 1280×800): a scripted in-page bot playing through real key events completed the whole
  mission twice. Run 1: 2:33, 13 kills, 61 % accuracy, 1 redeploy, 2 stars. Run 2 (after fixes): 1:50, 13 kills,
  77 % accuracy, 0 redeploys, 3 stars, one item unlocked. Commander picks: guardian_line → shield_wall →
  heavy_escort, all labelled SCRIPTED. Return to orbit turned the Landing Zone green and its neighbours amber.
- Phone emulation (375×812): map fits; touch HUD visible; JUMP and NOVA buttons fired events; a touch drag on the
  left stick moved the player 13 m in 2.5 s.
- Regression: `/`, `/sandbox`, `/conquest`, `/doomsday` all return 200 and render; their saved progress untouched.
- Render cost (desktop, measured with synchronous `gl.render` timing, bloom excluded): ~11.4 ms per frame at
  2240×1400, 89 draw calls, 221k triangles. Real fps on devices **not measured** (the preview pane is throttled).
- Screenshots: `docs/reclaim-screens/` (files marked `staged` were set up with the dev hook to frame the moment).

**Bugs found and fixed during the build**: waterfall loading (preload), invisible player / giant props (×100 armature
scaling), washed-out colours (tone-mapping chain), pink buildings, white-out hit flash, camera clipping (spring arm),
beacon too close to the wall, too many unlocks from one win, drei `Html` unmount errors (replaced by DOM labels),
phone map framed too close, phone HUD overlap, guardian model that looked like a creature (now a robot mech),
barrier pylons that looked walk-through, beacon beam blinding the player while capturing.

**Follow-up fixes (18 Dec 2026, owner playtest)**
- *Can't shoot on a laptop:* left click only fired while the mouse was captured (pointer lock). It now fires on any
  click on the game; the hint says "Click or F to fire". Checked: a held click without capture fired 4 shots; F fired 4.
- *Choppy / stop-start play:* measured on the owner's MacBook Air (Apple M4) with Chrome long-animation-frame
  tracing: ~10 fps in dev and ~15 fps in a production build, main thread 100 % busy. Cause: the HUD state updates
  ~10×/s re-rendered the whole 3D scene tree (~54 ms of React work per update). Lower graphics quality did not help
  (not a GPU limit). Fix: the stage is wrapped in `React.memo`. After: production 60.0 fps (p95 frame 17.7 ms, 0 long
  frames) in the outpost fight; dev 60.0 fps in combat; a full bot mission averaged 59.7 fps with one 0.26 s pause at
  the win transition.

**Deployed (owner said "deploy it", 19 Dec 2026):** branch fast-forwarded into `main` at `942cb21` (tag
`reclaim-r1-r3-deploy`); cached Vercel CLI 69.4.0: `godmode-d54x9fpn4-harsh-43bb.vercel.app` → Ready, aliased to
https://godmode-livid.vercel.app. Live check: `/`, `/sandbox`, `/conquest`, `/doomsday`, `/reclaim` all 200; GLB and HDRI
assets served; home tile → map → Landing Zone → descent → mission loaded; 60.0 fps with 0 long frames while moving and
firing in the outpost fight; dev hooks not exposed; no console errors.

**Limitations (honest)**
- Gemini commander not connected (scripted, labelled). RAG not built (planned R5).
- Five territories are map-only ("Not yet available"); no environments built for them.
- Balance tuned against bots only — needs a human playtest. Audio is generated but was not listened to.
- Real phone performance unmeasured. Kenney audio/kits not downloaded (site needs a manual click).
- Mixamo not used (Adobe login). Rapier/postprocessing/glTF-Transform not installed (not needed — see brief).

## Doomsday Protocol · Phase D1 — Chapter I "The Final Incursion" — 18 Dec 2026

Checkpoint before starting: Git tag `pre-doomsday`. A third mode at `/doomsday`; Free Destruction, Conquest (and its saved
progress), all six powers, permanent damage, settings and mobile controls are untouched (checked in the browser below).
**Deployed on the owner's explicit approval** ("Deploy it", 18 Dec 2026). No AI is used yet (D4).

### Deployment
Commit be4f86c, cached Vercel CLI: `godmode-lze73ig52-harsh-43bb.vercel.app` → Ready, aliased to godmode-livid.vercel.app.
Live check: Home lists Doomsday Protocol / Conquest / Free Destruction; `/doomsday` title → Begin → cinematic
("Two realities. One inevitable collision.") → Skip → mission at 02:58, energy 2300; a real click on the rift with the
pulse: energy 2255, stability 44 → 48 %, cooldown shown; dev hook absent in production; no console errors.
`/`, `/sandbox`, `/conquest`, `/doomsday` all return 200.

### Built
- **Home:** three modes. Doomsday Protocol is the top, cinematic tile (dark crimson → cosmic purple, metallic sheen).
- **Original story** (all names original): two realities are merging; Veyra (our world, a blue ocean planet) and Veyra-Ω
  (the same world from the other reality — same geography, wine-dark seas, crimson fissures). The Architect is named
  in the chapter list and story events only; he appears properly in Chapter III.
- **Title card → real-time cinematic (21 s, skippable)** in Three.js: darkness and stars → slow push-in on Veyra → the
  rift tears open → Veyra-Ω emerges through it → red dimensional lightning → the camera pulls back → countdown 03:00.
  The three transmissions from the brief, letterbox bars, procedural swell/rift/lightning/tick sounds. No video.
- **Two independent planets in one scene:** each has its own damage grid, damage field, effects engine, rotation,
  atmosphere, clouds, integrity and planet model, so every existing power (and craters, burns, ice, melt, the
  destruction sequence) works on either world, independently.
- **Mission rules** `sandbox/doomsday/incursion.ts` (pure): 180 s countdown, distance, rift strength (stability = 100 − rift),
  energy 2300, both integrities. The rift grows on its own, per live fragment and as the worlds close; the worlds close
  faster as the rift grows. Player tools (direct taps on the 3D scene):
  - **Energy pulse** (tap the rift, 45): −5 rift; rapid pulses lose strength (the rift adapts).
  - **Stabilizer** (tap the rift, 110): field for 9 s — approach ×0.25, rift growth ×0.2; 16 s cooldown.
  - **Gravity well** (tap a world, 70): pushes the worlds 0.7 apart; strains the rift slightly; 2.5 s cooldown.
  - **Six cosmic powers:** on a world they do their normal permanent damage (asteroid/meteor hits also nudge the struck
    world away); on an **unstable fragment** (spawned by the rift every 11 s, up to 4) they shatter it (min. 30 energy).
    Ignored fragments strike their world (crater + damage) and feed the rift.
- **Endings (game state only):** *Sealed* (stability 100 %) = win; *Sacrifice* (one world destroyed — the rift loses its
  anchor) = alternative ending, 1 star; *Collision*, *Fusion* (countdown ends) and *Exhausted* (no affordable action,
  nothing working, 1.5 s) = losses. Collision sequence: the worlds fall together, flash, shake, the existing destruction
  plays on both. Score/stars/best stored per browser (`lib/doomsdayProgress.ts`, separate from Conquest).
- **Story director (scripted, labelled "Scripted"):** rift surge, fragment storm, boundary tremor — chosen only from
  `legalStoryEvents()` and applied by `applyStoryEvent()` (unknown/illegal ids refused; no event touches energy, the
  countdown, integrity or score; uses, spacing and "not in the last seconds" are bounded). This is the slot Gemini will
  choose from in D4.
- **Visuals** `components/doomsday/RiftVisuals.ts`: rift tear shader (dark void, crimson/violet swirl, lensing halo),
  dimensional lightning, cyan stabilizer lattice, pulse/gravity/seal shockwaves, instanced crystal fragments with glow
  and shatter bursts; film grade (vignette + crimson tint as the worlds close). **Audio** `lib/doomsdayAudio.ts`: fully
  procedural Web Audio score and cues (no samples/licences), respects mute/volume.
- **HUD:** countdown, three thin meters (stability, separation, energy), both world integrities, one objective line,
  short transmissions, the dock (3 Doomsday tools + 6 powers). Pause and mute.

### Balance (actual)
Headless (`sandbox/doomsday/balance.ts`, real rules, decisions once per second):

| Player | Ending | Time | Energy left |
|---|---|---|---|
| Idle | collision | 85 s | — |
| Pulse spam | exhausted | 50 s | 5 |
| Gravity only | fusion (time ran out) | 180 s | — |
| Hasty (pulses before the rift settles) | exhausted | 134 s | 5 |
| Patient (pulse-led) | **sealed** | 115 s | 530 |
| Guardian (field + fragments + gravity) | **sealed** | 65 s | 940 |
| Sacrifice (meltdowns on Veyra-Ω) | **sacrifice** | 105 s | 540 |

Real game (dev server, in-page test bot using the same tap handlers; dev-only time warp because the browser pane was
throttled to ~1.5 fps while the app window was not in view):
- At 1900 energy the guardian bot **lost** in the real game twice (exhausted at 150 s with 6× time; collision at 168 s
  with 2× time, rift down to 9 % at 103 s). Real play is harder than the sim (reaction time, tool switching), so energy
  was raised to **2300**; the losing strategies still lose headlessly.
- At 2300 (2× time): **sealed at 103 s, 455 energy left, both worlds 100 %, 3★, score 3,179, "New record"**.
- Idle in the real game: collision at 85 s → collision sequence → "Mission failed · Incursion"; Try again reset energy
  to 2300, both worlds to 100 %, no craters.

### Checks (actual)
- Tests **133/133** (8 files; 22 new in `tests/doomsday.test.ts`: cinematic gate, countdown, approach, collision,
  fusion, gravity, pulse fatigue, stabilizer bounds, fragments spawn/strike/shatter, energy cannot be bypassed,
  independent integrity + sacrifice, sealing, reset, story-event validation ×4, balance ×4, chapters, layout).
  Typecheck 0, lint 0, production build OK (`/doomsday` static).
- Browser (dev): real mouse clicks — pulse on the rift (−45, rift ↓), gravity on Veyra (−70, cooldown), asteroid on
  Veyra-Ω (crater and damage on that world only, other world 100 %), asteroid tap on a fragment on the 375×812 phone
  viewport (shattered, −30, no damage to the world behind it). Cinematic watched at real speed (60 fps measured on the
  title screen). Desktop 1280×800 and phone 375×812 layouts. Free Destruction (crater, no defences) and Conquest
  (saved progress intact, energy charged) still work. Console clean after fixing a duplicate React key.
- Bugs found and fixed during the checks: countdown showed "T+02:59" (shared clock formatter) → own formatter; worlds
  clipped behind the HUD on phones → reframed; additive blending made the rift a hollow ring → dark void; fragment taps
  went to the planet behind → screen-space picking (44 px); duplicate React key; collision panel covered the
  destruction too soon → held 7.5 s.
- Screenshots: `docs/doomsday-screens/` (12).

### Limitations
- Most real-game runs used the dev time warp (throttled pane); one cinematic and the clicks above ran at real speed.
- The **sacrifice ending was verified headlessly and in unit tests only**, not end-to-end in the browser.
- One fixed power level (2) in Doomsday (no intensity picker, to keep the HUD minimal).
- On fragments, the six powers use one shared shatter effect (not their full planet effect).
- The collision is a cinematic approximation: the worlds overlap, flash and break with the existing destruction.
- Two full planet engines run at once: real-phone frame rate not measured. I cannot hear the audio myself — sound
  cues were not listened to, only checked to run without errors.
- No Gemini/RAG yet (D4); story events and transmissions are scripted and labelled. Chapters II–III are locked.
- On phones the power dock scrolls sideways (fade hint on the right edge).

---

## Milestone 2 · Conquest complete — 17 Dec 2026

Checkpoint before starting: Git tag `milestone-1`. Kept: Level 1, destruction engine, six powers, sound, energy fix,
mobile controls, design system. Free Destruction unchanged (no defences there; checked in the browser).

### Built
- **Defence registry + engine** `sandbox/defences.ts` (pure, deterministic, AI-ready). Passives: energy shield,
  adaptive resistance, orbital satellites, shield regeneration. Abilities (duration / cooldown / use limit / visual /
  counter): emergency recharge, heat sink, kinetic deflector. `legalDefenceChoices()` + `applyDefenceChoice()` are the
  only way to use an ability (a future Gemini call proposes an id from that list; anything else is refused).
  Guarantees: no heal action exists; shield ≤ max; regeneration ≤ per-attempt budget; every resistance < 100 %; the core
  meltdown always bypasses the shield. Today a **scripted director** (labelled "Scripted defences" in the HUD) picks.
- **Rules**: the shield absorbs surface damage and is drained by it (freeze ×4 = its weakness, laser ×1.5, meteors ×0.5);
  resistance grows in proportion to the damage a power delivers and fades over time; heat sink cuts laser/meltdown to
  35 % (freeze ends it); deflector bounces rocks even with the shield down; each charged satellite shoots down one
  asteroid (recharges 9 s); a meteor shower shreds the satellite nearest its target; a black hole swallows satellites
  that pass near it; alive satellites speed up regeneration.
- **Engine hooks**: rocks are gated as they reach the defence line (burst at the shield / intercept height, no crater);
  laser beam stops at the shield; black hole and freeze stamp nothing while shielded; planet reducer takes a `scale`
  (0–1, defences can only reduce damage).
- **Worlds**: Level 2 **Cindra** (rust desert, canyon, craters, polar caps, dusty atmosphere) and Level 3 **Nyxara**
  (violet world, bioluminescent fault lines on the night side, luminous rings with the planet's shadow). Procedural,
  seeded maps generated in the browser (no downloads/licences). Rings shatter in the final destruction.
- **3D defence layer** `components/scene/defence/`: cellular shield bubble (ripples on hits, cracks as it weakens,
  cell-by-cell collapse, re-forms from the poles, gold plates for the deflector, tinted by the adapted power), heat-sink
  coolant glow, 4 satellites on orbits (ready light, red interception beam, explosion).
- **HUD (minimal)**: Shield meter, ability chip with seconds left, satellite diamonds, "Scripted" label, resistance ring
  on each toolbar icon, short outcome readout (Absorbed / Intercepted / Deflected / Adapted −x %).
- **Flow**: levels 2–3 available and unlocked by progress; "Next · <planet>" transition with the new world fading in;
  star burst animation; "Campaign complete" screen with Replay / New campaign. Energy: L1 1080, L2 1700, L3 1950.
  Stars: L2 20 % / 8 % left, L3 12 % / 5 %.
- **City hidden** from the public Targets sheet (`NEXT_PUBLIC_SHOW_CITY=1` shows it in a dev build) until its layout is
  independently fictionalised.

### Balance (actual)
Headless playthroughs with the real rules (`sandbox/balance.ts`, scripted test players deciding every 1.4 s of game
time; ignores thermal-shock/steam bonuses, so real play is a little easier):

| Level | Varied (all powers) | Heat route (no rocks) | Kinetic route (no laser/meltdown) | One power only |
|---|---|---|---|---|
| 1 Earth (1080) | win, 540 left | win, 153 | win, 540 | asteroid / freeze lose; others win (L1 is the tutorial level) |
| 2 Cindra (1700) | win, 273 | win, 1 | win, 227 | **all six lose** |
| 3 Nyxara (1950) | win, 89 | win, 42 | win, 139 | **all six lose** |

Real game (dev, built-in browser, in-page test bot `scripts/conquest-bot.js` playing through the same validated
`act()` path at 2× speed): L1 won, 466 left, 31 s, 3★ · L2 won, 381 left, 90 s, 3★ · L3 first tuning (2200 energy) won
with 550 left — too easy (more than L2) → lowered to 1950 → won with 248 left (12.7 %), 113 s, 3★ at the threshold.
Loss in the real game: L2 with asteroids only → energy 0, automatic fail, lives 3 → 2, "Cindra survived."; retry
restored 1700 energy, shield 100 %, resistances cleared, integrity 100, no craters.

### Checks (actual)
- Tests 111/111 (7 files): new `tests/defences.test.ts` (19: registry, shield, bounded regeneration, resistance, ability
  cooldowns/limits/validation, counters, satellites, balance: ≥2 winning strategies per level, every single-power spam
  loses on L2–L3, every level losable, L3 harder than L2, integrity never increases); conquest tests updated.
- Typecheck 0, lint 0, production build OK.
- Browser (dev): shield absorbs (integrity stays 100), 7 freezes collapse it, the next asteroid cuts a crater (98.2);
  scripted recharge after ~6 s (60 %); crater survives the recharge; L3 intercept, satellite kill by meteors, deflector;
  phone viewport 375×812 (status row fixed after an overlap was found); Free Destruction: no defences, Cities hidden,
  no console errors. Screenshots: `docs/milestone2-screens/` (9).

### Deployment
Auto-deploy rule, commit 2f6716f, cached Vercel CLI: `godmode-4w5e8e7q6-harsh-43bb.vercel.app` → Ready, aliased to
godmode-livid.vercel.app. Live check: a new visitor sees Missions 02–03 locked; with progress unlocked in the test
browser (then cleared), Mission 02 loads Cindra with its shield; a real tap → "Shield · Absorbed", shield 91, energy
1680, integrity 100, no console errors.

### Limitations
- Cosmetic: a small dark debris fragment sometimes floats near the lower rim of the shield (seen before the first
  attack too); not investigated yet.
- Defences are scripted rules, not AI (labelled). Gemini integration is the next milestone.
- Balance was tuned with scripted players, not with people yet; human playtests may need small energy changes.
- The L2 "heat route" wins with almost no energy left (hard, but possible).
- Procedural planet maps take ~0.3 s to generate the first time each world is shown (not measured on a phone).
- Desktop dev frame time during heavy L2/L3 combat not measured separately this milestone.

---

## Milestone 1 · Critical fixes — 17 Dec 2026

City-map expansion is frozen (owner/planner decision). Graphics, destruction engine, six powers, sound, design and
mobile controls preserved.

**1. Simultaneous-attack energy bug — fixed.** Cause: `tryRun` checked energy against a React-state copy that only
updates after a render, so several attacks in the same instant all saw the same balance. Fix: Conquest state is a
synchronous store (`cqRef` + `setCq`, every dispatch applies `conquestReducer` immediately). New reducer actions:
`CHARGE` (atomic check-and-deduct; returns the same object when refused) and `REFUND` (an attack whose launch was
refused gets its energy back). Laser per-second drain and the out-of-options check read the same store.
- Unit tests: two same-instant attacks with energy for one → `[true, false]`, 10 left; CHARGE never below zero /
  refused outside an attempt; REFUND capped at the level's energy.
- Real app (dev, built-in browser, Level 1): 60 asteroid calls in one JS tick from 1080 energy → 32 launched, the rest
  refused by the in-flight limit and refunded; spent exactly 960 (32 × 30). Then 60 calls in one tick with 120 left →
  exactly 4 launched, energy 0, "Not enough energy" for the other 56.

**2. Blank planet — reproduced and fixed.** Reproduced by hot-reloading `components/scene/textures.ts`: planet and stars
vanished for a few seconds. Cause: every rebuild of the 3D view (quality switch, returning from the city, hot reload)
re-downloaded and decoded all three Earth maps and drew nothing until they arrived (on a slow phone this can look like a
permanently blank planet). Fix: Earth textures load once per page and are shared (`loadEarthTextures` cache). After the
fix: switching city → Earth showed the full planet 0.8 s later (screenshot). Not verified: a real slow phone network.

**3. Fictional city.** "Bangalore Strike Zone" → **Kalpa Sector**, a fictional Bengaluru-inspired district. All real
names replaced: Aurora Institute, Twin Spires, Orbit Hotel, Loom Works, Lotus Academy, Mirror Lake, West Lake, Banyan
Towers, Spine Road, Ring Road, Old Town, Tamarind Hill and so on. Honest note: the road/lake geometry was originally
sketched from the owner's satellite screenshot; only names changed, the layout is unchanged. Older docs/briefs
(`docs/CHATGPT_BRIEF_BANGALORE_V1.md`, `docs/bangalore-screens/`) are historical records and still use the old names.

**4. No casualty statistics.** The city model has no people. City HUD: **Structure** (% building volume standing),
**Roads** (infrastructure integrity: road/street ground cells, damage from craters, melt, scorch, ice), lower-left
**Damaged x / 12,980** and **Collapsed**. Strike readout: place + "N buildings hit / M collapsed". Earth: the per-country
casualty readout is gone (now region name + strike count); the global Population counter of the planet sim remains.

**5. Environmental sound only.** The crowd-roar noise band (voice-range 380–620 Hz) is replaced with a deep structural
rumble and debris/glass bursts. Kept: horns, sirens, fire brigade, car alarms, news sting. No speech or human sounds
anywhere (searched the audio code).

**Checks (actual):** tests 91/91 (6 files; +3 atomic-energy, +1 no-people city test; city tests updated), typecheck 0,
lint 0, production build OK. Dev browser: asteroid on Aurora Institute → Structure 99.4, Roads 99.0, 152 damaged / 13
collapsed; meteor shower on Twin Spires → "Twin Spires destroyed.", readout "29 buildings hit / 6 collapsed", havoc
sound played (counter), no console errors.

**Deployed** (auto-deploy rule, commit c7b9c8b, cached Vercel CLI): `godmode-bdig0yf5v-harsh-43bb.vercel.app` → Ready,
aliased to godmode-livid.vercel.app. Live check: Targets → Kalpa Sector, a real tap on Aurora Institute → strike card
"149 buildings hit / 12 collapsed", Structure 99.4, Roads 99.0, no console errors.

---

## Bangalore Strike Zone — first playable city — 17 Dec 2026

**Owner request (pasted prompt + Google Maps screenshot of Arekere):** a separate city-scale map centred on Mesa School
of Business with the LV/RJ Twins, Bannerghatta Main Road, Arekere Lake, BDA 80 Feet Road and South City; original
stylised 3D (no Google tiles); selectable alongside Earth; existing powers; reset/re-centre; stop after the first
playable version for review.

**How it's built**
- `sandbox/city/bangaloreLayout.ts` — 2.4 km × 2.4 km zone, origin = Mesa. Anchors (roads, lake, landmarks, South
  City, Shahi Exports, open plot) placed from the owner's screenshot at ≈0.7 m per pixel; everything else (≈13,000
  buildings in 7 districts, local streets, trees) generated deterministically with the area's street directions.
  Not survey-accurate; no map data shipped.
- `sandbox/city/cityModel.ts` — pure destruction state: building health/burn/ice, a 256² ground grid (crater depth,
  scorch, ice, lava). People per building from floor area (≈70 m²/person; sheds/offices by workers): ≈140,600 in the
  zone — an estimate, not census data. Zone integrity = % of building volume standing.
- `sandbox/city/cityFrame.ts` — maps city metres to the game's planet directions, so validateAction / tryRun /
  runAction, the meteor planner, sounds and settings all work unchanged (1 planet radian = 1,600 m).
- `components/city/*` — CityStage implements the same SandboxSceneApi as the planet: instanced buildings (lit windows
  at dusk, fire inside burning buildings, collapse to rubble), canvas-painted base map + damage-driven ground shader
  (craters, laterite soil, scorch, ice, lava), lake shader, trees, Mesa marker, low-text labels, map controls
  (drag pan, pinch/scroll zoom, two-finger/right-drag rotate, re-centre to Mesa), city-scale effects for all six powers.
- SandboxApp: target switch (Earth / Bangalore, Free Destruction only; each keeps its own damage), HUD shows zone
  integrity and estimated people, strike readout names the place, landmark-destroyed toasts, horns/sirens/news sounds,
  reset restores the zone. Targets button now also on phones.

**Measured (dev browser):** asteroid on Mesa → "Mesa School of Business destroyed", ≈1,500 killed, zone 99.4 %;
freeze, meteor shower, laser, black hole and meltdown all fire through the normal path with no console errors;
switching Earth ↔ Bangalore keeps both worlds' damage; phone viewport works.

**Fixed while testing:** a dark plane outside the zone covered every crater (craters looked like flat black discs) — now
cut out around the zone; impact flash whited out the whole city — scaled to the crater; meltdown covered the whole map
— now ~400 m; drei `<Html>` labels caused React unmount errors — replaced by a plain DOM label layer.

**Checks (real):** tests 87/87 (11 new city tests: layout, landmarks, no buildings on the road/lake, coordinate
round-trip, local damage, freeze vs asteroid, reset), typecheck, lint, build.

**Deployed:** `godmode-pj5go8j1p-harsh-43bb.vercel.app` → https://godmode-livid.vercel.app (the `npx vercel` cache wanted a
newer CLI; deployed with the already-cached Vercel CLI 69.2.0, nothing downloaded). Live: Targets → Bangalore Strike Zone
loads; a real tap on Mesa showed "Mesa School of Business destroyed.", integrity 99.4, ≈139 K people left; no console errors.

**Not done / limitations:** no real building footprints (OpenStreetMap could add them — needs a download approval);
Conquest has no city levels; phone frame rate not measured (desktop dev build ~30 ms/frame during a meltdown with
1,400 particles); taps on tall buildings hit the roof, laser drags aim at ground level.

---

## Deeper damage for every power + planet 3× tougher — 16 Dec 2026

**Owner request:** every power should dig deeper and look real; integrity drops too fast — destruction should take a long time.

**Depth (about 2×):** asteroid 0.05 → 0.10 per hit (small meteors 0.016 → 0.035), laser trench 0.031 → 0.055 and
funnel 0.011 → 0.02 per second, black hole basin 0.03 → 0.06, meltdown sinkholes 0.012 → 0.03 (more fractures), freeze now
shatters the crust (fractures + 0.025 sink; it changed nothing before). Core depth cap unchanged (0.30 R).
Measured in the browser: one spot reaches the core after 3 asteroids (0.10 / 0.198 / 0.298 R).

**Integrity:** new `DURABILITY = 3` in `sandbox/registry.ts`; every power's integrity damage and the combo bonuses are
divided by it. An asteroid now costs 1.33 % (was 4 %); about 75 asteroids to destroy Earth (was 25). Conquest energy
×3 (L1 1080, L2 1260, L3 1440) so the balance is unchanged: the balance tests still show asteroids-only loses and
mixed powers win. Population losses are unchanged (they come from the real population grid).

**Ocean craters:** the white "foil" ring on ocean craters was the sea-inflow layer (confirmed by tinting it red); it
is now dark seawater with faint foam; no sea glint inside holes.

**Checks (real):** tests 76/76 (hard-coded old numbers in 9 tests updated to the new values), typecheck, lint, build.
**Deployed:** `godmode-dujm1mvc2-harsh-43bb.vercel.app` → https://godmode-livid.vercel.app. Live real tap: integrity
100 → 98.7 after one asteroid (was → 96), "MALI −5.1 M · 14.5 M left", no console errors.

---

## Voices removed → havoc sounds + breaking-news sting — 16 Dec 2026

**Owner request:** no people shouting ("bachao" etc.); instead car honking, fire brigade, the sounds of havoc, and a
news-reporting sound.

**Done:** `lib/worldVoices.ts` deleted (no speech at all). After a strike on populated land: crowd roar, region-style car
horns (dense in South Asia/Africa/SE Asia), a fire-brigade truck (mechanical wind-up siren + air-horn blasts), a police
siren (US wail or European hi-lo), car alarms on bigger hits. Strikes killing ≥ 2 M people play a synthesised
"breaking news" sting (riser, brass-like chord stabs, timpani roll, teletype ticker), at most every 25 s. Setting
renamed "City sounds and news". Region → traffic style now in `lib/regionSounds.ts`.

**Checks (real):** tests 76/76, typecheck, lint, build. Dev browser: ocean strike → no city sounds; India strike →
havoc + fire truck + news played; speechSynthesis never speaking; no errors. I cannot hear the mix — owner to judge.
**Deployed:** `godmode-p79s6hq28-harsh-43bb.vercel.app` → https://godmode-livid.vercel.app. Live real tap: "UNITED STATES OF
AMERICA −4.3 M", no console errors.
**Owner feedback (16 Dec 2026):** "Sounds good" — havoc sounds + news sting approved.

---

## Real-world population + regional voices — 16 Dec 2026

**Owner request:** realistic regional sound (India: horns + Hindi; USA: English cries; Australia: Australian accent;
Africa: African language; Philippines: Filipino) and real population loss — hitting India removes a proportional share of
India's real population.

**Data (owner approved the download):** Natural Earth 1:110m countries (public domain, 820 KB) → `scripts/build-geo.py`
→ `sandbox/geo/worldGrid.ts` (0.5° country grid, 12 KB encoded, 177 countries). World start = 7,654,092,021 (sum of
`POP_EST`, mostly 2019). Population is spread evenly over each country's land (area-weighted) — not city-accurate.

**Population model** (`sandbox/geo/population.ts`): each strike removes a share of the people under it (full in the inner
half, fading to 0 at 1.6× radius); per-country remaining tracked; reducer uses the real `killed` count; reset restores.
Measured (intensity 2 asteroid): India −190.1 M (14 %), USA −15.3 M (4.6 %), Australia −1.4 M (5.7 %); HUD total
equals grid total. A first tuning killed 672 M Indians with one hit (kill zone reached beyond the visible crater) — fixed.

**Sound:** synthesised city layer per region (crowd roar + dense dual-note car horns / US wail siren / European hi-lo
siren) and spoken cries via the device's Web Speech voices in 30 language profiles mapped by country (Hindi, US/AU/UK
English, Filipino, Swahili, Zulu, Amharic, Mandarin, Japanese, Spanish, Portuguese, French, Arabic, Russian…).
Missing languages fall back to a phonetically close voice or are skipped. New setting: "Voices on the ground".
On this Mac (180 voices): India → hi-IN, USA → en-US, Australia → en-AU, Philippines/Kenya → id-ID fallback,
Nigeria → en-ZA fallback.

**Checks (real):** tests 76/76 (5 new: country lookup India/USA/Australia/Philippines/Nigeria/ocean, proportional loss,
reset), typecheck, lint, build. Browser HUD shows "COUNTRY −killed · remaining left".

**Deployed:** `godmode-9ec5islhq-harsh-43bb.vercel.app` → https://godmode-livid.vercel.app. Live: start population
7.65 B; a real tap on the West African coast showed "GUINEA-BISSAU −181.8 K · 1.7 M left"; no console errors.

**Not verified:** which voices the owner's iPhone has (Filipino/Swahili usually missing → fallback), how the voices sound on
the phone, that speech works in the home-screen app.

---

## Phone sound fix + deep planetary deformation — 16 Dec 2026

**Owner report:** no sound on the phone (saved as a home-screen web app); damage too small — wants deep deformation,
laser that drills deeper over time, black holes that deform a lot, visible core, lava/water flowing out.

**Sound (cause found in code, fix not yet verified on a real iPhone):** audio was unlocked only on `pointerdown`, which iOS
does not accept for starting audio; iPhone's silent switch mutes Web Audio; a home-screen app returning from background
leaves audio "interrupted". Fix in `lib/sandboxAudio.ts` + `SandboxApp`: unlock on touchend/click/keydown, request
`navigator.audioSession.type = "playback"` (Safari 16.4+), start a silent sample inside the first gesture, silent looping
`<audio>` keep-alive on older iOS, resume on return to foreground (`wake()`, never creates audio outside a gesture).

**Deformation:** `MAX_DEPTH` 0.085 → 0.30 R with square-root depth encoding (precision for shallow craters).
Layers by depth: crust → upper mantle → glowing lower mantle → molten outer core → inner core with convection cells.
Laser held on one spot drills ~0.05 R/s at intensity 3 (measured 0.047, 0.099, 0.151, 0.203, 0.245, 0.298 R after 1–6 s)
and widens into a funnel. Black hole erosion ~2.7× deeper and more concentrated. Asteroid crater depth ~2×.
Outflow around deep wounds (8-direction sampling, irregular reach): lava rivers creeping outward over land on cooled basalt;
on ocean, seawater foams and drains into the wound with steam. Gameplay numbers (integrity, energy) unchanged.

**Checks (real):** tests 71/71 (2 new: core depth reached and capped; square-root byte encoding), typecheck, lint, build.
Browser (desktop, localhost): 60 fps with deep wounds on screen; screenshots `docs/deep-damage-screens/`.
Issues found and fixed during tuning: blown-out white core, four-leaf outflow shape (4-direction sampling), outflow skipped
outside already-damaged pixels, ocean misdetected as land, over-busy rock strata.

**Deployed:** `godmode-jeeocrgbp-harsh-43bb.vercel.app` → https://godmode-livid.vercel.app. Live: `/`, `/sandbox`, `/conquest`
→ 200; six real taps on one ocean spot dug a deep crater with molten interior and a foaming water ring; integrity 100 → 76;
no console errors. Screenshot `docs/deep-damage-screens/3-live-six-taps-ocean.jpg`.

**Owner confirmed (16 Dec 2026):** sound now works on his phone (home-screen web app).

**Not verified:** phone GPU performance with the extra outflow sampling.

---

## UI redesign · Apple × mission-control design system — 16 Dec 2026

Visual/UX layer only. Gameplay, damage engine, Conquest rules and tests are unchanged.

**Design system** (`app/globals.css`, Tailwind `components` layer): deep-space black, cool whites, one accent (#4da8ff);
one translucent surface (single blur + hairline, no gradients/borders); mono telemetry labels; white capsule primary button;
44 pt icon buttons; `gm-rise`/`gm-fade` motion with reduced-motion fallback; iOS-style switches and sliders.

**New/changed:** `components/ui/Icon.tsx` (original monoline icon set, replaces all emoji/glyph buttons),
`components/sandbox/PowerIcon.tsx` (six re-illustrated power icons, one light source), `components/ui/{Sheet,PlanetPicker,Telemetry,planets}`,
`PowerDock` (single icon dock replaces the category toolbar; Forge sits at its end), `Tutorial` + `lib/tutorial.ts`
(3 coach marks that advance when the player strikes / changes power), restyled home, HUD (top telemetry, right rail for
camera/time, lower-left mission clock + last-impact coordinates on large screens), settings sheet (graphics moved here),
Power Forge sheet, planet picker, mission briefing with mission path, results screens.
Removed: `PowerToolbar.tsx`, persistent instruction line, "GFX" corner label, HOLD/cost badges, emoji.

**Checks (real):** `npm test` 69/69 · typecheck clean · lint clean · build OK.

**Browser checks (localhost):** desktop home, Free Destruction, laser selection (hint toast, aim/rotate toggle), settings
sheet; phone emulation 375×812: mission briefing, Conquest HUD, a real tap spent ⚡20 and advanced the tutorial; tutorial
step 1→2 advanced on a real tap, 2→3 on a real power change. Screenshots: `docs/ui-redesign-screens/`.

**Issues found and fixed:** custom classes overrode Tailwind utilities (moved into `@layer components`); cramped mobile
telemetry; active aim mode not highlighted. **Seen once (fixed 17 Dec, Milestone 1):** after a dev hot-reload the planet stayed blank until
a normal reload (dev-only; a clean load always drew correctly).

**Deployed (owner said "Yes, deploy"):** Vercel production deployment `godmode-ergfpixy0-harsh-43bb.vercel.app`
→ https://godmode-livid.vercel.app (commit 90e2606, includes Conquest L1). Live checks: `/`, `/sandbox`, `/conquest` → 200,
`/guardian` → 404 (removed); in the browser the new home rendered, Mission 01 began, a real tap spent ⚡20 and dropped
integrity to 96.0, tutorial advanced, no console errors. Screenshot `docs/ui-redesign-screens/7-live-conquest.jpg`.

**Not verified:** real iPhone/Android device, VoiceOver, the planet picker and Forge sheets were not screenshot-checked
this round, owner's visual approval.

---

## Direction change · Guardian removed, Conquest Level 1 — 16 Dec 2026

**Checkpoint:** tag `pre-conquest` (= `guardian-archive`, commit 46aea48) before any change.

**Removed (archived in Git, recoverable):** `/guardian` route, `components/game/*`, `components/ui/*`, Guardian engine
(`engine/{damage,game,practiceOpponent,registry,scoring,types,validation}.ts`), `lib/storage.ts`, practice CHAOS,
the "Defend" category, `tests/engine.test.ts` (26 Guardian-only tests). Kept `engine/rng.ts` (sandbox uses it).
The two "isolation from Guardian" tests were replaced with "isolation from the Conquest campaign layer" tests.

**Added:** `sandbox/conquest.ts` (rules), `lib/conquestProgress.ts` (records), `components/sandbox/ConquestPanels.tsx`,
`app/conquest/page.tsx`, `SandboxApp` `mode` prop, energy costs in the toolbar, new home screen,
`tests/conquest.test.ts` (14 tests). Registry field `siegeEnergyCost` → `energyCost` (values rebalanced).

**Checks (real):** `npm test` 69/69 (4 files) · typecheck clean · lint clean · `npm run build` OK (routes `/`, `/conquest`, `/sandbox`).

**Playtests in the browser (localhost, dev build; actions sent through the same validated path as taps):**
| Run | Strategy | Result |
|---|---|---|
| 1 | 2 real mouse taps, then asteroids only (18 total) | Energy 0, Earth at 28 % → auto **fail**, life 3→2, failure panel |
| 2 | Retry → mix: 3 showers, 4 asteroids, 2 meltdowns, black hole, 5 s laser | **Won** in 46 s, ⚡30 left, **1 star**, 1 908 pts |
| 3 | Replay → freeze / meteor shower / freeze on the same spot (combos) | **Won** in 38 s, ⚡138 left, **3 stars**, 2 965 pts, "new personal best" |
| 4–5 | Two-tap give up twice | lives 2→1→0 → **Campaign over** panel → new campaign restores 3 lives; level 1 stars kept (★★★ shown) |

Also verified: retry restores integrity 100, energy 360 and clears the damage grid; laser drained exactly ⚡4/s
(total spend matched 360→140); "Not enough energy" message; Level 2/3 buttons locked ("coming"); Free Destruction
has no energy, no Conquest UI, AI tab still present.

**Not verified / limitations:** no human playtest yet (the "fun" judgement needs the owner); not tested on a real
phone this round; Levels 2–3 and planetary defences not built; no AI involved anywhere in Conquest; two actions in the
same instant could both pass the affordability check (energy is clamped at 0, so no negative balance). **Fixed 17 Dec (Milestone 1): atomic CHARGE.**
Screenshots: `docs/conquest-screens/`.

---

## Phase 3C · Real-time persistent planetary destruction — 16 Dec 2026

Checkpoint before starting: git tag `pre-phase-3c` (= commit `6511271`).

### Diagnosis: why damage did not feel permanent (found in the code, then fixed)
1. **Changing quality wiped all visual damage.** The stage, and its damage canvas, was rebuilt from scratch, and the app deliberately reset the planet.
2. **Crater detail was lost after the 32nd impact (16 on Low).** Bowl, rim and ejecta lived only in a 32-slot uniform list. Older craters survived only as a soft smudge in the scar canvas, and only at 85% opacity, so ocean and land showed through.
3. **Clouds hid old damage.** Holes were punched only over the newest 32 craters.
4. **The planet stayed a smooth sphere.** There was no geometry deformation at all.
5. **The sandbox never passed integrity to the planet shader** (`health={100}` was hard-coded), so the planet's look never followed lost integrity.
6. **Craters were small for the normal camera:** 0.075 rad for an asteroid.

What was fine: the shader uniforms updated correctly, and the texture orientation matched.

### Built
- **Canonical damage grid (`sandbox/planetDamage.ts`):**
  - A 512×256 equirectangular grid with four permanent channels: signed height, char, fracture and ice. "Crust removed" is derived from depth.
  - Seam-safe (measured in 3D, not UV), works at the poles, and bounded: each stamp touches only nearby cells.
  - Deterministic, never evicts anything, and is quality-independent.
  - Owned by `SandboxApp`, so it survives quality changes and stage rebuilds. Only reset clears it.
- **Renderer:**
  - The grid is uploaded as one reused RGBA8 DataTexture, at most 20 times a second and only when it has changed. No per-attack allocations and no GPU readbacks.
  - **Real geometry:** vertex displacement on a denser sandbox mesh (320×160 High, 192×96 Low; Guardian unchanged). Relief shading comes from the height-map slope.
  - **Layers:** scorched rock *replaces* the Earth texture, so no blue or green shows underneath. Rims are raised, crater floors darkened, and fractures form a crack network.
  - Once the crust is gone, a rocky mantle shows, then a glowing molten interior.
  - The map also punches permanent cloud holes, kills city lights over damage, and thins the atmosphere locally.
  - **Integrity-driven deterioration:** dust and ash tint, glowing cracks, fractured ground charring, a thinner and browner atmosphere, and fading clouds.
- **Live heat lists:** they now hold only temporary heat, flashes and shockwaves, and are compacted once cool. A wrecked planet costs about the same per pixel as a healthy one.
- **Powers:**
  1. **Asteroid:** a cumulative crater with an irregular outline, rim, radial ejecta rays, fractures and patchy ash fallout. Repeated hits deepen it until the crust is removed.
  2. **Meteor shower:** many overlapping small craters; nothing older is lost.
  3. **Laser:** a continuous trench interpolated along the arc between samples, so there are no gaps on fast drags. Depth comes from simulation firing time. It glows while hot and cools to a dark scar.
  4. **Freeze:** permanent ice with pressure ridges and fractures. It never alters height, char or fracture, and structural damage stays visible under the ice. Thermal shock adds visible fractures.
  5. **Black hole:** cumulative tidal erosion on the facing side, down to the mantle and interior.
  6. **Meltdown:** connected fissure walkers stamp permanent fractures that grow across the planet.
- **Destruction:**
  - Eruptions and fragments now come from the most damaged regions, and those regions are torn open further.
  - The remnant keeps every local wound.
  - A rebuilt stage (quality change) shows the remnant directly, without replaying the sequence.
- **Quality toggle:** now *keeps* damage and integrity. It only stops effects in progress (beam, black hole, meltdown, meteors in flight). This changes 3B, where it reset the planet.
- **Debug panel (`/sandbox?debug=1` only):**
  - Damage-map preview (channels or depth), affected, crust-removed, fractured and ice %, max depth, stamps, checksum, FPS, effect counts and mesh resolution.
  - A deterministic sample scenario and a hold-rotation switch.
- **Dev-only browser hooks:** `damage()`, `damageAt()`, `facing()`, `holdSpin()`, `laserAim()`.
- **Gameplay numbers are unchanged.** Damage, population and the destroyed rule are untouched; Guardian does not use the sandbox damage.

### Tests (actual)
| Check | Result |
|---|---|
| `npm test` | **81/81**: the 66 from before + 15 new in `tests/planet-damage.test.ts` |
| typecheck / lint / build | 0 errors / 0 problems / success |

The new tests cover: a healthy start; crater shape; cumulative deepening clamped at max depth; the first crater unchanged after 150 more impacts; determinism; a gap-free fast laser sweep; trench depth that does not depend on frame rate (30 vs 144 samples); freeze never erasing structure; ice melting under a hot impact; erosion removing the crust; the UV seam and poles; reset; more than 32 craters kept; damage surviving a quality change (pending ice baked); and thermal-shock fractures.

`vitest.config.mts` gained the `@/` alias, so tests can import renderer modules.

### Visual acceptance (real screenshots, built-in browser, Apple M4, High quality unless noted; files in `docs/phase3c-screens/`)
The camera and planet orientation were fixed for A–E using the debug "hold rotation" switch. Attacks were sent through the same validated `act()` path the AI will use; the laser was steered through `laserAim`, the same call a pointer drag makes.

| Shot | Result |
|---|---|
| A `A-healthy.jpg` | healthy Earth |
| B `B-one-impact.jpg` | flash, shockwave, molten crater (integrity 96%) |
| C `C-cooled.jpg` | dark burnt bowl with a raised rim, permanent |
| D `D1/D2` | camera turned to the far side and back: crater identical |
| E `E-same-spot-4-hits.jpg` | 4 hits on one spot: crust removed, molten interior (max depth 8.5% R) |
| F `F1/F2` | ~50% (46–51%): crater field under ice (structure visible), laser trench hot then a dark scar |
| G `G1/G2` | ~20%: 27% of the surface affected, 6% crust removed, 31% fractured |
| H `H0–H3` | 6% → instability → climax flash → shattered remnant with local wounds; fragments from damaged regions |
| I `I-after-restore.jpg` | Restore: healthy Earth, damage checksum 0 |
| 115 impacts `J1` | first crater's stored values identical before and after 115 impacts |
| Quality `J2` | High → Low: identical checksum and integrity; same damage visible |
| Mobile `K` | **emulated** 375×812 (Low): damage readable, 60 fps on this Mac |
| Debug `L` | panel with map preview; scenario → 14 stamps, crust 0.3% removed |

**Other checks:**
- **Pause during damage:** integrity, damage stamps and the clock stayed frozen for 2 s; the laser stopped; 3 meteors waited.
- **Reset with black hole, meltdown, meteors and laser active:** 4 s later integrity was 100, the checksum 0, nothing landed and no sound loops were running.
- **Destroyed planet:** attacks rejected; `destroyedAt` set once.
- **Guardian:** full run to victory (2650 on that run's seed); planet renders normally.

### Performance (Apple M4, built-in browser, DPR 2, High + bloom unless noted)
- **Healthy:** 60 fps.
- **Heavily damaged (20%), first version:** 32–36 fps, because the shader looped over up to 75 cooled heat spots per pixel. Fixed with compaction plus shading only where damage exists.
- **After the fix:** destroyed remnant with 140 fragments → 56 fps (slowest frame 27 ms).
- **Phone emulation, Low:** 60 fps.

### Bugs found and fixed during 3C
- A shader variable name clash (`h`).
- A polygonal crater outline (ray pattern).
- Pale rims that read as snow.
- An over-bright molten core.
- Ash stacking into a uniform disk.
- Remnant fissures hiding the local wounds.
- The per-pixel cost of cooled heat spots.

### Deployment
- **16 Dec 2026, deployed** to https://godmode-livid.vercel.app under the owner's new standing auto-deploy rule (saved in CLAUDE.md).
- **Checked live:** `/`, `/sandbox`, `/guardian` and the textures all return 200. On the live `/sandbox`, a real click made an asteroid crater: integrity 96%, a permanent dented crater that stayed in place as the planet rotated, and no console errors.

### Not verified / limitations
- **Not tested on a real phone:** only emulated; phone GPU frame rates are unknown.
- **The laser trail was drawn through the same `laserAim` call a drag uses**, because synthetic pointer events don't reach the 3D canvas and the browser tool's drags are instant. A real slow drag still needs a human check.
- **Aiming uses the undeformed sphere:** deep craters are at most 8.5% of the radius, so the error is small; near the limb, a tap can land a little off.
- **Not real geology:** the planet is not split into meshes and has no volumetric interior. Fragments are pooled chunks, and the "interior" is a shaded layer that shows where the crust is removed.
- **Around 50% integrity the planet still shows mostly healthy surface,** because gameplay damage is unchanged and concentrated where you attack. It becomes extensive at about 20%.
- The live meltdown and low-integrity crack shaders from 3B (orange line network) still dominate at very low integrity.
- The Solar Smash reference screenshot was never received.

---

## Phase 3B · Advanced planetary destruction and cinematic effects — 15 Dec 2026

Reference screenshot: mentioned again but not received, so the design follows the written spec with original visuals.

### Built
- **Shared action registry (`sandbox/registry.ts`):** every power has:
  - an id, targeting, intensity range (1–3), duration limits and deterministic damage rules (per event or per simulation second);
  - an effect mapping, a hint, and a future Planet Siege energy cost.
- **`sandbox/actions.ts`:**
  - `validateAction` rejects anything out of range; it never clamps values silently.
  - A deterministic seeded meteor-shower plan.
  - `SustainTracker`, which turns simulation time into fixed 0.25 s damage quanta, so damage never depends on frame rate.
- **`sandbox/scheduler.ts`:** pending meteors run on simulation time, so they pause, speed up and are cancelled by reset.
- **AI commands:** `sandbox/commands.ts` validates all six powers. Intensity and duration are checked, the laser requires a duration, and non-data input is rejected.
- **One execution path:** `runAction()` in `SandboxApp` is used by taps now and will be used by the AI later. **No AI is implemented or faked.**
- **Reducer additions:**
  - `SUSTAINED` actions.
  - Intensity scaling.
  - `destroyedAt`, which is set once only.
  - Thermal shock: freezing ground that was molten within the last 14 s costs +1 per spot (max 3).
  - Steam blast: a hot impact landing on ice costs +0.5.
- **Powers:**
  1. **Meteor shower:** 6/10/16 meteors at intensity 1/2/3. Each has a random trajectory, size and timing, a burning trail, an explosion and a persistent crater. Damage is 1.2 per meteor. The shower reuses the asteroid engine through a pool of 32 (High) / 20 (Low).
  2. **Laser:**
     - The beam has a white-hot core and a pink glow, plus contact sparks and surface heating.
     - It leaves a molten trail from bounded burn spots (at most about 33 per second, ring buffer of 64/40).
     - Movement is smoothed, and damage counts simulation time only while the beam is on the planet.
     - It stops on release, cancel, a second finger, pause or reset, and after 8 s of holding (overheat).
     - **Attack / Rotate mode:** in Attack mode a one-finger drag aims and camera rotation is off; pinch still zooms.
  3. **Freeze:**
     - Ice spreads over 2.6 s with a sparkling frost front, then becomes permanent (baked into the scar map).
     - Overlapping regions work, and the atmosphere turns blue-white.
     - Hot craters inside the ice are quenched visually, with steam, and in the simulation (thermal shock).
  4. **Black hole:**
     - A dark horizon with a photon ring and a swirling, glowing accretion disk.
     - Matter falls in, is stripped from the planet, and nearby particles and debris are pulled toward it.
     - It leaves tidal scars and lasts a bounded 4–20 s, with only one active at a time.
  5. **Core meltdown:**
     - Lava cracks spread from the tapped point across the whole planet, with molten pools, an orange-red atmosphere, embers and rumble.
     - The planet heats up and then cools, but the cracks persist.
     - Cracks glow more as integrity falls below 35%.
- **Destruction sequence:**
  - Plays once when integrity first hits 0, in four stages: 2.6 s of rising instability with eruptions; a major flash; an expanding shockwave ring and a fragment halo; then a shattered molten remnant with the clouds gone.
  - The overlay offers "Restore planet & destroy again". New attacks are blocked until the planet is restored.
- **Sound (`lib/sandboxAudio.ts`):**
  - Fully procedural Web Audio with no sound files: asteroid whoosh, impact boom, explosion, laser loop, freeze shimmer, black hole drone, meltdown rumble, space ambience, UI clicks and a destruction boom.
  - Sound starts only after the first tap. Reset stops every loop, and pause suspends audio.
- **Settings (⚙):** mute, volume, camera-shake strength, flash brightness and bloom (High only). They are saved in the browser.
- **UI polish:**
  - The selected power is shown with its name, icon and a 1–3 intensity control.
  - Each power has its own targeting hint, and the laser tile has a HOLD badge.
  - Selection animates, and the selected tile glows.
- **Graphics:** subtle UnrealBloom on High quality, using three.js' own passes with no new dependency. Effect shaders are pre-compiled so the first use of a power does not stall a frame.
- **Specular-map 404:** the request is removed. We have no licensed JPG for it, so the shader's ocean mask is used instead. Only the 3 texture files are requested now.

### Tests (actual)
| Check | Result |
|---|---|
| `npm test` | **66/66**: 41 original + 25 new |
| typecheck / lint / build | 0 errors / 0 problems / success |

The 25 new tests cover every power, invalid parameters, continuous damage at 30/60/144 fps, simultaneous effects, pause and 2× speed, reset during active effects, the destroyed planet, Guardian isolation and AI commands.

**2 of the original 41 tests were changed**, because their expectations described 3A, where Black Hole was locked and only Asteroid was offered to the AI:
- Black Hole is now expected to be valid; an unknown power and a destroyed planet are expected to be rejected.
- The AI description is now expected to contain all six powers.

### Browser verification (built-in browser, Apple M4 Mac; mouse plus emulated phone viewport)
| Check | Result |
|---|---|
| Meteor shower (real click) | 10 meteors, 10 impacts, integrity 100 → 88 (10 × 1.2) |
| Laser (real mouse hold-and-drag) | fired for 0.1 s: −0.15% (1.5%/s), 2 burns; **planet did not rotate** |
| Laser (4 s command at intensity 3) | −9.0% (4 × 1.5 × 1.5), 21 burns, stopped itself |
| Freeze on a hot laser scar | −2.5% (1.5 freeze + 1 thermal shock); "Thermal shock ×1" toast shown |
| Freeze (real click) | ice spread from the tap point and stayed attached while the planet rotated |
| Black hole | horizon, photon ring, disk, infalling matter; integrity drained over time; sound loop running |
| Black hole + meltdown together | both drained at once |
| Destruction | 16 asteroids at intensity 3 → 0%; sequence played once and the overlay appeared; new attacks were rejected ("Restore it first"); Restore cleared everything |
| All five powers at once | 5/5 accepted; laser, black hole and meltdown sound loops all running |
| Pause / resume | paused 2 s: integrity and clock frozen, laser stopped, audio suspended. Resumed 1 s: −2.16 (black hole 1.2 + meltdown at low intensity 0.96) |
| Reset with effects active | 3 s later everything was 0, nothing landed afterwards, no sound loops |
| Guardian at `/guardian` | full run to victory (2570) |
| Phone emulation 375×812 | no controls off-screen; Attack/Rotate toggle visible; intensity buttons enlarged to 28×36 px |
| Textures | only the 3 texture files are requested (no 404 any more) |

### Performance (Apple M4, built-in browser)
- **High quality with bloom, all powers active:** 52 fps, slowest frame 27 ms.
- **Low quality, all powers started at once:** 60 fps, slowest frame 21 ms. Before pre-compiling shaders this was 58 fps with a 154 ms first-use hitch.
- Automatic effect reduction stayed at 1.0 (not needed on this machine).

### Bugs found and fixed while testing
1. GLSL reserved word `active` broke the shader → renamed.
2. three.js `Vector4()` defaults its 4th value to 1, which made the untouched planet render as "shattered" → set to zero explicitly.
3. The black hole centre looked white (particles piling up + bloom) → particles are swallowed earlier and fade near the horizon, and the photon ring and bloom were dimmed.
4. The meltdown was white-hot over the whole planet → it now has thin orange-red cracks and darker veined pools.
5. Overlapping meteor flashes and shockwaves washed out the area → they now scale with crater size.
6. Ice looked like a flat sticker and blew out to white over deserts → brightness capped and terrain shows through.
7. Destruction fragments flew at the camera → kept in a halo around the planet.
8. A first-use shader-compile hitch (154 ms) → pre-compiled at load.

### Not verified / limitations
- **Not tested on a real phone or tablet:** touch hold, pinch during attack mode and phone frame rate are only emulated.
- **Sound** was checked only through the audio engine's state (context running, the expected loops active). I cannot hear it, so please listen and judge the mix.
- **No true gravitational lensing:** the black hole uses a camera-facing photon ring that imitates the lensed disk, not a screen-space distortion pass.
- **The planet does not physically break apart:** the destroyed state is a shader remnant plus a pooled fragment halo.
- **Ice is a stylised shader approximation:** heavy overlap can look flat.
- **Sound before the first tap:** a command fired before anyone has tapped the page has no sound (browser audio rule). Real players always tap first.
- Land/ocean classification still uses the day-map colour.
- **Deployed 16 Dec 2026 on the owner's request** (commit `f059015`, tag `phase-3b`) to https://godmode-livid.vercel.app.
  - Verified after deploying: `/`, `/sandbox`, `/guardian` and the textures all return 200.
  - On the live `/sandbox`, a real click launched an asteroid: integrity fell to 96% and population to 7.94 B. No console errors.

---

## Phase 3A · Destruction Sandbox: interface, targeting, persistent asteroid damage — 15 Dec 2026

Scope changed by the owner: Phase 3 is now a real-time **Destruction Sandbox** mode (3A/3B/3C). Guardian vs CHAOS is kept unchanged.
Note: the owner mentioned Solar Smash reference screenshots/video, but none were attached in the session, so the design follows the written spec with original GODMODE visuals.

### Built
- Checkpoint: tag `pre-phase-3` on `38fcb2f` before any change.
- **Routes:** `/` = mode select over the live planet; `/sandbox` = new mode; `/guardian` = existing game (unchanged apart from a home link). `viewportFit: cover` + `env(safe-area-inset-*)` padding for iPhone.
- **Sandbox engine (pure, tested), `sandbox/`:**
  - `registry.ts`: 6 powers with category, interaction (tap/hold), implemented flag, deterministic damage values.
  - `geo.ts`: planet-local direction ↔ UV ↔ lat/lon, matching three.js sphere UVs.
  - `state.ts`: reducer for IMPACT/RESET. Integrity −4 per asteroid; population −2% on land, −0.6% on ocean; destroyed at 0; unlimited actions; invalid actions rejected.
  - `commands.ts`: AI-ready lat/lon command validation and a registry description for a future model. **No AI is implemented.**
- **Direct targeting:** R3F raycast on the surface mesh. Clouds and atmosphere are excluded from raycasts. The hit is converted to planet-local direction + UV. A tap counts only if the pointer moved ≤ 8 px, the press was ≤ 450 ms and no second finger touched (pinch). Drags rotate the camera.
- **Persistent damage (`components/scene/damage/DamageField.ts` + surface shader):**
  - The newest 32 craters (16 on Low) are shader uniforms in planet-local 3D. The shader draws a dark bowl, rim, ejecta, a noise-veined molten core cooling over about 14 s, a brief surface flash and a thin shockwave ring travelling along the surface. It uses angular distance, so there are no UV seams.
  - Every crater is also baked additively into a 2K/1K "scar map" texture (wraps across the seam, widens toward the poles), so damage never disappears even after leaving the live list. Overlaps accumulate.
  - Clouds get holes blasted over live craters (world-space, so it stays aligned while clouds drift).
  - City lights are removed under scars.
- **Effects engine (`components/scene/effects/EffectsEngine.ts`), pooled, imperative, no per-frame React state:**
  - Burning asteroids (deformed rock + glow + ember trail + trajectory line) that track the rotating planet.
  - One-draw-call additive particle system for fire, sparks and trail embers (2,200 High / 700 Low).
  - Instanced debris with radial gravity (140 / 48).
  - Flash sprites, and camera shake applied to the scene root.
  - Automatic emission reduction when the average frame time rises above 26 ms.
  - `reset()` cancels in-flight asteroids (generation counter), so no late impacts. `dispose()` frees GPU resources.
- **Interface:**
  - Full-screen canvas with a floating HUD: home, re-centre camera, pause/resume, speed 0.5×/1×/2×.
  - Planet selector (Earth only, honest "more later") and reset.
  - Integrity bar and Civilization counter.
  - Bottom toolbar with 5 expandable categories and illustrated square tiles (original SVGs). The selected tile has a blue border and glow; locked 3B tiles are labelled.
  - The AI panel says plainly that it is not connected.

### Tests (actual)
| Check | Result |
|---|---|
| `npm test` | **41/41** (26 original + 15 new: coordinates, accumulation, land/ocean, overlaps, clamp/destroyed, invalid actions, reset, Guardian isolation, AI command validation) |
| typecheck / lint | 0 errors / 0 problems |
| `npm run build` | success; static routes `/`, `/sandbox`, `/guardian` |
| Tap Earth → attack at that spot (built-in browser, desktop) | Sahara tap → crater on the Sahara; stored region classified **land** (population 8.10 B → 7.94 B = −2%); coastal tap at lat 8.6°, lon −13.7° classified ocean |
| Drag does not attack | two drags: impacts 1 → 1 |
| Damage stays attached | rotated the camera away to the Americas and back: crater still on the Sahara |
| Concurrent attacks | 5 rapid taps → 5 asteroids in flight at once → 6 impacts total, integrity 76% |
| Reset clears everything | reset with 2 asteroids in flight → 2.5 s later: 0 impacts, 0 craters, 0 particles, 0 debris, integrity 100%, 8.10 B |
| Pause / speed | paused: sim clock advanced 0 s in 1 s; resumed: 1.0 s; speed cycles 0.5×/1×/2× |
| Locked power | tapping Meteor Shower shows "arrives in Phase 3B", selection unchanged |
| Performance (Apple M4 Mac, built-in browser, High) | 60 fps over 3 s with 8 asteroids impacting; worst frame 22 ms; adaptive emission stayed at 1.0 |
| Mobile **emulation** 375×812 | Earth ≈ 88% of width; HUD and toolbar don't cover the planet; tap attack works; category labels shortened to fit |
| Guardian vs CHAOS at `/guardian` | full run with real clicks: victory, 2700 = 925 + 970 + 805 |
| Console | only the known optional specular-map 404 |

Bug found and fixed during testing: React Three Fiber clones scalar shader uniforms, so the crater count and clock stayed at 0 and craters didn't render. Fixed by copying them into the material each frame.

### Not verified / limitations
- **Not tested on a real phone.** Real touch tap vs pinch, and phone frame rate, are unverified (only desktop mouse + emulated viewport).
- No bloom post-processing yet (glow is additive sprites/particles); no sound yet. Both planned for 3B/3C.
- Only Asteroid is playable; the other five powers are visible but locked (3B).
- Craters older than the newest 32 lose their molten detail but keep the baked scar. Scar shapes are approximate near the poles.
- Land/ocean classification uses day-map colour, so it can misjudge coastlines, ice and deserts at edges.
- Phase 3A is **not committed and not deployed** (the public link still shows Phase 2).

---

## Phase 2 · Real-time 3D planet — 15 Dec 2026

### Built
- Git: repo initialised, Phase 1 committed as `e578599`, tagged `phase-1` (no secrets; `.vercel/` and `.env*` ignored). Phase 2 committed as `f84af15`, tagged `phase-2`.
- Packages (exact, compatibility checked first): three 0.187.0, @react-three/fiber 9.8.2 (peer react >=19 <19.4 ✓ with 19.3.1), @react-three/drei 10.7.9 (peer fiber ^9 ✓), @types/three 0.187.0. `npm ls` shows a single copy each of react and three.
- `components/scene/PlanetScene.tsx`: reusable, client-only (`next/dynamic`, `ssr:false`), memoised, display-only scene. It takes `health`, `quality`, `fallback` and `children` (the slot for Phase 3 effects inside the same Canvas).
- `Earth.tsx` + `shaders.ts`: custom surface shader (day map, night city lights only on the dark side, ocean specular glint, warm terminator band, inner Fresnel rim, visual damage tint from engine health), independently rotating cloud shell (alpha map), outer additive back-side Fresnel atmosphere, 23.4° axial tilt, fixed sun direction + directional light.
- `CameraRig.tsx`: smooth intro dolly; responsive framing (planet fills 80% of the limiting dimension, re-frames on resize/orientation); zoom limits; stops auto-motion when the player grabs the camera.
- Drei `OrbitControls` (drag/one-finger rotate, wheel/pinch zoom, damping, no pan) and procedural `Stars`.
- `lib/graphics.ts`: Low/High quality (persisted; default Low on touch/small screens). Low: DPR ≤1.25, 64 segments, 2.5k stars, no MSAA. High: DPR ≤2, 128 segments, 7k stars, MSAA. Also reduced-motion support and WebGL detection (`?webgl=0` forces the fallback for testing).
- Fallback: no WebGL, or a runtime 3D error (error boundary), shows the old CSS planet labelled "2D fallback".
- `textures.ts`: loads `/public/textures/2k_earth_{daymap,nightmap,clouds}.jpg` (+ optional specular .jpg); if a file is missing it generates a procedural placeholder and the screen says so. Textures are disposed on unmount.
- New cinematic layout: planet is the full-bleed hero; thin text HUD on top (no cards); bottom dock with threat readout, compact power grid and Confirm. In play, the scene starts below the HUD so nothing covers the planet. The welcome screen overlays the live planet. Gradient buttons and glass cards removed.
- `ASSET_CREDITS.md` created (CC BY 4.0, Solar System Scope).

### Tests (actual)
| Check | Result |
|---|---|
| `npm test` | 26/26 passed (engine untouched) |
| typecheck / lint | 0 errors / 0 problems (fixed 4 React Compiler `immutability` errors by mutating Three objects through refs/`get()`) |
| `npm run build` | success; 3D chunk 921 KB raw / **243 KB gzip**, loaded client-side only |
| Full game loop on the 3D build (scripted real clicks) | Victory after 12 turns, 910 + 915 + 835 = 2660 ✓ |
| Drag rotate / wheel zoom (desktop, built-in browser) | rotates to night side with city lights; zoom works both ways (zoom speed raised afterwards) |
| Quality toggle | Low: canvas 926×698 for 741×559 CSS px (DPR 1.25) · High: 1482×1118 (DPR 2) · persisted |
| FPS (built-in browser on Apple M4 Mac, desktop) | ~59–60 fps on High and Low |
| WebGL fallback (`?webgl=0`) | 0 canvases, 2D fallback shown, game playable |
| Mobile **emulation** 375×812 | everything fits with no scrolling; HUD overlap fixed; default GFX Low |
| Console | only 404s for the missing texture files; R3F logs a THREE.Clock deprecation warning (library-internal) |

### Not verified / limitations
- Real Solar System Scope maps **installed**: day, night and clouds (2048×1024 each, all served 200 OK). Verified in the browser: real continents, real cloud cover, and North American city lights on the night side. The optional specular map isn't installed, so ocean glint uses a colour-based estimate and the browser logs one harmless 404 for it.
- Not tested on a **real phone**, so touch pinch/rotate on a real device is unverified (emulation only). FPS on phones is unknown.
- No normal/bump map (kept focused). No bloom/post-processing.
- Deployed with owner approval to **https://godmode-livid.vercel.app** (commit `f84af15`, tag `phase-2`). Verified live: page and all 3 textures return 200, 3D canvas renders real Earth, one turn plays correctly; only console error is the optional specular-map 404.

---

## Phase 1 · Foundation — 15 Dec 2026

### Environment found
- macOS 26.6.2, Apple M4. Node v24.20.0, npm 11.19.0, git 2.50.1, Homebrew present. Vercel CLI not installed (not needed yet).
- Parent folder `AI Game/` held earlier unrelated projects (`mockup/`, `mvp-doc/`, `prompt-parkour/`) — left untouched. GODMODE lives in `AI Game/godmode/`.
- No git repository yet (scaffold run with `--disable-git`; git init/commit awaits owner approval).

### Built
- Next.js 16.5.1 + React 19.3.1 + TypeScript 5.9.3 + Tailwind 4.3.3 + Vitest 5.1.2, all **exact-pinned**.
- Scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:watch`.
- Deterministic engine (`engine/`): registry, types, seeded RNG, damage, scoring, validation, labelled practice opponent, pure reducer.
- UI: welcome/instructions, HUD (level, turn, lives, score, best, health/energy bars), threat panel with practice-opponent label, power cards with cost + predicted damage + confirm, Pass, turn breakdown, level complete, life lost/retry, game over, victory, restart, practice high score (localStorage).
- CSS placeholder planet (colour shifts with health; shake on hit; respects reduced motion).
- `.env.example` (placeholders only), `.gitignore` ignores `.env*` except `.env.example`.

### Tests performed (actual results)
| Check | Command | Result |
|---|---|---|
| Unit tests | `npm test` | **26 passed / 26** (Vitest 5.1.2) |
| Types | `npm run typecheck` | 0 errors |
| Lint | `npx eslint .` | 0 problems |
| Production build | `npm run build` | Compiled successfully; `/` prerendered static |
| Dev server | `npm run dev` | Served http://localhost:3000, no server errors in log |
| Browser console | built-in browser pane | 0 errors |

Unit tests cover: both worked examples from blueprint p. 4 (meteor+deflect → 6 dmg, energy 95; solar+heat_control → 8 dmg), no-stacking, 0% unlisted interactions, dual-threat sum, health clamp, repair (incl. cap), energy cap, severity mapping for all 3 levels, 65 combined cap, opponent rules over 200 seeds × all turns, determinism, all validation rejections, invalid command doesn't advance/spend, double submit ignored, scoring formula, life loss + retry at full stats, incomplete points discarded, game over, restart, **greedy strategy wins all 3 levels on 300/300 seeds**, always-Pass loses, registry costs.

### Manual play-through in the browser (driven by Claude via real button clicks)
1. Turn 1 manual: Meteor (low, 18) + Deflect → UI showed 4 damage, health 96, energy 95. Matches engine math (18 × 0.2 = 3.6 → 4).
2. **Losing run** (naive one-power script): cleared L1 and L2, lost two lives on L3 (retried from turn 1 each time), then game over. Final 1340 = 730 + 610 (completed levels only). "New practice best" shown.
3. **Winning run** (script testing every combo via on-screen predicted damage): **Victory**, 2660 = 885 + 940 + 835. Checked L3: 100×5 + 5×59 + 2×20 = 835 ✓.
4. Practice best (2660) still shown after a full page reload ✓.
5. Mobile viewport 375×812 (emulated, not a real phone): layout stacks vertically. Fix applied: confirm bar is now sticky at the bottom on phones; planet shrunk on small screens.
6. Fix applied: Repair was wrongly tagged "Works on this threat"; now shows "Heals if you survive".

### Early deployment (owner-requested, 15 Dec 2026)
- Deployed Phase 1 to Vercel production with the Vercel CLI (`vercel deploy --prod`, team `harsh-43bb`), on the owner's request.
- Production URL: **https://godmode-livid.vercel.app**. Build on Vercel took about 26 s and succeeded.
- Verified: `curl` returned HTTP 200 with no login; in the browser a live turn resolved correctly (Solar 18 + Pass → health 82); 0 console errors.
- No environment variables or secrets exist yet. Free Hobby plan, so nothing was spent. The local `.vercel/` link folder is git-ignored.
- Not yet verified on a real phone.

### Not yet verified / limitations
- Not tested on a **real phone** or by a **human player** — only emulated viewport and scripted clicks.
- CHAOS is a seeded **practice opponent (not AI)**; labelled in UI. Live AI is Phase 4.
- No natural-language input, sound, mute, pause menu, graphics quality or 3D yet (Phases 2–4).
- Balance: a strong strategy wins 100% of seeds; a naive one-power strategy lost on L3. Real human difficulty is unknown until playtesting.
- High score is in localStorage (player-editable, per browser) — as the blueprint allows.
- Dual-threat cap rule (second threat reduced so total = 65) is our interpretation of an ambiguous spec line.
- `npm install` printed an `install-scripts` notice (some package install scripts were not auto-run). Tests, lint and build all work, so nothing needed so far.
