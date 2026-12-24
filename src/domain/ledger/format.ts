export function formatINR(amount: number, showSign = false): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: abs % 1 !== 0 ? 2 : 0,
  }).format(abs);

  if (showSign) {
    if (amount > 0.005) return `+₹${formatted}`;
    if (amount < -0.005) return `-₹${formatted}`;
  }
  return `₹${formatted}`;
}

export function formatShortDate(dateStr: string): string {
  const isoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
  const midnightUtc = /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/i.test(dateStr);
  const normalized =
    isoDateOnly || midnightUtc ? `${dateStr.slice(0, 10)}T12:00:00` : dateStr;
  const d = new Date(normalized);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
}
