import { type PdfPage, type RGB } from "@/domain/statement/pdf/pdfWriter";
import { C } from "@/domain/statement/layout/theme";

export function roundRect(
  page: PdfPage,
  x: number,
  top: number,
  w: number,
  h: number,
  r: number,
  opts: { fill?: RGB; border?: RGB; borderWidth?: number }
): void {
  page.drawRoundedRect({
    x,
    top,
    width: w,
    height: h,
    radius: r,
    color: opts.fill,
    borderColor: opts.border,
    borderWidth: opts.border ? (opts.borderWidth ?? 0.75) : undefined,
  });
}

/** Splitr mark (see src/components/BrandLogo.tsx), drawn as vectors. `top` is the y of the mark's top edge. */
export function drawLogo(page: PdfPage, x: number, top: number, size: number, onDark: boolean): void {
  const s = size / 32;
  roundRect(page, x, top, size, size, 8 * s, {
    fill: onDark ? C.alabaster : C.obsidian,
  });
  const half = onDark ? C.obsidian : C.alabaster;
  page.drawSvgPath(
    "M9 11.5C9 10.1193 10.1193 9 11.5 9H21.5L17.5 14.5H11.5C10.1193 14.5 9 13.3807 9 12V11.5Z",
    { x, y: top, scale: s, color: half }
  );
  page.drawSvgPath(
    "M23 20.5C23 21.8807 21.8807 23 20.5 23H10.5L14.5 17.5H20.5C21.8807 17.5 23 18.6193 23 20V20.5Z",
    { x, y: top, scale: s, color: half }
  );
  page.drawCircle({
    x: x + 21.25 * s,
    y: top - 11.75 * s,
    size: 2.1 * s,
    color: C.emerald,
  });
}

/** Small right-pointing arrow drawn as lines, so no glyph is needed. Returns its width. */
export function drawArrow(page: PdfPage, x: number, yMid: number, color: RGB, len = 14): number {
  const t = 0.9;
  page.drawLine({ start: { x, y: yMid }, end: { x: x + len, y: yMid }, thickness: t, color });
  page.drawLine({
    start: { x: x + len, y: yMid },
    end: { x: x + len - 3.4, y: yMid + 2.6 },
    thickness: t,
    color,
  });
  page.drawLine({
    start: { x: x + len, y: yMid },
    end: { x: x + len - 3.4, y: yMid - 2.6 },
    thickness: t,
    color,
  });
  return len;
}

// ---------------------------------------------------------------- renderer
