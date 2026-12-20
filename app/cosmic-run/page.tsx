import type { Metadata } from "next";
import CosmicRunLoader from "@/components/cosmic/CosmicRunLoader";

export const metadata: Metadata = {
  title: "Cosmic Run — GODMODE",
  description: "A 16-bit cosmic platformer with AI-designed levels.",
};

export default function CosmicRunPage() {
  return <CosmicRunLoader />;
}
