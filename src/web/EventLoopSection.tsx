// The JavaScript event loop, stepped. Pick a puzzle, guess the order it prints, then step through: the current
// line, the call stack, the microtask queue, the timer tasks and the output so far. Model + tests in eventloop.ts.
import { useMemo, useState } from 'react';
import { listing, simulate, PRESETS } from './eventloop';

function Column({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="el-col">
      <div className="el-col-head">{title}</div>
      {items.length === 0 ? <div className="el-empty">{empty}</div> : (
        <ol>{items.map((x, i) => <li key={i}>{x}</li>)}</ol>
      )}
    </div>
  );
}

export function EventLoopSection() {
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [i, setI] = useState(0);
  const preset = PRESETS.find((p) => p.id === presetId)!;
  const { lines } = useMemo(() => listing(preset.prog), [preset]);
  const steps = useMemo(() => simulate(preset.prog), [preset]);
  const step = steps[i];
  const last = steps.length - 1;

  const pick = (id: string) => { setPresetId(id); setI(0); };

  return (
    <div className="journey">
      <section className="jsec">
        <div className="jsec-head"><h2>Guess the order, then step</h2></div>
        <p className="jsec-sub">
          Read the program and write down the order you expect it to print. Then step: each callback waits in a queue until
          the call stack is empty, and the microtask queue is emptied before the next timer task starts.
        </p>

        <div className="el-presets" role="group" aria-label="puzzle">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" className="ghost small" aria-pressed={p.id === presetId} onClick={() => pick(p.id)}>{p.label}</button>
          ))}
        </div>

        <div className="el-grid">
          <pre className="el-code" aria-label="program">
            {lines.map((l, n) => <div key={n} className={n === step.line ? 'el-cur' : undefined}><span className="el-ln">{n + 1}</span>{l}</div>)}
          </pre>
          <div className="el-state">
            <Column title="call stack (top last)" items={step.stack} empty="empty" />
            <Column title="microtask queue" items={step.micro} empty="empty" />
            <Column title="timer tasks" items={step.tasks} empty="none" />
            <div className="el-col el-out">
              <div className="el-col-head">console <span className="el-time">clock {step.time} ms</span></div>
              {step.out.length ? <code>{step.out.join('  ')}</code> : <div className="el-empty">nothing printed yet</div>}
            </div>
          </div>
        </div>

        <div className="el-note" role="status" aria-live="polite">{step.note}</div>

        <div className="el-controls">
          <button type="button" className="ghost" onClick={() => setI(0)} disabled={i === 0}>reset</button>
          <button type="button" className="ghost" onClick={() => setI((n) => n - 1)} disabled={i === 0}>back</button>
          <button type="button" className="ghost" onClick={() => setI((n) => Math.min(n + 1, last))} disabled={i === last}>step</button>
          <button type="button" className="ghost" onClick={() => setI(last)} disabled={i === last}>to the end</button>
          <span className="el-count">step {i} of {last}</span>
        </div>
      </section>

      <p className="enc-note">
        A promise callback is a microtask, and so is the code after an <code>await</code>; a <code>setTimeout</code> callback is
        a task. After every task the engine runs microtasks until the queue is empty, including microtasks queued while it
        drains, so a chain of promise callbacks finishes before any timer, even one set for 0&nbsp;ms. Timers here run on a
        virtual clock: a timer is due at its scheduling time plus its delay, and timers due together run in the order they
        were set. The tests run every puzzle here, and hundreds of generated programs, in Node and check that Node prints the
        order this model predicts.
      </p>
    </div>
  );
}
