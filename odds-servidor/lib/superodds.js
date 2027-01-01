'use strict';
// Vigia de superodds (Golden Boost e Odds Turbinadas) das casas do mesmo fornecedor.
//  - vitrine:  /promotions                 a cada 10 s (é onde a novidade aparece primeiro)
//  - contagem: /promotions/boosts          a cada 20 s; se mudou num jogo, lê aquele jogo na hora
//  - varredura:/promotions?eventId=        todos os jogos a cada 10 min (reserva; a contagem já aponta o jogo que mudou) (a vitrine corta a lista)
//  - detalhe:  /events/ID                  a cada 2 min se está perto de dar surebet, senão a cada 5: apostas já feitas, esgotada e lado contrário
const path = require('node:path');
const { ROOT, readJSON } = require('./util');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const TODAS = [
  { id: 'betaro', nome: 'Betaro', base: 'https://sports.partnerzz.app/betaro', integracao: 'apuesterapido4', site: 'https://betarobet.com/sports' },
  { id: '99play', nome: '99play', base: 'https://99play.io/sports-native-api', integracao: '24games1', site: 'https://99play.io/sports' },
  { id: 'br365', nome: 'BR365', base: 'https://br365.xyz/sports-native-api', integracao: '24games2', site: 'https://br365.xyz/sports' },
  { id: 'bettou', nome: 'Bettou', base: 'https://bettou.com/sports-native-api', integracao: 'apuesterapido5', site: 'https://bettou.com/sports', novosJogadores: true },
  // Mesma lista da Betaro: lê só a vitrine, para não pedir tudo em dobro.
  { id: 'velvet', nome: 'VelvetSpin', base: 'https://velvetspin.fun/sports-native-api-apuesterapido4', integracao: 'apuesterapido4', site: 'https://velvetspin.fun/sports', soVitrine: true }
];

// Quem desliga uma casa é o casas.json ("coleta": null), para as odds comuns e para as Super Odds.
// "Só vitrine" vale enquanto a casa completa da mesma lista está ligada; sem ela, a que sobra lê tudo.
function casasLigadas(config, todas = TODAS) {
  const ligadas = todas.filter(c => config.some(x => x.id === c.id && x.coleta));
  return ligadas.map(c => (c.soVitrine && !ligadas.some(x => x.integracao === c.integracao && !x.soVitrine) ? { ...c, soVitrine: false } : c));
}
const CASAS = casasLigadas(readJSON(path.join(ROOT, 'casas.json'), { casas: [] }).casas);

// Enquanto a casa pede calma na leitura das odds comuns, as Super Odds seguem mais devagar
const T_CALMA = { vitrine: 30e3, contagem: 60e3, folga: 1500 };
const T = { vitrine: 10e3, contagem: 20e3, varredura: 600e3, detalhe: 15e3, novos: 60e3 };
const VALIDADE_MS = 21 * 60e3;       // sem ver há mais que duas varreduras: some
const DETALHE_VALIDO_MS = 3 * 60e3;  // odd do lado contrário mais velha que isto não vale

const preco = v => { const n = Number(v); return Number.isFinite(n) && n > 1 ? n : null; };
const espera = ms => new Promise(r => setTimeout(r, ms));

async function lerJSON(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// ---------- leitura de uma superodd ----------
function normalizarItem(x) {
  const odd = preco(x && x.price), base = preco(x && x.basePrice);
  const inicio = Date.parse(x && x.startsAt);
  if (!odd || !base || odd <= base || !x.id || !x.eventId || !Number.isFinite(inicio)) return null;
  // A Betaro escreve "1" e "2" no lugar do time
  const times = String(x.title || '').split(' vs. ');
  const comTime = s => (times.length === 2 && (s === '1' || s === '2') ? times[Number(s) - 1] : s);
  const pernas = (x.legs || []).map(l => ({ escolha: comTime(String(l.label || '')), mercado: String(l.market || '') }));
  if (!pernas.length) return null;
  const golden = x.betsLimit != null || /golden/i.test(x.badge || '');
  const sel = (x.action && x.action.selections) || [];
  return {
    id: String(x.id), eventoId: Number(x.eventId), esporteId: Number(x.sportId) || Number(sel[0] && sel[0].event && sel[0].event.sportId) || 66,
    jogo: String(x.title || '').replace(/ vs\. /, ' x '), liga: String(x.subtitle || ''),
    inicio, fim: Date.parse(x.endsAt) || inicio,
    selo: String(x.badge || 'Super Odd'), golden, limite: Number(x.betsLimit) || null,
    pernas, base, odd, aumento: (odd / base - 1) * 100,
    oddId: pernas.length === 1 && (x.oddIds || []).length === 1 ? Number(x.oddIds[0]) : null
  };
}

// ---------- lado contrário (para fechar surebet) ----------
// Devolve as odds que cobrem TODOS os outros resultados, ou null se não der para ter certeza.
function ladoContrario(mercados, oddId) {
  const mercado = (mercados || []).find(m => (m.odds || []).some(o => Number(o.id) === oddId));
  if (!mercado) return null;
  const minha = mercado.odds.find(o => Number(o.id) === oddId);
  const limpa = o => String(o.label || '').trim();
  const aberta = o => o.status === 0 && preco(o.price);
  // Mercado que cobre tudo soma pelo menos 100% (a margem da casa). Se soma menos, falta resultado:
  // "Empate e menos de 1,5" contra "Empate e mais de 1,5" não cobre a vitória de um dos times.
  const cobreTudo = lista => preco(minha.price) && 1 / minha.price + lista.reduce((a, o) => a + 1 / o.price, 0) >= 0.99;
  const fechar = lista => lista.length && lista.every(aberta) && cobreTudo(lista)
    ? { mercadoTipo: Number(mercado.typeId), lados: lista.map(o => ({ tipo: Number(o.typeId), escolha: limpa(o).replace(/^.* — /, ''), odd: preco(o.price) })) } : null;

  // Só linha quebrada (,5): linha inteira ou ,25/,75 pode devolver parte da aposta e zerar o lucro.
  const quebrada = n => /[.,]5$/.test(n);

  // Mais/Menos: mesmo jogador (se houver) e mesma linha
  const mm = limpa(minha).match(/^(.*?)\b(mais|menos)( de)? (\d+(?:[.,]\d+)?)$/i);
  if (mm) {
    // "Empate e menos de 1,5": aposta combinada, o contrário não é só trocar mais por menos
    if (!quebrada(mm[4]) || /\be\s*$/i.test(mm[1]) || /\b(1x2|vencedor|resultado|dupla|amb[ao]s)\b.*\be\b|\be (total|mais|menos)\b/i.test(mercado.name || '')) return null;
    const oposto = mm[2].toLowerCase() === 'mais' ? 'menos' : 'mais';
    const alvo = `${mm[1]}${oposto}${mm[3] || ''} ${mm[4]}`.toLowerCase();
    const raiz = n => String(n || '').replace(/mais de\/menos de/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
    for (const m of [mercado, ...mercados.filter(m => m !== mercado && raiz(m.name) === raiz(mercado.name))]) {
      const c = (m.odds || []).filter(o => limpa(o).toLowerCase() === alvo);
      if (c.length === 1) return fechar(c);
    }
    return null;
  }
  // Handicap de dois lados: mesmo número com sinal trocado, no outro time
  const hc = limpa(minha).match(/^(.*) \(([+-])(\d+(?:[.,]\d+)?)\)$/);
  if (hc) {
    if (mercado.odds.some(o => /^(empate|x)\b/i.test(limpa(o)))) return null;
    if (!quebrada(hc[3])) return null;
    const c = mercado.odds.filter(o => {
      const h = limpa(o).match(/^(.*) \(([+-])(\d+(?:[.,]\d+)?)\)$/);
      return h && h[1] !== hc[1] && h[3] === hc[3] && h[2] !== hc[2];
    });
    return c.length === 1 ? fechar(c) : null;
  }
  const outras = mercado.odds.filter(o => o !== minha);
  const rot = mercado.odds.map(o => limpa(o).toLowerCase());
  const tipos = new Set(mercado.odds.map(o => Number(o.typeId)));
  // 1/X/2 completo
  if (mercado.odds.length === 3 && tipos.size === 3 && rot.some(r => r === 'empate' || r === 'x')) return fechar(outras);
  // Sim/Não e vencedor sem empate
  if (mercado.odds.length === 2 && tipos.size === 2) {
    if (rot.includes('sim') && (rot.includes('não') || rot.includes('nao'))) return fechar(outras);
    if (/^vencedor \(incluindo/i.test(mercado.name || '')) return fechar(outras);
  }
  return null;
}

function calcularSurebet(oddTurbinada, lados) {
  const S = 1 / oddTurbinada + lados.reduce((a, l) => a + 1 / l.odd, 0);
  return { lucro: (1 / S - 1) * 100, parte: 1 / oddTurbinada / S, lados: lados.map(l => ({ ...l, parte: 1 / l.odd / S })) };
}

// ---------- vigia ----------
const casasPadrao = CASAS;
function criarVigia({ casas: CASAS = casasPadrao, buscar = lerJSON, agora = Date.now, oddsDasOutras = () => [], pausaDaCasa = () => 0, negouAcesso = () => false, oddMaxima = null, avisar = true, aoLancar = () => {}, aoLerJogo = () => {} } = {}) {
  // oddMaxima: Super Odd que paga mais que isto não é mostrada nem gasta pedido de detalhe
  const cabe = i => !oddMaxima || i.odd <= oddMaxima;
  const calma = id => agora() < pausaDaCasa(id) && !negouAcesso(id);
  const itens = new Map();      // casa|id -> item
  const detalhes = new Map();   // casa|evento -> { em, mercados, super }
  const contagens = new Map();  // casa -> { evento: quantidade }
  const estado = Object.fromEntries(CASAS.map(c => [c.id, { ok: null, erro: null, atrasados: 0 }]));
  const lendo = new Set();
  const quentes = new Set();    // jogos com superodd dando surebet ou quase: merecem leitura mais seguida
  // A casa tira e recoloca a mesma superodd (suspensão, rodízio da vitrine). Só é lançamento se for
  // inédita ou voltar pagando mais. Golden Boost com id novo é lote novo de apostas: conta como lançamento.
  const conhecidas = new Map();
  const memoria = (casa, n) => `${casa.integracao}|${n.golden ? n.id : `${n.eventoId}|${n.pernas.map(p => p.mercado + ':' + p.escolha).sort().join('|')}`}`;
  let ligado = false;

  // Eventos que já tinham superodd ao ligar e ainda não foram lidos: o que vier deles não é lançamento.
  const pendentes = new Map();
  const vitrineLida = new Set();
  const novosLidos = new Set();
  const referencia = c => (c.soVitrine ? CASAS.find(x => x.integracao === c.integracao && !x.soVitrine) : c);
  const base = (c, eventoId) => !vitrineLida.has(c.id) || !pendentes.has(referencia(c).id) || pendentes.get(referencia(c).id).has(String(eventoId));
  const pronta = c => vitrineLida.has(c.id) && pendentes.has(referencia(c).id) && !pendentes.get(referencia(c).id).size;

  // No máximo 2 pedidos por vez em cada casa (vitrine e contagem não esperam), e só 1 de detalhe: o jogo que acabou de
  // mudar passa na frente da varredura e do detalhe, que é pesado e só completa o aviso. Se a casa recusar (429/503),
  // só aquele tipo de pedido para um tempo; se recusar a própria vitrine, para tudo.
  // Acesso negado (401/403) para por mais tempo: de 5 minutos até 1 hora.
  const recusas = [];
  const uso = Object.fromEntries(CASAS.map(c => [c.id, { n: 0, pesados: 0, espera: [], pausas: {} }]));
  const temVaga = (u, ordem) => u.n < 2 && (ordem < 2 || u.pesados < 1);
  const ocupar = (u, ordem) => { u.n++; if (ordem === 2) u.pesados++; };
  function desocupar(u, ordem) {
    u.n--; if (ordem === 2) u.pesados--;
    for (const o of [0, 1, 2]) for (let i = 0; i < u.espera.length && temVaga(u, o);) {
      if (u.espera[i].ordem !== o) { i++; continue; }
      const [prox] = u.espera.splice(i, 1); ocupar(u, o); prox.entra();
    }
  }
  // ordem: 0 = jogo que mudou agora; 1 = releitura de reserva; 2 = pesado
  async function pedir(c, endereco, tipo, ordem = 2) {
    const u = uso[c.id], p = u.pausas[tipo] = u.pausas[tipo] || { ate: 0, dura: 0 };
    const urgente = tipo === 'vitrine' || tipo === 'contagem';
    // A leitura das odds comuns foi recusada: se a casa negou o acesso, aqui para tudo. Se só pediu calma, o pedido
    // pesado espera, e os leves seguem mais devagar. Se ela recusar também um destes, ele para sozinho logo abaixo.
    const pesado = tipo === 'detalhe' || tipo === 'novos' || tipo === 'justo';
    const parada = () => agora() < p.ate || agora() < ((u.pausas.vitrine || {}).ate || 0) || (agora() < pausaDaCasa(c.id) && (pesado || negouAcesso(c.id)));
    const aviso = () => new Error(p.negado || (u.pausas.vitrine || {}).negado || (agora() < pausaDaCasa(c.id) && negouAcesso(c.id)) ? 'a casa recusou o acesso' : 'a casa pediu para ir mais devagar');
    if (parada()) throw aviso();
    if (!urgente) { if (temVaga(u, ordem)) ocupar(u, ordem); else await new Promise(entra => u.espera.push({ ordem, entra })); }
    try {
      if (parada()) throw aviso();
      const j = await buscar(endereco); p.dura = 0; p.negado = false; return j;
    } catch (e) {
      if (/HTTP (401|403|429|503)/.test(e.message)) {
        p.negado = /HTTP 40[13]/.test(e.message);
        p.dura = p.negado ? Math.min(3600e3, Math.max(150e3, p.dura) * 2) : Math.min(300e3, (p.dura || 10e3) * 2); p.ate = agora() + p.dura;
        if (avisar) console.error(`[${new Date(agora()).toISOString()}] ${c.nome} recusou (${tipo}): ${e.message}. Pausa de ${Math.round(p.dura / 1000)} s.`);
        recusas.push({ em: agora(), casa: c.id, tipo, motivo: e.message }); if (recusas.length > 200) recusas.shift();
      }
      throw e;
    } finally { if (!urgente) desocupar(u, ordem); }
  }

  const url = (c, rota, extra = '') => `${c.base}/api/v2/${rota}?integration=${c.integracao}${extra}`;

  function registrar(casa, brutos, novosJogadores = false) {
    const t = agora(), novas = [];
    for (const b of brutos) {
      const n = normalizarItem(b);
      if (!n || n.inicio <= t) continue;
      const k = `${casa.id}|${n.id}`, antes = itens.get(k);
      const item = { ...(antes || {}), ...n, casa: casa.id, visto: t, primeira: antes ? antes.primeira : t, novosJogadores };
      const km = memoria(casa, n), con = conhecidas.get(km);
      if (!con) item.novaEm = (novosJogadores ? !novosLidos.has(casa.id) : base(casa, n.eventoId)) ? null : t;      // na primeira leitura tudo já existia
      else if (n.odd >= con.odd * 1.03 && n.aumento >= con.aumento + 3) { // subiu o turbo, não só o preço do jogo
        item.novaEm = t; item.subiuDe = con.odd; }
      else if (!antes) { item.novaEm = con.novaEm; item.subiuDe = con.subiuDe; }
      conhecidas.set(km, { odd: Math.max(n.odd, con ? con.odd : 0), aumento: Math.max(n.aumento, con ? con.aumento : 0), novaEm: item.novaEm, subiuDe: item.subiuDe, inicio: n.inicio });
      itens.set(k, item);
      if (item.novaEm === t) novas.push(item);
    }
    if (novas.length) {
      aoLancar(novas); // primeiro avisa; o detalhe e a surebet completam depois
      for (const n of novas) if (precisaDetalhe(n)) lerDetalhes(n).catch(() => {});
    }
    return novas;
  }

  async function lerVitrine(c) {
    const j = await pedir(c, url(c, 'promotions'), 'vitrine');
    if (!Array.isArray(j.data)) throw new Error('resposta sem lista');
    registrar(c, j.data);
    estado[c.id].ok = agora(); estado[c.id].erro = null;
    vitrineLida.add(c.id);
  }

  async function lerEvento(c, eventoId, ordem = 0) {
    const k = `${c.id}|${eventoId}`;
    if (lendo.has(k)) return;
    lendo.add(k);
    try {
      const t = agora();
      const j = await pedir(c, url(c, 'promotions', `&eventId=${eventoId}`), 'jogo', ordem);
      if (!Array.isArray(j.data)) throw new Error('resposta sem lista');
      registrar(c, j.data);
      const ids = new Set(j.data.map(x => String(x.id)));
      for (const [ki, i] of itens) if (i.casa === c.id && i.eventoId === Number(eventoId) && !i.novosJogadores && !ids.has(i.id) && i.visto < t) itens.delete(ki);
      const p = pendentes.get(c.id); if (p) p.delete(String(eventoId));
    } finally { lendo.delete(k); }
  }

  // Superodd só para conta nova: fica numa lista à parte, que não aparece na vitrine nem no jogo.
  async function lerNovosJogadores(c) {
    const j = await pedir(c, url(c, 'promotions', '&variant=welcome'), 'novos');
    if (!Array.isArray(j.data)) throw new Error('resposta sem lista');
    registrar(c, j.data, true);
    novosLidos.add(c.id);
    const ids = new Set(j.data.map(x => String(x.id)));
    for (const [k, i] of itens) if (i.casa === c.id && i.novosJogadores && !ids.has(i.id)) itens.delete(k);
  }

  // Lê os jogos da fila, começando pelos que acabaram de mudar; o que falhar continua nela para a próxima volta.
  const filas = new Map(CASAS.map(c => [c.id, new Set()]));
  async function lerFila(c, mudou = new Set()) {
    const fila = filas.get(c.id), vez = [...mudou, ...[...fila].filter(e => !mudou.has(e))];
    let falhas = 0;
    await Promise.all((calma(c.id) ? [1] : [1, 2]).map(async () => {
      while (vez.length) {
        const e = vez.shift();
        if (!fila.has(e)) continue; // a outra volta já leu
        if (calma(c.id)) await espera(T_CALMA.folga);
        try { await lerEvento(c, e, mudou.has(e) ? 0 : 1); fila.delete(e); } catch { falhas++; }
      }
    }));
    estado[c.id].atrasados = falhas;
  }

  async function lerContagem(c) {
    const j = await pedir(c, url(c, 'promotions/boosts'), 'contagem');
    const nova = j.data || {}, velha = contagens.get(c.id);
    contagens.set(c.id, nova);
    const fila = filas.get(c.id), mudou = new Set();
    if (!velha) { pendentes.set(c.id, new Set(Object.keys(nova))); for (const e of Object.keys(nova)) fila.add(e); }
    else for (const e of new Set([...Object.keys(nova), ...Object.keys(velha)])) if (nova[e] !== velha[e]) { fila.add(e); mudou.add(e); }
    await lerFila(c, mudou);
  }

  async function varrer(c) {
    if (calma(c.id)) return; // relê todos os jogos: fica para a próxima volta
    for (const e of Object.keys(contagens.get(c.id) || {})) filas.get(c.id).add(e);
    await lerFila(c);
  }

  const casaPor = id => CASAS.find(c => c.id === id);
  const doFornecedor = new Set(CASAS.map(c => c.id));
  // Sempre outra casa: 99play, depois BR365, depois qualquer uma ligada. Sem outra, não há como cobrir.
  const cobertura = id => ['99play', 'br365', ...CASAS.map(c => c.id)].filter(x => x !== id).map(casaPor).find(Boolean) || null;
  // Turbinada com aumento pequeno nunca paga a margem da casa: não vale baixar o jogo inteiro por ela
  const cobrivel = i => i.oddId && (i.golden || i.aumento >= 12) && !/resultado correto|placar exato|marcador/i.test(i.pernas[0].mercado);
  const precisaDetalhe = i => cabe(i) && (i.golden || cobrivel(i));

  async function lerDetalhe(c, eventoId, tipo = 'detalhe') {
    const k = `${c.id}|${eventoId}|d`;
    if (lendo.has(k)) return;
    lendo.add(k);
    try {
      const j = await pedir(c, url(c, `events/${eventoId}`), tipo);
      const d = j.data || {};
      detalhes.set(`${c.id}|${eventoId}`, { em: agora(), mercados: (d.event && !d.event.live && d.event.markets) || [], super: d.superOdds || [] });
      // A mesma página serve às surebets de todos os mercados, sem pedir de novo
      if (d.event) try { aoLerJogo(c.id, eventoId, d.event, [...itens.values()].find(i => i.eventoId === Number(eventoId))); } catch { /* as Super Odds não dependem disto */ }
    } finally { lendo.delete(k); }
  }
  // Para o valor justo: a mesma aposta sem turbo e o lado contrário, lidos juntos na outra casa do fornecedor.
  async function precoDosDoisLados(i) {
    const c = i.oddId && cobertura(i.casa);
    if (!c) return null;
    const k = `${c.id}|${i.eventoId}`, velho = () => !detalhes.has(k) || agora() - detalhes.get(k).em > DETALHE_VALIDO_MS;
    if (velho()) await lerDetalhe(c, i.eventoId, 'justo');
    if (velho()) return null; // outro pedido do mesmo jogo ainda está no caminho
    const { mercados } = detalhes.get(k), lc = ladoContrario(mercados, i.oddId);
    const minha = lc && mercados.flatMap(m => m.odds || []).find(o => Number(o.id) === i.oddId);
    return minha && minha.status === 0 && preco(minha.price) ? { odd: preco(minha.price), lados: lc.lados.map(l => l.odd), casaNome: c.nome } : null;
  }
  async function lerDetalhes(i) {
    const t = [];
    if (i.golden) t.push(lerDetalhe(casaPor(i.casa), i.eventoId));
    if (cobrivel(i) && cobertura(i.casa)) t.push(lerDetalhe(cobertura(i.casa), i.eventoId));
    await Promise.all(t);
  }
  async function atualizarDetalhes() {
    listar(); // atualiza os quentes
    const quer = new Map();
    for (const i of ativos().filter(cabe)) {
      if (i.golden) quer.set(`${i.casa}|${i.eventoId}`, [casaPor(i.casa), i.eventoId]);
      const c = cobrivel(i) && cobertura(i.casa); if (c) { quer.set(`${c.id}|${i.eventoId}`, [c, i.eventoId]); }
    }
    for (const k of detalhes.keys()) if (!quer.has(k)) detalhes.delete(k);
    const velho = k => !detalhes.has(k) || agora() - detalhes.get(k).em > (quentes.has(Number(k.split('|')[1])) ? 100e3 : 290e3);
    const fila = [...quer].filter(([k]) => velho(k)).map(([, v]) => v);
    await Promise.all([1, 2, 3].map(async () => { while (fila.length) await lerDetalhe(...fila.shift()).catch(() => {}); }));
  }

  function ativos() {
    const t = agora();
    for (const [k, i] of itens) if (t - i.visto > VALIDADE_MS || i.inicio <= t || i.fim <= t) itens.delete(k);
    for (const [k, c] of conhecidas) if (c.inicio <= t) conhecidas.delete(k);
    return [...itens.values()];
  }

  const linkDoJogo = (c, i) => `${c.site}#/sport/${i.esporteId}/event/${i.eventoId}`;
  function listar() {
    const t = agora();
    let outras; try { outras = oddsDasOutras(); } catch { outras = []; }
    const chaveDoEvento = new Map(), porChave = new Map();
    for (const e of outras) {
      const m = String(e.id).match(/^(?:99play|betaro|br365|velvet|bettou):(\d+)$/);
      if (m) chaveDoEvento.set(Number(m[1]), { chave: e.chave, invertido: Boolean(e.invertido) });
      if (!porChave.has(e.chave)) porChave.set(e.chave, []);
      porChave.get(e.chave).push(e);
    }
    const nomes = Object.fromEntries(CASAS.map(c => [c.id, c.nome]));
    const lucros = new Map();
    const lista = ativos().filter(cabe).map(i => {
      const o = { ...i, casaNome: nomes[i.casa], link: linkDoJogo(casaPor(i.casa), i) };
      const d = detalhes.get(`${i.casa}|${i.eventoId}`);
      const s = d && t - d.em < 6 * 60e3 && d.super.find(s => String(s.id) === i.id);
      if (s && i.golden) { o.apostas = Number(s.count) || 0; o.esgotada = s.exhausted === true; }
      // Golden Boost só conta como disponível se o jogo confirma agora, com o mesmo preço
      const noAr = i.golden ? Boolean(s) && t - d.em < DETALHE_VALIDO_MS && s.exhausted !== true && preco(s.price) === i.odd : t - i.visto < 5 * 60e3;
      const cob = cobrivel(i) && noAr && cobertura(i.casa);
      if (cob) {
        const dc = detalhes.get(`${cob.id}|${i.eventoId}`);
        const lc = dc && t - dc.em < DETALHE_VALIDO_MS && ladoContrario(dc.mercados, i.oddId);
        if (lc) {
          const lados = lc.lados.map(l => ({ ...l, casa: cob.id, casaNome: cob.nome, link: linkDoJogo(cob, i), lido: dc.em, emPausa: agora() < pausaDaCasa(cob.id) }));
          if (lc.mercadoTipo === 1 && i.esporteId === 66) { // resultado final: procura odd melhor em todas as casas
            const j = chaveDoEvento.get(i.eventoId) || {};
            // As odds já vêm na ordem do jogo unificado; se nesta casa os times estão trocados, o "1" dela é o "2" de lá
            const resultado = j.invertido ? { 1: '2', 2: 'X', 3: '1' } : { 1: '1', 2: 'X', 3: '2' };
            for (const l of lados) for (const e of porChave.get(j.chave) || []) {
              if (doFornecedor.has(e.casa)) continue; // destas a odd do detalhe é mais nova
              const r = e.odds && e.odds[resultado[l.tipo]];
              const m = r && Math.max(preco(r.sem_pa) || 0, preco(r.pa) || 0);
              if (m > l.odd) Object.assign(l, { odd: m, casa: e.casa, casaNome: e.casaNome || e.casa, link: e.casaSite || null, lido: e.lido || null, emPausa: agora() < pausaDaCasa(e.casa) });
            }
          }
          o.surebet = calcularSurebet(i.odd, lados);
          lucros.set(i.eventoId, Math.max(o.surebet.lucro, lucros.get(i.eventoId) ?? -100));
        }
      }
      return o;
    });
    for (const [e, l] of lucros) if (l > -1.5) quentes.add(e); else quentes.delete(e);
    return lista;
  }

  // Casas com a mesma lista leem a vitrine intercaladas: uma no segundo 0, a outra no 5. O lançamento aparece na que
  // ler primeiro, e cada casa continua com uma leitura a cada 10 s. Se uma pausa, a outra não muda de ritmo.
  function desvio(c) {
    const grupo = CASAS.filter(x => x.integracao === c.integracao);
    return grupo.indexOf(c) * T.vitrine / grupo.length;
  }
  // Cada leitura tem hora marcada a partir do início, para as intercaladas não irem se juntando.
  // A volta que atrasa pula a hora perdida em vez de compensar.
  function cicloMarcado(inicio, ms, f) {
    (async () => {
      if (inicio > Date.now()) await espera(inicio - Date.now());
      while (ligado) {
        const t = Date.now(); await f().catch(() => {});
        const passo = ms(), cedo = Math.max(Date.now(), t + passo / 2);
        await espera(inicio + Math.ceil((cedo - inicio) / passo) * passo - Date.now());
      }
    })();
  }
  function ciclo(nome, ms, f) {
    (async () => { while (ligado) { const t = Date.now(); await f().catch(() => {}); await espera(Math.max(1000, (typeof ms === 'function' ? ms() : ms) - (Date.now() - t))); } })();
  }
  function ligar() {
    if (ligado) return; ligado = true;
    const inicio = Date.now();
    for (const c of CASAS) {
      cicloMarcado(inicio + desvio(c), () => (calma(c.id) ? T_CALMA : T).vitrine, async () => { try { await lerVitrine(c); } catch (e) { estado[c.id].erro = e.name === 'TimeoutError' ? 'demorou demais' : e.message; } });
      if (c.novosJogadores) ciclo('novos', T.novos, () => lerNovosJogadores(c));
      if (c.soVitrine) continue;
      ciclo('contagem', () => (calma(c.id) ? T_CALMA : T).contagem, () => lerContagem(c));
      (async () => { await espera(T.varredura); ciclo('varredura', T.varredura, () => varrer(c)); })();
    }
    ciclo('detalhe', T.detalhe, async () => { if (!itens.size) await espera(4000); await atualizarDetalhes(); });
  }
  for (const c of CASAS) Object.defineProperty(estado[c.id], 'pronta', { get: () => pronta(c), enumerable: true });
  // Até quando a vitrine, o pedido mais importante, está em pausa
  const pausaAte = id => (uso[id] && (uso[id].pausas.vitrine || {}).ate) || 0;
  // Casa "só vitrine" tem a mesma lista da completa: a oferta vale nela também, se ela respondeu no último minuto
  const espelhos = ids => CASAS.filter(c => c.soVitrine && !ids.includes(c.id) && ids.includes((referencia(c) || {}).id) && estado[c.id].ok && agora() - estado[c.id].ok <= 60e3);
  return { ligar, linkNaCasa: (id, i) => linkDoJogo(casaPor(id), i), espelhos, pausaAte, desligar: () => { ligado = false; }, listar, registrar, lerVitrine, lerNovosJogadores, lerEvento, lerContagem, varrer, atualizarDetalhes, precoDosDoisLados, estado, recusas, casas: CASAS };
}

// Junta a mesma superodd que aparece em mais de uma casa (Betaro e VelvetSpin usam a mesma lista).
// porCasa: o endereço do jogo e a disponibilidade em cada uma, para o site abrir a casa escolhida no filtro.
function juntarOfertas(vigia) {
  const juntas = new Map();
  const dela = i => ({ link: i.link, apostas: i.apostas, esgotada: i.esgotada });
  for (const i of vigia.listar()) {
    const chave = `${i.id}|${i.odd}`, j = juntas.get(chave);
    if (!j) { juntas.set(chave, { ...i, chave, ids: [i.casa], casas: [i.casaNome], porCasa: { [i.casa]: dela(i) } }); continue; }
    const ids = [...j.ids, i.casa], casas = [...j.casas, i.casaNome], porCasa = { ...j.porCasa, [i.casa]: dela(i) };
    const novaEm = j.novaEm && i.novaEm ? Math.min(j.novaEm, i.novaEm) : j.novaEm || i.novaEm;
    // Link, disponibilidade e cálculo vêm sempre da mesma casa: a que ainda dá para apostar
    const nota = x => (x.esgotada ? 0 : 2) + (x.surebet ? 1 : 0);
    juntas.set(chave, { ...(nota(i) > nota(j) ? i : j), chave, ids, casas, porCasa, novaEm });
  }
  for (const j of juntas.values()) for (const c of vigia.espelhos(j.ids)) {
    j.ids.push(c.id); j.casas.push(c.nome); j.porCasa[c.id] = { link: vigia.linkNaCasa(c.id, j) };
  }
  return [...juntas.values()];
}

module.exports = { lerJSON, criarVigia, juntarOfertas, normalizarItem, ladoContrario, calcularSurebet, casasLigadas, CASAS, TODAS };
