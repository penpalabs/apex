// The quantum Fourier transform on a register of m qubits (`qubits`, least significant first): |x⟩ →
// (1/√2^m) Σ_y e^{2πi·xy/2^m} |y⟩, the DFT of the register's amplitudes. Built the textbook way (Nielsen & Chuang §5.1):
// for each qubit from the most significant down, H, then a phase rotation by π/2^d controlled by each less significant
// qubit d places below it; then reverse the qubit order with swaps. That is m Hadamards, m(m−1)/2 controlled rotations
// and ⌊m/2⌋ swaps. The
// inverse runs the same gates backwards with the angles negated.
import { GATES, apply, phase, swap, type State } from './quantum';

export const qubitRange = (m: number, offset = 0) => Array.from({ length: m }, (_, i) => offset + i);

/** The gate list, for showing the circuit. */
export function qftGates(m: number): { kind: 'H' | 'P' | 'SWAP'; target: number; control?: number; angle?: number }[] {
  const out: ReturnType<typeof qftGates> = [];
  for (let t = m - 1; t >= 0; t--) {
    out.push({ kind: 'H', target: t });
    for (let c = t - 1; c >= 0; c--) out.push({ kind: 'P', target: t, control: c, angle: Math.PI / 2 ** (t - c) });
  }
  for (let i = 0; i < Math.floor(m / 2); i++) out.push({ kind: 'SWAP', target: i, control: m - 1 - i });
  return out;
}

function runGates(s: State, qubits: number[], gates: ReturnType<typeof qftGates>, sign: 1 | -1): State {
  return gates.reduce((st, g) =>
    g.kind === 'H' ? apply(st, GATES.H, qubits[g.target])
      : g.kind === 'P' ? apply(st, phase(sign * g.angle!), qubits[g.target], [qubits[g.control!]])
        : swap(st, qubits[g.target], qubits[g.control!]), s);
}

/** QFT on the given qubits (default: all of them). */
export const qft = (s: State, qubits = qubitRange(s.n)) => runGates(s, qubits, qftGates(qubits.length), 1);

/** Inverse QFT: the same gates in reverse order with negated angles. */
export const iqft = (s: State, qubits = qubitRange(s.n)) => runGates(s, qubits, [...qftGates(qubits.length)].reverse(), -1);

/** Uniform superposition over x = offset, offset + r, offset + 2r, … below 2^n: a periodic input. */
export function periodic(n: number, r: number, offset = 0): State {
  const idx = Array.from({ length: 2 ** n }, (_, i) => i).filter((i) => i >= offset && (i - offset) % r === 0);
  const a = 1 / Math.sqrt(idx.length);
  return { n, amp: Array.from({ length: 2 ** n }, (_, i) => ({ re: idx.includes(i) ? a : 0, im: 0 })) };
}
