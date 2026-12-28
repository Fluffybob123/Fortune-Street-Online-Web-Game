/**
 * Seeded random generator (mulberry32). Every random choice in the engine goes through here.
 * This file deliberately uses no unseeded random source, crypto, or platform APIs.
 */
export type RngHolder = { rngState: number };

export function normalizeSeed(seed: number): number {
  return seed >>> 0;
}

export function nextRandom(holder: RngHolder): number {
  holder.rngState = (holder.rngState + 0x6d2b79f5) >>> 0;
  let t = holder.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomInt(holder: RngHolder, maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error("randomInt requires a positive integer bound");
  }
  return Math.floor(nextRandom(holder) * maxExclusive);
}

export function shuffled<T>(items: readonly T[], holder: RngHolder): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(holder, i + 1);
    const tmp = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = tmp;
  }
  return copy;
}
