import assert from 'node:assert/strict';
import test from 'node:test';
import { recentHits, type EvalData, type TeamGame } from '../src/lib/bets/evaluate';
import { pedidoDaOferta, responder, rostos, valePelaJusta } from '../src/lib/odds/vale';
import { criarFila } from '../src/lib/odds/fila-vale';
import { parseMarket } from '../src/lib/results/market';
import { parsePropText } from '../src/lib/props/parse';

const inicio = Date.parse('2027-01-02T01:00:00Z');
const oferta = (esporteId: number, jogo: string, escolha: string, mercado: string) => ({ esporteId, jogo, inicio, pernas: [{ escolha, mercado }] });
const texto = (...a: Parameters<typeof oferta>) => pedidoDaOferta(oferta(...a))?.betType ?? null;
const g = (gf: number, ga: number, extra: Partial<TeamGame> = {}): TeamGame => ({ date: '2026-12-01T20:00:00Z', opponent: 'X', home: true, gf, ga, ...extra });

test('o texto da casa vira o mercado certo no avaliador', () => {
  const lido = (e: number, j: string, a: string, m: string) => parseMarket(texto(e, j, a, m)!, j)?.market;
  const fut = 'Watford x QPR', nba = 'Milwaukee Bucks x Philadelphia 76ers';
  assert.deepEqual(lido(66, fut, 'Mais de 1,5', '2 - Total de Gols'), { kind: 'total', dir: 'over', line: 1.5, team: 'team2', period: 'ft' });
  assert.deepEqual(lido(66, fut, 'Mais de 1,5', 'Watford - Total de Gols'), { kind: 'total', dir: 'over', line: 1.5, team: 'team1', period: 'ft' });
  assert.deepEqual(lido(66, fut, 'Menos de 1', '1º tempo - total de gols'), { kind: 'total', dir: 'under', line: 1, team: null, period: 'ht' });
  assert.deepEqual(lido(66, fut, 'Menos de 9,5', 'Total de escanteios'), { kind: 'stat', stat: 'corners', dir: 'under', line: 9.5, team: null, period: 'ft' });
  for (const m of ['1 Pontos Totais (incluindo Prorrogação)', 'Milwaukee Bucks Pontos Totais (incluindo Prorrogação)'])
    assert.deepEqual(lido(67, nba, 'Menos de 107,5', m), { kind: 'total', dir: 'under', line: 107.5, team: 'team1', period: 'ft' });
  const gol = lido(66, 'Espanyol x Barcelona', 'Qualq. Altura', 'Marcador - Anthony Gordon (BAR)');
  assert.ok(gol?.kind === 'player' && gol.player === 'anthony gordon' && gol.stat === 'goals' && gol.line === 0.5 && gol.dir === 'over');
  const ga = lido(66, 'Leeds x Everton', 'Mais de 0,5', 'Jogador marcar ou dar assistência Dominic Calvert-Lewin');
  assert.ok(ga?.kind === 'player' && ga.stat === 'goalOrAssist' && /calvert/.test(ga.player));
  const lebron = parsePropText(texto(67, nba, 'LeBron James (PHI) mais 17,5', 'Pontos (incluindo Prorrogação)')!);
  assert.ok(lebron && lebron.player === 'lebron james' && lebron.market === 'points' && lebron.line === 17.5);
});

test('mercado que o avaliador leria errado fica sem estatística', () => {
  for (const [e, a, m] of [[66, 'Não', 'Ambos os tempos mais de 0,5'], [66, 'Sim', '1 para marcar em ambos os tempos'], [66, '1/1', 'Intervalo/final do jogo'],
    [66, 'Mais de 1,5', 'Arsenal - Total de Gols'], [70, 'Mais de 3,5', 'Minnesota Wild Total (Mais/Menos)'], [67, 'LeBron James (PHI) mais 5,5', 'Pontos no 1º Quarto'],
    [67, 'Mais de 55,5', 'Total de pontos - 1º quarto'], [67, 'Mais de 25,5', 'Watford Pontos Totais - 1º quarto'], [66, 'Mais de 1,5', 'Total de gols (2º tempo)']] as const)
    assert.ok(!texto(e, 'Watford x QPR', a, m), m);
  assert.equal(texto(66, 'A x B', 'Mais de 2.5', 'Total de gols'), texto(66, 'A x B', 'Mais de 2,5', 'Total de gols'), 'ponto ou vírgula: o mesmo pedido');
  assert.equal(pedidoDaOferta({ ...oferta(66, 'A x B', 'Mais de 2,5', 'Total de gols'), pernas: [{ escolha: 'A', mercado: 'Vencedor do encontro' }, { escolha: 'Mais de 2,5', mercado: 'Total de gols' }] })?.betType, '', 'combinada: só os escudos');
});

test('o horário vai em Brasília', () => {
  const p = pedidoDaOferta(oferta(66, 'A x B', 'Mais de 2,5', 'Total de gols'))!;
  assert.deepEqual([p.kickoff, p.day], ['2027-01-01T22:00', '2027-01-01']);
});

test('LeBron: 9/10 e 5/5, sem contar o jogo em que ele não entrou', () => {
  const pontos = [30, 22, 19, 25, 18, 10, 21, 27, 20, 24, 5];
  const games = pontos.map((points, i) => ({ date: `2026-12-${30 - i}`, min: 33, pts: points, season: 'current' }));
  games.splice(2, 0, { date: '2026-12-28', min: 0, pts: 0, season: 'current' });
  const dados = { kind: 'nba', form: { prop: { athleteName: 'LeBron James', market: 'points', dir: 'over', line: 14.5 }, games, status: null } } as unknown as EvalData;
  const pedido = { event: 'A x B', betType: 'LeBron James (PHI) mais 14,5 Pontos' };
  assert.deepEqual(recentHits(pedido, dados), [{ name: 'LeBron James', last5: [5, 5], last10: [9, 10] }]);
});

test('total de um time: o que ele fez e o que o adversário cedeu; devolvida não conta', () => {
  const data: EvalData = { kind: 'nbaGame', form: { team1: { name: 'Bucks', games: [g(100, 120), g(110, 90), g(105, 99)] }, team2: { name: '76ers', games: [g(130, 101), g(90, 115)] } } };
  const r = recentHits({ event: 'Bucks x 76ers', betType: 'Menos de 107,5 · Bucks Pontos Totais' }, data);
  assert.deepEqual(r, [{ name: 'Bucks', last5: [2, 3], last10: [2, 3] }, { name: '76ers cedeu', last5: [1, 2], last10: [1, 2] }]);
  const ht = (a: number, b: number) => g(3, 3, { ht: { gf: a, ga: b } });
  const fut: EvalData = { kind: 'soccer', form: { team1: { name: 'A', games: [ht(1, 0), ht(1, 1), ht(0, 0)] }, team2: { name: 'B', games: [] } } };
  assert.deepEqual(recentHits({ event: 'A x B', betType: 'Mais de 1 · 1º tempo - total de gols' }, fut), [{ name: 'A', last5: [1, 2], last10: [1, 2] }]);
});

test('poucos jogos não viram "vale"; a odd justa decide com folga de 2%', () => {
  const p = { event: 'A x B', betType: 'Mais de 2,5 · Total de gols', sport: 'Futebol' as const, kickoff: '', day: '' };
  const cheio = (n: number): EvalData => ({ kind: 'soccer', form: { team1: { name: 'A', games: Array(n).fill(g(3, 1)) }, team2: { name: 'B', games: Array(n).fill(g(2, 2)) } } });
  assert.equal(responder(p, 2, cheio(4)).vale, null);
  assert.equal(responder(p, 2, cheio(8)).vale, 'vale');
  assert.deepEqual(responder(p, 2, { kind: 'error', error: 'x' }), { jogos: [], chance: null, pede: null, vale: null });
  // Mais de 2 gols com jogos de 2 e de 4 gols: o de 2 devolve, não conta contra
  const meio: EvalData = { kind: 'soccer', form: { team1: { name: 'A', games: Array.from({ length: 10 }, (_, i) => g(i % 2 ? 3 : 1, 1)) }, team2: { name: 'B', games: Array.from({ length: 10 }, (_, i) => g(i % 2 ? 3 : 1, 1)) } } };
  const r = responder({ ...p, betType: 'Mais de 2 · Total de gols' }, 2, meio);
  assert.ok(r.chance! > 0.75, String(r.chance));
  assert.deepEqual([3, 0.5, -1.9, -5].map(valePelaJusta), ['vale', 'limite', 'limite', 'nao']);
});

test('foto do jogador com o escudo dele; aposta de time mostra o time; aposta do jogo, os dois', () => {
  const pd = (betType: string) => ({ event: 'Real x Barça', betType, sport: 'Futebol' as const, kickoff: '', day: '' });
  const jog = (photo?: string) => g(1, 0, { players: [{ name: 'Lamine Yamal', team: 'away', played: true, stats: { goals: 1, assists: 0 }, ...(photo ? { photo } : {}) }] });
  const dados = (photo?: string): EvalData => ({ kind: 'soccer', form: { team1: { name: 'Real Madrid', games: [g(1, 1)], logo: 'r.png' }, team2: { name: 'Barcelona', games: [jog(), jog(photo)], logo: 'b.png' } } });
  const p = pd('Lamine Yamal Mais de 0,5 gol ou assistência');
  assert.deepEqual(rostos(p.event, p, dados('y.png')), [{ nome: 'Lamine Yamal', imagem: 'y.png', foto: true, escudo: 'b.png' }]);
  assert.deepEqual(rostos(p.event, p, dados()), [{ nome: 'Lamine Yamal', imagem: 'b.png', foto: false, escudo: null }]);
  assert.deepEqual(rostos(p.event, pd('Mais de 1,5 · Barça - Total de Gols'), dados()).map(r => r.imagem), ['b.png']);
  assert.deepEqual(rostos(p.event, pd('Mais de 9,5 · Total de escanteios'), dados()).map(r => r.imagem), ['r.png', 'b.png']);
  assert.deepEqual(rostos(p.event, null, undefined).map(r => [r.nome, r.imagem]), [['Real', null], ['Barça', null]], 'sem dados: iniciais');
  const nba = { kind: 'nba', form: { prop: { athleteName: 'LeBron James', headshot: 'l.png', home: false }, games: [] }, compare: { sport: 'basketball', form: { team1Home: true, team1: { name: 'Bucks', games: [], logo: 'm.png' }, team2: { name: '76ers', games: [], logo: 'p.png' } } } } as unknown as EvalData;
  assert.deepEqual(rostos('Bucks x 76ers', null, nba), [{ nome: 'LeBron James', imagem: 'l.png', foto: true, escudo: 'p.png' }]);
});

test('mesmo nome nos dois times: não mostra nem conta nem foto', () => {
  const jog = (team: 'home' | 'away') => g(1, 0, { players: [{ name: 'João Silva', team, played: true, stats: { goals: 1, assists: 0 }, photo: 'x.png' }] });
  const dados: EvalData = { kind: 'soccer', form: { team1: { name: 'A', games: [jog('home'), jog('home'), jog('home')], logo: 'a.png' }, team2: { name: 'B', games: [jog('away'), jog('away')], logo: 'b.png' } } };
  const p = { event: 'A x B', betType: 'João Silva Mais de 0,5 gol ou assistência', sport: 'Futebol' as const, kickoff: '', day: '' };
  assert.deepEqual(recentHits(p, dados), []);
  assert.deepEqual(rostos(p.event, p, dados).map(r => r.imagem), ['a.png', 'b.png']);
});

test('fila: dois por vez, a mesma aposta uma vez só, quem sai desiste e a falha tenta de novo', async () => {
  const lidos: string[] = [], soltar = new Map<string, (ok: boolean) => void>();
  let t = 0;
  const fila = criarFila<string>(k => { lidos.push(k); return new Promise((r, x) => soltar.set(k, ok => ok ? r(k) : x(new Error('caiu')))); }, { agora: () => t });
  const a = fila.pedir('a'), a2 = fila.pedir('a'); fila.pedir('b');
  const c = fila.pedir('c'), d = fila.pedir('d'), d2 = fila.pedir('d'); const nova = fila.pedir('nova', true);
  assert.deepEqual(lidos, ['a', 'b']);
  c.desistir(); d.desistir(); d.desistir(); a.desistir();
  soltar.get('a')!(true); assert.equal(await a2.dados, 'a'); await new Promise(r => setImmediate(r));
  assert.deepEqual(lidos, ['a', 'b', 'nova'], 'lançamento na frente');
  soltar.get('nova')!(false); assert.equal(await nova.dados, null); await new Promise(r => setImmediate(r));
  assert.deepEqual(lidos, ['a', 'b', 'nova', 'd'], 'c desistiu; d ainda tem quem espere');
  soltar.get('d')!(true); assert.equal(await d2.dados, 'd'); await new Promise(r => setImmediate(r));
  assert.equal(await fila.pedir('nova').dados, null, 'logo depois da falha não insiste');
  t = 61e3; fila.pedir('nova'); fila.pedir('a');
  assert.deepEqual(lidos.slice(4), ['nova'], 'depois de 1 min tenta; o que deu certo fica guardado');
});
