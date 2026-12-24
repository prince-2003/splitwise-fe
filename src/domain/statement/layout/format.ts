const INR = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function money(n: number, signed = false): string {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  if (v < 0) return `-₹${INR.format(-v)}`;
  return `${signed && v > 0 ? "+" : ""}₹${INR.format(v)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseYmd(ymd: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function dayMonth(ymd: string): string {
  const p = parseYmd(ymd);
  return p ? `${p.d} ${MONTHS[p.m - 1] ?? ""}` : ymd || "-";
}

export function fullDate(ymd: string): string {
  const p = parseYmd(ymd);
  return p ? `${p.d} ${MONTHS[p.m - 1] ?? ""} ${p.y}` : ymd || "-";
}

export function generatedLabel(d: Date): string {
  const h = d.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h12}:${mm} ${h < 12 ? "am" : "pm"}`;
}

// ------------------------------------------------------------ text engine
