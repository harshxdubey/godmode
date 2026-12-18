import type { Metadata } from "next";
import { DoomsdayApp } from "@/components/doomsday/DoomsdayApp";

export const metadata: Metadata = { title: "Doomsday Protocol — GODMODE" };

export default function DoomsdayPage() {
  return <DoomsdayApp />;
}
