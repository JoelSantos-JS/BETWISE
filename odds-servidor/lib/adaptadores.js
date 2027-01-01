'use strict';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const { classificar } = require('./ligas');
const { cabecalhoPara } = require('./acesso');
const { lerMercados, brutosV2, brutosMatches } = require('./mercados');
const TIMEOUT_MS = 15000;
const MAX_POR_CASA = 1000;
const MAX_PAGINAS = 10;
const LIMITE_MATCHES = 100;

const SEM_COLETA = {
  bingocasa: 'acesso automático bloqueado',
  betfury: 'acesso automático bloqueado',
  fut365: 'acesso automático bloqueado',
  futamina: 'acesso automático bloqueado',
  betako: 'acesso automático bloqueado'
};

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 1 ? n : null;
}

function normalizar(s) {
  return String(s || null)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function baseLimpa(base) {
  return String(base || '').replace(/\/+$/, '');
}

const RECUSA = [401, 403, 429, 503];

// sinal: o limite de tempo da casa inteira. Devolve quando leu, e se a casa recusou.
// etag: a marca da última resposta. Se nada mudou, a casa responde 304, sem mandar tudo de novo.
async function fetchTexto(url, sinal, etag) {
  if (sinal && sinal.aborted) return { texto: '', erro: 'demorou demais', recusa: null, lido: Date.now() };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const parar = () => ctrl.abort();
  if (sinal) sinal.addEventListener('abort', parar, { once: true });
  try {
    const combinado = cabecalhoPara(url);
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json,text/html,*/*;q=0.8', 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8', ...(etag && { 'If-None-Match': etag }), ...combinado },
      signal: ctrl.signal,
      redirect: combinado ? 'manual' : 'follow'
    });
    const texto = r.status === 304 ? '' : await r.text();
    const lido = Date.now();
    if (r.status === 304 && etag) return { texto, erro: null, recusa: null, lido, igual: true };
    if (!r.ok) {
      const espera = r.headers && r.headers.get('retry-after');
      const segundos = espera ? (/^\d+$/.test(espera.trim()) ? Number(espera) : (Date.parse(espera) - lido) / 1000) : 0;
      return { texto, erro: `HTTP ${r.status}`, recusa: RECUSA.includes(r.status) ? { status: r.status, esperar: Math.max(0, segundos || 0) * 1000 } : null, lido };
    }
    return { texto, erro: null, recusa: null, lido, etag: (r.headers && r.headers.get('etag')) || null };
  } catch (err) {
    return { texto: '', erro: err && err.name === 'AbortError' ? (sinal && sinal.aborted ? 'demorou demais' : 'demorou mais de 15 s') : String(err.message || err), recusa: null, lido: Date.now() };
  } finally {
    clearTimeout(t);
    if (sinal) sinal.removeEventListener('abort', parar);
  }
}

// ---------- datas ----------

const TZ_BR = -3 * 3600 * 1000; // America/Sao_Paulo, sem DST desde 2019

function diaSaoPaulo(ts) {
  const d = new Date(ts + TZ_BR);
  const s = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  return s;
}

function inicioISO(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') {
    const ms = v > 1e12 ? v : v * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const s = String(v).trim();
  // sem fuso explícito não dá para saber a hora certa: descarta
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) return null;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString();
  return null;
}

// ---------- odds 1/X/2 ----------

// Preço que a casa marcou como suspenso ou fechado não vale, mesmo que o número ainda apareça
function fechada(o) {
  if (!o || typeof o !== 'object') return false;
  if (o.suspended === true || o.isSuspended === true || o.locked === true || o.disabled === true) return true;
  if (o.active === false || o.isActive === false || o.enabled === false || o.available === false) return true;
  return typeof o.status === 'string' && /^(suspended|closed|inactive|locked|disabled|settled)$/i.test(o.status);
}

const comHora = (eventos, lido) => eventos.map(e => ({ ...e, lido }));

function limpar(odds) {
  const out = {};
  for (const k of ['1', 'X', '2']) {
    const v = odds && odds[k];
    if (!v) continue;
    out[k] = { pa: num(v.pa), sem_pa: num(v.sem_pa) };
  }
  return out;
}

function mercadoValido(odds) {
  if (!odds) return false;
  for (const k of ['1', 'X', '2']) {
    const v = odds[k];
    if (!v) return false;
    if (v.pa === null && v.sem_pa === null) return false;
  }
  return true;
}

// brutos: todos os mercados que a casa mandou na MESMA resposta, sem pedido a mais
function montarEvento(base, odds, brutos) {
  const o = limpar(odds);
  if (!mercadoValido(o)) return null;
  const mercados = brutos && brutos.length ? lerMercados(brutos, { esporte: 'futebol', mandante: base.mandante, visitante: base.visitante }).filter(m => !resultadoFinal(m)) : [];
  return {
    id: String(base.id),
    casa: base.casa,
    nome: `${base.mandante} x ${base.visitante}`,
    mandante: base.mandante,
    visitante: base.visitante,
    liga: base.liga,
    inicio: base.inicio,
    aqua: false,
    odds: o,
    ...(mercados.length && { mercados })
  };
}
// O 1/X/2 do jogo já está em odds, com a P.A. separada
const resultadoFinal = m => m.forma === 'vencedor' && m.conta === 'gols' && m.periodo === 'jogo';

function indexarPorId(eventos) {
  const vistos = new Set();
  const out = [];
  for (const e of eventos) {
    if (!e) continue;
    const id = String(e.id);
    if (vistos.has(id)) continue;
    vistos.add(id);
    out.push(e);
    if (out.length >= MAX_POR_CASA) break;
  }
  return out;
}

// ---------- TIPO "matches" (superscore, amazonia, chute, jogada7) ----------

function extrairMatches(json, casaId, agora = new Date()) {
  const agoraMs = agora instanceof Date ? agora.getTime() : Number(agora) || Date.now();
  const raws = Array.isArray(json) ? json : (json && Array.isArray(json.matches) ? json.matches : []);
  const eventos = [];

  for (const m of raws) {
    if (!m || typeof m !== 'object') continue;
    if (m.sport && String(m.sport).toLowerCase() !== 'soccer') continue;
    if (m.status && String(m.status).toLowerCase() !== 'scheduled') continue;
    if (m.live === true) continue;
    const inicio = inicioISO(m.start);
    if (!inicio) continue;
    if (new Date(inicio).getTime() <= agoraMs) continue;

    const mandante = (m.teams && m.teams.home && m.teams.home.name) ? String(m.teams.home.name).trim() : '';
    const visitante = (m.teams && m.teams.away && m.teams.away.name) ? String(m.teams.away.name).trim() : '';
    if (!mandante || !visitante) continue;

    const liga = `${(m.country || '').trim()} ${(m.competition || '').trim()}`.trim();
    const principais = (m.odds && Array.isArray(m.odds.main)) ? m.odds.main : [];
    const odds = {};
    const esperados = { home: '1', draw: 'X', away: '2' };

    for (const mercado of principais) {
      if (fechada(mercado)) continue;
      const sel = Array.isArray(mercado && mercado.selections) ? mercado.selections : [];
      // o tipo do mercado vem em cada seleção; todas precisam ser do mesmo
      const tipos = new Set(sel.map(s => String((s && s.canonical && s.canonical.market) || '').toLowerCase()));
      if (tipos.size !== 1) continue;
      const market = [...tipos][0];
      if (market !== '1x2' && market !== '1x2_ep') continue;

      const tmp = {};
      let completos = 0;
      for (const s of sel) {
        const c = s && s.canonical;
        if (!c || !c.outcome) continue;
        const k = esperados[String(c.outcome).toLowerCase()];
        if (!k) continue;
        if (tmp[k] !== undefined) { completos = -1; break; }
        tmp[k] = fechada(s) ? null : num(s.price);
        if (tmp[k] !== null) completos++;
      }
      if (completos !== 3) continue;

      const campo = market === '1x2_ep' ? 'pa' : 'sem_pa';
      for (const k of ['1', 'X', '2']) {
        if (!odds[k]) odds[k] = { pa: null, sem_pa: null };
        odds[k][campo] = tmp[k];
      }
    }

    const ev = montarEvento({
      id: `${casaId}:${m.id !== undefined ? m.id : `${mandante}|${visitante}|${inicio}`}`,
      casa: casaId,
      mandante,
      visitante,
      liga,
      inicio
    }, odds, brutosMatches(m.odds));
    if (ev) eventos.push(ev);
  }

  return indexarPorId(eventos);
}

// ---------- TIPO "recsports" ----------

function extrairRecsports(json, casaId, agora = new Date()) {
  const agoraMs = agora instanceof Date ? agora.getTime() : Number(agora) || Date.now();
  const hoje = diaSaoPaulo(agoraMs);
  const data = json && json.data;
  const blocos = [];
  if (data && Array.isArray(data.today)) blocos.push(...data.today);
  if (data && Array.isArray(data.upcoming)) blocos.push(...data.upcoming);

  const eventos = [];

  for (const pais of blocos) {
    const country = pais && pais.country ? String(pais.country).trim() : '';
    const ligas = (pais && Array.isArray(pais.leagues)) ? pais.leagues : [];
    for (const liga of ligas) {
      const ligaNome = [country, (liga && liga.leagueName) ? String(liga.leagueName).trim() : ''].filter(Boolean).join(' ');
      const fixtures = (liga && Array.isArray(liga.fixtures)) ? liga.fixtures : [];
      for (const f of fixtures) {
        if (!f || typeof f !== 'object') continue;
        if (f.sportId !== undefined && Number(f.sportId) !== 6046) continue;
        if (f.isLive === true) continue;
        if (f.status && String(f.status).toUpperCase() !== 'NOT_STARTED') continue;

        const inicio = inicioISO(f.startTime);
        if (!inicio) continue;
        const ms = new Date(inicio).getTime();
        if (ms <= agoraMs) continue;

        const mandante = (f.home && f.home.name) ? String(f.home.name).trim() : '';
        const visitante = (f.away && f.away.name) ? String(f.away.name).trim() : '';
        if (!mandante || !visitante) continue;

        const mm = f.mainMarket;
        const outcomes = (mm && !fechada(mm) && Array.isArray(mm.outcomes)) ? mm.outcomes : [];
        const odds = { '1': { pa: null, sem_pa: null }, X: { pa: null, sem_pa: null }, '2': { pa: null, sem_pa: null } };
        let achou = 0;
        let invalido = false;
        const alvos = { '1': mandante, X: 'empate', '2': visitante };

        for (const o of outcomes) {
          if (!o) continue;
          const nome = normalizar(o.name);
          let k = null;
          if (nome === 'empate' || nome === 'draw') k = 'X';
          else if (nome === normalizar(mandante)) k = '1';
          else if (nome === normalizar(visitante)) k = '2';
          if (!k) continue;
          const odd = fechada(o) ? null : num(o.odds);
          if (odd === null) invalido = true;
          if (odds[k].sem_pa !== null) { invalido = true; break; }
          odds[k].sem_pa = odd;
          if (odd !== null) achou++;
        }
        if (invalido || achou !== 3) continue;

        const ev = montarEvento({
          id: `${casaId}:${f.id !== undefined ? f.id : `${mandante}|${visitante}|${inicio}`}`,
          casa: casaId,
          mandante,
          visitante,
          liga: ligaNome,
          inicio
        }, odds);
        if (ev) eventos.push(ev);
      }
    }
  }

  return indexarPorId(eventos);
}

// ---------- TIPO "v2" (betaro, 99play) ----------

function acharObjetosEvento(obj, out, depth = 0) {
  if (depth > 8 || obj === null || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const x of obj) acharObjetosEvento(x, out, depth + 1);
    return;
  }
  if (Array.isArray(obj.competitors) && Array.isArray(obj.markets)) {
    out.push(obj);
  }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === 'object') acharObjetosEvento(v, out, depth + 1);
  }
}

function extrairV2(json, casaId, agora = new Date()) {
  const agoraMs = agora instanceof Date ? agora.getTime() : Number(agora) || Date.now();
  const brutos = [];
  acharObjetosEvento(json, brutos);

  const eventos = [];
  for (const e of brutos) {
    if (e.sportId !== undefined && Number(e.sportId) !== 66) continue;
    if (e.live === true) continue;

    const inicio = inicioISO(e.startDate || e.start || e.date);
    if (!inicio) continue;
    if (new Date(inicio).getTime() <= agoraMs) continue;

    const comps = Array.isArray(e.competitors) ? e.competitors : [];
    const nomes = comps.map(c => c && c.name ? String(c.name).trim() : '').filter(Boolean);
    if (nomes.length < 2) continue;
    const mandante = nomes[0];
    const visitante = nomes[1];
    if (!mandante || !visitante) continue;

    const mercado = (Array.isArray(e.markets) ? e.markets : []).find(m => Number(m && m.typeId) === 1);
    if (!mercado) continue;

    const odds = {};
    let temMercado = false;
    const lados = { 1: '1', 2: 'X', 3: '2' };
    for (const o of (Array.isArray(mercado.odds) ? mercado.odds : [])) {
      if (!o) continue;
      const k = lados[Number(o.typeId)];
      if (!k) continue;
      const suspenso = o.status !== undefined && Number(o.status) !== 0;
      const preco = suspenso ? null : num(o.price);
      if (odds[k] && odds[k].sem_pa !== null) continue;
      odds[k] = { pa: null, sem_pa: preco };
      temMercado = true;
    }
    if (!temMercado) continue;

    const ev = montarEvento({
      id: `${casaId}:${e.id !== undefined ? e.id : `${mandante}|${visitante}|${inicio}`}`,
      casa: casaId,
      mandante,
      visitante,
      liga: [e.category, e.championship].filter(Boolean).join(' ').trim(),
      inicio
    }, odds, brutosV2(e.markets));
    if (ev) eventos.push(ev);
  }

  return indexarPorId(eventos);
}

const ESPERA_MS = 400;                 // entre um pedido e outro à mesma casa
const LIGAS_VALEM_MS = 10 * 60e3;      // a lista de campeonatos quase não muda
const LEMBRAR_MS = 30 * 60e3;          // resposta com ETag que ninguém usou há mais que isto sai da memória

function esperar(ms, sinal) {
  return new Promise(ok => {
    const t = setTimeout(fim, ms);
    function fim() { clearTimeout(t); if (sinal) sinal.removeEventListener('abort', fim); ok(); }
    if (sinal) { if (sinal.aborted) fim(); else sinal.addEventListener('abort', fim, { once: true }); }
  });
}

// O que cada casa já respondeu: só o resultado pronto, nunca a resposta inteira.
function criarMemoria() { return { ligas: new Map(), respostas: new Map() }; }
const memoriaPadrao = criarMemoria();

// Lê e interpreta; se a casa disser que nada mudou, usa o que já foi interpretado. 304 conta como leitura de agora.
async function lerComEtag(url, sinal, memoria, interpretar) {
  const antes = memoria.respostas.get(url);
  const r = await fetchTexto(url, sinal, antes && antes.etag);
  if (r.erro) return r;
  let valor;
  if (r.igual) valor = antes.valor;
  else try { valor = interpretar(JSON.parse(r.texto)); } catch { return { erro: 'JSON inválido', recusa: null }; }
  const etag = r.igual ? antes.etag : r.etag;
  if (etag) memoria.respostas.set(url, { etag, valor, usado: r.lido }); else memoria.respostas.delete(url);
  return { erro: null, recusa: null, lido: r.lido, valor };
}

// Uma leitura por vez, com uma folga entre elas: quatro de uma vez faziam a casa pedir calma.
async function buscarV2(casa, sinal, { memoria = memoriaPadrao, esperaMs = ESPERA_MS } = {}) {
  const base = baseLimpa(casa.base || casa.site);
  for (const [k, v] of memoria.respostas) if (Date.now() - v.usado > LEMBRAR_MS) memoria.respostas.delete(k);

  let guardada = memoria.ligas.get(casa.id), pediu = false;
  if (!guardada || Date.now() - guardada.em > LIGAS_VALEM_MS) {
    const r = await lerComEtag(`${base}/menu/championships?sportId=66`, sinal, memoria, menu =>
      (menu && Array.isArray(menu.data) ? menu.data : [])
        .filter(c => c && c.id !== undefined && Number(c.count) > 0 && classificar(`${c.category || ''} ${c.name || ''}`))
        .sort((a, b) => Number(b.count) - Number(a.count)).map(c => c.id));
    if (r.erro) return { eventos: [], erro: `campeonatos: ${r.erro}`, recusa: r.recusa, faltou: true };
    guardada = { em: Date.now(), ids: r.valor }; pediu = true;
    if (r.valor.length) memoria.ligas.set(casa.id, guardada); else memoria.ligas.delete(casa.id);
  }

  const todos = [], vistos = new Set(), faltou = [];
  let ultimoErro = null, recusa = null;
  for (const id of guardada.ids) {
    // Se a casa recusar, para na hora: insistir liga por liga só piora
    if (recusa || (sinal && sinal.aborted)) { faltou.push(id); continue; }
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
      if (pediu) await esperar(esperaMs, sinal);
      pediu = true;
      const r = await lerComEtag(`${base}/events?championshipId=${encodeURIComponent(id)}&pageSize=40&page=${pagina}`, sinal, memoria, json => {
        const brutos = []; acharObjetosEvento(json, brutos);
        return { eventos: extrairV2(json, casa.id), vistos: brutos.map(e => `${casa.id}:${e.id}`), temMais: Boolean(json && json.data && json.data.hasMore) };
      });
      if (r.erro) { ultimoErro = ultimoErro || `eventos: ${r.erro}`; recusa = r.recusa; faltou.push(id); break; }
      for (const v of r.valor.vistos) vistos.add(v);
      todos.push(...comHora(r.valor.eventos, r.lido).map(e => ({ ...e, lote: id })));
      if (!r.valor.temMais) break;
    }
    if (todos.length >= MAX_POR_CASA) break;
  }

  if (sinal && sinal.aborted) ultimoErro = ultimoErro || 'demorou demais';
  return {
    eventos: indexarPorId(todos), erro: todos.length ? null : ultimoErro, recusa, faltou, vistos,
    aviso: todos.length && ultimoErro ? `faltaram ${faltou.length} de ${guardada.ids.length} ligas (${ultimoErro})` : null
  };
}

// ---------- TIPO "bota" (HTML) ----------

function decodeHtml(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function lerAtributos(tag) {
  const attrs = {};
  const re = /([a-zA-Z0-9_\-:]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(tag))) {
    attrs[m[1].toLowerCase()] = decodeHtml(m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[4]));
  }
  return attrs;
}

function isoDeHorarioSaoPaulo(texto, agora) {
  const s = String(texto || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const agoraMs = agora instanceof Date ? agora.getTime() : Number(agora) || Date.now();
  const baseBr = new Date(agoraMs + TZ_BR);
  const hoje = { y: baseBr.getUTCFullYear(), m: baseBr.getUTCMonth(), d: baseBr.getUTCDate() };

  const hhmm = s.match(/\b(\d{1,2})[:h](\d{2})\b/);
  if (!hhmm) return null;
  const hh = Number(hhmm[1]);
  const mi = Number(hhmm[2]);
  if (hh > 23 || mi > 59) return null;

  let y = null, mo = null, d = null;
  const ddmm = s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (ddmm) {
    d = Number(ddmm[1]);
    mo = Number(ddmm[2]) - 1;
    if (ddmm[3]) {
      const yy = Number(ddmm[3]);
      y = yy < 100 ? 2000 + yy : yy;
    } else {
      y = baseBr.getUTCFullYear();
      // em dezembro, um jogo de janeiro é do ano que vem
      if (mo < hoje.m - 6) y += 1;
    }
  } else if (/amanh[aã]/i.test(s)) {
    const t = new Date(Date.UTC(hoje.y, hoje.m, hoje.d + 1));
    y = t.getUTCFullYear(); mo = t.getUTCMonth(); d = t.getUTCDate();
  } else if (/hoje/i.test(s)) {
    y = hoje.y; mo = hoje.m; d = hoje.d;
  } else {
    return null;
  }

  if (d < 1 || d > 31 || mo < 0 || mo > 11) return null;
  const utcMs = Date.UTC(y, mo, d, hh, mi, 0) - TZ_BR;
  const dt = new Date(utcMs);
  if (Number.isNaN(dt.getTime())) return null;
  const br = new Date(utcMs + TZ_BR); // confere a data no fuso de São Paulo
  if (br.getUTCFullYear() !== y || br.getUTCMonth() !== mo || br.getUTCDate() !== d) return null;
  return dt.toISOString();
}

function extrairBota(html, casaId, agora = new Date()) {
  const agoraMs = agora instanceof Date ? agora.getTime() : Number(agora) || Date.now();
  const texto = String(html || '');
  const eventos = [];

  const reCard = /<article\b[^>]*class\s*=\s*["'][^"']*\bsbl-card\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;
  let mc;
  while ((mc = reCard.exec(texto))) {
    const card = mc[1];
    const attrsCard = lerAtributos(mc[0]);
    const eventoId = attrsCard['data-sbl-jogo'] || '';

    const quandoTag = card.match(/<span\b[^>]*class\s*=\s*["'][^"']*\bsbl-quando\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const quandoTxt = quandoTag ? decodeHtml(quandoTag[1].replace(/<[^>]+>/g, ' ')) : '';
    const inicio = isoDeHorarioSaoPaulo(quandoTxt, agora);
    if (!inicio) continue;
    if (new Date(inicio).getTime() <= agoraMs) continue;

    const compTag = card.match(/<span\b[^>]*class\s*=\s*["'][^"']*\bsbl-comp\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const liga = compTag ? decodeHtml(compTag[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '';

    const odds = { '1': { pa: null, sem_pa: null }, X: { pa: null, sem_pa: null }, '2': { pa: null, sem_pa: null } };
    let mandante = '';
    let visitante = '';
    let nomeEvento = '';
    let invalido = false;
    const outros = new Map();

    const reBtn = /<button\b[^>]*>([\s\S]*?)<\/button>/gi;
    let mb;
    while ((mb = reBtn.exec(card))) {
      const abertura = mb[0].slice(0, mb[0].length - mb[1].length - '</button>'.length);
      const attrs = lerAtributos(abertura);
      const suspenso = /\sdisabled(?=[\s=>\/])/i.test(abertura.replace(/"[^"]*"/g, '""')) || attrs['aria-disabled'] === 'true';
      const mercado = attrs['data-mercado'];
      if (mercado && normalizar(mercado) !== 'resultado final') {
        if (!outros.has(mercado)) outros.set(mercado, []);
        outros.get(mercado).push({ rotulo: String(attrs['data-rotulo'] || '').trim(), linha: attrs['data-linha'], odd: attrs['data-odd'], aberta: !suspenso });
      }
      if (!mercado || normalizar(mercado) !== 'resultado final') continue;
      const lado = normalizar(attrs['data-lado']);
      let k = null;
      if (lado === 'casa') k = '1';
      else if (lado === 'meio') k = 'X';
      else if (lado === 'fora') k = '2';
      if (!k) continue;

      if (odds[k].sem_pa !== null) { invalido = true; break; }
      odds[k].sem_pa = suspenso ? null : num(attrs['data-odd']);
      if (k === '1' && !mandante) mandante = String(attrs['data-rotulo'] || '').trim();
      if (k === '2' && !visitante) visitante = String(attrs['data-rotulo'] || '').trim();
      if (!nomeEvento && attrs['data-evento']) nomeEvento = String(attrs['data-evento']).trim();
    }
    if (invalido) continue;

    if (!mandante || !visitante) {
      const m = nomeEvento.match(/^(.+?)\s+[xX×]\s+(.+)$/);
      if (m) {
        mandante = mandante || m[1].trim();
        visitante = visitante || m[2].trim();
      }
    }
    if (!mandante || !visitante) continue;

    const ev = montarEvento({
      id: `${casaId}:${eventoId || `${mandante}|${visitante}|${inicio}`}`,
      casa: casaId,
      mandante,
      visitante,
      liga,
      inicio
    }, odds, [...outros].map(([nome, selecoes]) => ({ nome, selecoes })));
    if (ev) eventos.push(ev);
  }

  return indexarPorId(eventos);
}

// ---------- busca por casa ----------

async function buscarMatches(casa, sinal) {
  const site = baseLimpa(casa.base || casa.site);
  const agoraMs = Date.now();
  const hoje = diaSaoPaulo(agoraMs);
  const dias = [hoje, diaSaoPaulo(agoraMs + 24 * 3600 * 1000), diaSaoPaulo(agoraMs + 48 * 3600 * 1000)];
  const url = dia => `${site}/api/matches?status=prematch&esporte=soccer&dia=${dia}&limite=${LIMITE_MATCHES}`;

  const todos = [];
  let ultimoErro = null;
  let recusa = null;
  let cortado = false;
  const faltou = [...dias];
  const dm = dia => dia.slice(5).split('-').reverse().join('/');

  for (const dia of dias) {
    const r = await fetchTexto(url(dia), sinal);
    if (r.erro) { ultimoErro = ultimoErro || `dia ${dm(dia)}: ${r.erro}`; recusa = r.recusa; if (recusa) break; continue; }
    let json;
    try { json = JSON.parse(r.texto); } catch (e) { ultimoErro = ultimoErro || `dia ${dm(dia)}: JSON inválido`; continue; }
    const brutos = Array.isArray(json) ? json : (json && Array.isArray(json.matches) ? json.matches : []);
    if (brutos.length >= LIMITE_MATCHES) cortado = true;
    faltou.splice(faltou.indexOf(dia), 1);
    todos.push(...comHora(extrairMatches(json, casa.id), r.lido).map(e => ({ ...e, lote: dia })));
    if (todos.length >= MAX_POR_CASA) break;
  }

  return {
    eventos: todos.slice(0, MAX_POR_CASA), erro: todos.length ? null : ultimoErro, recusa, faltou: ultimoErro ? faltou : [],
    aviso: !todos.length ? null : ultimoErro ? `leitura incompleta (${ultimoErro})` : cortado ? `a casa manda no máximo ${LIMITE_MATCHES} jogos por dia: pode faltar jogo` : null
  };
}

async function buscarRecsports(casa, sinal) {
  const site = baseLimpa(casa.base || casa.site);
  const r = await fetchTexto(`${site}/api/esportes?sport_id=all&date=all&limit=1000`, sinal);
  if (r.erro) return { eventos: [], erro: r.erro, recusa: r.recusa, faltou: true };
  let json;
  try { json = JSON.parse(r.texto); } catch (e) { return { eventos: [], erro: 'JSON inválido', faltou: true }; }
  return { eventos: comHora(extrairRecsports(json, casa.id), r.lido), erro: null };
}

async function buscarBota(casa, sinal) {
  const site = baseLimpa(casa.base || casa.site);
  const r = await fetchTexto(`${site}/esportes/odds?esporte=futebol`, sinal);
  if (r.erro) return { eventos: [], erro: r.erro, recusa: r.recusa, faltou: true };
  return { eventos: comHora(extrairBota(r.texto, casa.id), r.lido), erro: null };
}

// recusa: a casa negou o acesso ou pediu calma. aviso: leu, mas faltou parte.
// faltou: o que não foi lido, true (tudo) ou a lista de lotes (liga ou dia). vistos: jogos que vieram, mesmo sem odd aberta.
async function buscarCasa(casa, sinal, opcoes) {
  if (!casa) return { eventos: [], erro: 'casa ausente' };
  const coleta = casa.coleta || null;
  if (coleta === null || coleta === '') {
    const motivo = casa.motivo || SEM_COLETA[casa.id] || 'sem coleta';
    return { eventos: [], erro: motivo };
  }

  let resultado;
  try {
    if (coleta === 'matches') resultado = await buscarMatches(casa, sinal);
    else if (coleta === 'recsports') resultado = await buscarRecsports(casa, sinal);
    else if (coleta === 'v2') resultado = await buscarV2(casa, sinal, opcoes);
    else if (coleta === 'bota') resultado = await buscarBota(casa, sinal);
    else return { eventos: [], erro: `coleta desconhecida: ${coleta}` };
  } catch (err) {
    return { eventos: [], erro: String(err && err.message ? err.message : err), faltou: true };
  }

  return { eventos: indexarPorId(resultado.eventos || []), erro: resultado.erro || null, aviso: resultado.aviso || null, recusa: resultado.recusa || null, faltou: resultado.faltou || [], vistos: resultado.vistos || new Set() };
}

module.exports = {
  buscarCasa,
  criarMemoria,
  extrairMatches,
  extrairRecsports,
  extrairV2,
  extrairBota,
  fetchTexto,
  SEM_COLETA
};
