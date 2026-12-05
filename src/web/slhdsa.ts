// SLH-DSA (FIPS 205, from SPHINCS+): a stateless signature built only from a hash function, so its security rests on
// the hash, not on factoring or lattices. Three layers, each a classic hash-based idea:
//  - WOTS+ one-time signatures: len hash chains of length w; a key signs one message by revealing, for each base-w
//    digit of the message (plus a checksum), the chain value that many steps in. Signing twice leaks.
//  - XMSS trees: 2^h' WOTS+ public keys hashed into a Merkle tree; a signature is a WOTS+ signature plus the auth path.
//  - A hypertree of d XMSS layers (each tree's root signed by a key in the layer above), and FORS at the bottom: k
//    trees of 2^a secret leaves, where the message digest picks one leaf per tree. FORS tolerates a few signatures per
//    key, which is what makes the scheme stateless: the leaf used is chosen by a hash of the message, and a rare reuse
//    weakens it only slightly.
// SHA2 instantiation for security category 1 (n = 16): F, H, T and PRF hash PK.seed padded to a 64-byte block, a
// compressed 22-byte address and the input with SHA-256; H_msg is MGF1-SHA-256 and PRF_msg is HMAC-SHA-256. Algorithm
// numbers below are FIPS 205's.
import { sha256 } from './sha256';
import { hmacSync } from './hmac';
import { concatBytes } from './bytes';

export interface Params { name: string; n: number; h: number; d: number; hp: number; a: number; k: number; lgw: number; m: number }
export const PARAMS: Record<'SLH-DSA-SHA2-128s' | 'SLH-DSA-SHA2-128f', Params> = {
  'SLH-DSA-SHA2-128s': { name: 'SLH-DSA-SHA2-128s', n: 16, h: 63, d: 7, hp: 9, a: 12, k: 14, lgw: 4, m: 30 },
  'SLH-DSA-SHA2-128f': { name: 'SLH-DSA-SHA2-128f', n: 16, h: 66, d: 22, hp: 3, a: 6, k: 33, lgw: 4, m: 34 },
};
const W = 16; // 2^lgw for both parameter sets
export const lens = (p: Params) => { const len1 = (8 * p.n) / p.lgw; return { len1, len2: 3, len: len1 + 3 }; };
export const sizes = (p: Params) => ({ pk: 2 * p.n, sk: 4 * p.n, sig: p.n * (1 + p.k * (1 + p.a) + p.h + p.d * lens(p).len) });

// ---- addresses (§4.2): layer(4) tree(12) type(4) keypair/height(4) chain/height(4) hash/index(4), big-endian ----
const T = { WOTS_HASH: 0, WOTS_PK: 1, TREE: 2, FORS_TREE: 3, FORS_ROOTS: 4, WOTS_PRF: 5, FORS_PRF: 6 } as const;
type T = (typeof T)[keyof typeof T];
type Adrs = Uint8Array;
const put32 = (a: Adrs, off: number, v: number) => { a[off] = v >>> 24; a[off + 1] = (v >>> 16) & 255; a[off + 2] = (v >>> 8) & 255; a[off + 3] = v & 255; };
const get32 = (a: Adrs, off: number) => ((a[off] << 24) | (a[off + 1] << 16) | (a[off + 2] << 8) | a[off + 3]) >>> 0;
const setLayer = (a: Adrs, l: number) => put32(a, 0, l);
const setTree = (a: Adrs, t: bigint) => { for (let i = 15; i >= 4; i--) { a[i] = Number(t & 255n); t >>= 8n; } };
const setType = (a: Adrs, ty: T) => { put32(a, 16, ty); a.fill(0, 20, 32); }; // setTypeAndClear
const setKeyPair = (a: Adrs, i: number) => put32(a, 20, i);
const keyPair = (a: Adrs) => get32(a, 20);
const setChain = (a: Adrs, i: number) => put32(a, 24, i);
const setHeight = (a: Adrs, z: number) => put32(a, 24, z);
const setHash = (a: Adrs, i: number) => put32(a, 28, i);
const setIndex = (a: Adrs, i: number) => put32(a, 28, i);
const index = (a: Adrs) => get32(a, 28);
/** ADRSc for the SHA2 functions: layer (1 byte), tree (low 8 bytes), type (1 byte), last 12 bytes. */
const compress = (a: Adrs) => concatBytes(a.subarray(3, 4), a.subarray(8, 16), a.subarray(19, 20), a.subarray(20, 32));

// ---- hash functions, SHA2 category 1 (§11.2.1) ----
interface Ctx { p: Params; pkSeed: Uint8Array; skSeed: Uint8Array; block: Uint8Array }
const ctx = (p: Params, pkSeed: Uint8Array, skSeed: Uint8Array): Ctx => {
  const block = new Uint8Array(64); block.set(pkSeed); // PK.seed ‖ toByte(0, 64 − n)
  return { p, pkSeed, skSeed, block };
};
const Fh = (c: Ctx, a: Adrs, m: Uint8Array) => sha256(concatBytes(c.block, compress(a), m)).subarray(0, c.p.n); // F, H and T_l
const PRF = (c: Ctx, a: Adrs) => sha256(concatBytes(c.block, compress(a), c.skSeed)).subarray(0, c.p.n);
const PRFmsg = (p: Params, skPrf: Uint8Array, optRand: Uint8Array, m: Uint8Array) => hmacSync(skPrf, concatBytes(optRand, m)).subarray(0, p.n);
function mgf1(seed: Uint8Array, len: number): Uint8Array {
  const out = new Uint8Array(len);
  for (let i = 0, o = 0; o < len; i++, o += 32) out.set(sha256(concatBytes(seed, Uint8Array.of(i >>> 24, (i >>> 16) & 255, (i >>> 8) & 255, i & 255))).subarray(0, Math.min(32, len - o)), o);
  return out;
}
const Hmsg = (p: Params, R: Uint8Array, pkSeed: Uint8Array, pkRoot: Uint8Array, m: Uint8Array) =>
  mgf1(concatBytes(R, pkSeed, sha256(concatBytes(R, pkSeed, pkRoot, m))), p.m);

/** Algorithm 4: split X into out_len integers of b bits each, most significant first. */
export function base2b(x: Uint8Array, b: number, outLen: number): number[] {
  const out: number[] = [];
  let i = 0, bits = 0, total = 0;
  for (let o = 0; o < outLen; o++) {
    while (bits < b) { total = (total << 8) | x[i++]; bits += 8; }
    bits -= b;
    out.push((total >>> bits) & ((1 << b) - 1));
    total &= (1 << bits) - 1;
  }
  return out;
}

// ---- WOTS+ (§5) ----
/** Algorithm 5: walk s steps along a hash chain from position i. */
function chain(c: Ctx, x: Uint8Array, i: number, s: number, a: Adrs): Uint8Array {
  let t = x;
  for (let j = i; j < i + s; j++) { setHash(a, j); t = Fh(c, a, t); }
  return t;
}
/** The base-w digits signed: len1 from the message, len2 from the checksum Σ(w − 1 − digit). */
export function wotsDigits(p: Params, m: Uint8Array): number[] {
  const { len1, len2 } = lens(p);
  const msg = base2b(m, p.lgw, len1);
  let csum = msg.reduce((s, x) => s + (W - 1 - x), 0);
  csum <<= (8 - ((len2 * p.lgw) % 8)) % 8;
  const cb = Math.ceil((len2 * p.lgw) / 8);
  return msg.concat(base2b(Uint8Array.from({ length: cb }, (_, i) => (csum >>> (8 * (cb - 1 - i))) & 255), p.lgw, len2));
}
const skAdrs = (a: Adrs, ty: T) => { const s = a.slice(); setType(s, ty); setKeyPair(s, keyPair(a)); return s; };
/** Algorithm 6. */
function wotsPkGen(c: Ctx, a: Adrs): Uint8Array {
  const sa = skAdrs(a, T.WOTS_PRF), tmp: Uint8Array[] = [];
  for (let i = 0; i < lens(c.p).len; i++) { setChain(sa, i); const sk = PRF(c, sa); setChain(a, i); tmp.push(chain(c, sk, 0, W - 1, a)); }
  return Fh(c, skAdrs(a, T.WOTS_PK), concatBytes(...tmp));
}
/** Algorithm 7. */
function wotsSign(c: Ctx, m: Uint8Array, a: Adrs): Uint8Array[] {
  const digits = wotsDigits(c.p, m), sa = skAdrs(a, T.WOTS_PRF);
  return digits.map((d, i) => { setChain(sa, i); const sk = PRF(c, sa); setChain(a, i); return chain(c, sk, 0, d, a); });
}
/** Algorithm 8. */
function wotsPkFromSig(c: Ctx, sig: Uint8Array[], m: Uint8Array, a: Adrs): Uint8Array {
  const tmp = wotsDigits(c.p, m).map((d, i) => { setChain(a, i); return chain(c, sig[i], d, W - 1 - d, a); });
  return Fh(c, skAdrs(a, T.WOTS_PK), concatBytes(...tmp));
}

// ---- XMSS (§6) ----
/** Algorithm 9: the node at height z, index i. */
function xmssNode(c: Ctx, i: number, z: number, a: Adrs): Uint8Array {
  if (z === 0) { setType(a, T.WOTS_HASH); setKeyPair(a, i); return wotsPkGen(c, a); }
  const l = xmssNode(c, 2 * i, z - 1, a), r = xmssNode(c, 2 * i + 1, z - 1, a);
  setType(a, T.TREE); setHeight(a, z); setIndex(a, i);
  return Fh(c, a, concatBytes(l, r));
}
/** Algorithm 10. */
function xmssSign(c: Ctx, m: Uint8Array, idx: number, a: Adrs): { sig: Uint8Array[]; auth: Uint8Array[] } {
  const auth = Array.from({ length: c.p.hp }, (_, j) => xmssNode(c, Math.floor(idx / 2 ** j) ^ 1, j, a));
  setType(a, T.WOTS_HASH); setKeyPair(a, idx);
  return { sig: wotsSign(c, m, a), auth };
}
/** Algorithm 11. */
function xmssPkFromSig(c: Ctx, idx: number, s: { sig: Uint8Array[]; auth: Uint8Array[] }, m: Uint8Array, a: Adrs): Uint8Array {
  setType(a, T.WOTS_HASH); setKeyPair(a, idx);
  let node = wotsPkFromSig(c, s.sig, m, a);
  setType(a, T.TREE); setIndex(a, idx);
  for (let k = 0; k < c.p.hp; k++) {
    setHeight(a, k + 1);
    if (Math.floor(idx / 2 ** k) % 2 === 0) { setIndex(a, index(a) / 2); node = Fh(c, a, concatBytes(node, s.auth[k])); }
    else { setIndex(a, (index(a) - 1) / 2); node = Fh(c, a, concatBytes(s.auth[k], node)); }
  }
  return node;
}

// ---- hypertree (§7) ----
type XmssSig = { sig: Uint8Array[]; auth: Uint8Array[] };
/** Algorithm 12. */
function htSign(c: Ctx, m: Uint8Array, idxTree: bigint, idxLeaf: number): XmssSig[] {
  const a = new Uint8Array(32);
  setTree(a, idxTree);
  let s = xmssSign(c, m, idxLeaf, a);
  const out = [s];
  let root = xmssPkFromSig(c, idxLeaf, s, m, a);
  for (let j = 1; j < c.p.d; j++) {
    idxLeaf = Number(idxTree & BigInt(2 ** c.p.hp - 1)); idxTree >>= BigInt(c.p.hp);
    setLayer(a, j); setTree(a, idxTree);
    s = xmssSign(c, root, idxLeaf, a);
    out.push(s);
    if (j < c.p.d - 1) root = xmssPkFromSig(c, idxLeaf, s, root, a);
  }
  return out;
}
/** Algorithm 13. */
function htVerify(c: Ctx, m: Uint8Array, sigs: XmssSig[], idxTree: bigint, idxLeaf: number, pkRoot: Uint8Array): boolean {
  const a = new Uint8Array(32);
  setTree(a, idxTree);
  let node = xmssPkFromSig(c, idxLeaf, sigs[0], m, a);
  for (let j = 1; j < c.p.d; j++) {
    idxLeaf = Number(idxTree & BigInt(2 ** c.p.hp - 1)); idxTree >>= BigInt(c.p.hp);
    setLayer(a, j); setTree(a, idxTree);
    node = xmssPkFromSig(c, idxLeaf, sigs[j], node, a);
  }
  return node.every((b, i) => b === pkRoot[i]);
}

// ---- FORS (§8) ----
/** Algorithm 14. */
function forsSk(c: Ctx, a: Adrs, idx: number): Uint8Array { const s = skAdrs(a, T.FORS_PRF); setIndex(s, idx); return PRF(c, s); }
/** Algorithm 15. */
function forsNode(c: Ctx, i: number, z: number, a: Adrs): Uint8Array {
  if (z === 0) { const sk = forsSk(c, a, i); setHeight(a, 0); setIndex(a, i); return Fh(c, a, sk); }
  const l = forsNode(c, 2 * i, z - 1, a), r = forsNode(c, 2 * i + 1, z - 1, a);
  setHeight(a, z); setIndex(a, i);
  return Fh(c, a, concatBytes(l, r));
}
type ForsSig = { sk: Uint8Array; auth: Uint8Array[] }[];
/** Algorithm 16. */
function forsSign(c: Ctx, md: Uint8Array, a: Adrs): ForsSig {
  const { k, a: A } = c.p;
  return base2b(md, A, k).map((ix, i) => ({
    sk: forsSk(c, a, i * 2 ** A + ix),
    auth: Array.from({ length: A }, (_, j) => forsNode(c, i * 2 ** (A - j) + (Math.floor(ix / 2 ** j) ^ 1), j, a)),
  }));
}
/** Algorithm 17. */
function forsPkFromSig(c: Ctx, sig: ForsSig, md: Uint8Array, a: Adrs): Uint8Array {
  const { k, a: A } = c.p;
  const roots = base2b(md, A, k).map((ix, i) => {
    setHeight(a, 0); setIndex(a, i * 2 ** A + ix);
    let node = Fh(c, a, sig[i].sk);
    for (let j = 0; j < A; j++) {
      setHeight(a, j + 1);
      if (Math.floor(ix / 2 ** j) % 2 === 0) { setIndex(a, index(a) / 2); node = Fh(c, a, concatBytes(node, sig[i].auth[j])); }
      else { setIndex(a, (index(a) - 1) / 2); node = Fh(c, a, concatBytes(sig[i].auth[j], node)); }
    }
    return node;
  });
  return Fh(c, skAdrs(a, T.FORS_ROOTS), concatBytes(...roots));
}

// ---- SLH-DSA (§9–10) ----
/** Algorithm 18. */
export function keyGen(p: Params, skSeed: Uint8Array, skPrf: Uint8Array, pkSeed: Uint8Array) {
  const a = new Uint8Array(32);
  setLayer(a, p.d - 1);
  const pkRoot = xmssNode(ctx(p, pkSeed, skSeed), 0, p.hp, a);
  return { sk: concatBytes(skSeed, skPrf, pkSeed, pkRoot), pk: concatBytes(pkSeed, pkRoot) };
}

/** The digest split of Algorithms 19–20: FORS message, tree index and leaf index. */
function split(p: Params, digest: Uint8Array) {
  const mdLen = Math.ceil((p.k * p.a) / 8), treeBits = p.h - p.h / p.d, treeLen = Math.ceil(treeBits / 8), leafBits = p.h / p.d, leafLen = Math.ceil(leafBits / 8);
  const md = digest.subarray(0, mdLen);
  let idxTree = 0n;
  for (const b of digest.subarray(mdLen, mdLen + treeLen)) idxTree = (idxTree << 8n) | BigInt(b);
  idxTree &= (1n << BigInt(treeBits)) - 1n;
  let idxLeaf = 0;
  for (const b of digest.subarray(mdLen + treeLen, mdLen + treeLen + leafLen)) idxLeaf = idxLeaf * 256 + b;
  return { md, idxTree, idxLeaf: idxLeaf % 2 ** leafBits };
}
const flatXmss = (s: XmssSig) => concatBytes(...s.sig, ...s.auth);
const flatFors = (s: ForsSig) => concatBytes(...s.flatMap((t) => [t.sk, ...t.auth]));

/** Algorithm 19 (slh_sign_internal); addrnd = null signs deterministically (opt_rand = PK.seed). */
export function signInternal(p: Params, m: Uint8Array, sk: Uint8Array, addrnd: Uint8Array | null) {
  const n = p.n, skSeed = sk.subarray(0, n), skPrf = sk.subarray(n, 2 * n), pkSeed = sk.subarray(2 * n, 3 * n), pkRoot = sk.subarray(3 * n);
  const c = ctx(p, pkSeed, skSeed);
  const R = PRFmsg(p, skPrf, addrnd ?? pkSeed, m);
  const { md, idxTree, idxLeaf } = split(p, Hmsg(p, R, pkSeed, pkRoot, m));
  const a = new Uint8Array(32);
  setTree(a, idxTree); setType(a, T.FORS_TREE); setKeyPair(a, idxLeaf);
  const fors = forsSign(c, md, a);
  const pkFors = forsPkFromSig(c, fors, md, a);
  const ht = htSign(c, pkFors, idxTree, idxLeaf);
  return { sig: concatBytes(R, flatFors(fors), ...ht.map(flatXmss)), R, idxTree, idxLeaf, md, fors, ht };
}

/** Algorithm 20 (slh_verify_internal). */
export function verifyInternal(p: Params, m: Uint8Array, sig: Uint8Array, pk: Uint8Array): boolean {
  if (sig.length !== sizes(p).sig) return false;
  const n = p.n, { len } = lens(p), pkSeed = pk.subarray(0, n), pkRoot = pk.subarray(n);
  const c = ctx(p, pkSeed, new Uint8Array(0));
  const R = sig.subarray(0, n);
  let o = n;
  const take = () => { const v = sig.subarray(o, o + n); o += n; return v; };
  const fors: ForsSig = Array.from({ length: p.k }, () => ({ sk: take(), auth: Array.from({ length: p.a }, take) }));
  const ht: XmssSig[] = Array.from({ length: p.d }, () => ({ sig: Array.from({ length: len }, take), auth: Array.from({ length: p.hp }, take) }));
  const { md, idxTree, idxLeaf } = split(p, Hmsg(p, R, pkSeed, pkRoot, m));
  const a = new Uint8Array(32);
  setTree(a, idxTree); setType(a, T.FORS_TREE); setKeyPair(a, idxLeaf);
  return htVerify(c, forsPkFromSig(c, fors, md, a), ht, idxTree, idxLeaf, pkRoot);
}

/** Algorithms 22 and 24, pure: M' = 0 ‖ |ctx| ‖ ctx ‖ M. */
const external = (m: Uint8Array, context: Uint8Array) => concatBytes(Uint8Array.of(0, context.length), context, m);
export const sign = (p: Params, m: Uint8Array, context: Uint8Array, sk: Uint8Array, addrnd: Uint8Array | null) => signInternal(p, external(m, context), sk, addrnd);
export const verify = (p: Params, m: Uint8Array, sig: Uint8Array, context: Uint8Array, pk: Uint8Array) => context.length <= 255 && verifyInternal(p, external(m, context), sig, pk);

// ---- for the view: one WOTS+ key on its own ----
/** A standalone WOTS+ key pair (chains of w = 16) and a signature, with every chain's start, signed value and end. */
export function wotsDemo(p: Params, seed: Uint8Array, m: Uint8Array) {
  const c = ctx(p, seed, seed), a = new Uint8Array(32);
  setType(a, T.WOTS_HASH);
  const digits = wotsDigits(p, m), sa = skAdrs(a, T.WOTS_PRF);
  const chains = digits.map((d, i) => { setChain(sa, i); const sk = PRF(c, sa); setChain(a, i); return { sk, digit: d, sig: chain(c, sk, 0, d, a), end: chain(c, sk, 0, W - 1, a) }; });
  return { digits, chains };
}
