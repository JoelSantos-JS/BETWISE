import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarket } from '../src/lib/results/market';
import { settleFromScore } from '../src/lib/results/settle';
import { fromEspnEvent, betScore } from '../src/lib/results/fixtures';
import { applyFixtures, planCheck, autoCheckText } from '../src/lib/results/auto-check';
import type { Bet } from '../src/lib/types';

const q = (text: string, event = 'Flamengo vs Palmeiras') => parseMarket(text, event)?.market ?? null;

test('lê o mercado de classificação', () => {
  assert.deepEqual(q('Flamengo para se classificar'), { kind: 'qualify', pick: 'team1', period: 'ft' });
  assert.deepEqual(q('Classificação: Palmeiras'), { kind: 'qualify', pick: 'team2', period: 'ft' });
  assert.deepEqual(q('Para avançar - Palmeiras'), { kind: 'qualify', pick: 'team2', period: 'ft' });
  assert.deepEqual(q('To qualify Liverpool', 'Liverpool vs Bournemouth'), { kind: 'qualify', pick: 'team1', period: 'ft' });
  assert.deepEqual(q('Classifica Sevilla', 'FC Cartagena vs Sevilla'), { kind: 'qualify', pick: 'team2', period: 'ft' });
  assert.equal(q('Flamengo campeão'), null);
  assert.equal(q('Classificação no grupo: Flamengo'), null);
});

type Side = { id: string; name: string; ha: 'home' | 'away'; g: number; w?: boolean; adv?: boolean | null; agg?: number; so?: number };
const ev = (id: string, date: string, status: string, a: Side, b: Side, extra: object = {}) => ({ id, date, competitions: [{
  status: { period: /AET|PEN/.test(status) ? 4 : 2, type: { name: status, state: 'post', completed: true } }, details: [],
  competitors: [a, b].map(x => ({ homeAway: x.ha, score: String(x.g), winner: x.w, advance: x.adv ?? undefined, aggregateScore: x.agg, shootoutScore: x.so,
    team: { id: x.id, displayName: x.name } })), ...extra }] });
const ko = (e: any, league = 'esp.copa_del_rey') => fromEspnEvent(e, 'football', league)!.knockout ?? null;

test('quem passou de fase, pelo jeito que a ESPN marca', () => {
  // Jogo único decidido nos pênaltis (Copa do Rei): Antequera 1 x 1 Villarreal, 4 x 2 nos pênaltis.
  assert.deepEqual(ko(ev('1', '2026-12-15T20:00Z', 'STATUS_FINAL_PEN', { id: '1', name: 'Antequera CF', ha: 'home', g: 1, w: true, so: 4 }, { id: '2', name: 'Villarreal', ha: 'away', g: 1, w: false, so: 2 })), { leg: null, advanced: 'home' });
  // Prorrogação: o placar da ESPN já tem ela.
  assert.deepEqual(ko(ev('2', '2026-12-01T20:00Z', 'STATUS_FINAL_AET', { id: '1', name: 'Ponferradina', ha: 'home', g: 1, w: false, adv: false }, { id: '2', name: 'FC Andorra', ha: 'away', g: 2, w: true, adv: true })), { leg: null, advanced: 'away' });
  // Volta da Liga MX: empate no agregado, pênaltis 5 x 4 para o visitante.
  const final = ev('3', '2026-12-14T23:00Z', 'STATUS_FINAL_PEN', { id: '219', name: 'Guadalajara', ha: 'home', g: 2, w: false, agg: 3, so: 4 }, { id: '218', name: 'Cruz Azul', ha: 'away', g: 1, w: true, agg: 3, so: 5 },
    { leg: { value: 2 }, series: { totalCompetitions: 2, completed: true, competitors: [{ id: '219', winner: false, aggregateScore: 3 }, { id: '218', winner: true, aggregateScore: 3 }] } });
  assert.deepEqual(ko(final, 'mex.1'), { leg: 2, advanced: 'away' });
  // Volta sem "winner" no confronto (a ESPN às vezes não marca): vale o agregado.
  const agg = ev('4', '2026-11-29T23:00Z', 'STATUS_FULL_TIME', { id: '216', name: 'Atlas', ha: 'home', g: 2, w: false, agg: 2 }, { id: '223', name: 'Toluca', ha: 'away', g: 2, w: false, agg: 4 },
    { leg: { value: 2 }, series: { totalCompetitions: 2, completed: true, competitors: [{ id: '216', winner: false }, { id: '223', winner: false }] } });
  assert.deepEqual(ko(agg, 'mex.1'), { leg: 2, advanced: 'away' });
  // Agregado empatado sem pênaltis (gol fora): a ESPN não diz, fica sem resposta.
  const away = ev('5', '2026-12-07T23:00Z', 'STATUS_FULL_TIME', { id: '219', name: 'Guadalajara', ha: 'home', g: 1, agg: 1 }, { id: '220', name: 'Monterrey', ha: 'away', g: 1, agg: 1 },
    { leg: { value: 2 }, series: { totalCompetitions: 2, completed: true, competitors: [{ id: '219', winner: false }, { id: '220', winner: false }] } });
  assert.deepEqual(ko(away, 'mex.1'), { leg: 2, advanced: null });
  // Ida: ainda não tem classificado.
  const ida = ev('6', '2026-12-11T23:00Z', 'STATUS_FULL_TIME', { id: '218', name: 'Cruz Azul', ha: 'home', g: 2, w: true }, { id: '219', name: 'Guadalajara', ha: 'away', g: 1, w: false },
    { leg: { value: 1 }, series: { totalCompetitions: 2, completed: false, competitors: [] } });
  assert.deepEqual(ko(ida, 'mex.1'), { leg: 1, advanced: null });
  // Empate no tempo normal sem prorrogação: não é mata-mata de jogo único.
  assert.equal(ko(ev('7', '2026-12-15T20:00Z', 'STATUS_FULL_TIME', { id: '1', name: 'A', ha: 'home', g: 1 }, { id: '2', name: 'B', ha: 'away', g: 1 }), 'eng.1'), null);
});

const bet = (event: string, betType: string, tipKickoff: string): Bet => ({ id: 'q', userId: 'u', type: 'single', sport: 'Futebol', event, betType, stake: 100, odds: 2,
  status: 'pending', date: new Date(tipKickoff + ':00-03:00'), tipKickoff } as Bet);

test('classificação fecha com pênaltis e com o agregado', () => {
  const pen = fromEspnEvent(ev('1', '2026-12-15T20:00Z', 'STATUS_FINAL_PEN', { id: '1', name: 'FC Cartagena', ha: 'home', g: 1, w: false, so: 0 }, { id: '2', name: 'Sevilla', ha: 'away', g: 1, w: true, so: 2 }), 'football', 'esp.copa_del_rey')!;
  const b = bet('Sevilla x FC Cartagena', 'Sevilla para se classificar', '2026-12-15T17:00');
  // Sem os minutos dos gols não há placar dos 90: só a classificação fecha.
  assert.equal(betScore(pen, true), null);
  const s = betScore(pen, true, true)!;
  assert.equal((settleFromScore(b, s) as any).status, 'won');
  assert.equal((settleFromScore({ ...b, betType: 'Classificação FC Cartagena' }, s) as any).status, 'lost');
});

test('classificação apostada na ida espera a volta e fecha pelo agregado', () => {
  const b = bet('Cruz Azul x Guadalajara', 'Guadalajara para se classificar', '2026-12-11T20:00');
  const ida = fromEspnEvent(ev('6', '2026-12-11T23:00Z', 'STATUS_FULL_TIME', { id: '218', name: 'Cruz Azul', ha: 'home', g: 2, w: true }, { id: '219', name: 'Guadalajara', ha: 'away', g: 1, w: false },
    { leg: { value: 1 }, series: { totalCompetitions: 2, completed: false, competitors: [] } }), 'football', 'mex.1')!;
  const first = applyFixtures(b, [ida], new Date('2026-12-12T02:00:00Z'), 'espn');
  assert.equal(first.autoCheck.state, 'scheduled');
  assert.equal(first.autoCheck.firstLeg, 'espn:mex.1:6');
  assert.equal(first.autoCheck.fixtureId, null);
  assert.equal(first.status, undefined);
  const waiting = { ...b, autoCheck: first.autoCheck } as Bet;
  assert.match(autoCheckText(waiting)!, /jogo de volta/);
  // Antes da hora marcada, espera; depois procura a volta nos próximos dias só na liga da ida.
  assert.equal(planCheck(waiting, new Date('2026-12-12T03:00:00Z'), { espn: true, daily: false, serp: false }).action, 'wait');
  const plan = planCheck(waiting, new Date('2026-12-14T12:00:00Z'), { espn: true, daily: false, serp: false });
  assert.equal(plan.action, 'lookup');
  assert.equal((plan as any).league, 'mex.1');
  // Não achou ainda: tenta de novo depois, sem perder a ida.
  const miss = applyFixtures(waiting, [ida], new Date('2026-12-14T12:00:00Z'), 'espn');
  assert.equal(miss.autoCheck.firstLeg, 'espn:mex.1:6');
  assert.equal(miss.autoCheck.state, 'scheduled');
  // Volta: Guadalajara 2 x 1 em casa, 3 x 3 no agregado, Cruz Azul nos pênaltis.
  const volta = fromEspnEvent(ev('3', '2026-12-14T23:00Z', 'STATUS_FINAL_PEN', { id: '219', name: 'Guadalajara', ha: 'home', g: 2, w: false, agg: 3, so: 4 }, { id: '218', name: 'Cruz Azul', ha: 'away', g: 1, w: true, agg: 3, so: 5 },
    { leg: { value: 2 }, series: { totalCompetitions: 2, completed: true, competitors: [{ id: '219', winner: false }, { id: '218', winner: true }] } }), 'football', 'mex.1')!;
  const done = applyFixtures(waiting, [ida, volta], new Date('2026-12-15T03:00:00Z'), 'espn');
  assert.equal(done.status, 'lost');
  assert.equal(done.autoCheck.state, 'settled');
  assert.equal(done.autoCheck.fixtureId, 'espn:mex.1:3');
});

test('vitória no tempo normal só conta como classificação em copa de jogo único', () => {
  // A ESPN marca "advance" no vencedor até em jogo de liga: quem decide é a fase do jogo.
  const win = (league: string, slug?: string) => fromEspnEvent({ ...ev('7', '2026-12-16T20:00Z', 'STATUS_FULL_TIME', { id: '1', name: 'Torino', ha: 'home', g: 2, w: true, adv: true }, { id: '2', name: 'Lazio', ha: 'away', g: 1, w: false, adv: false }),
    ...(slug ? { season: { slug } } : {}) }, 'football', league)!.knockout ?? null;
  assert.deepEqual(win('ita.coppa_italia'), { leg: null, advanced: 'home' });
  assert.deepEqual(win('all', 'round-of-16'), { leg: null, advanced: 'home' });
  assert.deepEqual(win('fifa.intercontinental_cup', 'final'), { leg: null, advanced: 'home' });
  assert.equal(win('ita.1', '2026-27-italian-serie-a'), null);
  assert.equal(win('all', '2026-27-english-premier-league'), null);
  assert.equal(win('uefa.champions', 'league-phase'), null);
  assert.equal(win('all'), null);
  assert.deepEqual(win('all', 'apertura---finals'), { leg: null, advanced: 'home' });
  assert.deepEqual(win('all', 'playoff-phase---second-round'), { leg: null, advanced: 'home' });
  assert.equal(win('all', 'final-stage'), null);
  assert.equal(win('all', '2026-womens-international-friendly'), null);
  // Copa do Brasil: a ESPN não marca ida e volta, então só fecha com prorrogação ou pênaltis.
  assert.equal(win('bra.copa_do_brazil', 'final'), null);
  // Sem a marca, a aposta espera a ESPN marcar, e depois de 2 dias fica para o usuário.
  const f = fromEspnEvent(ev('8', '2026-12-16T20:00Z', 'STATUS_FULL_TIME', { id: '1', name: 'Mamelodi Sundowns', ha: 'home', g: 1, w: true }, { id: '2', name: 'Cruz Azul', ha: 'away', g: 0, w: false }), 'football', 'all')!;
  const b = bet('Mamelodi Sundowns x Cruz Azul', 'Mamelodi Sundowns para se classificar', '2026-12-16T17:00');
  const wait = applyFixtures(b, [f], new Date('2026-12-16T23:00:00Z'), 'espn');
  assert.equal(wait.autoCheck.state, 'scheduled');
  assert.equal(wait.status, undefined);
  const late = applyFixtures({ ...b, autoCheck: wait.autoCheck } as Bet, [f], new Date('2026-12-19T23:00:00Z'), 'espn');
  assert.equal(late.autoCheck.state, 'manual');
});

test('futebol: linha alta sem a palavra gol não fecha como total de gols', () => {
  const s = { ft: [1, 1] as [number, number], ht: [0, 1] as [number, number] };
  const b = (betType: string) => ({ id: 'x', userId: 'u', type: 'single', sport: 'Futebol', event: 'Bologna x Palermo', betType, stake: 10, odds: 2, status: 'pending', date: new Date() }) as Bet;
  assert.equal(settleFromScore(b('Mais de 13.5'), s).ok, false);
  assert.equal(settleFromScore(b('Bologna mais de 5.5'), s).ok, false);
  assert.equal((settleFromScore(b('Menos de 3.5 gols'), s) as any).status, 'won');
  assert.equal((settleFromScore(b('Mais de 1.5'), s) as any).status, 'won');
  assert.equal(parseMarket('Mais de 13.5 tentativas', 'Bologna x Palermo'), null);
});

test('futebol: chutes do jogo com linha de jogador vão para conferência', () => {
  const s = { ft: [2, 0] as [number, number], ht: [1, 0] as [number, number], stats: { team1: { shots: 14, shotsOnTarget: 6 }, team2: { shots: 9, shotsOnTarget: 2 } } } as any;
  const b = (betType: string) => ({ id: 'x', userId: 'u', type: 'single', sport: 'Futebol', event: 'Bayern Munich x RB Leipzig', betType, stake: 10, odds: 2, status: 'pending', date: new Date() }) as Bet;
  assert.equal(settleFromScore(b('Finalizações - Mais de 2.5'), s).ok, false);
  assert.equal(settleFromScore(b('Chutes ao gol - Mais de 2,5'), s).ok, false);
  assert.equal((settleFromScore(b('Total de chutes - Mais de 21.5'), s) as any).status, 'won');
  assert.equal((settleFromScore(b('Chutes ao gol - Mais de 7.5'), s) as any).status, 'won');
});
