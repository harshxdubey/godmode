# ChatGPT brief — Bangalore Strike Zone, first playable version (17 Dec 2026)

**Status:** First playable city map built, tested and deployed to https://godmode-livid.vercel.app (auto-deploy rule). Stopped here for owner review, as the prompt asked.

**What's in it**
- **Selection:** Free Destruction → Targets button → Cities → "Bangalore Strike Zone". Earth and the city each keep their own damage. Not in Conquest.
- **Map:** a 2.4 km zone centred on Mesa School of Business, with original stylised 3D (no Google tiles or map data).
  - Placed from the owner's screenshot: Bannerghatta Main Road (main spine with a tree-lined median), Arekere Lake, BDA 80 Feet Road, the LV/RJ Twins (two towers), L&T South City towers, Shahi Exports sheds, Hulimavu Main Road and other roads.
  - About 13,000 generated buildings fill the blocks in the area's real street directions.
- **Look:** dusk, a dark cinematic sky, lit windows, a blue Mesa marker and 6 minimal labels. The camera is a tilted top-down view; drag to pan, pinch to zoom, rotate, and re-centre to Mesa.
- **Destruction:** all six powers work at city scale.
  - Asteroids carve molten craters. Buildings collapse to rubble or burn with fire inside.
  - The laser cuts burning trenches, freeze ices buildings and the lake, the black hole hovers and pulls the city up, and the meltdown splits the ground with lava.
  - Roads, parks and terrain take crater and scorch damage too.
- **HUD and sound:**
  - Zone integrity is the % of buildings standing.
  - People is about 140,600, estimated from building floor area (not census data). The strike readout names the place, e.g. "MESA SCHOOL OF BUSINESS −1.5 K".
  - A "… destroyed" toast appears when a landmark falls.
  - Horns, sirens and the news sting play.

**Tests:** 87/87 (11 new city tests); typecheck, lint and build clean. In the browser:
- One asteroid on Mesa destroys it, kills about 1,500 people and leaves the zone 99.4 % intact.
- Every power fires with no errors.
- Switching targets works, and the phone layout works.

**Limitations:**
- Buildings are generated, not real footprints. OpenStreetMap could add real ones, with approval.
- Phone frame rate is not measured.
- No city levels in Conquest yet.

**Next (after owner review):** city-specific destruction details, e.g. real building footprints, collapsing towers, traffic and burning roads.
