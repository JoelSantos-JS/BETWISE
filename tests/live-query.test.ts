import { test } from 'node:test';
import assert from 'node:assert/strict';

type Fn = () => void;
const timers: { at: number; fn: Fn; id: number }[] = [];
let clock = 0, seq = 0;
const listeners: Fn[] = [];
const g = globalThis as any;
g.window = { setTimeout: (fn: Fn, ms: number) => { timers.push({ at: clock + ms, fn, id: ++seq }); return seq; }, clearTimeout: (id: number) => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); } };
g.document = { visibilityState: 'hidden', addEventListener: (_: string, fn: Fn) => listeners.push(fn), removeEventListener: (_: string, fn: Fn) => listeners.splice(listeners.indexOf(fn), 1) };
const advance = (ms: number) => { clock += ms; for (const t of timers.filter(t => t.at <= clock)) { timers.splice(timers.indexOf(t), 1); t.fn(); } };

test('a escuta volta sozinha depois que o Firestore recusa', async () => {
  const { resubscribing } = await import('../src/lib/live-query');
  let subs = 0; let fail: ((e: unknown) => void) | null = null; let ok: ((v: number) => void) | null = null;
  const got: number[] = []; let errors = 0;
  const stop = resubscribing<number>((n, f) => { subs++; ok = n; fail = f; return () => undefined; }, v => got.push(v), () => errors++);
  assert.equal(subs, 1);
  fail!(new Error('quota'));
  assert.equal(errors, 1);
  advance(29_000); assert.equal(subs, 1);
  advance(1_000); assert.equal(subs, 2);
  fail!(new Error('quota'));
  advance(30_000); assert.equal(subs, 2, 'espera dobra');
  g.document.visibilityState = 'visible'; listeners.forEach(f => f());
  assert.equal(subs, 3, 'aba visível tenta na hora');
  ok!(7); assert.deepEqual(got, [7]);
  stop();
  advance(10 * 60_000); assert.equal(subs, 3);
  assert.equal(listeners.length, 0);
});
