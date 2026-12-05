// Harvest now, decrypt later, made visible: Mosca's inequality on a timeline (migration time, secrecy lifetime, the
// year a quantum computer arrives), example data lifetimes, and which protections recorded traffic can be broken under.
// Model + invariant tests in mosca.ts.
import { useState } from 'react';
import { assess, PROTECTIONS, EXAMPLES, type Protection } from './mosca';

export function MoscaSection() {
  const [x, setX] = useState(10);
  const [y, setY] = useState(5);
  const [z, setZ] = useState(12);
  const r = assess({ x, y, z });
  const span = Math.max(x + y, z) + 2;
  const px = (t: number) => 70 + (t / span) * 520;

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>Mosca&apos;s inequality</h2></div>
        <p className="jsec-sub">
          An attacker can record encrypted traffic today and keep it. Until your migration to post-quantum key exchange is done
          (Y years), new data is still protected by RSA or elliptic curves, and the last of it must stay secret for X more years.
          If a quantum computer able to run Shor&apos;s algorithm arrives within Z years and X + Y &gt; Z, that recorded data is
          decrypted while it still matters. Nobody knows Z; choose your own estimate.
        </p>
        <div className="mo-controls">
          <label>X: data must stay secret <input type="range" min={0} max={50} value={x} onChange={(e) => setX(+e.target.value)} /><b>{x} yr</b></label>
          <label>Y: migration takes <input type="range" min={0} max={20} value={y} onChange={(e) => setY(+e.target.value)} /><b>{y} yr</b></label>
          <label>Z: quantum computer in <input type="range" min={1} max={40} value={z} onChange={(e) => setZ(+e.target.value)} /><b>{z} yr</b></label>
        </div>
        <svg className="mo-timeline" viewBox="0 0 600 120" role="img" aria-label="timeline of migration, secrecy and the quantum computer">
          <line x1={px(0)} x2={px(span)} y1="100" y2="100" className="axis" />
          {Array.from({ length: Math.floor(span / 5) + 1 }, (_, i) => <g key={i}><line x1={px(i * 5)} x2={px(i * 5)} y1="98" y2="103" className="axis" /><text x={px(i * 5)} y="115" textAnchor="middle">{i * 5}</text></g>)}
          <text x="4" y="28">migration</text><rect x={px(0)} y="18" width={px(y) - px(0)} height="14" className="mig" />
          <text x="4" y="58">secrecy</text><rect x={px(y)} y="48" width={px(x + y) - px(y)} height="14" className="sec" />
          {r.atRisk && <rect x={px(z)} y="44" width={px(x + y) - px(z)} height="22" className="risk" />}
          <line x1={px(z)} x2={px(z)} y1="8" y2="100" className="crqc" />
          <text x={px(z) + 4} y="88">quantum computer</text>
          <text x="4" y="104">years</text>
        </svg>
        <div className={`rs-recover ${r.atRisk ? 'bad' : 'ok'}`}>
          {r.atRisk
            ? <>X + Y = {x + y} &gt; Z = {z}: data recorded now is exposed for the last <b>{r.exposure}</b> year{r.exposure === 1 ? '' : 's'} of its required secrecy. Migration should have started {-r.startBy} year{r.startBy === -1 ? '' : 's'} ago.</>
            : <>X + Y = {x + y} ≤ Z = {z}: safe on these numbers, if migration starts within <b>{r.startBy}</b> year{r.startBy === 1 ? '' : 's'}.</>}
        </div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>Is your data at risk? (Y = {y}, Z = {z})</h2></div>
        <table className="mo-table">
          <thead><tr><th>data</th><th>secret for (X)</th><th>verdict</th></tr></thead>
          <tbody>{EXAMPLES.map((e) => { const a = assess({ x: e.x, y, z }); return (
            <tr key={e.label}><td>{e.label}</td><td>{e.x < 1 ? `${Math.round(e.x * 12)} month${Math.round(e.x * 12) === 1 ? '' : 's'}` : `${e.x} years`}</td><td className={a.atRisk ? 'bad' : 'ok'}>{a.atRisk ? `exposed for ${a.exposure.toFixed(e.x < 1 ? 1 : 0)} yr` : 'safe'}</td></tr>
          ); })}</tbody>
        </table>
        <p className="rs-foot">Lifetimes are rough orders of magnitude for illustration, not legal retention periods.</p>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>What a recording can be broken under</h2></div>
        <div className="mo-protections">
          {(Object.keys(PROTECTIONS) as Protection[]).map((k) => (
            <div key={k} className={PROTECTIONS[k].harvestable ? 'bad' : 'ok'}>
              <b>{PROTECTIONS[k].label}</b> <span>{PROTECTIONS[k].harvestable ? 'harvestable' : 'not harvestable'}</span>
              <p>{PROTECTIONS[k].why}</p>
            </div>
          ))}
        </div>
        <p className="rs-foot">
          This is why browsers and CDNs switched key exchange to hybrid X25519 + ML-KEM first, ahead of signatures: key exchange
          protects what can be recorded today, while a signature only has to resist forgery from the day forgery becomes possible.
        </p>
      </section>
    </div>
  );
}
