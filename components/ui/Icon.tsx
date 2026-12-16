// GODMODE interface icons: one original monoline set (24 grid, 1.6 stroke, round caps).
// Interface icons are quiet and white; only the power illustrations carry colour.

export type IconName =
  | "back" | "home" | "recenter" | "pause" | "play" | "settings" | "reset" | "close" | "sound" | "mute"
  | "chevron" | "lock" | "star" | "bolt" | "forge" | "target" | "orbit" | "help" | "flag" | "planet" | "speed";

const PATHS: Record<IconName, React.ReactNode> = {
  back: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  home: <path d="M4 11.2 12 4.5l8 6.7M6.5 9.5V19h11V9.5" />,
  recenter: (
    <>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  pause: <path d="M9 6.5v11M15 6.5v11" />,
  play: <path d="M8.5 6.2v11.6L18 12z" fill="currentColor" strokeLinejoin="round" />,
  settings: (
    <>
      <path d="M5 7.5h8.5M17.5 7.5H19M5 16.5h1.5M10.5 16.5H19" />
      <circle cx="15.5" cy="7.5" r="2" />
      <circle cx="8.5" cy="16.5" r="2" />
    </>
  ),
  reset: <path d="M5.2 9.5A7.2 7.2 0 1 1 5 14.5M5 4.8v4.9h4.9" />,
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  sound: <path d="M4.5 9.5v5h3.2L12 18V6L7.7 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />,
  mute: <path d="M4.5 9.5v5h3.2L12 18V6L7.7 9.5zM16 9.5l5 5M21 9.5l-5 5" />,
  chevron: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  lock: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  star: <path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" fill="currentColor" strokeLinejoin="round" />,
  bolt: <path d="M13 3 5.5 13.5H12l-1 7.5L18.5 10.5H12z" fill="currentColor" strokeLinejoin="round" />,
  forge: (
    <>
      <path d="M12 3.5c.6 3.6 1.9 4.9 5.5 5.5-3.6.6-4.9 1.9-5.5 5.5-.6-3.6-1.9-4.9-5.5-5.5 3.6-.6 4.9-1.9 5.5-5.5z" />
      <path d="M18 15c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5z" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
    </>
  ),
  orbit: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-25 12 12)" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.9v.4" />
      <circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  flag: <path d="M6 20.5V4.5M6 5h10.5l-2 3.5 2 3.5H6" />,
  planet: (
    <>
      <circle cx="12" cy="12" r="6" />
      <path d="M3.2 15.4c-1 1.9 3.3 2.3 8.9.4s9.5-4.8 8.7-6.6c-.3-.7-1.4-1-3-1" />
    </>
  ),
  speed: <path d="M5 7.5 10.5 12 5 16.5M12.5 7.5 18 12l-5.5 4.5" />,
};

export function Icon({ name, size = 22, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {PATHS[name]}
    </svg>
  );
}
