import { describe, it, expect } from 'vitest';
import { flipSign, oracle, diffusion, trace, successProbability, closedForm, bestIterations, uniform } from '../src/web/grover';
import { apply, basis, GATES, type State } from '../src/web/quantum';
import { mulberry32 } from '../src/web/reservoir';

describe('Grover success probability matches the closed form sin²((2k+1)θ)', () => {
  for (const n of [2, 3, 4, 5, 6, 8]) {
    it(`n = ${n}, one and several marked items, every iteration up to past the optimum`, () => {
      for (const marked of [[0], [2 ** n - 1], [1, 2 ** n - 2], [3, 5, 6].filter((t) => t < 2 ** n)]) {
        if (marked.length * 2 > 2 ** n) continue;
        const kMax = bestIterations(n, marked.length) + 2;
        const states = trace(n, marked, kMax);
        for (let k = 0; k <= kMax; k++) {
          const s = states[2 * k].state; // after k full iterations
          expect(successProbability(s, marked)).toBeCloseTo(closedForm(n, marked.length, k), 9);
        }
      }
    });
  }

  it('one marked item in 4 is found with certainty after one iteration; in 256 after 12, with probability > 0.99', () => {
    expect(successProbability(trace(2, [3], 1).at(-1)!.state, [3])).toBeCloseTo(1, 12);
    expect(bestIterations(8, 1)).toBe(12);
    expect(successProbability(trace(8, [77], 12).at(-1)!.state, [77])).toBeGreaterThan(0.99);
  });
});

describe('the gate-built pieces do what they claim', () => {
  const randomState = (n: number, seed: number): State => {
    const rand = mulberry32(seed);
    let s = basis(n);
    for (let k = 0; k < 20; k++) s = apply(s, [GATES.H, GATES.T, GATES.S, GATES.X][k % 4], Math.floor(rand() * n));
    return s;
  };

  it('flipSign negates exactly one amplitude', () => {
    const s = randomState(4, 1);
    for (const t of [0, 5, 15]) {
      const f = flipSign(s, t);
      f.amp.forEach((a, i) => { const sign = i === t ? -1 : 1; expect(a.re).toBeCloseTo(sign * s.amp[i].re, 12); expect(a.im).toBeCloseTo(sign * s.amp[i].im, 12); });
    }
  });

  it('diffusion equals inversion about the mean, 2·mean − a, on random states', () => {
    for (const seed of [2, 3, 4]) {
      const s = randomState(4, seed);
      const mean = s.amp.reduce((m, a) => ({ re: m.re + a.re / 16, im: m.im + a.im / 16 }), { re: 0, im: 0 });
      diffusion(s).amp.forEach((a, i) => { expect(a.re).toBeCloseTo(2 * mean.re - s.amp[i].re, 12); expect(a.im).toBeCloseTo(2 * mean.im - s.amp[i].im, 12); });
    }
  });

  it('the oracle alone changes no probability; the uniform start gives every item 1/N', () => {
    const u = uniform(3);
    expect(successProbability(oracle(u, [2]), [2])).toBeCloseTo(1 / 8, 12);
  });
});
