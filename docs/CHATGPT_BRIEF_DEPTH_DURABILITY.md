# ChatGPT brief — deeper damage + tougher planet (16 Dec 2026)

**Status:** Done, tested, deployed to https://godmode-livid.vercel.app (auto-deploy rule).

**Changed (owner request)**
- **Deeper damage for every power (about 2×):**

| Power | Change |
|---|---|
| Asteroid | 0.05 → 0.10 per hit; reaches the core after 3 hits on one spot |
| Small meteors | 0.016 → 0.035 |
| Laser | trench 0.031 → 0.055 per second; funnel 0.011 → 0.02 per second |
| Black hole | basin 0.03 → 0.06 |
| Meltdown | sinkholes 0.012 → 0.03, with more fractures |
| Freeze | now shatters and sinks the crust (it changed no depth before) |

- **Planet is 3× tougher:** a new `DURABILITY = 3` divides all integrity damage. One asteroid now removes 1.33 % (was 4 %), so destroying Earth takes about 75 asteroids instead of 25.
- **Conquest:** energy ×3 (L1 1080 / L2 1260 / L3 1440), so level balance is unchanged. The balance tests still pass: asteroids only loses, mixed powers win.
- **Ocean craters:** fixed a white "crumpled foil" ring. The sea pouring into the hole is now dark water with faint foam.

**Tests:** 76/76; typecheck, lint and build clean. Nine tests had the old numbers hard-coded and were updated.

**Limitations:**
- The depth cap is unchanged (0.30 of the radius), so repeated hits reach the core sooner rather than going deeper.
- Phone frame rate is not measured.

**Next:** owner plays; then Conquest Level 2.
