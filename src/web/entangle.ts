// Two uses of a Bell pair (|00⟩ + |11⟩)/√2, on the state-vector simulator.
//
// Teleportation (Bennett et al. 1993): qubit 0 holds the state to send, qubits 1 (Alice) and 2 (Bob) a Bell pair. Alice
// applies CNOT 0→1 and H on 0, then measures qubits 0 and 1, getting bits m0, m1. Bob applies X if m1 = 1, then Z if
// m0 = 1, and his qubit is now the original state; Alice's is gone. Bob cannot do this before her two bits arrive.
//
// The CHSH game: a referee sends Alice x and Bob y (uniform bits); without communicating they answer a and b and win
// when a ⊕ b = x ∧ y. Measuring their halves of a Bell pair along angles α_x and β_y (rotate by Ry(−2·angle), then read
// Z) gives P(a = b) = cos²(α − β); the best angles (0, π/4 for Alice; π/8, −π/8 for Bob) win with probability
// cos²(π/8) ≈ 0.854 on every question, against 3/4 for the best classical strategy.
import { GATES, apply, basis, cnot, measure, probabilities, ry, rz, type State } from './quantum';

export const bell = (): State => cnot(apply(basis(2), GATES.H, 0), 0, 1);

/** A single-qubit state with Bloch angles θ (from |0⟩) and φ (about z), as qubit 0 of n qubits. */
export function prepare(theta: number, phi: number, n = 1): State {
  return apply(apply(basis(n), ry(theta), 0), rz(phi), 0);
}

/** Every stage of teleporting the state (θ, φ); `r0`, `r1` pick Alice's measurement outcomes. */
export function teleport(theta: number, phi: number, r0: number, r1: number) {
  const input = prepare(theta, phi, 3);
  const shared = cnot(apply(input, GATES.H, 1), 1, 2);
  const mixed = apply(cnot(shared, 0, 1), GATES.H, 0);
  const a = measure(mixed, 0, r0), b = measure(a.state, 1, r1);
  const m0 = a.outcome, m1 = b.outcome;
  let bob = b.state;
  if (m1) bob = apply(bob, GATES.X, 2);
  if (m0) bob = apply(bob, GATES.Z, 2);
  return { input, shared, mixed, measured: b.state, m0, m1, bob };
}

/** P(Alice's and Bob's answers agree) when they measure the Bell pair along angles alpha and beta. */
export function agreeProbability(alpha: number, beta: number): number {
  const s = apply(apply(bell(), ry(-2 * alpha), 0), ry(-2 * beta), 1);
  const p = probabilities(s);
  return p[0b00] + p[0b11];
}

export interface Angles { a0: number; a1: number; b0: number; b1: number }
export const OPTIMAL: Angles = { a0: 0, a1: Math.PI / 4, b0: Math.PI / 8, b1: -Math.PI / 8 };

/** Win probability for each question (x, y), their average, and the CHSH value S = E00 + E01 + E10 − E11. */
export function chsh(ang: Angles) {
  const win: number[][] = [[0, 0], [0, 0]];
  const E: number[][] = [[0, 0], [0, 0]];
  for (const x of [0, 1]) for (const y of [0, 1]) {
    const agree = agreeProbability(x ? ang.a1 : ang.a0, y ? ang.b1 : ang.b0);
    win[x][y] = x & y ? 1 - agree : agree; // they must disagree only when x = y = 1
    E[x][y] = 2 * agree - 1;
  }
  return { win, average: (win[0][0] + win[0][1] + win[1][0] + win[1][1]) / 4, S: E[0][0] + E[0][1] + E[1][0] - E[1][1] };
}

/** The best classical strategy, by trying all 16 deterministic ones (a function of x for Alice, of y for Bob). */
export function bestClassical(): { average: number; strategy: { a: [number, number]; b: [number, number] } } {
  let best = { average: -1, strategy: { a: [0, 0] as [number, number], b: [0, 0] as [number, number] } };
  for (let s = 0; s < 16; s++) {
    const a: [number, number] = [s & 1, (s >> 1) & 1], b: [number, number] = [(s >> 2) & 1, (s >> 3) & 1];
    let wins = 0;
    for (const x of [0, 1]) for (const y of [0, 1]) if ((a[x] ^ b[y]) === (x & y)) wins++;
    if (wins / 4 > best.average) best = { average: wins / 4, strategy: { a, b } };
  }
  return best;
}
