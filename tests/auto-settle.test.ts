import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarket } from '../src/lib/results/market';
import { marketOutcome, settleFromScore, outcomeLabel, type BetScore } from '../src/lib/results/settle';
import { matchFixture, betScore, fromFootballData, fromApiFootball, type Fixture } from '../src/lib/results/fixtures';
import type { Bet, SubBet } from '../src/lib/types';

const ev = 'Flamengo vs Palmeiras';
const m = (text: string, event = ev) => parseMarket(text, event)?.market ?? null;
const score = (a: number, b: number, ha?: number, hb?: number): BetScore => ({ ft: [a, b], ht: ha == null ? null : [ha, hb!] });
const label = (text: string, s: BetScore, event = ev) => { const x = m(text, event); return x ? outcomeLabel(marketOutcome(x, s)!) : null; };

test('reads common Portuguese markets', () => {
  assert.deepEqual(m('Vitória Flamengo'), { kind: '1x2', pick: 'team1', period: 'ft' });
  assert.deepEqual(m('Palmeiras'), { kind: '1x2', pick: 'team2', period: 'ft' });
  assert.deepEqual(m('Empate'), { kind: '1x2', pick: 'draw', period: 'ft' });
  assert.deepEqual(m('X'), { kind: '1x2', pick: 'draw', period: 'ft' });
  assert.deepEqual(m('1'), { kind: '1x2', pick: 'team1', period: 'ft' });
  assert.deepEqual(m('Dupla chance 1X'), { kind: 'dc', picks: ['team1', 'draw'], period: 'ft' });
  assert.deepEqual(m('Over 2.5'), { kind: 'total', dir: 'over', line: 2.5, team: null, period: 'ft' });
  assert.deepEqual(m('Menos de 2,25 gols'), { kind: 'total', dir: 'under', line: 2.25, team: null, period: 'ft' });
  assert.deepEqual(m('Flamengo mais de 1.5 gols'), { kind: 'total', dir: 'over', line: 1.5, team: 'team1', period: 'ft' });
  assert.deepEqual(m('Ambas marcam - Sim'), { kind: 'btts', yes: true, period: 'ft' });
  assert.deepEqual(m('Ambas marcam: Não'), { kind: 'btts', yes: false, period: 'ft' });
  assert.deepEqual(m('AH -0.25 Flamengo'), { kind: 'ah', pick: 'team1', line: -0.25, period: 'ft' });
  assert.deepEqual(m('Handicap Asiático Palmeiras +1.5'), { kind: 'ah', pick: 'team2', line: 1.5, period: 'ft' });
  assert.deepEqual(m('Palmeiras (+0,75)'), { kind: 'ah', pick: 'team2', line: 0.75, period: 'ft' });
  assert.deepEqual(m('Empate anula Flamengo'), { kind: 'ah', pick: 'team1', line: 0, period: 'ft' });
  assert.deepEqual(m('Over 0.5 1º tempo'), { kind: 'total', dir: 'over', line: 0.5, team: null, period: 'ht' });
  assert.deepEqual(m('Placar exato 2-1'), { kind: 'score', team1: 2, team2: 1, period: 'ft' });
  assert.equal(parseMarket('Lay Empate', ev)?.lay, true);
  assert.deepEqual(m('Lay Empate'), { kind: '1x2', pick: 'draw', period: 'ft' });
});

test('leaves unclear or non-goal markets for manual review', () => {
  assert.equal(m('Mais de 4.5 escanteios 1º tempo')?.kind, 'stat');
  assert.equal(m('Handicap escanteios Flamengo -1.5')?.kind, 'statAh');
  assert.equal(m('Gabigol primeiro a marcar')?.kind, 'scorerOrder');
  assert.equal(m('Handicap europeu Flamengo -1')?.kind, 'eh');
  assert.equal(m('Vitória Flamengo', 'Flamengo e Palmeiras'), null);
});

test('asian handicap and totals split quarter lines', () => {
  assert.equal(label('AH -0.25 Flamengo', score(1, 1)), 'half_loss');
  assert.equal(label('AH +0.25 Palmeiras', score(1, 1)), 'half_win');
  assert.equal(label('AH -0.75 Flamengo', score(2, 1)), 'half_win');
  assert.equal(label('AH -1 Flamengo', score(2, 1)), 'push');
  assert.equal(label('AH -1.5 Flamengo', score(2, 1)), 'loss');
  assert.equal(label('Empate anula Flamengo', score(0, 0)), 'push');
  assert.equal(label('Over 2.25', score(1, 1)), 'half_loss');
  assert.equal(label('Under 2.75', score(2, 1)), 'half_loss');
  assert.equal(label('Over 2.75', score(2, 1)), 'half_win');
  assert.equal(label('Under 3', score(2, 1)), 'push');
  assert.equal(label('Under 3', score(2, 0)), 'win');
  assert.equal(label('Over 0.5 1T', score(2, 1, 0, 0)), 'loss');
  assert.equal(label('Over 0.5 2º tempo', score(2, 1, 0, 0)), 'win');
  assert.equal(marketOutcome(m('Over 0.5 1T')!, score(2, 1)), null);
});

const leg = (betType: string, stake: number, odds: number, extra: Partial<SubBet> = {}): SubBet =>
  ({ id: betType, bookmaker: 'Casa', betType, stake, odds, ...extra });
const base = { id: 'b', sport: 'Futebol', event: ev, date: new Date(), status: 'pending' as const };

test('settles a single with half results', () => {
  const single: Bet = { ...base, type: 'single', betType: 'AH -0.25 Flamengo', stake: 100, odds: 2 };
  assert.deepEqual(settleFromScore(single, score(1, 1)), { ok: true, status: 'lost', realizedProfit: -50, legs: [{ label: 'AH -0.25 Flamengo', outcome: 'half_loss' }] });
  const r = settleFromScore({ ...single, betType: 'AH -0.75 Flamengo' }, score(2, 1));
  assert.ok(r.ok && r.status === 'won' && r.realizedProfit === 50);
  const v = settleFromScore({ ...single, betType: 'Empate anula Flamengo' }, score(0, 0));
  assert.ok(v.ok && v.status === 'void' && v.realizedProfit === null);
});

test('settles a two-way asian surebet with a refund on one side', () => {
  const sure: Bet = { ...base, type: 'surebet', subBets: [leg('AH 0 Flamengo', 100, 2.1), leg('Palmeiras +0.25', 100, 2.0)] };
  const r = settleFromScore(sure, score(1, 1));
  // Flamengo DNB devolve 100; Palmeiras +0.25: meio green = 50*2 + 50 = 150.
  assert.ok(r.ok);
  assert.equal(r.ok && r.realizedProfit, 50);
  assert.equal(r.ok && r.status, 'won');
  assert.deepEqual(r.ok && r.legs.map(l => l.outcome), ['push', 'half_win']);
});

test('lay leg wins when the selection loses; freebet stake is not cash', () => {
  const sure: Bet = { ...base, type: 'surebet', subBets: [
    leg('Empate', 100, 3.2),
    leg('Lay Empate', 0, 3.3, { lay: { currency: 'BRL', rate: 1, anchor: 'stake', amount: 100 } }),
  ] };
  const draw = settleFromScore(sure, score(1, 1));
  assert.ok(draw.ok && draw.realizedProfit === 320 - 100 - 230);
  const home = settleFromScore(sure, score(2, 0));
  assert.ok(home.ok && home.realizedProfit === -100 + 100 && home.legs[1].outcome === 'win');
  const fb: Bet = { ...base, type: 'surebet', subBets: [leg('Flamengo', 50, 3, { isFreebet: true }), leg('Dupla chance X2', 60, 1.5)] };
  const r = settleFromScore(fb, score(2, 0));
  assert.ok(r.ok && r.realizedProfit === 100 - 60);
});

test('refuses to guess', () => {
  const pa: Bet = { ...base, type: 'pa_surebet', subBets: [leg('Flamengo', 100, 2.2, { hasPa: true }), leg('Empate', 50, 3.4), leg('Palmeiras', 40, 4)] };
  assert.equal(settleFromScore(pa, score(2, 2)).ok, false);
  assert.equal(settleFromScore(pa, score(2, 0)).ok, true);
  const corners: Bet = { ...base, type: 'single', betType: 'Mais de 9.5 escanteios', stake: 10, odds: 2 };
  assert.equal(settleFromScore(corners, score(2, 0)).ok, false);
  const legacy: Bet = { ...base, type: 'surebet', subBets: [leg('Flamengo', 100, 2), leg('Lay Flamengo', 100, 2)] };
  assert.equal(settleFromScore(legacy, score(2, 0)).ok, false);
});

const fx = (id: string, home: string, away: string, kickoff = '2026-12-13T19:00:00Z', extra: Partial<Fixture> = {}): Fixture => ({
  id, provider: 'football-data', kickoff, competition: 'Série A', home, away, homeNames: [home], awayNames: [away],
  status: 'finished', ft: { home: 2, away: 1 }, ht: { home: 1, away: 0 }, ...extra,
});

test('matches fixtures by team names, including swapped order and short names', () => {
  const list = [fx('1', 'CR Flamengo', 'SE Palmeiras'), fx('2', 'Red Bull Bragantino', 'Atlético Mineiro'), fx('3', 'Manchester City FC', 'Manchester United FC')];
  assert.equal(matchFixture('Flamengo x Palmeiras', list)?.fixture.id, '1');
  const swapped = matchFixture('Palmeiras vs Flamengo', list)!;
  assert.equal(swapped.swapped, true);
  assert.deepEqual(betScore(swapped.fixture, swapped.swapped), { ft: [1, 2], ht: [0, 1], stats: null, extraTime: false });
  assert.equal(matchFixture('Bragantino - Atletico MG', list)?.fixture.id, '2');
  assert.equal(matchFixture('Man City vs Man Utd', list)?.fixture.id, '3');
  assert.equal(matchFixture('Grêmio vs Inter', list), null);
});

test('accepts one strong team when the other name only partly matches, never a guess between two games', () => {
  const list = [fx('1', 'Real Madrid', 'Alaves Vitoria', '2026-12-15T20:00:00Z'), fx('2', 'Getafe', 'Valencia', '2026-12-15T20:00:00Z')];
  const near = new Date('2026-12-15T18:00:00Z');
  assert.equal(matchFixture('Real Madrid x Deportivo Alaves', list, near)?.fixture.id, '1');
  const swapped = matchFixture('Deportivo Alaves x Real Madrid', list, near)!;
  assert.equal(swapped.swapped, true);
  assert.equal(matchFixture('Getafe x Sevilla', list, near), null);
  const twice = [...list, fx('3', 'Real Madrid', 'Alaves Vitoria', '2026-12-15T23:00:00Z')];
  assert.equal(matchFixture('Real Madrid x Deportivo Alaves', twice, near), null);
  assert.equal(matchFixture('Real Madrid x Deportivo Alaves', list, new Date('2026-12-20T18:00:00Z')), null);
});

test('finds the game by a club abbreviation or nickname, checked against the other team', () => {
  const list = [fx('1', 'Paris Saint-Germain', 'Olympique de Marseille', '2026-12-15T20:00:00Z'), fx('2', 'Manchester City', 'Bradford City', '2026-12-15T20:00:00Z'),
    fx('3', 'Real Madrid', 'Atlético Madrid', '2026-12-15T20:00:00Z')];
  const near = new Date('2026-12-15T18:00:00Z');
  assert.equal(matchFixture('PSG x OM', list, near)?.fixture.id, '1');
  assert.equal(matchFixture('Marseille vs PSG', list, near)?.swapped, true);
  assert.equal(matchFixture('MCI x Bradford', list, near)?.fixture.id, '2');
  assert.equal(matchFixture('RMA x Atleti', list, near)?.fixture.id, '3');
  // A sigla sozinha não basta: o outro time tem que bater.
  assert.equal(matchFixture('PSG x Lyon', list, near), null);
  const more = [...list, fx('4', 'Málaga', 'CE Europa', '2026-12-15T20:00:00Z')];
  assert.equal(matchFixture('MAL x CE Europa', more, near)?.fixture.id, '4');
  assert.equal(matchFixture('XYZ x CE Europa', more, near), null);
});

test('normalizes provider payloads and keeps 90 minutes', () => {
  const fd = fromFootballData({ id: 9, utcDate: '2026-12-13T19:00:00Z', status: 'FINISHED', competition: { name: 'Campeonato Brasileiro Série A' },
    homeTeam: { name: 'CR Flamengo', shortName: 'Flamengo' }, awayTeam: { name: 'SE Palmeiras', shortName: 'Palmeiras' },
    score: { duration: 'REGULAR', fullTime: { home: 2, away: 2 }, halfTime: { home: 1, away: 0 } } })!;
  assert.deepEqual([fd.status, fd.ft, fd.ht, fd.homeNames], ['finished', { home: 2, away: 2 }, { home: 1, away: 0 }, ['CR Flamengo', 'Flamengo']]);
  const et = fromFootballData({ id: 10, utcDate: '2026-12-13T19:00:00Z', status: 'FINISHED', homeTeam: { name: 'A' }, awayTeam: { name: 'B' },
    score: { duration: 'EXTRA_TIME', fullTime: { home: 3, away: 2 }, regularTime: { home: 2, away: 2 }, halfTime: { home: 0, away: 0 } } })!;
  assert.deepEqual(et.ft, { home: 2, away: 2 });
  const af = fromApiFootball({ fixture: { id: 5, date: '2026-12-13T16:00:00-03:00', status: { short: 'AET' } }, league: { country: 'Brazil', name: 'Copa do Brasil' },
    teams: { home: { name: 'Flamengo' }, away: { name: 'Palmeiras' } }, goals: { home: 3, away: 2 },
    score: { halftime: { home: 1, away: 1 }, fulltime: { home: 2, away: 2 } } })!;
  assert.deepEqual([af.status, af.ft, af.kickoff], ['finished', { home: 2, away: 2 }, '2026-12-13T19:00:00.000Z']);
  assert.equal(fromApiFootball({ fixture: { id: 6, date: '2026-12-13T16:00:00Z', status: { short: 'PST' } }, teams: { home: { name: 'A' }, away: { name: 'B' } } })!.status, 'postponed');
});

test('plans checks around the kickoff and settles once the game is over', async () => {
  const { planCheck, applyFixtures, autoCheckText } = await import('../src/lib/results/auto-check');
  const bet: Bet = { ...base, type: 'single', betType: 'Over 2.5', stake: 100, odds: 1.9,
    date: new Date('2026-12-13T12:00:00-03:00'), tipKickoff: '2026-12-13T16:00' };
  // Com horário informado, nada antes do início; no início, procura o jogo.
  assert.deepEqual(planCheck(bet, new Date('2026-12-13T13:00:00-03:00')), { action: 'wait', at: new Date('2026-12-13T19:00:00Z') });
  assert.deepEqual(planCheck(bet, new Date('2026-12-13T16:00:00-03:00')), { action: 'lookup', days: ['2026-12-13'], provider: 'football-data' });
  assert.deepEqual(planCheck({ ...bet, tipKickoff: null }, new Date('2026-12-13T13:00:00-03:00')),
    { action: 'lookup', days: ['2026-12-13', '2026-12-14'], provider: 'football-data' });
  const game: Fixture = { id: '9', provider: 'football-data', kickoff: '2026-12-13T19:00:00Z', competition: 'Brasileirão',
    home: 'CR Flamengo', away: 'SE Palmeiras', homeNames: ['CR Flamengo'], awayNames: ['SE Palmeiras'], status: 'scheduled', ft: null, ht: null };
  const early = applyFixtures(bet, [game], new Date('2026-12-13T13:00:00-03:00'), 'football-data');
  assert.equal(early.autoCheck.state, 'scheduled');
  assert.equal(early.autoCheck.nextCheckAt, '2026-12-13T20:55:00.000Z');
  const waiting = { ...bet, ...early } as Bet;
  assert.equal(planCheck(waiting, new Date('2026-12-13T17:00:00-03:00')).action, 'wait');
  assert.deepEqual(planCheck(waiting, new Date('2026-12-13T18:00:00-03:00')), { action: 'result', day: '2026-12-13', provider: 'football-data', league: null });
  const done = applyFixtures(waiting, [{ ...game, status: 'finished', ft: { home: 2, away: 1 }, ht: { home: 1, away: 0 } }],
    new Date('2026-12-13T18:00:00-03:00'), 'football-data');
  assert.equal(done.status, 'won');
  assert.equal(done.realizedProfit, 90);
  assert.equal(done.autoCheck.state, 'settled');
  assert.match(autoCheckText({ ...waiting, ...done } as Bet)!, /2 x 1/);
  // Mudou o mercado depois de conferida: confere de novo.
  assert.deepEqual(planCheck({ ...waiting, ...done, status: 'pending', betType: 'Under 2.5' } as Bet, new Date('2026-12-13T18:00:00-03:00')), { action: 'lookup', days: ['2026-12-13'], provider: 'football-data' });
});

test('a manual correction stops the automatic check from overwriting it', async () => {
  const { manualResolution } = await import('../src/lib/bet-resolution');
  const { planCheck, betTerms } = await import('../src/lib/results/auto-check');
  const plain: Bet = { ...base, type: 'single', betType: 'Over 2.5', stake: 100, odds: 1.9, status: 'won', realizedProfit: 90 };
  const settled: Bet = { ...plain, autoCheck: { state: 'settled', terms: betTerms(plain), score: '2 x 1' } };
  const back = manualResolution(settled, { status: 'pending', realizedProfit: null, outcomeScenario: null });
  assert.equal(back.autoCheck?.state, 'manual');
  assert.equal(planCheck({ ...settled, ...back } as Bet, new Date()).action, 'skip');
  assert.equal(manualResolution(settled, { status: 'lost', realizedProfit: -100, outcomeScenario: null }).autoCheck, null);
  assert.equal('autoCheck' in manualResolution({ ...settled, autoCheck: undefined }, { status: 'lost', realizedProfit: -100, outcomeScenario: null }), false);
});

test('a bet the ESPN missed once is looked up again by name and gets unstuck', async () => {
  const { applyFixtures, espnRetryDays } = await import('../src/lib/results/auto-check');
  const { planRun, updateFor } = await import('../src/lib/results/run-plan');
  const sources = { espn: true, daily: false, serp: false };
  const bet: Bet = { ...base, id: 'g1', sport: 'Futebol', event: 'Gaziantep FK x Besiktas', type: 'single', betType: 'Resultado Final - Besiktas',
    stake: 100, odds: 2, date: new Date('2026-12-14T11:00:00-03:00'), tipKickoff: null };
  const now = new Date('2026-12-14T17:00:00-03:00');
  // Primeira busca: a liga não respondeu e a aposta ficou marcada como "a ESPN não tem" (preso para sempre antes).
  const stuck = { ...bet, autoCheck: applyFixtures(bet, [], new Date('2026-12-14T11:05:00-03:00'), 'espn').autoCheck } as Bet;
  assert.deepEqual(stuck.autoCheck!.missed, ['espn']);
  assert.deepEqual(espnRetryDays(stuck, now, sources), ['2026-12-14', '2026-12-15']);
  const broken = { id: 'x', event: 'Sem data', bet: () => { throw new RangeError('Invalid time value'); } };
  const plan = planRun([broken, { id: 'g1', bet: () => stuck }], now, sources);
  assert.deepEqual(plan.failed, [{ id: 'x', event: 'Sem data' }]);
  assert.equal(plan.work.length, 1);
  assert.equal(plan.work[0].retry, true);
  const game: Fixture = { id: 'espn:tur.1:401888228', provider: 'espn', kickoff: '2026-12-14T17:00:00Z', competition: 'Süper Lig',
    home: 'Gaziantep FK', away: 'Besiktas', homeNames: ['Gaziantep FK'], awayNames: ['Besiktas'], status: 'finished',
    ft: { home: 1, away: 3 }, ht: { home: 0, away: 0 } };
  // Nova busca sem o jogo: não grava nada.
  assert.deepEqual(updateFor(plan.work[0], [], false, now), { skip: 'retry-miss' });
  const done = updateFor(plan.work[0], [game], false, now);
  assert.ok('write' in done);
  if (!('write' in done)) return;
  assert.equal(done.write.status, 'won');
  assert.equal(done.write.tipKickoff, '2026-12-14T14:00');
  assert.equal(done.write.autoCheck.missed, null);
  assert.equal(done.write.autoCheck.score, '1 x 3 (1º tempo 0 x 0)');
});

test('a partial ESPN answer does not mark the game as missing', async () => {
  const { planRun, updateFor } = await import('../src/lib/results/run-plan');
  const bet: Bet = { ...base, id: 'h1', sport: 'Futebol', event: 'Hull x Tottenham', type: 'single', betType: 'Mais de 2.5',
    stake: 100, odds: 2, date: new Date('2026-12-14T11:00:00-03:00'), tipKickoff: null };
  const now = new Date('2026-12-14T12:00:00-03:00');
  const plan = planRun([{ id: 'h1', bet: () => bet }], now, { espn: true, daily: false, serp: false });
  assert.equal(plan.work[0].retry, undefined);
  assert.deepEqual(updateFor(plan.work[0], [], true, now), { skip: 'partial' });
  const full = updateFor(plan.work[0], [], false, now);
  assert.ok('write' in full && full.write.autoCheck.missed?.includes('espn'));
});

test('NBA nicknames find the game (Wolves, Mavs) and Wolves still finds Wolverhampton', () => {
  const nba = (id: string, home: string, hs: string, away: string, as: string): Fixture => ({ id, provider: 'espn', kickoff: '2026-12-15T02:00:00Z',
    competition: 'NBA', home, away, homeNames: [home, hs], awayNames: [away, as], status: 'scheduled', ft: null, ht: null });
  const games = [nba('1', 'Utah Jazz', 'Jazz', 'Minnesota Timberwolves', 'Timberwolves'), nba('2', 'Dallas Mavericks', 'Mavericks', 'Milwaukee Bucks', 'Bucks'),
    nba('3', 'Houston Rockets', 'Rockets', 'New York Knicks', 'Knicks'), nba('4', 'Detroit Pistons', 'Pistons', 'Brooklyn Nets', 'Nets')];
  assert.equal(matchFixture('Jazz x Wolves', games)?.fixture.id, '1');
  assert.equal(matchFixture('Mavs x Bucks', games)?.fixture.id, '2');
  assert.equal(matchFixture('Rockets x Knicks', games)?.fixture.id, '3');
  assert.equal(matchFixture('Pistons x Nets', games)?.fixture.id, '4');
  const epl: Fixture = { id: '9', provider: 'espn', kickoff: '2026-12-15T20:00:00Z', competition: 'Premier League', home: 'Wolverhampton Wanderers', away: 'Arsenal',
    homeNames: ['Wolverhampton Wanderers', 'Wolves'], awayNames: ['Arsenal'], status: 'scheduled', ft: null, ht: null };
  assert.equal(matchFixture('Wolves x Arsenal', [epl])?.fixture.id, '9');
});

test('reads the stored date of old imported bets', async () => {
  const { storedDate } = await import('../src/lib/stored-date');
  assert.equal(storedDate({ seconds: 1765800000, nanoseconds: 0 }).toISOString(), new Date(1765800000 * 1000).toISOString());
  assert.equal(storedDate({ _seconds: 1765800000 }).getTime(), 1765800000 * 1000);
  assert.equal(storedDate({ toDate: () => new Date('2026-12-15T10:00:00Z') }).toISOString(), '2026-12-15T10:00:00.000Z');
  assert.equal(storedDate('15/12/2026').getDate(), 15);
  assert.equal(storedDate('2026-12-15').getMonth(), 11);
  assert.ok(Number.isNaN(storedDate({}).getTime()));
  assert.ok(Number.isNaN(storedDate(undefined).getTime()));
});

test('leaves bets older than a week to the user', async () => {
  const { planCheck } = await import('../src/lib/results/auto-check');
  const now = new Date('2026-12-15T16:00:00Z');
  const base = { id: 'o', type: 'single', sport: 'Futebol', event: 'Benfica x Braga', betType: 'Mais de 2,5 gols', stake: 10, odds: 2, status: 'pending' } as const;
  assert.equal(planCheck({ ...base, date: new Date('2024-08-10T12:00:00Z') } as never, now, { espn: true, daily: false, serp: false }).action, 'skip');
  assert.equal(planCheck({ ...base, date: new Date('2026-12-14T12:00:00Z') } as never, now, { espn: true, daily: false, serp: false }).action, 'lookup');
});

test('only checks between the kickoff and the likely end plus 3 hours', async () => {
  const { applyFixtures, espnRetryDays, betTerms } = await import('../src/lib/results/auto-check');
  const bet: Bet = { ...base, type: 'single', betType: 'Over 2.5', stake: 100, odds: 1.9,
    date: new Date('2026-12-13T12:00:00-03:00'), tipKickoff: '2026-12-13T16:00' };
  const game: Fixture = { id: '9', provider: 'espn', kickoff: '2026-12-13T19:00:00Z', competition: 'Brasileirão',
    home: 'CR Flamengo', away: 'SE Palmeiras', homeNames: ['CR Flamengo'], awayNames: ['SE Palmeiras'], status: 'live', ft: null, ht: null };
  // Jogo ainda rolando 1 h depois do fim provável: olha de novo em 5 min.
  const live = applyFixtures(bet, [game], new Date('2026-12-13T18:55:00-03:00'), 'espn');
  assert.equal(live.autoCheck.nextCheckAt, '2026-12-13T22:00:00.000Z');
  // Passou do fim provável + 3 h sem placar final: de 3 em 3 horas.
  const late = applyFixtures(bet, [game], new Date('2026-12-13T22:00:00-03:00'), 'espn');
  assert.equal(late.autoCheck.nextCheckAt, '2026-12-14T04:00:00.000Z');
  // ESPN não achou: procura de novo só dentro da janela do jogo.
  const missed: Bet = { ...bet, autoCheck: { state: 'not_found', provider: 'espn', terms: betTerms(bet), nextCheckAt: null } };
  const sources = { espn: true, daily: false, serp: false };
  assert.equal(espnRetryDays(missed, new Date('2026-12-13T15:00:00-03:00'), sources), null);
  assert.deepEqual(espnRetryDays(missed, new Date('2026-12-13T17:00:00-03:00'), sources), ['2026-12-13']);
  assert.equal(espnRetryDays(missed, new Date('2026-12-13T22:00:00-03:00'), sources), null);
});

test('an ESPN abbreviation never matches the initials of a long team name in the bet', () => {
  const list = [fx('1', 'Bradford City', 'Manchester City', '2026-12-13T19:00:00Z', { homeNames: ['Bradford City', 'BRA'], awayNames: ['Manchester City', 'MCI'] })];
  assert.equal(matchFixture('Blue Rose Athletic x Manchester City', list), null);
  assert.equal(matchFixture('BRA x MCI', list)?.fixture.id, '1');
});

test('ESPN "todos": jogo fora da lista de ligas entra, e o repetido fica com a liga', async () => {
  const { espnDay } = await import('../src/lib/results/espn-feed');
  const real = globalThis.fetch;
  const ev = (id: string, home: string, away: string) => ({ id, date: '2026-12-16T16:00Z', competitions: [{ status: { type: { state: 'post', name: 'STATUS_FULL_TIME', completed: true } }, competitors: [
    { homeAway: 'home', score: '2', team: { displayName: home } }, { homeAway: 'away', score: '0', team: { displayName: away } }] }] });
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.includes('/soccer/all/')) return json({ events: [ev('900', 'Paris Saint-Germain', 'Mamelodi Sundowns'), ev('901', 'Crystal Palace', 'Sunderland')] });
    if (u.includes('/soccer/eng.league_cup/')) return json({ leagues: [{ name: 'Copa da Liga' }], events: [ev('901', 'Crystal Palace', 'Sunderland')] });
    return json({ events: [] });
  }) as typeof fetch;
  try {
    const day = await espnDay('2026-12-16', 'football');
    const ids = day!.fixtures.map(f => f.id).sort();
    assert.deepEqual(ids, ['espn:all:900', 'espn:eng.league_cup:901']);
    const hit = matchFixture('PSG x Mamelodi Sundowns', day!.fixtures);
    assert.equal(hit?.fixture.id, 'espn:all:900');
  } finally { globalThis.fetch = real; }
});

test('"Total Chutes 2" conta só os chutes do time 2', () => {
  const stats = { team1: { shots: 14 }, team2: { shots: 6 } } as never;
  const bet = (betType: string): Bet => ({ id: 'c', type: 'single', sport: 'Futebol', event: 'Liverpool x Bournemouth', date: new Date(), status: 'pending', betType, stake: 10, odds: 2 } as Bet);
  const sc = { ft: [2, 0], ht: [1, 0], stats } as BetScore;
  assert.equal(settleFromScore(bet('Mais de 9,5 (Total Chutes 2)'), sc).ok && (settleFromScore(bet('Mais de 9,5 (Total Chutes 2)'), sc) as { status: string }).status, 'lost');
  assert.equal((settleFromScore(bet('Mais de 9,5 (Total Chutes 1)'), sc) as { status: string }).status, 'won');
  assert.equal((settleFromScore(bet('Mais de 9,5 (Total Chutes)'), sc) as { status: string }).status, 'won');
  assert.equal(parseMarket('Mais de 2,5 gols', 'Liverpool x Bournemouth')?.market.kind === 'total' && (parseMarket('Mais de 2,5 gols', 'Liverpool x Bournemouth')!.market as { team: unknown }).team, null);
});
