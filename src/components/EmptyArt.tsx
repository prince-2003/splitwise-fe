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
// The vendored JS is untyped; these describe the parts used here (see hairline/kernel.js).
interface Mounted {
  destroy: () => void;
}
interface Kernel {
  inject: (doc: Document) => void;
  mk: (tag: string, attrs: Record<string, string>, parent: Element) => SVGElement;
  /** Loops an unseen pointer over the stops; yields to a real one and to reduced motion. */
  tour: (stage: HTMLElement, stops: Figure["tour"]) => { stop: () => void };
}
interface Figure {
  name: string;
  range: number[];
  tour: ([number, number] | null)[];
  mount: (
    host: { stage: HTMLElement; svg: SVGElement; read: { textContent: string } },
    value: number
  ) => Mounted;
}
const figures = import.meta.glob<{ default: Figure }>("./hairline/figures/*.js");
const kernel = import.meta.glob<{ default: Kernel }>("./hairline/kernel.js");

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
    let loop: { stop: () => void } | undefined;
    const figure = figures[`./hairline/figures/${FIGURE[kind]}.js`];
    const kernelModule = kernel["./hairline/kernel.js"];
    Promise.all([kernelModule(), figure()])
      .then(([k, f]) => {
        if (dead) return;
        const HL = k.default;
        const fig = f.default;
        HL.inject(document);
        host.setAttribute("data-hairline", fig.name);
        const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, host);
        handle = fig.mount({ stage: host, svg, read: { textContent: "" } }, fig.range[1]);
        // Touch screens have no hover to set the figure moving, so it plays by itself.
        if (window.matchMedia("(hover: none)").matches) loop = HL.tour(host, fig.tour);
      })
      .catch(() => {}); // decorative: a failed chunk just leaves the reserved box empty
    return () => {
      dead = true;
      loop?.stop();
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
