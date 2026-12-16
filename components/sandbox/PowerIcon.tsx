// Original illustrated power icons (no third-party art). One visual language: a single light source
// from the upper left, physically motivated colour (heat = warm, cold = cyan), soft emission glow.

import { useId } from "react";
import type { SandboxPowerId } from "@/sandbox/registry";

export function PowerIcon({ id, className = "h-9 w-9" }: { id: SandboxPowerId; className?: string }) {
  const u = useId().replace(/:/g, "");
  const g = (n: string) => `${n}-${u}`;
  const url = (n: string) => `url(#${g(n)})`;
  const common = { className, viewBox: "0 0 48 48", "aria-hidden": true, fill: "none" } as const;

  switch (id) {
    case "asteroid":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={g("trail")} x1="4" y1="6" x2="27" y2="26" gradientUnits="userSpaceOnUse">
              <stop stopColor="#ff7a2e" stopOpacity="0" />
              <stop offset="0.75" stopColor="#ffb066" stopOpacity="0.85" />
              <stop offset="1" stopColor="#fff3dc" />
            </linearGradient>
            <radialGradient id={g("rock")} cx="0.35" cy="0.3" r="0.8">
              <stop stopColor="#b9a998" />
              <stop offset="0.55" stopColor="#6d5f53" />
              <stop offset="1" stopColor="#241d18" />
            </radialGradient>
          </defs>
          <path d="M5 7 26 22l-3.5 4.5z" fill={url("trail")} />
          <path d="M10 4.5 28.5 19.5 26 22z" fill={url("trail")} opacity="0.45" />
          <path d="M27 21.5c2.6-3.2 7.8-4 11.4-1.6 3.6 2.4 4.6 7.6 2.4 11.3-2.2 3.8-7.2 5.6-11.2 3.9-4-1.6-6-5.6-5.2-9.2.4-1.6 1.4-3.2 2.6-4.4z" fill={url("rock")} />
          <circle cx="35.5" cy="29.5" r="2.3" fill="#2b231d" opacity="0.75" />
          <circle cx="31" cy="25.5" r="1.2" fill="#2b231d" opacity="0.6" />
          <circle cx="38.6" cy="24.5" r="0.9" fill="#2b231d" opacity="0.6" />
          <path d="M27.4 22.6c1.6-1.8 4-2.8 6.4-2.6" stroke="#fff3dc" strokeWidth="1" strokeLinecap="round" opacity="0.7" />
        </svg>
      );

    case "meteor_shower":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={g("streak")} x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#ff7a2e" stopOpacity="0" />
              <stop offset="1" stopColor="#ffd9a8" />
            </linearGradient>
          </defs>
          {[
            [4, 9, 20, 25, 2.6],
            [17, 4, 35, 22, 3],
            [10, 22, 22, 34, 2],
            [26, 21, 41, 36, 2.4],
          ].map(([x1, y1, x2, y2, r], i) => (
            <g key={i}>
              <path d={`M${x1} ${y1} L${x2} ${y2}`} stroke={url("streak")} strokeWidth={r * 0.9} strokeLinecap="round" />
              <circle cx={x2} cy={y2} r={r * 1.6} fill="#ff9a4a" opacity="0.25" />
              <circle cx={x2} cy={y2} r={r * 0.75} fill="#fff6e6" />
            </g>
          ))}
        </svg>
      );

    case "laser":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={g("beam")} x1="24" y1="3" x2="24" y2="38" gradientUnits="userSpaceOnUse">
              <stop stopColor="#ff3d71" stopOpacity="0.1" />
              <stop offset="1" stopColor="#ff3d71" />
            </linearGradient>
            <radialGradient id={g("hit")} cx="0.5" cy="0.5" r="0.5">
              <stop stopColor="#fff" />
              <stop offset="0.3" stopColor="#ff8aa6" />
              <stop offset="1" stopColor="#ff3d71" stopOpacity="0" />
            </radialGradient>
          </defs>
          <path d="M6 42c5-3.6 11.2-5.4 18-5.4S37 38.4 42 42" stroke="#9aa6b8" strokeWidth="1.4" strokeLinecap="round" opacity="0.5" />
          <rect x="20.5" y="3" width="7" height="35" rx="3.5" fill={url("beam")} opacity="0.55" />
          <rect x="22.8" y="3" width="2.4" height="35" rx="1.2" fill="#ffe8ee" />
          <ellipse cx="24" cy="37.5" rx="9" ry="4.5" fill={url("hit")} />
        </svg>
      );

    case "freeze":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={g("ice")} x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
              <stop stopColor="#e9fbff" />
              <stop offset="1" stopColor="#5cc8ff" />
            </linearGradient>
          </defs>
          <g stroke={url("ice")} strokeWidth="2" strokeLinecap="round">
            {[0, 60, 120].map((a) => (
              <g key={a} transform={`rotate(${a} 24 24)`}>
                <path d="M24 5v38" />
                <path d="M19.5 9.5 24 13l4.5-3.5M19.5 38.5 24 35l4.5 3.5" strokeWidth="1.6" />
                <path d="M21 17.5 24 20l3-2.5M21 30.5 24 28l3 2.5" strokeWidth="1.2" opacity="0.7" />
              </g>
            ))}
          </g>
          <path d="m24 19.5 3.9 2.25v4.5L24 28.5l-3.9-2.25v-4.5z" fill="#dff7ff" opacity="0.9" />
        </svg>
      );

    case "black_hole":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={g("disk")} x1="3" y1="24" x2="45" y2="24" gradientUnits="userSpaceOnUse">
              <stop stopColor="#ff6a1a" stopOpacity="0.35" />
              <stop offset="0.35" stopColor="#ffb066" />
              <stop offset="0.55" stopColor="#fff1d6" />
              <stop offset="1" stopColor="#ff6a1a" stopOpacity="0.5" />
            </linearGradient>
            <radialGradient id={g("lens")} cx="0.5" cy="0.5" r="0.5">
              <stop offset="0.6" stopColor="#ffb066" stopOpacity="0" />
              <stop offset="0.8" stopColor="#ffcf99" stopOpacity="0.7" />
              <stop offset="1" stopColor="#ffb066" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="24" cy="24" r="13.5" fill={url("lens")} />
          <path d="M3.5 25.5c0-3.4 9.2-6.6 20.5-6.6s20.5 3.2 20.5 6.6" stroke={url("disk")} strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
          <circle cx="24" cy="24" r="8.6" fill="#000" />
          <circle cx="24" cy="24" r="8.6" stroke="#ffe3bd" strokeWidth="0.9" opacity="0.9" />
          <path d="M3.5 25.5c0 3.4 9.2 6.2 20.5 6.2s20.5-2.8 20.5-6.2" stroke={url("disk")} strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case "core_meltdown":
      return (
        <svg {...common}>
          <defs>
            <radialGradient id={g("crust")} cx="0.35" cy="0.3" r="0.85">
              <stop stopColor="#4a7fb0" />
              <stop offset="0.6" stopColor="#1d3a5a" />
              <stop offset="1" stopColor="#0a1524" />
            </radialGradient>
            <radialGradient id={g("core")} cx="0" cy="1" r="1">
              <stop stopColor="#fff4d6" />
              <stop offset="0.35" stopColor="#ffb347" />
              <stop offset="0.7" stopColor="#ff5a1a" />
              <stop offset="1" stopColor="#7a1d08" />
            </radialGradient>
          </defs>
          <circle cx="24" cy="24" r="18" fill={url("crust")} />
          {/* cutaway wedge revealing mantle and molten core */}
          <path d="M24 24V6a18 18 0 0 1 18 18z" fill="#05070c" />
          <path d="M24 24V8.5A15.5 15.5 0 0 1 39.5 24z" fill={url("core")} />
          <path d="M24 24v-7a7 7 0 0 1 7 7z" fill="#fff4d6" opacity="0.9" />
          <path d="M14 30.5l3-2.6 1.6 2.4 3.2-1.8" stroke="#ff9a4a" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
          <circle cx="24" cy="24" r="18" stroke="#fff" strokeOpacity="0.12" />
        </svg>
      );
  }
}
