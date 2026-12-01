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
