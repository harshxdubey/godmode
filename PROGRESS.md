# GODMODE — Progress Log

Only real, observed evidence goes here. Nothing in this file is simulated.

| Phase | Status | Date |
|---|---|---|
| 1 · Foundation | ✅ Approved (git tag `phase-1`) | 15 Dec 2026 |
| 2 · Basic 3D scene | ✅ Built and tested with real textures; awaiting approval | 15 Dec 2026 |
| 3 · Visual effects | ⏳ Not started | — |
| 4 · Runtime AI + RAG | ⏳ Not started (needs approved provider/model/key) | — |
| 5 · Deploy core | ⏳ Not started (needs approval) | — |
| 6 · User testing | ⏳ Not started | — |
| 7 · Stretch modes | ⏳ Not started | — |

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
