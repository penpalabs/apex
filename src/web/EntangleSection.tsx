// Entanglement, made visible: teleport a qubit with one Bell pair and two classical bits, then play the CHSH game,
// where measuring a shared Bell pair beats every classical strategy (85.4% against 75%). Model + tests in entangle.ts.
import { useMemo, useState } from 'react';
import { teleport, prepare, chsh, bestClassical, OPTIMAL, type Angles } from './entangle';
import { BlochSphere } from './BlochSphere';

const deg = (r: number) => Math.round((r * 360) / Math.PI) / 2; // to the nearest 0.5°, so ±22.5° shows as it is
const rad = (d: number) => (d * Math.PI) / 180;
const pct = (p: number) => `${(100 * p).toFixed(1)}%`;

export function EntangleSection() {
  // teleportation
  const [theta, setTheta] = useState(70);
  const [phi, setPhi] = useState(40);
  const [rolls, setRolls] = useState<[number, number]>([0.3, 0.7]);
  const tp = useMemo(() => teleport(rad(theta), rad(phi), rolls[0], rolls[1]), [theta, phi, rolls]);
  const input = useMemo(() => prepare(rad(theta), rad(phi)), [theta, phi]);

  // CHSH
  const [ang, setAng] = useState<Angles>(OPTIMAL);
  const [rounds, setRounds] = useState<{ wins: number; total: number } | null>(null);
  const q = chsh(ang);
  const classical = bestClassical();
  const setA = (k: keyof Angles, d: number) => { setAng({ ...ang, [k]: rad(d) }); setRounds(null); };
  const play = () => {
    let wins = 0;
    for (let i = 0; i < 1000; i++) { const x = Math.random() < 0.5 ? 0 : 1, y = Math.random() < 0.5 ? 0 : 1; if (Math.random() < q.win[x][y]) wins++; }
    setRounds({ wins, total: 1000 });
  };

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>Teleportation: one Bell pair + two bits</h2></div>
        <p className="jsec-sub">
          Alice holds a qubit in some state and shares a Bell pair with Bob. She entangles her qubit with her half of the pair
          (CNOT, then H), measures both, and sends Bob the two bits. Depending on them Bob applies X, Z, both or nothing, and his
          qubit becomes Alice&apos;s original state. Hers is destroyed by the measurement, so nothing is copied.
        </p>
        <div className="en-controls">
          <label>θ <input type="range" min={0} max={180} value={theta} onChange={(e) => setTheta(+e.target.value)} /><b>{theta}°</b></label>
          <label>φ <input type="range" min={0} max={359} value={phi} onChange={(e) => setPhi(+e.target.value)} /><b>{phi}°</b></label>
          <button type="button" className="ghost small" onClick={() => setRolls([Math.random(), Math.random()])}>send again (new measurement)</button>
        </div>
        <div className="en-steps">
          <div><BlochSphere s={input} q={0} label="Alice's input" /></div>
          <div className="en-mid">
            <div>Alice measures: <b>m0 = {tp.m0}</b>, <b>m1 = {tp.m1}</b></div>
            <div>sends Bob 2 bits →</div>
            <div>Bob applies {tp.m1 ? 'X' : ''}{tp.m1 && tp.m0 ? ' then ' : ''}{tp.m0 ? 'Z' : ''}{!tp.m0 && !tp.m1 ? 'nothing' : ''}</div>
          </div>
          <div><BlochSphere s={tp.mixed} q={2} label="Bob before the bits" /></div>
          <div><BlochSphere s={tp.bob} q={2} label="Bob after correction" /></div>
        </div>
        <p className="rs-foot">
          Before the two bits arrive, Bob&apos;s qubit is at the centre of its sphere whatever Alice sent: it carries no information,
          so teleportation cannot signal faster than light. After the correction it matches the input exactly, for every one of the
          four measurement outcomes.
        </p>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>The CHSH game</h2></div>
        <p className="jsec-sub">
          A referee sends Alice a random bit x and Bob a random bit y. Without talking, they answer bits a and b, and win when
          a ⊕ b = x ∧ y: answers must differ only when both got a 1. Trying all 16 deterministic strategies, the best wins{' '}
          <b>{pct(classical.average)}</b> (for example, both always answer 0). Shared randomness does not help, since it only mixes those 16.
        </p>
        <p className="jsec-sub">
          With a shared Bell pair, each measures their half along an angle chosen by their bit. Their answers agree with probability
          cos²(α − β), set by the angle between their measurements.
        </p>
        <div className="en-controls">
          <label>Alice, x = 0 <input type="range" min={-90} max={90} step={0.5} value={deg(ang.a0)} onChange={(e) => setA('a0', +e.target.value)} /><b>{deg(ang.a0)}°</b></label>
          <label>Alice, x = 1 <input type="range" min={-90} max={90} step={0.5} value={deg(ang.a1)} onChange={(e) => setA('a1', +e.target.value)} /><b>{deg(ang.a1)}°</b></label>
          <label>Bob, y = 0 <input type="range" min={-90} max={90} step={0.5} value={deg(ang.b0)} onChange={(e) => setA('b0', +e.target.value)} /><b>{deg(ang.b0)}°</b></label>
          <label>Bob, y = 1 <input type="range" min={-90} max={90} step={0.5} value={deg(ang.b1)} onChange={(e) => setA('b1', +e.target.value)} /><b>{deg(ang.b1)}°</b></label>
          <button type="button" className="ghost small" onClick={() => { setAng(OPTIMAL); setRounds(null); }}>optimal angles</button>
        </div>
        <table className="en-table">
          <thead><tr><th>question</th><th>need</th><th>win probability</th></tr></thead>
          <tbody>
            {[0, 1].flatMap((x) => [0, 1].map((y) => <tr key={`${x}${y}`}><td>x = {x}, y = {y}</td><td>{x & y ? 'a ≠ b' : 'a = b'}</td><td>{pct(q.win[x][y])}</td></tr>))}
          </tbody>
        </table>
        <div className={`rs-recover ${q.average > classical.average + 1e-9 ? 'ok' : 'bad'}`}>
          Average win rate <b>{pct(q.average)}</b> (classical best {pct(classical.average)}); CHSH value S = <b>{q.S.toFixed(3)}</b> (classical ≤ 2, quantum ≤ 2√2 ≈ 2.828).
        </div>
        <div className="en-controls">
          <button type="button" className="ghost small" onClick={play}>play 1000 rounds</button>
          {rounds && <span className="rs-note">won {rounds.wins} of {rounds.total}</span>}
        </div>
        <p className="rs-foot">
          At the optimal angles every question is won with cos²(π/8) ≈ 85.4%, and Tsirelson proved no quantum strategy does better.
          No message passes between Alice and Bob, and each one&apos;s answers alone look like fair coin flips; the advantage is in the
          correlation. Loophole-free experiments since 2015 beat 75% this way, ruling out any local hidden-variable explanation.
        </p>
      </section>
    </div>
  );
}
