# ChatGPT brief — voices replaced by havoc sounds + news sting (16 Dec 2026)

**Status:** Done, tested, deployed to https://godmode-livid.vercel.app (auto-deploy rule).

**Changed (owner request)**
- **Removed:** the spoken cries ("bachao", "help" and so on). There is now no speech in the game.
- **New havoc layer** after strikes on populated land, all synthesised:
  - Crowd roar.
  - Car horns: very dense in India and similar regions.
  - A fire brigade truck: wind-up siren plus air-horn blasts.
  - A police siren: US style or European style.
  - Car alarms on bigger hits.
- **News sting:** a strike killing 2 million or more plays a "breaking news" sting (whoosh, brass chord hits, drum roll, teletype ticker), at most once every 25 s.
- **Setting:** "City sounds and news" turns all of this on or off.

**Tests:** 76/76; typecheck, lint and build clean. In the browser:
- An ocean strike played no city sounds.
- An India strike played the havoc sounds, fire truck and news sting.
- Speech never played.

**Not yet confirmed:** how the mix sounds to the owner on his phone.

**Next:** owner listens; then Conquest Level 2.
