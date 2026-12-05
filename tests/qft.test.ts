import { describe, it, expect } from 'vitest';
import { qft, iqft, qftGates, periodic } from '../src/web/qft';
import { apply, basis, probabilities, bloch, GATES, ry, type State } from '../src/web/quantum';
import { mulberry32 } from '../src/web/reservoir';

// Oracle: the DFT computed directly from its definition, y_k = (1/√N) Σ_j e^{2πi·jk/N} x_j.
function dft(s: State, sign = 1): { re: number; im: number }[] {
  const N = s.amp.length;
  return Array.from({ length: N }, (_, k) => s.amp.reduce((acc, a, j) => {
    const t = (sign * 2 * Math.PI * j * k) / N, c = Math.cos(t), sn = Math.sin(t);
    return { re: acc.re + (a.re * c - a.im * sn) / Math.sqrt(N), im: acc.im + (a.re * sn + a.im * c) / Math.sqrt(N) };
  }, { re: 0, im: 0 }));
}
const randomState = (n: number, seed: number): State => {
  const rand = mulberry32(seed);
  let s = basis(n);
  for (let k = 0; k < 4 * n; k++) s = apply(s, k % 3 ? ry(rand() * 6.28) : GATES.T, Math.floor(rand() * n));
  return s;
};
const expectClose = (a: { re: number; im: number }[], b: { re: number; im: number }[]) =>
  a.forEach((x, i) => { expect(x.re).toBeCloseTo(b[i].re, 10); expect(x.im).toBeCloseTo(b[i].im, 10); });

describe('the gate-built QFT is the DFT', () => {
  for (let n = 1; n <= 6; n++) it(`n = ${n}: on random states, and the inverse undoes it`, () => {
    for (const seed of [1, 2, 3]) {
      const s = randomState(n, seed * 10 + n);
      expectClose(qft(s).amp, dft(s));
      expectClose(iqft(s).amp, dft(s, -1));
      expectClose(iqft(qft(s)).amp, s.amp);
    }
  });

  it('uses m Hadamards and m(m−1)/2 rotations (m(m+1)/2 in all) plus ⌊m/2⌋ swaps', () => {
    for (const m of [2, 5, 8]) {
      const g = qftGates(m);
      expect(g.filter((x) => x.kind !== 'SWAP')).toHaveLength((m * (m + 1)) / 2);
      expect(g.filter((x) => x.kind === 'SWAP')).toHaveLength(Math.floor(m / 2));
    }
  });
});

describe('what the QFT does to special inputs', () => {
  it('a basis state becomes a product state: every outcome equally likely, output qubit j on the equator at 2π·x/2^(n−j)', () => {
    const n = 4, x = 11;
    const out = qft(basis(n, x));
    probabilities(out).forEach((p) => expect(p).toBeCloseTo(1 / 16, 12));
    // worked by hand: output qubit j sits at 2π·11/2^(4−j) = 247.5°, 495° = 135°, 990° = 270°, 11π = 180°
    const expected: [number, number][] = [[-0.3826834324, -0.9238795325], [-0.7071067812, 0.7071067812], [0, -1], [-1, 0]];
    for (let j = 0; j < n; j++) {
      const b = bloch(out, j);
      expect(b.z).toBeCloseTo(0, 10);
      expect(b.x).toBeCloseTo(expected[j][0], 9);
      expect(b.y).toBeCloseTo(expected[j][1], 9);
    }
  });

  it('a period-r input puts all probability on multiples of N/r (r dividing N)', () => {
    for (const [n, r, off] of [[5, 4, 1], [6, 8, 3], [4, 2, 0]]) {
      const p = probabilities(qft(periodic(n, r, off)));
      const N = 2 ** n;
      p.forEach((x, y) => (y % (N / r) === 0 ? expect(x).toBeCloseTo(1 / r, 10) : expect(x).toBeCloseTo(0, 10)));
    }
  });
});
