// The JavaScript event loop: one call stack, a microtask queue and a task queue. The loop runs one task to
// completion, then performs a microtask checkpoint, which runs microtasks until the queue is empty, including any
// queued while it drains, and only then picks the next task. So every queued promise reaction runs before any
// timer, however small the timer's delay.
//
// Sources:
// - HTML Living Standard, "Event loops: processing model": run the oldest runnable task, then "perform a microtask
//   checkpoint". "Timers": setTimeout queues its callback as a task once the delay has elapsed.
// - ECMAScript, Promise objects: then() on an already-fulfilled promise hands its reaction job to
//   HostEnqueuePromiseJob at once; a chained .then() is queued when the previous handler returns and its promise
//   resolves. Await(value): `await v` resolves v and queues the rest of the async function as one reaction job.
//
// Timers run on a virtual clock: each task takes no time and starts at its due time (parent's due + delay), and
// timers due together run in the order they were scheduled. In a real engine the wall clock moves while code
// runs, so two timers scheduled by different tasks for the same virtual time can come out in either order.

export type Stmt =
  | { kind: 'log'; text: string }
  | { kind: 'timeout'; delay: number; body: Stmt[] } // setTimeout(() => { body }, delay)
  | { kind: 'micro'; body: Stmt[] } // queueMicrotask(() => { body })
  | { kind: 'then'; chain: Stmt[][] } // Promise.resolve().then(() => { chain[0] }).then(() => { chain[1] })…
  | { kind: 'async'; parts: Stmt[][] }; // (async () => { parts[0]; await null; parts[1]; … })()
export type Program = Stmt[];

export interface Listing {
  lines: string[];
  /** Statement or body array -> its 0-based line. A body maps to the line that opens it. */
  lineOf: Map<object, number>;
}

/** Print the program as JavaScript; the view shows this text and the tests run it in Node. */
export function listing(prog: Program): Listing {
  const lines: string[] = [];
  const lineOf = new Map<object, number>();
  const emit = (text: string, depth: number, ...keys: object[]) => {
    for (const k of keys) lineOf.set(k, lines.length);
    lines.push('  '.repeat(depth) + text);
  };
  const block = (body: Stmt[], depth: number) => { for (const s of body) stmt(s, depth); };
  function stmt(s: Stmt, d: number) {
    switch (s.kind) {
      case 'log': emit(`console.log(${JSON.stringify(s.text)});`, d, s); break;
      case 'timeout': emit('setTimeout(() => {', d, s, s.body); block(s.body, d + 1); emit(`}, ${s.delay});`, d); break;
      case 'micro': emit('queueMicrotask(() => {', d, s, s.body); block(s.body, d + 1); emit('});', d); break;
      case 'then':
        emit('Promise.resolve()', d, s);
        s.chain.forEach((link, i) => {
          emit('.then(() => {', d + 1, link);
          block(link, d + 2);
          emit(i === s.chain.length - 1 ? '});' : '})', d + 1);
        });
        break;
      case 'async':
        emit('(async () => {', d, s, s.parts[0]);
        s.parts.forEach((part, i) => {
          if (i > 0) emit('await null;', d + 1, part);
          block(part, d + 1);
        });
        emit('})();', d);
        break;
    }
  }
  block(prog, 0);
  return { lines, lineOf };
}

export interface Step {
  /** task: a task starts · microtask: a microtask starts · stmt: a statement ran · checkpoint: a task returned · done */
  kind: 'task' | 'microtask' | 'stmt' | 'checkpoint' | 'done';
  line: number | null; // 0-based line in listing(prog), or null
  note: string;
  stack: string[]; // bottom first
  micro: string[]; // front first
  tasks: string[]; // in the order they will run
  out: string[];
  time: number; // virtual clock, ms
}

interface Job { kind: 'then' | 'micro' | 'await'; body: Stmt[]; rest: Stmt[][]; label: string }
interface Timer { body: Stmt[]; due: number; seq: number; label: string }

const FRAME: Record<Job['kind'], string> = { then: '.then callback', micro: 'queueMicrotask callback', await: 'async fn (resumed)' };

/** Run the program on the model and record every step. The last step's `out` is the predicted output. */
export function simulate(prog: Program): Step[] {
  const { lineOf } = listing(prog);
  const at = (o: object) => lineOf.get(o)!;
  const steps: Step[] = [];
  const out: string[] = [];
  const stack: string[] = [];
  const micro: Job[] = [];
  const timers: Timer[] = [];
  let time = 0;
  let seq = 0;

  const snap = (kind: Step['kind'], line: number | null, note: string) =>
    steps.push({ kind, line, note, stack: [...stack], micro: micro.map((j) => j.label), tasks: timers.map((t) => t.label), out: [...out], time });
  const enqueue = (kind: Job['kind'], body: Stmt[], rest: Stmt[][]) =>
    micro.push({ kind, body, rest, label: `${kind === 'micro' ? 'queueMicrotask' : kind} (line ${at(body) + 1})` });

  function run(body: Stmt[]) {
    for (const s of body) {
      switch (s.kind) {
        case 'log':
          out.push(s.text);
          snap('stmt', at(s), `prints ${s.text}`);
          break;
        case 'timeout': {
          const due = time + s.delay;
          timers.push({ body: s.body, due, seq: seq++, label: `timer ${s.delay}ms, due t=${due} (line ${at(s) + 1})` });
          timers.sort((a, b) => a.due - b.due || a.seq - b.seq);
          snap('stmt', at(s), `setTimeout puts a task on the timer queue, due at t=${due}ms; nothing runs yet`);
          break;
        }
        case 'micro':
          enqueue('micro', s.body, []);
          snap('stmt', at(s), 'queueMicrotask puts the callback on the microtask queue');
          break;
        case 'then':
          enqueue('then', s.chain[0], s.chain.slice(1));
          snap('stmt', at(s), 'the promise is already fulfilled, so .then queues its callback as a microtask now; later .then calls wait for the one before');
          break;
        case 'async':
          stack.push('async fn');
          snap('stmt', at(s), 'calling an async function runs its body synchronously, up to the first await');
          run(s.parts[0]);
          afterBody('await', s.parts.slice(1));
          stack.pop();
          break;
      }
    }
  }

  // End of a then-callback or of an async-function segment: queue the next link or the code after the await.
  function afterBody(kind: 'then' | 'await', rest: Stmt[][]) {
    if (!rest.length) return;
    enqueue(kind, rest[0], rest.slice(1));
    snap('stmt', at(rest[0]), kind === 'await'
      ? 'await: the rest of the function is queued as a microtask and control returns to the caller'
      : 'the callback returned, so its promise resolves and the next .then callback is queued');
  }

  function checkpoint() {
    snap('checkpoint', null, micro.length
      ? 'the task returned and the stack is empty: run every microtask, including ones queued meanwhile, before the next task'
      : 'the task returned and no microtasks are queued');
    while (micro.length) {
      const job = micro.shift()!;
      stack.push(FRAME[job.kind]);
      snap('microtask', at(job.body), `run the oldest microtask: ${job.label}`);
      run(job.body);
      if (job.kind !== 'micro') afterBody(job.kind, job.rest);
      stack.pop();
    }
  }

  stack.push('script');
  snap('task', null, 'the script itself is the first task');
  run(prog);
  stack.pop();
  checkpoint();
  while (timers.length) {
    const t = timers.shift()!;
    time = t.due;
    stack.push('setTimeout callback');
    snap('task', at(t.body), `the microtask queue is empty, so the next task runs: ${t.label}`);
    run(t.body);
    stack.pop();
    checkpoint();
  }
  snap('done', null, 'both queues are empty: the program is finished');
  return steps;
}

const log = (text: string): Stmt => ({ kind: 'log', text });

export interface Preset { id: string; label: string; prog: Program }

/** Puzzles whose output order surprises: each one breaks a common guess. */
export const PRESETS: Preset[] = [
  {
    id: 'zero', label: 'setTimeout 0 vs .then',
    prog: [log('A'), { kind: 'timeout', delay: 0, body: [log('B')] }, { kind: 'then', chain: [[log('C')]] }, log('D')],
  },
  {
    id: 'await', label: 'await splits a function',
    prog: [
      log('A'),
      { kind: 'async', parts: [[log('B')], [log('C')]] },
      { kind: 'micro', body: [log('D')] },
      log('E'),
    ],
  },
  {
    id: 'starve', label: 'microtasks before timers',
    prog: [
      { kind: 'timeout', delay: 0, body: [log('timer')] },
      { kind: 'then', chain: [[log('then 1')], [log('then 2'), { kind: 'micro', body: [log('micro')] }], [log('then 3')]] },
    ],
  },
  {
    id: 'interleave', label: 'two .then chains',
    prog: [
      { kind: 'then', chain: [[log('a1')], [log('a2')]] },
      { kind: 'then', chain: [[log('b1')], [log('b2')]] },
    ],
  },
  {
    id: 'between', label: 'microtasks between timers',
    prog: [
      { kind: 'timeout', delay: 0, body: [log('T1'), { kind: 'then', chain: [[log('M')]] }] },
      { kind: 'timeout', delay: 0, body: [log('T2')] },
    ],
  },
  {
    id: 'delay', label: 'a timer scheduled later, due sooner',
    prog: [
      { kind: 'timeout', delay: 10, body: [log('X')] },
      { kind: 'then', chain: [[{ kind: 'timeout', delay: 0, body: [log('Y')] }, log('Z')]] },
    ],
  },
];
