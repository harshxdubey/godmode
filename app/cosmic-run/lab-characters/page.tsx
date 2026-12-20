import { notFound } from "next/navigation";
import { CharacterLabLoader } from "@/components/cosmic/CharacterLabLoader";

// Dev-only Cosmic Run character lab for art review (never served in production builds).
export default function CosmicCharacterLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <CharacterLabLoader />;
}
