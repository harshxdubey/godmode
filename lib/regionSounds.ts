// Which kind of street traffic a country sounds like after a strike (all synthesised in lib/sandboxAudio.ts).
// No speech, no recordings.

import type { CityStyle } from "./sandboxAudio";

const HORNS = "IN PK BD NP LK VN KH TH LA MM ID PH MY EG NG GH KE TZ UG ET SN CI CM IR IQ TR SA YE".split(" ");
const US = "US CA MX".split(" ");

export function cityStyleFor(iso: string, continent: string): CityStyle {
  if (HORNS.includes(iso)) return "horns";
  if (US.includes(iso)) return "us";
  if (continent === "Europe" || continent === "Oceania") return "eu";
  if (continent === "Africa") return "horns";
  return "generic";
}
