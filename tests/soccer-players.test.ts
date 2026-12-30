import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarket } from '../src/lib/results/market';
import { settleFromScore } from '../src/lib/results/settle';
import { fromEspnRosters, settlePlayer, type Lineups, type PlayerMarket } from '../src/lib/results/player-market';
import { liveProgress } from '../src/lib/results/live-progress';
import { boardPlan } from '../src/lib/results/board';
import { withLineups, needsPlayers } from '../src/lib/results/auto-check';
import { propCandidate } from '../src/lib/props/parse';
import type { Fixture } from '../src/lib/results/fixtures';
import type { Bet } from '../src/lib/types';

const ev = 'Real Madrid x Barcelona';
const m = (t: string, event = ev) => parseMarket(t, event)?.market ?? null;
const p = (t: string, event = ev) => { const x = m(t, event); return x?.kind === 'player' ? x : null; };

test('reads football player markets in the usual bookmaker formats', () => {
  assert.deepEqual(p('Vini Jr (RMA) mais 0,5 Chutes ao gol'),
    { kind: 'player', player: 'vini jr', initial: null, teamHint: 'RMA', stat: 'shotsOnTarget', dir: 'over', line: 0.5, period: 'ft' });
  assert.equal(p('Mbappé para marcar')?.stat, 'goals');
  assert.equal(p('Mbappé para marcar')?.line, 0.5);
  assert.equal(p('Marcar a qualquer momento - Lewandowski')?.player, 'lewandowski');
  assert.equal(p('Raphinha receber cartão')?.stat, 'cards');
  assert.deepEqual([p('Pedri mais de 1,5 finalizações')?.stat, p('Pedri mais de 1,5 finalizações')?.line], ['shots', 1.5]);
  assert.deepEqual([p('Lewandowski 2+ chutes no gol')?.stat, p('Lewandowski 2+ chutes no gol')?.line], ['shotsOnTarget', 1.5]);
  assert.equal(p('Bellingham dar assistência')?.stat, 'assists');
  assert.equal(p('Valverde menos de 1,5 faltas cometidas')?.dir, 'under');
  assert.equal(p('Courtois mais de 2,5 defesas')?.stat, 'saves');
  assert.equal(p('Gabigol marca a qualquer momento', 'Flamengo x Palmeiras')?.player, 'gabigol');
  // Mercados de time continuam como antes.
  assert.equal(m('Over 2.5 gols')?.kind, 'total');
  assert.equal(m('Real Madrid mais de 1.5 gols')?.kind, 'total');
  assert.equal(m('Barcelona mais de 6.5 chutes')?.kind, 'stat');
  assert.equal(m('Ambas marcam')?.kind, 'btts');
  assert.equal(m('Vitória Real Madrid')?.kind, '1x2');
  assert.equal(m('Mais de 2,5 gols - Jogo ao vivo')?.kind, 'total');
  // Precisa da ordem dos gols: fica para conferir à mão.
  assert.equal(m('Primeiro a marcar: Mbappé')?.kind, 'scorerOrder');
  assert.equal(m('Mbappé marcar no 1º tempo'), null);
});

const line = (name: string, team: 'home' | 'away', played: boolean, stats: Record<string, number>) => ({ name, team, played, stats });
const lineups: Lineups = {
  home: [line('Vinícius Júnior', 'home', true, { goals: 1, shots: 4, shotsOnTarget: 2, assists: 0, yellow: 1, red: 0, fouls: 2 }),
    line('Kylian Mbappé', 'home', true, { goals: 0, shots: 3, shotsOnTarget: 0, assists: 1, yellow: 0, red: 0 }),
    line('Endrick', 'home', false, { goals: 0, shots: 0 })],
  away: [line('Robert Lewandowski', 'away', true, { goals: 2, shots: 5, shotsOnTarget: 3, assists: 0, yellow: 0, red: 0 })],
  teams: { home: ['Real Madrid', 'RMA'], away: ['Barcelona', 'BAR'] },
};

test('settles player markets from the lineup, and refunds a player who did not play', () => {
  const r = (t: string, extra = false) => settlePlayer(p(t)!, lineups, extra);
  assert.deepEqual(r('Vini Jr (RMA) mais 0,5 Chutes ao gol'), { ok: true, value: 2, outcome: 'win' });
  assert.equal((r('Mbappé para marcar') as any).outcome, 'loss');
  assert.equal((r('Lewandowski mais de 2,5 finalizações') as any).outcome, 'win');
  assert.equal((r('Vinicius receber cartão') as any).outcome, 'win');
  assert.equal((r('Endrick para marcar') as any).outcome, 'push');
  assert.equal(r('Rodrygo para marcar').ok, false);
  assert.equal(r('Vini Jr para marcar', true).ok, false);
  assert.equal(settlePlayer(p('Vini Jr para marcar')!, null, false).ok, false);

  const bet = { id: 'b', type: 'single', sport: 'Futebol', event: ev, betType: 'Vini Jr (RMA) mais 0,5 Chutes ao gol', stake: 100, odds: 1.8,
    date: new Date(), status: 'pending' } as unknown as Bet;
  const won = settleFromScore(bet, { ft: [2, 2], ht: null, players: lineups });
  assert.ok(won.ok && won.status === 'won' && Math.abs(won.realizedProfit! - 80) < 0.001);
  const dnp = settleFromScore({ ...bet, betType: 'Endrick para marcar' }, { ft: [2, 2], ht: null, players: lineups });
  assert.ok(dnp.ok && dnp.status === 'void');
  const none = settleFromScore(bet, { ft: [2, 2], ht: null });
  assert.ok(!none.ok && /jogadores/.test(none.reason));
});

test('reads the ESPN summary rosters', () => {
  const body = { rosters: [
    { homeAway: 'home', team: { displayName: 'Real Madrid', abbreviation: 'RMA' }, roster: [
      { starter: true, subbedIn: false, athlete: { displayName: 'Vinícius Júnior', shortName: 'Vinícius Jr.' },
        stats: [{ name: 'totalGoals', value: 1 }, { name: 'shotsOnTarget', value: 2 }, { name: 'totalShots', value: 4 }, { name: 'yellowCards', value: 0 }, { name: 'redCards', value: 0 }, { name: 'goalAssists', value: 0 }] },
      { starter: false, subbedIn: false, athlete: { displayName: 'Endrick' }, stats: [{ name: 'appearances', value: 0 }] },
      { starter: false, subbedIn: true, athlete: { displayName: 'Arda Güler' }, stats: [{ name: 'totalGoals', value: 0 }] },
    ] },
    { homeAway: 'away', team: { displayName: 'Barcelona', abbreviation: 'BAR' }, roster: [] },
  ] };
  const l = fromEspnRosters(body)!;
  assert.equal(l.home.length, 3);
  assert.deepEqual(l.home.map(x => x.played), [true, false, true]);
  assert.equal(l.home[0].stats.shotsOnTarget, 2);
  assert.deepEqual(l.teams?.home, ['Real Madrid', 'RMA']);
  assert.equal(fromEspnRosters({ leaders: [] }), null);
});

const fixture = (extra: Partial<Fixture> = {}): Fixture => ({ id: 'espn:esp.1:401', provider: 'espn', kickoff: '2026-12-14T20:00:00Z', competition: 'LaLiga',
  home: 'Real Madrid', away: 'Barcelona', homeNames: ['Real Madrid'], awayNames: ['Barcelona'], status: 'live', ft: null, ht: null, live: { home: 1, away: 0 }, ...extra });

test('shows live progress of a player bet', () => {
  const bet = { id: 'b', type: 'single', sport: 'Futebol', event: ev, betType: 'Lewandowski mais de 3,5 finalizações', status: 'pending', date: new Date() } as unknown as Bet;
  const pr = liveProgress(bet, fixture({ players: lineups }), false)!;
  assert.equal(pr.hint, 'bateu');
  assert.match(pr.text, /5 de 4 finalizações/);
  assert.equal(liveProgress({ ...bet, betType: 'Endrick para marcar' } as Bet, fixture({ players: lineups }), false)!.hint, 'no banco');
});

test('fetches the lineup only for a finished ESPN game with a player bet', async () => {
  const bet = { id: 'b', type: 'single', sport: 'Futebol', event: ev, betType: 'Mbappé para marcar', status: 'pending', date: new Date('2026-12-14T15:00:00Z') } as unknown as Bet;
  assert.equal(needsPlayers(bet), true);
  assert.equal(needsPlayers({ ...bet, betType: 'Over 2.5 gols' } as Bet), false);
  let calls = 0;
  const get = async (league: string, event: string) => { calls++; assert.deepEqual([league, event], ['esp.1', '401']); return lineups; };
  // Jogo rolando: só busca para aposta que pode fechar antes ("mais de"); "menos de" espera o fim.
  const live = await withLineups({ ...bet, betType: 'Mbappé menos de 1,5 finalizações' } as Bet, [fixture()], 'espn', get);
  assert.equal(calls, 0);
  assert.equal(live![0].players, undefined);
  const done = await withLineups(bet, [fixture({ status: 'finished', ft: { home: 2, away: 2 } })], 'espn', get);
  assert.equal(calls, 1);
  assert.equal(done![0].players, lineups);
  assert.equal(await withLineups(bet, [fixture({ status: 'finished', ft: { home: 2, away: 2 } })], 'espn', async () => { throw new Error('x'); }), null);
});

test('reads a scorer bet with the player inside parentheses', () => {
  assert.deepEqual(m('Marcador - A Qualquer Momento (Regulamentar) Vinícius Júnior'), { kind: 'player', player: 'vinicius junior', initial: null, teamHint: null, stat: 'goals', dir: 'over', line: 0.5, period: 'ft' });
  assert.deepEqual(m('Marcador - A Qualquer Momento (Mbappé)'), { kind: 'player', player: 'mbappe', initial: null, teamHint: null, stat: 'goals', dir: 'over', line: 0.5, period: 'ft' });
});

test('board shows football bets and says why others stay out', () => {
  const now = Date.parse('2026-12-14T19:00:00Z');
  const b = (id: string, extra: Partial<Bet>) => ({ id, type: 'single', sport: 'Futebol', event: ev, betType: 'Over 2.5 gols', status: 'pending',
    date: new Date('2026-12-14T15:00:00Z'), ...extra }) as unknown as Bet;
  const plan = boardPlan([
    b('a', { tipKickoff: '2026-12-14T17:00' }),
    b('b', {}),
    b('c', { betType: 'Hat-trick: Mbappé' }),
    b('d', { betType: 'Escanteios asiáticos estranhos' }),
    b('e', { event: 'Real Madrid' }),
    b('f', { tipKickoff: '2026-12-20T17:00' }),
    b('g', { sport: 'Basquete', event: 'Lakers x Celtics', betType: 'LeBron James (LAL) mais 25,5 pontos' }),
  ], now);
  assert.deepEqual(plan.rows.map(r => r.bet.id), ['a', 'b']);
  assert.deepEqual(plan.skipped.map(s => s.bet.id), ['c', 'd', 'e']);
  assert.match(plan.skipped[0].reason, /ordem dos gols/);
  assert.match(plan.skipped[2].reason, /Time A x Time B/);
});

test('football player bets stay out of the NBA props panel', () => {
  const base = { type: 'single', status: 'pending', sport: 'Futebol', event: ev, date: new Date('2026-12-14T15:00:00Z') };
  assert.equal(propCandidate({ ...base, betType: 'Vini Jr (RMA) mais 0,5 Chutes ao gol' }), null);
  assert.ok(propCandidate({ ...base, sport: 'Basquete', event: 'Hornets x Nets', betType: 'Grayson Allen (CHA) mais 11,5 Pts-Reb' }));
});
