import assert from 'node:assert/strict';
import test from 'node:test';
import { availableBalance, bankrollMovements, cashLegs, exactHouse, refundedStakes, safeHouseUrl, searchHouses, settledHouseProfit } from '../src/lib/bankroll';
import { buildDailyResults, conditionalProfit, daySign, shortSigned } from '../src/lib/daily-results';
import type { Bet, Bookmaker } from '../src/lib/types';

const A: Bookmaker = { id: 'a', name: 'Casa Alfa', initialBankroll: 3000, currentBalance: 3000 };
const B: Bookmaker = { id: 'b', name: 'Casa Beta', initialBankroll: 2000, currentBalance: 2000 };
const date = (day: number) => new Date(2026, 10, day, 12);
const original: Bet = {
    id: 'test', event: 'Fictício', sport: 'Futebol', date: date(29), type: 'surebet', status: 'pending',
    bankrollTracked: true, subBets: [
        { id: 'l1', bookmakerId: 'a', bookmaker: 'Casa Alfa', odds: 2.1, stake: 2000, betType: 'Vitória 1' },
        { id: 'l2', bookmakerId: 'b', bookmaker: 'Casa Beta', odds: 3.15, stake: 1200, betType: 'Vitória 2' },
    ],
};
const balances = (bets: Bet[]) => [A,B].map(h => availableBalance(h, bankrollMovements(bets, [])));

test('two houses: pending debit, confirmed gross credit only on its own leg, edit, delete', () => {
    assert.deepEqual(balances([original]), [1000, 800]);
    const closed: Bet = { ...original, status: 'won', houseReturns: [0, 3780] };
    assert.deepEqual(balances([closed]), [1000, 4580]);
    assert.deepEqual(cashLegs(closed).map(l => l.delta), [-200000, 258000]);
    assert.equal(settledHouseProfit(closed, closed.houseReturns!), 580);
    assert.deepEqual(balances([{ ...closed, houseReturns: [0, 3700] }]), [1000, 4500]);
    assert.deepEqual(balances([]), [3000, 2000]);
    assert.deepEqual(balances([{ ...original, bankrollTracked: undefined }]), [3000, 2000]);
});

test('void returns actual cash stake only; freebet not debited or refunded', () => {
    const free = { ...original, subBets: [original.subBets![0], { ...original.subBets![1], isFreebet: true }] };
    assert.deepEqual(balances([free]), [1000, 2000]);
    const closed: Bet = { ...free, status: 'void', houseReturns: refundedStakes(free) };
    assert.deepEqual(closed.houseReturns, [2000, 0]);
    assert.deepEqual(balances([closed]), [3000, 2000]);
    const moved = bankrollMovements([], [{ id: 'spin', bookmaker: 'Beta', bookmakerId: 'b', bankrollTracked: true, date: date(29), spinsCount: 3, wonAmount: 5.32 }]);
    assert.equal(availableBalance(B, moved), 2005.32);
});

test('single settlement does not debit twice; a rename does not change the linked ID', () => {
    const bet: Bet = { ...original, type: 'single', bookmaker: 'Nome anterior', bookmakerId: 'a', stake: 80, odds: 2.2 };
    assert.deepEqual(balances([bet]), [2920, 2000]);
    assert.deepEqual(balances([{ ...bet, status: 'won' }]), [3096, 2000]);
    assert.deepEqual(balances([{ ...bet, status: 'cashed_out', realizedProfit: -22 }]), [2978, 2000]);
    assert.deepEqual(balances([{ ...bet, status: 'lost' }]), [2920, 2000]);
});

test('search tolerates spelling but never links an ambiguous or fuzzy name automatically', () => {
    assert.deepEqual(searchHouses([A,B], 'casa alfs'), [A]);
    assert.equal(exactHouse([A,B], 'casa alfs'), undefined);
    assert.equal(exactHouse([A,B], ' Cása-Alfa ')?.id, 'a');
    assert.equal(exactHouse([A, { ...A, id: 'duplicate' }], 'Casa Alfa'), undefined);
    assert.equal(safeHouseUrl('javascript:alert(1)'), null);
    assert.equal(safeHouseUrl('https://example.test/'), 'https://example.test/');
});

test('projection uses pending current/future records, never enters realized, and tracks unpriced', () => {
    const win: Bet = { ...original, status: 'won', realizedProfit: 22, date: date(28) };
    const pending: Bet = { ...original, type: 'single', stake: 100, odds: 2.1, betType: 'Resultado', realizedProfit: 3000, date: date(30) };
    const unpriced = { ...pending, betType: 'Lay Empate' };
    const days = buildDailyResults([win, pending, unpriced, { ...pending, date: date(27) }, { ...pending, date: new Date(2026, 11, 1) }], [], date(29), date(29), b => b.realizedProfit ?? 0);
    assert.equal(days[26].forecast, null);
    assert.equal(days[27].profit, 22);
    assert.equal(days[29].forecast, 110);
    assert.equal(days[29].unpriced, 1);
    assert.equal(days[29].profit, 0);
    assert.equal(days.reduce((sum, d) => sum + d.profit, 0), 22);
    assert.equal(conditionalProfit(win), null);
});

test('calendário: sinal pelo centavo e valor curto que cabe na casinha', () => {
    assert.deepEqual([0.1 + 0.2, -0.004, 0.01, -5].map(daySign), [1, 0, 1, -1]);
    assert.deepEqual([0, 0.05, 9.9, -47.4, 232.6, 999.7, -1234, 9960, -12345].map(shortSigned), ['0', '+0,05', '+9,90', '-47', '+233', '+1,0k', '-1,2k', '+10k', '-12k']);
});
