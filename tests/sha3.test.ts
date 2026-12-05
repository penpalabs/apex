import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { hash, VARIANTS, RC, RHO, pad, keccakF, traceFirstBlock, bitDiff, type Variant } from '../src/web/sha3';
import { hex, enc } from '../src/web/bytes';
import { mulberry32 } from '../src/web/reservoir';

// Oracle: OpenSSL's independent SHA-3 / SHAKE through node:crypto.
const ALGO: Record<Variant, string> = {
  'SHA3-224': 'sha3-224', 'SHA3-256': 'sha3-256', 'SHA3-384': 'sha3-384', 'SHA3-512': 'sha3-512', SHAKE128: 'shake128', SHAKE256: 'shake256',
};
const openssl = (v: Variant, m: Uint8Array, outLen?: number) =>
  createHash(ALGO[v], VARIANTS[v].outBytes ? undefined : { outputLength: outLen }).update(m).digest('hex');

describe('FIPS 202 example values', () => {
  it('SHA3-256, SHA3-512 and SHAKE on the empty string and "abc"', () => {
    expect(hex(hash('SHA3-256', enc('')))).toBe('a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a');
    expect(hex(hash('SHA3-256', enc('abc')))).toBe('3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532');
    expect(hex(hash('SHA3-512', enc('abc')))).toBe('b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0');
    expect(hex(hash('SHAKE128', enc(''), 32))).toBe('7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26');
    expect(hex(hash('SHAKE256', enc(''), 64))).toBe('46b9dd2b0ba88d13233b3feb743eeb243fcd52ea62b81b82b50c27646ed5762fd75dc4ddd8c0f200cb05019d67b592f6fc821c49479ab48640292eacb3b7c4be');
  });
});

describe('matches OpenSSL', () => {
  const rand = mulberry32(0x5a3);
  const bytes = (n: number) => Uint8Array.from({ length: n }, () => Math.floor(rand() * 256));

  for (const v of Object.keys(VARIANTS) as Variant[]) {
    it(`${v}: every length around one and two block boundaries, and random lengths`, () => {
      const r = VARIANTS[v].rate;
      const lens = [0, 1, r - 2, r - 1, r, r + 1, 2 * r - 1, 2 * r, 2 * r + 1, ...Array.from({ length: 10 }, () => Math.floor(rand() * 600))];
      for (const n of lens) {
        const m = bytes(n);
        expect(hex(hash(v, m, 32)), `${v} len ${n}`).toBe(openssl(v, m, 32));
      }
    });
  }

  it('SHAKE squeezes any length, across several output blocks', () => {
    const m = bytes(50);
    for (const n of [1, 167, 168, 169, 500]) {
      expect(hex(hash('SHAKE128', m, n))).toBe(openssl('SHAKE128', m, n));
      expect(hex(hash('SHAKE256', m, n))).toBe(openssl('SHAKE256', m, n));
    }
  });
});

describe('construction', () => {
  it('first round constant is 1 and ρ leaves lane (0,0) alone (FIPS 202 tables)', () => {
    expect(RC[0]).toBe(1n);
    expect(RC[23]).toBe(0x8000000080008008n); // last row of the published round-constant table
    expect(RHO[0]).toBe(0);
    expect(RHO[1]).toBe(1); // lane (1, 0)
  });

  it('padding: suffix after the message, 0x80 in the last byte; a message one byte short of the rate gets both in one byte', () => {
    const p = pad(new Uint8Array(3), 136, 0x06);
    expect(p.length).toBe(136);
    expect([p[3], p[135]]).toEqual([0x06, 0x80]);
    const q = pad(new Uint8Array(135), 136, 0x06);
    expect(q.length).toBe(136);
    expect(q[135]).toBe(0x86);
    expect(pad(new Uint8Array(136), 136, 0x1f).length).toBe(272); // a full block still needs a padding block
  });

  it('the permutation is a bijection on a sample (no two states collide) and changes every input', () => {
    const rand = mulberry32(7);
    const lane = () => BigInt(Math.floor(rand() * 2 ** 32)) << 32n | BigInt(Math.floor(rand() * 2 ** 32));
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const s = Array.from({ length: 25 }, lane);
      const out = keccakF(s).join(',');
      expect(out).not.toBe(s.join(','));
      seen.add(out);
    }
    expect(seen.size).toBe(20);
  });

  it('avalanche: flipping one input bit changes about half the state within a few rounds', () => {
    const a = traceFirstBlock('SHA3-256', enc('abc'));
    const b = traceFirstBlock('SHA3-256', enc('abb')); // 'c' ^ 'b' = 1 bit
    const afterRound = (r: number) => bitDiff(a.states[5 * (r + 1)].state, b.states[5 * (r + 1)].state);
    expect(afterRound(0)).toBeLessThan(100);
    expect(afterRound(3)).toBeGreaterThan(600);
    expect(afterRound(3)).toBeLessThan(1000);
  });
});
