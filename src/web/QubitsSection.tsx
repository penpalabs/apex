// Qubits & gates, made visible: one qubit on the Bloch sphere with gates as turns of the sphere and measurement as a
// probabilistic collapse; then two qubits, where H and CNOT make a Bell pair whose halves each sit at the centre of
// their own sphere while the pair stays perfectly correlated. Simulator + dense-matrix-checked tests in quantum.ts.
import { useState } from 'react';
import { GATES, basis, apply, cnot, measure, sample, bloch, probabilities, rx, ry, rz, ket, type State, type GateName, type Gate2 } from './quantum';

const ONE: GateName[] = ['H', 'X', 'Y', 'Z', 'S', 'T'];
const fmt = (x: number) => (Math.abs(x) < 5e-10 ? '0' : x.toFixed(3));

function Bloch({ s, q, label }: { s: State; q: number; label: string }) {
  const { x, y, z } = bloch(s, q);
  const R = 70, cx = 90, cy = 88;
  const P = (px: number, py: number, pz: number) => [cx + R * (py - 0.42 * px), cy + R * (-pz + 0.32 * px)];
  const eq = Array.from({ length: 49 }, (_, i) => { const t = (i / 48) * 2 * Math.PI; return P(Math.cos(t), Math.sin(t), 0).join(','); }).join(' ');
  const [tx, ty] = P(x, y, z);
  const len = Math.hypot(x, y, z);
  return (
    <figure className="qb-bloch">
      <svg viewBox="0 0 180 180" role="img" aria-label={`${label}: Bloch vector (${fmt(x)}, ${fmt(y)}, ${fmt(z)})`}>
        <circle cx={cx} cy={cy} r={R} className="sph" />
        <polyline points={eq} className="eq" />
        <line x1={cx} y1={cy - R} x2={cx} y2={cy + R} className="ax" />
        <text x={cx} y={cy - R - 5} textAnchor="middle">|0⟩</text><text x={cx} y={cy + R + 13} textAnchor="middle">|1⟩</text>
        <text x={P(1, 0, 0)[0] - 4} y={P(1, 0, 0)[1] + 12} textAnchor="middle">|+⟩</text><text x={P(0, 1, 0)[0] + 8} y={P(0, 1, 0)[1] + 4}>|+i⟩</text>
        <line x1={cx} y1={cy} x2={tx} y2={ty} className="vec" />
        <circle cx={tx} cy={ty} r={4.5} className="tip" />
      </svg>
      <figcaption>{label}: ({fmt(x)}, {fmt(y)}, {fmt(z)}) · length {fmt(len)}</figcaption>
    </figure>
  );
}

function Shots({ counts, n }: { counts: number[]; n: number }) {
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <div className="qb-shots" aria-label="measurement counts">
      {counts.map((k, i) => <div key={i}><span>{ket(i, n)}</span><i style={{ width: `${(100 * k) / total}%` }} /><b>{k}</b></div>)}
    </div>
  );
}

export function QubitsSection() {
  // one qubit
  const [s1, setS1] = useState<State>(basis(1));
  const [hist1, setHist1] = useState<string[]>([]);
  const [angle, setAngle] = useState(90);
  const [shots1, setShots1] = useState<number[] | null>(null);
  const [last, setLast] = useState<string>('');
  const g1 = (name: string, u: Gate2) => { setS1((s) => apply(s, u, 0)); setHist1((h) => [...h, name]); setShots1(null); setLast(''); };
  const rad = (angle * Math.PI) / 180;
  const p1 = probabilities(s1);

  // two qubits
  const [s2, setS2] = useState<State>(basis(2));
  const [hist2, setHist2] = useState<string[]>([]);
  const [shots2, setShots2] = useState<number[] | null>(null);
  const g2 = (name: string, f: (s: State) => State) => { setS2(f); setHist2((h) => [...h, name]); setShots2(null); };
  const p2 = probabilities(s2);

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>One qubit</h2></div>
        <p className="jsec-sub">
          A qubit is α|0⟩ + β|1⟩ with complex α, β and |α|² + |β|² = 1. Every such state is a point on the Bloch sphere, and a
          gate is a rotation of it. Measuring reads 0 with probability |α|² and leaves the qubit in the state it read.
        </p>
        <div className="qb-controls">
          {ONE.map((g) => <button key={g} type="button" className="ghost" onClick={() => g1(g, GATES[g])}>{g}</button>)}
          <span className="qb-sep" />
          <button type="button" className="ghost" onClick={() => g1(`Rx(${angle}°)`, rx(rad))}>Rx</button>
          <button type="button" className="ghost" onClick={() => g1(`Ry(${angle}°)`, ry(rad))}>Ry</button>
          <button type="button" className="ghost" onClick={() => g1(`Rz(${angle}°)`, rz(rad))}>Rz</button>
          <label>θ <input type="range" min={0} max={360} step={15} value={angle} onChange={(e) => setAngle(+e.target.value)} /><b>{angle}°</b></label>
        </div>
        <div className="qb-grid">
          <Bloch s={s1} q={0} label="qubit" />
          <div className="qb-info">
            <div className="qb-circuit" aria-label="gates applied">|0⟩ {hist1.map((g, i) => <code key={i}>{g}</code>)}</div>
            <table className="qb-amps">
              <thead><tr><th>basis</th><th>amplitude</th><th>probability</th><th>phase</th></tr></thead>
              <tbody>{s1.amp.map((a, i) => (
                <tr key={i}><td>{ket(i, 1)}</td><td>{fmt(a.re)}{a.im < 0 ? ' − ' : ' + '}{fmt(Math.abs(a.im))}i</td><td>{fmt(p1[i])}</td><td>{p1[i] > 1e-9 ? `${Math.round((Math.atan2(a.im, a.re) * 180) / Math.PI)}°` : '—'}</td></tr>
              ))}</tbody>
            </table>
            <div className="qb-controls">
              <button type="button" className="ghost small" onClick={() => setShots1(sample(s1, 100, Math.random))}>measure 100 copies</button>
              <button type="button" className="ghost small" onClick={() => { const m = measure(s1, 0, Math.random()); setS1(m.state); setHist1([...hist1, `M→${m.outcome}`]); setLast(`read ${m.outcome}; the qubit is now ${ket(m.outcome, 1)}`); setShots1(null); }}>measure this one</button>
              <button type="button" className="ghost small" onClick={() => { setS1(basis(1)); setHist1([]); setShots1(null); setLast(''); }}>reset</button>
            </div>
            {last && <p className="rs-note">{last}</p>}
            {shots1 && <Shots counts={shots1} n={1} />}
          </div>
        </div>
        <p className="rs-foot">Try Z on |0⟩: nothing changes, since Z only flips the sign of |1⟩. Now H, Z, H: the phase Z put on |1⟩ becomes a flip, H·Z·H = X. S and T turn the vector about the vertical axis by 90° and 45°, a change measurement in this basis cannot see until a later gate turns it into amplitude.</p>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>Two qubits and entanglement</h2></div>
        <p className="jsec-sub">
          Two qubits are four amplitudes, for |00⟩ … |11⟩ (qubit 1 written first). CNOT flips qubit 1 when qubit 0 is 1. Apply H to
          qubit 0, then CNOT: the result (|00⟩ + |11⟩)/√2 cannot be written as one state per qubit.
        </p>
        <div className="qb-controls">
          <button type="button" className="ghost" onClick={() => g2('H₀', (s) => apply(s, GATES.H, 0))}>H on q0</button>
          <button type="button" className="ghost" onClick={() => g2('H₁', (s) => apply(s, GATES.H, 1))}>H on q1</button>
          <button type="button" className="ghost" onClick={() => g2('X₀', (s) => apply(s, GATES.X, 0))}>X on q0</button>
          <button type="button" className="ghost" onClick={() => g2('X₁', (s) => apply(s, GATES.X, 1))}>X on q1</button>
          <button type="button" className="ghost" onClick={() => g2('CNOT₀→₁', (s) => cnot(s, 0, 1))}>CNOT q0→q1</button>
          <button type="button" className="ghost small" onClick={() => { setS2(cnot(apply(basis(2), GATES.H, 0), 0, 1)); setHist2(['H₀', 'CNOT₀→₁']); setShots2(null); }}>Bell pair</button>
          <button type="button" className="ghost small" onClick={() => { setS2(basis(2)); setHist2([]); setShots2(null); }}>reset</button>
        </div>
        <div className="qb-circuit" aria-label="gates applied">|00⟩ {hist2.map((g, i) => <code key={i}>{g}</code>)}</div>
        <div className="qb-grid two">
          <div className="qb-amp-bars" aria-label="amplitudes">
            {s2.amp.map((a, i) => <div key={i}><span>{ket(i, 2)}</span><i style={{ width: `${100 * p2[i]}%` }} /><b>{fmt(a.re)}{Math.abs(a.im) > 5e-10 ? `${a.im < 0 ? '−' : '+'}${fmt(Math.abs(a.im))}i` : ''}</b></div>)}
          </div>
          <Bloch s={s2} q={0} label="qubit 0 alone" />
          <Bloch s={s2} q={1} label="qubit 1 alone" />
        </div>
        <div className="qb-controls">
          <button type="button" className="ghost small" onClick={() => setShots2(sample(s2, 100, Math.random))}>measure both, 100 copies</button>
        </div>
        {shots2 && <Shots counts={shots2} n={2} />}
        <p className="rs-foot">
          For the Bell pair each qubit&apos;s Bloch vector has length 0: alone, each is a fair coin with no direction at all. Yet
          the measured pairs are only ever 00 or 11. The information is in the correlation, not in either qubit; that
          correlation is what teleportation, superdense coding and the CHSH game use.
        </p>
      </section>
    </div>
  );
}
