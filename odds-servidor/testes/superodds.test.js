'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarVigia, ladoContrario, calcularSurebet, casasLigadas, TODAS } = require('../lib/superodds');
const { classificar, soPrincipais } = require('../lib/ligas');

const o = (id, label, typeId, price, status = 0) => ({ id, label, typeId, price, status });
const H = 3600e3, t0 = Date.parse('2026-12-29T12:00:00Z');
const promo = (id, extra = {}) => ({ id: String(id), title: 'Hull vs. Leeds', subtitle: 'Premier League', startsAt: new Date(t0 + 5 * H).toISOString(), endsAt: new Date(t0 + 5 * H).toISOString(), legs: [{ label: 'Mais de 1,5', market: 'Total de gols' }], price: 1.5, basePrice: 1.27, badge: 'Golden Boost', betsLimit: 2000, eventId: 1, sportId: 66, oddIds: [11], ...extra });

test('mais/menos usa a mesma linha', () => {
  const m = [{ typeId: 18, name: 'Total de gols', odds: [o(11, 'Mais de 1,5', 12, 1.27), o(12, 'Menos de 1,5', 13, 3.4), o(13, 'Menos de 2,5', 13, 1.8)] }];
  assert.deepEqual(ladoContrario(m, 11).lados.map(l => l.odd), [3.4]);
});
test('jogador: acha o contrário só do mesmo jogador, mesmo em mercado irmão', () => {
  const m = [{ name: 'Pontos (incluindo Prorrogação)', odds: [o(1, 'A — A (CHI) mais 3,5', 1, 1.36), o(2, 'B — B (CHI) menos 3,5', 2, 2)] },
    { name: 'Pontos Mais de/Menos de (incluindo Prorrogação)', odds: [o(3, 'A — A (CHI) menos 3,5', 2, 3)] }];
  assert.deepEqual(ladoContrario(m, 1).lados.map(l => l.odd), [3]);
});
test('handicap troca o sinal e o time', () => {
  const m = [{ name: 'Handicap', odds: [o(1, 'Tottenham (+1,5)', 1, 1.22), o(2, 'Tottenham (-1,5)', 1, 5.6), o(3, 'Brighton (-1,5)', 2, 3.6), o(4, 'Brighton (+1,5)', 2, 1.08)] }];
  assert.deepEqual(ladoContrario(m, 1).lados.map(l => l.odd), [3.6]);
});
test('mercado combinado, placar, handicap com empate e lado suspenso não viram surebet', () => {
  assert.equal(ladoContrario([{ name: '1x2 e total', odds: [o(1, 'Empate e menos de 1,5', 1, 3.1), o(2, 'Empate e mais de 1,5', 2, 8)] }], 1), null);
  assert.equal(ladoContrario([{ name: '1x2 e total', odds: [o(1, 'Empate e menos de 1,5', 1, 1.8), o(2, 'Empate e mais de 1,5', 2, 2.2)] }], 1), null);
  assert.equal(ladoContrario([{ name: 'Handicap', odds: [o(1, 'A (+0)', 1, 1.8), o(2, 'B (-0)', 2, 2)] }], 1), null);
  assert.equal(ladoContrario([{ name: 'Total', odds: [o(1, 'Mais de 2', 1, 1.8), o(2, 'Menos de 2', 2, 2)] }], 1), null);
  assert.equal(ladoContrario([{ name: 'Total', odds: [o(1, 'Mais de 1,5', 1, 1.27), o(2, 'Menos de 1,5', 2, 3.4, null)] }], 1), null);
  assert.equal(ladoContrario([{ name: 'Resultado Correto', odds: [o(1, '1:1', 1, 6), o(2, '2:1', 2, 8), o(3, '0:0', 3, 9)] }], 1), null);
  assert.equal(ladoContrario([{ name: 'Handicap', odds: [o(1, 'A (+1)', 1, 1.5), o(2, 'Empate (+1)', 2, 4), o(3, 'B (-1)', 3, 5)] }], 1), null);
  assert.equal(ladoContrario([{ name: 'Total', odds: [o(1, 'Mais de 1,5', 1, 1.27), o(2, 'Menos de 1,5', 2, 3.4, 1)] }], 1), null);
});
test('1X2 cobre os outros dois e as partes somam 100%', () => {
  const l = ladoContrario([{ typeId: 1, name: 'Vencedor do encontro', odds: [o(1, 'A', 1, 5.33), o(2, 'Empate', 2, 4), o(3, 'B', 3, 1.53)] }], 3);
  assert.equal(l.lados.length, 2);
  const s = calcularSurebet(2.1, [{ odd: 5 }, { odd: 4 }]);
  assert.ok(Math.abs(s.parte + s.lados[0].parte + s.lados[1].parte - 1) < 1e-9);
  assert.ok(Math.abs(s.parte * 2.1 - s.lados[0].parte * 5) < 1e-9 && s.lucro > 0);
});

function montar(vitrine) {
  let agora = t0; const pedidos = [];
  const mundo = { vitrine, porJogo: { 1: vitrine }, contagem: { 1: 1 } };
  const v = criarVigia({ casas: TODAS, avisar: false, agora: () => agora, buscar: async u => {
    pedidos.push(u); if (mundo.falha && mundo.falha(u)) throw new Error(mundo.erro || 'HTTP 500');
    if (u.includes('/promotions/boosts')) return { data: { ...mundo.contagem } };
    const e = u.match(/eventId=(\d+)/); if (e) return { data: mundo.porJogo[e[1]] || [] };
    if (u.includes('/promotions')) return { data: mundo.vitrine };
    return { data: { event: { markets: [] }, superOdds: [{ id: 2, count: 2000, exhausted: true }] } };
  } });
  return { v, mundo, pedidos, passa: ms => { agora += ms; } };
}
const br = TODAS.find(c => c.id === 'br365');

test('o que já existia não é novidade; o que surge depois é, uma vez só', async () => {
  const { v, mundo, passa } = montar([promo(1)]);
  await v.lerContagem(br); await v.lerVitrine(br); await v.varrer(br);
  assert.equal(v.listar()[0].novaEm, null);
  passa(10e3); mundo.vitrine = [promo(1), promo(2, { price: 1.7 })]; await v.lerVitrine(br);
  const n = v.listar().find(i => i.id === '2'); assert.equal(n.novaEm, t0 + 10e3);
  passa(10e3); await v.lerVitrine(br);
  assert.equal(v.listar().find(i => i.id === '2').novaEm, t0 + 10e3);
});
test('odd que sobe 3% ou mais avisa de novo', async () => {
  const { v, mundo, passa } = montar([promo(1)]);
  await v.lerContagem(br); await v.lerVitrine(br); await v.varrer(br);
  passa(10e3); mundo.vitrine = [promo(1, { price: 1.8 })]; await v.lerVitrine(br);
  assert.equal(v.listar()[0].subiuDe, 1.5);
});
test('sair e voltar não é lançamento; Golden com id novo é', async () => {
  const turb = id => promo(id, { badge: 'Odds Turbinadas', betsLimit: null });
  const { v, mundo, passa } = montar([turb(1), promo(2)]);
  await v.lerVitrine(br); await v.lerContagem(br); await v.varrer(br);
  passa(1000); mundo.porJogo[1] = []; await v.lerEvento(br, 1); assert.equal(v.listar().length, 0);
  passa(1000); mundo.porJogo[1] = [turb(7), promo(8)]; await v.lerEvento(br, 1);
  assert.equal(v.listar().find(i => i.id === '7').novaEm, null);
  assert.ok(v.listar().find(i => i.id === '8').novaEm);
});
test('mudança na contagem lê o jogo na hora, mesmo fora da vitrine', async () => {
  const { v, mundo, passa } = montar([promo(1)]);
  await v.lerContagem(br); await v.lerVitrine(br); await v.varrer(br);
  passa(20e3); mundo.contagem = { 1: 2 }; mundo.porJogo[1] = [promo(1), promo(9)]; await v.lerContagem(br);
  assert.ok(v.listar().find(i => i.id === '9').novaEm);
});
test('superodd retirada some; jogo começado some; odd menor que a base não entra', async () => {
  const { v, mundo, passa } = montar([promo(1), promo(3, { price: 1.2 })]);
  await v.lerVitrine(br); await v.lerContagem(br); await v.varrer(br);
  assert.equal(v.listar().length, 1);
  passa(1000); mundo.porJogo[1] = []; await v.lerEvento(br, 1); assert.equal(v.listar().length, 0);
  mundo.porJogo[1] = [promo(1)]; await v.lerEvento(br, 1); assert.equal(v.listar().length, 1);
  passa(6 * H); assert.equal(v.listar().length, 0);
});
test('esgotada vem do detalhe do jogo', async () => {
  const { v } = montar([promo(2)]);
  await v.lerVitrine(br); await v.atualizarDetalhes();
  const i = v.listar()[0]; assert.equal(i.esgotada, true); assert.equal(i.apostas, 2000);
});
test('ligas: só as principais, sem confundir país, divisão nem feminino', () => {
  for (const [s, e] of [['Inglaterra Premier League', 'premier-league'], ['Israel Premier League', null], ['Itália Série A', 'serie-a'], ['Itália Série C', null], ['Áustria Bundesliga', null], ['Alemanha 2. Bundesliga', null], ['Espanha LaLiga 2', null], ['Brasil Brasileirão B', 'brasileirao-b'], ['México Liga MX', 'liga-mx'], ['EUA MLS', 'mls'], ['Austrália A-League - Feminino', null], ['Premier League', null]]) assert.equal(classificar(s), e, s);
  const r = soPrincipais([{ chave: 'a', liga: 'Premier League' }, { chave: 'a', liga: 'Inglaterra Premier League' }, { chave: 'b', liga: 'Premier League' }]);
  assert.equal(r.length, 2);
});

test('casa que começa vazia avisa o primeiro lançamento', async () => {
  const { v, mundo, passa } = montar([]); mundo.contagem = {};
  await v.lerVitrine(br); await v.lerContagem(br); assert.equal(v.estado.br365.pronta, true);
  passa(10e3); mundo.vitrine = [promo(5)]; await v.lerVitrine(br);
  assert.ok(v.listar()[0].novaEm);
});
test('jogo que falhou na primeira leitura é lido depois e não vira lançamento falso', async () => {
  const { v, mundo, passa } = montar([]); mundo.porJogo[1] = [promo(1)]; mundo.falha = u => u.includes('eventId=');
  await v.lerVitrine(br); await v.lerContagem(br);
  assert.equal(v.estado.br365.atrasados, 1); assert.equal(v.estado.br365.pronta, false);
  mundo.falha = null; passa(20e3); await v.lerContagem(br);
  assert.equal(v.listar()[0].novaEm, null); assert.equal(v.estado.br365.pronta, true);
});
test('leitura que falha depois da mudança é repetida e não perde o lançamento', async () => {
  const { v, mundo, passa } = montar([]); await v.lerVitrine(br); await v.lerContagem(br);
  mundo.contagem = { 1: 2 }; mundo.porJogo[1] = [promo(4)]; mundo.falha = u => u.includes('eventId='); passa(20e3); await v.lerContagem(br);
  assert.equal(v.listar().length, 0);
  mundo.falha = null; passa(20e3); await v.lerContagem(br); assert.ok(v.listar()[0].novaEm);
});
test('429 faz a casa esperar', async () => {
  const { v, mundo, pedidos, passa } = montar([promo(1)]); mundo.falha = () => true; mundo.erro = 'HTTP 429';
  await assert.rejects(v.lerVitrine(br)); const n = pedidos.length; mundo.falha = null;
  await assert.rejects(v.lerVitrine(br)); assert.equal(pedidos.length, n);
  passa(31e3); await v.lerVitrine(br); assert.equal(pedidos.length, n + 1);
});
test('Golden retirada, com outro preço ou esgotada não vira surebet; confirmada vira', async () => {
  const roda = async sup => {
    const v = criarVigia({ casas: TODAS, avisar: false, agora: () => t0, buscar: async u => u.includes('/events/')
      ? { data: { event: { markets: [{ typeId: 18, name: 'Total de gols', odds: [o(11, 'Mais de 1,5', 12, 1.27), o(12, 'Menos de 1,5', 13, 3.4)] }] }, superOdds: sup } } : { data: [promo(1)] } });
    await v.lerVitrine(br); await v.atualizarDetalhes(); return v.listar()[0].surebet;
  };
  assert.equal(await roda([]), undefined);
  assert.equal(await roda([{ id: 1, price: 1.4, count: 5, exhausted: false }]), undefined);
  assert.equal(await roda([{ id: 1, price: 1.5, count: 2000, exhausted: true }]), undefined);
  assert.ok((await roda([{ id: 1, price: 1.5, count: 5, exhausted: false }])).lucro > 4);
});

test('recusa no pedido pesado não para a vitrine', async () => {
  const { v, mundo } = montar([promo(1)]); mundo.falha = u => u.includes('/events/'); mundo.erro = 'HTTP 503';
  await v.lerVitrine(br); await v.atualizarDetalhes(); await v.lerVitrine(br);
  assert.equal(v.recusas[0].tipo, 'detalhe'); assert.equal(v.listar().length, 1);
});

test('jogo inteiro: relê em 2 min se dá surebet, em 5 min se não dá', async () => {
  const conta = async contra => {
    let agora = t0, n = 0;
    const v = criarVigia({ casas: TODAS, avisar: false, agora: () => agora, buscar: async u => { if (!u.includes('/events/')) return { data: [promo(1)] }; n++; return { data: { event: { markets: [{ typeId: 18, name: 'Total de gols', odds: [o(11, 'Mais de 1,5', 12, 1.27), o(12, 'Menos de 1,5', 13, contra)] }] }, superOdds: [{ id: 1, price: 1.5, count: 5, exhausted: false }] } }; } });
    await v.lerVitrine(br);
    for (let i = 0; i < 40; i++) { await v.atualizarDetalhes(); agora += 15e3; }
    return n / 2; // casa da superodd + casa do lado contrário
  };
  assert.ok(await conta(3.4) >= 5); assert.ok(await conta(2.5) <= 3);
});

test('novos jogadores: o que já estava não avisa, o próximo avisa, e a leitura do jogo não apaga', async () => {
  const bt = TODAS.find(c => c.id === 'bettou'); let lista = [promo(50, { badge: 'Novos jogadores', price: 10 })];
  const v = criarVigia({ casas: TODAS, avisar: false, agora: () => t0, buscar: async u => (u.includes('variant=welcome') ? { data: lista } : { data: [] }) });
  await v.lerNovosJogadores(bt); assert.equal(v.listar()[0].novaEm, null);
  await v.lerEvento(bt, 1); assert.equal(v.listar().length, 1);
  lista = [promo(51, { badge: 'Novos jogadores', price: 8 })]; await v.lerNovosJogadores(bt);
  assert.equal(v.listar().length, 1); assert.equal(v.listar()[0].novaEm, t0);
});

test('acesso negado (403) para a casa por 5 minutos', async () => {
  const { v, mundo, pedidos, passa } = montar([promo(1)]); mundo.falha = () => true; mundo.erro = 'HTTP 403';
  await assert.rejects(v.lerVitrine(br)); const n = pedidos.length; mundo.falha = null;
  passa(290e3); await assert.rejects(v.lerVitrine(br), /recusou o acesso/); assert.equal(pedidos.length, n);
  passa(11e3); await v.lerVitrine(br); assert.equal(pedidos.length, n + 1);
});
test('desligar qualquer casa no casas.json não quebra as Super Odds', async () => {
  const config = TODAS.map(c => ({ id: c.id, coleta: 'v2' }));
  for (const fora of [...TODAS.map(c => [c.id]), ['99play', 'br365'], ['99play', 'br365', 'bettou', 'velvet']]) {
    const casas = casasLigadas(config.map(c => (fora.includes(c.id) ? { ...c, coleta: null } : c)));
    assert.equal(casas.length, TODAS.length - fora.length);
    const v = criarVigia({ casas, avisar: false, agora: () => t0, buscar: async u => (u.includes('/events/') ? { data: {} } : u.includes('/boosts') ? { data: { 1: 1 } } : { data: [promo(1)] }) });
    for (const c of casas) { await v.lerVitrine(c); if (!c.soVitrine) await v.lerContagem(c); }
    await v.atualizarDetalhes(); assert.equal(v.listar().length, casas.length);
    for (const c of casas) assert.equal(typeof v.estado[c.id].pronta, 'boolean');
  }
  assert.equal(casasLigadas(config.map(c => (c.id === 'betaro' ? { ...c, coleta: null } : c))).find(c => c.id === 'velvet').soVitrine, false);
});
test('odd máxima: a Super Odd acima do teto não aparece nem gasta pedido de detalhe', async () => {
  const pedidos = [], casa = { id: 'bettou', nome: 'Bettou', base: 'https://b.exemplo', site: 'https://b.exemplo' };
  const v = criarVigia({ casas: [casa], avisar: false, agora: () => t0, oddMaxima: 2.5, buscar: async u => { pedidos.push(u); return { data: {} }; } });
  v.registrar(casa, [promo(1, { price: 2.5, basePrice: 2, eventId: 1 }), promo(2, { price: 2.55, basePrice: 2, eventId: 2 })]);
  await v.atualizarDetalhes();
  assert.deepEqual(v.listar().map(i => i.id), ['1']);
  assert.ok(pedidos.some(u => /events\/1\?/.test(u)) && !pedidos.some(u => /events\/2\?/.test(u)));
});
test('a VelvetSpin mostra as ofertas da Betaro, só enquanto ela mesma responde', async () => {
  let agora = t0; const v = criarVigia({ casas: TODAS, avisar: false, agora: () => agora, buscar: async () => ({ data: [] }) });
  assert.deepEqual(v.espelhos(['betaro']).map(c => c.id), []);
  await v.lerVitrine(v.casas.find(c => c.id === 'velvet'));
  assert.deepEqual(v.espelhos(['betaro']).map(c => c.id), ['velvet']);
  assert.deepEqual(v.espelhos(['bettou']), []); assert.deepEqual(v.espelhos(['betaro', 'velvet']), []);
  agora += 61e3; assert.deepEqual(v.espelhos(['betaro']), []);
});
test('link abre direto no jogo em todas as casas ligadas', () => {
  const { linkDaCasa } = require('../lib/links'), casas = require('../casas.json').casas;
  const link = (id, n) => linkDaCasa(casas.find(c => c.id === id), `${id}:${n}`).link;
  assert.equal(link('superscore', 103806), 'https://superscore4.com/matches/103806');
  assert.equal(link('recsports', 21408347), 'https://recsports.io/partida/21408347');
  assert.equal(link('bota', 80356), 'https://botaficha.bet/esportes/odds/jogo/80356');
  assert.equal(link('velvet', 17666502), 'https://velvetspin.fun/sports#/sport/66/event/17666502');
  assert.ok(casas.filter(c => c.coleta).every(c => linkDaCasa(c, `${c.id}:1`).noJogo));
  assert.deepEqual(linkDaCasa(casas.find(c => c.id === 'chute'), null), { link: 'https://br-chutedasorte.com', noJogo: false });
});
