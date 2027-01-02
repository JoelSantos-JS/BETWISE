import assert from 'node:assert/strict';
import test from 'node:test';
import type { EvalData, TeamGame } from '../src/lib/bets/evaluate';
import { bateBem, conferir, historicoDoMes, montarLista, pedidoDoJogo, pedidosDeJogador, pesoDoHistorico, textoDaEntrada, traduzir, type EntradaOdd, type JogoSugestao } from '../src/lib/odds/sugestoes';

const e = (x: Partial<EntradaOdd>): EntradaOdd => ({ id: JSON.stringify(x), conta: 'gols', alvo: 'jogo', periodo: 'jogo', lado: 'acima', linha: 1.5, odd: 1.8, casa: '99play', casaNome: '99play', iguais: [], naCasa: '', link: null, lido: null, justa: null, ...x });
const jogo = (entradas: EntradaOdd[] = [], esporte = 'futebol'): JogoSugestao => ({ id: 'j', esporte, jogo: 'Schalke 04 x Hull', mandante: 'Schalke 04', visitante: 'Hull', liga: 'L', inicio: '2027-01-03T01:00:00.000Z', casas: 2, entradas });
const g = (gf: number, ga: number, c = 5): TeamGame => ({ date: '2026-12-01T20:00:00Z', opponent: 'X', home: true, gf, ga, ht: { gf: Math.min(1, gf), ga: 0 }, stats: { for: { corners: c }, against: { corners: c } } });
const dados = (a: TeamGame[], b = a): EvalData => ({ kind: 'error', error: 'sem mercado', compare: { sport: 'football', form: { team1: { name: 'Schalke', games: a }, team2: { name: 'Hull', games: b }, team1Home: true } } });
const vezes = (n: number, sim: TeamGame, nao: TeamGame) => Array.from({ length: 10 }, (_, i) => (i < n ? sim : nao));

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

test('7 de 10 somando os times ou 5 de 5; poucos jogos ou um time ruim não passa', () => {
  const h = (a: number, n: number, c: number) => ({ name: 'x', last10: [a, n] as [number, number], last5: [c, 5] as [number, number] });
  assert.ok(bateBem([h(7, 10, 3)])); assert.ok(bateBem([h(9, 10, 5), h(5, 10, 2)])); assert.ok(bateBem([h(6, 10, 5)]));
  assert.ok(!bateBem([h(6, 10, 4)])); assert.ok(!bateBem([h(10, 10, 5), h(4, 10, 2)])); assert.ok(!bateBem([h(6, 7, 4)])); assert.ok(!bateBem([]));
});

test('bater muito não basta: a odd precisa pagar', () => {
  const d = dados(vezes(8, g(2, 1), g(0, 0)));
  const boa = conferir(jogo(), e({ odd: 1.6, justa: { odd: 1.55, fonte: 'x' } }), d)!, cara = conferir(jogo(), e({ odd: 1.2, justa: { odd: 1.25, fonte: 'x' } }), d)!;
  assert.deepEqual(boa.bateu, [16, 20]); assert.equal(boa.vale, true); assert.equal(cara.vale, false);
  // A chance fica entre a dos jogos e a do mercado, meio a meio com 20 jogos
  assert.ok(Math.abs(boa.chance - (boa.chanceJogos + 1 / 1.55) / 2) < 1e-9);
  assert.equal(conferir(jogo(), e({ lado: 'abaixo' }), d), null, 'o lado que não bate nem aparece');
  assert.match(conferir(jogo(), e({ odd: 1.9, justa: { odd: 1.6, fonte: 'x' } }), d)!.avisos[0], /alta demais/);
});

test('sem um dos times, sem escanteio ou com erro da ESPN não inventa', () => {
  const um = g(2, 1);
  assert.equal(conferir(jogo(), e({}), dados(vezes(10, um, um), [])), null);
  assert.equal(conferir(jogo(), e({ conta: 'escanteios', linha: 8.5 }), dados(Array(10).fill({ ...um, stats: null }))), null);
  assert.ok(conferir(jogo(), e({ conta: 'escanteios', linha: 8.5 }), dados(vezes(10, um, um))));
  for (const d of [null, undefined, { kind: 'error', error: 'x' } as EvalData]) assert.equal(conferir(jogo(), e({}), d), null);
});

const nba = (nome: string, pts: number[], status: string | null = null): EvalData => ({ kind: 'nba', form: {
  prop: { league: 'nba', athleteId: '1', athleteName: nome, teamId: '1', teamAbbr: 'CHI', teamName: 'Bulls', opponentName: 'Heat', home: true, eventId: '1', gameDate: '', market: 'points', dir: 'over', line: 0.5 },
  games: pts.map((p, i) => ({ eventId: String(i), date: `2026-12-${30 - i}`, home: true, opponent: 'X', min: 30, pts: p, reb: 5, ast: 5 })), status: status ? { status } : null } });

test('jogador: uma consulta serve para todas as linhas, e tem de ser o mesmo jogador', () => {
  const pontos = [22, 25, 19, 24, 21, 12, 23, 20, 26, 10], x = e({ conta: 'points', alvo: 'jogador', jogador: 'Norman Powell', sigla: 'CHI', linha: 17.5, odd: 1.85, justa: { odd: 1.9, fonte: 'x' } }), j = jogo([], 'basquete');
  const c = conferir(j, x, nba('Norman Powell', pontos))!;
  assert.deepEqual(c.bateu, [8, 10]); assert.equal(c.vale, true);
  assert.deepEqual(conferir(j, { ...x, conta: 'pra', linha: 25.5 }, nba('Norman Powell', pontos))!.bateu, [8, 10]);
  assert.equal(conferir(j, x, nba('Dwight Powell', pontos)), null, 'outro Powell');
  assert.equal(conferir(j, x, nba('Norman Powell', pontos, 'Out')), null, 'fora do jogo');
  assert.match(conferir(j, x, nba('Norman Powell', pontos, 'Questionable'))!.avisos[0], /dúvida/);
  const p = pedidosDeJogador(jogo(['A Um', 'B Dois', 'C Tres', 'D Quatro', 'D Quatro'].map((n, i) => ({ ...x, jogador: n, linha: i + 0.5 })), 'basquete'));
  assert.deepEqual(p.map(y => y.jogador), ['D Quatro', 'A Um', 'B Dois']);
});

test('o pedido do jogo vai em Brasília e sem mercado', () => {
  assert.deepEqual(pedidoDoJogo(jogo()), { event: 'Schalke 04 x Hull', betType: '', sport: 'Futebol', kickoff: '2027-01-02T22:00', day: '2027-01-02' });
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
  const d = dados(vezes(9, g(2, 1), g(0, 0))), j = [jogo([e({ odd: 1.6 }), e({ conta: 'escanteios', linha: 8.5, odd: 1.55 })])];
  const sem = montarLista(j, () => d, null), ruim = historicoDoMes(Array(40).fill(aposta({ status: 'lost' })), new Date('2027-01-02T11:00:00Z')), com = montarLista(j, () => d, ruim);
  assert.deepEqual(new Set(sem.boas.map(s => s.entrada.id)), new Set(com.boas.map(s => s.entrada.id)));
  assert.equal(com.boas.at(-1)!.entrada.conta, 'escanteios');
});

test('linhas vizinhas viram uma, e no máximo três por jogo', () => {
  const d = dados(vezes(10, g(3, 2, 6), g(3, 2, 6)));
  const j = jogo([1.5, 2.5, 3.5].map(linha => e({ linha, odd: 1.5 + linha / 10 })).concat(e({ alvo: 'casa', linha: 1.5 }), e({ alvo: 'fora', linha: 1.5 }), e({ conta: 'escanteios', linha: 8.5 }), e({ alvo: 'ambas', linha: 0.5 })));
  const { boas } = montarLista([j], () => d, null);
  assert.ok(boas.length <= 3); assert.equal(new Set(boas.map(s => `${s.entrada.conta}${s.entrada.alvo}`)).size, boas.length);
});
