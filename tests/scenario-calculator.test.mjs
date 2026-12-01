import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocateExposure, amountInLegCurrency, calculateEarlyPayoutCover, calculateLayAmounts, effectiveOdd, evaluateScenarios, priceScenarioLeg, rateToBrl } from '../src/lib/scenario-calculator.ts';

const leg = (id, fields = {}) => ({
  id, bookmaker: id, amount: 50, oddBack: 2.1, isLay: false, oddLay: 0,
  commission: 0, createsFreebet: false, freebetValue: 0, freebetCondition: 'loss',
  cashbackPercent: 0, cashbackCap: 0, ...fields,
});

test('split uses all cents and supports one fixed leg', () => {
  const legs = [leg('a'), leg('b'), leg('c')];
  assert.deepEqual(allocateExposure(legs, 100), [33.34, 33.33, 33.33]);
  assert.deepEqual(allocateExposure(legs, 0, { id: 'b', amount: 50 }), [50, 50, 50]);
  assert.equal(allocateExposure(legs, 0.02), null);
});

test('Lay uses liability, and the commission applies to winnings', () => {
  assert.equal(effectiveOdd(leg('a', { isLay: true, oddLay: 1.5, commission: 5 })), 2.9);
  assert.equal(effectiveOdd(leg('b', { oddBack: 3, commission: 5 })), 2.9);
});

test('Lay calculates both directions with two-cent precision', () => {
  assert.deepEqual(calculateLayAmounts(1.523, 7.13, 'liability'), { liability: 7.13, stake: 13.63 });
  assert.deepEqual(calculateLayAmounts(1.523, 13.63, 'stake'), { liability: 7.13, stake: 13.63 });
  assert.deepEqual(calculateLayAmounts(1.523, 10, 'stake'), { liability: 5.23, stake: 10 });
  assert.equal(calculateLayAmounts(1, 10, 'stake'), null);
  assert.equal(calculateLayAmounts(1.523, Infinity, 'liability'), null);
});

test('mixed EUR liability and BRL back stake compare only after explicit conversion', () => {
  const lay = leg('lay', { isLay: true, oddLay: 1.523 });
  const back = leg('back', { oddBack: 2.099, amount: 60 });
  const numbers = calculateLayAmounts(1.523, 7.13, 'liability');
  const incomplete = { USD: 5, EUR: 0 };
  assert.equal(rateToBrl('EUR', incomplete), null);
  assert.equal(rateToBrl('BRL', incomplete), 1);
  assert.equal(rateToBrl('USD', incomplete), 5);
  assert.equal(evaluateScenarios([priceScenarioLeg(lay, rateToBrl('EUR', incomplete), numbers), back]), null);
  const rate = rateToBrl('EUR', { ...incomplete, EUR: 6 });
  const result = evaluateScenarios([priceScenarioLeg(lay, rate, numbers), priceScenarioLeg(back, 1)]);
  assert.equal(result.total, 102.78);
  assert.deepEqual(result.scenarios.map(s => s.profit), [21.78, 23.16]);
  assert.equal(amountInLegCurrency(42.78, rate), 7.13);
});

test('foreign cashback cap/freebet credit and Lay commission stay separate', () => {
  const lay = leg('lay', { isLay: true, oddLay: 1.5, commission: 5, cashbackPercent: 100, cashbackCap: 2, createsFreebet: true, freebetValue: 3 });
  const result = evaluateScenarios([priceScenarioLeg(lay, 5, calculateLayAmounts(1.5, 10, 'stake')), leg('back')]);
  assert.deepEqual(result.scenarios.map(s => [s.returnValue, s.cashback, s.freebetCredit]), [[72.5,0,0],[105,10,15]]);
});

test('cashback that applies on loss is capped, while freebet stays outside cash profit', () => {
  const result = evaluateScenarios([leg('a', { cashbackPercent: 25, cashbackCap: 10, createsFreebet: true, freebetValue: 20 }), leg('b')]);
  assert.deepEqual(result.scenarios.map(s => [s.profit, s.cashback, s.freebetCredit]), [[5,0,0],[15,10,20]]);
  assert.equal(result.minProfit, 5);
  assert.equal(result.roi, 5);
});

test('no partial result when a listed leg has no stake or an invalid odd', () => {
  const other = leg('a');
  assert.equal(evaluateScenarios([other, leg('b', { amount: 0 })]), null);
  assert.equal(evaluateScenarios([other, leg('b', { oddBack: 1 })]), null);
  assert.equal(evaluateScenarios([other, leg('b', { commission: 100 })]), null);
  assert.equal(allocateExposure([other, leg('b', { oddBack: NaN })], 100), null);
});

test('early payout cover separates the amount from the final result', () => {
  const result = calculateEarlyPayoutCover({payout: 250, original: 100, odd: 3, commission: 0});
  assert.deepEqual(result, {
    cover: 83.33, returnFromCover: 249.99, keptAndCoverLoses: 66.67,
    keptAndCoverWins: 316.66, reversedAndCoverWins: 66.66, bothAbsent: -183.33,
  });
  assert.equal(calculateEarlyPayoutCover({payout: 250, original: 100, odd: 1, commission: 0}), null);
});
