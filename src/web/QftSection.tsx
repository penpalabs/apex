// The quantum Fourier transform, made visible: on a basis state |x⟩ every output is equally likely and x lives only in
// the phases (each output qubit on the equator at a binary fraction of x); on a periodic input the output probability
// gathers at multiples of N/r. Model + DFT-checked tests in qft.ts.
import { useMemo, useState } from 'react';
import { qft, qftGates, periodic } from './qft';
import { basis, probabilities, ket } from './quantum';
import { BlochSphere } from './BlochSphere';

function Dial({ re, im, scale }: { re: number; im: number; scale: number }) {
  const r = Math.hypot(re, im) / scale;
  return (
    <svg viewBox="-12 -12 24 24" className="qf-dial" aria-hidden="true">
      <circle r="10" className="ring" />
      {r > 1e-6 && <line x1="0" y1="0" x2={10 * r * (re / Math.hypot(re, im))} y2={-10 * r * (im / Math.hypot(re, im))} />}
    </svg>
  );
}

export function QftSection() {
  const [n, setN] = useState(3);
  const [mode, setMode] = useState<'basis' | 'periodic'>('basis');
  const [x, setX] = useState(5);
  const [r, setR] = useState(4);
  const [off, setOff] = useState(1);
  const N = 2 ** n;
  const input = useMemo(() => (mode === 'basis' ? basis(n, Math.min(x, N - 1)) : periodic(n, Math.min(r, N - 1), Math.min(off, Math.min(r, N - 1) - 1))), [mode, n, x, r, off, N]);
  const out = useMemo(() => qft(input), [input]);
  const pin = probabilities(input), pout = probabilities(out);
  const maxAmp = Math.max(...out.amp.map((a) => Math.hypot(a.re, a.im)));
  const gates = qftGates(n);
  const rr = Math.min(r, N - 1);

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>Input</h2></div>
        <div className="qf-controls">
          <label>qubits <input type="range" min={2} max={5} value={n} onChange={(e) => setN(+e.target.value)} /><b>{n}</b> (N = {N})</label>
          <div className="seg" role="group" aria-label="input">
            <button type="button" className={mode === 'basis' ? 'on' : ''} aria-pressed={mode === 'basis'} onClick={() => setMode('basis')}>basis state |x⟩</button>
            <button type="button" className={mode === 'periodic' ? 'on' : ''} aria-pressed={mode === 'periodic'} onClick={() => setMode('periodic')}>periodic input</button>
          </div>
          {mode === 'basis'
            ? <label>x <input type="range" min={0} max={N - 1} value={Math.min(x, N - 1)} onChange={(e) => setX(+e.target.value)} /><b>{Math.min(x, N - 1)}</b> = {Math.min(x, N - 1).toString(2).padStart(n, '0')}₂</label>
            : <>
              <label>period r <input type="range" min={1} max={N - 1} value={rr} onChange={(e) => setR(+e.target.value)} /><b>{rr}</b></label>
              <label>offset <input type="range" min={0} max={rr - 1} value={Math.min(off, rr - 1)} onChange={(e) => setOff(+e.target.value)} /><b>{Math.min(off, rr - 1)}</b></label>
            </>}
        </div>
        <div className="qf-bars" aria-label="input probabilities">
          {pin.map((p, i) => <div key={i} title={`${ket(i, n)}: ${p.toFixed(3)}`}><i style={{ height: `${100 * p / Math.max(...pin)}%` }} /><span>{i}</span></div>)}
        </div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>Output of the QFT</h2></div>
        {mode === 'basis' ? (
          <p className="jsec-sub">
            Every one of the {N} outcomes now has probability 1/{N}: measuring would tell you nothing about x. x is in the phases.
            Amplitude y turns by 2π·x·y/{N} (dials below), and the state is a product of single qubits: output qubit j sits on the
            equator at angle 2π·x/2^({n}−j), so the top qubit holds x&apos;s last bit, the next one its last two, and so on.
          </p>
        ) : (
          <p className="jsec-sub">
            Input: every {rr}-th basis state from {Math.min(off, rr - 1)}. The output probability gathers at multiples of N/r = {(N / rr).toFixed(2)}
            {N % rr === 0 ? ', exactly, because r divides N' : ': not a whole number, so the peaks spread to the nearest outcomes'}; the offset changes only phases.
            Shor&apos;s algorithm reads a period this way, and recovers it from a blurred peak with continued fractions.
          </p>
        )}
        <div className="qf-bars out" aria-label="output probabilities">
          {pout.map((p, i) => {
            const mult = mode === 'periodic' && Math.abs(i * rr / N - Math.round(i * rr / N)) < 1e-9;
            return <div key={i} className={mult ? 'mult' : ''} title={`${ket(i, n)}: ${p.toFixed(4)}`}><i style={{ height: `${100 * p / Math.max(...pout)}%` }} /><span>{i}</span></div>;
          })}
        </div>
        {mode === 'periodic' && <div className="rs-legend"><span><i className="qf-sw mult" /> multiples of N/r</span></div>}
        <div className="qf-dials" aria-label="output amplitudes as phase dials">
          {out.amp.map((a, i) => <div key={i}><Dial re={a.re} im={a.im} scale={maxAmp} /><span>{i}</span></div>)}
        </div>
        {mode === 'basis' && (
          <div className="qf-blochs">{Array.from({ length: n }, (_, j) => <BlochSphere key={j} s={out} q={j} label={`output qubit ${j}`} />)}</div>
        )}
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>The circuit</h2></div>
        <p className="jsec-sub">
          For each qubit from the most significant down: H, then a phase rotation by π/2^d controlled by each qubit d places
          below; then the qubit order is reversed. {gates.filter((g) => g.kind !== 'SWAP').length} gates and {gates.filter((g) => g.kind === 'SWAP').length} swap{gates.filter((g) => g.kind === 'SWAP').length === 1 ? '' : 's'} for
          {' '}{n} qubits, where a classical FFT of the same {N} amplitudes takes about N·log₂N = {N * n} operations.
        </p>
        <div className="qb-circuit" aria-label="QFT gates in order">
          {gates.map((g, k) => <code key={k}>{g.kind === 'H' ? `H q${g.target}` : g.kind === 'P' ? `R(π/${2 ** Math.round(Math.log2(Math.PI / g.angle!))}) q${g.control}→q${g.target}` : `SWAP q${g.target} q${g.control}`}</code>)}
        </div>
      </section>
    </div>
  );
}
