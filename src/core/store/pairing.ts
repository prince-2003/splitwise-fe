/**
 * Shared in-flight state for the account pairing link request. Held in a
 * mutable object so every slice sees (and can reset) the same request.
 */
export const pairing: {
  inFlight: {
    userId: string;
    seq: number;
    promise: Promise<{ url: string; expiresAt: number }>;
  } | null;
  seq: number;
} = { inFlight: null, seq: 0 };

export function clearPairingInFlight() {
  pairing.inFlight = null;
  pairing.seq += 1;
}
