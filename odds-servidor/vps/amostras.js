'use strict';
// Mostra como cada casa escreve os mercados. Rode NA VPS, nunca no computador do Joel.
//   ODDS_CONFERIR=vps node vps/amostras.js todas          ou só uma: ... amostras.js jogada7
//   ODDS_CONFERIR=vps node vps/amostras.js todas --plano   só lista os pedidos, sem fazer nenhum
// Até 6 pedidos por casa (lista de futebol, 2 jogos, lista da NBA, 1 jogo), 5 s entre um e outro. Para na casa que recusar.
// Grava amostras/resumo.txt: só nomes de mercado e três odds de cada. Sem login, sem conta e sem endereço da VPS.
const fs = require('node:fs');
const path = require('node:path');
const { lerMercados, brutosV2, brutosMatches } = require('../lib/mercados');
const { classificar, ligaBasquete } = require('../lib/ligas');
const { lerJSON, TODAS } = require('../lib/superodds');
const { fetchTexto } = require('../lib/adaptadores');

const esperar = ms => new Promise(r => setTimeout(r, ms));
const limpa = c => String(c.base || c.site).replace(/\/+$/, '');
const integracao = id => { const c = TODAS.find(x => x.id === id); return c ? `?integration=${c.integracao}` : ''; };
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Linhas do resumo para um jogo: o que foi entendido e, com exemplos, o que não foi. */
function resumir(titulo, brutos, { esporte, mandante, visitante }) {
  const vistos = [];
  lerMercados(brutos, { esporte, mandante, visitante }, vistos);
  const linha = v => `  ${v.lidos ? 'OK ' : '-- '}${v.nome} [${v.selecoes.length}]${v.lidos ? ' => ' + v.lidos.map(m => m.chave + (m.prorrogacao ? ` (${m.prorrogacao} prorrogação)` : '')).join(', ') : ''} :: ${v.selecoes.slice(0, 3).map(s => `${s.rotulo}${s.linha != null ? ` {linha ${s.linha}}` : ''} @${s.odd}${s.aberta ? '' : ' (fechada)'}`).join(' ; ')}`;
  return [`# ${titulo} | ${esporte} | ${mandante} x ${visitante} | ${vistos.length} mercados, ${vistos.filter(v => v.lidos).length} entendidos`, ...vistos.sort((a, b) => Number(Boolean(b.lidos)) - Number(Boolean(a.lidos))).map(linha)];
}

// O evento dentro da resposta, sem depender do nome da lista
function acharEventos(o, out = [], n = 0) {
  if (n > 8 || !o || typeof o !== 'object') return out;
  if (!Array.isArray(o) && Array.isArray(o.competitors) && Array.isArray(o.markets)) out.push(o);
  for (const v of Object.values(o)) acharEventos(v, out, n + 1);
  return out;
}

async function amostrar(c, { ler = lerJSON, lerTexto = fetchTexto, folga = 5000, plano = false } = {}) {
  const out = [`\n## ${c.nome} (${c.coleta})`]; let n = 0;
  const pedir = async u => { if (n++) await esperar(folga); return ler(u); };
  const doV2 = (e, esporte, de) => resumir(`${c.nome}, ${de}`, brutosV2(e.markets), { esporte, mandante: ((e.competitors || [])[0] || {}).name, visitante: ((e.competitors || [])[1] || {}).name });
  const doMatches = (m, esporte, de) => resumir(`${c.nome}, ${de}`, brutosMatches(m.odds), { esporte, mandante: m.teams.home.name, visitante: m.teams.away.name });
  const b = limpa(c);
  if (plano) {
    return [...out, ...(c.coleta === 'v2' ? [66, 67].flatMap(s => [`${b}/menu/championships?sportId=${s}`, `${b}/events?championshipId=(1 liga)&pageSize=40&page=1`, `${b}/events/(1 jogo)`])
      : c.coleta === 'matches' ? [`${b}/api/matches?status=prematch&esporte=soccer`, `${b}/api/matches/(2 jogos)`, `${b}/api/matches?status=prematch&esporte=basketball`, `${b}/api/matches/(1 jogo)`]
        : c.coleta === 'recsports' ? [`${b}/api/esportes?sport_id=all&date=all&limit=1000`] : [`${b}/esportes/odds?esporte=futebol`])];
  }
  try {
    if (c.coleta === 'v2') for (const [id, esporte, serve] of [[66, 'futebol', x => classificar(x)], [67, 'basquete', x => ligaBasquete(x)]]) {
      const menu = ((await pedir(`${b}/menu/championships?sportId=${id}`)).data || []).filter(x => num(x.count) > 0);
      const liga = menu.filter(x => serve(`${x.category || ''} ${x.name || ''}`)).sort((x, y) => num(y.count) - num(x.count))[0];
      if (!liga) { out.push(`# ${esporte}: nenhuma liga do painel. Ligas: ${menu.slice(0, 15).map(x => `${x.category || ''} ${x.name || ''}`.trim()).join(' | ')}`); continue; }
      const jogos = acharEventos(await pedir(`${b}/events?championshipId=${encodeURIComponent(liga.id)}&pageSize=40&page=1`)), e = jogos.find(x => !x.live) || jogos[0];
      out.push(`# ${esporte}: ${liga.category || ''} ${liga.name || ''}, ${jogos.length} jogos na lista, ${jogos.filter(x => x.live).length} ao vivo`);
      if (!e) continue;
      out.push(...doV2(e, esporte, 'lista'));
      const d = (await pedir(`${b}/events/${e.id}${integracao(c.id)}`)).data || {}, x = d.event || d;
      out.push(...doV2({ ...x, competitors: x.competitors || e.competitors }, esporte, 'página do jogo'));
    } else if (c.coleta === 'matches') for (const [nome, esporte, quantos] of [['soccer', 'futebol', 2], ['basketball', 'basquete', 1]]) {
      const j = await pedir(`${b}/api/matches?status=prematch&esporte=${nome}`), jogos = (Array.isArray(j) ? j : j.matches || []).filter(m => m && m.teams && m.teams.home && m.teams.away);
      out.push(`# ${esporte}: ${jogos.length} jogos. Ligas: ${[...new Set(jogos.map(m => `${m.country || ''} ${m.competition || ''}`.trim()))].slice(0, 15).join(' | ')}`);
      const bons = jogos.filter(m => (esporte === 'futebol' ? classificar : ligaBasquete)(`${m.country || ''} ${m.competition || ''}`.trim()));
      if (!jogos.length) continue;
      out.push(...doMatches((bons[0] || jogos[0]), esporte, 'lista'));
      for (const m of (bons.length ? bons : jogos).slice(0, quantos)) { const d = await pedir(`${b}/api/matches/${m.id}`), x = d.match || d; out.push(...doMatches({ ...x, teams: x.teams || m.teams }, esporte, 'página do jogo')); }
    } else if (c.coleta === 'recsports') {
      const j = await pedir(`${b}/api/esportes?sport_id=all&date=all&limit=1000`), por = new Map();
      for (const p of [...((j.data || {}).today || []), ...((j.data || {}).upcoming || [])]) for (const l of p.leagues || []) for (const f of l.fixtures || []) {
        const k = `${f.sportId}${f.isLive ? ' ao vivo' : ''}`; if (!por.has(k)) por.set(k, { n: 0, f, liga: `${p.country || ''} ${l.leagueName || ''}` }); por.get(k).n++;
      }
      for (const [k, { n: total, f, liga }] of por) out.push(`# esporte ${k}: ${total} jogos, ex. ${liga} | campos: ${Object.keys(f).join(', ')} | mercado: ${JSON.stringify(f.mainMarket || null).slice(0, 600)}`);
    } else if (c.coleta === 'bota') {
      const r = await lerTexto(`${b}/esportes/odds?esporte=futebol`); if (r.erro) throw new Error(r.erro);
      const por = new Map(); for (const m of r.texto.matchAll(/<button\b[^>]*data-mercado="([^"]*)"[^>]*>/gi)) { const x = por.get(m[1]) || { n: 0, ex: m[0] }; x.n++; por.set(m[1], x); }
      out.push(`# ${por.size} mercados na página, menu de esportes: ${[...new Set([...r.texto.matchAll(/esporte=([a-z0-9_-]+)/gi)].map(m => m[1]))].join(', ')}`);
      for (const [nome, x] of por) out.push(`  ${nome} [${x.n}] :: ${x.ex.replace(/\s+/g, ' ').slice(0, 400)}`);
    }
  } catch (e) { out.push(`PAROU: ${e.message}`); }
  out.push(`(${n} pedidos)`);
  return out;
}

module.exports = { amostrar, resumir };

if (require.main === module) (async () => {
  const casas = require('../casas.json').casas.filter(c => c.coleta), args = process.argv.slice(2), plano = args.includes('--plano'), pedido = args.filter(a => !a.startsWith('--'));
  if (process.env.ODDS_CONFERIR !== 'vps' || !pedido.length) {
    console.log('Isto faz pedidos às casas pelo IP desta máquina. Na VPS: ODDS_CONFERIR=vps node vps/amostras.js todas\nCasas ativas: ' + casas.map(c => c.id).join(', '));
    process.exitCode = 2; return;
  }
  const lista = pedido[0] === 'todas' ? casas : casas.filter(c => pedido.includes(c.id)), linhas = [`Amostras de ${new Date().toISOString()}`];
  for (const c of lista) { console.log(`${c.nome}...`); linhas.push(...await amostrar(c, { plano })); if (!plano) await esperar(5000); }
  if (plano) return console.log(linhas.join('\n'));
  const arquivo = path.resolve('amostras', 'resumo.txt'); fs.mkdirSync(path.dirname(arquivo), { recursive: true }); fs.writeFileSync(arquivo, linhas.join('\n') + '\n');
  console.log(`Pronto: ${arquivo} (${Math.round(fs.statSync(arquivo).size / 1024)} KB)`);
})();
