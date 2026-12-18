# ChatGPT brief — Reclaim character visual redesign (19 Dec 2026)

**Phase/status:** the character redesign is built and committed on branch `reclaim-characters`. **Not deployed.** The live site is unchanged and waiting on owner approval.

**What changed**
- **Player "Vanguard":** realistic human proportions instead of the chibi astronaut.
  - Look: navy and teal colour blocks, white armour greaves, glowing cyan visor band, shoulder plate, energy pack.
  - Weapon: compact energy SMG.
  - New animations: aim-ready idle, strafing, backpedal and a dodge roll.
- **Sentinel guardians:** heavy imperial androids.
  - Gunmetal armour, red visor slit, no skin showing.
  - Pauldrons, chest reactor, reactor pack, helmet crest and a rifle.
- **Seeker drones:** new hard-surface gunships built in code.
  - Four rotors, red sensor eye.
  - They bank into turns, spin up before attacking, and crash when killed.
- **Warden boss:** a 6.2 m obsidian-and-violet android colossus.
  - Crown of blades, spiked pauldrons, reactor core, arm cannon, overhead slam.
  - The shield aura is kept.
- **Shading:** smooth forms with crisp armour edges, plus a rim light per faction. Hits light the rim instead of washing the body out.
- **Assets and references:** all assets are free CC0 Quaternius models, logged in `ASSET_LICENSES.md`. The owner's reference image was used only as art direction; nothing was copied from it.

**Actual test results**
- 154/154 tests pass. Typecheck, lint and build are clean.
- The production build runs at 60 fps during combat on the owner's M4 MacBook Air (p95 frame 18.6 ms).

**Screenshots:** `docs/reclaim-characters/`, with before shots, real gameplay camera shots and close-ups.

**Limitations**
- These are restyled low-poly bases, not hand-sculpted hero-shooter models. Faces are simple up close.
- The Sentinels and the Warden share one android body.
- There is no dedicated jump animation.

**Next step:** the owner reviews the look locally.
- If approved: deploy it.
- If not: refine further, or choose a higher-fidelity model source (AI-generated or commissioned), which needs the owner's account and approval.
