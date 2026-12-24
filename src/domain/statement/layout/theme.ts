import { rgb, type RGB } from "@/domain/statement/pdf/pdfWriter";

// ---------------------------------------------------------------- palette

const hex = (value: string): RGB => {
  const n = parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export const C = {
  obsidian: hex("#121316"),
  alabaster: hex("#f6f5f0"),
  stone: hex("#e6e4dc"),
  inkSecondary: hex("#464744"),
  inkMuted: hex("#757570"),
  paper2: hex("#efece4"),
  emerald: hex("#0d9458"),
  emeraldTint: hex("#eaf7f0"),
  emeraldBright: hex("#3fc38b"),
  emeraldBorder: hex("#bfe6d1"),
  success: hex("#006d3f"),
  error: hex("#b4281f"),
  errorTint: hex("#fbeceb"),
  errorBorder: hex("#f1c6c2"),
  onDarkMuted: hex("#bdbcb4"),
  white: hex("#ffffff"),
};

// ----------------------------------------------------------------- layout

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;
export const M = 40;
export const CW = PAGE_W - 2 * M;
export const FOOTER_RULE_Y = 42;
export const FOOTER_TEXT_Y = 28;
export const BOTTOM = 58;

// ------------------------------------------------------------- formatting
