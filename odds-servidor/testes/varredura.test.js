'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { criarLeitor } = require('../lib/estante');

test('varredura: jogo perto volta antes, hoje vem antes de amanhã, e ninguém passa do teto por minuto', async () => {
  const H = 3600e3, t0 = Date.parse('2027-01-02T14:00:00Z'); let agora = t0;
  const casas = ['99play', 'betaro', 'br365', 'superscore', 'chute', 'amazonia', 'jogada7'].map((id, n) => ({ id, coleta: n < 3 ? 'v2' : 'matches', base: `https://${id}`, mercados: { porMinuto: 4 } }));
  // 4 começam logo, 20 mais tarde (o último às 2h da madrugada: ainda é hoje) e 15 amanhã
  const em = n => t0 + (n < 4 ? 1.5 : n < 23 ? 3 + (n % 8) : n < 24 ? 15 : 21) * H, tipo = n => (n < 4 ? 'perto' : n < 24 ? 'hoje' : 'amanha');
  const eventos = Array.from({ length: 39 }, (_, n) => casas.map(c => ({ id: `${c.id}:${1000 + n}`, casa: c.id, chave: `k${n}`, inicio: new Date(em(n)).toISOString() }))).flat();
  const pedidos = [], estante = { doV2() {}, doMatches() {} };
  const l = criarLeitor({ casas: () => casas, estante, eventos: () => eventos, agora: () => agora, buscar: async u => { pedidos.push({ t: agora, casa: u.split('/')[2], n: Number(/(\d+)$/.exec(u)[1]) - 1000 }); return { data: { event: {} } }; } });
  for (let i = 0; i < 20 * 60; i++) { await l.volta(); agora += 3000; }

  for (const c of casas) {
    const dela = pedidos.filter(p => p.casa === c.id);
    for (const p of dela) {
      assert.ok(dela.filter(q => q.t >= p.t && q.t < p.t + 60e3).length <= 4, `${c.id} passou de 4 por minuto`);
      assert.ok(!dela.some(q => q !== p && q.n === p.n && q.t >= p.t && q.t - p.t < 120e3), 'a mesma página duas vezes em 2 min');
    }
  }
  const v2 = pedidos.filter(p => ['99play', 'betaro', 'br365'].includes(p.casa)), media = k => { const ns = [...Array(39).keys()].filter(n => tipo(n) === k); return 60 / (v2.filter(p => tipo(p.n) === k).length / ns.length); };
  assert.ok(media('perto') < media('hoje') && media('hoje') < 5 && media('amanha') > 2 * media('hoje'), `${media('perto')} ${media('hoje')} ${media('amanha')}`);
  const primeira = n => v2.find(p => p.n === n).t;
  assert.ok(Math.max(...[...Array(24).keys()].map(primeira)) < Math.min(...[...Array(15).keys()].map(n => primeira(n + 24))), 'a primeira volta passa por hoje inteiro antes de amanhã');
});
