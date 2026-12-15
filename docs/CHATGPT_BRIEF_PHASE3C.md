GODMODE update — Phase 3C (persistent planetary destruction) built + tested LOCALLY. Committed, tag phase-3c. NOT deployed (live site still = Phase 3B). Waiting for owner's visual approval before Phase 4.

Root causes found: quality toggle wiped visual damage; crater detail lost after 32 impacts; clouds covered old damage; planet stayed a smooth sphere; sandbox never fed integrity to the shader; craters too small.

Built:
- Canonical damage grid (512x256: height, char, fracture, ice; crust removal from depth). Owned by the app → survives quality changes; only Reset clears it. Never evicts. Deterministic.
- Real geometry: vertex displacement on a denser mesh + slope lighting. Scorched rock replaces Earth texture; raised rims; crack networks; exposed mantle then glowing molten interior; cloud holes, city lights off, local atmosphere loss. Integrity-driven ash/dust/thinner atmosphere.
- Powers: asteroid craters deepen with repeat hits; meteor craters overlap; laser carves a gap-free trench (sim-time depth) that cools to a dark scar; freeze = textured permanent ice that never erases structure, thermal shock adds fractures; black hole erodes the facing side to the core; meltdown grows connected permanent fissures.
- Destruction fragments come from the most damaged regions; remnant keeps local wounds.
- Debug panel at /sandbox?debug=1 (map preview, stats, FPS, deterministic scenario, hold rotation).
- Gameplay numbers unchanged.

Tests (actual): 81/81 (66 old + 15 new). Lint, typecheck, build clean. 15 acceptance screenshots A–I + extras in docs/phase3c-screens/. 115 impacts: first crater byte-identical. High→Low: identical damage checksum. Pause/reset during active attacks correct. Guardian still wins.
Perf (M4 Mac): healthy 60 fps; destroyed remnant 56 fps (High+bloom, DPR 2); emulated phone (Low) 60 fps.

Limitations: no real-phone test; laser trail tested via the same aim API a drag uses (not a slow human drag); aiming uses the undeformed sphere (small error near the limb); not real mesh fracturing; ~50% integrity still shows mostly healthy surface (damage is local); 3B meltdown line pattern dominates at very low integrity.

Next (after approval): Phase 4 with Gemini free tier (@google/genai): 1 minimal live test → AI Power Forge → adaptive CHAOS + local RAG → AI challenges. Owner adds GEMINI_API_KEY/GEMINI_MODEL in .env.local + Vercel.
