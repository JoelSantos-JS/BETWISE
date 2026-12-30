import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFixtures, applySerp, betTerms, espnRetryDays, fixtureFor, gameFits, planCheck } from '../src/lib/results/auto-check';
import { planRun, updateFor } from '../src/lib/results/run-plan';
import { matchFixture, otherTeam, type Fixture } from '../src/lib/results/fixtures';
import { reopenFields, wrongGame } from '../src/lib/results/reopen';
import { linkPropBet } from '../src/lib/props/link';
import { propCandidate } from '../src/lib/props/parse';
import { toDraft } from '../src/lib/bets/entry-draft';
import type { Bet, SubBet } from '../src/lib/types';

const MADE = '2026-12-30T15:00:00Z'; // 12:00 em Brasília
const NOW = new Date('2026-12-30T15:05:00Z');
const bet = (event: string, extra: Partial<Bet> = {}): Bet => ({ id: 'b', type: 'single', sport: 'Futebol', event, betType: 'Mais de 2,5 gols', odds: 2, stake: 10,
  status: 'pending', date: new Date(MADE), tipKickoff: null, ...extra }) as Bet;
const game = (id: string, home: string, away: string, kickoff: string, score: [number, number] | null = [2, 0], extra: Partial<Fixture> = {}): Fixture => ({
  id: `espn:x:${id}`, provider: 'espn', kickoff, competition: 'Liga', home, away, homeNames: [home], awayNames: [away],
  status: score ? 'finished' : 'scheduled', ft: score && { home: score[0], away: score[1] }, ht: null, ...extra });
const leg = (betType: string): SubBet => ({ id: betType, bookmaker: 'Casa', betType, stake: 50, odds: 2.1 });
const NBA = { sport: 'Basquete', betType: 'Mais de 220,5 pontos' };

test('a game that ended before the bet was entered never closes it: single, surebet, P.A. and NBA', () => {
  const old = game('1', 'Flamengo', 'Palmeiras', '2026-12-30T03:30:00Z');
  const oldNba = game('2', 'Los Angeles Lakers', 'Golden State Warriors', '2026-12-30T03:30:00Z', [110, 100]);
  const cases: [Bet, Fixture][] = [
    [bet('Flamengo x Palmeiras'), old],
    [bet('Flamengo x Palmeiras', { type: 'surebet', betType: undefined, subBets: [leg('Mais de 2,5 gols'), leg('Menos de 2,5 gols')] }), old],
    [bet('Flamengo x Palmeiras', { type: 'pa_surebet', betType: undefined, subBets: [leg('Vitória Flamengo'), leg('Empate'), leg('Vitória Palmeiras')] }), old],
    [bet('Lakers x Warriors', NBA), oldNba],
  ];
  for (const [b, f] of cases) {
    const u = applyFixtures(b, [f], NOW, 'espn');
    assert.equal(u.status, undefined);
    assert.equal(u.tipKickoff, undefined, 'não grava o horário do jogo errado');
    assert.equal(u.autoCheck.state, 'not_found');
    assert.match(u.autoCheck.note!, /já tinha acabado.*Informe o horário/);
  }
});

test('same teams twice within days: picks the coming game, waits for it and closes with its score', () => {
  const b = bet('Lakers x Warriors', NBA);
  const past = game('1', 'Los Angeles Lakers', 'Golden State Warriors', '2026-12-30T03:30:00Z', [90, 80]);
  const next = game('2', 'Golden State Warriors', 'Los Angeles Lakers', '2026-12-31T00:30:00Z', null);
  const plan = planRun([{ id: 'b', bet: () => b }], NOW, { espn: true, daily: false, serp: false });
  assert.equal(plan.work.length, 1);
  const got = updateFor(plan.work[0], [past, next], false, NOW);
  assert.ok('write' in got);
  assert.equal(got.write.autoCheck.fixtureId, next.id);
  assert.equal(got.write.status, undefined);
  assert.equal(got.write.tipKickoff, '2026-12-30T21:30');
  const linked = { ...b, ...got.write } as Bet;
  assert.equal(planCheck(linked, NOW, { espn: true, daily: false, serp: false }).action, 'wait');
  const over = applyFixtures(linked, [past, { ...next, status: 'finished', ft: { home: 120, away: 115 } }], new Date('2026-12-31T03:30:00Z'), 'espn');
  assert.equal(over.status, 'won');
});

test('the kickoff the person gave rules out the game of the day before, and still closes a late entry', () => {
  const past = game('1', 'Flamengo', 'Palmeiras', '2026-12-30T00:30:00Z');
  assert.equal(applyFixtures(bet('Flamengo x Palmeiras', { tipKickoff: '2026-12-30T21:30' }), [past], NOW, 'espn').status, undefined);
  // Lançada depois do jogo, com o horário dele: fecha.
  assert.equal(applyFixtures(bet('Flamengo x Palmeiras', { tipKickoff: '2026-12-29T21:30' }), [past], NOW, 'espn').status, 'lost');
  // Lançada depois do jogo, com o dia escolhido no calendário (meia-noite): fecha.
  assert.equal(applyFixtures(bet('Flamengo x Palmeiras', { date: new Date('2026-12-29T03:00:00Z') }), [past], NOW, 'espn').status, 'lost');
  // Aposta feita com o jogo rolando: vale.
  assert.equal(gameFits(bet('Flamengo x Palmeiras'), '2026-12-30T14:00:00Z'), true);
  assert.equal(gameFits(bet('Flamengo x Palmeiras'), '2026-12-30T12:00:00Z'), false);
});

test('a game of the same team against another opponent is not the game of the bet', () => {
  const pairs: [string, string, string][] = [
    ['Los Angeles Lakers x Golden State Warriors', 'LA Clippers', 'Golden State Warriors'], ['Los Angeles Lakers x Golden State Warriors', 'Los Angeles Clippers', 'Golden State Warriors'],
    ['Barcelona x Real Madrid', 'Barcelona', 'Real Sociedad'], ['Arsenal x Manchester City', 'Manchester United', 'Arsenal'], ['Arsenal x Manchester City', 'Arsenal', 'Leicester City'],
    ['Botafogo x Santos', 'Botafogo SP', 'Santos'], ['Newcastle United x Chelsea', 'Leeds United', 'Chelsea'], ['Barcelona x Real Madrid', 'Barcelona Women', 'Real Madrid Women'],
  ];
  for (const [event, home, away] of pairs) assert.equal(matchFixture(event, [game('1', home, away, '2026-12-30T20:00:00Z', null)]), null, `${event} / ${home} x ${away}`);
  const same: [string, string][] = [['Bragantino', 'Red Bull Bragantino'], ['Man Utd', 'Manchester United'], ['Man City', 'Manchester City'], ['Atlético-MG', 'Atlético Mineiro'], ['Deportivo Alaves', 'Alaves Vitoria'],
    ['Union Berlin', '1. FC Union Berlin'], ['Real Betis Balompié', 'Real Betis'], ['América-MG', 'América Mineiro'], ['Dinamo Zagreb', 'GNK Dinamo Zagreb'], ['Botafogo-RJ', 'Botafogo'], ['LA Lakers', 'Los Angeles Lakers'], ['Inter de Milão', 'Internazionale']];
  for (const [a, b] of same) assert.equal(otherTeam(a, [b]), false, `${a} = ${b}`);
  assert.equal(otherTeam('Los Angeles Lakers', ['LA Clippers', 'Clippers', 'LA']), false, 'sem palavra em comum não precisa desta trava');
});

test('a corrected bet does not keep the game found before', () => {
  const b = bet('Flamengo x Palmeiras', { tipKickoff: '2026-12-31T21:30' });
  b.autoCheck = { state: 'scheduled', terms: 'antes', provider: 'espn', fixtureId: 'espn:x:1', kickoff: '2026-12-30T00:30:00Z' };
  const u = applyFixtures(b, [], new Date('2027-01-01T00:40:00Z'), 'espn');
  const stored = { ...b, autoCheck: { ...b.autoCheck, ...u.autoCheck } } as Bet; // como o Firestore junta
  assert.equal(stored.autoCheck!.terms, betTerms(b));
  assert.equal(fixtureFor(stored, [game('1', 'Flamengo', 'Palmeiras', '2026-12-30T00:30:00Z')], 'espn'), null);
  assert.ok(espnRetryDays(stored, new Date('2027-01-01T01:00:00Z'), { espn: true, daily: false, serp: false }));
});

test('Google results of the previous meeting do not close the bet', () => {
  const serp = (kickoff: string, timeKnown: boolean) => ({ ...game('1', 'Flamengo', 'Palmeiras', kickoff), provider: 'serpapi' as const, timeKnown });
  for (const known of [true, false]) for (const day of ['2026-12-29T22:00:00Z', '2026-12-30T04:00:00Z'])
    assert.equal(applySerp(bet('Flamengo x Palmeiras'), [serp(day, known)], NOW).status, undefined);
  assert.equal(applySerp(bet('Flamengo x Palmeiras', { tipKickoff: '2026-12-30T21:30' }), [serp('2026-12-29T15:00:00Z', false)], NOW).status, undefined);
  assert.equal(applySerp(bet('Flamengo x Palmeiras', { tipKickoff: '2026-12-30T10:00' }), [serp('2026-12-30T13:00:00Z', true)], NOW).status, 'lost');
});

test('NBA player bet links to the coming game, not to last night, and checks the opponent', async () => {
  const real = globalThis.fetch;
  const ev = (id: string, date: string, away: string, home: string, state: string) => ({ id, date, competitions: [{ status: { type: { state, name: 'X' } },
    competitors: [{ homeAway: 'home', score: '100', team: { displayName: home } }, { homeAway: 'away', score: '90', team: { displayName: away } }] }] });
  const EVENTS = [ev('501', '2027-02-10T03:00Z', 'Houston Rockets', 'Chicago Bulls', 'post'), ev('502', '2027-02-11T01:00Z', 'Houston Rockets', 'Miami Heat', 'pre')];
  globalThis.fetch = (async (url: string) => {
    const u = String(url), json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.includes('/search?')) return json({ items: [{ id: '3202', type: 'player', league: 'nba', displayName: 'Kevin Durant', teamRelationships: [{ core: { id: '10', abbreviation: 'HOU', displayName: 'Houston Rockets' } }] }] });
    const day = /dates=(\d{8})/.exec(u)?.[1];
    if (day) return json({ events: EVENTS.filter(e => new Date(Date.parse(e.date) - 5 * 3_600_000).toISOString().slice(0, 10).replaceAll('-', '') === day) });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  try {
    const link = (event: string, made: string, tipKickoff: string | null = null) => linkPropBet(propCandidate({ type: 'single', status: 'pending', sport: 'Basquete', event, betType: 'Kevin Durant mais de 17,5 pontos', odds: 1.8, tipKickoff, date: new Date(made) })!);
    const next = await link('', '2027-02-10T15:00:00Z');
    assert.equal(next.ok && next.prop.eventId, '502');
    const vsOther = await link('Rockets x Lakers', '2027-02-10T15:00:00Z');
    assert.equal(vsOther.ok, false);
    const lateBet = await link('Rockets x Bulls', '2027-02-10T15:00:00Z', '2027-02-10T00:00');
    assert.equal(lateBet.ok && lateBet.prop.eventId, '501');
    const noNext = await link('Rockets x Bulls', '2027-02-10T15:00:00Z');
    assert.ok(!noNext.ok && noNext.reason === 'jogo' && /Informe o horário/.test(noNext.note));
  } finally { globalThis.fetch = real; }
});

test('finds bets closed with the wrong game and reopens them clean', () => {
  const closed = bet('Flamengo x Palmeiras', { status: 'lost', realizedProfit: -10, tipKickoff: '2026-12-30T00:30',
    autoCheck: { state: 'settled', terms: '', provider: 'espn', fixtureId: 'espn:x:1', kickoff: '2026-12-30T03:30:00Z', fixture: 'Flamengo x Palmeiras · Liga', settledAt: NOW.toISOString() } });
  assert.equal(wrongGame(closed), 'antigo');
  assert.equal(wrongGame({ ...closed, autoCheck: { ...closed.autoCheck!, gameOk: true } }), null);
  const reopened = { ...closed, ...reopenFields(closed) } as Bet;
  assert.deepEqual([reopened.status, reopened.realizedProfit, reopened.tipKickoff, reopened.autoCheck], ['pending', null, null, null]);
  assert.equal(applyFixtures(reopened, [game('1', 'Flamengo', 'Palmeiras', '2026-12-30T03:30:00Z')], NOW, 'espn').status, undefined, 'não fecha de novo com o mesmo jogo');
  const ok = { ...closed, autoCheck: { ...closed.autoCheck!, kickoff: '2026-12-30T19:00:00Z' } };
  assert.equal(wrongGame(ok), null);
  assert.equal(wrongGame({ ...ok, event: 'Barcelona x Real Madrid', autoCheck: { ...ok.autoCheck, fixture: 'Barcelona x Real Sociedad · LaLiga' } }), 'outro');
  assert.equal(reopenFields({ ...closed, tipKickoff: '2026-12-30T21:00' }).tipKickoff, '2026-12-30T21:00', 'horário informado pela pessoa fica');
});

test('a kickoff read from the slip that has already passed is left blank', () => {
  const read = { type: 'single' as const, sport: 'Futebol', event: 'A x B', team: null, kickoff: '2026-12-23T16:00', day: null, status: 'pending' as const, isBoostedBet: false, earnedFreebetValue: null, said: '', notes: [],
    legs: [{ bookmaker: null, betType: 'Mais de 2,5 gols', odds: 2, stake: 10, isFreebet: false, hasPa: false, cashbackValue: null, cashbackMode: null, ticketId: null }] };
  assert.equal(toDraft(read, [], 'print', NOW).kickoff, '');
  assert.equal(toDraft({ ...read, kickoff: '2026-12-30T21:30' }, [], 'print', NOW).kickoff, '2026-12-30T21:30');
  assert.equal(toDraft(read, [], 'texto', NOW).kickoff, '2026-12-23T16:00');
});
