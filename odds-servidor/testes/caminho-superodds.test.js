'use strict';
// O caminho inteiro das Super Odds no servidor DE VERDADE, com casas inventadas no lugar da internet:
// leitura, lançamento novo, apostas da Golden, surebet com a outra casa, casa que recusa e a resposta da API.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');

const raiz = path.resolve(__dirname, '..'), senha = 'c'.repeat(64);
const FALSAS = `
const fs = require('node:fs'), arq = require('node:path').join(__dirname, 'lancou');
const inicio = new Date(Date.now() + 864e5).toISOString();
const odd = (id, typeId, label, price) => ({ id, typeId, label, price, status: 0 });
const mercado = { typeId: 18, name: 'Total', odds: [odd(1, 12, 'Mais de 2,5', 1.8), odd(2, 13, 'Menos de 2,5', 2.05)] };
const item = (id, eventId, price, extra) => ({ id, eventId, sportId: 66, title: 'Time A vs. Time B', subtitle: 'Liga', startsAt: inicio, endsAt: inicio, price, basePrice: 1.8, badge: 'Golden Boost', betsLimit: 100, legs: [{ label: 'Mais de 2,5', market: 'Total' }], oddIds: [1], ...extra });
const golden = item('g1', 77, 2.1), nova = item('g2', 77, 2.2);
globalThis.fetch = async u => {
  const json = (status, corpo) => new Response(JSON.stringify(corpo), { status });
  if (/bettou/.test(u)) return json(403, {});
  const minhas = /99play|ctech/.test(u) ? [golden, ...(fs.existsSync(arq) ? [nova] : [])] : [];
  if (/promotions\\/boosts/.test(u)) return json(200, { data: minhas.length ? { 77: minhas.length } : {} });
  if (/variant=welcome/.test(u)) return json(200, { data: [] });
  if (/promotions/.test(u)) return json(200, { data: minhas });
  if (/events\\/77/.test(u)) return json(200, { data: { event: { live: false, markets: [mercado] }, superOdds: minhas.map(i => ({ id: i.id, price: i.price, count: 40, exhausted: false })) } });
  return json(200, { data: [] });
};`;

test('lançamento chega à API com surebet, link e situação das casas', { timeout: 29000 }, async t => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'super-'));
  for (const x of ['package.json', 'server.js', 'lib', 'public']) fs.cpSync(path.join(raiz, x), path.join(pasta, x), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'casas-falsas.js'), FALSAS);
  fs.writeFileSync(path.join(pasta, 'casas.json'), JSON.stringify({ casas: ['99play', 'br365', 'bettou'].map(id => ({ id, nome: id, site: `https://${id}.exemplo`, base: `https://${id}.exemplo/api`, coleta: 'v2' })) }));
  const porta = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(porta), ODDS_API_TOKEN: senha };
  delete env.ODDS_SEM_SENHA;
  const p = spawn(process.execPath, ['--require', './casas-falsas.js', 'server.js'], { cwd: pasta, env, stdio: 'ignore' });
  t.after(async () => { const fim = new Promise(ok => p.once('exit', ok)); p.kill(); await fim; fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

  const ler = async () => (await fetch(`http://127.0.0.1:${porta}/api/v1/superodds`, { headers: { Authorization: `Bearer ${senha}` } })).json();
  const ate = async (ok, seg) => { for (let i = 0; i < seg * 4; i++) { const r = await ler().catch(() => null); if (r && ok(r)) return r; await new Promise(x => setTimeout(x, 250)); } throw new Error('não chegou: ' + JSON.stringify(await ler())); };

  const antes = await ate(r => r.itens.length === 1 && r.itens[0].surebet && r.casas.find(c => c.id === '99play').pronta, 10);
  const [g] = antes.itens;
  assert.equal(g.novaEm, null, 'o que já estava no ar não é lançamento');
  assert.deepEqual([g.golden, g.apostas, g.esgotada, g.link], [true, 40, false, 'https://99play.io/sports#/sport/66/event/77']);
  assert.deepEqual(g.surebet.lados.map(l => [l.casa, l.escolha, l.odd, l.link]), [['br365', 'Menos de 2,5', 2.05, 'https://br365.xyz/sports#/sport/66/event/77']]);
  assert.ok(Math.abs(g.surebet.lucro - (1 / (1 / 2.1 + 1 / 2.05) - 1) * 100) < 1e-9);
  assert.match(antes.casas.find(c => c.id === 'bettou').erro, /403|recusou/);

  fs.writeFileSync(path.join(pasta, 'lancou'), '');
  const depois = await ate(r => r.itens.some(i => i.id === 'g2'), 12);
  const n = depois.itens.find(i => i.id === 'g2');
  assert.ok(depois.agora - n.novaEm < 5000 && n.novaEm, 'lançamento marcado na hora');
});
