"use client";

// Lets effect layers (children of PlanetScene) reach the planet surface mesh (for planet-local
// coordinates), the shaking scene root and the loaded textures.

import { createContext, useContext, type RefObject } from "react";
import type * as THREE from "three";
import type { EarthTextures } from "./textures";

export interface PlanetContextValue {
  surfaceRef: RefObject<THREE.Mesh | null>;
  rootRef: RefObject<THREE.Group | null>;
  textures: EarthTextures | null;
}

export const PlanetContext = createContext<PlanetContextValue | null>(null);

export function usePlanet(): PlanetContextValue {
  const v = useContext(PlanetContext);
  if (!v) throw new Error("usePlanet must be used inside PlanetScene");
  return v;
}
