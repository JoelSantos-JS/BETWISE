import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeTicketId, ticketKeysOf, dropRepeatedLegs } from '../src/lib/bets/ticket';

test('reads the ticket ID the way the house prints it', () => {
  assert.equal(normalizeTicketId('ID: 9f2k-118 004'), '9F2K118004');
  assert.equal(normalizeTicketId('Código #A1B2C3'), 'A1B2C3');
  assert.equal(normalizeTicketId('  123  '), null);
  assert.equal(normalizeTicketId('Bilhete'), null);
  assert.equal(normalizeTicketId(null), null);
});

test('one key per house ticket, no repeats', () => {
  assert.deepEqual(ticketKeysOf({ type: 'single', bookmaker: 'Bet365', ticketId: 'ID 445566' }), ['bet365:445566']);
  assert.deepEqual(ticketKeysOf({ type: 'single', bookmaker: 'Bet365', ticketId: '' }), []);
  assert.deepEqual(ticketKeysOf({ type: 'surebet', bookmaker: null, ticketId: null, subBets: [
    { bookmaker: 'Betfair', ticketId: '1.2345678' }, { bookmaker: 'Pinnacle', ticketId: '99887766' }, { bookmaker: 'Betfair', ticketId: '12345678' },
  ] }), ['betfair:12345678', 'pinnacle:99887766']);
});

test('the same ticket read twice by the AI stays once', () => {
  const legs = [
    { bookmaker: 'Betano', ticketId: 'AB12345', odds: 2 },
    { bookmaker: 'Betano', ticketId: 'ab-12345', odds: 2 },
    { bookmaker: 'Superbet', ticketId: 'AB12345', odds: 2.1 },
    { bookmaker: 'Superbet', ticketId: null, odds: 2.1 },
    { bookmaker: 'Superbet', ticketId: null, odds: 2.1 },
  ];
  assert.equal(dropRepeatedLegs(legs).length, 4);
});

test('the same bet registered twice has the same duplicate key', async () => {
  const { duplicateKey } = await import('../src/lib/server/duplicate-diag');
  const a = { type: 'surebet', event: 'Flamengo x Palmeiras', date: new Date('2026-12-15T22:00:00Z'), subBets: [{ bookmaker: 'Betano', betType: 'Flamengo', odds: 2.1, stake: 100 }, { bookmaker: 'Betfair', betType: 'Lay Flamengo', odds: 2.2, stake: 95 }] };
  const b = { ...a, event: 'FLAMENGO X PALMEIRAS', date: new Date('2026-12-16T01:00:00Z'), subBets: [...a.subBets].reverse() };
  assert.equal(duplicateKey(a), duplicateKey(b));
  assert.notEqual(duplicateKey(a), duplicateKey({ ...a, subBets: [{ ...a.subBets[0], stake: 50 }, a.subBets[1]] }));
  assert.notEqual(duplicateKey(a), duplicateKey({ ...a, date: new Date('2026-12-16T04:00:00Z') }));
});
