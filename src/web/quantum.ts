// A state-vector quantum simulator. n qubits are 2^n complex amplitudes; amplitude index i holds the basis state
// whose bit q is qubit q (qubit 0 is the least significant bit, so |q1 q0⟩ = index 2·q1 + q0). A single-qubit gate is
// a 2×2 unitary applied to every pair of amplitudes that differ only in the target bit; a controlled gate applies it
// only where every control bit is 1. Measuring a qubit picks an outcome with probability equal to the summed |amp|² of
// the matching basis states, zeroes the rest and renormalises. Shared by the quantum sections (gates, QFT, Grover,
// Shor, CHSH, superdense coding, error correction).

export interface C { re: number; im: number }
export const c = (re: number, im = 0): C => ({ re, im });
export const cmul = (a: C, b: C): C => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export const cadd = (a: C, b: C): C => c(a.re + b.re, a.im + b.im);
export const abs2 = (a: C) => a.re * a.re + a.im * a.im;

/** A 2×2 matrix [[a, b], [c, d]] as four complex entries, row-major. */
export type Gate2 = [C, C, C, C];
const S2 = Math.SQRT1_2;
const expi = (t: number) => c(Math.cos(t), Math.sin(t));

export const GATES = {
  I: [c(1), c(0), c(0), c(1)] as Gate2,
  X: [c(0), c(1), c(1), c(0)] as Gate2,
  Y: [c(0), c(0, -1), c(0, 1), c(0)] as Gate2,
  Z: [c(1), c(0), c(0), c(-1)] as Gate2,
  H: [c(S2), c(S2), c(S2), c(-S2)] as Gate2,
  S: [c(1), c(0), c(0), c(0, 1)] as Gate2,
  T: [c(1), c(0), c(0), expi(Math.PI / 4)] as Gate2,
};
export type GateName = keyof typeof GATES;
/** Phase P(θ) = diag(1, e^{iθ}), and rotations exp(−iθ·σ/2) about the X, Y and Z axes of the Bloch sphere. */
export const phase = (t: number): Gate2 => [c(1), c(0), c(0), expi(t)];
export const rx = (t: number): Gate2 => [c(Math.cos(t / 2)), c(0, -Math.sin(t / 2)), c(0, -Math.sin(t / 2)), c(Math.cos(t / 2))];
export const ry = (t: number): Gate2 => [c(Math.cos(t / 2)), c(-Math.sin(t / 2)), c(Math.sin(t / 2)), c(Math.cos(t / 2))];
export const rz = (t: number): Gate2 => [expi(-t / 2), c(0), c(0), expi(t / 2)];

export interface State { n: number; amp: C[] }

/** |0…0⟩, or a given basis state. */
export const basis = (n: number, index = 0): State => ({ n, amp: Array.from({ length: 2 ** n }, (_, i) => c(i === index ? 1 : 0)) });

/** Apply U to `target`, only on basis states where every control bit is 1. Returns a new state. */
export function apply(s: State, u: Gate2, target: number, controls: number[] = []): State {
  const amp = s.amp.map((a) => ({ ...a }));
  const bit = 1 << target;
  const cmask = controls.reduce((m, q) => m | (1 << q), 0);
  for (let i = 0; i < amp.length; i++) {
    if (i & bit || (i & cmask) !== cmask) continue;
    const a0 = s.amp[i], a1 = s.amp[i | bit];
    amp[i] = cadd(cmul(u[0], a0), cmul(u[1], a1));
    amp[i | bit] = cadd(cmul(u[2], a0), cmul(u[3], a1));
  }
  return { n: s.n, amp };
}

export const cnot = (s: State, control: number, target: number) => apply(s, GATES.X, target, [control]);
export function swap(s: State, a: number, b: number): State {
  return cnot(cnot(cnot(s, a, b), b, a), a, b);
}

export const probabilities = (s: State) => s.amp.map(abs2);
export const norm = (s: State) => probabilities(s).reduce((x, y) => x + y, 0);

/** P(qubit q reads 1). */
export const probOne = (s: State, q: number) => s.amp.reduce((p, a, i) => (i >> q & 1 ? p + abs2(a) : p), 0);

/** Measure qubit q: `r` in [0, 1) picks the outcome; the state collapses onto it and is renormalised. */
export function measure(s: State, q: number, r: number): { outcome: 0 | 1; state: State } {
  const p1 = probOne(s, q);
  const outcome: 0 | 1 = r < p1 ? 1 : 0;
  const keep = outcome === 1 ? p1 : 1 - p1;
  const k = 1 / Math.sqrt(keep);
  const amp = s.amp.map((a, i) => ((i >> q & 1) === outcome ? c(a.re * k, a.im * k) : c(0)));
  return { outcome, state: { n: s.n, amp } };
}

/** Sample a full measurement of every qubit `shots` times (without collapsing `s`); counts per basis index. */
export function sample(s: State, shots: number, rand: () => number): number[] {
  const p = probabilities(s), counts = Array<number>(p.length).fill(0);
  for (let t = 0; t < shots; t++) {
    let r = rand(), i = 0;
    while (i < p.length - 1 && r >= p[i]) r -= p[i++];
    counts[i]++;
  }
  return counts;
}

/** Bloch vector of qubit q: from its reduced density matrix ρ = [[ρ00, ρ01], [ρ10, ρ11]], (x, y, z) = (2·Re ρ01,
 *  −2·Im ρ01, ρ00 − ρ11). Length 1 for a qubit in a pure state of its own, less when it is entangled with others. */
export function bloch(s: State, q: number): { x: number; y: number; z: number } {
  let r00 = 0, r11 = 0, re01 = 0, im01 = 0;
  const bit = 1 << q;
  for (let i = 0; i < s.amp.length; i++) {
    if (i & bit) { r11 += abs2(s.amp[i]); continue; }
    r00 += abs2(s.amp[i]);
    const a = s.amp[i], b = s.amp[i | bit]; // ρ01 = Σ a · conj(b)
    re01 += a.re * b.re + a.im * b.im;
    im01 += a.im * b.re - a.re * b.im;
  }
  return { x: 2 * re01, y: -2 * im01, z: r00 - r11 };
}

/** A circuit step, and running a circuit while keeping every intermediate state (for stepping through in a view). */
export interface Op { gate: GateName | 'CNOT'; target: number; control?: number }
export function run(n: number, ops: Op[], start: State = basis(n)): State[] {
  const states = [start];
  for (const op of ops) {
    const s = states[states.length - 1];
    states.push(op.gate === 'CNOT' ? cnot(s, op.control!, op.target) : apply(s, GATES[op.gate], op.target, op.control === undefined ? [] : [op.control]));
  }
  return states;
}

/** "|01⟩"-style label for basis index i of n qubits, highest qubit first. */
export const ket = (i: number, n: number) => `|${i.toString(2).padStart(n, '0')}⟩`;
