import assert from 'node:assert/strict';
import test from 'node:test';
import { recordedLayAmounts } from '../src/lib/recorded-lay';
import { calculateSurebet } from '../src/lib/surebet-calculator';

test('accepts responsibility or stake; converts only using the selected FX rate', () => {
  assert.deepEqual(recordedLayAmounts(1.523, { currency: 'EUR', rate: 6, anchor: 'liability', amount: 7.13 }),
    { stake: 13.63, liability: 7.13, stakeBrl: 81.78, liabilityBrl: 42.78 });
  assert.deepEqual(recordedLayAmounts(2.5, { currency: 'USD', rate: 5, anchor: 'stake', amount: 10 }),
    { stake: 10, liability: 15, stakeBrl: 50, liabilityBrl: 75 });
  assert.equal(recordedLayAmounts(2.5, { currency: 'EUR', rate: 0, anchor: 'stake', amount: 10 }), null);
  assert.equal(recordedLayAmounts(1, { currency: 'BRL', rate: 1, anchor: 'stake', amount: 10 }), null);
});

test('the live summary uses Lay exposure without assuming a minimum profit', () => {
  const summary = calculateSurebet([
    { stake: 100, odds: 1.5 },
    { odds: 1.523, lay: { currency: 'EUR', rate: 6, anchor: 'liability', amount: 7.13 } },
  ]);
  assert.equal(summary.totalStake, 142.78);
  assert.equal(summary.guaranteedProfit, null);
  assert.equal(summary.profitPercentage, null);
});

test('does not publish a daily forecast even if the Lay market text omits Lay', async () => {
  const { conditionalProfit } = await import('../src/lib/daily-results');
  const legs = [
    { id: 'A', bookmaker: 'A', betType: 'Time A', stake: 100, odds: 2.2 },
    { id: 'B', bookmaker: 'B', betType: 'Time B', stake: 115.5, odds: 2.1,
      lay: { currency: 'BRL', rate: 1, anchor: 'stake', amount: 105 } as const },
  ];
  assert.equal(conditionalProfit({ id: 'sample', date: new Date(), event: 'A x B', sport: 'Futebol',
    type: 'surebet', status: 'pending', subBets: legs }), null);
});
