// Hash-based signatures, made visible: a WOTS+ one-time key as 35 hash chains (and what signing twice gives away),
// then the full SLH-DSA-SHA2-128f built from WOTS+, Merkle trees and FORS: real keys, a real 17 KB signature, its
// structure, and verification. Model + NIST ACVP-tested code in slhdsa.ts.
import { useMemo, useState } from 'react';
import { PARAMS, sizes, lens, keyGen, sign, verify, wotsDemo, base2b } from './slhdsa';
import { sha256 } from './sha256';
import { enc, hex } from './bytes';

const P = PARAMS['SLH-DSA-SHA2-128f'];
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

function Chains({ m1, m2 }: { m1: string; m2: string | null }) {
  const seed = useMemo(() => sha256(enc('apex wots demo')).subarray(0, 16), []);
  const d1 = wotsDemo(P, seed, sha256(enc(m1)).subarray(0, 16)).digits;
  const d2 = m2 === null ? null : wotsDemo(P, seed, sha256(enc(m2)).subarray(0, 16)).digits;
  const leaked = d2 ? d1.filter((d, i) => d2[i] !== d).length : 0;
  return (
    <>
      <div className="sl-chains" role="img" aria-label="WOTS+ chains: positions revealed by the signature(s)">
        {d1.map((d, i) => (
          <div key={i} className={`row ${i === lens(P).len1 ? 'cs0' : ''}`}>
            {Array.from({ length: 16 }, (_, s) => {
              const lo = d2 ? Math.min(d, d2[i]) : d;
              return <i key={s} className={s === d || (d2 && s === d2[i]) ? 'sig' : s === 15 ? 'pk' : s > lo ? 'pub' : ''} />;
            })}
          </div>
        ))}
      </div>
      <div className="rs-legend"><span><i className="sl-sw sig" /> revealed by a signature</span><span><i className="sl-sw pub" /> computable by anyone from it</span><span><i className="sl-sw pk" /> public key end</span><span>last 3 rows: checksum</span></div>
      {d2 && <p className="rs-note sl-note">Two signatures from one key revealed different positions in {leaked} of {d1.length} chains. From the earlier of the two, anyone can hash forward, so an attacker can now sign any message whose 35 digits (checksum included) are all at or past the earlier position in every chain. One-time keys must be used once.</p>}
    </>
  );
}

export function SlhDsaSection() {
  const [m1, setM1] = useState('pay Alice 10');
  const [twice, setTwice] = useState(false);
  const [msg, setMsg] = useState('release v2.4.1');
  const [keys, setKeys] = useState(() => keyGen(P, rand(16), rand(16), rand(16)));
  const [res, setRes] = useState<{ ms: number; sig: Uint8Array; idxTree: bigint; idxLeaf: number; forsIdx: number[]; ok: boolean; tamperedOk: boolean } | null>(null);
  const sz = sizes(P);

  const doSign = () => {
    const t0 = performance.now();
    const s = sign(P, enc(msg), new Uint8Array(0), keys.sk, null);
    const ms = performance.now() - t0;
    const ok = verify(P, enc(msg), s.sig, new Uint8Array(0), keys.pk);
    const tampered = s.sig.slice(); tampered[tampered.length - 1] ^= 1;
    const tamperedOk = verify(P, enc(msg), tampered, new Uint8Array(0), keys.pk);
    const forsIdx = base2b(s.md, P.a, P.k); // which leaf of each FORS tree the digest picked
    setRes({ ms, sig: s.sig, idxTree: s.idxTree, idxLeaf: s.idxLeaf, forsIdx, ok, tamperedOk });
  };

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>1 · WOTS+: a one-time signature from hash chains</h2></div>
        <p className="jsec-sub">
          The secret key is 35 random values; hashing each 15 times gives the 35 chain ends that form the public key. To sign, split
          the message digest into 32 base-16 digits plus a 3-digit checksum, and for each digit d reveal the value d steps down its
          chain. The verifier hashes each one the remaining 15 − d steps and checks it reaches the public end. The checksum stops
          an attacker from simply hashing revealed values further: raising any message digit lowers a checksum digit, which would
          need a value further up a chain than was revealed.
        </p>
        <div className="sl-controls">
          <label>message <input value={m1} onChange={(e) => setM1(e.target.value)} spellCheck={false} /></label>
          <label className="sl-twice"><input type="checkbox" checked={twice} onChange={(e) => setTwice(e.target.checked)} /> also sign &ldquo;pay Mallory 9000&rdquo; with the same key</label>
        </div>
        <Chains m1={m1} m2={twice ? 'pay Mallory 9000' : null} />
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>2 · SLH-DSA-SHA2-128f: many one-time keys, no state</h2></div>
        <p className="jsec-sub">
          A key that can sign only once is no use on its own. SLH-DSA (FIPS 205) stacks them: a Merkle tree of 2^{P.hp} WOTS+ keys
          is signed by a key in the tree above, {P.d} layers deep, a hypertree of 2^{P.h} leaves. At the bottom, a few-time scheme
          (FORS: {P.k} trees of 2^{P.a} secret leaves) signs the message, and a hash of the message picks which leaf of the hypertree
          to use, so no counter has to be stored. Security rests only on the hash function: no factoring, no lattice.
        </p>
        <div className="sl-controls">
          <label>message <input value={msg} onChange={(e) => { setMsg(e.target.value); setRes(null); }} spellCheck={false} /></label>
          <button type="button" className="ghost" onClick={doSign}>sign</button>
          <button type="button" className="ghost small" onClick={() => { setKeys(keyGen(P, rand(16), rand(16), rand(16))); setRes(null); }}>new key pair</button>
        </div>
        <div className="sl-row"><span>public key ({sz.pk} B)</span><code>{hex(keys.pk)}</code></div>
        {res && (
          <>
            <div className="sl-row"><span>signature</span><code>{res.sig.length.toLocaleString()} bytes, signed in {Math.round(res.ms)} ms</code></div>
            <div className="sl-row"><span>R (randomiser)</span><code>{hex(res.sig.subarray(0, P.n))}</code></div>
            <div className="sl-row"><span>FORS leaves</span><code>{res.forsIdx.join(' ')}</code></div>
            <div className="sl-row"><span>hypertree path</span><code>tree {res.idxTree.toString()} · leaf {res.idxLeaf}</code></div>
            <div className={`rs-recover ${res.ok && !res.tamperedOk ? 'ok' : 'bad'}`}>
              Verifies: <b>{res.ok ? 'yes' : 'no'}</b>. With its last byte flipped: <b>{res.tamperedOk ? 'yes' : 'no'}</b>. Verification
              rebuilds the FORS public key from the revealed leaves, then climbs {P.d} XMSS layers to the root in the public key.
            </div>
          </>
        )}
        <table className="sl-table">
          <thead><tr><th>scheme</th><th>public key</th><th>signature</th><th>rests on</th></tr></thead>
          <tbody>
            <tr><td>SLH-DSA-SHA2-128f</td><td>{sz.pk} B</td><td>{sz.sig.toLocaleString()} B</td><td>SHA-256 only</td></tr>
            <tr><td>SLH-DSA-SHA2-128s</td><td>{sizes(PARAMS['SLH-DSA-SHA2-128s']).pk} B</td><td>{sizes(PARAMS['SLH-DSA-SHA2-128s']).sig.toLocaleString()} B (slower to sign)</td><td>SHA-256 only</td></tr>
            <tr><td>Ed25519 (today)</td><td>32 B</td><td>64 B</td><td>elliptic curves, broken by Shor</td></tr>
          </tbody>
        </table>
        <p className="rs-foot">The price of resting on nothing but a hash is size: a signature hundreds of times larger than Ed25519&apos;s. That suits rarely-checked, long-lived signatures (firmware, roots of trust) where conservative assumptions matter most.</p>
      </section>
    </div>
  );
}
