"use client";
import dynamic from "next/dynamic";
const CharacterLab = dynamic(() => import("./CharacterLab"), { ssr: false });
export function CharacterLabLoader() {
  return <CharacterLab />;
}
