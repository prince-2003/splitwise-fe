export function buildEvenShareMap(memberIds: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const id of memberIds) {
    map[id] = "1";
  }
  return map;
}

/** One person carries the whole amount; everyone else is left out. */
export function allToOne(memberIds: string[], targetId: string) {
  const included: Record<string, boolean> = {};
  const pct: Record<string, string> = {};
  for (const id of memberIds) {
    included[id] = id === targetId;
    pct[id] = id === targetId ? "100" : "0";
  }
  return { included, pct };
}
