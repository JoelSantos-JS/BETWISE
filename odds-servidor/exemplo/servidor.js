'use strict';
// Servidor de EXEMPLO: responde a mesma API com dados salvos, sem nenhum pedido às casas.
// Serve para desenvolver e testar o BetWise. Uso: node odds-servidor/exemplo/servidor.js
const http = require('node:http');
const { autorizado } = require('../lib/api');
const { responderExemplo } = require('./fonte');

const TOKEN = process.env.ODDS_API_TOKEN || 'exemplo-local-sem-valor-nenhum-0000';
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const r = autorizado(req.headers.authorization, TOKEN) ? responderExemplo(u.pathname, u.searchParams) : { status: 401, corpo: { erro: 'nao_autorizado', exemplo: true } };
  res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(r.corpo));
}).listen(Number(process.env.PORT || 4020), '127.0.0.1', () => console.log('Servidor de EXEMPLO em http://127.0.0.1:' + (process.env.PORT || 4020)));
