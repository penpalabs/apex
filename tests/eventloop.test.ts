import { describe, it, expect } from 'vitest';
import { listing, simulate, PRESETS, type Program, type Stmt } from '../src/web/eventloop';
import { mulberry32 } from '../src/web/reservoir';

// The oracle is the JS engine running the test: print the program, run that text with Node's own setTimeout,
// Promise, queueMicrotask and async/await, and record what it logs.
//
// Delays are multiplied by SCALE so a late-running callback (scheduler jitter, GC) can't push a nested timer past
// one the model says is due later; the order the model predicts doesn't change when every delay is scaled.
const SCALE = 100;

const logCount = (body: Stmt[]): number => body.reduce((n, s) =>
  n + (s.kind === 'log' ? 1 : s.kind === 'then' ? s.chain.reduce((m, b) => m + logCount(b), 0)
    : s.kind === 'async' ? s.parts.reduce((m, b) => m + logCount(b), 0) : logCount(s.body)), 0);

function runInNode(prog: Program): Promise<string[]> {
  const src = listing(prog).lines.join('\n');
  const total = logCount(prog);
  const out: string[] = [];
  return new Promise((resolve, reject) => {
    const guard = setTimeout(() => reject(new Error(`timed out with ${out.join(' ')}\n${src}`)), 5000);
    const console = { log: (s: string) => { out.push(s); if (out.length === total) { clearTimeout(guard); resolve(out); } } };
    const scaled = (f: () => void, ms: number) => setTimeout(f, ms * SCALE);
    new Function('console', 'setTimeout', src)(console, scaled);
  });
}

const predicted = (prog: Program) => simulate(prog).at(-1)!.out;

describe('presets', () => {
  // The well-known answers, worked by hand from the spec.
  const expected: Record<string, string[]> = {
    zero: ['A', 'D', 'C', 'B'],
    await: ['A', 'B', 'E', 'C', 'D'],
    starve: ['then 1', 'then 2', 'micro', 'then 3', 'timer'],
    interleave: ['a1', 'b1', 'a2', 'b2'],
    between: ['T1', 'M', 'T2'],
    delay: ['Z', 'Y', 'X'],
  };
  for (const p of PRESETS) {
    it(`${p.id}: Node prints the predicted order`, async () => {
      expect(await runInNode(p.prog)).toEqual(expected[p.id]);
      expect(predicted(p.prog)).toEqual(expected[p.id]);
    });
  }
});

// Random programs. Each timer gets a distinct delay from DELAYS (0 at most once), so every timer's due time — the
// sum of a distinct set of delays along its nesting path — is unique. Ties between timers scheduled by different
// tasks depend on the wall clock in a real engine, so they are left out (see the note in eventloop.ts).
const DELAYS = [0, 1, 2, 4, 8];

function randomProgram(rand: () => number): Program {
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const delays = [...DELAYS];
  let n = 0;
  const body = (depth: number): Stmt[] => Array.from({ length: 1 + Math.floor(rand() * 3) }, () => stmt(depth));
  const bodies = (depth: number) => Array.from({ length: 1 + Math.floor(rand() * 3) }, () => body(depth + 1));
  function stmt(depth: number): Stmt {
    const kinds = depth >= 3 ? ['log'] : ['log', 'log', 'timeout', 'micro', 'then', 'async'];
    const kind = pick(kinds);
    if (kind === 'timeout' && delays.length) {
      const delay = delays.splice(Math.floor(rand() * delays.length), 1)[0];
      return { kind: 'timeout', delay, body: body(depth + 1) };
    }
    if (kind === 'micro') return { kind: 'micro', body: body(depth + 1) };
    if (kind === 'then') return { kind: 'then', chain: bodies(depth) };
    if (kind === 'async') return { kind: 'async', parts: bodies(depth) };
    return { kind: 'log', text: `L${n++}` };
  }
  return [...body(0), { kind: 'log', text: `L${n++}` }];
}

describe('random programs', () => {
  const rand = mulberry32(0xe1e1);
  const programs = Array.from({ length: 300 }, () => randomProgram(rand));

  it('Node prints the order the model predicts', async () => {
    const actual = await Promise.all(programs.map(runInNode)); // concurrently, so the delays overlap
    programs.forEach((p, i) => expect(actual[i], listing(p).lines.join('\n')).toEqual(predicted(p)));
  });

  it('the generator reaches nesting, chains, multi-await functions and timers inside microtasks', () => {
    // every statement with the kind of callback it sits in ('script' at the top level)
    const walk = (body: Stmt[], ctx: string): [Stmt, string][] => body.flatMap((s): [Stmt, string][] => [[s, ctx],
      ...(s.kind === 'then' ? s.chain.flatMap((b) => walk(b, 'then')) : s.kind === 'async' ? s.parts.flatMap((b) => walk(b, ctx))
        : s.kind === 'log' ? [] : walk(s.body, s.kind))]);
    const all = programs.flatMap((p) => walk(p, 'script'));
    const has = (f: (s: Stmt, ctx: string) => boolean) => all.some(([s, ctx]) => f(s, ctx));
    expect(has((s, ctx) => s.kind === 'timeout' && (ctx === 'then' || ctx === 'micro'))).toBe(true);
    expect(has((s, ctx) => (s.kind === 'then' || s.kind === 'micro') && ctx === 'timeout')).toBe(true);
    expect(has((s) => s.kind === 'then' && s.chain.length === 3)).toBe(true);
    expect(has((s) => s.kind === 'async' && s.parts.length === 3)).toBe(true);
  });

  it('a task starts only with the microtask queue empty, and a callback only on an empty stack', () => {
    for (const p of programs) {
      for (const s of simulate(p)) {
        if (s.kind === 'task') expect(s.micro).toEqual([]);
        if (s.kind === 'task' || s.kind === 'microtask') expect(s.stack).toHaveLength(1);
        if (s.kind === 'checkpoint' || s.kind === 'done') expect(s.stack).toEqual([]);
      }
    }
  });

  it('the clock never runs backwards and every log runs exactly once', () => {
    for (const p of programs) {
      const steps = simulate(p);
      for (let i = 1; i < steps.length; i++) expect(steps[i].time).toBeGreaterThanOrEqual(steps[i - 1].time);
      const out = steps.at(-1)!.out;
      expect(out).toHaveLength(logCount(p));
      expect(new Set(out).size).toBe(out.length);
    }
  });
});
