'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { unificar, reencontrar, mesmoTime } = require('../lib/times');
const { soPrincipais } = require('../lib/ligas');
const { montarSurebets, montarDuplos, listaJogos } = require('../lib/odds');
const { buscarCasa, criarMemoria, extrairMatches } = require('../lib/adaptadores');
const { buscarTodas } = require('../lib/datasource');
const { responder } = require('../lib/api');
const { criarVigia } = require('../lib/superodds');
const dados = require('../exemplo/dados.json');

const H = '2027-01-10T18:00:00.000Z', q = o => new URLSearchParams(o);
const o = (a, x, b, pa1 = null, pa2 = null) => ({ 1: { pa: pa1, sem_pa: a }, X: { pa: null, sem_pa: x }, 2: { pa: pa2, sem_pa: b } });
const ev = (casa, mandante, visitante, extra = {}) => ({ id: `${casa}:77`, casa, nome: `${mandante} x ${visitante}`, mandante, visitante, liga: 'Inglaterra Premier League', inicio: H, odds: o(2, 3, 4), ...extra });
const chaves = l => new Set(unificar(l).map(e => e.chave)).size;

test('o mesmo time escrito de outro jeito junta', () => {
  for (const [a, b] of [['Liverpool', 'Liverpool F.C.'], ['Sporting CP', 'Sporting Clube De Portugal CP'], ['PSG', 'Paris Saint Germain'], ['Maritimo', 'C. S. Maritimo'], ['Inter', 'Inter Milan'],
    ['Atlético de Bilbao', 'Athletic Bilbao'], ['Brest', 'Stade Brestois (Brest)'], ['Monza', 'AC Monza Brianza'], ['Flamengo Sub 20', 'Flamengo U-20'], ['Celta', 'Celta de Vigo'], ['1. FC Köln', 'Cologne']])
    assert.ok(mesmoTime(a, b), `${a} = ${b}`);
});
test('times parecidos continuam separados', () => {
  for (const [a, b] of [['Paris FC', 'Paris Saint Germain'], ['Manchester City', 'Manchester United'], ['Inter', 'Internacional'], ['Inter Milan', 'AC Milan'], ['Vitória', 'Vitória de Guimarães'], ['Sporting CP', 'Sporting Braga'],
    ['Liverpool', 'Liverpool (F)'], ['Ajax', 'Jong Ajax'], ['São Paulo', 'São Paulo Sub 20'], ['Atlético-MG', 'Athletico Paranaense'], ['Atlético Mineiro', 'Atlético de Madrid'], ['LA Galaxy', 'Los Angeles FC']])
    assert.ok(!mesmoTime(a, b), `${a} ≠ ${b}`);
});
test('dados salvos: 201 jogos viram 183, sem casa repetida no mesmo jogo', () => {
  const l = listaJogos(soPrincipais(unificar(dados.odds.eventos.map(({ chave, ligaId, ...e }) => e))));
  assert.equal(l.length, 183);
  for (const j of l) assert.equal(j.eventos.length, j.casas, j.nome);
});
test('feminino, base e simulado escritos só na liga não juntam com o principal; "Grupo F" não é feminino', () => {
  for (const liga of ['Inglaterra Premier League Feminino', 'Inglaterra Premier League Sub-21', 'Premier League SRL'])
    assert.equal(chaves([ev('a', 'Arsenal', 'Chelsea'), ev('b', 'Arsenal', 'Chelsea', { liga })]), 2, liga);
  assert.equal(chaves([ev('a', 'Arsenal', 'Porto', { liga: 'Europa Champions League' }), ev('b', 'Arsenal', 'Porto', { liga: 'Champions League Grupo F' })]), 1);
});
test('ligas conhecidas diferentes não juntam; liga desconhecida exige nome idêntico', () => {
  assert.equal(chaves([ev('a', 'Vasco', 'Santos', { liga: 'Brasil Brasileirão A' }), ev('b', 'Vasco', 'Santos', { liga: 'Brasil Brasileirão B' })]), 2);
  assert.equal(chaves([ev('a', 'Hull City', 'Leeds'), ev('b', 'Hull', 'Leeds United', { liga: 'Copa Qualquer' })]), 2);
  assert.equal(chaves([ev('a', 'Leeds United', 'Chelsea'), ev('b', 'Leeds', 'Chelsea', { liga: 'Premier League' })]), 1);
});
test('dois jogos separados com o mesmo nome e horário não dividem a conta', () => {
  const l = unificar([ev('a', 'Arsenal', 'Chelsea', { odds: o(5, 5, 5) }), ev('b', 'Arsenal', 'Chelsea', { liga: 'Inglaterra WSL Feminino' }), ev('a', 'Arsenal', 'Chelsea', { id: 'a:2' })]);
  assert.equal(new Set(l.map(e => e.chave)).size, 3);
  assert.equal(montarSurebets(l).length, 0);
});
test('casa com os times na ordem contrária: a odd troca de lado e a perna avisa', () => {
  const l = unificar([ev('a', 'Real Madrid', 'Barcelona', { odds: o(2.1, 3.9, 3.6) }), ev('b', 'Real Madrid', 'Barcelona', { odds: o(2.1, 3.8, 3.6) }), ev('c', 'Barcelona', 'Real Madrid', { odds: o(4.6, 3, 1.5) })]);
  assert.equal(new Set(l.map(e => e.chave)).size, 1);
  const [s] = montarSurebets(l);
  assert.deepEqual(s.pernas.map(p => [p.casa, p.odd, p.invertido]), [['a', 2.1, false], ['a', 3.9, false], ['c', 4.6, true]]);
});
test('o jogo é achado de novo quando o nome muda entre leituras', () => {
  const jogos = [{ mandante: 'Coventry', visitante: 'Liverpool', inicio: H }, { mandante: 'Paris FC', visitante: 'Lens', inicio: H }];
  assert.equal(reencontrar(`coventry city x liverpool ${H}`, jogos), jogos[0]);
  assert.equal(reencontrar(`paris saint germain x lens ${H}`, jogos), null);
  assert.equal(reencontrar('nada', jogos), null);
});

test('surebet: odd mínima, casas iguais, fora da curva, e alta demais vai para o fim', () => {
  const j = (n, l) => l.map(([casa, odds]) => ({ ...ev(casa, n, 'Rival'), chave: n, odds }));
  const l = [...j('Um', [['a', o(2.05, 3.9, 3.6)], ['b', o(2, 3.9, 4.6)], ['c', o(2, 3.5, 3.7)], ['d', o(2, 3.5, 3.6)]]), ...j('Dois', [['a', o(3, 3.9, 3.6)], ['b', o(2, 3.9, 4.6)]])];
  const [s, alta] = montarSurebets(l);
  assert.equal(s.id, 'Um'); assert.equal(s.suspeita, false); assert.equal(alta.suspeita, true); assert.ok(alta.roi > s.roi);
  const [, x, dois] = s.pernas;
  assert.deepEqual([x.casa, x.iguais], ['a', ['b']]);
  assert.ok(Math.abs(1 / 2.05 + 1 / 3.9 + 1 / dois.minima - 1) < 1e-9);
  assert.ok(Math.abs(dois.acima - (4.6 / 3.6 - 1) * 100) < 1e-9);
});
test('com a mesma odd, a P.A. é a escolhida, em qualquer ordem de casa', () => {
  const [s] = montarSurebets([{ ...ev('a', 'A', 'B'), chave: 'k', odds: o(2.2, 3.9, 3) }, { ...ev('b', 'A', 'B'), chave: 'k', odds: o(2, 3.9, 4.6, 2.2) }]);
  assert.deepEqual([s.pernas[0].casa, s.pernas[0].tipo], ['b', 'pa']);
});
test('duplo green: conta do relatório (4,40 / 3,61 / 1,88) e P.A. sempre em casas diferentes', () => {
  const g = l => l.map(([casa, odds]) => ({ ...ev(casa, 'Hull', 'Leeds'), chave: 'k', odds }));
  const [d] = montarDuplos(g([['chute', o(4.5, 3.61, 1.8, 4.4, 1.7)], ['vem', o(4.3, 3.4, 1.9, 4.21, 1.88)]]));
  assert.deepEqual(d.pernas.map(p => [p.casa, p.tipo, p.odd]), [['chute', 'pa', 4.4], ['chute', 'sem_pa', 3.61], ['vem', 'pa', 1.88]]);
  assert.equal(d.roi.toFixed(2), '-3.49'); assert.equal(Math.round(d.duplo), 93);
  assert.equal(montarDuplos(g([['chute', o(4.5, 3.61, 1.8, 4.4, 1.88)], ['vem', o(4.3, 3.4, 1.9)]])).length, 0, 'as duas P.A. na mesma casa');
  assert.equal(montarDuplos(g([['chute', o(4.5, 3, 1.8, 3.5, 1.7)], ['vem', o(4.3, 3, 1.9, 3.4, 1.7)]])).length, 0, 'entrada cara demais');
});

const casas = [{ id: '99play', nome: '99play', site: 'https://99play.io', coleta: 'v2' }, { id: 'chute', nome: 'Chute', site: 'https://chute.exemplo', coleta: 'matches' }, { id: 'velvet', nome: 'Velvet', site: 'https://v.exemplo', coleta: 'v2' }, { id: 'betako', nome: 'Betako', coleta: null, motivo: 'bloqueado' }];
const fonte = (eventos, rel = {}) => ({ eventos: () => eventos, casas: () => casas, superodds: () => ({ casas: [] }), relatorio: () => ({ atualizado: new Date().toISOString(), relatorio: [], ...rel }) });
test('API: a surebet traz link do jogo, idade da odd e refaz a conta sem as casas escolhidas', () => {
  const lido = Date.now() - 5e3;
  const l = [['99play', o(2.1, 3.9, 3.6)], ['chute', o(2, 3.9, 4.6)], ['velvet', o(2, 3.5, 4.5)]].map(([c, odds]) => ({ ...ev(c, 'A', 'B'), chave: 'k', odds, lido }));
  const ler = p => responder('/api/v1/surebets', q(p), fonte(l, { desde: { k: 123 } })).corpo;
  const s = ler({}).surebets[0];
  assert.equal(s.desde, 123); assert.ok(ler({}).agora - s.pernas[0].lido >= 5e3);
  assert.deepEqual([s.pernas[0].link, s.pernas[0].noJogo, s.pernas[2].link, s.pernas[2].noJogo], ['https://99play.io/sports#/sport/66/event/77', true, 'https://chute.exemplo/matches/77', true]);
  assert.equal(ler({ fora: 'chute' }).surebets[0].pernas[2].casa, 'velvet');
  assert.equal(ler({ fora: 'chute,velvet' }).surebets.length, 0);
  assert.deepEqual(ler({ fora: 'chute' }).casas.map(c => [c.id, c.jogos]), [['99play', 1], ['chute', 1], ['velvet', 1]], 'a casa tirada continua na lista para voltar');
});
test('API: a surebet do comparador também diz a casa e o tipo', () => {
  const l = [['99play', o(2.1, 3.9, 3.6)], ['chute', o(2, 3.9, 4.6)]].map(([c, odds]) => ({ ...ev(c, 'A', 'B'), chave: 'k', odds }));
  const p = responder('/api/v1/jogo', q({ id: 'k' }), fonte(l)).corpo.jogo.sureBets[0].pernas[2];
  assert.deepEqual([p.casaNome, p.tipo], ['Chute', 'sem_pa']);
});
test('API: se todas as casas falham, a coleta aparece parada mesmo com a busca recente', () => {
  const rel = ultimaBoa => ({ relatorio: [{ casa: 'chute', erro: 'HTTP 500', ultimaBoa }, { casa: 'betako', ultimaBoa: null }] });
  assert.equal(responder('/api/v1/surebets', q({}), fonte([], rel(Date.now() - 7 * 60e3))).corpo.parada, true);
  assert.equal(responder('/api/v1/surebets', q({}), fonte([], rel(Date.now() - 60e3))).corpo.parada, false);
});

// ---------- leitura, com a rede trocada por respostas inventadas ----------
async function comRede(f, corpo) { const antes = globalThis.fetch; globalThis.fetch = f; try { return await corpo(); } finally { globalThis.fetch = antes; } }
const resp = (status, json, cab = {}) => new Response(JSON.stringify(json), { status, headers: cab });
const partida = (id, extra = {}) => ({ id, sport: 'soccer', status: 'scheduled', start: new Date(Date.now() + 864e5).toISOString(), country: 'Inglaterra', competition: 'Premier League', teams: { home: { name: 'A' + id }, away: { name: 'B' + id } },
  odds: { main: [{ selections: [['home', 2], ['draw', 3], ['away', 4]].map(([outcome, price]) => ({ price, canonical: { market: '1x2', outcome }, ...extra })) }] } });

test('falha em um dos dias vira aviso, em vez de passar por leitura completa', async () => {
  let n = 0;
  const r = await comRede(async () => (++n === 2 ? resp(500, {}) : resp(200, { matches: [partida(n)] })), () => buscarCasa(casas[1]));
  assert.equal(r.eventos.length, 2); assert.equal(r.erro, null); assert.match(r.aviso, /incompleta.*HTTP 500/);
  assert.ok(r.eventos.every(e => Date.now() - e.lido < 5000));
});
test('recusa para na hora: a casa não recebe um pedido por liga', async () => {
  let n = 0;
  const menu = { data: Array.from({ length: 30 }, (_, id) => ({ id, count: 5, category: 'Inglaterra', name: 'Premier League' })) };
  const r = await comRede(async url => { if (/championships/.test(url)) return resp(200, menu); n++; return resp(429, {}, { 'retry-after': '1200' }); }, () => buscarCasa(casas[0]));
  assert.ok(n <= 4, `${n} pedidos`); assert.deepEqual(r.recusa, { status: 429, esperar: 1200e3 });
});
test('casa que recusou fica em pausa, cada vez mais longa, e volta quando responde', async () => {
  let t = 1e12, pedidos = 0, resposta = { eventos: [], erro: 'HTTP 403', recusa: { status: 403, esperar: 0 } };
  const rodar = antes => buscarTodas([casas[1]], { antes, agora: () => t, buscar: async () => { pedidos++; return resposta; } });
  const a = await rodar(); assert.equal(a.pausas.chute.dura, 30 * 60e3); assert.equal(a.relatorio[0].erro, 'a casa recusou o acesso');
  t += 3 * 60e3; const b = await rodar(a); assert.equal(pedidos, 1); assert.equal(b.relatorio[0].pausaAte, a.pausas.chute.ate);
  t += 30 * 60e3; const c = await rodar(b); assert.equal(pedidos, 2); assert.equal(c.pausas.chute.dura, 60 * 60e3);
  t += 61 * 60e3; resposta = { eventos: [{ ...ev('chute', 'A', 'B'), lido: t }], erro: null }; const d = await rodar(c);
  assert.deepEqual(d.pausas, {}); assert.equal(d.relatorio[0].ultimaBoa, t);
});
test('casa lenta não segura as outras além do limite', async () => {
  const f = (url, { signal }) => (/chute/.test(url) ? Promise.resolve(resp(200, { matches: [partida(1)] })) : new Promise((_, nao) => signal.addEventListener('abort', () => nao(Object.assign(new Error('x'), { name: 'AbortError' })))));
  const vivo = setInterval(() => {}, 50); // o limite não segura o processo sozinho
  const r = await comRede(f, () => buscarTodas([{ ...casas[0], base: 'https://lenta.exemplo' }, casas[1]], { limiteMs: 200 }));
  clearInterval(vivo);
  assert.match(r.relatorio[0].erro, /demorou demais/); assert.equal(r.relatorio[1].eventos, 1);
});
test('odd suspensa não entra, mesmo com preço', () => {
  const l = x => extrairMatches({ matches: [partida(1, x)] }, 'chute').length;
  assert.equal(l({}), 1);
  for (const x of [{ suspended: true }, { active: false }, { status: 'SUSPENDED' }]) assert.equal(l(x), 0, JSON.stringify(x));
});
test('Super Odds: com os times trocados na casa do fornecedor, a cobertura usa o lado certo', async () => {
  const inicio = Date.now() + 864e5, casa = id => ({ id, nome: id, base: `https://${id}.exemplo`, integracao: id, site: `https://${id}.exemplo/s` });
  const odd = (id, typeId, label, price) => ({ id, typeId, label, price, status: 0 });
  const mercado = { typeId: 1, name: 'Vencedor', odds: [odd(1, 1, 'Barcelona', 4), odd(2, 2, 'Empate', 3.6), odd(3, 3, 'Real Madrid', 1.85)] };
  const buscar = async u => (/events\/77/.test(u) ? { data: { event: { markets: [mercado] }, superOdds: [] } } : { data: [{ id: 'g', eventId: 77, sportId: 66, title: 'Barcelona vs. Real Madrid', startsAt: new Date(inicio).toISOString(), price: 5, basePrice: 4, badge: 'Turbinada', legs: [{ label: 'Barcelona', market: 'Vencedor' }], oddIds: [1] }] });
  // no jogo unificado o Real Madrid é o 1: na 99play ele é o visitante
  const outras = [{ ...ev('99play', 'Real Madrid', 'Barcelona'), chave: 'k', invertido: true, odds: o(1.85, 3.6, 4) }, { ...ev('chute', 'Real Madrid', 'Barcelona'), chave: 'k', odds: o(1.95, 3.5, 9) }];
  const v = criarVigia({ casas: [casa('99play'), casa('br365')], buscar, avisar: false, oddsDasOutras: () => outras });
  await v.lerVitrine(v.casas[1]); await v.atualizarDetalhes();
  const s = v.listar().find(i => i.casa === 'br365').surebet;
  assert.deepEqual(s.lados.map(l => [l.escolha, l.odd, l.casa]), [['Empate', 3.6, '99play'], ['Real Madrid', 1.95, 'chute']]);
});

// ---------- casa em pausa e leitura pela metade ----------
const MIN = 60e3;
const futuro = t => new Date(t + 864e5).toISOString();
const doChute = (t, lido) => ({ ...ev('chute', 'Arsenal', 'Chelsea', { inicio: futuro(t) }), odds: o(2, 3.9, 4.6), lido });
const da99 = (t, lido) => ({ ...ev('99play', 'Arsenal', 'Chelsea', { inicio: futuro(t) }), odds: o(2.1, 3.9, 3.6), lido });
const recusou = { eventos: [], erro: 'HTTP 429', recusa: { status: 429, esperar: 0 }, faltou: true };

test('casa em pausa mantém a odd, com a hora original, e ela some depois de 6 minutos', async () => {
  const t0 = Date.now(); let t = t0, chute = { eventos: [doChute(t0, t0)], erro: null };
  const rodar = antes => buscarTodas([casas[0], casas[1]], { antes, agora: () => t, buscar: async c => (c.id === 'chute' ? chute : { eventos: [da99(t0, t)], erro: null }) });
  const a = await rodar(); assert.equal(montarSurebets(a.eventos).length, 1);
  chute = recusou; t = t0 + 3 * MIN; const b = await rodar(a); // recusou: entra em pausa
  t = t0 + 5.9 * MIN; const c = await rodar(b);                // em pausa: nem pede
  for (const r of [b, c]) {
    const e = r.eventos.find(x => x.casa === 'chute');
    assert.equal(e.lido, t0, 'a idade não recomeça');
    assert.equal(r.relatorio[1].guardados, 1); assert.equal(r.relatorio[1].ultimaBoa, t0); assert.ok(r.relatorio[1].pausaAte);
    assert.equal(montarSurebets(r.eventos).length, 1);
  }
  t = t0 + 6 * MIN + 1; const d = await rodar(c);
  assert.ok(!d.eventos.some(x => x.casa === 'chute')); assert.equal(d.relatorio[1].guardados, 0);
  assert.equal(montarSurebets(d.eventos).length, 0, 'sem a casa, a surebet acaba'); assert.deepEqual(d.desde, {});
});
test('leitura pela metade: completa só a liga que faltou, e a liga lida vazia não traz odd antiga', async () => {
  const t = Date.now(), j = (n, lote, lido) => ({ ...ev('99play', 'A' + n, 'B' + n, { inicio: futuro(t) }), id: `99play:${n}`, lote, lido });
  const antes = { eventos: [j(1, 10, t - MIN), j(2, 20, t - MIN), j(3, 30, t - MIN), j(4, 30, t - 7 * MIN), j(5, 30, t - MIN)], pausas: {}, relatorio: [], desde: {} };
  // liga 10 veio com outro jogo, a 20 veio vazia e a 30 parou no meio: o jogo 5 veio, mas com a odd fechada
  const b = { eventos: [j(6, 10, t)], erro: null, recusa: { status: 429, esperar: 0 }, faltou: [30], vistos: new Set(['99play:6', '99play:5']) };
  const r = await buscarTodas([casas[0]], { antes, agora: () => t, buscar: async () => b });
  assert.deepEqual(r.eventos.map(e => [e.id, e.lido]).sort(), [['99play:3', t - MIN], ['99play:6', t]]);
  const tudo = await buscarTodas([casas[0]], { antes, agora: () => t, buscar: async () => ({ eventos: [], erro: null, faltou: [] }) });
  assert.equal(tudo.eventos.length, 0, 'leitura completa e vazia não deixa jogo antigo');
});
test('jogo guardado com os times trocados não troca de lado a cada leitura', async () => {
  const t = Date.now(), jogo = (casa, m, v, odds) => ({ ...ev(casa, m, v, { inicio: futuro(t) }), odds, lido: t });
  let velvet = { eventos: [jogo('velvet', 'Barcelona', 'Real Madrid', o(4, 3.6, 1.9))], erro: null }, r;
  const buscar = async c => (c.id === 'velvet' ? velvet : { eventos: [jogo(c.id, 'Real Madrid', 'Barcelona', o(1.9, 3.5, 4.1))], erro: null });
  for (let n = 0; n < 4; n++) {
    r = await buscarTodas(casas.slice(0, 3), { antes: r, agora: () => t + n, buscar });
    const e = r.eventos.find(x => x.casa === 'velvet');
    assert.deepEqual([e.mandante, e.odds['1'].sem_pa, e.odds['2'].sem_pa, e.invertido], ['Real Madrid', 1.9, 4, true]);
    velvet = recusou;
  }
});
test('se a vigia das Super Odds está em pausa na casa, a leitura normal também espera', async () => {
  let pedidos = 0; const t = Date.now();
  const r = await buscarTodas([casas[1]], { antes: { eventos: [doChute(t, t - MIN)] }, agora: () => t, pausada: () => t + MIN, buscar: async () => { pedidos++; return recusou; } });
  assert.equal(pedidos, 0); assert.equal(r.eventos.length, 1); assert.equal(r.relatorio[0].pausaAte, t + MIN);
});
test('casa com intervaloMin é lida a cada 6 min; no meio valem as odds guardadas, sem parecer erro', async () => {
  const t0 = Date.now(); let t = t0, pedidos = 0, r;
  const casa = { ...casas[1], intervaloMin: 6 };
  const buscar = async () => { pedidos++; return { eventos: [doChute(t0, t)], erro: null }; };
  const ler = async min => { t = t0 + min * MIN; r = await buscarTodas([casa], { antes: r, agora: () => t, buscar }); return [pedidos, r.eventos.length, r.relatorio[0].erro]; };
  assert.deepEqual(await ler(0), [1, 1, null]);
  assert.deepEqual(await ler(3), [1, 1, null]);
  assert.equal(r.eventos[0].lido, t0, 'a hora da leitura é a original');
  assert.deepEqual(await ler(6), [2, 1, null]);
});
test('a leitura normal pediu calma: as Super Odds seguem, e só o pedido pesado espera', async () => {
  const pedidos = [], ate = Date.now() + MIN;
  const v = criarVigia({ casas: [{ id: 'bettou', nome: 'Bettou', base: 'https://b.exemplo', site: 'https://b.exemplo' }], buscar: async u => { pedidos.push(u); return { data: [] }; }, avisar: false, pausaDaCasa: () => ate });
  const c = v.casas[0];
  await v.lerVitrine(c); await v.lerContagem(c); await v.lerEvento(c, 1); assert.equal(pedidos.length, 3);
  await v.lerNovosJogadores(c).catch(() => {}); await v.varrer(c); assert.equal(pedidos.length, 3);
});
test('e se a própria Super Odd for recusada, ela para, mesmo com a leitura normal livre', async () => {
  let pedidos = 0;
  const v = criarVigia({ casas: [{ id: 'bettou', nome: 'Bettou', base: 'https://b.exemplo', site: 'https://b.exemplo' }], buscar: async () => { pedidos++; throw new Error('HTTP 429'); }, avisar: false });
  for (let n = 0; n < 3; n++) await v.lerVitrine(v.casas[0]).catch(() => {});
  assert.equal(pedidos, 1);
});
test('a casa negou o acesso na leitura normal: a vigia também para', async () => {
  let pedidos = 0, ate = Date.now() + MIN;
  const v = criarVigia({ casas: [{ id: 'br365', nome: 'BR365', base: 'https://b.exemplo', site: 'https://b.exemplo' }], buscar: async () => { pedidos++; return { data: [] }; }, avisar: false, pausaDaCasa: () => ate, negouAcesso: () => true });
  await v.lerVitrine(v.casas[0]).catch(() => {}); assert.equal(pedidos, 0);
  ate = 0; await v.lerVitrine(v.casas[0]); assert.equal(pedidos, 1);
});
test('API: diz quais odds são de casa em pausa, e quantas ainda valem', () => {
  const t = Date.now(), l = [da99(t, t - 5e3), doChute(t, t - 5 * MIN)].map(e => ({ ...e, chave: 'k' }));
  const rel = { relatorio: [{ casa: '99play', eventos: 1, ultimaBoa: t }, { casa: 'chute', eventos: 3, guardados: 3, pausaAte: t + MIN, erro: 'x', ultimaBoa: t - 5 * MIN }] };
  const s = responder('/api/v1/surebets', q({}), fonte(l, rel)).corpo.surebets[0];
  assert.deepEqual(s.pernas.map(p => p.emPausa), s.pernas.map(p => p.casa === 'chute'));
  assert.ok(responder('/api/v1/jogo', q({ id: 'k' }), fonte(l, rel)).corpo.jogo.linhas.find(x => x.casa === 'chute').emPausa);
  const c = responder('/api/v1/estado', q({}), fonte(l, rel)).corpo.casas.find(x => x.id === 'chute');
  assert.equal(c.jogos, 1); assert.equal(c.leitura.guardados, 1); assert.ok(c.leitura.maisVelha >= 5 * MIN);
});

test('duplo green e cobertura da Super Odds também não usam odd vencida', async () => {
  const pa = (casa, odds, lido, t) => ({ ...ev(casa, 'Arsenal', 'Chelsea', { inicio: futuro(t) }), odds, lido });
  const t0 = Date.now(); let t = t0, r, chute = { eventos: [pa('chute', o(1.9, 3.5, 4.4, null, 4.4), t0, t0)], erro: null };
  const buscar = async c => (c.id === 'chute' ? chute : { eventos: [pa('99play', o(2, 3.9, 3.6, 2, null), t, t0)], erro: null });
  r = await buscarTodas(casas.slice(0, 2), { agora: () => t, buscar }); assert.equal(montarDuplos(r.eventos).length, 1);
  chute = recusou; t = t0 + 5 * MIN; r = await buscarTodas(casas.slice(0, 2), { antes: r, agora: () => t, buscar }); assert.equal(montarDuplos(r.eventos).length, 1);
  t = t0 + 7 * MIN; r = await buscarTodas(casas.slice(0, 2), { antes: r, agora: () => t, buscar });
  assert.equal(montarDuplos(r.eventos).length, 0); assert.deepEqual(r.eventos.map(e => e.casa), ['99play'], 'a cobertura da Super Odds lê esta mesma lista');
});

// ---------- menos pedidos às casas v2 ----------
const menuV2 = ids => ({ data: ids.map(id => ({ id, count: 5, category: 'Inglaterra', name: 'Premier League' })) });
const ligaV2 = (id, lados = [2, 3, 4]) => ({ data: { hasMore: false, events: [{ id, sportId: 66, startDate: futuro(Date.now()), category: 'Inglaterra', championship: 'Premier League',
  competitors: [{ name: `Casa${id}` }, { name: `Fora${id}` }], markets: [{ typeId: 1, odds: lados.map((price, i) => ({ typeId: i + 1, price, status: 0 })) }] }] } });
const ehMenu = u => /championships\?/.test(u), ligaDe = u => Number(new URL(u).searchParams.get('championshipId'));

test('v2: um pedido por vez, com folga, e a lista de campeonatos é reaproveitada', async () => {
  const memoria = criarMemoria(), horas = []; let juntos = 0, pico = 0, menus = 0;
  const f = async u => {
    horas.push(Date.now()); pico = Math.max(pico, ++juntos); if (ehMenu(u)) menus++;
    await new Promise(ok => setTimeout(ok, 5)); juntos--;
    return resp(200, ehMenu(u) ? menuV2([1, 2, 3]) : ligaV2(ligaDe(u)));
  };
  const ler = () => comRede(f, () => buscarCasa(casas[2], undefined, { memoria, esperaMs: 40 }));
  const a = await ler(); assert.deepEqual(a.faltou, []); assert.equal(a.eventos.length, 3);
  await ler();
  assert.equal(pico, 1); assert.equal(menus, 1); assert.equal(horas.length, 7);
  assert.ok(horas.slice(1, 4).every((h, i) => h - horas[i] >= 38), 'tem folga entre os pedidos');
});
test('v2: recusa no meio para na hora e diz quais ligas faltaram', async () => {
  const pedidos = [];
  const f = async u => { if (ehMenu(u)) return resp(200, menuV2([1, 2, 3, 4])); pedidos.push(ligaDe(u)); return ligaDe(u) === 2 ? resp(429, {}) : resp(200, ligaV2(ligaDe(u))); };
  const r = await comRede(f, () => buscarCasa(casas[2], undefined, { memoria: criarMemoria(), esperaMs: 0 }));
  assert.deepEqual(pedidos, [1, 2]); assert.deepEqual(r.faltou, [2, 3, 4]); assert.equal(r.recusa.status, 429); assert.ok(r.vistos.has('velvet:1'));
});
test('v2: com ETag, pergunta se mudou; 304 reaproveita os jogos como lidos agora', async () => {
  const memoria = criarMemoria(), marcas = [];
  const f = async (u, { headers }) => {
    marcas.push(headers['If-None-Match']);
    if (headers['If-None-Match']) return new Response(null, { status: 304 });
    return resp(200, ehMenu(u) ? menuV2([1]) : ligaV2(1), { etag: 'W/"abc"' });
  };
  const ler = () => comRede(f, () => buscarCasa(casas[2], undefined, { memoria, esperaMs: 0 }));
  const a = await ler(); await new Promise(ok => setTimeout(ok, 15)); const b = await ler();
  assert.deepEqual(marcas, [undefined, undefined, 'W/"abc"']);
  assert.deepEqual([...b.vistos], [...a.vistos]); assert.equal(b.eventos.length, a.eventos.length); assert.equal(b.erro, null);
  assert.equal(a.eventos.length, 1); assert.ok(b.eventos[0].lido > a.eventos[0].lido);
});
