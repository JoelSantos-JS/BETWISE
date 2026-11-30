import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultHistoryFilters, historyPeriod, inPeriod, localDate, readHistoryFilters } from '../src/lib/history-period';

const now = new Date(2026, 10, 29, 15);
const base = defaultHistoryFilters();

test('history defaults to this month, excluding the start of the following month', () => {
  const current = historyPeriod(base, now)!;
  assert.deepEqual(current, { start: new Date(2026, 10, 1), end: new Date(2026, 11, 1) });
  assert.ok(inPeriod(new Date(2026, 10, 30, 23, 59), current));
  assert.ok(!inPeriod(new Date(2026, 11, 1), current));
});

test('previous and selected months work across year boundaries', () => {
  assert.equal(historyPeriod({ ...base, dateFilter: 'previous_month' }, new Date(2027, 0, 2))?.start.getFullYear(), 2026);
  assert.equal(historyPeriod({ ...base, dateFilter: 'specific_month', selectedMonth: '2025-07' }, now)?.start.getMonth(), 6);
});

test('custom uses local dates, includes the last date and rejects invalid or unbounded ranges', () => {
  const custom = { ...base, dateFilter: 'custom', customDateStart: '2026-10-02', customDateEnd: '2026-10-03' };
  assert.deepEqual(historyPeriod(custom, now), { start: new Date(2026, 9, 2), end: new Date(2026, 9, 4) });
  assert.equal(historyPeriod({ ...custom, customDateEnd: '2026-10-01' }, now), null);
  assert.equal(historyPeriod({ ...custom, customDateEnd: '2027-05-01' }, now), null);
  assert.equal(historyPeriod({ ...custom, customDateEnd: '' }, now), null);
  assert.equal(localDate('2026-02-31'), null);
});

test('persisted filters round-trip, recover from old all-time values and bad storage', () => {
  const saved = { ...base, dateFilter: 'specific_month', selectedMonth: '2025-06', filterStatus: 'pending', dayFilter: [1, 3] };
  assert.deepEqual(readHistoryFilters(JSON.stringify(saved)), saved);
  assert.equal(readHistoryFilters('{"dateFilter":"all"}').dateFilter, 'month');
  assert.deepEqual(readHistoryFilters('broken'), base);
});

test('week crosses months without treating timestamps at its end as included', () => {
  const week = historyPeriod({ ...base, dateFilter: 'week' }, new Date(2026, 11, 1))!;
  assert.deepEqual(week, { start: new Date(2026, 10, 29), end: new Date(2026, 11, 6) });
  assert.ok(inPeriod(new Date(2026, 11, 5, 23, 59), week));
  assert.ok(!inPeriod(new Date(2026, 11, 6), week));
});
