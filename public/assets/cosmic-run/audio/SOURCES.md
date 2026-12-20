# Cosmic Run — sampled audio sources

All music in Cosmic Run and most sound effects are synthesised at runtime by `lib/cosmicAudio.ts`
(original compositions, Web Audio API). Only the five short files below are recorded samples. Each has a
synthesised fallback that plays until the sample has decoded (or if decoding fails).

All five files are **CC0 by Kenney (kenney.nl), via Kenney's OpenGameArt upload**. Attribution is not required but is given here.

| File in this folder | Original file name | Pack | Used for (SfxId) | Size |
| --- | --- | --- | --- | --- |
| `ui-click.ogg` | `Audio/click_001.ogg` | Kenney "Interface Sounds" (1.0) | `click` | 4,876 B |
| `ui-select.ogg` | `Audio/select_001.ogg` | Kenney "Interface Sounds" (1.0) | `select` | 5,468 B |
| `ui-back.ogg` | `Audio/back_001.ogg` | Kenney "Interface Sounds" (1.0) | `back` | 6,997 B |
| `portal-warp.mp3` | `phaseJump1.mp3` | Kenney "63 Digital Sound Effects (lasers, phasers, space etc.)" | `portal` | 15,357 B |
| `powerup-activate.mp3` | `powerUp2.mp3` | Kenney "63 Digital Sound Effects (lasers, phasers, space etc.)" | `powerupActivate` | 7,769 B |

Total: 40,467 bytes.

Licence: CC0 1.0 Universal (public domain dedication) — https://creativecommons.org/publicdomain/zero/1.0/
