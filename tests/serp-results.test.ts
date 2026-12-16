import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarket } from '../src/lib/results/market';
import { settleFromScore, sportKind } from '../src/lib/results/settle';
import { parseGoogleDate, fromSerpApi } from '../src/lib/results/fixtures';
import { planCheck, applySerp, betTerms } from '../src/lib/results/auto-check';
import type { Bet } from '../src/lib/types';

const now = new Date('2026-12-13T23:00:00-03:00');
const iso = (d: { at: Date } | null) => d?.at.toISOString() ?? null;

test('reads the date formats Google shows', () => {
  assert.equal(iso(parseGoogleDate('Dec 9, 26, 1:00 PM', undefined, now)), '2026-12-09T16:00:00.000Z');
  assert.equal(iso(parseGoogleDate('Yesterday', '8:30 PM', now)), '2026-12-12T23:30:00.000Z');
  assert.equal(iso(parseGoogleDate('today, 7:00 AM', undefined, now)), '2026-12-13T10:00:00.000Z');
  assert.equal(iso(parseGoogleDate('Tomorrow', '21:00', now)), '2026-12-15T00:00:00.000Z');
  assert.equal(iso(parseGoogleDate('Mon, 12/7', undefined, now)), '2026-12-07T15:00:00.000Z');
  assert.equal(parseGoogleDate('May 25', undefined, now)?.timeKnown, false);
  assert.equal(iso(parseGoogleDate('Jan 3', '4:00 PM', now)), '2027-01-03T19:00:00.000Z');
  assert.equal(parseGoogleDate('Live', undefined, now), null);
});

test('reads a finished soccer spotlight with goal minutes', () => {
  const body = { sports_results: { game_spotlight: { league: 'Brasileirão', date: 'today, 4:00 PM', status: 'Full-time', kgmid: '/g/1',
    teams: [
      { name: 'Flamengo', score: '2', goal_summary: [{ player: 'A', goals: [{ in_game_time: { minute: '12' } }, { in_game_time: { minute: '80' } }] }] },
      { name: 'Palmeiras', score: '1', goal_summary: [{ player: 'B', goals: [{ in_game_time: { minute: '50' } }] }] },
    ] } } };
  const [f] = fromSerpApi(body, 'football', now);
  assert.deepEqual([f.status, f.ft, f.ht, f.kickoff], ['finished', { home: 2, away: 1 }, { home: 1, away: 0 }, '2026-12-13T19:00:00.000Z']);
});

test('extra time keeps only the 90 minutes, and gives up when the minutes do not add up', () => {
  const team = (name: string, score: string, minutes: string[]) => ({ name, score, goal_summary: [{ player: 'x', goals: minutes.map(minute => ({ in_game_time: { minute } })) }] });
  const et = fromSerpApi({ sports_results: { game_spotlight: { date: 'Yesterday', status: 'Final (AET)', stage: 'Final',
    teams: [team('Flamengo', '2', ['30', '105']), team('Palmeiras', '1', ['70'])] } } }, 'football', now)[0];
  assert.deepEqual(et.ft, { home: 1, away: 1 });
  const broken = fromSerpApi({ sports_results: { game_spotlight: { date: 'Yesterday', status: 'Full-time (AET)',
    teams: [team('Flamengo', '2', ['30']), team('Palmeiras', '1', ['70'])] } } }, 'football', now)[0];
  assert.equal(broken.ft, null);
  // "Final" sozinho na fase do futebol é a final da copa, não jogo encerrado.
  const cup = fromSerpApi({ sports_results: { game_spotlight: { date: 'Tomorrow', time: '9:00 PM', stage: 'Final', teams: [{ name: 'A' }, { name: 'B' }] } } }, 'football', now)[0];
  assert.equal(cup.status, 'scheduled');
});

test('reads NBA scores with quarters and the games list', () => {
  const q = (p: number[]) => ({ 'part-1': String(p[0]), 'part-2': String(p[1]), 'part-3': String(p[2]), 'part-4': String(p[3]), total: String(p.reduce((a, b) => a + b)) });
  const body = { sports_results: {
    game_spotlight: { league: 'NBA', stage: 'Final', date: 'Yesterday', teams: [{ name: 'Lakers', score: q([30, 25, 28, 27]) }, { name: 'Celtics', score: q([20, 30, 25, 30]) }] },
    games: [{ tournament: 'NBA', date: 'Tomorrow', time: '9:30 PM', teams: [{ name: 'Lakers' }, { name: 'Warriors' }] }],
  } };
  const [done, next] = fromSerpApi(body, 'basketball', now);
  assert.deepEqual([done.status, done.ft, done.ht], ['finished', { home: 110, away: 105 }, { home: 55, away: 50 }]);
  assert.deepEqual([next.status, next.ft], ['scheduled', null]);
});

const nba: Bet = { id: 'n', userId: 'u', type: 'single', sport: 'Basquete', event: 'Lakers vs Celtics', betType: 'Mais de 210.5 pontos',
  stake: 100, odds: 1.9, status: 'pending', date: new Date('2026-12-12T20:00:00-03:00'), tipKickoff: '2026-12-12T21:00' } as Bet;

test('settles basketball markets and leaves regulation-time ones to the user', () => {
  assert.equal(sportKind('NBA'), 'basketball');
  assert.equal(sportKind('Futebol americano'), 'american_football');
  assert.equal(sportKind('Tênis'), null);
  const s = { ft: [110, 105] as [number, number], ht: [55, 50] as [number, number] };
  assert.equal(settleFromScore(nba, s).ok, true);
  assert.equal((settleFromScore(nba, s) as any).status, 'won');
  assert.equal((settleFromScore({ ...nba, betType: 'Celtics +4.5' }, s) as any).status, 'lost');
  assert.equal((settleFromScore({ ...nba, betType: 'Lakers' }, s) as any).status, 'won');
  assert.deepEqual(parseMarket('Lakers mais de 30.5 pontos no 1º quarto', nba.event)?.market, { kind: 'total', dir: 'over', line: 30.5, team: 'team1', period: 'q1' });
  // Sem o placar de cada quarto, não fecha sozinho.
  assert.equal(settleFromScore({ ...nba, betType: 'Lakers mais de 30.5 pontos no 1º quarto' }, s).ok, false);
  assert.equal(settleFromScore({ ...nba, betType: 'Lakers tempo regulamentar' }, s).ok, false);
  assert.equal(settleFromScore({ ...nba, betType: 'Empate' }, s).ok, false);
});

test('picks the source and waits for the end of the game', () => {
  const both = { daily: true, serp: true };
  assert.equal(planCheck(nba, now, { daily: true, serp: false }).action, 'skip');
  assert.deepEqual(planCheck(nba, now, both), { action: 'serp', query: 'Lakers vs Celtics', sport: 'basketball' });
  assert.equal(planCheck(nba, new Date('2026-12-12T23:00:00-03:00'), both).action, 'wait');
  const foot: Bet = { ...nba, sport: 'Futebol', event: 'Flamengo vs Palmeiras', betType: 'Over 2.5' };
  assert.equal(planCheck(foot, now, both).action, 'lookup');
  assert.equal(planCheck(foot, now, { daily: false, serp: true }).action, 'serp');
  const missed = { ...foot, autoCheck: { state: 'not_found', terms: betTerms(foot), provider: 'football-data', nextCheckAt: null } } as Bet;
  assert.equal(planCheck(missed, now, both).action, 'serp');
  assert.equal(planCheck(missed, now, { daily: true, serp: false }).action, 'skip');
  const spent = { ...nba, autoCheck: { state: 'scheduled', terms: betTerms(nba), provider: 'serpapi', serpTries: 3, nextCheckAt: null } } as Bet;
  assert.equal(planCheck(spent, now, both).action, 'skip');
});

const fixture = (over: object = {}) => ({ id: 'g1', provider: 'serpapi' as const, kickoff: '2026-12-13T00:00:00.000Z', competition: 'NBA',
  home: 'Lakers', away: 'Celtics', homeNames: ['Lakers'], awayNames: ['Celtics'], status: 'finished' as const,
  ft: { home: 110, away: 105 }, ht: null, ...over });

test('applies a search: settles, retries a live game, and gives up after three tries', () => {
  const won = applySerp(nba, [fixture()], now);
  assert.deepEqual([won.status, won.autoCheck.state, won.autoCheck.serpTries], ['won', 'settled', 1]);
  // Confronto anterior, dias antes: não vale.
  const old = applySerp(nba, [fixture({ kickoff: '2026-11-20T00:00:00.000Z' })], now);
  assert.equal(old.status, undefined);
  assert.equal(old.autoCheck.state, 'not_found');
  const live = applySerp(nba, [fixture({ status: 'live', ft: null })], now);
  assert.equal(live.autoCheck.state, 'scheduled');
  assert.equal(live.autoCheck.nextCheckAt, new Date(now.getTime() + 40 * 60_000).toISOString());
  const third = applySerp({ ...nba, autoCheck: { ...live.autoCheck, serpTries: 2 } } as Bet, [fixture({ status: 'live', ft: null })], now);
  assert.deepEqual([third.autoCheck.state, third.autoCheck.nextCheckAt], ['manual', null]);
});
