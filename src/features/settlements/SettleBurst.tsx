import type { CSSProperties } from "react";

const DOTS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2;
  const reach = i % 2 ? 1 : 0.7;
  return {
    "--dx": `${Math.round(Math.cos(angle) * 150 * reach)}px`,
    "--dy": `${Math.round(Math.sin(angle) * 72 * reach)}px`,
  } as CSSProperties;
});
const TONES = ["bg-emerald", "bg-obsidian", "bg-amber"];

/** One small burst from the middle of the button behind it. */
export function SettleBurst() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-10">
      {DOTS.map((style, i) => (
        <span key={i} style={style} className={`splitr-burst absolute w-2 h-2 rounded-full ${TONES[i % TONES.length]}`} />
      ))}
    </span>
  );
}
