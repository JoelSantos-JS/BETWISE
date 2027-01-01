'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarJusto, alvoDaOferta, justaNaJogada7, semMargem } = require('../lib/justo');
const { criarVigia, TODAS } = require('../lib/superodds');

const H = 3600e3, t0 = Date.parse('2027-01-01T12:00:00Z');
const oferta = (esporteId, jogo, escolha, mercado, extra = {}) => ({ id: '1', eventoId: 7, esporteId, jogo, inicio: t0 + 5 * H, pernas: [{ escolha, mercado }], base: 1.87, odd: 1.93, oddId: 11, novaEm: null, casa: 'br365', ...extra });
const spurs = (extra) => oferta(67, 'Washington Wizards x San Antonio Spurs', 'Mais de 115,5', '2 Pontos Totais (incluindo Prorrogação)', extra);
const mercado = (name, line, mais, menos, x = {}) => ({ name, selections: [{ name: 'Mais de', line, price: mais, ...x }, { name: 'Menos de', line, price: menos }] });
const perto = (a, b) => assert.ok(Math.abs(a - b) < 0.006, `${a} ≠ ${b}`);
const lista = { matches: [{ id: 50, start: new Date(t0 + 5 * H).toISOString(), teams: { home: { name: 'San Antonio Spurs' }, away: { name: 'Washington Wizards' } } }] };

test('odd justa tira a margem dos dois lados e recusa conta que não fecha', () => {
  perto(semMargem(1.87, [1.85]), 1.87 * (1 / 1.87 + 1 / 1.85));
  assert.equal(semMargem(2.2, [2.2]), null, 'soma abaixo de 100%: falta resultado');
  assert.equal(semMargem(1.4, [1.6]), null, 'margem grande demais');
});
test('a oferta vira mercado, lado e linha; o "2" da casa é o segundo time', () => {
  assert.deepEqual(alvoDaOferta(spurs()), { lado: 'mais', linha: 115.5, tipo: 'pontosTime', time: 'San Antonio Spurs' });
  assert.deepEqual(alvoDaOferta(oferta(67, 'A x B', 'LeBron James (PHI) mais 17,5', 'Pts-Reb-Ast (incluindo Prorrogação)')), { lado: 'mais', linha: 17.5, tipo: 'jogador', jogador: 'lebron james', partes: 'pts+reb+ast' });
  assert.equal(alvoDaOferta(oferta(66, 'A x B', 'Não', 'Ambos os tempos mais de 0,5')), null);
  assert.equal(alvoDaOferta({ ...spurs(), pernas: [spurs().pernas[0], spurs().pernas[0]] }), null, 'combinada');
});
test('mercado de período, parcela desconhecida e nome abreviado não entram', () => {
  assert.equal(alvoDaOferta(oferta(66, 'A x B', 'Mais de 1,5', 'Total de gols (1º tempo)')), null);
  assert.equal(alvoDaOferta(oferta(67, 'A x B', 'J. Williams (OKC) mais 15,5', 'Pontos')), null);
  for (const m of ['Pontos + turnovers', 'Pontos no 1º Quarto']) assert.equal(alvoDaOferta(oferta(67, 'A x B', 'Jalen Williams (OKC) mais 15,5', m)), null, m);
  const partes = m => alvoDaOferta(oferta(67, 'A x B', 'Jalen Williams (OKC) mais 15,5', m)).partes;
  assert.equal(partes('Pontos + cestas de 3'), 'pts+tres'); assert.equal(partes('Cestas de 3 pontos'), 'tres'); assert.equal(partes('Pontos e Rebotes (incluindo Prorrogação)'), 'pts+reb');
  const a = alvoDaOferta(oferta(67, 'A x B', 'Jalen Williams (OKC) mais 25,5', 'Pts-Reb-Ast'));
  perto(justaNaJogada7(a, { odds: { x: [mercado('Jalen Williams (Thunder) Pontos, assistências e ressaltos', 25.5, 1.9, 1.9)] } }), 2);
});
test('na Jogada7 só vale a mesma linha, do mesmo mercado, com os dois lados abertos', () => {
  const alvo = alvoDaOferta(spurs());
  const nome = 'Total de pontos da San Antonio Spurs';
  perto(justaNaJogada7(alvo, { odds: { a: [mercado(nome, 114.5, 1.5, 2.5), mercado(nome, 115.5, 1.9, 1.9)] } }), 2);
  assert.equal(justaNaJogada7(alvo, { odds: { a: [mercado('Total de pontos', 115.5, 1.9, 1.9), mercado('Total de pontos da Washington Wizards', 115.5, 1.9, 1.9)] } }), null);
  assert.equal(justaNaJogada7(alvo, { odds: { a: [mercado(nome, 115.5, 1.9, 1.9, { suspended: true })] } }), null);
  const lebron = alvoDaOferta(oferta(67, 'A x B', 'LeBron James (PHI) mais 5,5', 'Pontos'));
  assert.equal(justaNaJogada7(lebron, { odds: { a: [mercado('LeBron James (76ers) Pontos no 1º Quarto', 5.5, 1.9, 1.9), mercado('LeBron James (1º tempo) Pontos', 5.5, 1.9, 1.9), mercado('LeBron James (76ers) Pontos e assistências', 5.5, 1.9, 1.9)] } }), null);
});
test('com duas fontes vale a mais exigente, mesmo com os times trocados de lado na Jogada7', async () => {
  const pedidos = [];
  const buscar = async u => { pedidos.push(u); return /matches\/50/.test(u) ? { teams: lista.matches[0].teams, odds: { a: [mercado('Total de pontos da San Antonio Spurs', 115.5, 1.9, 1.9)] } } : lista; };
  const j = criarJusto({ buscar, agora: () => t0, contrario: async () => ({ odd: 1.87, lados: [1.82], casaNome: '99play' }) });
  const o = spurs(); assert.equal(j.de(o), null, 'antes da leitura não inventa');
  await j.atualizar([o]);
  const v = j.de(o);
  perto(v.odd, 1 + 1.87 / 1.82); assert.equal(v.fonte, '99play'); assert.equal(v.fontes, 2);
  perto(v.valor, (1.93 / v.odd - 1) * 100);
  await j.atualizar([o]); assert.equal(pedidos.length, 2, 'não relê antes da hora');
  assert.equal(j.de({ ...o, base: 1.7 }), null, 'o preço do jogo mudou: a conta velha não serve');
});
test('um jogo por vez, lançamento na frente, e a mesma aposta em várias casas pede uma vez só', async () => {
  const lidos = [], j = criarJusto({ buscar: async () => ({ matches: [] }), agora: () => t0, contrario: async i => { lidos.push(i.eventoId); return null; } });
  const itens = [spurs(), spurs({ casa: '99play' }), spurs({ eventoId: 8, novaEm: t0 })];
  assert.equal(await j.atualizar(itens), 1); assert.deepEqual(lidos, [8]);
  await j.atualizar(itens); assert.deepEqual(lidos, [8, 7]);
  assert.equal(await j.atualizar(itens), 0, 'sem preço: espera antes de tentar de novo');
});
test('conta velha some, e recusa da Jogada7 pausa só ela', async () => {
  let t = t0, pedidos = 0, casa = { odd: 1.87, lados: [1.82], casaNome: '99play' };
  const j = criarJusto({ buscar: async () => { pedidos++; throw new Error('HTTP 429'); }, agora: () => t, contrario: async () => casa });
  const o = spurs(), b = spurs({ eventoId: 8 });
  await j.atualizar([o, b]); await j.atualizar([o, b]);
  assert.equal(pedidos, 1); assert.equal(j.de(b).fonte, '99play');
  casa = null; t += 31 * 60e3; await j.atualizar([o, b]); assert.ok(j.de(o) || j.de(b), 'falhou a releitura: a conta ainda vale até 45 min');
  t += 15 * 60e3; assert.equal(j.de(o), null); assert.equal(j.de(b), null);
});
test('pausa que chega durante a lista da NBA segura o pedido do jogo', async () => {
  let pausada = false; const pedidos = [];
  const j = criarJusto({ buscar: async u => { pedidos.push(u); pausada = true; return lista; }, agora: () => t0, emPausa: () => pausada });
  await j.atualizar([spurs()]); assert.equal(pedidos.length, 1);
});
test('a casa parceira em calma não recebe o pedido do valor justo', async () => {
  let calma = 0; const pedidos = [];
  const evento = { data: { event: { markets: [{ name: 'Total', odds: [{ id: 11, label: 'Mais de 1,5', typeId: 1, price: 1.9, status: 0 }, { id: 12, label: 'Menos de 1,5', typeId: 2, price: 1.85, status: 0 }] }] } } };
  const v = criarVigia({ casas: TODAS, avisar: false, agora: () => t0, buscar: async u => { pedidos.push(u); return evento; }, pausaDaCasa: () => calma });
  const r = await v.precoDosDoisLados(spurs());
  assert.deepEqual(r, { odd: 1.9, lados: [1.85], casaNome: '99play' }); assert.match(pedidos[0], /99play.*events\/7/);
  await v.precoDosDoisLados(spurs()); assert.equal(pedidos.length, 1, 'usa a leitura recente');
  calma = t0 + 60e3; await assert.rejects(v.precoDosDoisLados(spurs({ eventoId: 9 }))); assert.equal(pedidos.length, 1);
});
