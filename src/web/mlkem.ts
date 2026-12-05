// ML-KEM (FIPS 203), the post-quantum key encapsulation standardised from Kyber. Everything lives in the ring
// R_q = Z_q[x]/(x^256 + 1) with q = 3329; a "module" element is a vector of k such polynomials. Key generation expands
// a public k×k matrix Â from a 32-byte seed ρ (SHAKE128) and samples a secret s and error e with small coefficients
// (centred binomial distribution), publishing t = A·s + e. Encryption hides each message bit as 0 or ⌈q/2⌉ in
// v = tᵀ·y + e2 + μ and sends u = Aᵀ·y + e1, both compressed to du / dv bits; decryption computes v − sᵀ·u, which is the
// message plus small noise, and rounds. The KEM wraps that with the Fujisaki–Okamoto transform: the encryption
// randomness is derived from the message, decapsulation re-encrypts to check, and a tampered ciphertext yields a
// pseudo-random key J(z‖c) instead of an error (implicit rejection).
//
// Algorithm numbers below are FIPS 203's. q = 3329 has 256th but no 512th roots of unity, so the NTT stops one layer
// early (7 layers) and multiplies in pairs of coefficients (BaseCaseMultiply), unlike the full negacyclic NTT of ntt.ts.
import { mod, modpow } from './ntt';
import { sha3_256, sha3_512, shake128, shake256 } from './sha3';
import { concatBytes } from './bytes';

export const N = 256, Q = 3329, ZETA = 17;
export type Poly = number[];

export interface Params { name: string; k: number; eta1: number; eta2: number; du: number; dv: number }
export const PARAMS: Record<'ML-KEM-512' | 'ML-KEM-768' | 'ML-KEM-1024', Params> = {
  'ML-KEM-512': { name: 'ML-KEM-512', k: 2, eta1: 3, eta2: 2, du: 10, dv: 4 },
  'ML-KEM-768': { name: 'ML-KEM-768', k: 3, eta1: 2, eta2: 2, du: 10, dv: 4 },
  'ML-KEM-1024': { name: 'ML-KEM-1024', k: 4, eta1: 2, eta2: 2, du: 11, dv: 5 },
};
export const sizes = (p: Params) => ({ ek: 384 * p.k + 32, dk: 768 * p.k + 96, ct: 32 * (p.du * p.k + p.dv), ss: 32 });

const bitRev7 = (i: number) => { let r = 0; for (let b = 0; b < 7; b++) r |= ((i >> b) & 1) << (6 - b); return r; };
/** ζ^BitRev7(i) for the NTT layers, and ζ^(2·BitRev7(i)+1) for BaseCaseMultiply. */
export const ZETAS = Array.from({ length: 128 }, (_, i) => modpow(ZETA, bitRev7(i), Q));
const GAMMAS = Array.from({ length: 128 }, (_, i) => modpow(ZETA, 2 * bitRev7(i) + 1, Q));

/** Algorithm 9. */
export function ntt(f: Poly): Poly {
  const a = [...f];
  let i = 1;
  for (let len = 128; len >= 2; len >>= 1) {
    for (let start = 0; start < N; start += 2 * len) {
      const z = ZETAS[i++];
      for (let j = start; j < start + len; j++) {
        const t = mod(z * a[j + len], Q);
        a[j + len] = mod(a[j] - t, Q);
        a[j] = mod(a[j] + t, Q);
      }
    }
  }
  return a;
}

/** Algorithm 10; 3303 = 128⁻¹ mod q. */
export function nttInv(fh: Poly): Poly {
  const a = [...fh];
  let i = 127;
  for (let len = 2; len <= 128; len <<= 1) {
    for (let start = 0; start < N; start += 2 * len) {
      const z = ZETAS[i--];
      for (let j = start; j < start + len; j++) {
        const t = a[j];
        a[j] = mod(t + a[j + len], Q);
        a[j + len] = mod(z * (a[j + len] - t), Q);
      }
    }
  }
  return a.map((x) => mod(x * 3303, Q));
}

/** Algorithms 11–12: product in the NTT domain, as 128 products of degree-1 polynomials mod (x² − γ). */
export function multiplyNTTs(f: Poly, g: Poly): Poly {
  const h = Array<number>(N);
  for (let i = 0; i < 128; i++) {
    const [a0, a1, b0, b1, gm] = [f[2 * i], f[2 * i + 1], g[2 * i], g[2 * i + 1], GAMMAS[i]];
    h[2 * i] = mod(a0 * b0 + mod(a1 * b1, Q) * gm, Q);
    h[2 * i + 1] = mod(a0 * b1 + a1 * b0, Q);
  }
  return h;
}

const add = (f: Poly, g: Poly) => f.map((x, i) => mod(x + g[i], Q));
const sub = (f: Poly, g: Poly) => f.map((x, i) => mod(x - g[i], Q));

/** Algorithms 5–6: pack/unpack 256 d-bit integers (d = 12 decodes mod q). */
export function byteEncode(f: Poly, d: number): Uint8Array {
  const out = new Uint8Array(32 * d);
  for (let i = 0; i < N; i++) for (let b = 0; b < d; b++) if ((f[i] >> b) & 1) { const k = i * d + b; out[k >> 3] |= 1 << (k & 7); }
  return out;
}
export function byteDecode(bytes: Uint8Array, d: number): Poly {
  const f = Array<number>(N).fill(0);
  for (let i = 0; i < N; i++) for (let b = 0; b < d; b++) { const k = i * d + b; f[i] |= ((bytes[k >> 3] >> (k & 7)) & 1) << b; }
  return d === 12 ? f.map((x) => x % Q) : f;
}

/** Compress_d(x) = ⌈(2^d / q)·x⌋ mod 2^d and Decompress_d(y) = ⌈(q / 2^d)·y⌋, rounding halves up, in integers. */
export const compress = (x: number, d: number) => Math.floor((x * 2 ** (d + 1) + Q) / (2 * Q)) % 2 ** d;
export const decompress = (y: number, d: number) => Math.floor((y * Q * 2 + 2 ** d) / 2 ** (d + 1));

/** Algorithm 7: rejection-sample a polynomial in NTT form from SHAKE128(ρ‖j‖i), 12 bits per candidate. */
export function sampleNTT(seed: Uint8Array): Poly {
  const a: Poly = [];
  let len = 504, stream = shake128(seed, len), pos = 0;
  while (a.length < N) {
    if (pos + 3 > len) { len *= 2; stream = shake128(seed, len); } // the XOF output is prefix-stable, so read on
    const [b0, b1, b2] = [stream[pos], stream[pos + 1], stream[pos + 2]];
    pos += 3;
    const d1 = b0 + 256 * (b1 & 15), d2 = (b1 >> 4) + 16 * b2;
    if (d1 < Q) a.push(d1);
    if (d2 < Q && a.length < N) a.push(d2);
  }
  return a;
}

/** Algorithm 8: centred binomial distribution, coefficient = (sum of η bits) − (sum of the next η bits). */
export function samplePolyCBD(bytes: Uint8Array, eta: number): Poly {
  const bit = (k: number) => (bytes[k >> 3] >> (k & 7)) & 1;
  return Array.from({ length: N }, (_, i) => {
    let x = 0, y = 0;
    for (let j = 0; j < eta; j++) { x += bit(2 * i * eta + j); y += bit(2 * i * eta + eta + j); }
    return mod(x - y, Q);
  });
}

const PRF = (eta: number, s: Uint8Array, b: number) => shake256(concatBytes(s, Uint8Array.of(b)), 64 * eta);
const G = (c: Uint8Array) => { const h = sha3_512(c); return [h.subarray(0, 32), h.subarray(32)]; };
const J = (s: Uint8Array) => shake256(s, 32);

const matrix = (rho: Uint8Array, k: number) =>
  Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => sampleNTT(concatBytes(rho, Uint8Array.of(j, i)))));
const dot = (a: Poly[], b: Poly[]) => a.reduce((acc, ai, i) => add(acc, multiplyNTTs(ai, b[i])), Array<number>(N).fill(0));
const encodeVec = (v: Poly[], d: number) => concatBytes(...v.map((f) => byteEncode(f, d)));
const decodeVec = (b: Uint8Array, k: number, d: number) => Array.from({ length: k }, (_, i) => byteDecode(b.subarray(32 * d * i, 32 * d * (i + 1)), d));

/** Algorithm 13, also returning the intermediate values the view shows. */
export function kpkeKeyGen(p: Params, d: Uint8Array) {
  const [rho, sigma] = G(concatBytes(d, Uint8Array.of(p.k)));
  let n = 0;
  const A = matrix(rho, p.k);
  const s = Array.from({ length: p.k }, () => samplePolyCBD(PRF(p.eta1, sigma, n++), p.eta1));
  const e = Array.from({ length: p.k }, () => samplePolyCBD(PRF(p.eta1, sigma, n++), p.eta1));
  const sh = s.map(ntt), eh = e.map(ntt);
  const th = A.map((row, i) => add(dot(row, sh), eh[i]));
  return { ek: concatBytes(encodeVec(th, 12), rho), dk: encodeVec(sh, 12), rho, s, e, A };
}

/** Algorithm 14. */
export function kpkeEncrypt(p: Params, ek: Uint8Array, m: Uint8Array, r: Uint8Array) {
  const th = decodeVec(ek, p.k, 12), rho = ek.subarray(384 * p.k);
  const A = matrix(rho, p.k);
  let n = 0;
  const y = Array.from({ length: p.k }, () => samplePolyCBD(PRF(p.eta1, r, n++), p.eta1));
  const e1 = Array.from({ length: p.k }, () => samplePolyCBD(PRF(p.eta2, r, n++), p.eta2));
  const e2 = samplePolyCBD(PRF(p.eta2, r, n), p.eta2);
  const yh = y.map(ntt);
  const u = Array.from({ length: p.k }, (_, i) => add(nttInv(dot(A.map((row) => row[i]), yh)), e1[i])); // Aᵀ·y + e1
  const mu = byteDecode(m, 1).map((b) => decompress(b, 1));
  const v = add(add(nttInv(dot(th, yh)), e2), mu);
  const c1 = encodeVec(u.map((f) => f.map((x) => compress(x, p.du))), p.du);
  const c2 = byteEncode(v.map((x) => compress(x, p.dv)), p.dv);
  return { c: concatBytes(c1, c2), u, v, mu };
}

/** Algorithm 15, also returning w = v − sᵀ·u (message bits at 0 or ≈q/2, plus noise) for the view. */
export function kpkeDecrypt(p: Params, dkPke: Uint8Array, c: Uint8Array) {
  const c1 = c.subarray(0, 32 * p.du * p.k), c2 = c.subarray(32 * p.du * p.k);
  const u = decodeVec(c1, p.k, p.du).map((f) => f.map((y) => decompress(y, p.du)));
  const v = byteDecode(c2, p.dv).map((y) => decompress(y, p.dv));
  const sh = decodeVec(dkPke, p.k, 12);
  const w = sub(v, nttInv(dot(sh, u.map(ntt))));
  return { m: byteEncode(w.map((x) => compress(x, 1)), 1), w };
}

/** Algorithm 16: dk = dk_PKE ‖ ek ‖ H(ek) ‖ z. */
export function keyGen(p: Params, d: Uint8Array, z: Uint8Array) {
  const { ek, dk: dkPke } = kpkeKeyGen(p, d);
  return { ek, dk: concatBytes(dkPke, ek, sha3_256(ek), z) };
}

/** Algorithm 17: (K, r) = G(m ‖ H(ek)), c = Encrypt(ek, m, r). */
export function encaps(p: Params, ek: Uint8Array, m: Uint8Array) {
  const [K, r] = G(concatBytes(m, sha3_256(ek)));
  return { K, c: kpkeEncrypt(p, ek, m, r).c };
}

/** Algorithm 18: decrypt, re-encrypt, and return J(z ‖ c) instead of K if the ciphertext does not re-encrypt. */
export function decaps(p: Params, dk: Uint8Array, c: Uint8Array) {
  const k = p.k;
  const dkPke = dk.subarray(0, 384 * k), ek = dk.subarray(384 * k, 768 * k + 32);
  const h = dk.subarray(768 * k + 32, 768 * k + 64), z = dk.subarray(768 * k + 64);
  const m = kpkeDecrypt(p, dkPke, c).m;
  const [K, r] = G(concatBytes(m, h));
  const reencrypted = kpkeEncrypt(p, ek, m, r).c;
  const ok = reencrypted.length === c.length && reencrypted.every((b, i) => b === c[i]);
  return { K: ok ? K : J(concatBytes(z, c)), rejected: !ok };
}

/** §7.2 encapsulation key check: the 12-bit coefficients must already be reduced mod q. */
export const checkEncapsulationKey = (p: Params, ek: Uint8Array) => {
  if (ek.length !== sizes(p).ek) return false;
  const t = ek.subarray(0, 384 * p.k);
  const re = encodeVec(decodeVec(t, p.k, 12), 12);
  return re.every((b, i) => b === t[i]);
};

/** §7.3 decapsulation key check: right length, and the stored hash matches the embedded ek. */
export const checkDecapsulationKey = (p: Params, dk: Uint8Array) => {
  if (dk.length !== sizes(p).dk) return false;
  const ek = dk.subarray(384 * p.k, 768 * p.k + 32), h = dk.subarray(768 * p.k + 32, 768 * p.k + 64);
  return sha3_256(ek).every((b, i) => b === h[i]);
};
