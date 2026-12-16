# ChatGPT brief — real population + regional voices (16 Dec 2026)

**Status:** Done, tested, deployed to https://godmode-livid.vercel.app (auto-deploy rule).

**Real population**
- **Data:** Natural Earth country borders and population estimates (public domain; download approved by the owner), built into a compact half-degree world grid.
- **World total:** 7.65 billion at the start, the real sum of the source estimates (mostly 2019).
- **How strikes kill:** a strike removes a share of the real people under it. Hitting India kills Indians in proportion to the area hit.
- **Measured:** one medium asteroid kills about 190 M in India (14%), 15 M in the USA (4.6%) and 1.4 M in Australia (5.7%).
- **HUD:** shows the country, the deaths and how many remain there.
- **Limitation:** population is spread evenly inside each country, not city by city.

**Regional sound**
- **City sounds:** after a strike on a populated place, a synthesised crowd roar plus local traffic: dense car horns (e.g. India), US wail sirens, European hi-lo sirens.
- **Voices:** people cry out in the local language through the device's built-in voices: Hindi in India, US English, Australian English, Filipino, Swahili and many more (30 profiles).
  - If a phone lacks a language, it uses a similar-sounding voice or stays silent.
  - On a Mac, Filipino and Swahili fall back to Indonesian.
- **Setting:** "Voices on the ground" can be turned off.
- No recordings; nothing AI-generated.

**Tests:** 76/76; typecheck, lint and build clean.

**Not yet confirmed:** voices on the owner's iPhone.

**Next:** the owner listens on his phone, then Conquest Level 2.
