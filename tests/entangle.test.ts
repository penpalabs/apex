import { describe, it, expect } from 'vitest';
import { teleport, prepare, chsh, bestClassical, agreeProbability, OPTIMAL, bell } from '../src/web/entangle';
import { bloch, probOne } from '../src/web/quantum';
import { mulberry32 } from '../src/web/reservoir';

describe('teleportation', () => {
  it("Bob's qubit equals the input for random states and every measurement outcome", () => {
    const rand = mulberry32(0xbe11);
    for (let t = 0; t < 20; t++) {
      const theta = rand() * Math.PI, phi = rand() * 2 * Math.PI;
      const want = bloch(prepare(theta, phi), 0);
      for (const [r0, r1] of [[0.01, 0.01], [0.01, 0.99], [0.99, 0.01], [0.99, 0.99]]) {
        const { bob } = teleport(theta, phi, r0, r1);
        const got = bloch(bob, 2);
        expect(got.x).toBeCloseTo(want.x, 9);
        expect(got.y).toBeCloseTo(want.y, 9);
        expect(got.z).toBeCloseTo(want.z, 9);
      }
    }
  });

  it("before the correction Bob's qubit alone is maximally mixed: it carries nothing about the input (no signalling)", () => {
    for (const [theta, phi] of [[0, 0], [Math.PI, 0], [1.1, 2.3]]) {
      const { mixed } = teleport(theta, phi, 0.5, 0.5);
      const b = bloch(mixed, 2);
      expect(Math.hypot(b.x, b.y, b.z)).toBeCloseTo(0, 9);
      expect(probOne(mixed, 2)).toBeCloseTo(0.5, 9);
    }
  });
});

describe('CHSH', () => {
  it('no classical (deterministic) strategy beats 3/4, by brute force over all 16', () => {
    expect(bestClassical().average).toBe(0.75);
  });

  it('the optimal quantum strategy wins every question with cos²(π/8) and reaches S = 2√2 (Tsirelson)', () => {
    const r = chsh(OPTIMAL);
    for (const row of r.win) for (const p of row) expect(p).toBeCloseTo(0.8535533906, 9); // cos²(π/8) = (2 + √2)/4
    expect(r.average).toBeCloseTo(0.8535533906, 9);
    expect(r.S).toBeCloseTo(2.8284271247, 9); // 2√2
  });

  it('agreement for hand-worked angle differences: equal angles always agree, π/4 apart half the time, π/2 never', () => {
    expect(agreeProbability(0.3, 0.3)).toBeCloseTo(1, 12);
    expect(agreeProbability(Math.PI / 4, 0)).toBeCloseTo(0.5, 12);
    expect(agreeProbability(Math.PI / 2, 0)).toBeCloseTo(0, 12);
  });

  it("all-equal angles is a classical-looking strategy: S = 2, average 3/4", () => {
    const r = chsh({ a0: 0, a1: 0, b0: 0, b1: 0 });
    expect(r.S).toBeCloseTo(2, 12);
    expect(r.average).toBeCloseTo(0.75, 12);
  });

  it('the Bell pair is (|00⟩ + |11⟩)/√2', () => {
    const p = bell().amp.map((a) => a.re);
    expect(p[0]).toBeCloseTo(Math.SQRT1_2, 12);
    expect(p[3]).toBeCloseTo(Math.SQRT1_2, 12);
  });
});
