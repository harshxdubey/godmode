// Planet catalogue for selection screens. Earth facts are real (NASA planetary fact sheet);
// the two campaign worlds are fictional and not built yet.

export interface PlanetEntry {
  id: "earth" | "mars_like" | "alien";
  name: string;
  available: boolean;
  /** CSS paint for the small sphere thumbnail. */
  swatch: string;
  stats: { label: string; value: string; unit?: string }[];
}

export const PLANETS: PlanetEntry[] = [
  {
    id: "earth",
    name: "Earth",
    available: true,
    swatch: "radial-gradient(circle at 32% 30%, #9fd0ff 0%, #2f6fb4 38%, #12355c 70%, #050b16 100%)",
    stats: [
      { label: "Radius", value: "6,371", unit: "km" },
      { label: "Gravity", value: "9.81", unit: "m/s²" },
      { label: "Day", value: "23h 56m" },
    ],
  },
  {
    id: "mars_like",
    name: "Red World",
    available: false,
    swatch: "radial-gradient(circle at 32% 30%, #f3b08a 0%, #b8532c 40%, #5a2010 72%, #140604 100%)",
    stats: [{ label: "Status", value: "Shielded" }],
  },
  {
    id: "alien",
    name: "Immortal World",
    available: false,
    swatch: "radial-gradient(circle at 32% 30%, #c9f5e4 0%, #3aa68a 38%, #154c48 70%, #04110f 100%)",
    stats: [{ label: "Status", value: "Regenerating" }],
  },
];

export interface CityEntry {
  id: "bangalore";
  name: string;
  swatch: string;
  stats: { label: string; value: string; unit?: string }[];
}

/** City-scale targets (Free Destruction). Layout inspired by the real area; not survey-accurate. */
export const CITIES: CityEntry[] = [
  {
    id: "bangalore",
    name: "Bangalore Strike Zone",
    swatch: "linear-gradient(145deg, #1b2230 0%, #2b3442 45%, #4da8ff 140%)",
    stats: [
      { label: "Centre", value: "Mesa School of Business" },
      { label: "Zone", value: "2.4", unit: "km" },
    ],
  },
];
