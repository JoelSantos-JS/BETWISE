'use strict';
// Liga o servidor DE VERDADE numa cópia temporária, com a rede para fora cortada: nenhuma casa recebe pedido.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');

const raiz = path.resolve(__dirname, '..'), senha = 'a'.repeat(64);
function copia(t) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'odds-'));
  t.after(async () => { if (t.servidor) { const fim = new Promise(ok => t.servidor.once('exit', ok)); if (t.servidor.exitCode === null && t.servidor.signalCode === null) { t.servidor.kill(); await fim; } } fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  for (const x of ['casas.json', 'package.json', 'server.js', 'lib', 'public', 'vps']) fs.cpSync(path.join(raiz, x), path.join(pasta, x), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'sem-rede.js'), "globalThis.fetch = async () => { throw new Error('rede cortada no teste'); };");
  // Configuração fixa: desligar uma casa de verdade não pode quebrar o teste
  const cfg = JSON.parse(fs.readFileSync(path.join(pasta, 'casas.json'), 'utf8'));
  cfg.casas = cfg.casas.filter(c => ['bettou', '99play', 'chute', 'betako'].includes(c.id)).map(c => ({ ...c, coleta: { bettou: 'v2', '99play': 'v2', chute: 'matches' }[c.id] || null }));
  fs.writeFileSync(path.join(pasta, 'casas.json'), JSON.stringify(cfg));
  return pasta;
}
const portaLivre = () => new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const ambiente = extra => { const e = { ...process.env, HOST: '127.0.0.1', ...extra }; if (!extra.ODDS_API_TOKEN) delete e.ODDS_API_TOKEN; delete e.ODDS_SEM_SENHA; return e; };

test('servidor com senha: só a API responde, e avisa que a coleta está parada', async t => {
  const pasta = copia(t), porta = await portaLivre(), url = `http://127.0.0.1:${porta}`;
  const p = spawn(process.execPath, ['--require', './sem-rede.js', 'server.js'], { cwd: pasta, env: ambiente({ PORT: String(porta), ODDS_API_TOKEN: senha }), stdio: 'ignore' });
  t.servidor = p;
  const ler = (rota, s = senha) => fetch(url + rota, { headers: s ? { Authorization: `Bearer ${s}` } : {} });
  for (let i = 0; ; i++) { try { await ler('/api/v1/estado'); break; } catch (e) { if (i > 50) throw e; await new Promise(r => setTimeout(r, 100)); } }

  assert.equal((await ler('/api/v1/estado', '')).status, 401);
  assert.equal((await ler('/api/v1/estado', 'b'.repeat(64))).status, 401);
  assert.equal((await ler('/')).status, 404, 'as telas antigas ficam fechadas');
  const estado = await (await ler('/api/v1/estado')).json();
  assert.equal(estado.casas.filter(c => c.ativa).length, 3);
  for (const rota of ['superodds', 'surebets', 'jogos']) assert.equal((await ler(`/api/v1/${rota}`)).status, 200, rota);
  assert.deepEqual((await (await ler('/api/v1/surebets')).json()).surebets, []);
});

test('porta ocupada: encerra em vez de ler as casas sem atender', async t => {
  const pasta = copia(t), dono = net.createServer(); await new Promise(ok => dono.listen(0, '127.0.0.1', ok));
  t.after(() => dono.close());
  const p = spawn(process.execPath, ['--require', './sem-rede.js', 'server.js'], { cwd: pasta, env: ambiente({ PORT: String(dono.address().port), ODDS_API_TOKEN: senha }), stdio: 'ignore' });
  t.servidor = p; assert.equal(await new Promise(ok => p.once('exit', ok)), 1);
  assert.equal(fs.existsSync(path.join(pasta, 'data')), false);
});

test('não liga sem senha, nem com senha curta', t => {
  const pasta = copia(t);
  for (const s of ['', 'curta']) assert.equal(spawnSync(process.execPath, ['--require', './sem-rede.js', 'server.js'], { cwd: pasta, env: ambiente({ PORT: '0', ODDS_API_TOKEN: s }), timeout: 10000 }).status, 1);
});

test('conferir-casas não pede nada sem a confirmação, e aponta a casa que falhou', t => {
  const pasta = copia(t), roda = (extra, ...a) => spawnSync(process.execPath, ['--require', './sem-rede.js', 'vps/conferir-casas.js', ...a], { cwd: pasta, env: ambiente(extra), encoding: 'utf8', timeout: 20000 });
  assert.equal(roda({}, 'bettou').status, 2);
  const r = roda({ ODDS_CONFERIR: 'vps' }, 'bettou');
  assert.equal(r.status, 1); assert.match(r.stdout, /^FALHA +Bettou: 0 jogos/);
});

test('respostas grandes saem comprimidas para quem aceita, e iguais às normais', async t => {
  const pasta = copia(t), porta = await portaLivre();
  const arquivo = path.join(pasta, 'casas.json'), cfg = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  for (let i = 0; i < 40; i++) cfg.casas.push({ id: `extra${i}`, nome: `Casa extra ${i}`, site: 'https://exemplo.invalid', coleta: null });
  fs.writeFileSync(arquivo, JSON.stringify(cfg));
  t.servidor = spawn(process.execPath, ['--require', './sem-rede.js', 'server.js'], { cwd: pasta, env: ambiente({ PORT: String(porta), ODDS_API_TOKEN: senha }), stdio: 'ignore' });
  const ler = codificacao => new Promise((ok, erro) => require('node:http').get({ host: '127.0.0.1', port: porta, path: '/api/v1/estado', headers: { Authorization: `Bearer ${senha}`, ...(codificacao && { 'Accept-Encoding': codificacao }) } }, r => {
    const partes = []; r.on('data', d => partes.push(d)); r.on('end', () => ok({ tipo: r.headers['content-encoding'], corpo: Buffer.concat(partes) }));
  }).on('error', erro));
  for (let i = 0; ; i++) { try { await ler(); break; } catch (e) { if (i > 50) throw e; await new Promise(r => setTimeout(r, 100)); } }
  const normal = await ler(), menor = await ler('gzip, deflate, br');
  assert.equal(normal.tipo, undefined); assert.equal(menor.tipo, 'gzip');
  assert.ok(menor.corpo.length < normal.corpo.length / 3);
  assert.deepEqual(JSON.parse(require('node:zlib').gunzipSync(menor.corpo)).casas.map(c => c.id), JSON.parse(normal.corpo).casas.map(c => c.id));
});

test('casas do repositório: a desligada não recebe pedido, nem das Super Odds, e cada uma religa sozinha', async t => {
  const pasta = copia(t), arquivo = path.join(pasta, 'casas.json'), { casas } = JSON.parse(fs.readFileSync(path.join(raiz, 'casas.json'), 'utf8'));
  fs.writeFileSync(path.join(pasta, 'sem-rede.js'), "globalThis.fetch = async u => { require('node:fs').appendFileSync(__dirname + '/pedidos', u + '\\n'); throw new Error('rede cortada no teste'); };");
  assert.ok(casas.every(c => c.coleta ? c.coleta === c.formato : c.motivo), 'desligada tem motivo; ligada usa o formato dela');
  assert.deepEqual(casas.filter(c => !c.coleta).map(c => c.id).sort(), ['betako', 'betfury', 'bingocasa', 'fut365', 'futamina']);
  const pedidos = async ligada => {
    fs.rmSync(path.join(pasta, 'pedidos'), { force: true }); fs.rmSync(path.join(pasta, 'data'), { recursive: true, force: true });
    fs.writeFileSync(arquivo, JSON.stringify({ casas: casas.map(c => ({ ...c, coleta: c.id === ligada ? c.formato : null })) }));
    const p = spawn(process.execPath, ['--require', './sem-rede.js', 'server.js'], { cwd: pasta, env: ambiente({ PORT: String(await portaLivre()), ODDS_API_TOKEN: senha }), stdio: 'ignore' });
    await new Promise(r => setTimeout(r, 1500)); const fim = new Promise(ok => p.once('exit', ok)); p.kill(); await fim;
    return fs.existsSync(path.join(pasta, 'pedidos')) ? fs.readFileSync(path.join(pasta, 'pedidos'), 'utf8').trim().split('\n') : [];
  };
  assert.deepEqual(await pedidos(null), []);
  const soBettou = await pedidos('bettou');
  assert.ok(soBettou.length > 1 && soBettou.every(u => new URL(u).hostname === 'bettou.com'), soBettou.join(' '));
});
