import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateBet, historyLines, type SoccerForm, type TeamGame } from '../src/lib/bets/evaluate';
import { fromEspnGameSummary, fromEspnSchedule } from '../src/lib/results/espn-form';
import type { Bet } from '../src/lib/types';

const g = (gf: number, ga: number, extra: Partial<TeamGame> = {}): TeamGame => ({ date: '2026-12-01T20:00:00Z', opponent: 'X', home: true, gf, ga, ...extra });
const form = (a: TeamGame[], b: TeamGame[]): SoccerForm => ({ team1: { name: 'Flamengo', games: a }, team2: { name: 'Palmeiras', games: b } });
const soccer = (a: TeamGame[], b: TeamGame[]) => ({ kind: 'soccer' as const, form: form(a, b) });

test('muitos gols nos jogos recentes: over 2.5 a 2.10 vale, a 1.05 não', () => {
  const lots = [g(3, 1), g(2, 2), g(4, 1), g(2, 1), g(3, 2), g(1, 2)];
  const data = soccer(lots, lots.map(x => ({ ...x })));
  const good = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Mais de 2.5 gols', odds: 2.1 }, data);
  assert.equal(good.verdict, 'valor');
  assert.ok(good.chance! > 0.6);
  assert.match(good.reasons[0], /A odd 2,10 pede 48%/);
  assert.match(good.reasons[1], /Bateu em 12 de 12/);
  const bad = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Mais de 2.5 gols', odds: 1.05 }, data);
  assert.equal(bad.verdict, 'cara');
  const under = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Menos de 2.5 gols', odds: 1.9 }, data);
  assert.equal(under.verdict, 'cara');
});

test('resultado usa a força dos dois times; lay inverte', () => {
  const strong = [g(3, 0), g(2, 0), g(3, 1), g(2, 0), g(4, 1), g(2, 1)], weak = [g(0, 2), g(1, 3), g(0, 1), g(0, 2), g(1, 2), g(0, 3)];
  const data = soccer(strong, weak);
  const win = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Vitória Flamengo', odds: 2.0 }, data);
  assert.equal(win.verdict, 'valor');
  const lay = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Lay Flamengo', odds: 2.0 }, data);
  assert.equal(lay.verdict, 'cara');
  const ah = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Handicap asiático Palmeiras +0.5', odds: 1.8 }, data);
  assert.equal(ah.verdict, 'cara');
});

test('escanteios precisam das estatísticas; sem elas diz que faltou dado', () => {
  const st = (c: number, ca: number) => ({ for: { corners: c }, against: { corners: ca } });
  const a = [6, 7, 5, 8, 6, 7].map((c, i) => g(1, 1, { stats: st(c, 4 + (i % 2)) }));
  const b = [5, 6, 6, 5, 7, 4].map(c => g(1, 1, { stats: st(c, 5) }));
  const r = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Mais de 9.5 escanteios', odds: 1.85 }, soccer(a, b));
  assert.ok(r.chance! > 0.6, String(r.chance));
  assert.match(r.reasons.join(' '), /Escanteios por jogo: Flamengo/);
  const none = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Mais de 9.5 escanteios', odds: 1.85 }, soccer([g(1, 1)], [g(1, 1)]));
  assert.equal(none.verdict, 'sem_dados');
});

test('aposta de jogador conta só os jogos em que ele jogou', () => {
  const p = (shots: number, played = true) => g(1, 0, { players: [{ name: 'Vinícius Júnior', short: 'Vini Jr', team: 'home', played, stats: { shotsOnTarget: shots } }] });
  const a = [p(2), p(1), p(0, false), p(3), p(1), p(2)];
  const r = evaluateBet({ event: 'Real Madrid x Barcelona', betType: 'Vini Jr mais de 0,5 chutes ao gol', odds: 1.5 }, { kind: 'soccer', form: { team1: { name: 'Real Madrid', games: a }, team2: { name: 'Barcelona', games: [g(1, 1)] } } });
  assert.match(r.reasons[1], /Bateu em 5 de 5 jogos recentes de Vinícius Júnior/);
  assert.equal(r.verdict, 'valor');
});

test('mercado que não sei avaliar e erro da busca viram "sem dados"', () => {
  const r = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Flamengo para se classificar', odds: 1.8 }, soccer([g(1, 0)], [g(1, 0)]));
  assert.equal(r.verdict, 'sem_dados');
  assert.match(r.reasons[0], /Classificação/);
  assert.equal(evaluateBet({ event: 'A x B', betType: 'Vitória A', odds: 2 }, { kind: 'error', error: 'Não achei esse jogo na ESPN.' }).reasons[0], 'Não achei esse jogo na ESPN.');
});

test('poucos jogos aparecem como dado fraco', () => {
  const r = evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Ambas marcam sim', odds: 1.9 }, soccer([g(1, 1), g(2, 1)], [g(1, 1), g(0, 1), g(2, 2), g(1, 1)]));
  assert.ok(r.thin.some(t => /Só 2 jogos recentes do Flamengo/.test(t)));
});

let n = 0;
const bet = (event: string, betType: string, status: Bet['status'], stake = 10, odds = 2): Bet =>
  ({ id: String(++n), type: 'single', sport: 'Futebol', event, betType, status, stake, odds, date: new Date(2026, 10, 1 + n) }) as Bet;

test('histórico com o time e com o tipo de mercado', () => {
  const bets = [
    bet('Flamengo x Santos', 'Vitória Flamengo', 'won'), bet('Bahia x Flamengo', 'Flamengo vence', 'lost'),
    bet('Grêmio x Inter', 'Mais de 9.5 escanteios', 'won'), bet('Grêmio x Inter', 'Mais de 8.5 escanteios', 'lost'), bet('Ceará x Sport', 'Menos de 10.5 escanteios', 'won'),
  ];
  const team = historyLines({ event: 'Flamengo x Palmeiras', betType: 'Vitória Flamengo' }, bets);
  assert.match(team[0], /Você com Flamengo: 1 green em 2 apostas, lucro de R\$\s?0,00/);
  const corners = historyLines({ event: 'Flamengo x Palmeiras', betType: 'Mais de 10.5 escanteios' }, bets);
  assert.match(corners[0], /Você em escanteios: 2 greens em 3 \(67%\)/);
  assert.match(historyLines({ event: 'A x B', betType: 'Ambas marcam' }, bets)[0], /ainda não tem/);
});

test('calendário e summary da ESPN', () => {
  const comp = (id: string, home: boolean, score: unknown, name: string) => ({ id, homeAway: home ? 'home' : 'away', team: { id, displayName: name }, score });
  const ev = (id: string, date: string, a: unknown, b: unknown, done = true) => ({ id, date, competitions: [{ date, status: { type: { completed: done, state: done ? 'post' : 'pre' } },
    competitors: [comp('1', true, a, 'Flamengo'), comp('2', false, b, 'Palmeiras')] }] });
  const body = { events: [ev('100', '2026-11-01T20:00Z', { value: 2, displayValue: '2' }, { value: 1 }), ev('101', '2026-11-20T20:00Z', '0', '3'), ev('102', '2026-12-30T20:00Z', null, null, false)] };
  const games = fromEspnSchedule(body, '2', new Date('2026-12-20T00:00Z'));
  assert.deepEqual(games.map(x => [x.eventId, x.gf, x.ga, x.home, x.opponent]), [['101', 3, 0, false, 'Flamengo'], ['100', 1, 2, false, 'Flamengo']]);
  const summary = {
    header: { competitions: [{ competitors: [{ id: '1', homeAway: 'home', linescores: [{ displayValue: '1' }, { displayValue: '1' }] }, { id: '2', homeAway: 'away', linescores: [{ displayValue: '0' }, { displayValue: '1' }] }] }] },
    boxscore: { teams: [
      { team: { id: '1' }, statistics: [{ name: 'wonCorners', displayValue: '7' }, { name: 'yellowCards', displayValue: '2' }, { name: 'totalShots', displayValue: '15' }] },
      { team: { id: '2' }, statistics: [{ name: 'wonCorners', displayValue: '3' }, { name: 'yellowCards', displayValue: '4' }] },
    ] },
  };
  const d = fromEspnGameSummary(summary, '2');
  assert.deepEqual(d.ht, { gf: 0, ga: 1 });
  assert.equal(d.stats!.for.corners, 3);
  assert.equal(d.stats!.against.corners, 7);
  assert.equal(d.stats!.for.cards, 4);
  assert.equal(d.stats!.against.shots, 15);
});

test('mando de campo pesa a favor de quem joga em casa', () => {
  const same = [g(1, 1), g(2, 1), g(1, 2), g(1, 1), g(0, 0), g(2, 2)];
  const at = (team1Home: boolean) => evaluateBet({ event: 'Flamengo x Palmeiras', betType: 'Vitória Flamengo', odds: 2.5 }, { kind: 'soccer', form: { ...form(same, same.map(x => ({ ...x }))), team1Home } }).chance!;
  assert.ok(at(true) > at(false));
});
