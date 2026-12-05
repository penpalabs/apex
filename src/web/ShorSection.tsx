// Shor's algorithm, made visible: factor 15 or 21 by finding the period of a^x mod N. The quantum part (superposition,
// controlled modular multiplications, inverse QFT) is simulated in full; measure it one shot at a time and follow the
// classical finish: continued fractions → r → gcd → factors. Model + brute-force-checked tests in shor.ts.
import { useMemo, useState } from 'react';
import { periodFinding, countingDistribution, periodFromMeasurement, factorsFromPeriod, sizes, coprimes } from './shor';
import { modpow } from './ntt';

interface Run { c: number; text: string; ok: boolean }

export function ShorSection() {
  const [N, setN] = useState(15);
  const [a, setA] = useState(7);
  const [runs, setRuns] = useState<Run[]>([]);
  const { t, w } = sizes(N);
  const aa = coprimes(N).includes(a) ? a : coprimes(N)[0];
  const dist = useMemo(() => countingDistribution(periodFinding(N, aa), t), [N, aa, t]);
  const top = Math.max(...dist);
  const powers = Array.from({ length: 13 }, (_, x) => modpow(aa, x, N));

  const pick = (n: number, x: number) => { setN(n); setA(x); setRuns([]); };
  const measureOnce = () => {
    let r = Math.random(), c = 0;
    while (c < dist.length - 1 && r >= dist[c]) r -= dist[c++];
    const { r: period, q, tried } = periodFromMeasurement(c, t, N, aa);
    const conv = tried.map(([p, q]) => `${p}/${q}`).join(', ') || 'none';
    let text = `c = ${c}: c/2^${t} = ${c}/${2 ** t} ≈ ${(c / 2 ** t).toFixed(4)}; convergents with denominator ≤ ${N}: ${conv}. `;
    let ok = false;
    if (period === null) text += 'No convergent denominator q ≥ 2, nor 2q, 3q or 4q, has a^q ≡ 1: this run tells us nothing (c = 0 always does this). Measure again.';
    else {
      const f = factorsFromPeriod(N, aa, period);
      text += q === period ? `q = ${q}: ${aa}^${q} mod ${N} = 1, so r = ${q}. ` : `q = ${q} is a divisor of the period (${aa}^${q} mod ${N} ≠ 1), but ${period} = ${period / q!}·${q} works: r = ${period}. `;
      text += `${f.reason}.`;
      if (f.factors) { text += ` ${N} = ${f.factors[0]} × ${f.factors[1]}.`; ok = true; }
    }
    setRuns((x) => [{ c, text, ok }, ...x].slice(0, 6));
  };

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>1 · Factoring is period finding</h2></div>
        <div className="sh-controls">
          <div className="seg" role="group" aria-label="number to factor">
            {[15, 21].map((n) => <button key={n} type="button" className={n === N ? 'on' : ''} aria-pressed={n === N} onClick={() => pick(n, n === 15 ? 7 : 2)}>N = {n}</button>)}
          </div>
          <label>a <select value={aa} onChange={(e) => pick(N, +e.target.value)}>{coprimes(N).map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        </div>
        <p className="jsec-sub">
          Pick a coprime to N. The powers a^x mod N repeat with some period r. If r is even and a^(r/2) ≢ −1, then
          a^r − 1 = (a^(r/2) − 1)(a^(r/2) + 1) ≡ 0 (mod N), so each bracket shares a factor with N, found by gcd. Finding r
          classically means walking the sequence; for a 2048-bit N that is hopeless.
        </p>
        <div className="sh-powers" aria-label={`${aa}^x mod ${N}`}>
          {powers.map((v, x) => <div key={x} className={v === 1 && x > 0 ? 'one' : ''}><span>x = {x}</span><b>{v}</b></div>)}
        </div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>2 · The quantum part</h2></div>
        <p className="jsec-sub">
          {t} counting qubits in uniform superposition and {w} work qubits holding 1 ({t + w} qubits, {(2 ** (t + w)).toLocaleString()} amplitudes).
          Each counting qubit j controls a multiplication of the work register by {aa}^(2^j) mod {N}, which leaves the work register
          holding {aa}^x mod {N} for every x at once, entangled with x. The inverse QFT on the counting register turns that period
          into peaks near multiples of 2^{t}/r. (The modular multiplications are applied as permutations of basis states, which is what
          their reversible circuit computes; the H gates and the inverse QFT are simulated gate by gate.)
        </p>
        <svg className="sh-hist" viewBox={`0 0 ${dist.length} 100`} preserveAspectRatio="none" role="img" aria-label="probability of each counting-register outcome">
          {dist.map((p, c) => p > 1e-4 && <rect key={c} x={c} width="1" y={100 - (p / top) * 96} height={(p / top) * 96} />)}
        </svg>
        <div className="rs-legend"><span>outcomes c = 0 … {2 ** t - 1}; taller = more likely</span></div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>3 · Measure, then finish classically</h2></div>
        <div className="sh-controls">
          <button type="button" className="ghost" onClick={measureOnce}>measure once</button>
          {runs.length > 0 && <button type="button" className="ghost small" onClick={() => setRuns([])}>clear</button>}
        </div>
        <ol className="sh-runs">
          {runs.map((r, k) => <li key={k} className={r.ok ? 'ok' : 'bad'}>{r.text}</li>)}
        </ol>
        {runs.length === 0 && <p className="rs-note">Each measurement gives one c. Most runs give the period; some do not, and you simply run again.</p>}
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>Why this ends RSA and elliptic curves</h2></div>
        <p className="jsec-sub">
          RSA&apos;s security is the difficulty of factoring N; the same period finding also solves discrete logarithms, which is what
          elliptic-curve Diffie–Hellman and ECDSA rely on. Both fall in polynomial time once a large, error-corrected quantum computer
          exists; published estimates for RSA-2048 run to hundreds of thousands of physical qubits or more, far beyond today&apos;s
          machines. Data encrypted today can be recorded and decrypted then, which is why key exchange is moving to ML-KEM now.
          Lattice problems such as Module-LWE have no hidden period of this kind for Shor&apos;s algorithm to find.
        </p>
      </section>
    </div>
  );
}
