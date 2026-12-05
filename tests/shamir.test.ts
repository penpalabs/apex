import { describe, it, expect } from 'vitest';
import { split, reconstruct, modinv, randomCoefficients, P, type Share } from '../src/web/shamir';

const SECRET = 123;
const shares = split(SECRET, 5, 3, [166, 94]); // fixed coeffs → deterministic

describe('GF(257) arithmetic', () => {
  it('modular inverse', () => {
    expect((modinv(2) * 2) % P).toBe(1);
    expect((modinv(200) * 200) % P).toBe(1);
  });
});

describe('Shamir split / reconstruct', () => {
  it('produces n distinct shares at x = 1..n', () => {
    expect(shares).toHaveLength(5);
    expect(shares.map((s) => s.x)).toEqual([1, 2, 3, 4, 5]);
  });

  it('any k=3 shares reconstruct the secret', () => {
    const subsets = [[0, 1, 2], [0, 2, 4], [1, 3, 4], [2, 3, 4]];
    for (const idx of subsets) {
      const pick = idx.map((i) => shares[i]);
      expect(reconstruct(pick)).toBe(SECRET);
    }
  });

  it('more than k shares still reconstruct correctly', () => {
    expect(reconstruct(shares)).toBe(SECRET); // all 5
    expect(reconstruct(shares.slice(0, 4))).toBe(SECRET);
  });

  it('k−1 shares do NOT reveal the secret (under-determined)', () => {
    // With only 2 of the 3 needed, treating them as a line through (0,?) gives some
    // value, but it is not the secret — every secret remains possible.
    const two: Share[] = [shares[0], shares[1]];
    expect(reconstruct(two)).not.toBe(SECRET);
  });

  it('the secret is recoverable for any byte value', () => {
    for (const s of [0, 1, 42, 200, 255]) {
      const sh = split(s, 4, 2, [77]);
      expect(reconstruct([sh[0], sh[3]])).toBe(s);
    }
  });
});

describe('randomCoefficients', () => {
  it('gives field elements 0..P-1 and reaches both ends', () => {
    const cs = Array.from({ length: 4000 }, () => randomCoefficients(1)[0]);
    expect(cs.every((c) => Number.isInteger(c) && c >= 0 && c <= P - 1)).toBe(true);
    expect(cs).toContain(0);
    expect(cs).toContain(P - 1);
    expect(new Set(cs).size).toBeGreaterThan(200); // ~257 distinct values expected from 4000 draws
    expect(randomCoefficients(0)).toEqual([]);
  });
  it('any k shares built from them reconstruct the secret', () => {
    for (let t = 0; t < 50; t++) {
      const shares = split(200, 5, 3, randomCoefficients(2));
      expect(reconstruct(shares.slice(0, 3))).toBe(200);
      expect(reconstruct(shares.slice(2, 5))).toBe(200);
    }
  });
});

// The secrecy property itself, by brute force over the field with the share equations written out by hand (not via
// split): which secrets are consistent with k−1 shares if the coefficients may take the values in `range`?
describe('k−1 shares reveal nothing only if coefficients range over the whole field', () => {
  const F = [...Array(P).keys()];
  const md = (n: number) => ((n % P) + P) % P;
  // k = 2, share (1, y): y = s + a
  const k2 = (range: Set<number>, y: number) => F.filter((s) => range.has(md(y - s)));
  // k = 3, shares (1, y1), (2, y2): y1 = s + a1 + a2, y2 = s + 2·a1 + 4·a2
  const k3 = (range: Set<number>, y1: number, y2: number) =>
    F.filter((s) => F.some((a1) => { const a2 = md(y1 - s - a1); return range.has(a1) && range.has(a2) && md(s + 2 * a1 + 4 * a2) === y2; }));
  const FULL = new Set(F), NONZERO = new Set(F.slice(1));

  it('the hand-written equations are the ones split uses', () => {
    for (const [s, a1, a2] of [[5, 0, 7], [200, 256, 1], [0, 13, 0]]) {
      expect(split(s, 2, 3, [a1, a2]).map((sh) => sh.y)).toEqual([md(s + a1 + a2), md(s + 2 * a1 + 4 * a2)]);
    }
  });
  it('whole field: every secret is consistent with any k−1 shares (k = 2, 3)', () => {
    for (const y of [0, 42, 256]) expect(k2(FULL, y)).toHaveLength(P);
    for (const [y1, y2] of [[0, 0], [7, 99], [256, 3]]) expect(k3(FULL, y1, y2)).toHaveLength(P);
  });
  it('nonzero-only coefficients leak: one share of a k = 2 split rules out the secret equal to it', () => {
    for (const y of [0, 42, 256]) { expect(k2(NONZERO, y)).toHaveLength(P - 1); expect(k2(NONZERO, y)).not.toContain(y); }
  });
});
