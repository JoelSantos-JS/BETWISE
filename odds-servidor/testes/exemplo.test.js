'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { responderExemplo, fonteDeExemplo } = require('../exemplo/fonte');
const casas = require('../casas.json').casas;
const q = o => new URLSearchParams(o);

test('exemplo: toda resposta vem marcada, sem pedido à rede e sem jogo vencido', () => {
  const antes = globalThis.fetch; globalThis.fetch = () => { throw new Error('rede no exemplo'); };
  try {
    for (const r of ['estado', 'superodds', 'surebets', 'jogos']) { const x = responderExemplo('/api/v1/' + r, q({})); assert.equal(x.status, 200, r); assert.equal(x.corpo.exemplo, true, r); }
    for (const h of [0, 20, 29, 31, 500]) { const t = Date.now() + h * 60e3; assert.ok(fonteDeExemplo(t).eventos().every(e => Date.parse(e.inicio) > t), `${h} min`); }
  } finally { globalThis.fetch = antes; }
});
test('exemplo: link de jogo aberto antes continua valendo; link da casa não aponta para jogo vencido', () => {
  const j = responderExemplo('/api/v1/jogos', q({})).corpo.jogos[0];
  const r = responderExemplo('/api/v1/jogo', q({ id: j.id.replace(/\d{4}-\d\d-\d\dT.*/, '2026-01-01T00:00:00.000Z') })).corpo.jogo;
  assert.equal(r.nome, j.nome);
  const sites = new Set(casas.map(c => c.site));
  assert.ok(r.linhas.every(l => sites.has(l.link) && !l.noJogo));
});
test('exemplo: uma Super Odd é lançada por minuto, igual em qualquer cópia do servidor', () => {
  const t = Math.floor(Date.now() / 60e3) * 60e3, novas = x => fonteDeExemplo(x).superodds().itens.filter(i => i.novaEm);
  assert.equal(novas(t + 1).filter(i => i.novaEm === t).length, 1);
  assert.equal(novas(t + 60e3).filter(i => i.novaEm === t + 60e3).length, 1);
});
