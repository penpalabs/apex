// ML-KEM (FIPS 203), made visible: generate a key pair from two 32-byte seeds, encapsulate a shared key, decapsulate
// it, and look at what decryption actually sees: 256 coefficients sitting near 0 or q/2 plus noise. Tamper with one
// ciphertext byte to see implicit rejection. Model + NIST ACVP-tested code in mlkem.ts.
import { useMemo, useState } from 'react';
import { PARAMS, sizes, keyGen, encaps, decaps, kpkeKeyGen, kpkeDecrypt, Q, type Params } from './mlkem';
import { hex } from './bytes';

type SetName = keyof typeof PARAMS;
const rand32 = () => crypto.getRandomValues(new Uint8Array(32));
const centred = (x: number) => (x > Q / 2 ? x - Q : x);
const short = (b: Uint8Array, n = 24) => `${hex(b.subarray(0, n))}…`;

function Coeffs({ title, polys }: { title: string; polys: number[][] }) {
  const counts = new Map<number, number>();
  for (const f of polys) for (const x of f) { const c = centred(x); counts.set(c, (counts.get(c) ?? 0) + 1); }
  const keys = [...counts.keys()].sort((a, b) => a - b);
  const max = Math.max(...counts.values());
  return (
    <div className="mk-hist" aria-label={`${title} coefficient histogram`}>
      <div className="mk-hist-t">{title}: {polys.length}×256 coefficients, all in [{keys[0]}, {keys[keys.length - 1]}]</div>
      <div className="mk-bars">{keys.map((k) => <div key={k}><i style={{ height: `${(100 * (counts.get(k) ?? 0)) / max}%` }} /><span>{k}</span></div>)}</div>
    </div>
  );
}

export function MlKemSection() {
  const [setName, setSet] = useState<SetName>('ML-KEM-512');
  const [seeds, setSeeds] = useState(() => ({ d: rand32(), z: rand32(), m: rand32() }));
  const [tamper, setTamper] = useState(false);
  const p: Params = PARAMS[setName];
  const sz = sizes(p);

  const run = useMemo(() => {
    const pke = kpkeKeyGen(p, seeds.d);
    const { ek, dk } = keyGen(p, seeds.d, seeds.z);
    const { K, c } = encaps(p, ek, seeds.m);
    const c2 = c.slice();
    if (tamper) c2[0] ^= 1;
    const dec = decaps(p, dk, c2);
    const { w } = kpkeDecrypt(p, dk.subarray(0, 384 * p.k), c2);
    return { pke, ek, dk, K, c: c2, dec, w };
  }, [p, seeds, tamper]);

  const dist = run.w.map((x) => Math.min(x, Q - x, Math.abs(x - Math.ceil(Q / 2))));
  const worst = Math.max(...dist);
  const match = !run.dec.rejected && hex(run.dec.K) === hex(run.K);

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>Parameters</h2></div>
        <div className="mk-controls">
          <div className="seg" role="group" aria-label="parameter set">
            {(Object.keys(PARAMS) as SetName[]).map((s) => <button key={s} type="button" className={s === setName ? 'on' : ''} aria-pressed={s === setName} onClick={() => setSet(s)}>{s}</button>)}
          </div>
          <button type="button" className="ghost small" onClick={() => setSeeds({ d: rand32(), z: rand32(), m: rand32() })}>new random seeds</button>
        </div>
        <table className="mk-sizes">
          <thead><tr><th /><th>{setName}</th><th>X25519 (today)</th></tr></thead>
          <tbody>
            <tr><td>public key (ek)</td><td>{sz.ek} bytes</td><td>32 bytes</td></tr>
            <tr><td>ciphertext / key share back</td><td>{sz.ct} bytes</td><td>32 bytes</td></tr>
            <tr><td>secret key (dk)</td><td>{sz.dk} bytes</td><td>32 bytes</td></tr>
            <tr><td>shared secret</td><td>{sz.ss} bytes</td><td>32 bytes</td></tr>
          </tbody>
        </table>
        <p className="jsec-sub">Module rank k = {p.k}: vectors of {p.k} polynomials of degree &lt; 256 over Z<sub>{Q}</sub>, secret noise from a centred binomial with η₁ = {p.eta1}, ciphertext compressed to {p.du} and {p.dv} bits per coefficient. Bigger k, harder lattice, bigger keys.</p>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>1 · Key generation</h2></div>
        <p className="jsec-sub">
          From seed d, G = SHA3-512 gives ρ (public) and σ (secret). ρ expands with SHAKE128 into a {p.k}×{p.k} matrix A of
          uniformly random polynomials; σ expands into a secret s and an error e with tiny coefficients. The public key is
          t = A·s + e plus ρ: recovering s from it is the Module-LWE problem, with no periodic structure for Shor&apos;s algorithm to use.
        </p>
        <div className="mk-row"><span>ρ</span><code>{hex(run.pke.rho)}</code></div>
        <div className="mk-hists"><Coeffs title="secret s" polys={run.pke.s} /><Coeffs title="error e" polys={run.pke.e} /></div>
        <div className="mk-row"><span>ek ({run.ek.length} B)</span><code>{short(run.ek, 32)}</code></div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>2 · Encapsulation</h2></div>
        <p className="jsec-sub">
          The sender picks a random 32-byte m, derives the shared key K and the encryption randomness from G(m ‖ H(ek)), and
          encrypts m: each of its 256 bits becomes 0 or ⌈q/2⌉ = {Math.ceil(Q / 2)} in a polynomial hidden under the public key, plus fresh noise.
        </p>
        <div className="mk-row"><span>K (sender)</span><code>{hex(run.K)}</code></div>
        <div className="mk-row"><span>ciphertext ({run.c.length} B)</span><code>{short(run.c, 32)}</code></div>
        <label className="mk-tamper"><input type="checkbox" checked={tamper} onChange={(e) => setTamper(e.target.checked)} /> flip one bit of the ciphertext in transit</label>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>3 · Decapsulation</h2></div>
        <p className="jsec-sub">
          The receiver computes w = v − sᵀ·u. The secret cancels everything but the message and a sum of small noise terms, so
          each coefficient lands near 0 (bit 0) or near q/2 (bit 1). Rounding fails only if noise pushes one past q/4 = {Math.floor(Q / 4)}.
        </p>
        <svg className="mk-w" viewBox="0 0 1024 120" role="img" aria-label="decrypted coefficients against the 0 and q/2 bands">
          <rect x="0" y="0" width="256" height="120" className="b0" /><rect x="768" y="0" width="256" height="120" className="b0" /><rect x="256" y="0" width="512" height="120" className="b1" />
          {run.w.map((x, i) => <circle key={i} cx={(x / Q) * 1024} cy={6 + (i % 24) * 4} r="2.2" />)}
          <text x="6" y="116">0</text><text x="502" y="116">q/2</text><text x="1006" y="116">q</text>
        </svg>
        <div className="rs-legend"><span><i className="mk-sw b0" /> rounds to 0</span><span><i className="mk-sw b1" /> rounds to 1</span><span>largest noise: <b>{worst}</b> of the {Math.floor(Q / 4)} allowed ({Math.round((100 * worst) / (Q / 4))}%)</span></div>
        <div className="mk-row"><span>K (receiver)</span><code>{hex(run.dec.K)}</code></div>
        <div className={`rs-recover ${match ? 'ok' : 'bad'}`}>
          {match
            ? <>Both sides hold the same 32-byte key. Re-encrypting the recovered m reproduced the ciphertext exactly, so it was not tampered with.</>
            : <>Implicit rejection: the recovered m no longer re-encrypts to the received ciphertext, so decapsulation returns J(z ‖ c), a key derived from the secret z that the sender cannot know, instead of an error message an attacker could learn from.</>}
        </div>
      </section>
    </div>
  );
}
