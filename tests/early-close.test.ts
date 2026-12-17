import assert from 'node:assert/strict';
import test from 'node:test';
import { canSettleEarly, earlySettlement, EARLY_CONFIRM } from '../src/lib/results/early';
import { applyFixtures, betTerms, liveClose, planCheck, withLineups, type AutoCheck } from '../src/lib/results/auto-check';
import type { Lineups } from '../src/lib/results/player-market';
import type { Fixture } from '../src/lib/results/fixtures';
import type { Bet, SubBet } from '../src/lib/types';

const ev = 'Braga x Egnatia';
const KICKOFF = '2026-12-17T20:00:00Z';
const at = (min: number) => new Date(Date.parse(KICKOFF) + min * 60_000);
const bet = (betType: string, extra: Partial<Bet> = {}): Bet =>
  ({ id: 'b', type: 'single', sport: 'Futebol', event: ev, betType, stake: 100, odds: 1.5, status: 'pending', date: new Date(KICKOFF), tipKickoff: '2026-12-17T17:00', ...extra } as Bet);
const leg = (betType: string, stake: number, odds: number, extra: Partial<SubBet> = {}): SubBet => ({ id: betType, bookmaker: 'Casa', betType, stake, odds, ...extra });
const live = (home: number, away: number, extra: Partial<Fixture> = {}): Fixture => ({
  id: 'espn:por.1:900', provider: 'espn', kickoff: KICKOFF, competition: 'Liga', home: 'Braga', away: 'Egnatia', homeNames: ['Braga'], awayNames: ['Egnatia'],
  status: 'live', ft: null, ht: null, live: { home, away }, clock: "1ºT 38'", extraTime: false,
  stats: { home: { corners: 5, shots: 6, shotsOnTarget: 3 }, away: { corners: 4, shots: 2, shotsOnTarget: 1 } }, ...extra });

test('only bets whose hit cannot be undone are followed to close early', () => {
  assert.equal(canSettleEarly(bet('Mais de 1,5')), true);
  assert.equal(canSettleEarly(bet('Mais de 8,5 - Total de escanteios')), true);
  assert.equal(canSettleEarly(bet('Mais de 1,5 Total de Chutes - Claudio Braga')), true);
  assert.equal(canSettleEarly(bet('1º tempo - corrida aos 3 escanteios - Braga')), true);
  assert.equal(canSettleEarly(bet('Menos de 2,5 gols')), false);
  assert.equal(canSettleEarly(bet('Handicap asiático Braga -1.5')), false);
  assert.equal(canSettleEarly(bet('Vitória Braga')), false);
  assert.equal(canSettleEarly(bet('1-3 (1 multi-gols)')), false);
  assert.equal(canSettleEarly(bet('Over 0.5 1º tempo')), false);
  assert.equal(canSettleEarly(bet('Braga para se classificar')), false);
  // Surebet de mais/menos: quando o "mais" bate, o "menos" já perdeu.
  assert.equal(canSettleEarly(bet('', { type: 'surebet', subBets: [leg('Mais de 2,5 gols', 100, 2.1), leg('Menos de 2,5 gols', 100, 2.0)] })), true);
  assert.equal(canSettleEarly(bet('', { type: 'surebet', subBets: [leg('Mais de 2,5 gols', 100, 2.1), leg('Vitória Egnatia', 100, 2.0)] })), false);
});

test('closes as green only when the line is already past, in normal time', () => {
  const won = earlySettlement(bet('Mais de 1,5'), live(2, 1), false)!;
  assert.ok(won.result.ok && won.result.status === 'won' && Math.abs(won.result.realizedProfit! - 50) < 0.001);
  assert.equal(earlySettlement(bet('Mais de 1,5'), live(1, 0), false), null);
  // Prorrogação não conta.
  assert.equal(earlySettlement(bet('Mais de 1,5'), live(2, 1, { extraTime: true, clock: "Prorr. 95'" }), false), null);
  // Linha .75: com 2 gols metade ainda pode virar green inteiro; com 3 fecha.
  assert.equal(earlySettlement(bet('Mais de 1,75 gols'), live(1, 1), false), null);
  assert.ok(earlySettlement(bet('Mais de 1,75 gols'), live(2, 1), false));
  // Linha inteira: no 2 é devolução por enquanto.
  assert.equal(earlySettlement(bet('Mais de 2 gols'), live(1, 1), false), null);
  assert.ok(earlySettlement(bet('Mais de 8,5 - Total de escanteios'), live(1, 0), false));
  assert.equal(earlySettlement(bet('Mais de 9,5 - Total de escanteios'), live(1, 0), false), null);
  assert.ok(earlySettlement(bet('Braga mais de 1.5 gols'), live(2, 0), false));
  assert.equal(earlySettlement(bet('Egnatia mais de 1.5 gols'), live(2, 0), false), null);
  // Jogo que não está rolando não fecha por aqui.
  assert.equal(earlySettlement(bet('Mais de 1,5'), live(2, 1, { status: 'scheduled' }), false), null);
});

test('a surebet closes once the over hits, with the under leg lost', () => {
  const sure = bet('', { type: 'surebet', subBets: [leg('Mais de 2,5 gols', 100, 2.1), leg('Menos de 2,5 gols', 100, 2.0)] });
  const r = earlySettlement(sure, live(2, 1), false)!;
  assert.ok(r.result.ok && r.result.status === 'won' && Math.abs(r.result.realizedProfit! - 10) < 0.001);
  assert.deepEqual(r.result.legs.map(l => l.outcome), ['win', 'loss']);
  assert.equal(earlySettlement(sure, live(1, 1), false), null);
});

const line = (name: string, team: 'home' | 'away', played: boolean, stats: Record<string, number>) => ({ name, team, played, stats });
const lineups: Lineups = {
  home: [line('Cláudio Braga', 'home', true, { shots: 2, goals: 0 }), line('Ricardo Horta', 'home', false, { shots: 0 })],
  away: [line('Jasper Goalkeeper', 'away', true, { saves: 2 })],
  teams: { home: ['Braga'], away: ['Egnatia'] },
};

test('player lines close early from the live lineup', () => {
  assert.ok(earlySettlement(bet('Mais de 1,5 Total de Chutes - Claudio Braga'), live(0, 1, { players: lineups }), false));
  assert.equal(earlySettlement(bet('Mais de 2,5 Total de Chutes - Claudio Braga'), live(0, 1, { players: lineups }), false), null);
  assert.equal(earlySettlement(bet('Ricardo Horta para marcar'), live(0, 1, { players: lineups }), false), null);
  assert.equal(earlySettlement(bet('Mais de 1,5 Total de Chutes - Claudio Braga'), live(0, 1), false), null);
});

test('a corner race closes when a team reaches N first', () => {
  const c = (team: 'home' | 'away', period: number, seq: number) => ({ team, period, seq });
  const timeline = { corners: [c('home', 1, 1), c('away', 1, 2), c('home', 1, 3), c('home', 1, 4)], goals: [], cornerTotals: { home: 3, away: 1 } };
  const f = live(0, 1, { stats: { home: { corners: 3 }, away: { corners: 1 } }, players: { home: [], away: [], timeline } as Lineups });
  assert.ok(earlySettlement(bet('1º tempo - corrida aos 3 escanteios - Braga'), f, false));
  // Apostou no outro time: perdeu, e a perda fica para o fim do jogo como antes.
  assert.equal(earlySettlement(bet('1º tempo - corrida aos 3 escanteios - Egnatia'), f, false), null);
  assert.equal(earlySettlement(bet('1º tempo - corrida aos 4 escanteios - Braga'), f, false), null);
});

test('the scheduled check confirms the hit a few minutes later before closing (VAR)', () => {
  const b = bet('Mais de 1,5');
  const first = applyFixtures(b, [live(2, 1)], at(38), 'espn');
  assert.equal(first.status, undefined);
  assert.equal(first.autoCheck.state, 'scheduled');
  assert.equal(first.autoCheck.hitAt, at(38).toISOString());
  assert.equal(first.autoCheck.nextCheckAt, new Date(at(38).getTime() + EARLY_CONFIRM).toISOString());
  const saved = { ...b, autoCheck: first.autoCheck } as Bet;
  // Gol anulado: volta a esperar.
  const var_ = applyFixtures(saved, [live(1, 0)], at(41), 'espn');
  assert.equal(var_.status, undefined);
  assert.equal(var_.autoCheck.hitAt, null);
  // Continua batida: fecha green com o placar da hora.
  const done = applyFixtures(saved, [live(2, 1, { clock: "1ºT 41'" })], at(41), 'espn');
  assert.equal(done.status, 'won');
  assert.equal(done.realizedProfit, 50);
  assert.equal(done.autoCheck.state, 'settled');
  assert.match(done.autoCheck.score!, /^2 x 1 \(fechada ao vivo, 1ºT 41'\)$/);
  // "Menos de" segue esperando o fim, como antes.
  const under = applyFixtures(bet('Menos de 2,5 gols'), [live(2, 1)], at(38), 'espn');
  assert.equal(under.autoCheck.state, 'scheduled');
  assert.equal(under.autoCheck.nextCheckAt, at(100).toISOString());
});

test('while the game is on, an early-closing bet is looked at every few minutes, not only at the end', () => {
  const sources = { espn: true, daily: false, serp: false };
  const check = (b: Bet, nextCheckAt: string): AutoCheck => ({ state: 'scheduled', terms: betTerms(b), provider: 'espn', fixtureId: 'espn:por.1:900',
    kickoff: KICKOFF, swapped: false, nextCheckAt });
  const over = bet('Mais de 1,5');
  // Marcada no esquema antigo para o fim do jogo: olha já.
  assert.equal(planCheck({ ...over, autoCheck: check(over, at(100).toISOString()) }, at(30), sources).action, 'result');
  // Marcada para daqui a 5 min: espera.
  assert.deepEqual(planCheck({ ...over, autoCheck: check(over, at(35).toISOString()) }, at(30), sources), { action: 'wait', at: at(35) });
  // Antes do jogo não olha.
  assert.equal(planCheck({ ...over, autoCheck: check(over, at(5).toISOString()) }, at(-30), sources).action, 'wait');
  const under = bet('Menos de 2,5 gols');
  assert.deepEqual(planCheck({ ...under, autoCheck: check(under, at(100).toISOString()) }, at(30), sources), { action: 'wait', at: at(100) });
  // Jogo achado antes de começar: a primeira olhada fica para 5 min depois do apito.
  const found = applyFixtures(over, [live(0, 0, { status: 'scheduled', live: null })], at(-60), 'espn');
  assert.equal(found.autoCheck.nextCheckAt, at(5).toISOString());
});

test('the open app closes a hit after it stays hit for a few minutes', () => {
  const b = bet('Mais de 1,5');
  assert.equal(liveClose(b, live(2, 1), false, at(40), at(38).getTime()), null);
  const u = liveClose(b, live(2, 1), false, at(41), at(38).getTime())!;
  assert.equal(u.status, 'won');
  assert.equal(u.autoCheck.state, 'settled');
  assert.equal(u.autoCheck.fixtureId, 'espn:por.1:900');
  assert.equal(u.autoCheck.terms, betTerms(b));
  assert.equal(liveClose(b, live(1, 0), false, at(41), at(38).getTime()), null);
  assert.equal(liveClose({ ...b, status: 'won' }, live(2, 1), false, at(41), at(38).getTime()), null);
});

test('a live player bet that can close early fetches the live lineup', async () => {
  const calls: boolean[] = [];
  const get = async (_l: string, _e: string, final: boolean) => { calls.push(final); return lineups; };
  const out = await withLineups(bet('Mais de 1,5 Total de Chutes - Claudio Braga'), [live(0, 1)], 'espn', get);
  assert.deepEqual(calls, [false]);
  assert.equal(out![0].players, lineups);
  await withLineups(bet('Claudio Braga menos de 1,5 finalizações'), [live(0, 1)], 'espn', get);
  assert.deepEqual(calls, [false]);
});
