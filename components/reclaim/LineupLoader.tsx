"use client";
import dynamic from "next/dynamic";
const Lineup = dynamic(() => import("./Lineup"), { ssr: false });
export function LineupLoader() {
  return <Lineup />;
}
