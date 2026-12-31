import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarket } from '../src/lib/results/market';
import { settleFromScore } from '../src/lib/results/settle';
import { fromEspn, fromEspnEvent, betScore, espnLeagueOf } from '../src/lib/results/fixtures';
import { planCheck, applyFixtures, betTerms } from '../src/lib/results/auto-check';
import { liveProgress } from '../src/lib/results/live-progress';
import type { Bet } from '../src/lib/types';

const ev = 'Real Sociedad x Getafe';
const m = (t: string) => parseMarket(t, ev)?.market ?? null;

test('reads corners, cards, fouls and shots totals, and refuses what it cannot check', () => {
  assert.deepEqual(m('Mais de 9.5 escanteios'), { kind: 'stat', stat: 'corners', dir: 'over', line: 9.5, team: null, period: 'ft' });
  assert.deepEqual(m('Total do jogo mais de 22.5 faltas'), { kind: 'stat', stat: 'fouls', dir: 'over', line: 22.5, team: null, period: 'ft' });
  assert.deepEqual(m('Under 4,5 cartões'), { kind: 'stat', stat: 'cards', dir: 'under', line: 4.5, team: null, period: 'ft' });
  assert.deepEqual(m('Escanteios +9.25'), { kind: 'stat', stat: 'corners', dir: 'over', line: 9.25, team: null, period: 'ft' });
  assert.deepEqual(m('Real Sociedad mais de 6.5 chutes'), { kind: 'stat', stat: 'shots', dir: 'over', line: 6.5, team: 'team1', period: 'ft' });
  assert.deepEqual(m('Getafe over 2.5 chutes no gol'), { kind: 'stat', stat: 'shotsOnTarget', dir: 'over', line: 2.5, team: 'team2', period: 'ft' });
  assert.deepEqual(m('Mais de 4.5 escanteios 1º tempo'), { kind: 'stat', stat: 'corners', dir: 'over', line: 4.5, team: null, period: 'ht' });
  assert.equal(m('Oyarzabal mais de 1.5 chutes no gol')?.kind, 'player');
  assert.equal(m('Getafe +1.5 escanteios'), null);
  assert.equal(m('Pontos de cartão mais de 40.5'), null);
  assert.equal(m('Corrida para 5 escanteios'), null);
});

const team = (id: string, name: string, score: string, stats: Record<string, string>) => ({
  homeAway: id === '1' ? 'home' : 'away', score, id, team: { id, displayName: name, shortDisplayName: name.split(' ').pop(), logo: `https://a.espncdn.com/${id}.png` },
  statistics: Object.entries(stats).map(([name, displayValue]) => ({ name, displayValue })),
});
const detail = (teamId: string, minute: string, kind: 'goal' | 'yellow' | 'red') => ({
  clock: { displayValue: minute }, team: { id: teamId }, scoringPlay: kind === 'goal', yellowCard: kind === 'yellow', redCard: kind === 'red',
});
const event = (status: object, details: object[], scores = ['2', '1']) => ({
  id: '401882768', date: '2026-12-13T17:30Z',
  competitions: [{ status, details, competitors: [
    team('1', 'Real Sociedad', scores[0], { foulsCommitted: '14', wonCorners: '6', totalShots: '12', shotsOnTarget: '5' }),
    team('2', 'Getafe', scores[1], { foulsCommitted: '9', wonCorners: '3', totalShots: '7', shotsOnTarget: '2' }),
  ] }],
});
const ft = { period: 2, displayClock: "90'+4'", type: { name: 'STATUS_FULL_TIME', state: 'post', completed: true } };
const goals = [detail('1', "12'", 'goal'), detail('2', "45'+2'", 'goal'), detail('1', "80'", 'goal')];

test('normalizes an ESPN soccer scoreboard with stats, cards and the 1st half from goal minutes', () => {
  const [f] = fromEspn({ leagues: [{ name: 'LALIGA' }], events: [event(ft, [...goals, detail('2', "30'", 'yellow'), detail('1', "70'", 'yellow')])] }, 'football', 'esp.1');
  assert.equal(f.id, 'espn:esp.1:401882768');
  assert.equal(espnLeagueOf(f.id), 'esp.1');
  assert.deepEqual([f.status, f.ft, f.ht, f.competition], ['finished', { home: 2, away: 1 }, { home: 1, away: 1 }, 'LALIGA']);
  assert.deepEqual(f.stats!.home, { corners: 6, fouls: 14, shots: 12, shotsOnTarget: 5, cards: 1, red: 0 });
  assert.deepEqual(betScore(f, true)!.stats!.team1, f.stats!.away);
  const live = fromEspnEvent(event({ period: 1, displayClock: "45'+5'", type: { name: 'STATUS_FIRST_HALF', state: 'in' } }, [goals[0]], ['1', '0']), 'football', 'esp.1')!;
  assert.deepEqual([live.status, live.live, live.clock, live.ft], ['live', { home: 1, away: 0 }, "1ºT 45'+5'", null]);
  // Sem nenhum cartão listado, não chuto zero.
  assert.equal(fromEspnEvent(event(ft, goals), 'football', 'esp.1')!.stats!.home.cards, null);
  // Prorrogação: placar dos 90 pelos minutos dos gols.
  const aet = fromEspnEvent(event({ period: 4, type: { name: 'STATUS_FINAL_AET', state: 'post' } }, [goals[0], goals[1], detail('1', "110'", 'goal')]), 'football', 'esp.1')!;
  assert.deepEqual([aet.extraTime, aet.ft], [true, { home: 1, away: 1 }]);
});

test('normalizes an NBA game with quarters', () => {
  const q = (v: number[]) => v.map(value => ({ value }));
  const nba = fromEspnEvent({ id: '9', date: '2026-12-13T00:30Z', competitions: [{ status: { period: 4, type: { name: 'STATUS_FINAL', state: 'post' } }, competitors: [
    { homeAway: 'home', score: '110', linescores: q([30, 25, 28, 27]), team: { id: '1', displayName: 'Los Angeles Lakers', shortDisplayName: 'Lakers' } },
    { homeAway: 'away', score: '105', linescores: q([20, 30, 25, 30]), team: { id: '2', displayName: 'Boston Celtics', shortDisplayName: 'Celtics' } },
  ] }] }, 'basketball', 'nba')!;
  assert.deepEqual([nba.status, nba.ft, nba.ht], ['finished', { home: 110, away: 105 }, { home: 55, away: 50 }]);
});

const bet = (betType: string, extra: Partial<Bet> = {}): Bet => ({ id: 'b', userId: 'u', type: 'single', sport: 'Futebol', event: ev, betType, stake: 100, odds: 2,
  status: 'pending', date: new Date('2026-12-13T10:00:00-03:00'), tipKickoff: '2026-12-13T14:30', ...extra } as Bet);

test('settles stat markets and leaves the doubtful ones for you', () => {
  const f = fromEspnEvent(event(ft, [...goals, detail('2', "30'", 'yellow')]), 'football', 'esp.1')!;
  const s = betScore(f, false)!;
  const r = (t: string) => settleFromScore(bet(t), s);
  assert.equal((r('Mais de 8.5 escanteios') as any).status, 'won');
  assert.equal((r('Total do jogo mais de 22.5 faltas') as any).status, 'won');
  assert.equal((r('Real Sociedad mais de 12.5 chutes') as any).status, 'lost');
  assert.deepEqual((r('Escanteios mais de 9.25') as any).legs[0].outcome, 'half_loss');
  assert.equal((r('Menos de 3.5 cartões') as any).status, 'won');
  const red = betScore(fromEspnEvent(event(ft, [...goals, detail('2', "30'", 'red')]), 'football', 'esp.1')!, false)!;
  assert.equal(settleFromScore(bet('Menos de 3.5 cartões'), red).ok, false);
  assert.equal(settleFromScore(bet('Mais de 8.5 escanteios'), { ...s, extraTime: true }).ok, false);
  assert.equal(settleFromScore(bet('Menos de 3.5 cartões'), betScore(fromEspnEvent(event(ft, goals), 'football', 'esp.1')!, false)!).ok, false);
});

test('ESPN comes first, then football-data, then SerpApi', () => {
  const all = { espn: true, daily: true, serp: true };
  const now = new Date('2026-12-13T11:00:00-03:00');
  const b = bet('Mais de 8.5 escanteios');
  // Antes do horário do jogo não procura; no início, a ESPN vem primeiro.
  assert.equal(planCheck(b, now, all).action, 'wait');
  const start = new Date('2026-12-13T14:30:00-03:00');
  assert.deepEqual(planCheck(b, start, all), { action: 'lookup', days: ['2026-12-13'], provider: 'espn' });
  const missed = { ...b, autoCheck: applyFixtures(b, [], now, 'espn').autoCheck } as Bet;
  assert.deepEqual(missed.autoCheck!.missed, ['espn']);
  assert.equal((planCheck(missed, start, all) as any).provider, 'football-data');
  assert.equal(planCheck(missed, new Date('2026-12-13T17:00:00-03:00'), { espn: true, daily: false, serp: true }).action, 'serp');
  assert.equal(planCheck(missed, now, { espn: true, daily: false, serp: false }).action, 'skip');
  const nba = bet('Mais de 210.5 pontos', { sport: 'Basquete', event: 'Lakers x Celtics' });
  assert.equal((planCheck(nba, start, all) as any).provider, 'espn');
  // Achou o jogo: espera até perto do fim e pede só a liga dele.
  const f = fromEspnEvent(event({ period: 0, type: { name: 'STATUS_SCHEDULED', state: 'pre' } }, [], ['0', '0']), 'football', 'esp.1')!;
  const found = { ...b, ...applyFixtures(b, [f], now, 'espn') } as Bet;
  assert.equal(found.autoCheck!.state, 'scheduled');
  assert.equal(planCheck(found, now, all).action, 'wait');
  assert.deepEqual(planCheck(found, new Date('2026-12-13T16:30:00-03:00'), all), { action: 'result', day: '2026-12-13', provider: 'espn', league: 'esp.1' });
  // A liga não respondeu nesta hora: tenta de novo, não pula a fonte.
  const retry = applyFixtures(found, [], new Date('2026-12-13T16:30:00-03:00'), 'espn');
  assert.deepEqual([retry.autoCheck.state, retry.autoCheck.missed ?? null], ['scheduled', null]);
  assert.equal(betTerms(found), found.autoCheck!.terms);
});

test('shows the progress of the bet line', () => {
  const live = fromEspnEvent(event({ period: 1, displayClock: "45'+5'", type: { name: 'STATUS_FIRST_HALF', state: 'in' } }, [goals[0]], ['1', '0']), 'football', 'esp.1')!;
  assert.deepEqual(liveProgress(bet('Total do jogo mais de 22.5 faltas'), live, false), { text: '23 de 23 faltas', hint: 'bateu', ratio: 1, state: 'hit' });
  assert.deepEqual(liveProgress(bet('Mais de 9.5 escanteios'), live, false), { text: '9 de 10 escanteios', hint: 'falta 1', ratio: 0.9, state: 'open' });
  assert.equal(liveProgress(bet('Getafe over 2.5 gols'), live, false)!.text, '0 de 3 gols (Getafe)');
  assert.deepEqual(liveProgress(bet('Menos de 7.5 chutes no gol'), live, false), { text: '7 chutes no gol, limite 7', hint: 'sobram 0', ratio: 1, state: 'open' });
  assert.equal(liveProgress(bet('Real Sociedad'), live, false), null);
});

test('NFL, NHL and MLB: sport names, ESPN games and settlement with overtime', async () => {
  const { sportKind, settleFromScore } = await import('../src/lib/results/settle');
  const { GAME_LENGTH } = await import('../src/lib/results/auto-check');
  assert.equal(sportKind('Futebol Americano'), 'american_football');
  assert.equal(sportKind('NFL'), 'american_football');
  assert.equal(sportKind('Futebol'), 'football');
  assert.equal(sportKind('Hóquei'), 'hockey');
  assert.equal(sportKind('Beisebol'), 'baseball');
  assert.equal(sportKind('Tênis'), null);
  assert.ok(GAME_LENGTH.american_football > GAME_LENGTH.basketball);
  const usTeam = (id: string, name: string, score: string, lines: number[]) => ({ homeAway: id === '1' ? 'home' : 'away', score,
    team: { id, displayName: name, shortDisplayName: name.split(' ').pop(), name: name.split(' ').pop(), location: name.split(' ').slice(0, -1).join(' ') },
    linescores: lines.map(value => ({ value })) });
  const nfl = { id: '401772900', date: '2026-12-14T01:20Z', competitions: [{ status: { period: 5, type: { name: 'STATUS_FINAL_OT', state: 'post', completed: true } },
    competitors: [usTeam('1', 'Kansas City Chiefs', '27', [7, 10, 0, 7, 3]), usTeam('2', 'Houston Texans', '24', [3, 7, 7, 7, 0])] }] };
  const [f] = fromEspn({ leagues: [{ name: 'NFL' }], events: [nfl] }, 'american_football', 'nfl');
  assert.deepEqual([f.id, f.status, f.ft, f.ht, f.extraTime], ['espn:nfl:401772900', 'finished', { home: 27, away: 24 }, { home: 17, away: 10 }, true]);
  const bet = (betType: string) => ({ id: 'n', type: 'single', status: 'pending', sport: 'Futebol Americano', event: 'Chiefs x Texans', betType, stake: 100, odds: 1.8, date: new Date() }) as any;
  const sc = betScore(f, false)!;
  assert.equal((settleFromScore(bet('Vencedor - Chiefs'), sc) as any).status, 'won');
  assert.equal((settleFromScore(bet('Texans +3.5'), sc) as any).status, 'won');
  assert.equal((settleFromScore(bet('Mais de 49.5'), sc) as any).status, 'won');
  assert.equal(settleFromScore(bet('Resultado Final (tempo regulamentar) - Empate'), sc).ok, false);
  const nhl = { ...nfl, id: '401802000', competitions: [{ status: { period: 3, type: { name: 'STATUS_FINAL', state: 'post', completed: true } },
    competitors: [usTeam('1', 'Boston Bruins', '2', [1, 0, 1]), usTeam('2', 'Toronto Maple Leafs', '4', [2, 1, 1])] }] };
  const [h] = fromEspn({ events: [nhl] }, 'hockey', 'nhl');
  assert.deepEqual([h.ft, h.ht, h.extraTime], [{ home: 2, away: 4 }, null, false]);
  const hockeyBet = { ...bet('Vencedor - Maple Leafs'), sport: 'Hóquei', event: 'Bruins x Maple Leafs' };
  assert.equal((settleFromScore(hockeyBet, betScore(h, false)!) as any).status, 'won');
});

test('relógio do basquete e da NFL no Ao vivo: último minuto, fim de quarto, intervalo e prorrogação', () => {
  const at = (period: number, displayClock: string, name = 'STATUS_IN_PROGRESS', sport: 'basketball' | 'american_football' = 'basketball') =>
    fromEspnEvent(event({ period, displayClock, type: { name, state: 'in' } }, [], ['61', '44']), sport, 'nba')!.clock;
  assert.equal(at(2, '38.9'), '2º Q 39 s');
  assert.equal(at(3, '5:12'), '3º Q 5:12');
  assert.equal(at(4, '0:38', 'STATUS_IN_PROGRESS', 'american_football'), '4º Q 38 s');
  assert.equal(at(1, '0.0', 'STATUS_END_PERIOD'), 'Fim do 1º Q');
  assert.equal(at(2, '0.0', 'STATUS_HALFTIME'), 'Intervalo');
  assert.equal(at(5, '4:10'), 'Prorr. 4:10');
});
