import { describe, it, expect } from 'vitest';
import {
  GATES, basis, apply, cnot, swap, measure, sample, bloch, probabilities, probOne, norm, run, rx, ry, rz, phase, c, ket,
  type Gate2, type State, type C,
} from '../src/web/quantum';
import { mulberry32 } from '../src/web/reservoir';

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;
const sameState = (s: State, amps: [number, number][]) =>
  s.amp.every((a, i) => close(a.re, amps[i][0]) && close(a.im, amps[i][1]));
const R = Math.SQRT1_2;

// ---- independent reference: dense matrices built with Kronecker products, written without the simulator ----
type M = C[][];
const madd = (s: C, x: C, y: C): C => c(s.re + x.re * y.re - x.im * y.im, s.im + x.re * y.im + x.im * y.re); // s + x·y
const mm = (a: M, b: M): M => a.map((row) => b[0].map((_, j) => row.reduce((s, x, k) => madd(s, x, b[k][j]), c(0))));
const kron = (a: M, b: M): M => a.flatMap((ra) => b.map((rb) => ra.flatMap((x) => rb.map((y) => ({ re: x.re * y.re - x.im * y.im, im: x.re * y.im + x.im * y.re })))));
const eye = (d: number): M => Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => c(i === j ? 1 : 0)));
const m2 = (g: Gate2): M => [[g[0], g[1]], [g[2], g[3]]];
/** U on qubit t of n (qubit 0 = least significant): I ⊗ … ⊗ U ⊗ … ⊗ I with the highest qubit leftmost. */
const lift = (g: Gate2, t: number, n: number): M => { let m: M = [[c(1)]]; for (let q = n - 1; q >= 0; q--) m = kron(m, q === t ? m2(g) : eye(2)); return m; };
/** CNOT as a permutation matrix: flips the target bit of every basis state whose control bit is 1. */
const cnotM = (ctl: number, tgt: number, n: number): M => {
  const d = 2 ** n; const m = Array.from({ length: d }, () => Array.from({ length: d }, () => c(0)));
  for (let i = 0; i < d; i++) m[(i >> ctl & 1) ? i ^ (1 << tgt) : i][i] = c(1);
  return m;
};
const applyM = (m: M, s: C[]): C[] => mm(m, s.map((x) => [x])).map((r) => r[0]);

describe('agrees with a dense-matrix reference', () => {
  it('random 3-qubit circuits of single-qubit gates, rotations and CNOTs', () => {
    const rand = mulberry32(0x9b1d);
    const names = Object.keys(GATES) as (keyof typeof GATES)[];
    for (let trial = 0; trial < 25; trial++) {
      const n = 3;
      let s = basis(n), ref = basis(n).amp;
      for (let k = 0; k < 12; k++) {
        const t = Math.floor(rand() * n), kind = rand();
        if (kind < 0.25) { const ctl = (t + 1 + Math.floor(rand() * (n - 1))) % n; s = cnot(s, ctl, t); ref = applyM(cnotM(ctl, t, n), ref); }
        else {
          const g = kind < 0.6 ? GATES[names[Math.floor(rand() * names.length)]] : [rx, ry, rz, phase][Math.floor(rand() * 4)](rand() * 6.3);
          s = apply(s, g, t); ref = applyM(lift(g, t, n), ref);
        }
      }
      s.amp.forEach((a, i) => { expect(close(a.re, ref[i].re)).toBe(true); expect(close(a.im, ref[i].im)).toBe(true); });
    }
  });
});

describe('textbook identities', () => {
  const asM = (g: Gate2) => m2(g);
  const eq = (a: M, b: M) => a.every((r, i) => r.every((x, j) => close(x.re, b[i][j].re) && close(x.im, b[i][j].im)));
  it('H·H = I, H·Z·H = X, H·X·H = Z, S·S = Z, T·T = S, X·Y·Z = iI', () => {
    const { H, X, Y, Z, S, T, I } = GATES;
    expect(eq(mm(asM(H), asM(H)), asM(I))).toBe(true);
    expect(eq(mm(mm(asM(H), asM(Z)), asM(H)), asM(X))).toBe(true);
    expect(eq(mm(mm(asM(H), asM(X)), asM(H)), asM(Z))).toBe(true);
    expect(eq(mm(asM(S), asM(S)), asM(Z))).toBe(true);
    expect(eq(mm(asM(T), asM(T)), asM(S))).toBe(true);
    expect(eq(mm(mm(asM(X), asM(Y)), asM(Z)), [[c(0, 1), c(0)], [c(0), c(0, 1)]])).toBe(true);
  });
  it('Rx(π) = −iX and Rz(π/2) equals S up to a global phase', () => {
    expect(eq(asM(rx(Math.PI)), [[c(0), c(0, -1)], [c(0, -1), c(0)]])).toBe(true);
    const r = rz(Math.PI / 2), g = r[0]; // divide out the global phase e^{-iπ/4}
    const div = (x: C) => { const d = g.re * g.re + g.im * g.im; return c((x.re * g.re + x.im * g.im) / d, (x.im * g.re - x.re * g.im) / d); };
    expect(eq(asM(r.map(div) as Gate2), asM(GATES.S))).toBe(true);
  });
});

describe('states', () => {
  it('H|0⟩ = |+⟩; H then CNOT gives the Bell state; three qubits give GHZ', () => {
    expect(sameState(apply(basis(1), GATES.H, 0), [[R, 0], [R, 0]])).toBe(true);
    const bell = run(2, [{ gate: 'H', target: 0 }, { gate: 'CNOT', control: 0, target: 1 }]).at(-1)!;
    expect(sameState(bell, [[R, 0], [0, 0], [0, 0], [R, 0]])).toBe(true);
    const ghz = run(3, [{ gate: 'H', target: 0 }, { gate: 'CNOT', control: 0, target: 1 }, { gate: 'CNOT', control: 1, target: 2 }]).at(-1)!;
    const p = probabilities(ghz);
    expect(close(p[0], 0.5) && close(p[7], 0.5) && p.slice(1, 7).every((x) => close(x, 0))).toBe(true);
  });
  it('SWAP exchanges qubits', () => {
    expect(probabilities(swap(basis(2, 0b01), 0, 1))[0b10]).toBeCloseTo(1, 12);
  });
  it('every gate preserves the norm', () => {
    const rand = mulberry32(3);
    let s = basis(4);
    for (let k = 0; k < 200; k++) { s = k % 3 ? apply(s, ry(rand() * 6), k % 4) : cnot(s, k % 4, (k + 1) % 4); expect(close(norm(s), 1, 1e-9)).toBe(true); }
  });
});

describe('Bloch vectors', () => {
  const v = (s: State, q = 0) => { const b = bloch(s, q); return [b.x, b.y, b.z].map((x) => Math.round(x * 1e9) / 1e9 + 0); }; // + 0 turns −0 into 0
  it('|0⟩ → +z, |1⟩ → −z, |+⟩ → +x, |+i⟩ = S|+⟩ → +y', () => {
    expect(v(basis(1))).toEqual([0, 0, 1]);
    expect(v(basis(1, 1))).toEqual([0, 0, -1]);
    const plus = apply(basis(1), GATES.H, 0);
    expect(v(plus)).toEqual([1, 0, 0]);
    expect(v(apply(plus, GATES.S, 0))).toEqual([0, 1, 0]);
  });
  it('half of a Bell pair is maximally mixed: Bloch vector at the centre', () => {
    const bell = cnot(apply(basis(2), GATES.H, 0), 0, 1);
    expect(v(bell, 0)).toEqual([0, 0, 0]);
    expect(v(bell, 1)).toEqual([0, 0, 0]);
  });
});

describe('measurement', () => {
  it('collapses: measuring one half of a Bell pair fixes the other', () => {
    const bell = cnot(apply(basis(2), GATES.H, 0), 0, 1);
    for (const r of [0.1, 0.9]) {
      const { outcome, state } = measure(bell, 0, r);
      expect(probOne(state, 1)).toBeCloseTo(outcome, 12);
      expect(norm(state)).toBeCloseTo(1, 12);
    }
  });
  it('shot counts of |+⟩ stay within 4 standard deviations of 50/50', () => {
    const counts = sample(apply(basis(1), GATES.H, 0), 10000, mulberry32(11));
    expect(Math.abs(counts[0] - 5000)).toBeLessThan(4 * 50); // σ = √(10000·¼) = 50
  });
  it('labels basis states highest qubit first', () => {
    expect(ket(0b01, 2)).toBe('|01⟩');
  });
});
