# Asset credits

| File (public/…) | Author / source | Source URL | Licence | Modifications |
|---|---|---|---|---|
| textures/2k_earth_daymap.jpg | Solar System Scope (INOVE) | https://www.solarsystemscope.com/textures/ | CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/ | none |
| textures/2k_earth_nightmap.jpg | Solar System Scope (INOVE) | https://www.solarsystemscope.com/textures/ | CC BY 4.0 | none |
| textures/2k_earth_clouds.jpg | Solar System Scope (INOVE) | https://www.solarsystemscope.com/textures/ | CC BY 4.0 | none (used as alpha map) |
| textures/2k_earth_specular_map.jpg (optional) | Solar System Scope (INOVE) | https://www.solarsystemscope.com/textures/ | CC BY 4.0 | converted from .tif to .jpg with macOS `sips` |

Status (15 Dec 2026): installed from the URL above, unmodified 2048×1024 JPEGs — `2k_earth_daymap.jpg` (463,087 bytes), `2k_earth_nightmap.jpg` (255,287 bytes), `2k_earth_clouds.jpg` (965,676 bytes). Specular map not installed (optional).
A row applies only once that file is present in `public/textures/`. Until then the game uses
procedurally generated placeholder textures (`components/scene/textures.ts`) and says so on screen.

Starfield: procedural (Drei `<Stars>`), no external asset.

## Country borders and population (added 16 Dec 2026)
- **Natural Earth** 1:110m Admin 0 – Countries (`ne_110m_admin_0_countries.geojson`), public domain.
  Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com.
  Source: github.com/nvkelso/natural-earth-vector. Population figures are Natural Earth's `POP_EST`
  (mostly 2019 estimates). Converted by `scripts/build-geo.py` into `sandbox/geo/worldGrid.ts`
  (0.5° country grid); the original file is not shipped.

## City sounds and news sting
- Car horns, fire-brigade sirens and air horns, police sirens, car alarms, crowd roar and the "breaking news" sting are
  all synthesised live with the Web Audio API. No recordings, no speech, nothing AI-generated. (Spoken voices were
  removed on 16 Dec 2026 at the owner's request.)
