---
name: game-asset-manager
description: Downloading, licensing, organising and optimising 3D models, textures, HDRIs and sounds. Use when adding any external asset to the repository.
---

# game-asset-manager

## Rules
- Prefer CC0. Verify the licence on the asset's own page before downloading; record every file in `ASSET_LICENSES.md` (file, author, source URL, licence, changes).
- Never use assets ripped from commercial games, paid packs, or anything behind a login without the owner's action.
- Layout: `public/assets/reclaim/{models,textures,hdri,audio}`. Names keep the source name (e.g. `Enemy_Large.glb`).
- Downloads go to a scratch directory first; inspect (`glbinfo`: meshes, skins, animation clip names, texture count) before copying in.
## Known sources that work by script
- Quaternius packs via Poly Pizza bundle pages: GLB at `https://static.poly.pizza/<previewUUID>.glb` (CC0).
- Poly Haven API: `https://api.polyhaven.com/files/<id>` → `dl.polyhaven.org` URLs (CC0).
## Need a human click
- kenney.nl downloads (Download button), quaternius.com Google Drive folders, Mixamo (Adobe login).
