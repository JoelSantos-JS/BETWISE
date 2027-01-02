'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { lerJogadores, contaDe, comJogadores } = require('../lib/jogadores');
const { montarSugestoes } = require('../lib/sugestoes');
const { lerMercados } = require('../lib/mercados');
const { criarEstante } = require('../lib/estante');
const { responder } = require('../lib/api');
const { responderExemplo } = require('../exemplo/fonte');

const t0 = Date.parse('2027-01-02T12:00:00Z'), H = 3600e3, inicio = new Date(t0 + 5 * H).toISOString();
const s = (rotulo, odd, linha = null, aberta = true) => ({ rotulo, odd, linha, aberta });
const ev = (casa, mercados, x = {}) => ({ id: `${casa}:1`, casa, chave: 'k', nome: 'Hull x Leeds', mandante: 'Hull', visitante: 'Leeds', liga: 'L', inicio, lido: t0, odds: {}, mercados, ...x });
const fut = m => lerMercados(m, { esporte: 'futebol', mandante: 'Hull', visitante: 'Leeds' });
const mm = (nome, l, a, b) => ({ nome, selecoes: [s(`Mais de ${l}`, a), s(`Menos de ${l}`, b)] });
const um = (eventos, x = {}) => montarSugestoes([{ esporte: 'futebol', eventos, ...x }], { agora: t0 });

test('mercado de jogador: só a conta do jogo inteiro, com todos os pedaços conhecidos', () => {
  const certos = { 'Pontos (incluindo Prorrogação)': 'points', 'Pts-Reb (incluindo Prorrogação)': 'pr', 'Pts-Reb-Ast (incluindo Prorrogação)': 'pra', 'Reb.-Ast (incluindo Prorrogação)': 'ra',
    '3pt conseguidos (incluindo Prorrogação)': 'threes', 'Bloqueios Mais de/Menos de (incluindo Prorrogação)': 'blocks', 'Pontos, assistências e rebotes': 'pra', 'Roubos de bola': 'steals' };
  for (const [n, c] of Object.entries(certos)) assert.equal(contaDe(n), c, n);
  for (const n of ['1º Quarto - Assistências Mais de/Menos de', 'Pontos no 1º tempo', 'Pontos e turnovers', 'Duplo-duplo', 'Vencedor (incluindo Prorrogação)', 'Total de pontos', '']) assert.equal(contaDe(n), null, n);
});

test('linha de jogador nos dois formatos de casa; dado estranho fica de fora', () => {
  const v2 = lerJogadores([{ nome: 'Pontos (incluindo Prorrogação)', selecoes: [s('Norman Powell (CHI) mais 17,5', 1.8), s('Norman Powell (CHI) menos 17,5', 1.95), s('J. Williams (OKC) mais 20,5', 1.9), s('Coby White (CHI) mais 20', 1.9), s('Josh Giddey (CHI) mais 15,5', 1.9, null, false)] }]);
  assert.deepEqual(v2.map(x => [x.jogador, x.sigla, x.conta, x.lado, x.linha, x.odd]), [['Norman Powell', 'CHI', 'points', 'acima', 17.5, 1.8], ['Norman Powell', 'CHI', 'points', 'abaixo', 17.5, 1.95]]);
  const matches = lerJogadores([{ nome: 'Norman Powell (CHI) Pontos', selecoes: [s('Mais de', 1.8, 17.5), s('Menos de', 1.95, 17.5)] }]);
  assert.deepEqual(matches.map(x => [x.jogador, x.conta, x.lado, x.linha]), [['Norman Powell', 'points', 'acima', 17.5], ['Norman Powell', 'points', 'abaixo', 17.5]]);
  assert.equal(lerJogadores([{ nome: 'Pontos', selecoes: [s('Norman Powell (CHI) mais 17,5', 2.4), s('Norman Powell (CHI) menos 17,5', 2.4)] }]).length, 0, 'os dois lados não fecham');
  assert.equal(lerJogadores([{ nome: 'Pontos', selecoes: [s('Norman Powell (CHI) mais 17,5', 1.8), s('Norman Powell (CHI) mais 17,5', 2.1)] }]).length, 0, 'dois preços');
});

test('a estante continua igual e guarda os jogadores por 6 minutos', () => {
  let agora = t0;
  const e = comJogadores(criarEstante({ agora: () => agora }), { agora: () => agora });
  const pagina = { sportId: 67, startDate: inicio, category: 'EUA', championship: 'NBA', competitors: [{ name: 'Chicago Bulls' }, { name: 'Miami Heat' }], markets: [
    { name: 'Pontos totais (incluindo Prorrogação)', odds: [{ label: 'Mais de 220,5', price: 1.9 }, { label: 'Menos de 220,5', price: 1.9 }] },
    { name: 'Pontos (incluindo Prorrogação)', odds: [{ label: 'Norman Powell (CHI) mais 17,5', price: 1.8 }, { label: 'Norman Powell (CHI) menos 17,5', price: 1.95 }] }] };
  e.doV2('99play', 5, pagina);
  assert.equal(e.validas().length, 1); assert.equal(e.validas()[0].mercados.length, 1, 'jogador não entra nas surebets');
  assert.equal(e.jogadores('99play:5').linhas.length, 2);
  e.doV2('99play', 5, { ...pagina, markets: pagina.markets.slice(0, 1) }, {}, true);
  assert.equal(e.jogadores('99play:5').linhas.length, 2, 'item de lista não apaga o que veio da página');
  const [j] = montarSugestoes(e.grupos([]), { agora, jogadores: e.jogadores });
  assert.equal(j.esporte, 'basquete');
  assert.deepEqual(j.entradas.map(x => x.alvo).sort(), ['jogador', 'jogador', 'jogo', 'jogo']);
  agora += 7 * 60e3; assert.equal(e.jogadores('99play:5'), null);
});

test('melhor odd de cada aposta, com a odd justa das outras casas', () => {
  const [j] = um([ev('99play', fut([mm('Total de gols', '2,5', 2.1, 1.75)])), ev('jogada7', fut([mm('Total de gols', '2,5', 1.9, 1.9)])), ev('br365', fut([mm('Total de gols', '2,5', 2.1, 1.75)]))]);
  const mais = j.entradas.find(x => x.id === 'gols|jogo|jogo||acima|2.5');
  assert.equal(mais.odd, 2.1); assert.equal(mais.casa, '99play'); assert.deepEqual(mais.iguais, ['br365']);
  assert.equal(mais.justa.casa, 'jogada7'); assert.ok(Math.abs(mais.justa.odd - 2) < 1e-9);
  const so = um([ev('99play', fut([mm('Total de gols', '2,5', 2.1, 1.75)]))])[0].entradas[0];
  assert.equal(so.justa.casa, '99play', 'sem outra casa, fica a própria');
  assert.equal(um([ev('99play', fut([{ nome: 'Total de gols', selecoes: [s('Mais de 2,5', 2.1)] }]))])[0].entradas[0].justa, null, 'um lado só não tem odd justa');
});

test('resultado usa os três lados das odds comuns', () => {
  const [j] = um([ev('99play', [], { odds: { 1: { pa: 2, sem_pa: 1.95 }, X: { sem_pa: 3.6 }, 2: { sem_pa: 4 } } })]);
  assert.deepEqual(j.entradas.map(x => [x.lado, x.linha, x.odd, x.pa]), [['acima', 0.5, 2, true]], 'visitante a 4,00 passa do limite e empate não entra');
  assert.ok(j.entradas[0].justa.odd > 2);
});

test('fica de fora o que não dá para conferir sem dúvida', () => {
  const m = fut([mm('Total de Faltas', '24,5', 1.9, 1.9), mm('Total cartões', '4,5', 1.9, 1.9), mm('Total de chutes', '20,5', 1.9, 1.9), mm('Total de gols', '2', 1.9, 1.9), mm('Total de gols', '0,5', 1.05, 9), mm('Total de escanteios', '9,5', 1.9, 1.9)]);
  assert.deepEqual([...new Set(um([ev('99play', m)])[0].entradas.map(x => x.conta))], ['escanteios']);
  assert.equal(um([ev('99play', m, { inicio: new Date(t0 - H).toISOString() })]).length, 0, 'jogo que começou');
  assert.equal(um([ev('99play', m, { inicio: new Date(t0 + 40 * H).toISOString() })]).length, 0, 'longe demais');
  assert.equal(um([ev('99play', m)], { esporte: 'tenis' }).length, 0, 'esporte sem regra não aparece');
  const nba = lerMercados([mm('Total de pontos (sem prorrogação)', '220,5', 1.9, 1.9)], { esporte: 'basquete', mandante: 'Chicago Bulls', visitante: 'Miami Heat' });
  assert.equal(nba.length, 1); assert.equal(um([ev('99play', nba)], { esporte: 'basquete' }).length, 0, 'só tempo normal: outra conta');
});

test('a rota responde com casa, link e sem quebrar quando a fonte não tem jogadores', () => {
  const agora = Date.now(), e = ev('99play', fut([mm('Total de gols', '2,5', 2.1, 1.75)]), { inicio: new Date(agora + H).toISOString(), lido: agora });
  const fonte = { eventos: () => [e], grupos: () => [{ esporte: 'futebol', eventos: [e] }], relatorio: () => ({ atualizado: new Date().toISOString(), relatorio: [] }), casas: () => require('../casas.json').casas, superodds: () => ({ itens: [], casas: [] }) };
  const r = responder('/api/v1/sugestoes', new URLSearchParams(), fonte);
  assert.equal(r.status, 200); const x = r.corpo.jogos[0].entradas[0];
  assert.equal(x.casaNome, '99play'); assert.match(x.link, /^https:\/\/99play/); assert.equal(x.eventoId, undefined); assert.equal(x.justa.fonte, '99play');
  assert.deepEqual(responder('/api/v1/sugestoes', new URLSearchParams(), { ...fonte, grupos: undefined }).corpo.jogos, []);
  const ex = responderExemplo('/api/v1/sugestoes').corpo;
  assert.equal(ex.exemplo, true); assert.ok(ex.inventado.apostas.length); assert.ok(ex.jogos.every(j => ex.inventado.dados[j.id]));
});

test('a odd de cada casa vai junto quando serve para dupla ou tripla', () => {
  const casas = [['99play', 1.45, 2.8], ['jogada7', 1.4, 3.0], ['br365', 1.3, 3.0]].map(([c, a, b]) => ev(c, fut([mm('Total de gols', '1,5', a, b)])));
  const mais = um(casas)[0].entradas.find(x => x.id === 'gols|jogo|jogo||acima|1.5');
  assert.deepEqual(mais.porCasa, [['99play', 1.45, false], ['jogada7', 1.4, false]], 'a 1,30 está longe demais da justa');
  assert.ok(um([ev('99play', fut([mm('Total de gols', '2,5', 2.1, 1.75)]))])[0].entradas.find(x => x.odd === 2.1).porCasa.length === 0);
});
