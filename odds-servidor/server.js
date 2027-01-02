'use strict';
const http = require('node:http');
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { ROOT } = require('./lib/util');
const { eventosValidos, lerConfig, atualizarCacheDeOdds, lerRelatorio, faltaParaBuscar, pausaDaCasa, negouAcesso } = require('./lib/datasource');
const render = require('./lib/render');
const { chaveEvento } = require('./lib/util');

const { criarVigia, juntarOfertas, lerJSON } = require('./lib/superodds');
const { criarJusto } = require('./lib/justo');
const { criarGolden } = require('./lib/golden');
const { responder, autorizado } = require('./lib/api');
const { criarEstante, criarLeitor } = require('./lib/estante');
const { comJogadores } = require('./lib/jogadores');

// Todos os mercados dos jogos cujas páginas as Super Odds e o valor justo já leem
const estante = comJogadores(criarEstante());
let respostaSuper = null;
const vigia = criarVigia({
  aoLancar: novas => { respostaSuper = null; golden.lancou(novas).catch(() => {}); logoDepois(); }, // lançamento não espera a resposta guardada vencer
  aoLerJogo: (casa, id, evento, oferta) => estante.doV2(casa, id, evento, oferta),
  pausaDaCasa,
  negouAcesso,
  oddMaxima: lerConfig().superOddMaxima,
  oddsDasOutras: () => {
    const casas = Object.fromEntries(lerConfig().casas.map(c => [c.id, c]));
    return eventosValidos().map(e => ({ ...e, casaNome: (casas[e.casa] || {}).nome, casaSite: (casas[e.casa] || {}).site }));
  }
});

// Golden de 1,50 a 2,00 no celular: quem manda o aviso é o site (BETWISE_URL), com a mesma senha
const golden = criarGolden({ url: process.env.BETWISE_URL, senha: process.env.ODDS_API_TOKEN, casas: vigia.casas, linkNaCasa: vigia.linkNaCasa, espelhos: vigia.espelhos });

// Entra depois do aviso, um jogo por vez: nunca atrasa o lançamento
const justo = criarJusto({
  eventos: eventosValidos,
  contrario: i => vigia.precoDosDoisLados(i),
  ligada: id => lerConfig().casas.some(c => c.id === id && c.coleta),
  emPausa: id => Date.now() < pausaDaCasa(id),
  aoLerJogo: (casa, id, d, item) => estante.doMatches(casa, id, d, { esporte: { 66: 'futebol', 67: 'basquete' }[item.esporteId], inicio: item.inicio, liga: item.liga })
});
// Desligado até casas.json ter "mercados" na casa: sem isso, nenhum pedido a mais
const leitor = criarLeitor({
  casas: () => lerConfig().casas, estante, eventos: eventosValidos, buscar: lerJSON,
  parada: id => Date.now() < pausaDaCasa(id) || Date.now() < vigia.pausaAte(id),
  integracao: Object.fromEntries(vigia.casas.map(c => [c.id, c.integracao]))
});
const JUSTO_MS = 15e3;
let ultimoJusto = 0, marcado = null;
// Lançamento adianta a vez dele, mas nunca com menos de 5 s entre o fim de um jogo e o começo do outro
function logoDepois() {
  if (!marcado) marcado = setTimeout(() => { marcado = null; valorJusto(); }, Math.max(300, ultimoJusto + 5000 - Date.now())).unref();
}
function valorJusto() {
  if (Date.now() - ultimoJusto < 5000) return;
  ultimoJusto = Date.now();
  justo.atualizar(vigia.listar()).catch(e => console.error('Falha no valor justo:', e.message)).finally(() => { ultimoJusto = Date.now(); });
}

const fonte = {
  eventos: () => eventosValidos(),
  relatorio: () => lerRelatorio(),
  casas: () => lerConfig().casas,
  superodds: () => superoddsAgora(),
  grupos: (eventos, opcoes) => estante.grupos(eventos, opcoes),
  jogadores: id => estante.jogadores(id),
  leitor: () => leitor.situacao()
};
function superoddsAgora() {
  const agora = Date.now();
  if (respostaSuper && agora - respostaSuper.agora < 2000) return respostaSuper;
  const itens = juntarOfertas(vigia).map(i => ({ ...i, justo: justo.de(i) }));
  respostaSuper = {
    agora, itens, recusas: vigia.recusas.filter(r => agora - r.em < 600e3),
    casas: vigia.casas.map(c => ({ id: c.id, nome: c.nome, erro: vigia.estado[c.id].erro, pronta: vigia.estado[c.id].pronta, atrasados: vigia.estado[c.id].atrasados, idade: vigia.estado[c.id].ok ? agora - vigia.estado[c.id].ok : null }))
  };
  return respostaSuper;
}

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const TOKEN = process.env.ODDS_API_TOKEN || '';
const PUBLIC_DIR = path.join(ROOT, 'public');
const INTERVALO_MS = 3 * 60 * 1000;

// ------------------------------------------------------------
// CLI: node server.js [--cache todos] [--port 3000]
// ------------------------------------------------------------
async function cli() {
  const args = process.argv.slice(2);
  if (args.includes('--cache')) {
    console.log('Buscando odds das casas...');
    try {
      const r = await atualizarCacheDeOdds();
      console.log(`Cache atualizado: ${r.quantidade} eventos.`);
      for (const rel of r.relatorio) {
        console.log(`  - ${rel.nome} (${rel.casa}): ${rel.eventos} eventos${rel.erro ? '  [' + rel.erro + ']' : ''}`);
      }
    } catch (e) {
      console.error('Falha ao atualizar cache:', e.message);
      process.exitCode = 1;
    }
  }
}

// ------------------------------------------------------------
// Helpers de resposta
// ------------------------------------------------------------
function send(res, status, body, type = 'text/html; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function sendJSON(res, status, obj) {
  const corpo = JSON.stringify(obj);
  // As listas têm centenas de KB e muito texto repetido: comprimidas, chegam bem menores ao site
  if (corpo.length < 2048 || !/\bgzip\b/.test((res.req && res.req.headers['accept-encoding']) || '')) return send(res, status, corpo, 'application/json; charset=utf-8');
  zlib.gzip(corpo, { level: 4 }, (erro, dados) => {
    if (erro) return send(res, status, corpo, 'application/json; charset=utf-8');
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
    res.end(dados);
  });
}

function serveStatic(req, res, pathname) {
  const rel = pathname.replace(/^\/+/, '');
  if (rel.includes('..')) return false;
  const file = path.join(PUBLIC_DIR, rel === '' ? 'index.html' : rel);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  const tipos = {
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon'
  };
  res.writeHead(200, {
    'Content-Type': tipos[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache'
  });
  fs.createReadStream(file).pipe(res);
  return true;
}

function eventosCache() {
  return eventosValidos();
}

function eventosCasasAtuais() {
  const cache = eventosCache();
  const atualizado = lerRelatorio().atualizado || null;
  return { eventos: cache, atualizado };
}

// ------------------------------------------------------------
// Roteador
// ------------------------------------------------------------
function roteador(req, res) {
  const u = new URL(req.url, 'http://localhost');
  let pathname;
  try { pathname = decodeURIComponent(u.pathname); } catch { return sendJSON(res, 400, { erro: 'pedido_invalido' }); }
  const q = u.searchParams;

  // API usada pelo BetWise. Com senha definida (na VPS), só ela responde: as telas antigas ficam fechadas.
  if (TOKEN && !autorizado(req.headers.authorization, TOKEN)) return sendJSON(res, 401, { erro: 'nao_autorizado' });
  if (pathname.startsWith('/api/v1/')) {
    const r = responder(pathname, q, fonte);
    return sendJSON(res, r.status, r.corpo);
  }
  if (TOKEN) return sendJSON(res, 404, { erro: 'nao_encontrado' });

  if (pathname.startsWith('/styles.css') || pathname.startsWith('/app.js') || pathname === '/superodds.js') {
    if (serveStatic(req, res, pathname)) return;
  }

  if (pathname === '/superodds') return send(res, 200, render.renderSuperodds());
  if (pathname === '/api/superodds') return sendJSON(res, 200, superoddsAgora());

  const { eventos, atualizado } = eventosCasasAtuais();

  if (pathname === '/') {
    return send(res, 200, render.renderListaJogos(eventos, atualizado, q.get('liga')));
  }

  if (pathname === '/jogo') {
    const id = q.get('id') || '';
    if (!id) return send(res, 400, render.renderPagina('inicio', 'Erro', '<div class="semJogos">Parâmetro <code>id</code> ausente.</div>'));
    return send(res, 200, render.renderComparador(id, eventos, atualizado));
  }

  if (pathname === '/surebets') {
    return send(res, 200, render.renderSurebets(eventos, atualizado));
  }

  if (pathname === '/casas') {
    return send(res, 200, render.renderCasas());
  }

  if (pathname === '/api/jogos') {
    const jogos = [];
    const grupos = require('./lib/odds').gruposDoCache(eventos);
    for (const [k, lista] of grupos) {
      jogos.push({
        id: k,
        nome: require('./lib/odds').nomeAmigavel(lista[0].nome || k),
        liga: lista[0].liga || '',
        inicio: lista[0].inicio || '',
        casas: new Set(lista.map(e => e.casa)).size
      });
    }
    return sendJSON(res, 200, { jogos, atualizado });
  }

  if (pathname === '/api/comparador') {
    const id = q.get('id') || '';
    const comp = require('./lib/odds').montarComparador(id, eventos.filter(e => chaveEvento(e) === id));
    return sendJSON(res, comp ? 200 : 404, comp || { erro: 'jogo não encontrado' });
  }

  if (pathname === '/api/surebets') {
    const minROI = Number(q.get('minROI') || 0);
    const lista = require('./lib/odds').montarSurebets(eventos, { minROI });
    return sendJSON(res, 200, { total: lista.length, surebets: lista });
  }

  if (pathname === '/api/casas') {
    const { casas } = lerConfig();
    return sendJSON(res, 200, { casas });
  }

  if (pathname === '/api/health') {
    return sendJSON(res, 200, { ok: true, eventos: eventos.length, casas: lerConfig().casas.length, atualizado });
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return send(res, 404, render.renderPagina('inicio', '404', `<div class="semJogos">Página não encontrada: ${esc(pathname)}</div>`));
}

// ------------------------------------------------------------
// Busca periódica (sem sobrepor)
// ------------------------------------------------------------
let buscando = false;
async function buscarAgora(motivo) {
  if (buscando) return;
  buscando = true;
  try {
    const r = await atualizarCacheDeOdds({ pausada: vigia.pausaAte });
    console.log(`[${new Date().toISOString()}] Busca (${motivo}): ${r.quantidade} eventos.`);
    for (const rel of r.relatorio) {
      if (rel.erro || rel.aviso) console.log(`  - ${rel.nome} (${rel.casa}): [${rel.erro || rel.aviso}]`);
    }
  } catch (e) {
    console.error(`[${new Date().toISOString()}] Falha na busca (${motivo}):`, e.message);
  } finally {
    buscando = false;
  }
}

function agendarBuscaPeriodica() {
  const repetir = () => setInterval(() => { buscarAgora('periodica'); }, INTERVALO_MS).unref();
  const falta = faltaParaBuscar(INTERVALO_MS);
  if (falta) return void setTimeout(() => { buscarAgora('inicio'); repetir(); }, falta).unref();
  buscarAgora('inicio');
  repetir();
}

// ------------------------------------------------------------
// Bootstrap
// ------------------------------------------------------------
function iniciarServidor() {
  const server = http.createServer((req, res) => {
    try {
      roteador(req, res);
    } catch (e) {
      console.error('Erro na requisição:', e);
      console.error('Erro interno:', e);
      sendJSON(res, 500, { erro: 'erro_interno' });
    }
  });
  server.listen(PORT, HOST, () => {
    console.log(`Servidor de odds em http://${HOST}:${PORT}`);
    console.log(`Golden no celular: ${golden.ligado ? 'ligado' : 'desligado (sem BETWISE_URL)'}`);
    console.log('Telas: / (comparador) · /surebets (painel) · /casas (configuração)');
    console.log('Para buscar odds agora: node server.js --cache');
    // Só lê as casas depois de conseguir atender
    vigia.ligar();
    setInterval(valorJusto, JUSTO_MS).unref();
    setInterval(() => { leitor.volta().catch(e => console.error('Falha no leitor de mercados:', e.message)); }, 3000).unref();
    agendarBuscaPeriodica();
  });
  server.on('error', (e) => {
    console.error('Erro no servidor:', e.message);
    process.exit(1);
  });
}

(async function main() {
  // Sem senha só com pedido explícito e neste computador: atrás de um proxy, 127.0.0.1 também fica público
  const local = process.env.ODDS_SEM_SENHA === '1' && !TOKEN && ['127.0.0.1', 'localhost', '::1'].includes(HOST);
  if (!local && TOKEN.length < 32) {
    console.error('Defina ODDS_API_TOKEN com 32 letras ou mais. (Só para testar neste computador: ODDS_SEM_SENHA=1)');
    process.exit(1);
  }
  await cli();
  iniciarServidor();
})();
