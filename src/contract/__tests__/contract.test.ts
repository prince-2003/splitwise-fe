import { describe, expect, it } from "vitest";
import {
  buildCanonicalRequest,
  normalizeSignedPath,
  paiseToRupees,
  rupeesToPaise,
  splitEvenBasisPoints,
  splitEvenPaise,
  CONTRACT_HASH,
} from "@/contract";
import vectors from "@/contract/vectors.json";

describe("shared contract vectors", () => {
  it("builds canonical request strings and matches sha256 body hashes", async () => {
    for (const c of vectors.canonical) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(c.body));
      const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
      expect(hex).toBe(c.bodyHash);
      expect(buildCanonicalRequest({ ...c, bodyHash: hex })).toBe(c.canonical);
    }
  });
  it("normalizes signed paths", () => {
    for (const c of vectors.normalizePath) expect(normalizeSignedPath(c.input)).toBe(c.output);
  });
  it("money conversions and splits", () => {
    for (const c of vectors.rupeesToPaise) expect(rupeesToPaise(c.rupees)).toBe(c.paise);
    for (const c of vectors.paiseToRupees) expect(paiseToRupees(c.paise)).toBe(c.rupees);
    for (const c of vectors.splitEven) expect(splitEvenPaise(c.total, c.count)).toEqual(c.shares);
    for (const c of vectors.splitEvenBasisPoints) expect(splitEvenBasisPoints(c.count)).toEqual(c.shares);
  });
  it("exposes a contract hash", () => {
    expect(CONTRACT_HASH).toMatch(/^[0-9a-f]{64}$/);
  });
});
