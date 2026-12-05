// SHA-3 / SHAKE, made visible: pad the message into rate-sized blocks, XOR the first into the 5×5 lane state, then
// step through Keccak-f's 24 rounds of θ ρ π χ ι and watch one flipped input bit spread. Model + OpenSSL-checked
// tests in sha3.ts.
import { useMemo, useState } from 'react';
import { hash, traceFirstBlock, bitDiff, VARIANTS, type Variant, type Step } from './sha3';
import { enc, hex } from './bytes';

const SHOWN: Variant[] = ['SHA3-256', 'SHA3-512', 'SHAKE128', 'SHAKE256'];
const WHAT: Record<Step, string> = {
  'θ': 'θ (theta): each bit becomes the XOR of 11 bits: itself and the two neighbouring columns of five, so a change spreads across columns',
  'ρ': 'ρ (rho): each lane rotates by its own fixed offset, spreading bits along the 64-bit lanes',
  'π': 'π (pi): the 25 lanes move to new positions in the grid',
  'χ': 'χ (chi): along each row a ^= ~b & c, the only non-linear step; without it the permutation would be linear algebra',
  'ι': 'ι (iota): a round constant is XORed into lane (0, 0), so the rounds are not all the same',
};
const lane = (v: bigint) => v.toString(16).padStart(16, '0');

export function Sha3Section() {
  const [variant, setVariant] = useState<Variant>('SHA3-256');
  const [msg, setMsg] = useState('abc');
  const [outLen, setOutLen] = useState(32);
  const [i, setI] = useState(0);
  const [flipOn, setFlip] = useState(false);

  const bytes = useMemo(() => enc(msg), [msg]);
  const flip = flipOn && bytes.length > 0; // flipping a bit needs at least one byte
  const flipped = useMemo(() => { const b = bytes.slice(); if (b.length) b[0] ^= 1; return b; }, [bytes]);
  const t = useMemo(() => traceFirstBlock(variant, bytes), [variant, bytes]);
  const t2 = useMemo(() => traceFirstBlock(variant, flipped), [variant, flipped]);
  const v = VARIANTS[variant];
  const digest = useMemo(() => hex(hash(variant, bytes, outLen)), [variant, bytes, outLen]);
  const cur = t.states[i], prev = t.states[Math.max(0, i - 1)];
  const other = t2.states[i];
  const rateLanes = v.rate / 8;
  const perRound = Array.from({ length: 24 }, (_, r) => bitDiff(t.states[5 * (r + 1)].state, t2.states[5 * (r + 1)].state));

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>1 · Pad the message into blocks</h2></div>
        <div className="sha3-controls">
          <div className="seg" role="group" aria-label="function">
            {SHOWN.map((x) => <button key={x} type="button" className={x === variant ? 'on' : ''} aria-pressed={x === variant} onClick={() => { setVariant(x); setI(0); }}>{x}</button>)}
          </div>
          <label>message <input value={msg} onChange={(e) => { setMsg(e.target.value); setI(0); }} spellCheck={false} /></label>
          {v.outBytes === null && <label>output <input type="range" min={1} max={128} value={outLen} onChange={(e) => setOutLen(+e.target.value)} /><b>{outLen} bytes</b></label>}
        </div>
        <p className="jsec-sub">
          {variant} absorbs <b>{v.rate}</b> bytes per block (the <em>rate</em>); the other <b>{200 - v.rate}</b> bytes of the 200-byte
          state are the <em>capacity</em>, never written by input or read as output, and its size sets the security level:{' '}
          <b>{(200 - v.rate) * 4}</b> bits against collisions. Padding appends <code>{v.suffix.toString(16).padStart(2, '0')}</code>{' '}
          ({v.outBytes === null ? 'SHAKE' : 'SHA-3'} domain bits), zeros, and sets the top bit of the block&apos;s last byte (<code>80</code>):{' '}
          {bytes.length} message bytes → {t.blocks} block{t.blocks > 1 ? 's' : ''}.
        </p>
        <div className="sha3-pad" aria-label="padded first block">
          {[...t.padded.subarray(0, v.rate)].map((b, k) => (
            <code key={k} className={k < bytes.length ? 'm' : k === bytes.length || k === v.rate - 1 ? 'p' : 'z'}>{b.toString(16).padStart(2, '0')}</code>
          ))}
        </div>
        <div className="rs-legend"><span><i className="sha3-sw m" /> message</span><span><i className="sha3-sw p" /> padding bits</span><span><i className="sha3-sw z" /> zero fill</span></div>
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>2 · Keccak-f[1600]: 24 rounds of five steps</h2></div>
        <p className="jsec-sub">The first block, XORed into the rate lanes of an all-zero state, then permuted. Lanes changed by the step just taken are outlined.</p>
        <div className="sha3-controls">
          <input type="range" min={0} max={t.states.length - 1} value={i} onChange={(e) => setI(+e.target.value)} aria-label="step" className="sha3-slider" />
          <button type="button" className="ghost small" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}>back</button>
          <button type="button" className="ghost small" onClick={() => setI(Math.min(t.states.length - 1, i + 1))} disabled={i === t.states.length - 1}>step</button>
          <label className="sha3-flip"><input type="checkbox" checked={flip} disabled={!bytes.length} onChange={(e) => setFlip(e.target.checked)} /> compare with the first input bit flipped</label>
        </div>
        <div className="sha3-now">{cur.step ? <>round <b>{cur.round + 1}</b>/24 · {WHAT[cur.step]}</> : <>after absorbing block 1 (before round 1)</>}</div>
        <div className="sha3-scroll">
          <div className="sha3-grid" role="table" aria-label="state lanes, y rows by x columns">
            {[0, 1, 2, 3, 4].map((y) => (
              <div key={y} className="sha3-row" role="row">
                {[0, 1, 2, 3, 4].map((x) => {
                  const k = x + 5 * y;
                  const changed = i > 0 && cur.state[k] !== prev.state[k];
                  const d = flip ? bitDiff([cur.state[k]], [other.state[k]]) : 0;
                  return (
                    <code key={x} role="cell" className={`${k < rateLanes ? 'rate' : 'cap'} ${changed ? 'chg' : ''}`} title={`lane (${x}, ${y})`}
                      style={flip && d ? { boxShadow: `inset 0 -4px 0 hsl(0 70% 55% / ${Math.min(1, d / 32)})` } : undefined}>
                      {lane(cur.state[k])}
                    </code>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="rs-legend"><span><i className="sha3-sw rate" /> rate lanes ({rateLanes})</span><span><i className="sha3-sw cap" /> capacity lanes ({25 - rateLanes})</span>{flip && <span>red underline: bits differing from the flipped run ({bitDiff(cur.state, other.state)} of 1600 now)</span>}</div>
        {flip && (
          <div className="sha3-aval" aria-label="differing bits after each round">
            {perRound.map((n, r) => <div key={r} title={`round ${r + 1}: ${n} bits differ`}><i style={{ height: `${(100 * n) / 1600 * 1.6}%` }} /><span>{r + 1}</span></div>)}
          </div>
        )}
        {flip && <p className="rs-foot">One flipped input bit: {perRound[0]} state bits differ after round 1, {perRound[2]} after round 3, and from then on about half of the 1600, which is what a random permutation would give.</p>}
      </section>

      <section className="jsec">
        <div className="jsec-head"><h2>3 · Squeeze</h2></div>
        <p className="jsec-sub">
          After the last block is absorbed and permuted, the output is read from the rate lanes, permuting again whenever more is
          needed (SHAKE can squeeze any length). The capacity is never output, which is why SHA-3 has no length-extension
          attack: the digest is not the whole internal state.
        </p>
        <div className="sha3-out"><span>{variant}{v.outBytes === null ? ` (${outLen} bytes)` : ''}</span><code>{digest}</code></div>
      </section>
    </div>
  );
}
