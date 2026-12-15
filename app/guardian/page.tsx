import type { Metadata } from "next";
import { GameApp } from "@/components/game/GameApp";

export const metadata: Metadata = { title: "Guardian vs CHAOS — GODMODE" };

export default function GuardianPage() {
  return <GameApp />;
}
