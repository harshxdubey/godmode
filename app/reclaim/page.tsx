import type { Metadata } from "next";
import { ReclaimApp } from "@/components/reclaim/ReclaimApp";

export const metadata: Metadata = { title: "Doomsday: Reclaim — GODMODE" };

export default function ReclaimPage() {
  return <ReclaimApp />;
}
