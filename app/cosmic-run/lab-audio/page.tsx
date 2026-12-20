import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AudioLab } from "@/components/cosmic/AudioLab";

export const metadata: Metadata = { title: "Cosmic Run — Audio Lab (dev)" };

/** Dev-only test bench for Cosmic Run music and sound effects. */
export default function CosmicAudioLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <AudioLab />;
}
