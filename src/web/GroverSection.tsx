// Grover's search, made visible: mark items, then step through oracle (marked amplitudes flip sign) and diffusion
// (every amplitude reflects about the mean) and watch the marked amplitudes grow, peak and overshoot, against the
// closed-form curve. Model + closed-form-checked tests in grover.ts.
import { useMemo, useState } from 'react';
import { trace, successProbability, closedForm, bestIterations } from './grover';
import { ket } from './quantum';

export function GroverSection() {
  const [n, setN] = useState(4);
  const [marked, setMarked] = useState<number[]>([11]);
  const [i, setI] = useState(0);
  const N = 2 ** n, M = marked.length;
  const best = bestIterations(n, M);
  const kMax = best + 3;
  const steps = useMemo(() => trace(n, marked, kMax), [n, marked, kMax]);
  const cur = steps[Math.min(i, steps.length - 1)];
  const amps = cur.state.amp.map((a) => a.re); // Grover's amplitudes stay real
  const mean = amps.reduce((x, y) => x + y, 0) / N;
  const top = Math.max(...amps.map(Math.abs), 1e-9);
  const k = Math.floor((Math.min(i, steps.length - 1) + 1) / 2);
  const p = successProbability(cur.state, marked);

  const toggle = (t: number) => {
    const next = marked.includes(t) ? marked.filter((x) => x !== t) : [...marked, t];
    if (next.length === 0 || next.length > Math.max(1, N / 4)) return; // keep 1 … N/4 marked
    setMarked(next); setI(0);
  };
  const setQubits = (v: number) => { setN(v); setMarked([Math.min(...marked.map((t) => t % 2 ** v))]); setI(0); };

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>Search {N} items with {n} qubits</h2></div>
        <div className="gv-controls">
          <label>qubits <input type="range" min={2} max={7} value={n} onChange={(e) => setQubits(+e.target.value)} /><b>{n}</b> → N = {N}</label>
          <span className="rs-note">click bars to mark items (1 to {Math.max(1, N / 4)})</span>
        </div>
        <p className="jsec-sub">
          Start with every item equally likely (H on each qubit). The oracle recognises the marked item{M > 1 ? 's' : ''} and flips
          {M > 1 ? ' their' : ' its'} amplitude&apos;s sign, which changes no probability yet. The diffusion then reflects every amplitude
          about the mean (dashed line): the flipped one sits far below the mean, so it lands far above it.
        </p>
        <div className="gv-controls">
          <button type="button" className="ghost small" onClick={() => setI(0)} disabled={i === 0}>reset</button>
          <button type="button" className="ghost small" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>back</button>
          <button type="button" className="ghost small" onClick={() => setI((x) => Math.min(steps.length - 1, x + 1))} disabled={i >= steps.length - 1}>step</button>
          <button type="button" className="ghost small" onClick={() => setI(2 * best)}>jump to the best ({best} iteration{best === 1 ? '' : 's'})</button>
          <span className="gv-now">{cur.label} · P(marked) = <b>{p.toFixed(4)}</b></span>
        </div>
        <svg className="gv-bars" viewBox={`0 0 ${N * 10} 140`} preserveAspectRatio="none" role="img" aria-label="amplitudes, marked items highlighted">
          <line x1="0" x2={N * 10} y1="70" y2="70" className="axis" />
          {amps.map((a, t) => {
            const h = (Math.abs(a) / top) * 64;
            return <rect key={t} x={t * 10 + 1} width="8" y={a >= 0 ? 70 - h : 70} height={Math.max(h, 0.5)} className={marked.includes(t) ? 'mk' : ''} onClick={() => toggle(t)}><title>{ket(t, n)}: {a.toFixed(4)}</title></rect>;
          })}
          <line x1="0" x2={N * 10} y1={70 - (mean / top) * 64} y2={70 - (mean / top) * 64} className="mean" />
        </svg>
        <div className="rs-legend"><span><i className="gv-sw mk" /> marked</span><span><i className="gv-sw" /> other items</span><span>dashed: mean amplitude</span></div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>When to stop</h2></div>
        <p className="jsec-sub">
          With sin θ = √(M/N), after k iterations the marked items hold probability sin²((2k+1)θ). It peaks at k = {best} and then
          falls again: Grover is a rotation, and turning past the target overshoots it. A classical search checks about N/(2M) ={' '}
          {(N / (2 * M)).toFixed(1)} items on average; Grover needs {best} oracle call{best === 1 ? '' : 's'}.
        </p>
        <svg className="gv-curve" viewBox="0 0 300 110" role="img" aria-label="success probability against iterations">
          <line x1="20" x2="290" y1="95" y2="95" className="axis" /><line x1="20" x2="20" y1="10" y2="95" className="axis" />
          <polyline className="cf" points={Array.from({ length: 101 }, (_, j) => { const kk = (j / 100) * kMax; return `${20 + (kk / kMax) * 270},${95 - closedForm(n, M, kk) * 85}`; }).join(' ')} />
          {Array.from({ length: kMax + 1 }, (_, kk) => <circle key={kk} cx={20 + (kk / kMax) * 270} cy={95 - successProbability(steps[2 * kk].state, marked) * 85} r={kk === k ? 4.5 : 2.8} className={kk === best ? 'best' : kk === k ? 'cur' : 'pt'} />)}
          <text x="4" y="14">1</text><text x="4" y="98">0</text><text x="282" y="107">k</text>
        </svg>
        <div className="rs-legend"><span>line: sin²((2k+1)θ)</span><span>dots: simulated after k iterations</span><span><i className="gv-sw best" /> best k</span></div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>What it means for keys</h2></div>
        <p className="jsec-sub">
          Searching a b-bit key space is N = 2^b with one marked key, so Grover needs about (π/4)·2^(b/2) iterations: AES-128
          drops to roughly 2⁶⁴ and AES-256 to 2¹²⁸. The speed-up is a square root, not exponential, and each iteration is a full
          AES evaluation on an error-corrected quantum computer, run one after another. So symmetric keys are lengthened rather
          than replaced: NSA&apos;s CNSA 2.0 suite specifies AES-256. Public-key schemes are different: Shor&apos;s algorithm breaks
          RSA and elliptic curves outright, which is why they are being replaced by ML-KEM and ML-DSA.
        </p>
      </section>
    </div>
  );
}
