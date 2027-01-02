import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateBet, type GameForm, type TeamGame } from '../src/lib/bets/evaluate';
import { buildMatchup } from '../src/lib/bets/matchup';
import { injuryState, nbaSquad, soccerSquad, type NbaLine } from '../src/lib/bets/squad';
import { fromEspnInjuries, fromEspnSchedule, fromHeadToHead, fromNbaGameSummary, gameForm, recentGames, type ScheduleGame, oldDetails, type OldDetail } from '../src/lib/results/espn-form';
import type { PlayerLine } from '../src/lib/results/player-market';

const kickoff = new Date('2026-12-26T00:00:00Z');
const g = (gf: number, ga: number, home = true): TeamGame => ({ date: '2026-12-01T20:00:00Z', opponent: 'X', home, gf, ga });
const ten = (gf: number, ga: number) => Array.from({ length: 10 }, (_, i) => g(gf + (i % 3) - 1, ga + (i % 2), i % 2 === 0));
const nba = (team1Home: boolean | null, extra: Partial<GameForm> = {}): GameForm =>
  ({ team1: { name: 'Cleveland Cavaliers', games: ten(116, 110) }, team2: { name: 'Orlando Magic', games: ten(112, 111) }, team1Home, ...extra });
const line = (id: string, name: string, pts: number, reb = 5, ast = 5): NbaLine => ({ id, name, min: 34, pts, reb, ast });

test('NBA: mando, desfalque e odd mudam a conta', () => {
  const chance = (f: GameForm) => buildMatchup({ kind: 'nbaGame', form: f })!.sides![0].chance;
  assert.ok(chance(nba(true)) > chance(nba(null)) && chance(nba(null)) > chance(nba(false)));
  const games = Array.from({ length: 10 }, () => [line('1', 'Donovan Mitchell', 29), line('2', 'Banco', 4, 1, 1)]);
  const full = nbaSquad(games, [], kickoff), hurt = nbaSquad(games, [{ id: '1', name: 'Donovan Mitchell', status: 'Out' }], kickoff);
  const away = nba(false, { squads: { team1: hurt, team2: full } });
  assert.ok(chance(away) < chance(nba(false)) - 0.08);
  const m = buildMatchup({ kind: 'nbaGame', form: away })!;
  assert.match(m.headline, /Orlando Magic é o favorito/);
  assert.equal(m.sides!.length, 2);
  assert.equal(m.teams[0].squad!.keys[0].state, 'out');
  // A chance do quadro e a do veredito são a mesma; a odd decide se vale.
  const event = 'Cleveland Cavaliers x Orlando Magic';
  const at = (odds: number) => evaluateBet({ event, betType: 'Vitória Orlando Magic', odds }, { kind: 'nbaGame', form: away });
  assert.ok(Math.abs(at(1.5).chance! - m.sides![1].chance) < 1e-9);
  assert.equal(at(m.sides![1].value + 0.01).verdict, 'valor');
  assert.equal(at(1.1).verdict, 'cara');
  assert.match(at(1.5).reasons.join(' '), /Desfalques ou dúvidas que pesaram: Cleveland Cavaliers: Donovan Mitchell/);
});

test('NBA: handicap, total e o que não dá para avaliar', () => {
  const event = 'Cleveland Cavaliers x Orlando Magic', form = nba(true);
  const run = (betType: string) => evaluateBet({ event, betType, odds: 1.9 }, { kind: 'nbaGame', form });
  assert.ok(run('Cleveland Cavaliers +5.5').chance! > run('Cleveland Cavaliers -5.5').chance!);
  assert.ok(Math.abs(run('Mais de 224.5 pontos').chance! + run('Menos de 224.5 pontos').chance! - 1) < 1e-9);
  assert.ok(run('Mais de 210.5 pontos').chance! > run('Mais de 240.5 pontos').chance!);
  assert.equal(run('Mais de 25.5 pontos').verdict, 'sem_dados');
});

const player = (name: string, goals = 0, starter = true): PlayerLine => ({ name, team: 'home', played: starter, ...(starter ? { starter } : {}), stats: { goals } });

test('futebol: chances somam 100%, artilheiro fora derruba a chance e o veredito acompanha', () => {
  const games = Array.from({ length: 10 }, () => ({ gf: 2, players: [player('Robert Lewandowski', 1), player('Zagueiro')] }));
  const squad = (out: boolean) => soccerSquad(games, out ? [{ id: null, name: 'Robert Lewandowski', status: 'Out' }] : [], null, kickoff);
  const form = (out: boolean): GameForm => ({ team1: { name: 'Barcelona', games: ten(2, 1) }, team2: { name: 'Real Madrid', games: ten(2, 1) }, team1Home: true, squads: { team1: squad(out), team2: squad(false) } });
  const full = buildMatchup({ kind: 'soccer', form: form(false) })!, hurt = buildMatchup({ kind: 'soccer', form: form(true) })!;
  assert.ok(Math.abs(full.sides!.reduce((a, s) => a + s.chance, 0) - 1) < 1e-6);
  assert.equal(full.sides![1].label, 'Empate');
  assert.ok(full.sides![0].chance > full.sides![2].chance);
  assert.ok(hurt.sides![0].chance < full.sides![0].chance);
  const e = evaluateBet({ event: 'Barcelona x Real Madrid', betType: 'Vitória Barcelona', odds: 1.5 }, { kind: 'soccer', form: form(true) });
  assert.ok(Math.abs(e.chance! - hurt.sides![0].chance) < 1e-9);
  assert.equal(e.verdict, 'cara');
});

test('escalação publicada manda na lista de desfalques', () => {
  const eleven = Array.from({ length: 11 }, (_, i) => player(`Titular ${i}`));
  const games = Array.from({ length: 5 }, () => ({ gf: 1, players: eleven }));
  const lineup = [...eleven.slice(2), player('Novo A'), player('Titular 1', 0, false)];
  const s = soccerSquad(games, [{ id: null, name: 'Titular 5', status: 'Out' }], lineup, kickoff);
  assert.equal(s.source, 'escalacao');
  assert.deepEqual(s.absences.map(a => [a.name, a.note]), [['Titular 0', 'fora da escalação'], ['Titular 1', 'no banco']]);
});

test('quem já estava fora não pesa de novo; sem lista, a fonte fica desconhecida', () => {
  const s = nbaSquad(Array.from({ length: 10 }, () => [line('2', 'B', 15)]), [{ id: '9', name: 'Fora faz tempo', status: 'Out' }], kickoff);
  assert.equal(s.absences.length, 1);
  assert.deepEqual([s.counted.length, s.loss.points], [0, 0]);
  assert.equal(nbaSquad([null], null, kickoff).source, null);
  assert.equal(injuryState({ id: null, name: 'x', status: 'Day-To-Day' }, kickoff), 'risk');
  assert.equal(injuryState({ id: null, name: 'x', status: 'Out', returnDate: '2026-12-25' }, kickoff), 'risk');
  assert.equal(injuryState({ id: null, name: 'x', status: 'Out', returnDate: '2027-02-01' }, kickoff), 'out');
  assert.equal(injuryState({ id: null, name: 'x', status: 'Active' }, kickoff), null);
});

test('poucos jogos: não inventa favorito', () => {
  const m = buildMatchup({ kind: 'error', error: 'x', compare: { sport: 'basketball', form: { team1: { name: 'A', games: [g(100, 90)] }, team2: { name: 'B', games: [] } } } })!;
  assert.equal(m.sides, null);
  assert.match(m.headline, /Faltam jogos/);
  assert.equal(buildMatchup({ kind: 'error', error: 'x' }), null);
});

test('lê desfalques, box score da NBA e confrontos', () => {
  const body = { injuries: [{ id: '5', displayName: 'Cleveland Cavaliers', injuries: [
    { status: 'Out', type: { name: 'INJURY_STATUS_OUT' }, details: { returnDate: '2027-01-10' }, athlete: { displayName: 'Darius Garland', links: [{ href: 'https://www.espn.com/nba/player/_/id/4396907/darius-garland' }] } }] }] };
  assert.deepEqual(fromEspnInjuries(body, '5', ''), [{ id: '4396907', name: 'Darius Garland', status: 'Out', returnDate: '2027-01-10' }]);
  assert.deepEqual(fromEspnInjuries(body, '19', 'Orlando Magic'), []);
  assert.equal(fromEspnInjuries({ injuries: [] }, '5', ''), null);
  const box = fromNbaGameSummary({ boxscore: { players: [{ team: { id: '5' }, statistics: [{ keys: ['minutes', 'points', 'rebounds', 'assists'], athletes: [
    { athlete: { id: '1', displayName: 'Mitchell' }, stats: ['35', '30', '4', '6'] }, { athlete: { id: '2', displayName: 'X' }, didNotPlay: true, stats: [] }] }] }],
    teams: [{ team: { id: '5' }, statistics: [{ name: 'fouls', displayValue: '19' }] }, { team: { id: '19' }, statistics: [{ name: 'fouls', displayValue: '22' }] }] } }, '5');
  assert.deepEqual(box.players, [{ id: '1', name: 'Mitchell', min: 35, pts: 30, reb: 4, ast: 6 }]);
  assert.deepEqual([box.stats!.for.fouls, box.stats!.against.fouls], [19, 22]);
  assert.deepEqual(fromHeadToHead({ headToHeadGames: [{ events: [{ id: '1', gameDate: '2026-10-25T19:00Z', homeTeamId: '86', awayTeamId: '83', homeTeamScore: '2', awayTeamScore: '1' }] }] }, '83', '86'),
    [{ date: '2026-10-25T19:00:00.000Z', gf: 1, ga: 2 }]);
});

test('amistoso sai quando sobram jogos valendo', () => {
  const s = (i: number, friendly = false): ScheduleGame => ({ eventId: String(i), date: `2026-12-${String(i).padStart(2, '0')}T00:00:00Z`, home: true, opponent: 'X', gf: 1, ga: 0, ...(friendly ? { friendly } : {}) });
  const list = [...Array.from({ length: 12 }, (_, i) => s(i + 1)), s(20, true), s(12)];
  assert.deepEqual(recentGames(list).map(x => x.eventId), ['12', '11', '10', '9', '8', '7', '6', '5', '4', '3']);
  assert.equal(recentGames([s(1), s(2, true)]).length, 2);
  assert.equal(fromEspnSchedule({ events: [] }, '1', kickoff).length, 0);
});

test('busca inteira de um jogo da NBA com respostas montadas', async () => {
  const teams = { '5': 'Cleveland Cavaliers', '19': 'Orlando Magic', '1': 'Atlanta Hawks' } as Record<string, string>;
  const comp = (id: string, homeAway: string, score?: string) => ({ id, homeAway, team: { id, displayName: teams[id] }, ...(score ? { score } : {}) });
  const past = (id: string, base: number, gf: string, ga: string) => Array.from({ length: 10 }, (_, i) => ({ id: String(base + i), date: `2026-12-${String(i + 5).padStart(2, '0')}T00:00Z`,
    competitions: [{ status: { type: { completed: true, state: 'post' } }, competitors: [comp(id, 'home', gf), comp('1', 'away', ga)] }] }));
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: any) => {
    const url = String(input);
    const body = url.includes('/scoreboard') ? { leagues: [{ name: 'NBA' }], events: [{ id: '999', date: '2026-12-26T00:00Z', competitions: [{ status: { type: { state: 'pre' } }, competitors: [comp('19', 'home'), comp('5', 'away')] }] }] }
      : url.includes('/teams/5/schedule') ? { season: { year: 2027 }, events: past('5', 1000, '118', '108') }
      : url.includes('/teams/19/schedule') ? { season: { year: 2027 }, events: past('19', 2000, '110', '109') }
      : url.includes('/injuries') ? { injuries: [{ id: '5', injuries: [{ status: 'Out', athlete: { displayName: 'Darius Garland' } }] }] }
      : url.includes('/summary') ? { header: { competitions: [{ neutralSite: false }] }, boxscore: { players: [{ team: { id: '5' }, statistics: [{ keys: ['minutes', 'points', 'rebounds', 'assists'], athletes: [{ athlete: { id: '7', displayName: 'Darius Garland' }, stats: ['34', '24', '3', '8'] }] }] }] } }
      : null;
    return new Response(JSON.stringify(body), { status: body ? 200 : 404 });
  }) as typeof fetch;
  try {
    const f = await gameForm('basketball', 'Cleveland Cavaliers x Orlando Magic', ['2026-12-25'], false);
    assert.ok(!('error' in f));
    assert.equal(f.team1Home, false);
    assert.deepEqual([f.team1.games.length, f.team2.games.length], [10, 10]);
    assert.deepEqual(f.squads!.team1.counted, ['Darius Garland']);
    assert.deepEqual(f.squads!.team2.absences, []);
    assert.ok(buildMatchup({ kind: 'nbaGame', form: f })!.sides);
  } finally { globalThis.fetch = real; }
});

test('jogos antigos: seis por vez, falha vira vazio e a sobra só abre se faltou escanteio', async () => {
  const jogos = Array.from({ length: 14 }, (_, i) => ({ eventId: String(i), date: '2026-10-01', home: true, opponent: 'X', gf: 1, ga: 0 }));
  const cheio = { stats: { for: { corners: 5 }, against: { corners: 4 } }, ht: null } as unknown as OldDetail;
  let abertos: string[] = [], agora = 0, maximo = 0;
  const abrir = (ruins: string[]) => async (g: { eventId: string }) => {
    abertos.push(g.eventId); maximo = Math.max(maximo, ++agora); await new Promise(r => setTimeout(r, 2)); agora--;
    if (ruins.includes(g.eventId)) throw new Error('fora do ar');
    return cheio;
  };
  const dez = Array(10).fill({ ...cheio, players: null });
  const tudo = await oldDetails(jogos, dez, abrir([]));
  assert.equal(abertos.length, 10); assert.ok(maximo <= 6); assert.equal(tudo.length, 14); assert.equal(tudo[10], null);
  abertos = [];
  const falhou = await oldDetails(jogos, [...dez.slice(1), { stats: null, ht: null, players: null }], abrir(['3']));
  assert.equal(abertos.length, 12, 'faltaram dois: abre dois da sobra'); assert.equal(falhou[3], null); assert.ok(falhou[11]?.stats); assert.equal(falhou[12], null);
  assert.deepEqual(await oldDetails([], dez, abrir([])), []);
});
