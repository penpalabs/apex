// Shor's algorithm for small N. Classical part: factoring N reduces to the period r of f(x) = a^x mod N for an a coprime
// to N; if r is even and a^(r/2) ≢ −1 (mod N), gcd(a^(r/2) ± 1, N) are non-trivial factors. Quantum part: t counting
// qubits (0 … t−1) in uniform superposition and a w-qubit work register (t … t+w−1) holding 1; for each counting qubit
// j, multiply the work register by a^(2^j) mod N when that qubit is 1; then the inverse QFT on the counting register.
// Measuring it gives c near s·2^t/r for a random s, and the continued-fraction expansion of c/2^t yields r (or a divisor
// of it when gcd(s, r) > 1; a few small multiples of each candidate are tried too, which recovers r from such a divisor;
// trying every multiple up to N would just be classical period finding).
//
// The controlled modular multiplication is applied as a permutation of basis states: |y⟩ → |a·y mod N⟩ for y < N,
// which is what a reversible arithmetic circuit computes. Building that circuit from gates takes thousands of them and
// teaches nothing about period finding, so it is not built here; the H gates and the inverse QFT are.
import { GATES, apply, basis, probabilities, type State } from './quantum';
import { iqft, qubitRange } from './qft';
import { modpow } from './ntt';

export const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/** Register sizes: w bits hold N; t = 2w counting qubits so that 2^t ≥ N², enough to pin down any period ≤ N. */
export const sizes = (N: number) => { const w = Math.ceil(Math.log2(N + 1)); return { w, t: 2 * w }; };

/** The state after H on the counting register, the controlled multiplications, and the inverse QFT. */
export function periodFinding(N: number, a: number, t = sizes(N).t): State {
  const { w } = sizes(N);
  let s = basis(t + w, 1 << t); // work register = 1
  for (let j = 0; j < t; j++) s = apply(s, GATES.H, j);
  const mask = (1 << w) - 1;
  for (let j = 0; j < t; j++) {
    const m = modpow(a, 2 ** j, N);
    const amp = s.amp.map(() => ({ re: 0, im: 0 }));
    s.amp.forEach((v, i) => {
      const y = (i >> t) & mask;
      const ny = (i >> j) & 1 && y < N ? (m * y) % N : y;
      amp[(i & ((1 << t) - 1)) | (ny << t)] = v;
    });
    s = { n: s.n, amp };
  }
  return iqft(s, qubitRange(t));
}

/** Probability of each counting-register outcome c (summed over the work register). */
export function countingDistribution(s: State, t: number): number[] {
  const p = probabilities(s), out = Array<number>(2 ** t).fill(0);
  p.forEach((x, i) => { out[i & ((1 << t) - 1)] += x; });
  return out;
}

/** Continued-fraction convergents p/q of num/den. */
export function convergents(num: number, den: number): [number, number][] {
  const out: [number, number][] = [];
  let [h1, h0, k1, k0] = [1, 0, 0, 1];
  let [n, d] = [num, den];
  while (d !== 0) {
    const q = Math.floor(n / d);
    [h1, h0] = [q * h1 + h0, h1];
    [k1, k0] = [q * k1 + k0, k1];
    out.push([h1, k1]);
    [n, d] = [d, n - q * d];
  }
  return out;
}

export const MULTIPLES = 4;
/** From one measured c: for each convergent denominator 2 ≤ q ≤ N in turn, the first m·q (m ≤ MULTIPLES, m·q ≤ N) with
 *  a^(m·q) ≡ 1 (mod N), or null. The multiples recover r when c/2^t was near s/r with gcd(s, r) > 1, which reduces to a
 *  divisor of r; q = 1 (from c = 0) carries no information and is skipped. */
export function periodFromMeasurement(c: number, t: number, N: number, a: number): { r: number | null; q: number | null; tried: [number, number][] } {
  const tried = convergents(c, 2 ** t).filter(([, q]) => q <= N);
  for (const [, q] of tried) for (let m = 1; q >= 2 && m <= MULTIPLES && m * q <= N; m++) if (modpow(a, m * q, N) === 1) return { r: m * q, q, tried };
  return { r: null, q: null, tried };
}

/** The classical finish: factors from an even period, or why this a failed. */
export function factorsFromPeriod(N: number, a: number, r: number): { factors: [number, number] | null; reason: string } {
  if (r % 2) return { factors: null, reason: `r = ${r} is odd: pick another a` };
  const h = modpow(a, r / 2, N);
  if (h === N - 1) return { factors: null, reason: `a^(r/2) ≡ −1 (mod ${N}): pick another a` };
  const p = gcd(h - 1, N), q = gcd(h + 1, N);
  return { factors: [Math.min(p, q), Math.max(p, q)], reason: `gcd(${h} − 1, ${N}) = ${p}, gcd(${h} + 1, ${N}) = ${q}` };
}

/** The true period, by brute force (for checking, and the a^x table). */
export function bruteForcePeriod(N: number, a: number): number {
  for (let r = 1, v = a % N; r <= N; r++, v = (v * a) % N) if (v === 1) return r;
  throw new Error(`${a} is not coprime to ${N}`);
}

export const coprimes = (N: number) => Array.from({ length: N - 2 }, (_, i) => i + 2).filter((a) => gcd(a, N) === 1);
