"use client";

import dynamic from "next/dynamic";

// Phaser touches `window` on import: load the whole game client-side only.
const CosmicRunApp = dynamic(() => import("./CosmicRunApp"), {
  ssr: false,
  loading: () => <main className="fixed inset-0 bg-[#0d0b1e]" />,
});

export default function CosmicRunLoader() {
  return <CosmicRunApp />;
}
