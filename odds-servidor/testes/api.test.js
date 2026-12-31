'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { responder, autorizado } = require('../lib/api');
const dados = require('../exemplo/dados.json');
const q = o => new URLSearchParams(o);
const fonte = { eventos: () => dados.odds.eventos, relatorio: () => ({ atualizado: new Date().toISOString(), relatorio: [] }), casas: () => require('../casas.json').casas, superodds: () => ({ itens: dados.superodds, casas: [] }) };

test('senha: só o Bearer exato passa', () => {
  const t = 'a'.repeat(32);
  assert.equal(autorizado('Bearer ' + t, t), true);
  for (const c of [undefined, '', t, 'Bearer ', 'Bearer ' + t + 'x', 'bearer ' + t]) assert.equal(autorizado(c, t), false);
});
test('jogos filtram por liga e o jogo abre pelo id', () => {
  const r = responder('/api/v1/jogos', q({ liga: 'premier-league' }), fonte).corpo;
  assert.ok(r.jogos.length && r.jogos.every(j => j.ligaId === 'premier-league'));
  const j = responder('/api/v1/jogo', q({ id: r.jogos[0].id }), fonte);
  assert.equal(j.status, 200); assert.equal(j.corpo.jogo.nome, r.jogos[0].nome);
  assert.ok(Math.abs(j.corpo.jogo.refSure - r.jogos[0].sure) < 1e-9);
});
test('coleta parada há mais de 6 minutos é avisada', () => {
  const com = atualizado => ({ ...fonte, eventos: () => [], relatorio: () => ({ atualizado, relatorio: [] }) });
  for (const velho of [null, new Date(Date.now() - 7 * 60e3).toISOString()])
    for (const x of ['surebets', 'jogos', 'jogo']) { const r = responder('/api/v1/' + x, q({ id: 'a' }), com(velho)); assert.equal(r.status, 200); assert.equal(r.corpo.parada, true, x); }
  assert.equal(responder('/api/v1/surebets', q({}), fonte).corpo.parada, false);
});
test('todas as rotas respondem; rota ou jogo inexistente dá 404', () => {
  for (const x of ['estado', 'superodds', 'surebets', 'jogos']) assert.equal(responder('/api/v1/' + x, q({}), fonte).status, 200, x);
  assert.equal(responder('/api/v1/nada', q({}), fonte).status, 404);
  assert.equal(responder('/api/v1/jogo', q({ id: 'nada' }), fonte).status, 404);
});
test('não liga sem senha forte, a não ser em teste local pedido', () => {
  const casos = [['0.0.0.0', '', ''], ['0.0.0.0', 'curta', ''], ['0.0.0.0', '', '1'], ['127.0.0.1', '', ''], ['127.0.0.1', 'curta', '1']];
  for (const [HOST, ODDS_API_TOKEN, ODDS_SEM_SENHA] of casos) {
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, HOST, PORT: '4999', ODDS_API_TOKEN, ODDS_SEM_SENHA }, timeout: 8000, encoding: 'utf8' });
    assert.equal(r.status, 1); assert.match(r.stderr, /ODDS_API_TOKEN/);
  }
});
test('cada perna da surebet diz a casa e o tipo da odd', () => {
  const ev = (casa, odds) => ({ id: casa, casa, nome: 'Time A x Time B', mandante: 'Time A', visitante: 'Time B', liga: 'L', ligaId: null, inicio: '2027-01-10T18:00:00.000Z', odds });
  const eventos = [ev('br365', { 1: { pa: 3, sem_pa: 3.6 }, X: { sem_pa: 3.6 }, 2: { sem_pa: 2 } }), ev('betaro', { 1: { sem_pa: 2 }, X: { sem_pa: 3 }, 2: { pa: 3.6, sem_pa: 3.5 } })];
  const [s] = responder('/api/v1/surebets', q({}), { ...fonte, eventos: () => eventos }).corpo.surebets;
  assert.deepEqual(s.pernas.map(p => [p.resultado, p.casa, p.tipo]), [['1', 'br365', 'sem_pa'], ['X', 'br365', 'sem_pa'], ['2', 'betaro', 'pa']]);
});
