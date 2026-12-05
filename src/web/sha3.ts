// SHA-3 and SHAKE (FIPS 202): the Keccak sponge. The state is 1600 bits, 25 lanes of 64 bits in a 5×5 grid
// (lane (x, y) at index x + 5y, bytes little-endian). The first `rate` bytes absorb input (XOR) and give output; the
// rest, the capacity, is only ever changed by the permutation, and security is half the capacity in bits. Keccak-f
// runs 24 rounds of five steps: θ (each bit XORs the parities of two neighbouring columns), ρ (rotate each lane by a
// fixed offset), π (move lanes to new positions), χ (the only non-linear step: a ^= ~b & c along each row) and ι (XOR a
// round constant into lane (0, 0)). The rotation offsets and round constants are computed with FIPS 202's own
// algorithms (§3.2.2, §3.2.5) rather than typed in. Lanes are BigInt: slower than 32-bit halves, plainly readable.

const M64 = (1n << 64n) - 1n;
const rotl64 = (v: bigint, n: number) => (n === 0 ? v : ((v << BigInt(n)) | (v >> BigInt(64 - n))) & M64);

/** ρ offsets: walk (x, y) ← (y, 2x + 3y) from (1, 0); the t-th lane visited rotates by (t+1)(t+2)/2 mod 64. */
export const RHO: number[] = (() => {
  const r = Array<number>(25).fill(0);
  let x = 1, y = 0;
  for (let t = 0; t < 24; t++) { r[x + 5 * y] = ((t + 1) * (t + 2) / 2) % 64; [x, y] = [y, (2 * x + 3 * y) % 5]; }
  return r;
})();

/** rc(t): one output bit of the LFSR x⁸ + x⁶ + x⁵ + x⁴ + 1 (FIPS 202 Algorithm 5). */
function rcBit(t: number): number {
  let r = 1;
  for (let i = 1; i <= t % 255; i++) { r <<= 1; if (r & 0x100) r ^= 0x171; }
  return r & 1;
}

/** ι round constants: bit 2^j − 1 of round i's constant is rc(j + 7i) (FIPS 202 Algorithm 6). */
export const RC: bigint[] = Array.from({ length: 24 }, (_, i) => {
  let c = 0n;
  for (let j = 0; j <= 6; j++) if (rcBit(j + 7 * i)) c |= 1n << BigInt(2 ** j - 1);
  return c;
});

export type Step = 'θ' | 'ρ' | 'π' | 'χ' | 'ι';
export const STEPS: Step[] = ['θ', 'ρ', 'π', 'χ', 'ι'];

/** One step of round `round`, returning the new state. */
export function step(a: bigint[], s: Step, round: number): bigint[] {
  const b = [...a];
  switch (s) {
    case 'θ': {
      const c = [0, 1, 2, 3, 4].map((x) => a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20]);
      for (let x = 0; x < 5; x++) {
        const d = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
        for (let y = 0; y < 5; y++) b[x + 5 * y] ^= d;
      }
      return b;
    }
    case 'ρ': return a.map((v, i) => rotl64(v, RHO[i]));
    case 'π':
      for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[x + 5 * y] = a[((x + 3 * y) % 5) + 5 * x];
      return b;
    case 'χ':
      for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[x + 5 * y] = a[x + 5 * y] ^ (~a[((x + 1) % 5) + 5 * y] & M64 & a[((x + 2) % 5) + 5 * y]);
      return b;
    case 'ι': b[0] ^= RC[round]; return b;
  }
}

/** Keccak-f[1600]: 24 rounds of θ ρ π χ ι. */
export function keccakF(a: bigint[]): bigint[] {
  let s = a;
  for (let r = 0; r < 24; r++) for (const st of STEPS) s = step(s, st, r);
  return s;
}

export type Variant = 'SHA3-224' | 'SHA3-256' | 'SHA3-384' | 'SHA3-512' | 'SHAKE128' | 'SHAKE256';
/** rate in bytes (= 200 − capacity), domain-separation suffix, and fixed digest length (SHAKE: any length). */
export const VARIANTS: Record<Variant, { rate: number; suffix: number; outBytes: number | null }> = {
  'SHA3-224': { rate: 144, suffix: 0x06, outBytes: 28 },
  'SHA3-256': { rate: 136, suffix: 0x06, outBytes: 32 },
  'SHA3-384': { rate: 104, suffix: 0x06, outBytes: 48 },
  'SHA3-512': { rate: 72, suffix: 0x06, outBytes: 64 },
  SHAKE128: { rate: 168, suffix: 0x1f, outBytes: null },
  SHAKE256: { rate: 136, suffix: 0x1f, outBytes: null },
};

/** pad10*1 with the domain suffix: suffix byte after the message, 0x80 OR-ed into the last byte of the block. */
export function pad(msg: Uint8Array, rate: number, suffix: number): Uint8Array {
  const out = new Uint8Array((Math.floor(msg.length / rate) + 1) * rate);
  out.set(msg);
  out[msg.length] ^= suffix;
  out[out.length - 1] ^= 0x80;
  return out;
}

/** XOR one rate-sized block into the state's first lanes. */
export function absorbBlock(a: bigint[], block: Uint8Array): bigint[] {
  const s = [...a];
  for (let i = 0; i < block.length; i++) s[i >> 3] ^= BigInt(block[i]) << BigInt(8 * (i & 7));
  return s;
}

export const laneBytes = (a: bigint[], n: number): Uint8Array =>
  Uint8Array.from({ length: n }, (_, i) => Number((a[i >> 3] >> BigInt(8 * (i & 7))) & 0xffn));

/** The sponge: absorb the padded message block by block, then squeeze `outLen` bytes from the rate. */
export function sponge(msg: Uint8Array, rate: number, suffix: number, outLen: number): Uint8Array {
  const p = pad(msg, rate, suffix);
  let a = Array<bigint>(25).fill(0n);
  for (let o = 0; o < p.length; o += rate) a = keccakF(absorbBlock(a, p.subarray(o, o + rate)));
  const out = new Uint8Array(outLen);
  for (let o = 0; ; a = keccakF(a)) {
    const take = Math.min(rate, outLen - o);
    out.set(laneBytes(a, take), o);
    if ((o += take) >= outLen) return out;
  }
}

export function hash(variant: Variant, msg: Uint8Array, outLen?: number): Uint8Array {
  const v = VARIANTS[variant];
  return sponge(msg, v.rate, v.suffix, v.outBytes ?? outLen ?? 32);
}

export const sha3_256 = (m: Uint8Array) => hash('SHA3-256', m);
export const sha3_512 = (m: Uint8Array) => hash('SHA3-512', m);
export const shake128 = (m: Uint8Array, n: number) => hash('SHAKE128', m, n);
export const shake256 = (m: Uint8Array, n: number) => hash('SHAKE256', m, n);

/** For the view: the padded message, and every step's state while permuting the first block. */
export function traceFirstBlock(variant: Variant, msg: Uint8Array) {
  const v = VARIANTS[variant];
  const padded = pad(msg, v.rate, v.suffix);
  const absorbed = absorbBlock(Array<bigint>(25).fill(0n), padded.subarray(0, v.rate));
  const states: { round: number; step: Step | null; state: bigint[] }[] = [{ round: 0, step: null, state: absorbed }];
  let s = absorbed;
  for (let r = 0; r < 24; r++) for (const st of STEPS) { s = step(s, st, r); states.push({ round: r, step: st, state: s }); }
  return { padded, blocks: padded.length / v.rate, rate: v.rate, states };
}

/** Bits that differ between two states (for the avalanche view). */
export const bitDiff = (a: bigint[], b: bigint[]): number =>
  a.reduce((n, v, i) => { let d = v ^ b[i], c = 0; while (d) { d &= d - 1n; c++; } return n + c; }, 0);
