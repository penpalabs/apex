import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PARAMS, sizes, keyGen, signInternal, verifyInternal, sign, verify, base2b, wotsDigits } from '../src/web/slhdsa';
import { hex } from '../src/web/bytes';

// Oracle: NIST's ACVP test vectors for FIPS 205 (usnistgov/ACVP-Server, trimmed into a fixture).
const V = JSON.parse(readFileSync(new URL('./fixtures/slhdsa-acvp.json', import.meta.url), 'utf8'));
const b = (h: string | null) => Uint8Array.from((h ?? '').match(/../g) ?? [], (x) => parseInt(x, 16));
const H = (u: Uint8Array) => hex(u).toUpperCase();
type Set = keyof typeof PARAMS;

describe('ACVP keyGen: (SK.seed, SK.prf, PK.seed) → (sk, pk)', () => {
  for (const ps of Object.keys(PARAMS) as Set[]) it(ps, () => {
    for (const t of V.keyGen[ps]) {
      const { sk, pk } = keyGen(PARAMS[ps], b(t.skSeed), b(t.skPrf), b(t.pkSeed));
      expect(H(pk), `tc ${t.tcId}`).toBe(t.pk);
      expect(H(sk), `tc ${t.tcId}`).toBe(t.sk);
    }
  });
});

describe('ACVP sigGen, SLH-DSA-SHA2-128f: deterministic, randomised, and the external (context) interface', () => {
  for (const t of V.sigGen) it(`tc ${t.tcId} (${t.interface}${t.additionalRandomness ? ', randomised' : ''})`, () => {
    const p = PARAMS[t.parameterSet as Set];
    const rnd = t.additionalRandomness ? b(t.additionalRandomness) : null;
    const sig = t.interface === 'internal' ? signInternal(p, b(t.message), b(t.sk), rnd).sig : sign(p, b(t.message), b(t.context), b(t.sk), rnd).sig;
    expect(sig.length).toBe(sizes(p).sig);
    expect(H(sig)).toBe(t.signature);
  });
});

describe('ACVP sigVer, including modified and wrong-size signatures', () => {
  for (const t of V.sigVer) it(`${t.parameterSet} tc ${t.tcId}: ${t.reason}`, () => {
    const p = PARAMS[t.parameterSet as Set];
    const ok = t.interface === 'internal' ? verifyInternal(p, b(t.message), b(t.signature), b(t.pk)) : verify(p, b(t.message), b(t.signature), b(t.context), b(t.pk));
    expect(ok).toBe(t.testPassed);
  });
});

describe('building blocks', () => {
  it('sizes match FIPS 205 Table 2', () => {
    expect(sizes(PARAMS['SLH-DSA-SHA2-128s'])).toEqual({ pk: 32, sk: 64, sig: 7856 });
    expect(sizes(PARAMS['SLH-DSA-SHA2-128f'])).toEqual({ pk: 32, sk: 64, sig: 17088 });
  });
  it('base_2b splits bits most-significant first (worked by hand)', () => {
    expect(base2b(Uint8Array.of(0xab, 0xcd), 4, 4)).toEqual([0xa, 0xb, 0xc, 0xd]);
    expect(base2b(Uint8Array.of(0xab, 0xcd, 0xef), 12, 2)).toEqual([0xabc, 0xdef]);
    expect(base2b(Uint8Array.of(0b10110011), 3, 2)).toEqual([0b101, 0b100]);
  });
  it('WOTS+ checksum: all-zero digits give the largest checksum, all-15 digits a checksum of 0', () => {
    const p = PARAMS['SLH-DSA-SHA2-128f'];
    expect(wotsDigits(p, new Uint8Array(16)).slice(32)).toEqual([1, 14, 0]); // 32·15 = 480 = 0x1E0, shifted left 4 → 0x1E00 → digits 1, E, 0
    expect(wotsDigits(p, new Uint8Array(16).fill(0xff)).slice(32)).toEqual([0, 0, 0]);
  });
});
