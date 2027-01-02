import assert from 'node:assert/strict';
import test from 'node:test';
import { pastResults, type EvalData, type TeamGame } from '../src/lib/bets/evaluate';
import { chanceFutebol, chanceJogador, jogosDoJogador } from '../src/lib/odds/chance20';
import { avaliarJogos, conferir, historicoDoMes, montarLista, pedidoDoJogo, pedidosDeJogador, pesoDoHistorico, textoDaEntrada, traduzir, type EntradaOdd, type JogoSugestao } from '../src/lib/odds/sugestoes';

const e = (x: Partial<EntradaOdd>): EntradaOdd => ({ id: JSON.stringify(x), conta: 'gols', alvo: 'jogo', periodo: 'jogo', lado: 'acima', linha: 1.5, odd: 1.8, casa: '99play', casaNome: '99play', iguais: [], naCasa: '', link: null, lido: null, justa: null, ...x });
const jogo = (entradas: EntradaOdd[] = [], esporte = 'futebol'): JogoSugestao => ({ id: 'j', esporte, jogo: 'Schalke 04 x Hull', mandante: 'Schalke 04', visitante: 'Hull', liga: 'L', inicio: '2027-01-03T01:00:00.000Z', casas: 2, entradas });
const g = (gf: number, ga: number, c = 5): TeamGame => ({ date: '2026-12-01T20:00:00Z', opponent: 'X', home: true, gf, ga, ht: { gf: Math.min(1, gf), ga: 0 }, stats: { for: { corners: c }, against: { corners: c } } });
const dados = (a: TeamGame[], b = a): EvalData => ({ kind: 'error', error: 'sem mercado', compare: { sport: 'football', form: { team1: { name: 'Schalke', games: a }, team2: { name: 'Hull', games: b }, team1Home: true } } });
const vezes = (n: number, sim: TeamGame, nao: TeamGame) => Array.from({ length: 20 }, (_, i) => (i < n ? sim : nao));
const serie = (n: number, de = 20) => Array.from({ length: de }, (_, i) => i < n);

test('cada aposta chega ao avaliador exatamente como é, e o texto da tela diz o que marcar', () => {
  const casos: [string, Partial<EntradaOdd>, object, string][] = [
    ['futebol', {}, { kind: 'total', dir: 'over', line: 1.5, team: null, period: 'ft' }, 'Mais de 1,5 gols'],
    ['futebol', { alvo: 'casa', lado: 'abaixo' }, { kind: 'total', dir: 'under', line: 1.5, team: 'team1', period: 'ft' }, 'Schalke 04: menos de 1,5 gols'],
    ['futebol', { periodo: '1t', linha: 0.5 }, { kind: 'total', dir: 'over', line: 0.5, team: null, period: 'ht' }, 'Mais de 0,5 gols no 1º tempo'],
    ['futebol', { conta: 'escanteios', alvo: 'fora', linha: 4.5 }, { kind: 'stat', stat: 'corners', dir: 'over', line: 4.5, team: 'team2', period: 'ft' }, 'Hull: mais de 4,5 escanteios'],
    ['futebol', { alvo: 'ambas', linha: 0.5, lado: 'abaixo' }, { kind: 'btts', yes: false, period: 'ft' }, 'Ambas marcam: não'],
    ['futebol', { alvo: 'saldo', linha: 0.5 }, { kind: '1x2', pick: 'team1', period: 'ft' }, 'Schalke 04 vence'],
    ['futebol', { alvo: 'saldo', linha: 0.5, lado: 'abaixo' }, { kind: 'ah', pick: 'team2', line: 0.5, period: 'ft' }, 'Hull ou empate'],
    ['futebol', { alvo: 'saldo', linha: 1.5 }, { kind: 'ah', pick: 'team1', line: -1.5, period: 'ft' }, 'Schalke 04 -1,5'],
    ['basquete', { conta: 'pontos', alvo: 'saldo', linha: -6.5, lado: 'abaixo' }, { kind: 'ah', pick: 'team2', line: -6.5, period: 'ft' }, 'Hull -6,5'],
    ['basquete', { conta: 'pontos', alvo: 'saldo', linha: 0.5, lado: 'abaixo' }, { kind: '1x2', pick: 'team2', period: 'ft' }, 'Hull vence'],
    ['basquete', { conta: 'pontos', alvo: 'casa', linha: 112.5 }, { kind: 'total', dir: 'over', line: 112.5, team: 'team1', period: 'ft' }, 'Schalke 04: mais de 112,5 pontos'],
  ];
  for (const [esporte, x, mercado, texto] of casos) { assert.deepEqual(traduzir(esporte, e(x))?.mercado, mercado, texto); assert.equal(textoDaEntrada(jogo([], esporte), e(x)), texto); }
  assert.equal(traduzir('futebol', e({ conta: 'faltas', linha: 20.5 })), null);
  assert.equal(traduzir('tenis', e({})), null);
});

test('20 jogos para tudo: menos que isso nunca entra, e o total soma os dois times', () => {
  assert.equal(avaliarJogos([serie(19, 19)]), null, '19 de 19 ainda não são 20 jogos');
  assert.equal(avaliarJogos([serie(20), serie(10, 10)]), null, 'um dos times sem 20 jogos');
  assert.equal(avaliarJogos([]), null);
  assert.deepEqual(avaliarJogos([serie(19), serie(17)])!.total, [[10, 10], [20, 20], [30, 30], [36, 40]]);
  const nome = (...l: boolean[][]) => avaliarJogos(l)?.forca;
  assert.deepEqual([nome(serie(18)), nome(serie(17)), nome(serie(16)), nome(serie(14)), nome(serie(13))], ['Muito forte', 'Forte', 'Forte', 'Boa', undefined]);
  assert.equal(nome(serie(20), serie(11)), undefined, 'um time ruim derruba, mesmo com 31 de 40');
  assert.equal(nome(serie(16), serie(12)), 'Boa');
});

test('o cartão mostra 5, 10, 15 e 20 jogos de cada time, com o jogo mais novo primeiro', () => {
  const mau = g(0, 0), bom = g(2, 1), a = [mau, bom, bom, bom, mau, ...Array(15).fill(bom), mau, mau], b = Array(25).fill(bom);
  const c = conferir(jogo(), e({}), dados(a, b))!;
  assert.deepEqual(c.jogos, [{ name: 'Schalke', janelas: [[3, 5], [8, 10], [13, 15], [18, 20]] }, { name: 'Hull', janelas: [[5, 5], [10, 10], [15, 15], [20, 20]] }]);
  assert.deepEqual(c.total, [[8, 10], [18, 20], [28, 30], [38, 40]]); assert.equal(c.forca, 'Muito forte');
});

test('bater muito não basta: a odd precisa pagar', () => {
  const d = dados(vezes(16, g(2, 1), g(0, 0)));
  const boa = conferir(jogo(), e({ odd: 1.6, justa: { odd: 1.55, fonte: 'x' } }), d)!, cara = conferir(jogo(), e({ odd: 1.2, justa: { odd: 1.25, fonte: 'x' } }), d)!;
  assert.deepEqual(boa.total[3], [32, 40]); assert.equal(boa.vale, true); assert.equal(cara.vale, false);
  const todos = dados(vezes(20, g(3, 2), g(0, 0))), abaixoDaJusta = conferir(jogo(), e({ odd: 1.9, justa: { odd: 2, fonte: 'x' } }), todos)!;
  assert.ok(abaixoDaJusta.valor >= 0.03); assert.equal(abaixoDaJusta.vale, false, '5% abaixo da odd justa não vale nem com 40 de 40');
  assert.match(conferir(jogo(), e({}), todos)!.avisos[0], /outra casa/);
  // A odd do mercado pesa 80% e os jogos 20%
  assert.ok(Math.abs(boa.chance - (0.2 * boa.chanceJogos + 0.8 / 1.55)) < 1e-9);
  assert.equal(conferir(jogo(), e({ lado: 'abaixo' }), d), null, 'o lado que não bate nem aparece');
  assert.match(conferir(jogo(), e({ odd: 1.9, justa: { odd: 1.6, fonte: 'x' } }), d)!.avisos[0], /alta demais/);
});

test('a conta puxa para a média: 20 de 20 não vira 100%, e os dois lados somam 1', () => {
  const form = { team1: { name: 'A', games: Array(20).fill(g(3, 0)) }, team2: { name: 'B', games: Array(20).fill(g(2, 2)) }, team1Home: true };
  const m = (dir: 'over' | 'under') => ({ kind: 'total' as const, dir, line: 1.5, team: null, period: 'ft' as const });
  const acima = chanceFutebol(m('over'), form, [serie(20), serie(20)])!, abaixo = chanceFutebol(m('under'), form, [serie(0), serie(0)])!;
  assert.ok(acima > 0.8 && acima < 0.97, String(acima)); assert.ok(Math.abs(acima + abaixo - 1) < 1e-9);
  const pts = Array.from({ length: 20 }, (_, i) => 20 + (i % 5)), mais = chanceJogador(pts, 'over', 17.5, 'points')!, menos = chanceJogador(pts, 'under', 17.5, 'points')!;
  assert.ok(mais > 0.7 && mais < 0.95, String(mais)); assert.ok(Math.abs(mais + menos - 1) < 1e-6);
  const tocos = chanceJogador(Array.from({ length: 20 }, (_, i) => i % 2), 'over', 0.5, 'blocks')!;
  assert.ok(tocos > 0.3 && tocos < 0.55, String(tocos));
  assert.equal(chanceFutebol(m('over'), { ...form, team2: { name: 'B', games: [] } }, [serie(20), []]), null);
});

test('jogo sem o dado não conta como erro: puxa o anterior até fechar 20', () => {
  const com = g(2, 1, 6), sem = { ...com, stats: null }, x = e({ conta: 'escanteios', linha: 8.5 });
  assert.deepEqual(conferir(jogo(), x, dados([sem, sem, ...Array(20).fill(com)]))!.total[3], [40, 40]);
  assert.equal(conferir(jogo(), x, dados([sem, sem, ...Array(19).fill(com)])), null);
  const lidas = pastResults({ event: 'A x B', betType: 'Mais de 8,5 escanteios' }, { kind: 'soccer', form: { team1: { name: 'A', games: [sem, com] }, team2: { name: 'B', games: [com] } } }, 24);
  assert.deepEqual(lidas[0].results, [null, true]);
  assert.deepEqual(jogosDoJogador([{ min: 0, pts: 0 }, { min: 30, pts: 21 }] as never, 'points'), [21], 'jogo em que ele não entrou fica fora');
});

test('sem um dos times, sem escanteio ou com erro da ESPN não inventa', () => {
  const um = g(2, 1);
  assert.equal(conferir(jogo(), e({}), dados(vezes(20, um, um), [])), null);
  assert.equal(conferir(jogo(), e({ conta: 'escanteios', linha: 8.5 }), dados(Array(20).fill({ ...um, stats: null }))), null);
  assert.ok(conferir(jogo(), e({ conta: 'escanteios', linha: 8.5 }), dados(vezes(20, um, um))));
  for (const d of [null, undefined, { kind: 'error', error: 'x' } as EvalData]) assert.equal(conferir(jogo(), e({}), d), null);
});

const nba = (nome: string, pts: number[], status: string | null = null): EvalData => ({ kind: 'nba', form: {
  prop: { league: 'nba', athleteId: '1', athleteName: nome, teamId: '1', teamAbbr: 'CHI', teamName: 'Bulls', opponentName: 'Heat', home: true, eventId: '1', gameDate: '', market: 'points', dir: 'over', line: 0.5 },
  games: pts.map((p, i) => ({ eventId: String(i), date: `2026-12-${30 - i}`, home: true, opponent: 'X', min: 30, pts: p, reb: 5, ast: 5 })), status: status ? { status } : null } });

test('jogador: uma consulta serve para todas as linhas, e tem de ser o mesmo jogador', () => {
  const pontos = [22, 25, 19, 24, 21, 12, 23, 20, 26, 10, 22, 25, 19, 24, 21, 12, 23, 20, 26, 10], x = e({ conta: 'points', alvo: 'jogador', jogador: 'Norman Powell', sigla: 'CHI', linha: 17.5, odd: 1.6, justa: { odd: 1.55, fonte: 'x' } }), j = jogo([], 'basquete');
  const c = conferir(j, x, nba('Norman Powell', pontos))!;
  assert.deepEqual(c.total, [[5, 5], [8, 10], [13, 15], [16, 20]]); assert.deepEqual(c.total, c.jogos[0].janelas); assert.equal(c.vale, true);
  assert.deepEqual(conferir(j, { ...x, conta: 'pra', linha: 25.5 }, nba('Norman Powell', pontos))!.total[3], [16, 20]);
  assert.equal(conferir(j, x, nba('Dwight Powell', pontos)), null, 'outro Powell');
  assert.equal(conferir(j, x, nba('Norman Powell', pontos, 'Out')), null, 'fora do jogo');
  assert.match(conferir(j, x, nba('Norman Powell', pontos, 'Questionable'))!.avisos[0], /dúvida/);
  const p = pedidosDeJogador(jogo(['A Um', 'B Dois', 'C Tres', 'D Quatro', 'D Quatro'].map((n, i) => ({ ...x, jogador: n, linha: i + 0.5 })), 'basquete'));
  assert.deepEqual(p.map(y => y.jogador), ['D Quatro', 'A Um', 'B Dois']);
});

test('o pedido do jogo vai em Brasília e sem mercado', () => {
  assert.deepEqual(pedidoDoJogo(jogo()), { event: 'Schalke 04 x Hull', betType: '', sport: 'Futebol', kickoff: '2027-01-02T22:00', day: '2027-01-02', jogos: 20 });
  assert.equal(pedidoDoJogo(jogo([], 'tenis')), null);
});

const aposta = (x: object) => ({ type: 'single' as const, sport: 'Futebol', event: 'A Um x B Dois', betType: 'Mais de 8,5 escanteios', status: 'won' as const, odds: 2, date: new Date('2026-12-15T15:00:00Z'), ...x });
test('o mês passado conta só aposta simples resolvida, no dia de Brasília', () => {
  const agora = new Date('2027-01-02T11:00:00Z');
  const h = historicoDoMes([aposta({}), aposta({ status: 'lost' }), aposta({ date: new Date('2027-01-01T02:00:00Z') }), // 31/12 às 23h
    aposta({ date: new Date('2026-12-01T02:00:00Z') }), aposta({ status: 'pending' }), aposta({ status: 'void' }), aposta({ type: 'surebet' }), aposta({ sport: 'Tênis' }), aposta({ betType: 'sei lá' }), aposta({ odds: null }),
    aposta({ sport: 'Basquete', betType: 'Norman Powell mais de 17,5 pontos' }), aposta({ sport: 'Basquete', betType: 'Mais de 220,5 pontos' })], agora);
  assert.equal(h.mes, 'dezembro'); assert.equal(h.total, 5);
  const c = h.tipos.get('futebol:stat:corners')!;
  assert.deepEqual([c.greens, c.apostas], [2, 3]); assert.ok(Math.abs(c.retorno - 1 / 3) < 1e-9);
  assert.deepEqual([...h.tipos.keys()].sort(), ['basquete:jogador:points', 'basquete:total', 'futebol:stat:corners']);
  assert.equal(historicoDoMes([aposta({ date: new Date('2026-12-15') })], new Date('2027-02-10')).total, 0);
});

test('histórico com poucas apostas não muda nada; com bastante, muda só a ordem', () => {
  const t = (apostas: number, retorno: number) => ({ chave: 'x', nome: 'x', greens: 0, apostas, retorno });
  assert.equal(pesoDoHistorico(t(9, 1)), 0); assert.equal(pesoDoHistorico(undefined), 0);
  assert.ok(pesoDoHistorico(t(12, 0.05)) > 0 && pesoDoHistorico(t(500, 2)) <= 0.03 && pesoDoHistorico(t(500, -2)) >= -0.03);
  const d = dados(vezes(18, g(2, 1), g(0, 0))), j = [jogo([e({ odd: 1.65, justa: { odd: 1.6, fonte: 'x' } }), e({ conta: 'escanteios', linha: 8.5, odd: 1.65, justa: { odd: 1.53, fonte: 'x' } })])];
  const sem = montarLista(j, () => d, null), ruim = historicoDoMes(Array(40).fill(aposta({ status: 'lost' })), new Date('2027-01-02T11:00:00Z')), com = montarLista(j, () => d, ruim);
  assert.deepEqual(new Set(sem.boas.map(s => s.entrada.id)), new Set(com.boas.map(s => s.entrada.id)));
  assert.equal(sem.boas[0].entrada.conta, 'escanteios'); assert.equal(com.boas.at(-1)!.entrada.conta, 'escanteios');
});

test('linhas vizinhas viram uma, e no máximo três por jogo', () => {
  const d = dados(vezes(20, g(3, 2, 6), g(3, 2, 6)));
  const j = jogo([1.5, 2.5, 3.5].map(linha => e({ linha, odd: 1.5 + linha / 10 })).concat(e({ alvo: 'casa', linha: 1.5 }), e({ alvo: 'fora', linha: 1.5 }), e({ conta: 'escanteios', linha: 8.5 }), e({ alvo: 'ambas', linha: 0.5 })));
  const { boas } = montarLista([j], () => d, null);
  assert.ok(boas.length <= 3); assert.equal(new Set(boas.map(s => `${s.entrada.conta}${s.entrada.alvo}`)).size, boas.length);
});

test('sem valor na odd, aparece primeiro o que mais bateu', () => {
  const a = jogo([e({ odd: 1.1, justa: { odd: 1.12, fonte: 'x' } })]), b = { ...jogo([e({ odd: 1.05, justa: { odd: 1.1, fonte: 'x' } })]), id: 'b' };
  const { boas, caras } = montarLista([a, b], j => dados(vezes(j.id === 'b' ? 19 : 15, g(2, 1), g(0, 0))), null);
  assert.equal(boas.length, 0); assert.deepEqual(caras.map(s => s.total[3]), [[38, 40], [30, 40]]);
});
