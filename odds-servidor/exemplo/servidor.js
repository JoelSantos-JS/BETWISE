'use strict';
// Servidor de EXEMPLO: responde a mesma API com dados salvos em 29/12/2026, sem nenhum pedido às casas.
// Serve para desenvolver e testar o BetWise. Uso: node odds-servidor/exemplo/servidor.js
const http = require('node:http');
const { responder, autorizado } = require('../lib/api');
const { chaveEvento } = require('../lib/util');
const { melhoresPorResultado } = require('../lib/odds');
const { CASAS } = require('../lib/superodds');
const casas = require('../casas.json').casas;
const dados = require('./dados.json');

const TOKEN = process.env.ODDS_API_TOKEN || 'exemplo-local-sem-valor-nenhum-0000';
const ligado = Date.now();
// Os jogos salvos andam no tempo junto com o relógio, para continuarem "no futuro"
const passo = ligado - dados.tirado, passoOdds = ligado - dados.odds.tirado;
const eventos = dados.odds.eventos.map(e => ({ ...e, inicio: new Date(Date.parse(e.inicio) + passoOdds).toISOString() }));
// Os dados salvos não têm surebet. Quatro jogos ganham uma odd INVENTADA, só para a tela ter o que mostrar.
{
  const porJogo = new Map();
  for (const e of eventos) { const k = chaveEvento(e); if (!porJogo.has(k)) porJogo.set(k, []); porJogo.get(k).push(e); }
  let n = 0;
  for (const lista of porJogo.values()) {
    if (n === 4) break;
    const m = melhoresPorResultado(lista);
    if (new Set(lista.map(e => e.casa)).size < 3 || !m.every(x => x.odd)) continue;
    const alvo = lista.find(e => e.casa !== m[0].casa && e.casa !== m[1].casa && e.odds['2']);
    if (!alvo) continue;
    const resto = 1 / (1.012 + n * 0.009) - 1 / m[0].odd - 1 / m[1].odd;
    if (resto <= 0.02) continue;
    alvo.odds = { ...alvo.odds, 2: { ...alvo.odds['2'], sem_pa: Math.ceil(100 / resto) / 100 } };
    n++;
  }
}
const itens = dados.superodds.map(i => ({ ...i, inicio: i.inicio + passo, fim: i.fim + passo, visto: Date.now(), primeira: i.primeira + passo, novaEm: i.novaEm ? i.novaEm + passo : null }));

const fonte = {
  eventos: () => eventos,
  relatorio: () => ({ atualizado: new Date(Date.now() - 45e3).toISOString(), relatorio: dados.odds.relatorio }),
  casas: () => casas,
  superodds: () => ({ agora: Date.now(), itens, recusas: [], casas: CASAS.map((c, n) => ({ id: c.id, nome: c.nome, erro: n === 2 ? 'a casa pediu para ir mais devagar' : null, pronta: true, atrasados: 0, idade: n === 2 ? 38e3 : 4e3 + n * 900 })) })
};
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const r = !autorizado(req.headers.authorization, TOKEN) ? { status: 401, corpo: { erro: 'nao_autorizado' } } : responder(u.pathname, u.searchParams, fonte);
  res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ ...r.corpo, exemplo: true }));
}).listen(Number(process.env.PORT || 4020), '127.0.0.1', () => console.log('Servidor de EXEMPLO em http://127.0.0.1:' + (process.env.PORT || 4020)));
