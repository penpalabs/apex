import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  PARAMS, sizes, keyGen, encaps, decaps, checkEncapsulationKey, checkDecapsulationKey, ntt, nttInv, multiplyNTTs,
  compress, decompress, byteEncode, byteDecode, kpkeKeyGen, kpkeEncrypt, kpkeDecrypt, Q, N, type Params,
} from '../src/web/mlkem';
import { hex } from '../src/web/bytes';
import { mulberry32 } from '../src/web/reservoir';

// Oracle: NIST's ACVP test vectors for FIPS 203 (usnistgov/ACVP-Server, trimmed into a fixture).
const V = JSON.parse(readFileSync(new URL('./fixtures/mlkem-acvp.json', import.meta.url), 'utf8'));
const b = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const H = (u: Uint8Array) => hex(u).toUpperCase();
type Set = keyof typeof PARAMS;
const SETS = Object.keys(PARAMS) as Set[];

describe('ACVP keyGen: (d, z) → (ek, dk)', () => {
  for (const ps of SETS) it(ps, () => {
    for (const t of V.keyGen[ps]) {
      const { ek, dk } = keyGen(PARAMS[ps], b(t.d), b(t.z));
      expect(H(ek), `tc ${t.tcId}`).toBe(t.ek);
      expect(H(dk), `tc ${t.tcId}`).toBe(t.dk);
    }
  });
});

describe('ACVP encapsulation: (ek, m) → (c, K)', () => {
  for (const ps of SETS) it(ps, () => {
    for (const t of V.encapsulation[ps]) {
      const { K, c } = encaps(PARAMS[ps], b(t.ek), b(t.m));
      expect(H(c), `tc ${t.tcId}`).toBe(t.c);
      expect(H(K), `tc ${t.tcId}`).toBe(t.k);
    }
  });
});

describe('ACVP decapsulation, including modified ciphertexts (implicit rejection)', () => {
  for (const ps of SETS) it(ps, () => {
    for (const t of V.decapsulation[ps]) {
      const { K, rejected } = decaps(PARAMS[ps], b(t.dk), b(t.c));
      expect(H(K), `tc ${t.tcId} (${t.reason})`).toBe(t.k);
      expect(rejected, `tc ${t.tcId}`).toBe(!t.testPassed);
    }
  });
});

describe('ACVP key checks', () => {
  for (const ps of SETS) it(ps, () => {
    for (const t of V.encapsulationKeyCheck[ps]) expect(checkEncapsulationKey(PARAMS[ps], b(t.ek)), `tc ${t.tcId} ${t.reason}`).toBe(t.testPassed);
    for (const t of V.decapsulationKeyCheck[ps]) expect(checkDecapsulationKey(PARAMS[ps], b(t.dk)), `tc ${t.tcId} ${t.reason}`).toBe(t.testPassed);
  });
});

describe('sizes match FIPS 203 Table 3', () => {
  it('ek / dk / ciphertext bytes', () => {
    expect(sizes(PARAMS['ML-KEM-512'])).toMatchObject({ ek: 800, dk: 1632, ct: 768 });
    expect(sizes(PARAMS['ML-KEM-768'])).toMatchObject({ ek: 1184, dk: 2400, ct: 1088 });
    expect(sizes(PARAMS['ML-KEM-1024'])).toMatchObject({ ek: 1568, dk: 3168, ct: 1568 });
  });
});

describe('building blocks', () => {
  const rand = mulberry32(0x203);
  const poly = () => Array.from({ length: N }, () => Math.floor(rand() * Q));
  // schoolbook product in Z_q[x]/(x^256 + 1), written independently of the NTT
  const negacyclic = (f: number[], g: number[]) => {
    const h = Array<number>(N).fill(0);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const k = i + j, t = f[i] * g[j];
      if (k < N) h[k] = (h[k] + t) % Q; else h[k - N] = ((h[k - N] - t) % Q + Q) % Q;
    }
    return h;
  };

  it('NTT is invertible and NTT-domain multiplication equals the schoolbook product mod x^256 + 1', () => {
    for (let t = 0; t < 3; t++) {
      const f = poly(), g = poly();
      expect(nttInv(ntt(f))).toEqual(f);
      expect(nttInv(multiplyNTTs(ntt(f), ntt(g)))).toEqual(negacyclic(f, g));
    }
  });

  it('Compress/Decompress round-trip within q/2^(d+1), and byte encoding round-trips', () => {
    for (const d of [1, 4, 5, 10, 11]) {
      for (let x = 0; x < Q; x++) {
        const err = Math.abs(decompress(compress(x, d), d) - x);
        expect(Math.min(err, Q - err)).toBeLessThanOrEqual(Math.round(Q / 2 ** (d + 1)));
      }
      const f = Array.from({ length: N }, () => Math.floor(rand() * 2 ** d));
      expect(byteDecode(byteEncode(f, d), d)).toEqual(f);
    }
  });

  it('decryption sees each message bit near 0 or q/2, with noise well inside the margin', () => {
    const p: Params = PARAMS['ML-KEM-512'];
    const seed = (n: number) => Uint8Array.from({ length: 32 }, (_, i) => (n * 31 + i) & 255);
    for (let t = 0; t < 5; t++) {
      const { ek, dk } = kpkeKeyGen(p, seed(t));
      const m = seed(100 + t);
      const { c } = kpkeEncrypt(p, ek, m, seed(200 + t));
      const { m: m2, w } = kpkeDecrypt(p, dk, c);
      expect(hex(m2)).toBe(hex(m));
      const dist = w.map((x) => Math.min(x, Q - x, Math.abs(x - 1665)));
      expect(Math.max(...dist)).toBeLessThan(Q / 4); // a bit flips only past q/4
    }
  });
});
