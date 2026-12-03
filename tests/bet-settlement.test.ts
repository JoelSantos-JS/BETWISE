import assert from 'node:assert/strict';
import test from 'node:test';
import { sameSettlementTerms, settleBetProfit } from '../src/lib/bet-settlement';
import type { Bet, SubBet } from '../src/lib/types';

const leg = (id: string, stake: number, odds: number, isFreebet = false): SubBet => ({
  id, bookmaker: id, bookmakerId: id, stake, odds, betType: id, isFreebet,
});
const bet: Bet = { id: 's', type: 'surebet', event: 'A v B', sport: 'Futebol', date: new Date(), status: 'won',
  subBets: [leg('A', 60, 3.15), leg('B', 63, 3.1), leg('C', 50, 4)] };
test('settles based on which of three legs won, not the lowest forecast', () => {
  assert.equal(settleBetProfit(bet, 'won', [0]), 16);
  assert.equal(settleBetProfit(bet, 'won', [1]), 22.3);
  assert.equal(settleBetProfit(bet, 'won', [2]), 27);
  assert.equal(settleBetProfit(bet, 'won'), null);
  assert.equal(settleBetProfit(bet, 'won', [0, 1]), null);
  assert.equal(settleBetProfit(bet, 'won', [3]), null);
});
test('handles P.A. double wins and excludes freebet stake from cash', () => {
  const pa: Bet = { ...bet, type: 'pa_surebet', subBets: [leg('A', 100, 2), leg('B', 50, 3, true), leg('C', 25, 4)] };
  assert.equal(settleBetProfit(pa, 'won', [0, 1]), 175);
  assert.equal(settleBetProfit(pa, 'won', [1]), -25);
  assert.equal(settleBetProfit(pa, 'lost'), -125);
  assert.equal(settleBetProfit(pa, 'void'), null);
});
test('keeps pending/anuladas out of realized profit and cash out is explicit', () => {
  assert.equal(settleBetProfit(bet, 'pending'), null);
  assert.equal(settleBetProfit(bet, 'cashed_out'), null);
  assert.equal(settleBetProfit(bet, 'cashed_out', [], -25), -25);
  assert.equal(settleBetProfit(bet, 'cashed_out', [], 0), 0);
  assert.equal(settleBetProfit(bet, 'cashed_out', [], -174), null);
  assert.equal(settleBetProfit({ type: 'single', stake: 15, odds: 2.5 }, 'won'), 22.5);
});
test('recorded terms match on notes edits but not payouts inputs or changed leg order', () => {
  const same = { ...bet, notes: 'updated' };
  assert.equal(sameSettlementTerms(bet, same), true);
  assert.equal(sameSettlementTerms(bet, { ...bet, subBets: [...bet.subBets!].reverse() }), false);
  assert.equal(sameSettlementTerms(bet, { ...bet, status: 'void' }), false);
  assert.equal(sameSettlementTerms(bet, { ...bet, subBets: [leg('A', 60, 3.16), ...bet.subBets!.slice(1)] }), false);
});

test('escrow for Lay is liability; winner receives it back plus Lay stake', () => {
  const lay: SubBet = { ...leg('Lay', 999, 1.523), lay: { currency: 'EUR', rate: 6, anchor: 'liability', amount: 7.13 } };
  const mixed: Bet = { ...bet, subBets: [leg('Back', 100, 1.5), lay] };
  assert.equal(settleBetProfit(mixed, 'won', [1]), -18.22); // EUR 13.63 won, BRL 100 lost
  assert.equal(settleBetProfit(mixed, 'won', [0]), 7.22); // BRL 50 won, EUR 7.13 lost
  assert.equal(settleBetProfit(mixed, 'lost'), -142.78);
  assert.equal(sameSettlementTerms(mixed, { ...mixed, subBets: [mixed.subBets![0], { ...lay, lay: { ...lay.lay!, rate: 5.9 } }] }), false);
  assert.equal(settleBetProfit({ ...mixed, subBets: [mixed.subBets![0], { ...lay, lay: { ...lay.lay!, rate: 0 } }] }, 'won', [0]), null);
});

test('with Back A and Lay B, both can pay or both can lose', () => {
  const mixed: Bet = { ...bet, subBets: [leg('A', 100, 2.2),
    { ...leg('B', 115.5, 2.1), lay: { currency: 'BRL', rate: 1, anchor: 'stake', amount: 105 } }] };
  assert.equal(settleBetProfit(mixed, 'won', [0, 1]), 225);
  assert.equal(settleBetProfit(mixed, 'won', [1]), 5);
  assert.equal(settleBetProfit(mixed, 'lost'), -215.5);
  assert.equal(settleBetProfit(mixed, 'won', []), null);
});

test('blocks guessed new settlement on legacy Lay labelled legs until the amount is confirmed', () => {
  const mixed: Bet = { ...bet, subBets: [leg('A', 100, 2), { ...leg('B', 50, 1.5), betType: 'Lay Time A' }] };
  assert.equal(settleBetProfit(mixed, 'won', [1]), null);
  assert.equal(settleBetProfit(mixed, 'lost'), null);
  assert.equal(settleBetProfit(mixed, 'cashed_out', [], -5), null);
  const notesOnly = { ...mixed, notes: 'histórico preservado' };
  assert.equal(sameSettlementTerms(mixed, notesOnly), true);
  const confirmed: Bet = { ...mixed, subBets: [mixed.subBets![0], { ...mixed.subBets![1],
    lay: { currency: 'BRL', rate: 1, anchor: 'liability', amount: 50 } }] };
  assert.equal(settleBetProfit(confirmed, 'won', [1]), 0);
});
