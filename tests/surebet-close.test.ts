import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFixtures, autoCheckText, betTerms, liveClose, withLineups } from '../src/lib/results/auto-check';
import { earlySettlement, EARLY_CONFIRM } from '../src/lib/results/early';
import { settleBetProfit, winnerReturns } from '../src/lib/bet-settlement';
import { manualResolution } from '../src/lib/bet-resolution';
import { bankrollMovements } from '../src/lib/bankroll';
import type { Lineups } from '../src/lib/results/player-market';
import type { Fixture } from '../src/lib/results/fixtures';
import type { Bet, SubBet } from '../src/lib/types';

const KICKOFF = '2026-12-20T20:00:00Z', END = new Date('2026-12-20T22:10:00Z');
const leg = (bookmaker: string, betType: string, stake: number, odds: number, extra: Partial<SubBet> = {}): SubBet =>
  ({ id: bookmaker, bookmaker, bookmakerId: bookmaker.toLowerCase(), betType, stake, odds, ...extra });
const bet = (type: Bet['type'], subBets: SubBet[], extra: Partial<Bet> = {}): Bet =>
  ({ id: 'b', type, sport: 'Futebol', event: 'Flamengo x Palmeiras', subBets, status: 'pending', date: new Date(KICKOFF), tipKickoff: '2026-12-20T17:00', ...extra });
const game = (home: number, away: number, extra: Partial<Fixture> = {}): Fixture => ({ id: 'espn:bra.1:900', provider: 'espn', kickoff: KICKOFF, competition: 'Série A',
  home: 'Flamengo', away: 'Palmeiras', homeNames: ['Flamengo'], awayNames: ['Palmeiras'], status: 'finished', ft: { home, away }, ht: { home: 0, away: 0 }, ...extra });
/** Ordem dos gols: "hha" = casa, casa, fora. */
const goals = (order: string): Lineups => ({ home: [], away: [], timeline: { corners: [], cornerTotals: null,
  goals: [...order].map((c, i) => ({ team: c === 'h' ? 'home' as const : 'away' as const, period: 1, seq: i, scorer: null, own: false })) } });
const close = (b: Bet, f: Fixture) => applyFixtures(b, [f], END, 'espn');

const overUnder = bet('surebet', [leg('A', 'Mais de 3,5 gols', 100, 2.1), leg('B', 'Menos de 3,5 gols', 105, 2)]);
const three = (pa: boolean | undefined = true) => bet('pa_surebet', [leg('A', 'Vitória Flamengo', 100, 2.5, { hasPa: pa }),
  leg('B', 'Empate', 70, 3.6, { hasPa: pa }), leg('C', 'Vitória Palmeiras', 80, 3.2, { hasPa: pa })]);

test('over/under surebet: the leg that hit gets the full return, the same as closing by hand', () => {
  for (const [f, win, returns] of [[game(2, 1), 1, [0, 210]], [game(3, 1), 0, [210, 0]]] as const) {
    const u = close(overUnder, f);
    assert.equal(u.status, 'won');
    assert.deepEqual(u.houseReturns, returns);
    assert.equal(u.realizedProfit, settleBetProfit(overUnder, 'won', [win]));
    assert.deepEqual(u.houseReturns, winnerReturns(overUnder, [win]));
    assert.match(autoCheckText({ ...overUnder, ...u } as Bet)!, win ? /bateu em B/ : /bateu em A/);
    // Só mostra onde bateu; o saldo das casas não é mexido.
    assert.equal(bankrollMovements([{ ...overUnder, ...u } as Bet], []).size, 0);
  }
});

test('the over of a surebet closes live after three minutes, crediting its house', () => {
  const f = game(3, 1, { status: 'live', ft: null, live: { home: 3, away: 1 } });
  const now = new Date('2026-12-20T21:00:00Z');
  assert.equal(liveClose(overUnder, f, false, now, now.getTime()), null);
  const u = liveClose(overUnder, f, false, now, now.getTime() - EARLY_CONFIRM)!;
  assert.deepEqual([u.status, u.houseReturns], ['won', [210, 0]]);
  // Já fechada: não fecha de novo.
  assert.equal(liveClose({ ...overUnder, ...u } as Bet, f, false, now, now.getTime() - EARLY_CONFIRM), null);
});

test('both teams to score and lay on the under also close live', () => {
  const live = (h: number, a: number) => game(h, a, { status: 'live', ft: null, live: { home: h, away: a } });
  const btts = bet('surebet', [leg('A', 'Ambas marcam - Sim', 100, 2.1), leg('B', 'Ambas marcam - Não', 100, 2)]);
  assert.equal(earlySettlement(btts, live(2, 0), false), null);
  assert.deepEqual((earlySettlement(btts, live(1, 1), false)!.result as { returns?: number[] }).returns, [210, 0]);
  const lay = bet('surebet', [leg('A', 'Menos de 2,5 gols', 100, 2), leg('B', 'Lay Menos de 2,5 gols', 0, 2, { lay: { currency: 'BRL', rate: 1, anchor: 'stake', amount: 100 } })]);
  assert.equal(earlySettlement(lay, live(1, 1), false), null);
  assert.deepEqual((earlySettlement(lay, live(2, 1), false)!.result as { returns?: number[] }).returns, [0, 200]);
});

test('three houses with P.A.: home, draw and away each close in the right house', () => {
  for (const [h, a, order, win] of [[1, 0, 'h', 0], [1, 1, 'ha', 1], [0, 2, 'aa', 2], [2, 2, 'haha', 1], [3, 2, 'haahh', 0]] as const) {
    const led = order === 'haahh'; // Palmeiras só abriu 1 de vantagem
    const u = close(three(), game(h, a, { players: goals(order) }));
    assert.equal(u.status, 'won', `${h}x${a} ${led}`);
    assert.deepEqual(u.houseReturns, winnerReturns(three(), [win]));
    assert.equal(u.realizedProfit, settleBetProfit(three(), 'won', [win]));
    assert.equal(u.outcomeScenario, 'standard');
  }
  // Evento escrito com os times ao contrário.
  const swapped = { ...three(), event: 'Palmeiras x Flamengo' };
  assert.deepEqual(close(swapped, game(3, 2, { players: goals('haahh') })).houseReturns, [250, 0, 0]);
});

test('two houses: home with P.A. against double chance', () => {
  const two = bet('pa_surebet', [leg('A', 'Flamengo', 100, 2.1, { hasPa: true }), leg('B', 'Dupla chance X2', 105, 2)]);
  assert.deepEqual(close(two, game(1, 1)).houseReturns, [0, 210]);
  assert.deepEqual(close(two, game(2, 0)).houseReturns, [210, 0]);
  assert.equal(close(two, game(2, 2, { players: goals('hhaa') })).autoCheck.state, 'manual');
});

test('double green stays pending for Joel, with nothing written over the bet', () => {
  for (const b of [three(), three(false), three(undefined)]) {
    const u = close(b, game(2, 2, { players: goals('hhaa') }));
    assert.equal(u.autoCheck.state, 'manual');
    assert.match(u.autoCheck.note!, /duplo green/i);
    assert.ok(!('status' in u) && !('realizedProfit' in u) && !('houseReturns' in u));
  }
  // Sem a ordem dos gols (ou incompleta) não adivinha.
  assert.equal(close(three(), game(2, 2)).autoCheck.state, 'manual');
  assert.equal(close(three(), game(2, 2, { players: goals('hha') })).autoCheck.state, 'manual');
  // Duas linhas diferentes pagando juntas.
  const middle = bet('surebet', [leg('A', 'Mais de 2,5 gols', 100, 2), leg('B', 'Menos de 3,5 gols', 100, 2)]);
  assert.equal(close(middle, game(2, 1)).autoCheck.state, 'manual');
  assert.equal(close(middle, game(4, 1)).status, 'won');
  // A mesma seleção em duas casas não é duplo green.
  const split = bet('surebet', [leg('A', 'Mais de 2,5 gols', 50, 2.1), leg('C', 'Mais de 2,5 gols', 50, 2.1), leg('B', 'Menos de 2,5 gols', 100, 2.1)]);
  assert.deepEqual(close(split, game(2, 1)).houseReturns, [105, 105, 0]);
});

test('refund returns the stake to its house', () => {
  const dnb = bet('surebet', [leg('A', 'AH 0 Flamengo', 100, 2.1), leg('B', 'AH 0 Palmeiras', 105, 2)]);
  const u = close(dnb, game(1, 1));
  assert.deepEqual([u.status, u.realizedProfit, u.houseReturns], ['void', null, [100, 105]]);
});

test('goal order is fetched only when it can decide the P.A.', async () => {
  let calls = 0;
  const get = async () => { calls++; return goals('hhaa'); };
  await withLineups(three(), [game(3, 1)], 'espn', get);
  await withLineups(overUnder, [game(2, 2)], 'espn', get);
  assert.equal(calls, 0);
  const list = await withLineups(three(), [game(2, 2)], 'espn', get);
  assert.equal(calls, 1);
  assert.equal(close(three(), list![0]).autoCheck.state, 'manual');
  assert.equal(await withLineups(three(), [game(2, 2)], 'espn', async () => { throw new Error('fora'); }), null);
});

test('closing by hand records the house too', () => {
  const b = { ...overUnder, autoCheck: { state: 'manual' as const, terms: betTerms(overUnder) } };
  const m = manualResolution(b, { status: 'won', realizedProfit: 5, outcomeScenario: null, houseReturns: winnerReturns(b, [0]) });
  assert.deepEqual([m.houseReturns, m.bankrollTracked], [[210, 0], false]);
});

test('reads "Mais 3,5" without the "de" and "team or draw" as double chance', () => {
  const short = bet('surebet', [leg('A', 'Mais 3,5', 100, 2.1), leg('B', 'Menos 3,5', 105, 2)]);
  assert.deepEqual(close(short, game(2, 1)).houseReturns, [0, 210]);
  const dc = bet('surebet', [leg('A', 'Flamengo ou empate', 100, 1.6), leg('B', 'Vitória Palmeiras', 60, 2.8)]);
  assert.deepEqual(close(dc, game(1, 1)).houseReturns, [160, 0]);
  assert.deepEqual(close(dc, game(0, 1)).houseReturns, [0, 168]);
  // Com o time junto pode ser handicap: não adivinha.
  assert.equal(close(bet('surebet', [leg('A', 'Flamengo mais 1,5', 100, 2), leg('B', 'Palmeiras -1,5', 100, 2.1)]), game(1, 0)).autoCheck.state, 'manual');
  assert.equal(close(bet('surebet', [leg('A', 'Flamengo (empate devolve)', 100, 2), leg('B', 'Palmeiras', 100, 2.1)]), game(1, 1)).autoCheck.state, 'manual');
});
