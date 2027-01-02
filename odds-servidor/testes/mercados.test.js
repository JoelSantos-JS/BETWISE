'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { lerMercado, lerMercados, entenderNome, brutosV2, brutosMatches, virar } = require('../lib/mercados');
const { retorno, paresDoJogo, montarPares } = require('../lib/pares');
const { criarEstante, criarLeitor, timeDaNba } = require('../lib/estante');
const { extrairV2, extrairMatches } = require('../lib/adaptadores');
const { unificar, comoNaCasa } = require('../lib/times');
const { responder } = require('../lib/api');

const H = 3600e3, t0 = Date.parse('2027-01-02T12:00:00Z'), inicio = new Date(t0 + 5 * H).toISOString();
const T = ['Hull', 'Leeds'], N = ['Los Angeles Lakers', 'Houston Rockets'];
const s = (rotulo, odd, linha = null, aberta = true) => ({ rotulo, odd, linha, aberta });
const fut = (nome, selecoes, times = T) => lerMercado({ esporte: 'futebol', nome, selecoes, times });
const bas = (nome, selecoes, times = N) => lerMercado({ esporte: 'basquete', nome, selecoes, times });
const casas = { '99play': { formato: 'v2' }, br365: { formato: 'v2' }, jogada7: { formato: 'matches' }, recsports: { formato: 'recsports' } };
const ev = (casa, mercados, x = {}) => ({ id: `${casa}:1`, casa, chave: 'k', nome: 'Hull x Leeds', mandante: 'Hull', visitante: 'Leeds', liga: 'L', inicio, lido: t0, odds: {}, mercados, ...x });
const mais = (l, a, b) => [s(`Mais de ${String(l).replace('.', ',')}`, a), s(`Menos de ${String(l).replace('.', ',')}`, b)];
const perto = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) < d, `${a} ≠ ${b}`);

test('nomes de mercado das casas viram a mesma conta, e o que não é conhecido fica de fora', () => {
  const e = (n, esp = 'futebol', t = T) => { const r = entenderNome(n, esp, t); return r && `${r.conta}|${r.alvo}|${r.periodo}|${r.prorrogacao || ''}|${r.forma}`; };
  for (const n of ['Total de gols', 'Total de gols no jogo', 'Total de gols asiático', 'Total de Gols Mais de/Menos de']) assert.equal(e(n), 'gols|jogo|jogo||total', n);
  assert.equal(e('1º tempo - total de gols'), 'gols|jogo|1t||total'); assert.equal(e('Total de gols (1º tempo)'), 'gols|jogo|1t||total');
  assert.equal(e('Hull - Total de Gols'), 'gols|casa|jogo||total'); assert.equal(e('Total de gols: Leeds'), 'gols|fora|jogo||total');
  assert.equal(e('Total de escanteios'), 'escanteios|jogo|jogo||total'); assert.equal(e('Leeds - Total de escanteios'), 'escanteios|fora|jogo||total');
  assert.equal(e('Total de Faltas'), 'faltas|jogo|jogo||total'); assert.equal(e('Total cartões'), 'cartoes|jogo|jogo||total');
  assert.equal(e('Total de cartões amarelos'), 'amarelos|jogo|jogo||total'); assert.equal(e('Total de pontos de cartões'), 'pontos_cartao|jogo|jogo||total');
  assert.equal(e('Total (mais/menos) Chutes Hull'), 'chutes|casa|jogo||total'); assert.equal(e('1X2 Totais chutes'), 'chutes|saldo|jogo||vencedor');
  assert.equal(e('Vencedor do encontro'), 'gols|saldo|jogo||vencedor'); assert.equal(e('Ambas as equipes marcam'), 'gols|ambas|jogo||simnao');
  assert.equal(e('Total de pontos', 'basquete', N), 'pontos|jogo|jogo||total'); assert.equal(e('Pontos totais (incluindo Prorrogação)', 'basquete', N), 'pontos|jogo|jogo|com|total');
  assert.equal(e('2 Pontos Totais (incluindo Prorrogação)', 'basquete', N), 'pontos|fora|jogo|com|total'); assert.equal(e('Total de pontos da Houston Rockets', 'basquete', N), 'pontos|fora|jogo||total');
  assert.equal(e('Handicap (incluindo Prorrogação)', 'basquete', N), 'pontos|saldo|jogo|com|handicap'); assert.equal(e('1º Quarto - Total de pontos', 'basquete', N), 'pontos|jogo|1q||total');
  for (const n of ['Empate e mais de 1,5', '1x2 e total', 'Resultado Correto', 'Total de gols e ambas marcam', 'Chutes a Gol - Erling Haaland (MNC)', 'Jogador - Kenny Tete (FUL) Total de Chutes', '1 para vencer ambos tempos',
    'Total de gols até 30 minutos', 'Total de gols - Chelsea', 'Próximo gol', 'Total de gols exato', 'Handicap europeu', 'Gols ímpar/par', 'Corrida para 5 escanteios']) assert.equal(e(n), null, n);
  for (const n of ['Pontos', 'Pontos (incluindo Prorrogação)']) assert.equal(bas(n, [s('Norman Powell (CHI) mais 17,5', 1.8), s('Norman Powell (CHI) menos 17,5', 1.9)]), null, 'pontos de jogador');
});

test('linha inteira só vale com os dois lados; lado que não fecha derruba a linha', () => {
  assert.deepEqual(fut('Total de gols', mais(2.5, 1.9, 1.9))[0].escolhas.map(e => [e.lado, e.linha, e.odd]), [['acima', 2.5, 1.9], ['abaixo', 2.5, 1.9]]);
  assert.equal(fut('Total de gols', [s('Mais de 2', 1.5)]), null);
  assert.equal(fut('Total de gols', mais(2, 1.6, 3.6)), null, '"exatamente 2" existe: soma menos de 100%');
  assert.equal(fut('Total de gols', mais(2.5, 2.3, 2.3)), null);
  assert.equal(fut('Total de gols', [s('Mais de 2,5', 1.9)])[0].escolhas.length, 1, 'meia linha de um lado só pode');
  assert.equal(fut('Total de gols', [s('Mais de 2,5', 1.9, null, false), s('Menos de 2,5', 1.9)])[0].escolhas.length, 1, 'suspensa não entra');
  assert.equal(fut('Total de gols', [...mais(2.5, 1.9, 1.9), ...mais(3.5, 1.3, 3.4)]), null, 'linha maior pagando menos: mercados misturados');
  assert.equal(fut('Total de gols', [s('Mais de', 1.9, 2.5), s('Menos de', 1.9, 2.5)])[0].escolhas[0].linha, 2.5, 'linha num campo separado');
  assert.equal(fut('Total de gols', [s('Mais de 2,5', 1.9, 3.5)]), null, 'rótulo e campo discordam');
});

test('handicap: sinal de quem aposta ou sempre do mandante, e com empate não entra', () => {
  const l = m => m[0].escolhas.map(e => [e.lado, e.linha, e.odd]);
  const certo = [['acima', -1.5, 1.22], ['acima', 1.5, 5.6], ['abaixo', -1.5, 3.6], ['abaixo', 1.5, 1.08]].sort();
  assert.deepEqual(l(fut('Handicap', [s('Hull (+1,5)', 1.22), s('Hull (-1,5)', 5.6), s('Leeds (-1,5)', 3.6), s('Leeds (+1,5)', 1.08)])).sort(), certo);
  assert.deepEqual(l(bas('Handicap', [s(N[0], 1.9, -4.5), s(N[1], 1.9, 4.5)])).sort(), [['abaixo', 4.5, 1.9], ['acima', 4.5, 1.9]]);
  assert.deepEqual(l(bas('Handicap', [s(N[0], 1.9, -4.5), s(N[1], 1.9, -4.5)])).sort(), [['abaixo', 4.5, 1.9], ['acima', 4.5, 1.9]], 'casa que repete o número do mandante');
  assert.equal(fut('Handicap', [s('Hull (-1)', 3), s('Empate (-1)', 3.5), s('Leeds (+1)', 2)]), null);
  assert.equal(fut('Handicap', [s('Hull (-1,5)', 3)]), null, 'um lado só não dá para conferir');
});

test('cada aposta devolve o certo em cada resultado, também nas linhas de ,25 e ,75', () => {
  const a = (linha, n) => retorno({ lado: 'acima', linha, odd: 2 }, n), b = (linha, n) => retorno({ lado: 'abaixo', linha, odd: 2 }, n);
  assert.deepEqual([a(2.5, 2), a(2.5, 3), a(2, 2), a(2.25, 2), a(2.75, 3)], [0, 2, 1, 0.5, 1.5]);
  assert.deepEqual([b(2.5, 2), b(2, 2), b(2.25, 2), b(2.75, 3), b(-0.5, -1)], [2, 1, 1.5, 0.5, 2]);
});

test('gols, escanteios e faltas: fecha surebet entre duas casas e nunca com uma só', () => {
  for (const nome of ['Total de gols', 'Total de escanteios']) {
    const r = paresDoJogo([ev('99play', fut(nome, mais(2.5, 2.1, 1.75))), ev('jogada7', fut(nome, mais(2.5, 1.8, 2.05)))], casas);
    assert.equal(r.length, 1); assert.equal(r[0].tipo, 'surebet'); assert.equal(r[0].conferir, null);
    perto(r[0].roi, (1 / (1 / 2.1 + 1 / 2.05) - 1) * 100); assert.deepEqual(r[0].pernas.map(p => [p.casa, p.escolha]), [['99play', 'Mais de 2,5'], ['jogada7', 'Menos de 2,5']]);
  }
  assert.deepEqual(paresDoJogo([ev('99play', fut('Total de gols', mais(2.5, 2.1, 1.75)))], casas), []);
  assert.deepEqual(paresDoJogo([ev('99play', fut('Total de gols', mais(2.5, 2.1, 1.75))), ev('jogada7', fut('Total de gols (1º tempo)', mais(2.5, 1.8, 2.05)))], casas), [], 'períodos diferentes');
  assert.deepEqual(paresDoJogo([ev('99play', fut('Hull - Total de gols', mais(2.5, 2.1, 1.75))), ev('jogada7', fut('Total de gols', mais(2.5, 1.8, 2.05)))], casas), [], 'total do time com total do jogo');
});

test('basquete do exemplo do Joel: mais de 220 numa casa e menos de 227 na outra', () => {
  const jogo = (x, y) => paresDoJogo([ev('99play', bas(`Total de pontos${x}`, mais(220, 1.87, 1.93)), { nome: 'LA x HOU' }), ev('br365', bas(`Total de pontos${y}`, mais(227, 1.95, 1.85)))], casas, 'basquete');
  const [p] = jogo(' (incluindo Prorrogação)', ' (incluindo Prorrogação)');
  assert.equal(p.tipo, 'intervalo'); assert.equal(p.conferir, null);
  assert.deepEqual(p.cenarios.map(c => c.quando), ['Até 219 pontos', 'Exatos 220 pontos', '221 a 226 pontos', 'Exatos 227 pontos', '228 pontos ou mais']);
  const S = 1 / 1.87 + 1 / 1.85, l = p.cenarios.map(c => c.lucro);
  perto(l[0], (1 / S - 1) * 100); perto(l[4], l[0]); perto(l[2], (2 / S - 1) * 100); assert.ok(l[1] > 40 && l[1] < 60, 'um ganha e o outro devolve');
  perto(p.roi, l[0]); assert.ok(p.roi < 0, 'o número principal é o que se perde fora do meio'); perto(p.empata, -l[0] / (l[2] - l[0]) * 100);
  // Ao contrário (mais de 227 e menos de 220) existe um buraco: nunca aparece
  assert.ok(!p.pernas.some(x => x.escolha === 'Mais de 227'));
  assert.match(jogo(' (incluindo Prorrogação)', '')[0].conferir, /prorrogação/);
  assert.deepEqual(jogo(' (incluindo Prorrogação)', ' (sem prorrogação)'), [], 'regras diferentes nunca cruzam');
});

test('regra desconhecida vai para conferir; com a regra anotada nas duas casas, cruza ou some', () => {
  const g = [{ esporte: 'futebol', eventos: [ev('99play', fut('Total cartões', mais(4.5, 2.1, 1.75))), ev('jogada7', fut('Total de cartões', mais(4.5, 1.8, 2.05)))] }];
  const r = montarPares(g, casas); assert.equal(r.surebets.length, 0); assert.equal(r.conferir.length, 1); assert.match(r.conferir[0].conferir, /cartões/);
  const com = (a, b) => montarPares(g, { ...casas, '99play': { formato: 'v2', regras: { cartoes: a } }, jogada7: { formato: 'matches', regras: { cartoes: b } } });
  assert.equal(com('vermelho vale 1', 'vermelho vale 1').surebets.length, 1);
  const d = com('vermelho vale 1', 'vermelho vale 2'); assert.equal(d.surebets.length + d.conferir.length, 0);
  assert.deepEqual(paresDoJogo([ev('99play', fut('Total cartões', mais(4.5, 2.1, 1.75))), ev('jogada7', fut('Total de pontos de cartões', mais(4.5, 1.8, 2.05)))], casas), []);
  const mesmo = montarPares([{ esporte: 'futebol', eventos: [ev('99play', fut('Total cartões', mais(4.5, 2.1, 1.75))), ev('br365', fut('Total cartões', mais(4.5, 1.8, 2.05)))] }], casas);
  assert.equal(mesmo.surebets.length, 1, 'mesmo fornecedor, mesma regra');
});

test('linha igual e inteira: a surebet avisa que o número exato devolve', () => {
  const [p] = paresDoJogo([ev('99play', fut('Total de gols asiático', mais(3, 2.1, 1.75))), ev('jogada7', fut('Total de gols asiático', mais(3, 1.8, 2.05)))], casas);
  assert.equal(p.tipo, 'surebet'); assert.equal(p.devolve, true); perto(p.cenarios[1].lucro, 0, 1e-6); assert.equal(p.cenarios[1].quando, 'Exatos 3 gols'); assert.ok(p.roi > 3);
});

test('resultado cruza com dupla chance e handicap', () => {
  const odds = (a, x, b) => ({ odds: { 1: { sem_pa: a }, X: { sem_pa: x }, 2: { sem_pa: b } } });
  const r = paresDoJogo([ev('99play', [], odds(2.2, 3.3, 3.4)), ev('jogada7', fut('Dupla chance', [s('1X', 1.3), s('12', 1.3), s('X2', 1.95)]))], casas);
  assert.deepEqual(r.map(p => p.pernas.map(x => x.escolha)), [['Hull vence', 'Leeds ou empate']]);
  const h = paresDoJogo([ev('99play', [], odds(2.2, 3.3, 3.4)), ev('jogada7', fut('Handicap', [s('Hull (-1,5)', 2.3), s('Leeds (+1,5)', 1.72)]))], casas).find(p => p.tipo === 'intervalo');
  assert.deepEqual(h.cenarios.map(c => c.quando), ['Empate ou Leeds vence', 'Hull vence por 1', 'Hull vence por 2 ou mais']); assert.ok(h.cenarios[1].lucro > 90);
});

// Confere a conta por força bruta, com milhares de pares sorteados: nenhum resultado pode dar menos que o anunciado
test('em pares sorteados, o pior resultado nunca é pior que o lucro mostrado', () => {
  let semente = 7, vistos = 0; const sorte = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 6000; i++) {
    const passo = [0.25, 0.5, 1][i % 3], l1 = Math.round(sorte() * 12) * passo + passo, l2 = Math.round(sorte() * 12) * passo + passo, saldo = i % 2;
    const m = (lado, linha, odd) => [{ chave: 'x', conta: 'gols', alvo: saldo ? 'saldo' : 'jogo', periodo: 'jogo', prorrogacao: null, forma: 'handicap', nome: 'x', escolhas: [{ lado, linha: saldo ? linha - 3 : linha, odd, rotulo: '' }] }];
    const oa = 1.3 + sorte() * 2, ob = 1.3 + sorte() * 2;
    for (const p of paresDoJogo([ev('99play', m('acima', l1, oa)), ev('jogada7', m('abaixo', l2, ob))], casas)) {
      vistos++;
      for (let n = saldo ? -15 : 0; n < 20; n++) {
        const volta = p.pernas[0].fracao * retorno({ lado: 'acima', linha: saldo ? l1 - 3 : l1, odd: oa }, n) + p.pernas[1].fracao * retorno({ lado: 'abaixo', linha: saldo ? l2 - 3 : l2, odd: ob }, n), lucro = (volta - 1) * 100;
        if (p.tipo === 'surebet') assert.ok(lucro >= -1e-9 && (p.devolve || lucro >= p.roi - 1e-9), `${l1} ${l2} ${n} ${lucro} ${p.roi}`);
        else assert.ok(lucro >= p.roi - 1e-9, `${l1} ${l2} ${n} ${lucro} ${p.roi}`);
      }
    }
  }
  assert.ok(vistos > 800, String(vistos));
});

test('times na ordem contrária: total do time, handicap e resultado trocam de lado e voltam', () => {
  const m = [...fut('Hull - Total de gols', mais(1.5, 2.1, 1.7)), ...fut('Handicap', [s('Hull (-1,5)', 3), s('Leeds (+1,5)', 1.4)])];
  const v = virar(m); assert.equal(v[0].alvo, 'fora'); assert.deepEqual(v[1].escolhas.map(e => [e.lado, e.linha]), [['abaixo', -1.5], ['acima', -1.5]]);
  assert.deepEqual(virar(v).map(x => x.escolhas), m.map(x => x.escolhas));
  const o = { 1: { sem_pa: 2 }, X: { sem_pa: 3 }, 2: { sem_pa: 4 } }, base = { liga: 'Inglaterra Premier League', inicio, odds: o };
  const dois = [{ ...base, id: 'a:1', casa: 'a', mandante: 'Hull', visitante: 'Leeds', mercados: m }, { ...base, id: 'b:1', casa: 'b', mandante: 'Hull', visitante: 'Leeds' }, { ...base, id: 'c:1', casa: 'c', mandante: 'Leeds', visitante: 'Hull', mercados: m }];
  const c = unificar(dois).find(e => e.casa === 'c'); assert.equal(c.invertido, true); assert.equal(c.mercados[0].alvo, 'fora');
  assert.deepEqual(comoNaCasa(c).mercados.map(x => x.escolhas), m.map(x => x.escolhas));
});

test('as listas que já são lidas hoje entregam os outros mercados sem pedido novo', () => {
  const o = (label, typeId, price, status = 0) => ({ label, typeId, price, status });
  const v2 = extrairV2({ data: { events: [{ id: 1, sportId: 66, startDate: inicio, category: 'Inglaterra', championship: 'Premier League', competitors: [{ name: 'Hull' }, { name: 'Leeds' }], markets: [
    { typeId: 1, name: 'Vencedor do encontro', odds: [o('Hull', 1, 2), o('Empate', 2, 3.3), o('Leeds', 3, 3.5)] }, { typeId: 18, name: 'Total de gols', odds: [o('Mais de 2,5', 12, 1.9), o('Menos de 2,5', 13, 1.9)] }] }] } }, '99play', t0)[0];
  assert.deepEqual(v2.mercados.map(m => m.chave), ['gols|jogo|jogo']);
  const c = (market, outcome, price) => ({ name: outcome, price, canonical: { market, outcome } });
  const ma = extrairMatches({ matches: [{ id: 2, sport: 'soccer', start: inicio, teams: { home: { name: 'Hull' }, away: { name: 'Leeds' } }, odds: { main: [{ name: 'Resultado final', selections: [c('1x2', 'home', 2), c('1x2', 'draw', 3), c('1x2', 'away', 4)] },
    { name: 'Total de gols no jogo', selections: [{ name: 'Mais de', line: 2.5, price: 1.8 }, { name: 'Menos de', line: 2.5, price: 2 }] }] } }] }, 'jogada7', t0)[0];
  assert.deepEqual(ma.mercados.map(m => m.chave), ['gols|jogo|jogo']);
});

test('páginas de NBA: junta "LA Lakers" com "Los Angeles Lakers", vira quem manda e vence em 6 minutos', () => {
  for (const [n, c] of [['LA Lakers', 'Los Angeles Lakers'], ['LA Clippers', 'Los Angeles Clippers'], ['76ers', 'Philadelphia 76ers'], ['Portland Trail Blazers', 'Portland Trail Blazers'], ['OKC Thunder', 'Oklahoma City Thunder'], ['Perth Kings', null], ['Real Madrid', null]]) assert.equal(timeDaNba(n), c, n);
  let agora = t0; const e = criarEstante({ agora: () => agora });
  const pagina = { sportId: 67, startDate: inicio, category: 'EUA', championship: 'NBA', competitors: [{ name: 'LA Lakers' }, { name: 'Houston Rockets' }], markets: [{ name: 'LA Lakers - Pontos totais (incluindo Prorrogação)', odds: [{ label: 'Mais de 110,5', price: 2.1, status: 0 }, { label: 'Menos de 110,5', price: 1.75, status: 0 }] }] };
  e.doV2('99play', 9, pagina); e.doV2('betaro', 9, { ...pagina, live: true });
  e.doMatches('jogada7', 50, { sport: 'basketball', start: inicio, country: 'EUA', competition: 'NBA', teams: { home: { name: 'Houston Rockets' }, away: { name: 'Los Angeles Lakers' } }, odds: { x: [{ name: 'Total de pontos da Los Angeles Lakers', selections: [{ name: 'Mais de', line: 110.5, price: 1.75 }, { name: 'Menos de', line: 110.5, price: 2.1 }] }] } });
  const g = e.grupos([]); assert.equal(g.length, 1); assert.equal(g[0].esporte, 'basquete'); assert.equal(g[0].eventos.length, 2);
  const r = montarPares(g, casas); assert.equal(r.conferir.length, 1, 'a Jogada7 não diz se conta a prorrogação');
  assert.equal(montarPares(g, { ...casas, jogada7: { formato: 'matches', regras: { prorrogacao: 'com' } } }).surebets.length, 1);
  assert.equal(e.grupos([], { fora: new Set(['jogada7']) })[0].eventos.length, 1);
  agora += 6 * 60e3 + 1; assert.equal(e.grupos([]).length, 0);
});

test('leitor: desligado não pede nada; ligado respeita o teto, não repete em 5 min e para na recusa', async () => {
  let agora = t0; const pedidos = [], estante = criarEstante({ agora: () => agora });
  const jogos = [1, 2, 3].flatMap(n => ['99play', 'jogada7'].map(casa => ({ id: `${casa}:${n}`, casa, chave: `k${n}`, mandante: 'Hull', visitante: 'Leeds', inicio: new Date(t0 + (n + 3) * H).toISOString() })));
  let conf = {}, falha = null, parada = false;
  const l = criarLeitor({ casas: () => [{ id: '99play', coleta: 'v2', base: 'https://a/api/v2', ...conf }, { id: 'jogada7', coleta: 'matches', base: 'https://b', ...conf }], estante, eventos: () => jogos, agora: () => agora, parada: () => parada, integracao: { '99play': 'x1' },
    buscar: async u => { pedidos.push(u); if (falha) throw new Error(falha); return { data: { event: { markets: [] } } }; } });
  const rodar = async min => { for (let i = 0; i < min * 20; i++) { await l.volta(); agora += 3000; } };
  await rodar(5); assert.equal(pedidos.length, 0);
  conf = { mercados: { porMinuto: 2 } }; await rodar(4);
  assert.deepEqual(pedidos.filter(u => u.startsWith('https://a')), [1, 2, 3].map(n => `https://a/api/v2/events/${n}?integration=x1`)); assert.equal(pedidos.length, 6, 'três jogos, uma vez em cada casa');
  parada = true; await rodar(10); assert.equal(pedidos.length, 6); parada = false;
  falha = 'HTTP 429'; await rodar(9); assert.equal(pedidos.length, 8, 'uma tentativa por casa e pausa de 10 min');
  falha = null; conf = { mercados: { porMinuto: 60 } }; pedidos.length = 0; agora = t0 + 40 * 60e3; await rodar(1); assert.equal(pedidos.length, 6);
});

test('a resposta do site traz os três grupos, as casas lidas e o link certo no basquete', () => {
  const e = [ev('99play', fut('Total de gols', mais(2.5, 2.1, 1.75)), { ligaId: 'premier-league' }), ev('jogada7', fut('Total de gols', mais(2.5, 1.8, 2.05)), { ligaId: 'premier-league' })];
  const b = [ev('99play', bas('Total de pontos (incluindo Prorrogação)', mais(220.5, 1.9, 1.9))), ev('br365', bas('Total de pontos (incluindo Prorrogação)', mais(226.5, 1.9, 1.9)))];
  const fonte = { eventos: () => e, casas: () => [{ id: '99play', nome: '99play', coleta: 'v2', formato: 'v2', site: 'https://99play.io' }, { id: 'br365', nome: 'BR365', coleta: 'v2', formato: 'v2', site: 'https://br365.xyz' }, { id: 'jogada7', nome: 'Jogada7', coleta: 'matches', formato: 'matches', site: 'https://jogada7.fun' }],
    relatorio: () => ({ atualizado: new Date().toISOString(), relatorio: [] }), superodds: () => ({}), grupos: x => [{ esporte: 'futebol', eventos: x }, { esporte: 'basquete', eventos: b }] };
  const { mercados, surebets } = responder('/api/v1/surebets', new URLSearchParams(), fonte).corpo;
  assert.equal(surebets.length, 0); assert.equal(mercados.surebets.length, 1); assert.equal(mercados.intervalos.length, 1);
  assert.match(mercados.intervalos[0].pernas[0].link, /#\/sport\/67\/event\/1$/); assert.match(mercados.surebets[0].pernas[0].link, /#\/sport\/66\/event\/1$/); assert.equal(mercados.surebets[0].liga, 'Premier League');
  assert.deepEqual(mercados.lidos.map(x => [x.casa, x.esporte, x.jogos, x.tipos]), [['99play', 'futebol', 1, ['gols']], ['jogada7', 'futebol', 1, ['gols']], ['99play', 'basquete', 1, ['pontos']], ['br365', 'basquete', 1, ['pontos']]]);
  assert.ok(JSON.stringify(brutosV2(null)) === '[]' && brutosMatches(null).length === 0 && lerMercados([null], { esporte: 'futebol' }).length === 0);
});

test('amostras: resume os mercados, para na recusa e sem ODDS_CONFERIR não pede nada', async () => {
  const { amostrar } = require('../vps/amostras'), pedidos = [];
  const jogo = { id: 5, sportId: 66, competitors: [{ name: 'Hull' }, { name: 'Leeds' }], markets: [{ name: 'Total de gols', odds: [{ label: 'Mais de 2,5', price: 1.9, status: 0 }, { label: 'Menos de 2,5', price: 1.9, status: 0 }] }, { name: 'Mercado novo', odds: [{ label: 'Algo', price: 2, status: 0 }] }] };
  const ler = async u => { pedidos.push(u); if (/sportId=67/.test(u)) throw new Error('HTTP 429'); return /menu/.test(u) ? { data: [{ id: 1, category: 'Inglaterra', name: 'Premier League', count: 3 }] } : /events\/5/.test(u) ? { data: { event: jogo } } : { data: { events: [jogo] } }; };
  const t = (await amostrar({ id: '99play', nome: '99play', coleta: 'v2', base: 'https://a/api/v2' }, { ler, folga: 0 })).join('\n');
  assert.match(t, /OK Total de gols .*gols\|jogo\|jogo/); assert.match(t, /-- Mercado novo/); assert.match(t, /PAROU: HTTP 429/); assert.equal(pedidos.length, 4);
  const m = { id: 7, teams: { home: { name: 'Hull' }, away: { name: 'Leeds' } }, country: 'Inglaterra', competition: 'Premier League', odds: { x: [{ name: 'Total de gols no jogo', selections: [{ name: 'Mais de', line: 2.5, price: 1.9 }, { name: 'Menos de', line: 2.5, price: 1.9 }] }] } };
  const j = (await amostrar({ id: 'jogada7', nome: 'Jogada7', coleta: 'matches', base: 'https://b' }, { ler: async u => (/matches\/7/.test(u) ? m : { matches: /soccer/.test(u) ? [m] : [] }), folga: 0 })).join('\n');
  assert.match(j, /\(3 pedidos\)/); assert.match(j, /gols\|jogo\|jogo/);
});

test('casa desligada: um pedido só, e página de verificação conta como recusa', async () => {
  const { testar, lerCabecalhos } = require('../vps/testar-casa'); let n = 0, enviado;
  const com = (status, corpo, h = {}) => testar({ site: 'https://x.example' }, async (u, o) => { n++; enviado = o; return new Response(corpo, { status, headers: h }); }, { 'X-Casa': 'v' });
  assert.equal((await com(200, '<title>Casa</title>')).ok, true); assert.equal(enviado.headers['X-Casa'], 'v'); assert.equal(enviado.redirect, 'manual');
  assert.equal((await com(403, '')).ok, false); assert.equal((await com(200, '<title>Just a moment...</title>')).ok, false); assert.equal(n, 3);
  assert.deepEqual(lerCabecalhos('ODDS_API_TOKEN=abc\nCASA_BINGOCASA_CABECALHO="X-A: b c"\nPORT=1\n'), { CASA_BINGOCASA_CABECALHO: 'X-A: b c' });
});

test('cabeçalho combinado só vai para o endereço da própria casa', () => {
  const { cabecalhoPara } = require('../lib/acesso'), casas = [{ id: 'bingocasa', site: 'https://casa.example', base: 'https://api.casa.example' }, { id: 'bota', site: 'https://bota.example' }];
  const de = (u, valor = 'X-Acesso: segredo 1') => cabecalhoPara(u, { casas, env: { CASA_BINGOCASA_CABECALHO: valor } });
  assert.deepEqual(de('https://casa.example/jogos'), { 'X-Acesso': 'segredo 1' }); assert.deepEqual(de('https://api.casa.example/x'), { 'X-Acesso': 'segredo 1' });
  for (const u of ['https://bota.example/', 'http://casa.example/', 'https://casa.example.outro.com/', 'https://outro.com/?u=https://casa.example', 'nada']) assert.equal(de(u), null, u);
  assert.equal(de('https://casa.example/', 'sem dois pontos'), null); assert.equal(de('https://casa.example/', 'X-A: b\r\nX-B: c'), null);
  assert.equal(cabecalhoPara('https://casa.example/', { casas, env: {} }), null);
});

test('mesmo fornecedor com regra anotada diferente não cruza', () => {
  const g = [{ esporte: 'futebol', eventos: [ev('99play', fut('Total cartões', mais(4.5, 2.1, 1.75))), ev('br365', fut('Total cartões', mais(4.5, 1.8, 2.05)))] }];
  const r = montarPares(g, { '99play': { formato: 'v2', regras: { cartoes: 'vermelho vale 1' } }, br365: { formato: 'v2', regras: { cartoes: 'vermelho vale 2' } } });
  assert.equal(r.surebets.length + r.intervalos.length + r.conferir.length, 0);
});

test('linha quebrada ou gigante fica de fora, sem travar a conta', () => {
  for (const l of [2.3, 1e9, 1e20, 400.5]) assert.equal(fut('Total de gols', [s('Mais de', 2.1, l), s('Menos de', 1.75, l)]), null, String(l));
  assert.equal(bas('Handicap', [s('Los Angeles Lakers', 1.9, -1000000.5), s('Houston Rockets', 1.9, 1000000.5)]), null);
  assert.ok(fut('Total de gols', mais(2.25, 2, 1.8))); assert.ok(bas('Total de pontos', mais(226.5, 1.9, 1.9)));
});

test('basquete só no tempo normal: o empate existe e a aposta com linha 0 devolve', () => {
  const nba = (casa, m) => ev(casa, m, { mandante: N[0], visitante: N[1] });
  const v = (a, b, p) => bas(`Vencedor (${p} prorrogação)`, [s(N[0], a), s(N[1], b)]);
  const par = p => paresDoJogo([nba('99play', v(2.1, 1.75, p)), nba('jogada7', v(1.8, 2.1, p))], casas, 'basquete')[0];
  const sem = par('sem'), com = par('incluindo');
  assert.equal(sem.devolve, true); assert.ok(sem.cenarios.some(c => c.quando === 'Empate' && Math.abs(c.lucro) < 1e-6));
  assert.equal(com.devolve, false); assert.ok(!com.cenarios.some(c => /mpate/.test(c.quando)));
  // Resultado com empate é sempre do tempo normal: não cobre handicap que conta a prorrogação
  const tres = bas('1x2', [s(N[0], 2.2), s('Empate', 15), s(N[1], 1.8)]); assert.ok(tres.every(m => m.prorrogacao === 'sem'));
  assert.equal(bas('1x2 (incluindo prorrogação)', [s(N[0], 2.2), s('Empate', 15), s(N[1], 1.8)]), null);
  const h = bas('Handicap (incluindo prorrogação)', [s(`${N[0]} (-1,5)`, 1.8), s(`${N[1]} (+1,5)`, 2.05)]);
  assert.deepEqual(paresDoJogo([nba('99play', tres), nba('br365', h)], casas, 'basquete'), []);
});

test('três resultados: se a maior odd é de uma casa com regra diferente, usa a seguinte', () => {
  const quem = (a, x, b) => fut('1x2 cartões', [s('Hull', a), s('Empate', x), s('Leeds', b)]);
  const e = [ev('99play', quem(3.6, 2.9, 2.6)), ev('br365', quem(2.6, 2.9, 3.6)), ev('jogada7', quem(2.5, 3.6, 2.8))];
  const regra = v => ({ regras: { cartoes: v } }), c = { '99play': { formato: 'v2', ...regra('a') }, br365: { formato: 'v2', ...regra('a') }, jogada7: { formato: 'matches', ...regra('b') } };
  const [p] = paresDoJogo(e, c).filter(x => x.pernas.length === 3);
  assert.deepEqual([p.pernas[0].casa, p.pernas[2].casa], ['99play', 'br365']); assert.equal(p.pernas[1].odd, 2.9); assert.equal(p.conferir, null);
  perto(p.roi, (1 / (2 / 3.6 + 1 / 2.9) - 1) * 100);
});

test('página dos jogos: ligada com teto baixo, e nunca em casa que recusa acesso ou pede calma', () => {
  const { casas: lista } = require('../casas.json'), ligadas = lista.filter(c => c.mercados);
  assert.deepEqual(ligadas.map(c => c.id).sort(), ['99play', 'amazonia', 'betaro', 'br365', 'chute', 'jogada7', 'superscore']);
  for (const c of ligadas) { assert.ok(/^(v2|matches)$/.test(c.coleta), c.id); assert.ok(c.mercados.porMinuto <= 4, c.id); assert.ok(!c.intervaloMin, c.id); }
});

test('intervalo só aparece quando o meio paga a perda: -4,5 com +5 fica de fora, -3,5 com +6,5 entra', () => {
  const nba = (casa, m) => ev(casa, m, { mandante: N[0], visitante: N[1] });
  const h = (a, b, oa = 1.9, ob = 1.9) => bas('Handicap (incluindo prorrogação)', [s(`${N[0]} (${a})`, oa), s(`${N[1]} (${b})`, ob)]);
  const par = (x, y, o = 1.87) => paresDoJogo([nba('99play', h(`-${x}`, `+${x}`, o, 1.8)), nba('br365', h(`-${y}`, `+${y}`, 1.8, o))], casas, 'basquete').filter(p => p.tipo === 'intervalo');
  assert.deepEqual(par('4,5', '5'), []); assert.deepEqual(par('4,5', '5,5'), []); assert.deepEqual(par('13,5', '14'), []);
  assert.equal(par('3,5', '6,5', 1.9).length, 1);
  assert.deepEqual(paresDoJogo([ev('99play', fut('Total de gols', mais(2.5, 1.95, 1.85))), ev('jogada7', fut('Total de gols', mais(3, 2.1, 1.95)))], casas), [], 'com 3 gols, uma só devolve');
  // Um gol de meio vale: 2,5 com 3,5 só precisa de 3 gols exatos
  assert.equal(paresDoJogo([ev('99play', fut('Total de gols', mais(2.5, 1.9, 1.85))), ev('jogada7', fut('Total de gols', mais(3.5, 2.1, 1.9)))], casas).filter(p => p.tipo === 'intervalo').length, 1);
});

test('escanteios e cartões: entende o jeito de cada fornecedor e não confunde com mercado parecido', () => {
  const e = n => { const r = entenderNome(n, 'futebol', ['Brighton', 'Manchester United']); return r && `${r.conta}|${r.alvo}|${r.periodo}|${r.forma}`; };
  for (const [nome, certo] of Object.entries({
    'Escanteios: Team 1 (Total)': 'escanteios|casa|jogo|total', 'Escanteios: Team 2 (Total)': 'escanteios|fora|jogo|total', '1 - Total de escanteios': 'escanteios|casa|jogo|total', '2 - Total de Gols': 'gols|fora|jogo|total',
    'Brighton - Total de escanteios': 'escanteios|casa|jogo|total', 'Escanteios 1x2': 'escanteios|saldo|jogo|vencedor', 'Resultado de Escanteios': 'escanteios|saldo|jogo|vencedor', '1º tempo - escanteios1x2': 'escanteios|saldo|1t|vencedor',
    'Cartões 1x2': 'cartoes|saldo|jogo|vencedor', 'Total de cartões no 1º tempo': 'cartoes|jogo|1t|total', 'Cartões Amarelos: Total': 'amarelos|jogo|jogo|total', 'Cartões Amarelos: 2º tempo Total': 'amarelos|jogo|2t|total',
    'Cartões Amarelos: Total da Brighton': 'amarelos|casa|jogo|total', 'Total de Cartões Amarelo da Manchester United': 'amarelos|fora|jogo|total', 'Cartões Amarelos: Total do Manchester United no 2° tempo': 'amarelos|fora|2t|total',
    'Cartões Amarelos: Handicap': 'amarelos|saldo|jogo|handicap', 'Cartões Amarelos: Resultado': 'amarelos|saldo|jogo|vencedor', 'Totais chutes a Gol': 'chutes_gol|jogo|jogo|total', 'Total (mais/menos) Chutes 1': 'chutes|casa|jogo|total',
    'Total (mais/menos) Chutes a Gol 2': 'chutes_gol|fora|jogo|total', '1º tempo - 1 total': null, '1º tempo - Brighton total': 'gols|casa|1t|total', '2º tempo - Manchester United total': 'gols|fora|2t|total'
  })) if (certo) assert.equal(e(nome), certo, nome);
  for (const n of ['Primeiros 10 minutos (00:00 – 09:59) - Cartões amarelos', 'Cartões: Pontos Resultado', 'Total de Pontos de Cartões na 2º Parte de Team 2', 'Mais/Menos Total de escanteios até 15:00?', 'Total de Escanteios (3-Opções)', 'Escanteios: Total (Faixas)',
    'Escanteios: Ímpar/Par', 'Escanteios: Primeiro a chegar a', '1 cartões exatos', 'Brighton total', '1-75 Min. Total de gols da equipe 1', 'Handicap Europeu 1x2', '1º tempo - handicap 1X2', 'Resultado final (Pagamento antecipado)', 'Ambas equipes 3+ escanteios cada uma', 'Um cartão em ambas partes']) assert.equal(e(n), null, n);
});

test('surebet de escanteio do time e de quem tem mais escanteios, entre os dois fornecedores', () => {
  const v2 = [...fut('1 - Total de escanteios', mais(5.5, 2.15, 1.7)), ...fut('Escanteios 1x2', [s('1', 1.9), s('Empate', 7.5), s('2', 2.9)])], outra = [...fut('Escanteios: Team 1 (Total)', [s('Mais de', 1.75, 5.5), s('Menos de', 2.05, 5.5)]), ...fut('Resultado de Escanteios', [s('Hull', 1.6), s('X', 7.9), s('Leeds', 3.9)])];
  const r = paresDoJogo([ev('99play', v2), ev('jogada7', outra)], casas).filter(p => p.tipo === 'surebet');
  assert.deepEqual(r.map(p => [p.mercado, p.pernas.length, p.conferir]).sort(), [['Escanteios · Hull', 2, null], ['Quem tem mais escanteios', 3, null]]);
});

test('leitor: casas do mesmo fornecedor se revezam, e o jogo que está nos dois vem antes', async () => {
  let agora = t0; const pedidos = [], estante = criarEstante({ agora: () => agora }), j = (casa, n, h) => ({ id: `${casa}:${n}`, casa, chave: `k${n}`, mandante: 'Hull', visitante: 'Leeds', inicio: new Date(t0 + h * H).toISOString() });
  // 1 e 2 estão nos dois fornecedores; 3 só na 99play e na BR365, mas começa antes
  const jogos = [...['99play', 'br365'].flatMap(c => [j(c, 1, 4), j(c, 2, 5), j(c, 3, 2)]), ...[1, 2].map(n => j('jogada7', n, 3 + n))], m = { mercados: { porMinuto: 1 } };
  const l = criarLeitor({ casas: () => [{ id: '99play', coleta: 'v2', base: 'https://a', ...m }, { id: 'br365', coleta: 'v2', base: 'https://b', ...m }, { id: 'jogada7', coleta: 'matches', base: 'https://c' }], estante, eventos: () => jogos, agora: () => agora, buscar: async u => { pedidos.push(u); return { data: { event: { markets: [] } } }; } });
  await l.volta(); assert.deepEqual(pedidos, ['https://a/events/1', 'https://b/events/2']);
  agora += 61e3; await l.volta(); assert.deepEqual(pedidos.slice(2), ['https://a/events/3', 'https://b/events/1'], 'o que só um fornecedor tem também entra na roda');
  agora += 61e3; await l.volta(); assert.equal(pedidos[4], 'https://a/events/2');
});

test('a casa paga dois preços pela mesma aposta: vai para conferir, com o aviso', () => {
  const t = ['Como', 'Lecce'], cartoes = (h, v) => [...fut('Handicap cartões', [s('Como (+0,5)', h), s('Lecce (-0,5)', v)], t), ...fut('Cartões 1x2', [s('Como', 3.6667), s('Empate', 2.8), s('Lecce', 1.96)], t)];
  const jogo = (h, v) => montarPares([{ esporte: 'futebol', eventos: ['99play', 'br365'].map(c => ev(c, cartoes(h, v), { mandante: 'Como', visitante: 'Lecce' })) }], casas);
  const r = jogo(2.2, 1.5); assert.equal(r.surebets.length, 0); assert.equal(r.conferir.length, 1); assert.match(r.conferir[0].conferir, /1,96 e 1,50 pela mesma aposta/);
  assert.equal(jogo(2.1, 1.8).surebets.length, 1, 'diferença pequena é normal');
});

test('dois preços para a mesma aposta também avisa na entrada de três resultados', () => {
  const t = ['Como', 'Lecce'], casa = (c, [a, x, b], lecce) => ev(c, [...fut('Cartões 1x2', [s('Como', a), s('Empate', x), s('Lecce', b)], t), ...fut('Handicap cartões', [s('Como (+0,5)', 2.2), s('Lecce (-0,5)', lecce)], t)], { mandante: 'Como', visitante: 'Lecce' });
  const tres = lecce => { const r = montarPares([{ esporte: 'futebol', eventos: [casa('99play', [3.2, 4.4, 1.96], lecce), casa('br365', [3.9, 4.4, 1.7], 1.6)] }], casas), so = l => l.filter(p => p.pernas.length === 3); return [so(r.surebets).length, so(r.conferir)]; };
  const [certas, conferir] = tres(1.5); assert.equal(certas, 0); assert.match(conferir[0].conferir, /1,96 e 1,50 pela mesma aposta/);
  assert.equal(tres(1.8)[0], 1, 'preços parecidos seguem como surebet');
});
