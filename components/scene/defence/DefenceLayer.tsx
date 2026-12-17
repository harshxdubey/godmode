"use client";

// R3F bridge for the Conquest defence visuals: reads the defence state and simulation time through
// getters every frame (no React state per frame) and drives DefenceVisuals.

import { useFrame } from "@react-three/fiber";
import { useEffect, useState } from "react";
import type { DefenceState } from "@/sandbox/defences";
import { usePlanet } from "../PlanetContext";
import type { PlanetKind } from "../planetLooks";
import { DefenceVisuals } from "./DefenceVisuals";

interface Props {
  planet: PlanetKind;
  level: 1 | 2 | 3;
  getDefence: () => DefenceState | null;
  getTime: () => number;
  getDestroyed: () => boolean;
}

export function DefenceLayer({ planet, level, getDefence, getTime, getDestroyed }: Props) {
  const { surfaceRef } = usePlanet();
  const [visuals] = useState(() => new DefenceVisuals(planet, level));
  useEffect(() => () => visuals.dispose(), [visuals]);
  useFrame((_, delta) => {
    visuals.update(getDefence(), getTime(), delta, surfaceRef.current, getDestroyed());
  });
  return <primitive object={visuals.root} />;
}
