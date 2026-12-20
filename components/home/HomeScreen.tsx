"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { PLANETS } from "@/components/ui/planets";
import { Readout } from "@/components/ui/Telemetry";
import { useConquestProgress } from "@/lib/conquestProgress";
import { useQuality } from "@/lib/graphics";
import { LEVEL_IDS } from "@/sandbox/conquest";

const PlanetScene = dynamic(() => import("@/components/scene/PlanetScene"), { ssr: false });

/** The planet is the interface. Three ways in, nothing else. */
export function HomeScreen() {
  const quality = useQuality();
  const progress = useConquestProgress();
  const stars = LEVEL_IDS.reduce((n, id) => n + (progress.records[id]?.bestStars ?? 0), 0);
  const earth = PLANETS[0];

  return (
    <main className="gm-app fixed inset-0 overflow-hidden bg-[var(--gm-bg)] text-[var(--gm-text)]">
      <div className="gm-fade absolute inset-0">
        <PlanetScene health={100} quality={quality} fill={0.82} fallback={null} />
      </div>
      {/* a single quiet vignette so type stays legible over the planet */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgb(1_2_5/0.75)_100%)]" />

      {/* top: identity + target telemetry */}
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-6 pt-[max(20px,env(safe-area-inset-top))] sm:px-10 sm:pt-8">
        <div className="gm-rise">
          <h1 className="text-[15px] font-light tracking-[0.5em] text-white">GODMODE</h1>
        </div>
        <div className="gm-rise hidden gap-8 sm:flex" style={{ animationDelay: "120ms" }}>
          <Readout label="Target" value={earth.name.toUpperCase()} />
          {earth.stats.map((s) => (
            <Readout key={s.label} label={s.label} value={s.value} unit={s.unit} />
          ))}
        </div>
      </header>

      {/* bottom: thumb zone */}
      <nav
        className="absolute inset-x-0 bottom-0 flex flex-col gap-2 px-6 pb-[max(28px,env(safe-area-inset-bottom))] sm:left-10 sm:right-auto sm:w-[360px] sm:px-0 sm:pb-12"
        aria-label="Game modes"
      >
        <Link
          href="/doomsday"
          className="dd-home gm-focus gm-rise relative flex min-h-[68px] items-center justify-between overflow-hidden rounded-[22px] px-6 text-white transition active:scale-[0.98]"
          style={{ animationDelay: "120ms" }}
        >
          <span className="flex flex-col items-start gap-1">
            <span className="text-[9px] tracking-[0.34em] text-[#ff8aa0]/80">NEW · STORY</span>
            <span className="text-[15px] font-light tracking-[0.22em]">DOOMSDAY PROTOCOL</span>
          </span>
          <Icon name="chevron" size={18} className="text-white/70" />
        </Link>
        <Link
          href="/reclaim"
          className="rc-home gm-focus gm-rise relative flex min-h-[60px] items-center justify-between overflow-hidden rounded-[22px] px-6 text-white transition active:scale-[0.98]"
          style={{ animationDelay: "160ms" }}
        >
          <span className="flex flex-col items-start gap-1">
            <span className="text-[9px] tracking-[0.34em] text-[#ffc56e]/80">NEW · CAMPAIGN</span>
            <span className="text-[14px] font-light tracking-[0.22em]">DOOMSDAY: RECLAIM</span>
          </span>
          <Icon name="chevron" size={18} className="text-white/70" />
        </Link>
        <Link
          href="/cosmic-run"
          className="gm-focus gm-rise relative flex min-h-[60px] items-center justify-between overflow-hidden rounded-[22px] px-6 text-white transition active:scale-[0.98]"
          style={{ animationDelay: "180ms", background: "linear-gradient(100deg, #2b1d5c 0%, #5a2f8a 55%, #c2552a 100%)" }}
        >
          <span className="flex flex-col items-start gap-1">
            <span className="text-[9px] tracking-[0.34em] text-[#ffd66b]/85">NEW · PLATFORMER · AI LEVELS</span>
            <span className="text-[14px] font-light tracking-[0.22em]">COSMIC RUN</span>
          </span>
          <Icon name="chevron" size={18} className="text-white/70" />
        </Link>
        <Link href="/conquest" className="gm-primary gm-focus gm-rise justify-between" style={{ animationDelay: "200ms" }}>
          <span>Conquest</span>
          <span className="flex items-center gap-3">
            {stars > 0 && (
              <span className="flex items-center gap-1 font-mono text-[12px] font-normal text-black/55">
                <Icon name="star" size={12} />
                {stars}/{LEVEL_IDS.length * 3}
              </span>
            )}
            <Icon name="chevron" size={18} />
          </span>
        </Link>
        <Link
          href="/sandbox"
          className="gm-surface gm-focus gm-rise flex min-h-12 items-center justify-between rounded-full px-7 text-[15px] text-white transition active:scale-[0.97]"
          style={{ animationDelay: "280ms" }}
        >
          <span>Free Destruction</span>
          <Icon name="chevron" size={18} className="text-[var(--gm-faint)]" />
        </Link>
      </nav>
    </main>
  );
}
