import { describe, it, expect } from 'vitest';
import {
  periodFinding, countingDistribution, convergents, periodFromMeasurement, factorsFromPeriod, bruteForcePeriod, sizes, coprimes,
} from '../src/web/shor';
import { modpow } from '../src/web/ntt';
import { norm } from '../src/web/quantum';

describe('continued fractions (expansions worked by hand)', () => {
  it('5/16 = [0; 3, 5] → 0/1, 1/3, 5/16; 85/256 = [0; 3, 85]; 3/8 = [0; 2, 1, 2]', () => {
    expect(convergents(5, 16)).toEqual([[0, 1], [1, 3], [5, 16]]);
    expect(convergents(85, 256)).toEqual([[0, 1], [1, 3], [85, 256]]); // 256 = 3·85 + 1
    expect(convergents(3, 8)).toEqual([[0, 1], [1, 2], [1, 3], [3, 8]]);
  });
});

describe('period finding on the simulator', () => {
  it('N = 15, a = 7: r = 4 divides 2^t, so the peaks are exact: 1/4 at each multiple of 2^t/4', () => {
    const { t } = sizes(15);
    expect(t).toBe(8);
    const p = countingDistribution(periodFinding(15, 7), t);
    p.forEach((x, c) => (c % 64 === 0 ? expect(x).toBeCloseTo(0.25, 10) : expect(x).toBeCloseTo(0, 10)));
  });

  it('the state stays normalised (the controlled multiplications are permutations)', () => {
    expect(norm(periodFinding(21, 2))).toBeCloseTo(1, 10);
  });

  for (const [N, a] of [[15, 2], [15, 7], [15, 11], [21, 2], [21, 5], [21, 13]]) {
    it(`N = ${N}, a = ${a}: one run recovers the brute-force period with probability > 0.3, and r gives the factors`, () => {
      const { t } = sizes(N);
      const r = bruteForcePeriod(N, a);
      const p = countingDistribution(periodFinding(N, a), t);
      const success = p.reduce((acc, x, c) => acc + (periodFromMeasurement(c, t, N, a).r === r ? x : 0), 0);
      expect(success).toBeGreaterThan(0.3);
      // whenever a run returns a period, it is a true period
      p.forEach((x, c) => { const got = periodFromMeasurement(c, t, N, a).r; if (x > 1e-6 && got) expect(modpow(a, got, N)).toBe(1); });
      const f = factorsFromPeriod(N, a, r);
      if (f.factors) expect(f.factors[0] * f.factors[1]).toBe(N);
    });
  }

  it('c = 0 carries no information and never yields a period (no brute-force search in the classical finish)', () => {
    for (const [N, a] of [[15, 7], [21, 2], [21, 5]]) expect(periodFromMeasurement(0, sizes(N).t, N, a).r).toBeNull();
  });

  it('N = 15, a = 7: the peaks 64 and 192 give r = 4 directly, 128 gives the divisor 2 and its multiple 4', () => {
    expect(periodFromMeasurement(64, 8, 15, 7)).toMatchObject({ r: 4, q: 4 });
    expect(periodFromMeasurement(192, 8, 15, 7)).toMatchObject({ r: 4, q: 4 });
    expect(periodFromMeasurement(128, 8, 15, 7)).toMatchObject({ r: 4, q: 2 });
  });

  it('factors 15 = 3·5 and 21 = 3·7', () => {
    expect(factorsFromPeriod(15, 7, bruteForcePeriod(15, 7)).factors).toEqual([3, 5]);
    expect(factorsFromPeriod(21, 2, bruteForcePeriod(21, 2)).factors).toEqual([3, 7]);
  });

  it('reports the bad cases: odd r, and a^(r/2) ≡ −1', () => {
    expect(bruteForcePeriod(21, 4)).toBe(3);
    expect(factorsFromPeriod(21, 4, 3).factors).toBeNull();
    expect(factorsFromPeriod(15, 14, bruteForcePeriod(15, 14)).factors).toBeNull(); // 14 ≡ −1, r = 2
    expect(coprimes(15)).toEqual([2, 4, 7, 8, 11, 13, 14]);
  });
});
