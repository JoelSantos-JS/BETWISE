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

test('the live surebet summary uses Lay exposure and payout, not the Back formula', () => {
  const summary = calculateSurebet([
    { stake: 100, odds: 1.5 },
    { odds: 1.523, lay: { currency: 'EUR', rate: 6, anchor: 'liability', amount: 7.13 } },
  ]);
  assert.equal(summary.totalStake, 142.78);
  assert.equal(Number(summary.guaranteedProfit.toFixed(2)), -18.22);
});
