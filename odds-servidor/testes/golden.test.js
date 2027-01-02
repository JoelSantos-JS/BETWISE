'use strict';
// Golden no celular: o que a VPS manda ao site, com casas e site inventados.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net'), http = require('node:http');
const { spawn } = require('node:child_process');
const { criarGolden, serve } = require('../lib/golden');
const { criarVigia, TODAS } = require('../lib/superodds');
const { lerAmbiente } = require('../vps/testar-golden');

const H = 3600e3, t0 = Date.parse('2027-01-02T12:00:00Z'), senha = 's'.repeat(64);
const promo = (id, extra = {}) => ({ id: String(id), title: 'Hull vs. Leeds', subtitle: 'Premier League', startsAt: new Date(t0 + 5 * H).toISOString(), endsAt: new Date(t0 + 5 * H).toISOString(), legs: [{ label: 'Mais de 1,5', market: 'Total de gols' }], price: 1.7, basePrice: 1.4, badge: 'Golden Boost', betsLimit: 2000, eventId: 1, sportId: 66, oddIds: [11], ...extra });
const comum = { badge: 'Odds Turbinadas', betsLimit: undefined };
const [betaro, velvet] = ['betaro', 'velvet'].map(id => TODAS.find(c => c.id === id));

function montar({ casas = [betaro, velvet], responde = () => ({ ok: true, status: 200, json: async () => ({}) }), url = 'https://site.exemplo' } = {}) {
  let agora = t0; const chamadas = [], logs = [], m = { lista: [] };
  m.golden = null; const pedidosCasas = [];
  m.ligarVigia = () => {
    m.v = criarVigia({ casas, avisar: false, agora: () => agora, aoLancar: n => { m.ultima = m.golden.lancou(n); }, buscar: async u => {
      pedidosCasas.push(u);
      if (u.includes('/events/')) return { data: {} };
      return { data: u.includes('boosts') ? { 1: 1 } : [...m.lista] };
    } });
    m.golden = criarGolden({ url, senha, casas, linkNaCasa: m.v.linkNaCasa, espelhos: m.v.espelhos, agora: () => agora, espera: async ms => { agora += ms; }, log: x => logs.push(x),
      pedir: async (u, o) => { chamadas.push({ u, o, corpo: JSON.parse(o.body) }); return responde(chamadas.length); } });
  };
  m.ligarVigia();
  return Object.assign(m, { chamadas, logs, pedidosCasas, passa: ms => { agora += ms; }, ofertas: () => chamadas.flatMap(c => c.corpo.ofertas) });
}

test('a faixa: 1,50 e 2,00 entram; 1,49, 2,01, Super Odd comum e Golden de conta nova não', async () => {
  const m = montar();
  await m.v.lerContagem(betaro); await m.v.lerVitrine(betaro); m.passa(10e3);
  m.lista = [promo('a', { price: 1.49 }), promo('b', { price: 1.5 }), promo('c', { price: 2 }), promo('d', { price: 2.01 }), promo('e', { ...comum })];
  await m.v.lerVitrine(betaro); await m.ultima;
  assert.deepEqual(m.ofertas().map(o => [o.chave.split('|')[1], o.odd]), [['b', 1.5], ['c', 2]]);
  assert.equal(serve({ golden: true, odd: 1.7, novosJogadores: true }), false); assert.equal(serve({ golden: false, odd: 1.7 }), false);
  const [c] = m.chamadas; assert.equal(c.u, 'https://site.exemplo/api/golden/lancou'); assert.equal(c.o.headers.Authorization, `Bearer ${senha}`);
  const o = c.corpo.ofertas[0];
  assert.deepEqual([o.casas, o.link, o.tag, o.jogo], [['Betaro'], 'https://betarobet.com/sports#/sport/66/event/1', 'b|1.5', 'Hull x Leeds']);
});
test('a mesma Golden na Betaro e na VelvetSpin, suspensa e de volta, é um aviso só', async () => {
  const m = montar();
  await m.v.lerContagem(betaro); await m.v.lerVitrine(betaro); await m.v.lerVitrine(velvet);
  m.passa(5e3); m.lista = [promo('a')]; await m.v.lerVitrine(velvet); await m.ultima;
  m.passa(5e3); await m.v.lerVitrine(betaro);
  m.lista = []; m.passa(20e3); await m.v.lerEvento(betaro, 1);
  m.lista = [promo('a')]; m.passa(60e3); await m.v.lerEvento(betaro, 1); await m.v.lerVitrine(velvet);
  m.lista = [promo('a', { price: 1.9 })]; m.passa(60e3); await m.v.lerVitrine(betaro); await m.ultima; // subiu
  assert.equal(m.chamadas.length, 1);
});
test('o que já estava à venda ao ligar não avisa', async () => {
  const m = montar(); m.lista = [promo('a')];
  await m.v.lerVitrine(betaro); await m.v.lerContagem(betaro); await m.v.lerVitrine(velvet); m.passa(10e3); await m.v.lerVitrine(betaro);
  assert.equal(m.chamadas.length, 0);
});
test('site fora do ar: tenta 3 vezes e desiste; recusa não insiste; oferta velha não sai', async () => {
  const lancar = async m => { await m.v.lerContagem(betaro); await m.v.lerVitrine(betaro); m.passa(1e3); m.lista = [promo('a')]; await m.v.lerVitrine(betaro); return m.ultima; };
  const caiu = montar({ responde: () => { throw new Error('rede'); } }); assert.equal(await lancar(caiu), null); assert.equal(caiu.chamadas.length, 3);
  const volta = montar({ responde: n => (n < 2 ? { ok: false, status: 502 } : { ok: true, status: 200, json: async () => ({ enviados: 1 }) }) });
  assert.deepEqual(await lancar(volta), { enviados: 1 }); assert.equal(volta.chamadas.length, 2);
  const nega = montar({ responde: () => ({ ok: false, status: 401 }) }); await lancar(nega); assert.equal(nega.chamadas.length, 1);
  assert.ok(![...caiu.logs, ...nega.logs].join().includes(senha), 'a senha não vai para o log');
  const velha = montar(); await velha.golden.lancou([{ ...promo('x'), golden: true, odd: 1.7, base: 1.4, casa: 'betaro', pernas: [], inicio: t0 + H, novaEm: t0 - 3 * 60e3 }]); assert.equal(velha.chamadas.length, 0);
});
test('sem endereço do site, ou sem https, fica desligado', async () => {
  for (const url of ['', undefined, 'http://site.exemplo', 'nada']) assert.equal(criarGolden({ url, senha }).ligado, false);
  assert.equal(criarGolden({ url: 'https://site.exemplo', senha: '' }).ligado, false);
  assert.deepEqual(lerAmbiente('PORT=3000\nODDS_API_TOKEN=abc\nBETWISE_URL="https://x.y"\n'), { ODDS_API_TOKEN: 'abc', BETWISE_URL: 'https://x.y' });
});
test('a Golden no celular não muda os pedidos às casas', async () => {
  const rodar = async url => { const m = montar({ url }); await m.v.lerContagem(betaro); await m.v.lerVitrine(betaro); m.passa(1e3); m.lista = [promo('a')]; await m.v.lerVitrine(betaro); await m.v.lerVitrine(velvet); return m.pedidosCasas; };
  assert.deepEqual(await rodar('https://site.exemplo'), await rodar(''));
});

test('servidor de verdade: lançou, o site recebe uma vez; reiniciou, não repete', { timeout: 60000 }, async t => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'golden-')), raiz = path.resolve(__dirname, '..');
  for (const x of ['package.json', 'server.js', 'lib', 'public']) fs.cpSync(path.join(raiz, x), path.join(pasta, x), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'casas.json'), JSON.stringify({ casas: ['betaro', 'velvet'].map(id => ({ id, nome: id, site: `https://${id}.exemplo`, base: `https://${id}.exemplo/api`, coleta: 'v2' })) }));
  fs.writeFileSync(path.join(pasta, 'falsas.js'), `
const fs = require('node:fs'), arq = require('node:path').join(__dirname, 'lancou'), real = globalThis.fetch, inicio = new Date(Date.now() + 864e5).toISOString();
const item = (id, price) => ({ id, eventId: 77, sportId: 66, title: 'A vs. B', startsAt: inicio, endsAt: inicio, price, basePrice: 1.3, badge: 'Golden Boost', betsLimit: 100, legs: [{ label: 'Sim', market: 'Ambas' }], oddIds: [1] });
globalThis.fetch = async (u, o) => {
  if (String(u).startsWith('http://127.0.0.1')) return real(u, o);
  const l = [item('velha', 1.6), ...(fs.existsSync(arq) ? [item('nova', 1.65), item('alta', 2.01)] : [])];
  return new Response(JSON.stringify({ data: /boosts/.test(u) ? { 77: l.length } : /events\\//.test(u) ? {} : /promotions/.test(u) ? l : [] }), { status: 200 });
};`);
  const recebidas = [], site = http.createServer((q, r) => { let c = ''; q.on('data', x => { c += x; }); q.on('end', () => { recebidas.push({ url: q.url, senha: q.headers.authorization, ...JSON.parse(c) }); r.setHeader('Content-Type', 'application/json'); r.end('{}'); }); });
  const portaDe = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));
  const doSite = await portaDe(site), livre = net.createServer(), porta = await portaDe(livre); await new Promise(ok => livre.close(ok));
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(porta), ODDS_API_TOKEN: senha, BETWISE_URL: `http://127.0.0.1:${doSite}` };
  let p; const ligar = () => { p = spawn(process.execPath, ['--require', './falsas.js', 'server.js'], { cwd: pasta, env, stdio: 'ignore' }); }, parar = async () => { const fim = new Promise(ok => p.once('exit', ok)); p.kill(); await fim; };
  t.after(async () => { await parar(); site.close(); fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  const pronta = async () => { for (let i = 0; i < 60; i++) { const r = await fetch(`http://127.0.0.1:${porta}/api/v1/superodds`, { headers: { Authorization: `Bearer ${senha}` } }).then(x => x.json()).catch(() => null); if (r && r.casas.every(c => c.pronta)) return; await new Promise(x => setTimeout(x, 250)); } throw new Error('não ficou pronta'); };
  ligar(); await pronta(); assert.equal(recebidas.length, 0, 'à venda ao ligar: não avisa');
  fs.writeFileSync(path.join(pasta, 'lancou'), '');
  for (let i = 0; i < 48 && !recebidas.length; i++) await new Promise(x => setTimeout(x, 250));
  await new Promise(x => setTimeout(x, 6000)); // a outra casa da mesma lista também lê
  assert.deepEqual(recebidas.map(r => [r.url, r.senha === `Bearer ${senha}`, r.ofertas.map(o => o.odd)]), [['/api/golden/lancou', true, [1.65]]]);
  await parar(); ligar(); await pronta(); await new Promise(x => setTimeout(x, 6000));
  assert.equal(recebidas.length, 1, 'reiniciar não repete');
});
