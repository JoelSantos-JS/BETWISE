import assert from 'node:assert/strict';
import test from 'node:test';
import { fromGamelog, fromSearch, fromSummary, nextGame, rosterStatus, gamelogSeason } from '../src/lib/props/espn-nba';
import { projectProp, propProgress, settleProp, gameElapsed, propText, lineDecided, atBreak, type GameLine, type PlayerProp, type BoxScore } from '../src/lib/props/model';
import { clockText, nbaClock, secondsLeft } from '../src/lib/results/game-clock';
import { propBetUpdate } from '../src/lib/props/settle-bet';
import { betNotice, propNotice, settledCard } from '../src/lib/props/notice';
import { visibleProps } from '../src/lib/props/visible';
import { markPush, planCheck, betTerms } from '../src/lib/results/auto-check';
import type { Bet } from '../src/lib/types';

const names = ['minutes', 'fieldGoalsMade-fieldGoalsAttempted', 'fieldGoalPct', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'threePointPct', 'freeThrowsMade-freeThrowsAttempted', 'freeThrowPct', 'totalRebounds', 'assists', 'blocks', 'steals', 'fouls', 'turnovers', 'points'];
const gamelog = {
  filters: [{ name: 'season', value: '2027' }],
  names,
  events: {
    '401909844': { id: '401909844', atVs: 'vs', gameDate: '2026-10-23T23:00:00.000+00:00', opponent: { abbreviation: 'DAL', displayName: 'Dallas Mavericks' } },
    '401909839': { id: '401909839', atVs: '@', gameDate: '2026-10-22T00:00:00.000+00:00', opponent: { abbreviation: 'NO', displayName: 'New Orleans Pelicans' } },
    '401914126': { id: '401914126', atVs: 'vs', gameDate: '2026-10-16T23:00:00.000+00:00', opponent: { abbreviation: 'MIL', displayName: 'Milwaukee Bucks' } },
  },
  seasonTypes: [
    { displayName: '2026-27 Regular Season', categories: [{ displayName: 'october', type: 'event', events: [
      { eventId: '401909844', stats: ['32', '8-17', '47.1', '0-4', '0.0', '2-2', '100.0', '6', '7', '2', '1', '0', '3', '18'] },
      { eventId: '401909839', stats: ['34', '8-15', '53.3', '2-6', '33.3', '5-5', '100.0', '2', '12', '0', '1', '0', '3', '23'] },
    ], totals: [] }] },
    { displayName: '2026-27 Preseason', categories: [{ displayName: 'Preseason', type: 'event', events: [
      { eventId: '401914126', stats: ['20', '7-14', '50.0', '3-6', '50.0', '0-1', '0.0', '3', '6', '0', '1', '1', '1', '17'] },
    ] }] },
  ],
};

test('reads the ESPN gamelog, search, roster status and next game', () => {
  const games = fromGamelog(gamelog);
  assert.equal(games.length, 2, 'pré-temporada fica de fora');
  assert.deepEqual(games[0], { eventId: '401909844', date: '2026-10-23T23:00:00.000+00:00', home: true, opponent: 'DAL', opponentName: 'Dallas Mavericks',
    min: 32, pts: 18, reb: 6, ast: 7, stl: 1, blk: 2, to: 3, threes: 0, season: 'current' });
  assert.equal(games[1].home, false);
  assert.equal(games[1].threes, 2);
  assert.equal(gamelogSeason(gamelog), 2027);

  const players = fromSearch({ items: [
    { id: '4396993', displayName: 'Tyrese Haliburton', type: 'player', league: 'nba', jersey: '0', position: { abbreviation: 'G' }, headshot: { href: 'h.png' },
      teamRelationships: [{ type: 'team', core: { id: '11', abbreviation: 'IND', displayName: 'Indiana Pacers' } }] },
    { id: '1', displayName: 'Demarcus Haliburton', type: 'player', league: 'college-football' },
  ] });
  assert.deepEqual(players, [{ id: '4396993', name: 'Tyrese Haliburton', jersey: '0', position: 'G', headshot: 'h.png', teamId: '11', teamAbbr: 'IND', teamName: 'Indiana Pacers' }]);

  assert.deepEqual(rosterStatus({ athletes: [{ id: '4396993', injuries: [{ status: 'Day-To-Day', date: '2026-12-11T20:12Z' }] }, { id: '2', injuries: [] }] }, '4396993'), { status: 'Day-To-Day', date: '2026-12-11T20:12Z' });
  assert.equal(rosterStatus({ athletes: [{ id: '2', injuries: [] }] }, '2'), null);

  const next = nextGame({ team: { nextEvent: [{ id: '401909328', date: '2026-11-28T00:30Z', competitions: [{ status: { type: { state: 'pre' } }, competitors: [
    { id: '11', homeAway: 'home', team: { id: '11', displayName: 'Indiana Pacers', abbreviation: 'IND' } },
    { id: '20', homeAway: 'away', team: { id: '20', displayName: 'Philadelphia 76ers', abbreviation: 'PHI' } },
  ] }] }] } }, '11');
  assert.deepEqual(next, { eventId: '401909328', date: '2026-11-28T00:30Z', home: true, opponentName: 'Philadelphia 76ers', opponentAbbr: 'PHI', state: 'pre' });
});

const summary = (state: 'pre' | 'in' | 'post', ast: string, extra: Record<string, unknown> = {}) => ({
  header: { competitions: [{ status: { period: state === 'in' ? 3 : 4, displayClock: state === 'in' ? '6:00' : '0.0', type: { state, completed: state === 'post', name: state === 'post' ? 'STATUS_FINAL' : 'STATUS_IN_PROGRESS', shortDetail: state === 'in' ? '6:00 - 3rd' : 'Final' } },
    competitors: [{ homeAway: 'home', score: '101', team: { abbreviation: 'IND' } }, { homeAway: 'away', score: '99', team: { abbreviation: 'DET' } }] }] },
  boxscore: { players: [{ team: { id: '11' }, statistics: [{
    keys: ['minutes', 'points', 'fieldGoalsMade-fieldGoalsAttempted', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'freeThrowsMade-freeThrowsAttempted', 'rebounds', 'assists', 'turnovers', 'steals', 'blocks', 'offensiveRebounds', 'defensiveRebounds', 'fouls', 'plusMinus'],
    athletes: [
      { athlete: { id: '4396993' }, didNotPlay: false, stats: ['30', '20', '7-14', '3-7', '3-3', '4', ast, '2', '1', '0', '1', '3', '2', '+5'] },
      { athlete: { id: '99' }, didNotPlay: true, stats: [] },
    ], ...extra }] }] },
});

const prop: PlayerProp = { league: 'nba', athleteId: '4396993', athleteName: 'Tyrese Haliburton', teamId: '11', teamAbbr: 'IND', teamName: 'Indiana Pacers',
  opponentName: 'Detroit Pistons', opponentAbbr: 'DET', home: true, eventId: '401', gameDate: '2026-12-13T22:00:00Z', market: 'assists', dir: 'over', line: 2.5, odds: 1.5 };

test('reads the box score, shows live progress and settles the prop', () => {
  const live = fromSummary(summary('in', '2'), '401') as BoxScore;
  assert.equal(live.state, 'in');
  assert.deepEqual(live.players['4396993'], { min: 30, pts: 20, reb: 4, ast: 2, stl: 1, blk: 0, to: 2, threes: 3 });
  assert.deepEqual(live.players['99'], { dnp: true });
  assert.equal(gameElapsed(live), 30 / 48);
  const p = propProgress(prop, live);
  assert.equal(p.headline, '2/3 assistências');
  assert.equal(p.hint, 'Falta 1 para bater a linha');
  assert.equal(p.state, 'live');
  assert.ok(p.pace && Math.abs(p.pace - 3.2) < 0.01);
  assert.equal(propProgress(prop, null).hint, 'Faltam 3 para bater a linha');
  assert.equal(propProgress({ ...prop, dir: 'under' }, live).hint, 'No limite: mais um estoura');
  assert.equal(settleProp(prop, live, new Date()), null, 'jogo em andamento não confere');

  const now = new Date('2026-12-14T01:00:00Z');
  const done = fromSummary(summary('post', '9'), '401') as BoxScore;
  assert.deepEqual(settleProp(prop, done, now), { state: 'settled', value: 9, outcome: 'win', settledAt: now.toISOString() });
  assert.equal(settleProp({ ...prop, dir: 'under' }, done, now)?.outcome, 'loss');
  assert.equal(settleProp({ ...prop, market: 'pra', line: 33 }, done, now)?.outcome, 'push');
  assert.equal(settleProp({ ...prop, market: 'threes', line: 2.5 }, done, now)?.value, 3);
  assert.deepEqual(settleProp({ ...prop, athleteId: '99' }, done, now), { state: 'settled', value: null, outcome: 'push', note: 'Não entrou em quadra: aposta devolvida.', settledAt: now.toISOString() });
  assert.equal(settleProp({ ...prop, athleteId: '12345' }, done, now)?.outcome, 'push', 'fora da súmula também devolve');
  assert.equal(settleProp(prop, { ...done, players: {} }, now)?.state, 'manual', 'box score vazio não devolve');
  assert.equal(propProgress(prop, done).state, 'won');
});

test('fecha sozinho quando a linha bate ao vivo: no intervalo do quarto ou conferindo 3 min depois', () => {
  const live = fromSummary(summary('in', '5'), '401') as BoxScore; // 5 assistências, linha 2,5
  const now = new Date('2026-12-14T01:00:00Z');
  assert.equal(lineDecided(prop, live), 'win');
  assert.equal(settleProp(prop, live, now), null, 'primeira leitura só marca a hora');
  assert.equal(settleProp(prop, live, now, new Date(now.getTime() - 60_000).toISOString()), null, 'menos de 3 min: espera');
  const again = settleProp(prop, live, now, new Date(now.getTime() - 3 * 60_000).toISOString());
  assert.equal(again?.outcome, 'win');
  assert.equal(again?.value, 5);
  assert.equal(again?.note, 'Linha batida no 3º quarto.');
  const brk = { ...live, clock: '0.0', detail: 'End of 3rd Quarter' };
  assert.ok(atBreak(brk));
  assert.equal(settleProp(prop, brk, now)?.outcome, 'win', 'no intervalo do quarto fecha na hora');
  assert.equal(settleProp({ ...prop, dir: 'under', line: 4.5 }, brk, now)?.outcome, 'loss', 'menos de que estourou');
  assert.equal(lineDecided({ ...prop, dir: 'under', line: 6.5 }, live), null, 'menos de ainda vivo');
  assert.equal(lineDecided({ ...prop, line: 5.5 }, live), null, 'ainda falta');
  // Jogador fora: mostra que não entrou, não marca linha.
  const out = propProgress({ ...prop, athleteId: '99' }, live);
  assert.equal(out.state, 'dnp');
  assert.match(out.hint, /Ainda não entrou em quadra/);
  assert.equal(lineDecided({ ...prop, athleteId: '99' }, live), null);
});

test('projects a prop from recent form, odds and status', () => {
  const games: GameLine[] = [9, 8, 7, 10, 8, 6, 9, 7, 8, 9, 7, 8].map((ast, i) => ({ eventId: String(i), date: `2026-12-${String(12 - i).padStart(2, '0')}`, home: i % 2 === 0, opponent: 'X', min: 30, ast }));
  const p = projectProp({ games, market: 'assists', dir: 'over', line: 2.5, odds: 1.5, home: true, status: null });
  assert.ok(p.projection! > 7 && p.projection! < 9.5);
  assert.equal(p.chance, 0.95, 'sem veredito extremo');
  assert.ok(Math.abs(p.implied! - 1 / 1.5) < 1e-9);
  assert.equal(p.verdict, 'valor');
  assert.deepEqual(p.tiles.map(t => [t.label, t.games, t.hits]), [['Temporada', 12, 12], ['Últimos 5', 5, 5], ['Últimos 10', 10, 10]]);
  assert.ok(p.adjustments.includes('sem veredito extremo'));

  const tight = projectProp({ games, market: 'assists', dir: 'over', line: 8.5, odds: 1.9, status: { status: 'Day-To-Day' } });
  assert.ok(tight.chance! > 0.2 && tight.chance! < 0.6);
  assert.ok(tight.adjustments.includes('status: dia a dia'));
  const under = projectProp({ games, market: 'assists', dir: 'under', line: 8.5, odds: 1.9 });
  assert.ok(Math.abs(under.chance! + projectProp({ games, market: 'assists', dir: 'over', line: 8.5, odds: 1.9 }).chance! - 1) < 0.02);
  assert.equal(projectProp({ games, market: 'assists', dir: 'over', line: 2.5, odds: 1.5, status: { status: 'Out' } }).verdict, 'fora');
  assert.equal(projectProp({ games: games.slice(0, 4), market: 'assists', dir: 'over', line: 7.5, odds: 2 }).adjustments.includes('amostra curta (4 jogos)'), true);
  assert.equal(projectProp({ games: [], market: 'points', dir: 'over', line: 20.5, odds: 1.8 }).verdict, 'sem_dados');
});

test('settles the linked bet and writes the phone notices', () => {
  const bet: Bet = { id: 'b1', type: 'single', sport: 'Basquete', event: 'Indiana Pacers x Detroit Pistons', date: new Date('2026-12-13T18:00:00Z'), status: 'pending',
    betType: propText(prop), stake: 20, odds: 1.5, bookmaker: 'Bet365', prop: { ...prop, trackerId: 't1' } };
  assert.equal(bet.betType, 'Tyrese Haliburton · Mais de 2,5 assistências');
  assert.deepEqual(planCheck(bet, new Date(), { espn: true, daily: true, serp: true }), { action: 'skip' });
  const now = new Date('2026-12-14T01:00:00Z');
  const won = propBetUpdate(bet, prop, { state: 'settled', value: 9, outcome: 'win', settledAt: now.toISOString() });
  assert.equal(won.status, 'won');
  assert.equal(won.realizedProfit, 10);
  assert.equal(won.autoCheck.state, 'settled');
  assert.equal(won.autoCheck.score, '9 assistências');
  assert.equal(won.autoCheck.terms, betTerms(bet));
  assert.equal(propBetUpdate(bet, prop, { state: 'settled', value: 1, outcome: 'loss', settledAt: '' }).realizedProfit, -20);
  const voided = propBetUpdate(bet, prop, { state: 'settled', value: 3, outcome: 'push', settledAt: '' });
  assert.equal(voided.status, 'void');
  assert.equal(voided.realizedProfit, null);
  assert.equal(propBetUpdate(bet, prop, { state: 'manual', value: null, outcome: null, note: 'Não jogou', settledAt: '' }).status, undefined);

  const n = betNotice({ ...bet, ...won } as Bet)!;
  assert.equal(n.title, 'Deu green! +R$\u00a010,00');
  assert.equal(n.body, 'Tyrese Haliburton · Mais de 2,5 assistências · Indiana Pacers x Detroit Pistons · 9 assistências · conferido pelo robô');
  const card = settledCard({ ...bet, ...won } as Bet)!;
  assert.equal(card.tone, 'green');
  assert.equal(card.amount, '+R$\u00a010,00');
  assert.equal(card.market, 'Tyrese Haliburton · Mais de 2,5 assistências');
  assert.equal(card.event, 'Indiana Pacers x Detroit Pistons');
  const lostBet = { ...bet, ...propBetUpdate(bet, prop, { state: 'settled', value: 1, outcome: 'loss', settledAt: now.toISOString() }) } as Bet;
  assert.equal(settledCard(lostBet)!.amount, '−R$\u00a020,00');
  assert.equal(betNotice(lostBet)!.title, 'Deu red! −R$\u00a020,00');
  assert.equal(settledCard({ ...bet, ...voided } as Bet), null); // sem settledAt: não foi o robô agora
  assert.equal(settledCard(bet), null);
  assert.equal(betNotice(bet), null);
  const pn = propNotice({ ...prop, id: 't1' }, { state: 'settled', value: 1, outcome: 'loss', settledAt: '' });
  assert.equal(pn.title, 'Deu red! · Tyrese Haliburton');
  assert.equal(pn.body, 'Mais de 2,5 assistências · fez 1 assistência · IND x DET');
  assert.equal(pn.tag, 'prop-t1');
});

test('marks a check that reached its end for the phone notice, once', () => {
  const settled = { autoCheck: { state: 'settled' as const, terms: 'x' }, status: 'won' as const };
  assert.equal(markPush(null, settled).pushPending, true);
  assert.equal(markPush({ state: 'scheduled', terms: 'x' }, { autoCheck: { state: 'manual', terms: 'x' } }).pushPending, true);
  assert.equal(markPush({ state: 'manual', terms: 'x' }, { autoCheck: { state: 'manual', terms: 'x' } }).pushPending, undefined);
  assert.equal(markPush(null, { autoCheck: { state: 'scheduled', terms: 'x' } }).pushPending, undefined);
});

test('today shows only open or manual props, not settled or stale ones', () => {
  const now = new Date('2026-12-15T20:00:00Z').getTime();
  const at = (h: number) => new Date(now - h * 3600_000).toISOString();
  const rows = [
    { id: 'live', day: '2026-12-15', gameDate: at(1), result: null },
    { id: 'later', day: '2026-12-15', gameDate: at(-3), result: null },
    { id: 'green', day: '2026-12-15', gameDate: at(3), result: { state: 'settled', value: 9, outcome: 'win', settledAt: '' } },
    { id: 'manual', day: '2026-12-15', gameDate: at(4), result: { state: 'manual', value: null, outcome: null, settledAt: '' } },
    { id: 'old-open', day: '2026-12-13', gameDate: at(40), result: null },
  ] as const;
  assert.deepEqual(visibleProps([...rows], '2026-12-15', '2026-12-15', now).map(r => r.id), ['live', 'later', 'manual']);
  assert.equal(visibleProps([...rows], '2026-12-13', '2026-12-15', now).length, 5);
});

test('relógio da NBA: último minuto vem só em segundos e entra certo no ritmo e no texto', () => {
  assert.deepEqual(['38.9', '0.0', '5:23', '12:00', '0:38.9', ':38.9', '', '-'].map(secondsLeft), [38.9, 0, 323, 720, 38.9, 38.9, null, null]);
  assert.deepEqual(['38.9', '59.6', '5:23', '12:00', '0.0', ''].map(clockText), ['39 s', '1:00', '5:23', '12:00', '', '']);
  const at = (period: number, clock: string) => gameElapsed({ state: 'in', period, clock }) * 48;
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} x ${b}`);
  near(at(2, '38.9'), 24 - 38.9 / 60); near(at(2, '0.0'), 24); near(at(2, '5:23'), 24 - 323 / 60); near(at(1, '12:00'), 0); near(at(5, '30.0'), 52.5); near(at(5, '5:00'), 48);
  // Print do Joel: 6 de P+R a 38,9 s do intervalo projeta ~12, não ~24.
  const base = fromSummary(summary('in', '2'), '401') as BoxScore;
  const box: BoxScore = { ...base, period: 2, clock: '38.9', detail: '38.9 - 2nd', players: { '4396993': { min: 20, pts: 5, reb: 1, ast: 0 } } };
  assert.equal(Math.round(propProgress({ ...prop, market: 'pr', line: 11.5 }, box).pace!), 12);
  const say = (period: number, clock: string, detail: string, short = false) => nbaClock({ period, clock, detail }, short);
  assert.equal(say(2, '38.9', '38.9 - 2nd'), '2º quarto, faltam 39 s');
  assert.equal(say(2, '38.9', '38.9 - 2nd', true), '2º Q · 39 s');
  assert.equal(say(3, '5:23', '5:23 - 3rd'), '3º quarto, faltam 5:23');
  assert.equal(say(4, '0.4', '0.4 - 4th'), '4º quarto, falta 1 s');
  assert.equal(say(2, '0.0', 'Halftime'), 'Intervalo');
  assert.equal(say(1, '0.0', 'End of 1st'), 'Fim do 1º quarto');
  assert.equal(say(3, '0.0', '0.0 - 3rd'), 'Fim do 3º quarto');
  assert.equal(say(5, '4:10', '4:10 - OT'), 'Prorrogação, faltam 4:10');
  assert.equal(say(6, '17.1', '17.1 - 2OT'), '2ª prorrogação, faltam 18 s');
  assert.equal(say(5, '0.0', 'End of OT'), 'Fim da prorrogação');
  assert.equal(say(1, '', ''), '1º quarto');
});
