import { useEffect, useRef } from "react";

export type EmptyArtKind =
  | "no-groups"
  | "no-expenses"
  | "settled"
  | "no-activity"
  | "no-results"
  | "not-found"
  | "offline";

const FIGURE: Record<EmptyArtKind, string> = {
  "no-groups": "cointray",
  "no-expenses": "plate",
  settled: "coinstacks",
  "no-activity": "deskbell",
  "no-results": "loupe",
  "not-found": "signpost",
  offline: "plug",
};

const ACCENT: Partial<Record<EmptyArtKind, string>> = {
  settled: "var(--color-emerald)",
  offline: "var(--color-amber)",
};

// Each figure and the kernel are separate chunks, fetched only when shown.
const figures = import.meta.glob("./hairline/figures/*.js");
const kernel = import.meta.glob("./hairline/kernel.js");

interface Mounted {
  destroy: () => void;
}

/** Small decorative line illustration for empty and finished states. */
export function EmptyArt({
  kind,
  className = "",
}: {
  kind: EmptyArtKind;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let dead = false;
    let handle: Mounted | undefined;
    const figure = figures[`./hairline/figures/${FIGURE[kind]}.js`];
    const kernelModule = kernel["./hairline/kernel.js"];
    Promise.all([kernelModule(), figure()])
      .then(([k, f]) => {
        if (dead) return;
        // The vendored JS is untyped; see hairline/kernel.js.
        /* eslint-disable @typescript-eslint/no-explicit-any */
        const HL = (k as any).default;
        const fig = (f as any).default;
        /* eslint-enable @typescript-eslint/no-explicit-any */
        HL.inject(document);
        host.setAttribute("data-hairline", fig.name);
        const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, host);
        handle = fig.mount({ stage: host, svg, read: { textContent: "" } }, fig.range[1]);
      })
      .catch(() => {}); // decorative: a failed chunk just leaves the reserved box empty
    return () => {
      dead = true;
      handle?.destroy();
      host.replaceChildren();
      host.removeAttribute("data-hairline");
    };
  }, [kind]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-empty-art={kind}
      className={`mx-auto w-40 aspect-[5/4] [--hairline-plate:var(--plate,var(--color-light-surface-card))] ${className}`}
      style={{ "--hairline-hi": ACCENT[kind] ?? "var(--color-light-on-surface)" } as React.CSSProperties}
    />
  );
}
