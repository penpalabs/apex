// Grover's search on the state-vector simulator. Start in the uniform superposition (H on every qubit). One iteration
// is the oracle, which flips the sign of each marked basis state, then the diffusion, which reflects every amplitude
// about their mean. Both are built from gates: flipping the sign of basis state |t⟩ is X on the qubits where t has a 0,
// a Z controlled by all the other qubits (−1 only on |1…1⟩), and the same X's again. The diffusion is H on every qubit,
// a sign flip of |0…0⟩, and H again, which is I − 2|s⟩⟨s|: the reflection about the uniform state |s⟩ times −1, a
// global phase no measurement sees, multiplied back out here so the amplitudes read 2·mean − a. With M of N = 2^n items
// marked and sin θ = √(M/N), k iterations leave probability sin²((2k+1)θ) on the marked items, largest at
// k ≈ π/(4θ) − 1/2, i.e. ⌊π/(4θ)⌋ (Boyer, Brassard, Høyer, Tapp 1998).
import { GATES, apply, basis, probabilities, type State } from './quantum';

const all = (n: number) => Array.from({ length: n }, (_, q) => q);
const hAll = (s: State) => all(s.n).reduce((t, q) => apply(t, GATES.H, q), s);

/** Multiply the amplitude of basis state |t⟩ by −1, using X gates and an (n−1)-controlled Z. */
export function flipSign(s: State, t: number): State {
  const zeros = all(s.n).filter((q) => !((t >> q) & 1));
  const xs = (u: State) => zeros.reduce((v, q) => apply(v, GATES.X, q), u);
  return xs(apply(xs(s), GATES.Z, 0, all(s.n).slice(1)));
}

export const oracle = (s: State, marked: number[]) => marked.reduce(flipSign, s);

/** Reflection about the uniform superposition: H⊗n, flip the sign of |0…0⟩, H⊗n, then the global −1 (see above). */
export function diffusion(s: State): State {
  const t = hAll(flipSign(hAll(s), 0));
  return { n: t.n, amp: t.amp.map((a) => ({ re: -a.re, im: -a.im })) };
}

export const uniform = (n: number) => hAll(basis(n));

/** States after each half-step: [start, after oracle 1, after diffusion 1, after oracle 2, …]. */
export function trace(n: number, marked: number[], iterations: number) {
  const out: { label: string; state: State }[] = [{ label: 'uniform superposition', state: uniform(n) }];
  for (let k = 1; k <= iterations; k++) {
    const o = oracle(out[out.length - 1].state, marked);
    out.push({ label: `iteration ${k}: oracle`, state: o });
    out.push({ label: `iteration ${k}: diffusion`, state: diffusion(o) });
  }
  return out;
}

export const successProbability = (s: State, marked: number[]) => { const p = probabilities(s); return marked.reduce((x, t) => x + p[t], 0); };

/** Closed form: θ = asin √(M/N), P(k) = sin²((2k+1)θ), best k = ⌊π/(4θ)⌋. */
export const theta = (n: number, m: number) => Math.asin(Math.sqrt(m / 2 ** n));
export const closedForm = (n: number, m: number, k: number) => Math.sin((2 * k + 1) * theta(n, m)) ** 2;
export const bestIterations = (n: number, m: number) => Math.floor(Math.PI / (4 * theta(n, m)));
