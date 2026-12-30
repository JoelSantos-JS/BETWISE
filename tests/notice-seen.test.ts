import test from 'node:test';
import assert from 'node:assert/strict';
import { nextCards, noticeKey, parseSeen, withSeen } from '../src/lib/results/notice-seen';
import type { SettledCard } from '../src/lib/props/notice';

const NOW = Date.parse('2026-12-30T21:50:00Z'), MIN = 60_000;
const card = (id: string, minutesAgo: number): SettledCard => ({ id, tone: 'green', headline: 'Deu green!', amount: '+R$ 12,50', market: 'm', event: 'e', score: null, settledAt: new Date(NOW - minutesAgo * MIN).toISOString() });
const ids = (list: SettledCard[]) => list.map(c => c.id);

test('only a bet that has just closed shows up, once', () => {
  const fresh = card('nova', 5), old = card('antiga', 24 * 60);
  const first = nextCards([], [old, fresh], new Set(), NOW);
  assert.deepEqual(ids(first), ['nova']);
  const seen = new Set([noticeKey(fresh)]);
  assert.deepEqual(ids(nextCards(first, [old, fresh], seen, NOW)), ['nova'], 'continua na tela quando a lista atualiza');
  assert.deepEqual(nextCards([], [old, fresh], seen, NOW), [], 'recarregar não repete');
});

test('with more closed bets than the marks kept, old notices do not come back', () => {
  const all = Array.from({ length: 400 }, (_, i) => card(`b${i}`, 400 - i + 60));
  let seen: string[] = [];
  for (const c of all) seen = withSeen(seen, noticeKey(c));
  assert.equal(seen.length, 300);
  assert.deepEqual(nextCards([], all, new Set(seen), NOW), []);
});

test('a bet reopened and closed again is a new notice; a corrected one leaves the screen', () => {
  const before = card('b', 30), after = card('b', 1);
  assert.deepEqual(nextCards([before], [after], new Set([noticeKey(before)]), NOW), [after]);
  assert.deepEqual(nextCards([before], [], new Set(), NOW), []);
});

test('marks from the previous version or damaged ones are harmless', () => {
  assert.deepEqual(parseSeen('{"since":"2026-12-01","ids":["a",3]}'), ['a']);
  for (const raw of [null, 'x', '[]', '{}']) assert.deepEqual(parseSeen(raw), []);
});
